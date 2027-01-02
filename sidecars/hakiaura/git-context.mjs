import { execFile } from 'node:child_process';
import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const CACHE_MAX_ENTRIES = 64;
const DEFAULT_TTL_MS = 12_000;
const MAX_PARENT_WALK = 12;
const DOT_GIT_MAX_BYTES = 2048;
const HEAD_MAX_BYTES = 512;
const GIT_TIMEOUT_MS = 5000;
const BRANCH_LIST_MAX_BUFFER = 2 * 1024 * 1024;
const BRANCH_SWITCH_MAX_BUFFER = 1024 * 1024;
const MAX_BRANCH_NAME_LEN = 200;

const UNSAFE_BRANCH_CHARS_RE = /[\x00-\x1f\x7f\s~^:?*[\\]/;

const contextCache = new Map();

function normalizePathKey(rawPath) {
  const resolved = resolve(rawPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function readBoundedUtf8(filePath, maxBytes) {
  let fd = -1;
  try {
    fd = openSync(filePath, 'r');
    const buf = Buffer.allocUnsafe(maxBytes);
    const bytesRead = readSync(fd, buf, 0, maxBytes, 0);
    return buf.subarray(0, bytesRead).toString('utf8');
  } catch {
    return null;
  } finally {
    if (fd >= 0) {
      try {
        closeSync(fd);
      } catch {}
    }
  }
}

function getCached(key, ttlMs) {
  const entry = contextCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at >= ttlMs) {
    contextCache.delete(key);
    return null;
  }
  contextCache.delete(key);
  contextCache.set(key, entry);
  return { ...entry.value };
}

function setCached(key, value) {
  if (contextCache.has(key)) contextCache.delete(key);
  contextCache.set(key, { at: Date.now(), value: { ...value } });
  while (contextCache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = contextCache.keys().next().value;
    if (oldestKey === undefined) break;
    contextCache.delete(oldestKey);
  }
}

function detectGitOperation(gitDir) {
  if (existsSync(join(gitDir, 'MERGE_HEAD'))) return 'merging';
  if (
    existsSync(join(gitDir, 'REBASE_HEAD')) ||
    existsSync(join(gitDir, 'rebase-merge')) ||
    existsSync(join(gitDir, 'rebase-apply'))
  ) {
    return 'rebasing';
  }
  if (existsSync(join(gitDir, 'CHERRY_PICK_HEAD'))) return 'cherry-picking';
  if (existsSync(join(gitDir, 'REVERT_HEAD'))) return 'reverting';
  return '';
}

function parseHead(gitDir) {
  const raw = readBoundedUtf8(join(gitDir, 'HEAD'), HEAD_MAX_BYTES);
  if (!raw) {
    return { branch: '', detached: false, headShort: '' };
  }
  const line = raw.replace(/^\uFEFF/, '').split(/\r?\n/)[0]?.trim() || '';
  if (!line) {
    return { branch: '', detached: false, headShort: '' };
  }
  const headRefMatch = /^ref:\s*refs\/heads\/(.+)$/.exec(line);
  if (headRefMatch) {
    return { branch: headRefMatch[1].trim(), detached: false, headShort: '' };
  }
  const detachedMatch = /^([0-9a-f]{7,40})$/i.exec(line);
  if (detachedMatch) {
    return { branch: '', detached: true, headShort: detachedMatch[1].slice(0, 8) };
  }
  const otherRefMatch = /^ref:\s*refs\/(.+)$/.exec(line);
  if (otherRefMatch) {
    return { branch: otherRefMatch[1].trim(), detached: false, headShort: '' };
  }
  const fallbackRefMatch = /^ref:\s*(.+)$/.exec(line);
  if (fallbackRefMatch) {
    return { branch: fallbackRefMatch[1].trim(), detached: false, headShort: '' };
  }
  return { branch: '', detached: false, headShort: '' };
}

function runGit(args, cwd, maxBuffer) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(
      'git',
      args,
      {
        cwd,
        shell: false,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer,
        windowsHide: true,
        encoding: 'utf8',
      },
      (err, stdout, stderr) => {
        if (err) {
          const detail = String(stderr || stdout || err.message || err).trim();
          const wrapped = new Error(detail || `git ${args[0] || ''} failed`);
          wrapped.cause = err;
          rejectPromise(wrapped);
          return;
        }
        resolvePromise(String(stdout || ''));
      },
    );
  });
}

function parseWorktreePorcelain(output) {
  const branchToWorktree = new Map();
  const lines = String(output || '').split(/\r?\n/);
  let currentWorktree = '';

  for (let i = 0; i <= lines.length; i += 1) {
    const line = i < lines.length ? lines[i] : '';
    if (!line.trim()) {
      currentWorktree = '';
      continue;
    }
    if (line.startsWith('worktree ')) {
      currentWorktree = line.slice('worktree '.length).trim();
    } else if (line.startsWith('branch refs/heads/') && currentWorktree) {
      const branchName = line.slice('branch refs/heads/'.length).trim();
      if (branchName) {
        branchToWorktree.set(branchName, currentWorktree);
      }
    }
  }

  return branchToWorktree;
}

export function isSafeBranchName(name) {
  if (typeof name !== 'string') return false;
  if (name.length === 0 || name.length > MAX_BRANCH_NAME_LEN) return false;
  if (name === '@') return false;
  if (name.startsWith('-')) return false;
  if (UNSAFE_BRANCH_CHARS_RE.test(name)) return false;
  if (name.includes('..') || name.includes('@{') || name.includes('//')) return false;
  if (name.startsWith('/') || name.endsWith('/')) return false;
  if (name.startsWith('.') || name.endsWith('.')) return false;
  if (name.endsWith('.lock')) return false;
  return true;
}

export function clearGitContextCache(workspacePath = '') {
  const raw = typeof workspacePath === 'string' ? workspacePath.trim() : '';
  if (!raw) {
    contextCache.clear();
    return;
  }
  try {
    contextCache.delete(normalizePathKey(raw));
  } catch {}
}

export function inspectWorkspaceGit(workspacePath, { ttlMs = DEFAULT_TTL_MS, force = false } = {}) {
  if (typeof workspacePath !== 'string') {
    return { ok: false, isGit: false, error: 'Invalid workspace path' };
  }
  const trimmed = workspacePath.trim();
  if (!trimmed || trimmed.includes('\0')) {
    return { ok: false, isGit: false, error: 'Invalid workspace path' };
  }

  let resolvedStart;
  try {
    resolvedStart = resolve(trimmed);
  } catch {
    return { ok: false, isGit: false, error: 'Invalid workspace path' };
  }

  const cacheKey = normalizePathKey(resolvedStart);
  const effectiveTtl = typeof ttlMs === 'number' && Number.isFinite(ttlMs) ? Math.max(0, ttlMs) : DEFAULT_TTL_MS;
  if (!force && effectiveTtl > 0) {
    const cached = getCached(cacheKey, effectiveTtl);
    if (cached) return cached;
  }

  let startStat;
  try {
    startStat = statSync(resolvedStart);
  } catch (err) {
    return { ok: false, isGit: false, error: err?.message || 'Workspace path not accessible' };
  }

  let curDir = startStat.isFile() ? dirname(resolvedStart) : resolvedStart;
  let found = null;

  for (let depth = 0; depth <= MAX_PARENT_WALK; depth += 1) {
    const dotGitPath = join(curDir, '.git');
    let dotStat = null;
    try {
      dotStat = statSync(dotGitPath);
    } catch {
      dotStat = null;
    }

    if (dotStat) {
      if (dotStat.isDirectory()) {
        found = {
          repoRoot: curDir,
          gitDir: dotGitPath,
          isWorktree: false,
          worktreeName: '',
        };
        break;
      }
      if (dotStat.isFile()) {
        const dotGitText = readBoundedUtf8(dotGitPath, DOT_GIT_MAX_BYTES);
        const match = dotGitText ? /^gitdir:\s*(.+)$/m.exec(dotGitText) : null;
        if (!match || !match[1].trim()) {
          return { ok: false, isGit: false, error: 'Invalid .git file' };
        }
        const gitDir = resolve(dirname(dotGitPath), match[1].trim());
        found = {
          repoRoot: curDir,
          gitDir,
          isWorktree: true,
          worktreeName: basename(curDir),
        };
        break;
      }
    }

    const parent = dirname(curDir);
    if (parent === curDir) break;
    curDir = parent;
  }

  if (!found) {
    const result = { ok: true, isGit: false };
    setCached(cacheKey, result);
    return result;
  }

  const head = parseHead(found.gitDir);
  const operation = detectGitOperation(found.gitDir);
  const result = {
    ok: true,
    isGit: true,
    repoRoot: found.repoRoot,
    gitDir: found.gitDir,
    branch: head.branch,
    detached: head.detached,
    headShort: head.headShort,
    isWorktree: found.isWorktree,
    worktreeName: found.worktreeName,
    operation,
  };
  setCached(cacheKey, result);
  return result;
}

export async function listWorkspaceBranches(workspacePath) {
  const info = inspectWorkspaceGit(workspacePath, { force: true });
  if (!info.ok || !info.isGit) {
    return {
      ok: false,
      branches: [],
      error: info.error || 'Not a Git repository',
    };
  }

  try {
    const [refsOut, worktreeOut] = await Promise.all([
      runGit(
        ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)\t%(HEAD)', 'refs/heads'],
        info.repoRoot,
        BRANCH_LIST_MAX_BUFFER,
      ),
      runGit(['worktree', 'list', '--porcelain'], info.repoRoot, BRANCH_LIST_MAX_BUFFER),
    ]);

    const branchToWorktree = parseWorktreePorcelain(worktreeOut);
    const repoKey = normalizePathKey(info.repoRoot);
    const branches = [];

    for (const line of refsOut.split(/\r?\n/)) {
      if (!line) continue;
      const tabIdx = line.indexOf('\t');
      const name = (tabIdx >= 0 ? line.slice(0, tabIdx) : line).trim();
      const headMark = tabIdx >= 0 ? line.slice(tabIdx + 1).trim() : '';
      if (!name) continue;
      const wtPath = branchToWorktree.get(name) || '';
      const occupiedByOtherWorktree = Boolean(wtPath && normalizePathKey(wtPath) !== repoKey);
      const entry = {
        name,
        current: headMark === '*',
        occupiedByOtherWorktree,
      };
      if (wtPath) entry.worktreePath = wtPath;
      branches.push(entry);
    }

    return {
      ok: true,
      current: info.branch || '',
      branches,
    };
  } catch (err) {
    return {
      ok: false,
      branches: [],
      error: err?.message || String(err),
    };
  }
}

export async function switchWorkspaceBranch(workspacePath, branchName) {
  if (!isSafeBranchName(branchName)) {
    return { ok: false, error: 'Invalid branch name' };
  }

  const info = inspectWorkspaceGit(workspacePath, { force: true });
  if (!info.ok || !info.isGit) {
    return { ok: false, error: info.error || 'Not a Git repository' };
  }

  const listed = await listWorkspaceBranches(workspacePath);
  if (!listed.ok) {
    return { ok: false, error: listed.error || 'Failed to inspect branches' };
  }

  const target = listed.branches.find((b) => b.name === branchName);
  if (target?.occupiedByOtherWorktree) {
    const location = target.worktreePath ? ` (${target.worktreePath})` : '';
    return {
      ok: false,
      error: `Branch "${branchName}" is occupied by another worktree${location}`,
    };
  }

  try {
    await runGit(['switch', '--', branchName], info.repoRoot, BRANCH_SWITCH_MAX_BUFFER);
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }

  clearGitContextCache(workspacePath);
  clearGitContextCache(info.repoRoot);

  return {
    ok: true,
    branch: branchName,
    context: inspectWorkspaceGit(workspacePath, { force: true }),
  };
}
