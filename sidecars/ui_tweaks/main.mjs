import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, watch, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GIT_TREE_ZONE_DEFINITIONS,
  loadAllTypographyCss,
  mergeTypographyConfig,
  parseJsonc,
  ZONE_DEFINITIONS,
} from './typography.mjs';

import {
  buildThemeManifest,
  compileTheme,
  DEFAULT_MODEL_COLOR_MODE,
  DEFAULT_THEME_ID,
  discoverThemes,
  resolveActiveTheme,
  resolveModelColorMode,
  USER_CONFIG_DIR,
  USER_MODELS_FILE,
  USER_STATE_FILE,
  USER_THEMES_DIR,
  writePersistedState,
} from './theme-engine.mjs';
import { HakiauraLsMonitor } from './ls-monitor.mjs';
import { HakiauraUsageRollup } from './usage-rollup.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const THEME_STYLE_ID = 'hakiaura-theme';
const STYLE_ID = 'hakiaura-css';
const TYPOGRAPHY_STYLE_ID = 'hakiaura-typography';
const SWARM_STYLE_ID = 'hakiaura-swarm';
const LEGACY_STYLE_IDS = ['agy-ui-tweaks-css', 'agy-ui-tweaks-typography', 'agy-ui-tweaks-swarm'];
const CDP_BRIDGE_NAME = '__hakiauraBridge';
const PLUGIN_NAME = 'hakiaura';
const PLUGIN_ROOT = resolve(__dirname, '..', '..');
const STYLES_DIR = join(PLUGIN_ROOT, 'styles');
const SCRIPTS_DIR = join(PLUGIN_ROOT, 'scripts');
const LOCALES_DIR = join(PLUGIN_ROOT, 'locales');
const THEMES_DIR = join(PLUGIN_ROOT, 'presets');
const TOOLBAR_ICON_OVERRIDES_DIR = join(PLUGIN_ROOT, 'assets', 'toolbar-icons');
const AVATARS_DIR = join(PLUGIN_ROOT, 'assets', 'avatars');
const USER_AVATARS_DIR = join(USER_CONFIG_DIR, 'avatars');
const LOCAL_CONFIG_DIR = join(PLUGIN_ROOT, '.config');
const LOCAL_AVATARS_DIR = join(LOCAL_CONFIG_DIR, 'avatars');
const LOCAL_TYPOGRAPHY_FILES = ['typography.json', 'typography.jsonc'];
const LOCAL_AVATARS_FILES = ['avatars.json', 'avatars.jsonc'];
const LEGACY_CSS_FILE = join(PLUGIN_ROOT, 'custom.css');
const LEGACY_JS_FILE = join(PLUGIN_ROOT, 'custom.js');
const TYPOGRAPHY_FILES = ['typography.jsonc', 'typography.json'];
const POLL_MS_ACTIVE = 3000;
const POLL_MS_STEADY = 6000;
const MAX_DEFERRED_PER_DOC = 3;
const TARGET_COOLDOWN_MS = 12_000;
const HEALTH_POLL_MS = 30_000;
const HEALTH_MAX_FAILURES = 4;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function resolveAppDataDir() {
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support');
  }
  if (process.platform === 'win32') {
    return process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  }
  return process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
}

const PORT_FILE = join(resolveAppDataDir(), 'Antigravity', 'DevToolsActivePort');
const HOST_CONFIG_FILE = join(homedir(), '.gemini', 'config', 'config.json');
const PLUGINS_CONFIG_FILE = join(homedir(), '.gemini', 'config', 'plugins.json');
const USER_PLUGINS_DIR = join(homedir(), '.gemini', 'config', 'plugins');
const BUILTIN_PLUGINS_DIR = join(homedir(), '.gemini', 'antigravity', 'builtin', 'plugins');
const PLUGIN_ICON_MAX_BYTES = 64 * 1024;
const AVATAR_IMAGE_MAX_BYTES = 1536 * 1024;
const LOCAL_CONFIG_MAX_BYTES = 256 * 1024;
const SYSTEM_FONTS_CACHE_VERSION = 1;
const SYSTEM_FONTS_CACHE_FILE = join(LOCAL_CONFIG_DIR, 'fonts-cache.json');
const SYSTEM_FONTS_TIMEOUT_MS = 15000;
const TOOLBAR_SVG_REL_PATH = 'assets/toolbar-icon.svg';
const TOOLBAR_SVG_MAX_BYTES = 16 * 1024;
const UNSAFE_SVG_RE = /<\s*(?:script|foreignObject|iframe|object|embed|style)\b|\bon[a-z]+\s*=|javascript:|data:|expression\s*\(|url\s*\(|@import|xlink:href\s*=\s*["']?\s*https?:|href\s*=\s*["']?\s*https?:/i;
const PLUGIN_ICON_MIME_BY_EXT = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};
const AVATAR_EXTS = ['.webp', '.png', '.jpg', '.jpeg', '.gif', '.svg'];
const AVATAR_MIME_BY_EXT = {
  ...PLUGIN_ICON_MIME_BY_EXT,
  '.svg': 'image/svg+xml',
};

function httpGet(host, port, reqPath, timeoutMs = 2000) {
  return new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      {
        hostname: host,
        port: Number(port),
        path: reqPath,
        method: 'GET',
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) {
            resolvePromise({ status, body });
          } else {
            reject(new Error(`HTTP ${status} from ${host}:${port}${reqPath}`));
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error(`HTTP timeout after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.end();
  });
}

let portFileCache = { mtimeMs: -1, value: null };
function readActivePort() {
  try {
    const st = statSync(PORT_FILE);
    if (st.mtimeMs === portFileCache.mtimeMs) return portFileCache.value;
    const raw = readFileSync(PORT_FILE, 'utf8');
    const firstLine = raw.split(/\r?\n/)[0]?.trim() || '';
    const port = Number.parseInt(firstLine, 10);
    const value = Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
    portFileCache = { mtimeMs: st.mtimeMs, value };
    return value;
  } catch {
    portFileCache = { mtimeMs: -1, value: null };
    return null;
  }
}

function isLoopbackHttpUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isHostPageTarget(t) {
  if (!t || typeof t !== 'object' || !t.webSocketDebuggerUrl) return false;
  const type = String(t.type || '').trim().toLowerCase();
  if (type !== 'page') return false;
  const url = String(t.url || '').trim();
  const title = String(t.title || '').trim();
  if (!url) return false;
  if (/^(?:devtools|chrome|chrome-extension|data|about|blob|view-source|vscode-webview|plugin|agy-favicon|agy-browser):/i.test(url)) {
    return false;
  }
  if (/sharedProcess\.html/i.test(url)) return false;
  if (/(?:^|[/?#&=._-])wcvbrowser(?:[/?#&=._-]|$)/i.test(url) || /\bwcvbrowser\b/i.test(title)) {
    return false;
  }
  let pathname = url;
  try {
    pathname = new URL(url).pathname || '';
  } catch {}
  if (/\/sidecars?\//i.test(pathname)) return false;
  if (/^https?:/i.test(url)) {
    return isLoopbackHttpUrl(url);
  }
  return /^(?:file|vscode-file):\/\//i.test(url);
}

function isGitTreeIframeTarget(t) {
  if (!t || typeof t !== 'object' || !t.webSocketDebuggerUrl) return false;
  const type = String(t.type || '').trim().toLowerCase();
  if (type !== 'iframe') return false;
  const url = String(t.url || '').trim();
  return /^plugin:\/\/agy-git-tree--/i.test(url);
}

function isSwarmIframeTarget(t) {
  if (!t || typeof t !== 'object' || !t.webSocketDebuggerUrl) return false;
  const type = String(t.type || '').trim().toLowerCase();
  if (type !== 'iframe') return false;
  const url = String(t.url || '').trim();
  return /^plugin:\/\/swarm--/i.test(url);
}

function isOtherPluginIframeTarget(t) {
  if (!t || typeof t !== 'object' || !t.webSocketDebuggerUrl) return false;
  const type = String(t.type || '').trim().toLowerCase();
  if (type !== 'iframe') return false;
  const url = String(t.url || '').trim();
  if (!/^plugin:\/\//i.test(url)) return false;
  return !isGitTreeIframeTarget(t) && !isSwarmIframeTarget(t);
}

function loadCompiledThemeBundle(preferredId = '', preferredModelMode = '') {
  const discovery = discoverThemes(THEMES_DIR, USER_THEMES_DIR);
  for (const err of discovery.errors) {
    console.warn(`[${PLUGIN_NAME}] Theme load error (${err.filePath}): ${err.error}`);
  }
  const active = resolveActiveTheme(discovery, preferredId);
  const modelColorMode = resolveModelColorMode(discovery.modelSpec, preferredModelMode);
  if (!active) {
    return {
      discovery,
      active: null,
      modelColorMode,
      hostCss: '',
      swarmCss: '',
      pluginCss: '',
      grainSpec: null,
      manifest: {
        activeId: DEFAULT_THEME_ID,
        activeScheme: 'dark',
        modelColorMode,
        userThemesDir: USER_THEMES_DIR,
        userModelsFile: USER_MODELS_FILE,
        themes: [],
      },
      warnings: [],
    };
  }
  const compiled = compileTheme(active, {
    modelSpec: discovery.modelSpec,
    modelColorMode,
  });
  return {
    discovery,
    active,
    modelColorMode,
    hostCss: compiled.hostCss,
    swarmCss: compiled.swarmCss,
    pluginCss: compiled.pluginCss,
    grainSpec: compiled.grainSpec,
    manifest: buildThemeManifest(discovery, active, modelColorMode),
    warnings: compiled.warnings,
  };
}

let hostConfigCache = { mtimeMs: -1, value: true };
function isPluginEnabled() {
  try {
    const st = statSync(HOST_CONFIG_FILE);
    if (st.mtimeMs === hostConfigCache.mtimeMs) return hostConfigCache.value;
    const raw = readFileSync(HOST_CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    const plugins = parsed?.plugins;
    let enabled = true;
    if (plugins && typeof plugins === 'object') {
      const candidates = new Set([PLUGIN_NAME.toLowerCase(), basename(PLUGIN_ROOT).toLowerCase()]);
      for (const [key, val] of Object.entries(plugins)) {
        if (candidates.has(key.toLowerCase()) && val?.enabled === false) {
          enabled = false;
          break;
        }
      }
    }
    hostConfigCache = { mtimeMs: st.mtimeMs, value: enabled };
    return enabled;
  } catch {
    hostConfigCache = { mtimeMs: -1, value: true };
    return true;
  }
}

function readSortedDirFiles(dirPath, ext) {
  try {
    const entries = readdirSync(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(ext))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function readCss() {
  if (existsSync(STYLES_DIR)) {
    const files = readSortedDirFiles(STYLES_DIR, '.css');
    const chunks = [];
    for (const name of files) {
      try {
        const content = readFileSync(join(STYLES_DIR, name), 'utf8').trim();
        if (content) {
          chunks.push(`/* === ${name} === */\n${content}`);
        }
      } catch {}
    }
    return chunks.join('\n\n');
  }
  try {
    return readFileSync(LEGACY_CSS_FILE, 'utf8');
  } catch {
    return '';
  }
}

function readJs() {
  if (existsSync(SCRIPTS_DIR)) {
    const files = readSortedDirFiles(SCRIPTS_DIR, '.js');
    const chunks = [];
    for (const name of files) {
      try {
        const content = readFileSync(join(SCRIPTS_DIR, name), 'utf8').trim();
        if (content) {
          chunks.push(
            `// === ${name} ===\ntry {\n${content}\n} catch (err) { console.warn('[hakiaura] module ${name} error:', err); }`,
          );
        }
      } catch {}
    }
    if (chunks.length > 0) {
      chunks.push(
        `try { globalThis.__hakiaura?.start?.(); } catch (err) { console.warn('[hakiaura] start error:', err); }`,
      );
    }
    return chunks.join('\n\n');
  }
  try {
    return readFileSync(LEGACY_JS_FILE, 'utf8');
  } catch {
    return '';
  }
}

function readLocales() {
  const bundles = {};
  if (!existsSync(LOCALES_DIR)) return bundles;
  for (const name of readSortedDirFiles(LOCALES_DIR, '.json')) {
    try {
      const raw = readFileSync(join(LOCALES_DIR, name), 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
      const meta = parsed._meta && typeof parsed._meta === 'object' ? parsed._meta : {};
      const id = String(meta.id || name.replace(/\.json$/i, '')).trim();
      if (!id) continue;
      bundles[id] = parsed;
    } catch (err) {
      console.warn(`[${PLUGIN_NAME}] failed to parse locale ${name}: ${err?.message || err}`);
    }
  }
  return bundles;
}

function resolveTypographyFile() {
  for (const name of TYPOGRAPHY_FILES) {
    const full = join(PLUGIN_ROOT, name);
    if (existsSync(full)) return full;
  }
  return null;
}

function resolveLocalConfigFile(names) {
  for (const name of names) {
    const full = join(LOCAL_CONFIG_DIR, name);
    if (existsSync(full)) return full;
  }
  return null;
}

function resolveLocalTypographyFile() {
  return resolveLocalConfigFile(LOCAL_TYPOGRAPHY_FILES);
}

function resolveLocalAvatarsFile() {
  return resolveLocalConfigFile(LOCAL_AVATARS_FILES);
}

function isPathInsideDir(parentDir, childPath) {
  const normParent = process.platform === 'win32' ? parentDir.toLowerCase() : parentDir;
  const normChild = process.platform === 'win32' ? childPath.toLowerCase() : childPath;
  const prefix = normParent.endsWith(sep) ? normParent : `${normParent}${sep}`;
  return normChild.startsWith(prefix);
}

function readPluginLogoDataUri(pluginDir, manifest) {
  let realPluginRoot;
  try {
    realPluginRoot = realpathSync(pluginDir);
  } catch {
    return '';
  }
  const logoCandidates = [];
  if (typeof manifest?.logo === 'string') {
    const trimmed = manifest.logo.trim();
    if (trimmed && !/^(?:https?:|data:|blob:|javascript:)/i.test(trimmed)) {
      logoCandidates.push(trimmed);
    }
  }
  if (!logoCandidates.includes('assets/logo.svg')) {
    logoCandidates.push('assets/logo.svg');
  }
  for (const rel of logoCandidates) {
    try {
      const candidatePath = resolve(realPluginRoot, rel);
      if (!existsSync(candidatePath)) continue;
      const realLogoPath = realpathSync(candidatePath);
      if (!isPathInsideDir(realPluginRoot, realLogoPath)) continue;
      const st = statSync(realLogoPath);
      if (!st.isFile() || st.size <= 0 || st.size > PLUGIN_ICON_MAX_BYTES) continue;
      const ext = extname(realLogoPath).toLowerCase();
      if (ext === '.svg') {
        const svgText = readFileSync(realLogoPath, 'utf8').trim();
        if (!svgText || !/<svg\b/i.test(svgText)) continue;
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      }
      const mime = PLUGIN_ICON_MIME_BY_EXT[ext];
      if (!mime) continue;
      const buf = readFileSync(realLogoPath);
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {}
  }
  return '';
}

function readSafeToolbarSvgFile(realRootDir, candidatePath) {
  try {
    if (!existsSync(candidatePath)) return '';
    const realSvgPath = realpathSync(candidatePath);
    if (!isPathInsideDir(realRootDir, realSvgPath)) return '';
    const st = statSync(realSvgPath);
    if (!st.isFile() || st.size <= 0 || st.size > TOOLBAR_SVG_MAX_BYTES) return '';
    const raw = readFileSync(realSvgPath, 'utf8')
      .replace(/^\uFEFF/, '')
      .replace(/<\?xml[\s\S]*?\?>/gi, '')
      .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim();
    if (!raw || !/^<svg\b[\s\S]*<\/svg>$/i.test(raw)) return '';
    if (UNSAFE_SVG_RE.test(raw)) return '';
    return raw;
  } catch {
    return '';
  }
}

function readPluginToolbarSvg(pluginDir) {
  let realPluginRoot;
  try {
    realPluginRoot = realpathSync(pluginDir);
  } catch {
    return '';
  }
  return readSafeToolbarSvgFile(realPluginRoot, resolve(realPluginRoot, TOOLBAR_SVG_REL_PATH));
}

function collectOverrideToolbarSvgs() {
  const overrides = {};
  if (!existsSync(TOOLBAR_ICON_OVERRIDES_DIR)) return overrides;
  let realDir;
  try {
    realDir = realpathSync(TOOLBAR_ICON_OVERRIDES_DIR);
  } catch {
    return overrides;
  }
  const files = readSortedDirFiles(realDir, '.svg');
  for (const fileName of files) {
    const rawStem = fileName.slice(0, -4).trim().toLowerCase();
    if (!rawStem) continue;
    const key = rawStem.includes('--') ? rawStem.replace('--', '/') : rawStem;
    const svgMarkup = readSafeToolbarSvgFile(realDir, join(realDir, fileName));
    if (svgMarkup) {
      overrides[key] = svgMarkup;
    }
  }
  return overrides;
}

function listPluginDirsFromRoot(rootDir, includeOnly = null, exclude = null) {
  const dirs = [];
  if (!rootDir || !existsSync(rootDir)) return dirs;
  if (existsSync(join(rootDir, 'plugin.json'))) {
    dirs.push(rootDir);
    return dirs;
  }
  let entries;
  try {
    entries = readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return dirs;
  }
  const includeSet = Array.isArray(includeOnly) && includeOnly.length > 0
    ? new Set(includeOnly.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean))
    : null;
  const excludeSet = Array.isArray(exclude) && exclude.length > 0
    ? new Set(exclude.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean))
    : null;
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const lowerName = entry.name.toLowerCase();
    if (includeSet && !includeSet.has(lowerName)) continue;
    if (excludeSet && excludeSet.has(lowerName)) continue;
    const subDir = join(rootDir, entry.name);
    if (existsSync(join(subDir, 'plugin.json'))) {
      dirs.push(subDir);
    }
  }
  return dirs;
}

function collectPluginToolbarAssets() {
  const candidateDirs = [];
  const seenDirs = new Set();
  const addDir = (dirPath) => {
    if (!dirPath) return;
    try {
      const real = realpathSync(dirPath);
      const key = process.platform === 'win32' ? real.toLowerCase() : real;
      if (seenDirs.has(key)) return;
      seenDirs.add(key);
      candidateDirs.push(real);
    } catch {}
  };

  // 1. Plugins mounted via ~/.gemini/config/plugins.json (entries + include_only)
  try {
    if (existsSync(PLUGINS_CONFIG_FILE)) {
      const raw = readFileSync(PLUGINS_CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw);
      const entries = Array.isArray(parsed?.entries) ? parsed.entries : [];
      for (const entry of entries) {
        if (typeof entry === 'string') {
          for (const d of listPluginDirsFromRoot(entry)) addDir(d);
        } else if (entry && typeof entry === 'object' && typeof entry.path === 'string') {
          const entryPath = entry.path.trim();
          if (!entryPath) continue;
          const resolvedRoot = entryPath.startsWith('~')
            ? join(homedir(), entryPath.slice(1))
            : entryPath;
          for (const d of listPluginDirsFromRoot(resolvedRoot, entry.include_only, entry.exclude)) {
            addDir(d);
          }
        }
      }
    }
  } catch {}

  // 2. Installed user plugins (~/.gemini/config/plugins/*)
  for (const d of listPluginDirsFromRoot(USER_PLUGINS_DIR)) addDir(d);

  // 3. Built-in plugins (~/.gemini/antigravity/builtin/plugins/*)
  for (const d of listPluginDirsFromRoot(BUILTIN_PLUGINS_DIR)) addDir(d);

  const logoIcons = {};
  const toolbarSvgs = {};
  for (const pluginDir of candidateDirs) {
    let manifest = null;
    try {
      const raw = readFileSync(join(pluginDir, 'plugin.json'), 'utf8').replace(/^\uFEFF/, '');
      manifest = JSON.parse(raw);
    } catch {
      continue;
    }
    const nameKey = String(manifest?.name || basename(pluginDir) || '').trim().toLowerCase();
    if (!nameKey) continue;
    if (!logoIcons[nameKey]) {
      const dataUri = readPluginLogoDataUri(pluginDir, manifest);
      if (dataUri) logoIcons[nameKey] = dataUri;
    }
    if (!toolbarSvgs[nameKey]) {
      const svgMarkup = readPluginToolbarSvg(pluginDir);
      if (svgMarkup) toolbarSvgs[nameKey] = svgMarkup;
    }
  }
  Object.assign(toolbarSvgs, collectOverrideToolbarSvgs());
  const avatarRegistry = buildAvatarRegistry();
  return {
    logoIcons,
    toolbarSvgs,
    avatars: collectAvatarAssets(avatarRegistry),
    localConfig: collectLocalConfigSnapshot(avatarRegistry),
  };
}

function readAvatarFileDataUri(realRootDir, candidatePath) {
  try {
    if (!existsSync(candidatePath)) return '';
    const realFile = realpathSync(candidatePath);
    if (!isPathInsideDir(realRootDir, realFile)) return '';
    const st = statSync(realFile);
    if (!st.isFile() || st.size <= 0 || st.size > AVATAR_IMAGE_MAX_BYTES) return '';
    const ext = extname(realFile).toLowerCase();
    if (ext === '.svg') {
      const svgText = readFileSync(realFile, 'utf8')
        .replace(/^\uFEFF/, '')
        .replace(/<\?xml[\s\S]*?\?>/gi, '')
        .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
        .trim();
      if (!svgText || !/^<svg\b[\s\S]*<\/svg>$/i.test(svgText) || UNSAFE_SVG_RE.test(svgText)) return '';
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
    }
    const mime = PLUGIN_ICON_MIME_BY_EXT[ext];
    if (!mime) return '';
    const buf = readFileSync(realFile);
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

function findAvatarInDir(dirPath, stems) {
  if (!dirPath || !existsSync(dirPath)) return '';
  let realDir;
  try {
    realDir = realpathSync(dirPath);
  } catch {
    return '';
  }
  let entries;
  try {
    entries = readdirSync(realDir, { withFileTypes: true });
  } catch {
    return '';
  }
  const fileMap = new Map();
  for (const entry of entries) {
    if (!entry.isFile() && !entry.isSymbolicLink()) continue;
    fileMap.set(entry.name.toLowerCase(), entry.name);
  }
  for (const stem of stems) {
    for (const ext of AVATAR_EXTS) {
      const actualName = fileMap.get(`${stem}${ext}`);
      if (!actualName) continue;
      const uri = readAvatarFileDataUri(realDir, join(realDir, actualName));
      if (uri) return uri;
    }
  }
  return '';
}

const SAFE_AVATAR_SLOT_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const FORBIDDEN_AVATAR_SLOTS = new Set(['__proto__', 'constructor', 'prototype', 'toString', 'valueOf']);

const BASE_AVATAR_SLOT_STEMS = {
  user: ['user', 'me', 'owner'],
  hakimi: ['hakimi', 'agent', 'assistant', 'bot'],
  happy: ['hakimi-happy', 'agent-happy'],
  thinking: ['hakimi-thinking', 'agent-thinking'],
  error: ['hakimi-error', 'agent-error'],
  neon: ['hakimi-neon', 'neon', 'agent-neon'],
  carbon: ['hakimi-carbon', 'carbon', 'agent-carbon'],
  helium: ['hakimi-helium', 'helium', 'agent-helium'],
  hydrogen: ['hakimi-hydrogen', 'hydrogen', 'agent-hydrogen'],
  argon: ['hakimi-argon', 'argon', 'agent-argon'],
  gemini: ['hakimi-gemini', 'gemini', 'agent-gemini'],
  opus: ['claude-opus', 'opus', 'hakimi-opus', 'agent-opus'],
  sonnet: ['claude-sonnet', 'sonnet', 'hakimi-sonnet', 'agent-sonnet'],
  haiku: ['claude-haiku', 'haiku', 'hakimi-haiku', 'agent-haiku'],
  'claude-thinking': ['claude-thinking'],
  'claude-error': ['claude-error'],
  deepseek: ['deepseek', 'deepseek-default', 'xiaoyu', 'agent-deepseek'],
  'deepseek-thinking': ['deepseek-thinking', 'xiaoyu-thinking'],
  'deepseek-error': ['deepseek-error', 'xiaoyu-error'],
};

const BASE_AVATAR_PERSONA_BY_TONE = {
  default: 'hakimi',
  neon: 'hakimi',
  carbon: 'hakimi',
  helium: 'hakimi',
  hydrogen: 'hakimi',
  argon: 'hakimi',
  gemini: 'hakimi',
  opus: 'claude',
  sonnet: 'claude',
  haiku: 'claude',
  claude: 'claude',
  deepseek: 'deepseek',
};

const RESERVED_NON_TONE_SLOTS = new Set(['user', 'hakimi', 'happy', 'thinking', 'error']);

const BUILTIN_AVATAR_TONES = new Set(Object.keys(BASE_AVATAR_PERSONA_BY_TONE));

const KNOWN_BASE_STEMS = new Set(
  Object.values(BASE_AVATAR_SLOT_STEMS).flat().map((s) => s.toLowerCase()),
);

function isSafeAvatarSlotName(slot) {
  const name = String(slot || '').trim().toLowerCase();
  if (!name || FORBIDDEN_AVATAR_SLOTS.has(name)) return false;
  return SAFE_AVATAR_SLOT_RE.test(name);
}

function listAvatarStemsInDir(dirPath) {
  const stems = [];
  if (!dirPath || !existsSync(dirPath)) return stems;
  let entries;
  try {
    entries = readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return stems;
  }
  for (const entry of entries) {
    if (!entry.isFile() && !entry.isSymbolicLink()) continue;
    const ext = extname(entry.name).toLowerCase();
    if (!AVATAR_EXTS.includes(ext)) continue;
    const stem = entry.name.slice(0, -ext.length).trim().toLowerCase();
    if (isSafeAvatarSlotName(stem)) stems.push(stem);
  }
  return stems.sort((a, b) => a.localeCompare(b));
}

function buildAvatarRegistry() {
  const stemsBySlot = {};
  for (const [slot, stems] of Object.entries(BASE_AVATAR_SLOT_STEMS)) {
    stemsBySlot[slot] = [...stems];
  }
  const personaByTone = { ...BASE_AVATAR_PERSONA_BY_TONE };
  const labels = {};
  const dynamicToneSet = new Set();

  const registerDynamicSlot = (slot, customStems = null, label = '') => {
    const normalized = String(slot || '').trim().toLowerCase();
    if (!isSafeAvatarSlotName(normalized)) return;
    if (!Object.prototype.hasOwnProperty.call(stemsBySlot, normalized)) {
      stemsBySlot[normalized] = customStems && customStems.length > 0
        ? [...customStems]
        : [normalized, `agent-${normalized}`];
    }
    if (label && !labels[normalized]) labels[normalized] = String(label).trim();

    const stateMatch = normalized.match(/^([a-z0-9][a-z0-9_-]*?)-(thinking|error)$/);
    const baseTone = stateMatch ? stateMatch[1] : normalized;
    if (!RESERVED_NON_TONE_SLOTS.has(baseTone) && isSafeAvatarSlotName(baseTone)) {
      if (!personaByTone[baseTone]) personaByTone[baseTone] = baseTone;
      if (!BUILTIN_AVATAR_TONES.has(baseTone)) dynamicToneSet.add(baseTone);
    }
  };

  // 1. Auto-register model slots declared in presets/_models.jsonc & user models.jsonc
  try {
    const discovery = discoverThemes(THEMES_DIR, USER_THEMES_DIR);
    const modelEntries = discovery?.modelSpec?.models;
    if (modelEntries && typeof modelEntries === 'object') {
      for (const [rawKey, entry] of Object.entries(modelEntries)) {
        const key = String(rawKey || '').trim().toLowerCase();
        if (!isSafeAvatarSlotName(key) || RESERVED_NON_TONE_SLOTS.has(key)) continue;
        const label = typeof entry?.label === 'string' ? entry.label.trim() : '';
        if (label) labels[key] = label;
        if (!Object.prototype.hasOwnProperty.call(stemsBySlot, key)) {
          registerDynamicSlot(key, [key, `agent-${key}`, `hakimi-${key}`], label);
        } else if (!BUILTIN_AVATAR_TONES.has(key)) {
          dynamicToneSet.add(key);
        }
      }
    }
  } catch {}

  // 2. Auto-discover extra avatar files placed in user or built-in avatar directories
  for (const dir of [USER_AVATARS_DIR, AVATARS_DIR]) {
    for (const stem of listAvatarStemsInDir(dir)) {
      if (KNOWN_BASE_STEMS.has(stem)) continue;
      if (Object.prototype.hasOwnProperty.call(stemsBySlot, stem)) continue;
      registerDynamicSlot(stem, [stem]);
    }
  }

  // 3. Auto-discover custom slots configured in .config/avatars.json(c)
  const localFile = resolveLocalAvatarsFile();
  if (localFile) {
    const localRes = readLocalJsonObject(localFile);
    if (localRes.ok && localRes.data) {
      for (const rawKey of Object.keys(localRes.data)) {
        if (rawKey.startsWith('_') || rawKey.startsWith('$')) continue;
        const key = String(rawKey || '').trim().toLowerCase();
        if (!isSafeAvatarSlotName(key)) continue;
        if (!Object.prototype.hasOwnProperty.call(stemsBySlot, key)) {
          registerDynamicSlot(key, [key]);
        }
      }
    }
  }

  const dynamicTones = Array.from(dynamicToneSet).sort((a, b) => b.length - a.length || a.localeCompare(b));
  return {
    slots: Object.keys(stemsBySlot),
    stemsBySlot,
    meta: {
      personaByTone,
      dynamicTones,
      labels,
    },
  };
}

function loadAvatarOverrides(registry = buildAvatarRegistry()) {
  const filePath = resolveLocalAvatarsFile();
  if (!filePath) return {};
  let config;
  try {
    const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    config = parseJsonc(raw);
  } catch (err) {
    console.warn(`[${PLUGIN_NAME}] failed to parse avatar override ${filePath}: ${err?.message || err}`);
    return {};
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    console.warn(`[${PLUGIN_NAME}] avatar override ${filePath} must be a JSON object`);
    return {};
  }
  let realConfigRoot;
  try {
    realConfigRoot = realpathSync(LOCAL_CONFIG_DIR);
  } catch {
    return {};
  }
  const overrides = {};
  for (const [rawSlot, rawValue] of Object.entries(config)) {
    if (rawSlot.startsWith('_') || rawSlot.startsWith('$')) continue;
    const slot = String(rawSlot || '').trim().toLowerCase();
    if (!isSafeAvatarSlotName(slot) || !Object.prototype.hasOwnProperty.call(registry.stemsBySlot, slot)) {
      console.warn(`[${PLUGIN_NAME}] unknown avatar slot "${rawSlot}" in ${filePath}`);
      continue;
    }
    if (rawValue === null) {
      overrides[slot] = null;
      continue;
    }
    if (typeof rawValue !== 'string' || !rawValue.trim()) {
      console.warn(`[${PLUGIN_NAME}] avatar slot "${slot}" must be a file path or null`);
      continue;
    }
    const candidatePath = resolve(realConfigRoot, rawValue.trim());
    if (!isPathInsideDir(realConfigRoot, candidatePath)) {
      console.warn(`[${PLUGIN_NAME}] avatar slot "${slot}" path must stay inside .config/: ${rawValue}`);
      continue;
    }
    const uri = readAvatarFileDataUri(realConfigRoot, candidatePath);
    if (!uri) {
      console.warn(`[${PLUGIN_NAME}] avatar slot "${slot}" image not found or unsupported: ${rawValue}`);
      continue;
    }
    overrides[slot] = uri;
  }
  return overrides;
}

function collectAvatarAssets(registry = buildAvatarRegistry()) {
  const dirs = [USER_AVATARS_DIR, AVATARS_DIR];
  const overrides = loadAvatarOverrides(registry);
  const result = {};
  for (const [slot, stems] of Object.entries(registry.stemsBySlot)) {
    if (Object.prototype.hasOwnProperty.call(overrides, slot)) {
      if (overrides[slot]) result[slot] = overrides[slot];
      continue;
    }
    let found = '';
    for (const dir of dirs) {
      found = findAvatarInDir(dir, stems);
      if (found) break;
    }
    if (found) result[slot] = found;
  }
  return result;
}

function readLocalJsonObject(filePath) {
  if (!filePath || !existsSync(filePath)) return { ok: true, data: {} };
  try {
    const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const data = parseJsonc(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'Config must be a JSON object', data: {} };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), data: {} };
  }
}

function writeLocalFileAtomic(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, content, typeof content === 'string' ? 'utf8' : undefined);
  try {
    renameSync(tmpPath, filePath);
  } catch {
    writeFileSync(filePath, content, typeof content === 'string' ? 'utf8' : undefined);
    try {
      unlinkSync(tmpPath);
    } catch {}
  }
}

function writeLocalJsonFile(filePath, data) {
  writeLocalFileAtomic(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

function execFontCommand(command, args) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(
      command,
      args,
      {
        timeout: SYSTEM_FONTS_TIMEOUT_MS,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'utf8',
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) {
          if (stderr) err.stderr = String(stderr);
          rejectPromise(err);
          return;
        }
        resolvePromise(String(stdout || ''));
      },
    );
  });
}

function normalizeFontNames(list) {
  const seen = new Set();
  const fonts = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const name = String(raw ?? '').replace(/\0/g, '').trim();
    if (!name || name.length > 200) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    fonts.push(name);
  }
  fonts.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return fonts;
}

function extractMacSystemFontNames(payload) {
  const names = [];
  const visit = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (!node || typeof node !== 'object') return;
    for (const key of ['family', 'typeface_family']) {
      if (typeof node[key] === 'string') names.push(node[key]);
    }
    if (typeof node._name === 'string' && !node._name.includes('/') && !/\.[a-z0-9]{2,5}$/i.test(node._name)) {
      names.push(node._name);
    }
    for (const value of Object.values(node)) {
      if (value && typeof value === 'object') visit(value);
    }
  };
  visit(payload);
  return names;
}

async function enumerateSystemFonts() {
  if (process.platform === 'win32') {
    const script = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
      'Add-Type -AssemblyName System.Drawing;',
      '(New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }',
    ].join(' ');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded];
    let stdout;
    try {
      stdout = await execFontCommand('powershell.exe', args);
    } catch (err) {
      if (err?.code === 'ENOENT') stdout = await execFontCommand('pwsh.exe', args);
      else throw err;
    }
    return normalizeFontNames(stdout.split(/\r?\n/));
  }
  if (process.platform === 'darwin') {
    try {
      const stdout = await execFontCommand('system_profiler', ['SPFontsDataType', '-json']);
      const parsed = JSON.parse(stdout);
      const names = normalizeFontNames(extractMacSystemFontNames(parsed));
      if (names.length > 0) return names;
    } catch {}
    const stdout = await execFontCommand('fc-list', [':', 'family']);
    const names = [];
    for (const line of stdout.split(/\r?\n/)) {
      const cleaned = line.split(':')[0];
      for (const part of cleaned.split(',')) names.push(part);
    }
    return normalizeFontNames(names);
  }
  const stdout = await execFontCommand('fc-list', ['--format=%{family}\n']);
  const names = [];
  for (const line of stdout.split(/\r?\n/)) {
    for (const part of line.split(',')) names.push(part);
  }
  return normalizeFontNames(names);
}

function readSystemFontsCache() {
  const res = readLocalJsonObject(SYSTEM_FONTS_CACHE_FILE);
  if (!res.ok) return null;
  const data = res.data;
  if (!data || data.version !== SYSTEM_FONTS_CACHE_VERSION || data.platform !== process.platform) return null;
  if (!Array.isArray(data.fonts)) return null;
  const fonts = normalizeFontNames(data.fonts);
  if (fonts.length === 0) return null;
  return {
    ok: true,
    fonts,
    platform: data.platform,
    updatedAt: Number(data.updatedAt) || 0,
    cached: true,
  };
}

let systemFontsInFlight = null;

async function collectSystemFonts(force = false) {
  if (!force) {
    const cached = readSystemFontsCache();
    if (cached) return cached;
  }
  if (!force && systemFontsInFlight) return systemFontsInFlight;
  const task = (async () => {
    try {
      const fonts = await enumerateSystemFonts();
      if (fonts.length === 0) throw new Error('No installed fonts were returned by the system query');
      const updatedAt = Date.now();
      try {
        writeLocalJsonFile(SYSTEM_FONTS_CACHE_FILE, {
          version: SYSTEM_FONTS_CACHE_VERSION,
          platform: process.platform,
          fonts,
          updatedAt,
        });
      } catch {}
      return { ok: true, fonts, platform: process.platform, updatedAt, cached: false };
    } catch (err) {
      const cached = readSystemFontsCache();
      if (cached) return { ...cached, warning: err?.message || String(err) };
      return { ok: false, fonts: [], platform: process.platform, error: err?.message || String(err) };
    }
  })();
  systemFontsInFlight = task;
  try {
    return await task;
  } finally {
    if (systemFontsInFlight === task) systemFontsInFlight = null;
  }
}

function collectLocalConfigSnapshot(avatarRegistry = buildAvatarRegistry()) {
  const basePath = resolveTypographyFile();
  const typoOverridePath = resolveLocalTypographyFile();
  const avatarOverridePath = resolveLocalAvatarsFile();
  const baseRes = basePath ? readLocalJsonObject(basePath) : { ok: true, data: {} };
  const overrideRes = readLocalJsonObject(typoOverridePath);
  const typographyBase = baseRes.data;
  const typographyOverride = overrideRes.data;
  const errors = [];
  if (!baseRes.ok) errors.push(`base typography: ${baseRes.error}`);
  if (!overrideRes.ok) errors.push(`typography override: ${overrideRes.error}`);
  const typographyEffective = overrideRes.ok
    ? mergeTypographyConfig(typographyBase, typographyOverride)
    : typographyBase;
  const avatarRes = readLocalJsonObject(avatarOverridePath);
  if (!avatarRes.ok) errors.push(`avatar override: ${avatarRes.error}`);
  const avatarOverridePaths = {};
  const rawAvatar = avatarRes.data || {};
  for (const slot of avatarRegistry.slots) {
    if (!Object.prototype.hasOwnProperty.call(rawAvatar, slot)) continue;
    const value = rawAvatar[slot];
    if (value === null) avatarOverridePaths[slot] = null;
    else if (typeof value === 'string' && value.trim()) avatarOverridePaths[slot] = value.trim();
  }
  let version = '';
  try {
    version = String(JSON.parse(readFileSync(join(PLUGIN_ROOT, 'plugin.json'), 'utf8').replace(/^\uFEFF/, '')).version || '');
  } catch {}
  return {
    configDir: LOCAL_CONFIG_DIR,
    pluginRoot: PLUGIN_ROOT,
    version,
    typographyFile: `.config/${basename(typoOverridePath || LOCAL_TYPOGRAPHY_FILES[0])}`,
    avatarFile: `.config/${basename(avatarOverridePath || LOCAL_AVATARS_FILES[0])}`,
    typographyBase,
    typographyOverride,
    typographyEffective,
    avatarOverridePaths,
    avatarSlots: avatarRegistry.slots,
    avatarMeta: avatarRegistry.meta,
    error: errors.length > 0 ? errors.join('; ') : undefined,
  };
}

function writeAvatarOverrideMutation(mutator) {
  const filePath = resolveLocalAvatarsFile() || join(LOCAL_CONFIG_DIR, LOCAL_AVATARS_FILES[0]);
  const current = readLocalJsonObject(filePath);
  if (!current.ok) throw new Error(`Failed to read ${filePath}: ${current.error}`);
  const data = { ...current.data };
  mutator(data);
  writeLocalJsonFile(filePath, data);
  return filePath;
}

function applyAvatarSlotUpdate({ slot, mode, path }) {
  const slotName = String(slot || '').trim().toLowerCase();
  if (!isSafeAvatarSlotName(slotName)) {
    throw new Error(`Unknown avatar slot: ${slotName || '(empty)'}`);
  }
  if (mode !== 'reset' && mode !== 'hide' && mode !== 'path') {
    throw new Error(`Unsupported avatar mode: ${mode}`);
  }
  return writeAvatarOverrideMutation((data) => {
    if (mode === 'reset') {
      delete data[slotName];
      return;
    }
    if (mode === 'hide') {
      data[slotName] = null;
      return;
    }
    const rawPath = String(path || '').trim();
    if (!rawPath) throw new Error('Avatar path is required');
    mkdirSync(LOCAL_CONFIG_DIR, { recursive: true });
    const realConfigRoot = realpathSync(LOCAL_CONFIG_DIR);
    const candidatePath = resolve(realConfigRoot, rawPath);
    if (!isPathInsideDir(realConfigRoot, candidatePath)) {
      throw new Error('Avatar path must stay inside .config/');
    }
    const uri = readAvatarFileDataUri(realConfigRoot, candidatePath);
    if (!uri) throw new Error(`Avatar image not found or unsupported: ${rawPath}`);
    data[slotName] = rawPath;
  });
}

function decodeAvatarImage(ext, dataBase64) {
  if (!AVATAR_EXTS.includes(ext)) {
    throw new Error(`Unsupported avatar image type: ${ext || '(none)'}`);
  }
  if (typeof dataBase64 !== 'string' || !dataBase64.trim()) {
    throw new Error('Avatar image data is required');
  }
  const b64 = dataBase64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    throw new Error('Invalid avatar image data');
  }
  const buffer = Buffer.from(b64, 'base64');
  if (buffer.length <= 0) throw new Error('Avatar image is empty');
  if (buffer.length > AVATAR_IMAGE_MAX_BYTES) {
    throw new Error(`Avatar image exceeds ${Math.round(AVATAR_IMAGE_MAX_BYTES / 1024)}KB limit`);
  }
  if (ext !== '.svg') return buffer;
  const svgText = buffer.toString('utf8')
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .trim();
  if (!svgText || !/^<svg\b[\s\S]*<\/svg>$/i.test(svgText) || UNSAFE_SVG_RE.test(svgText)) {
    throw new Error('Unsafe or invalid SVG image');
  }
  return svgText;
}

function saveUploadedAvatar({ slot, fileName, dataBase64 }) {
  const slotName = String(slot || '').trim().toLowerCase();
  if (!isSafeAvatarSlotName(slotName)) {
    throw new Error(`Unknown avatar slot: ${slotName || '(empty)'}`);
  }
  const ext = extname(String(fileName || '')).toLowerCase();
  if (!AVATAR_EXTS.includes(ext)) {
    throw new Error(`Unsupported avatar image type: ${ext || '(none)'}`);
  }
  const content = decodeAvatarImage(ext, dataBase64);
  mkdirSync(LOCAL_AVATARS_DIR, { recursive: true });
  const targetName = `${slotName}${ext}`;
  writeLocalFileAtomic(join(LOCAL_AVATARS_DIR, targetName), content);
  const relativePath = `avatars/${targetName}`;
  writeAvatarOverrideMutation((data) => {
    data[slotName] = relativePath;
  });
  return relativePath;
}

function collectExportAvatarFiles(avatarOverrides) {
  const files = {};
  if (!existsSync(LOCAL_CONFIG_DIR)) return files;
  let realConfigRoot;
  try {
    realConfigRoot = realpathSync(LOCAL_CONFIG_DIR);
  } catch {
    return files;
  }
  const seen = new Set();
  for (const rawPath of Object.values(avatarOverrides)) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) continue;
    const normalized = rawPath.trim().replace(/\\/g, '/');
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    const candidatePath = resolve(realConfigRoot, normalized);
    if (!isPathInsideDir(realConfigRoot, candidatePath)) continue;
    const ext = extname(candidatePath).toLowerCase();
    const mime = AVATAR_MIME_BY_EXT[ext];
    if (!mime) continue;
    const dataUri = readAvatarFileDataUri(realConfigRoot, candidatePath);
    if (!dataUri) continue;
    try {
      const st = statSync(candidatePath);
      if (!st.isFile() || st.size <= 0 || st.size > AVATAR_IMAGE_MAX_BYTES) continue;
      const buffer = readFileSync(candidatePath);
      files[normalized] = { mime, dataBase64: buffer.toString('base64') };
    } catch {}
  }
  return files;
}

function exportLocalConfigToFile() {
  const snapshot = collectLocalConfigSnapshot();
  const exportPayload = {
    schema: 'hakiaura.local-config',
    version: 1,
    exportedAt: new Date().toISOString(),
    typographyOverride: snapshot.typographyOverride || {},
    avatarOverrides: { ...(snapshot.avatarOverridePaths || {}) },
    avatarFiles: collectExportAvatarFiles(snapshot.avatarOverridePaths || {}),
  };
  const exportsDir = join(LOCAL_CONFIG_DIR, 'exports');
  mkdirSync(exportsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const filePath = join(exportsDir, `hakiaura-config-${stamp}.json`);
  writeLocalJsonFile(filePath, exportPayload);
  return {
    filePath,
    slotCount: Object.keys(exportPayload.avatarOverrides).length,
    fileCount: Object.keys(exportPayload.avatarFiles).length,
  };
}

function importLocalConfigData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Config backup must be a JSON object');
  }
  if (data.schema && data.schema !== 'hakiaura.local-config') {
    throw new Error(`Unsupported config schema: ${data.schema}`);
  }
  if (data.version !== undefined && !(Number(data.version) >= 1 && Number(data.version) <= 1)) {
    throw new Error(`Unsupported config version: ${data.version}`);
  }
  const hasTypography = Object.prototype.hasOwnProperty.call(data, 'typographyOverride');
  const hasAvatars = Object.prototype.hasOwnProperty.call(data, 'avatarOverrides');
  if (!hasTypography && !hasAvatars) {
    throw new Error('Config backup contains neither typographyOverride nor avatarOverrides');
  }
  const typographySerialized = hasTypography ? sanitizeTypographyOverride(data.typographyOverride || {}) : null;
  const avatarOverrides = {};
  const pendingWrites = [];
  if (hasAvatars) {
    if (!data.avatarOverrides || typeof data.avatarOverrides !== 'object' || Array.isArray(data.avatarOverrides)) {
      throw new Error('avatarOverrides must be an object');
    }
    const files = data.avatarFiles && typeof data.avatarFiles === 'object' && !Array.isArray(data.avatarFiles)
      ? data.avatarFiles
      : {};
    const normalizedFiles = new Map();
    for (const [fileKey, entry] of Object.entries(files)) {
      const key = String(fileKey || '').replace(/\\/g, '/');
      normalizedFiles.set(key, entry);
    }
    const seenTargets = new Set();
    for (const [rawSlot, value] of Object.entries(data.avatarOverrides)) {
      const slot = String(rawSlot || '').trim().toLowerCase();
      if (!isSafeAvatarSlotName(slot)) {
        throw new Error(`Unknown avatar slot in backup: ${rawSlot}`);
      }
      if (value === null) {
        avatarOverrides[slot] = null;
        continue;
      }
      if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`Invalid avatar path for slot: ${slot}`);
      }
      const normalized = value.trim().replace(/\\/g, '/');
      const candidatePath = resolve(LOCAL_CONFIG_DIR, normalized);
      if (!isPathInsideDir(LOCAL_CONFIG_DIR, candidatePath)) {
        throw new Error(`Avatar path must stay inside .config/: ${normalized}`);
      }
      const ext = extname(normalized).toLowerCase();
      if (!AVATAR_EXTS.includes(ext)) {
        throw new Error(`Unsupported avatar image type in backup: ${ext || '(none)'}`);
      }
      const fileEntry = normalizedFiles.get(normalized);
      if (!fileEntry || typeof fileEntry !== 'object' || typeof fileEntry.dataBase64 !== 'string') {
        throw new Error(`Missing image data in backup for avatar: ${slot}`);
      }
      const content = decodeAvatarImage(ext, fileEntry.dataBase64);
      if (!seenTargets.has(normalized)) {
        seenTargets.add(normalized);
        pendingWrites.push({ targetPath: candidatePath, content });
      }
      avatarOverrides[slot] = normalized;
    }
  }
  for (const item of pendingWrites) {
    const candidatePath = resolve(LOCAL_CONFIG_DIR, item.targetPath);
    if (!isPathInsideDir(LOCAL_CONFIG_DIR, candidatePath)) {
      throw new Error('Avatar path must stay inside .config/');
    }
    writeLocalFileAtomic(candidatePath, item.content);
  }
  if (hasAvatars) {
    const avatarFile = resolveLocalAvatarsFile() || join(LOCAL_CONFIG_DIR, LOCAL_AVATARS_FILES[0]);
    writeLocalJsonFile(avatarFile, avatarOverrides);
  }
  if (hasTypography) {
    const typoFile = resolveLocalTypographyFile() || join(LOCAL_CONFIG_DIR, LOCAL_TYPOGRAPHY_FILES[0]);
    writeLocalFileAtomic(typoFile, typographySerialized);
  }
  return { typographyImported: hasTypography, avatarsImported: hasAvatars };
}

function clearLocalOverrides(scope = 'all') {
  const normalized = String(scope || 'all').trim().toLowerCase();
  const targets = normalized === 'all' ? ['typography', 'avatars'] : [normalized];
  for (const target of targets) {
    if (target === 'typography') {
      const filePath = resolveLocalTypographyFile() || join(LOCAL_CONFIG_DIR, LOCAL_TYPOGRAPHY_FILES[0]);
      writeLocalFileAtomic(filePath, '{}\n');
    } else if (target === 'avatars') {
      const filePath = resolveLocalAvatarsFile() || join(LOCAL_CONFIG_DIR, LOCAL_AVATARS_FILES[0]);
      writeLocalFileAtomic(filePath, '{}\n');
    } else {
      throw new Error(`Unsupported local override scope: ${target}`);
    }
  }
}

function readPluginManifestMeta() {
  try {
    const raw = readFileSync(join(PLUGIN_ROOT, 'plugin.json'), 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(raw);
    const repositoryUrl = String(data.repository || data.homepage || '').trim();
    const match = repositoryUrl.match(/github\.com\/([^/]+)\/([^/?#]+?)(?:\.git)?\/?$/i);
    return {
      version: String(data.version || '').trim().replace(/^v/i, ''),
      owner: match?.[1] || '',
      repo: match?.[2] || '',
      repositoryUrl,
    };
  } catch {
    return { version: '', owner: '', repo: '', repositoryUrl: '' };
  }
}

function parseSemver(version) {
  const match = String(version || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] || '',
  };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pa[key] > pb[key] ? 1 : -1;
  }
  if (pa.pre === pb.pre) return 0;
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}

function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

async function fetchTextWithTimeout(url, timeoutMs = 10000) {
  if (typeof fetch !== 'function') throw new Error('Global fetch is unavailable in this Node runtime');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Hakiaura-Update-Check',
        Accept: 'application/atom+xml, application/json, text/plain, */*',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

let updateCheckInFlight = null;

async function performUpdateCheck() {
  const meta = readPluginManifestMeta();
  const currentVersion = meta.version;
  const owner = meta.owner || 'ffainy';
  const repo = meta.repo || 'Hakiaura';
  const repositoryUrl = meta.repositoryUrl || `https://github.com/${owner}/${repo}`;
  const errors = [];
  let latestVersion = '';
  let latestTitle = '';
  let releaseUrl = `https://github.com/${owner}/${repo}/releases`;
  let publishedAt = '';
  let source = '';

  try {
    const xml = await fetchTextWithTimeout(`https://github.com/${owner}/${repo}/releases.atom`);
    const entryMatch = xml.match(/<entry\b[\s\S]*?<\/entry>/i);
    if (entryMatch) {
      const entry = entryMatch[0];
      const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = entry.match(/<link[^>]*href="([^"]+)"/i);
      const updatedMatch = entry.match(/<updated>([\s\S]*?)<\/updated>/i);
      latestTitle = decodeXmlEntities(titleMatch?.[1] || '').trim();
      const titleVersion = latestTitle.match(/v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/i);
      if (titleVersion) latestVersion = titleVersion[1];
      if (linkMatch?.[1]) releaseUrl = decodeXmlEntities(linkMatch[1]);
      if (updatedMatch?.[1]) publishedAt = updatedMatch[1].trim();
      if (latestVersion) source = 'releases';
    }
  } catch (err) {
    errors.push(`releases: ${err?.message || String(err)}`);
  }

  if (!latestVersion) {
    try {
      const raw = await fetchTextWithTimeout(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/plugin.json`);
      const data = JSON.parse(raw);
      const version = String(data.version || '').trim().replace(/^v/i, '');
      if (parseSemver(version)) {
        latestVersion = version;
        latestTitle = `v${version}`;
        source = 'manifest';
      }
    } catch (err) {
      errors.push(`manifest: ${err?.message || String(err)}`);
    }
  }

  if (!latestVersion || !parseSemver(latestVersion)) {
    return {
      ok: false,
      currentVersion,
      error: errors.join('; ') || 'Unable to resolve latest version',
      repositoryUrl,
      checkedAt: Date.now(),
    };
  }
  const currentParsed = parseSemver(currentVersion);
  const hasUpdate = Boolean(currentParsed && compareSemver(latestVersion, currentVersion) > 0);
  return {
    ok: true,
    currentVersion,
    latestVersion,
    latestTitle,
    hasUpdate,
    releaseUrl,
    publishedAt,
    source,
    repositoryUrl,
    checkedAt: Date.now(),
  };
}

async function checkForUpdates() {
  if (updateCheckInFlight) return updateCheckInFlight;
  const task = performUpdateCheck();
  updateCheckInFlight = task;
  try {
    return await task;
  } finally {
    if (updateCheckInFlight === task) updateCheckInFlight = null;
  }
}

function sanitizeTypographyOverride(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Typography override must be an object');
  }
  const allowed = new Set(['enabled', 'families', 'zones']);
  const cleaned = {};
  for (const [key, value] of Object.entries(input)) {
    if (key.startsWith('_') || key.startsWith('$')) continue;
    if (!allowed.has(key)) throw new Error(`Unsupported typography key: ${key}`);
    cleaned[key] = value;
  }
  if (Object.prototype.hasOwnProperty.call(cleaned, 'enabled') && typeof cleaned.enabled !== 'boolean') {
    throw new Error('enabled must be a boolean');
  }
  for (const key of ['families', 'zones']) {
    if (!Object.prototype.hasOwnProperty.call(cleaned, key)) continue;
    const value = cleaned[key];
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`${key} must be an object`);
    }
  }
  const serialized = `${JSON.stringify(cleaned, null, 2)}\n`;
  if (Buffer.byteLength(serialized, 'utf8') > LOCAL_CONFIG_MAX_BYTES) {
    throw new Error('Typography override is too large');
  }
  return serialized;
}

function readAllTypographyCss(fallback = { hostCss: '', gitTreeCss: '' }) {
  const filePath = resolveTypographyFile();
  if (!filePath) return { hostCss: '', gitTreeCss: '' };
  const res = loadAllTypographyCss(filePath, resolveLocalTypographyFile());
  if (res.ok) return { hostCss: res.hostCss, gitTreeCss: res.gitTreeCss };
  return fallback;
}

function computeHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.closed = false;
    this.onClose = null;
    this.listeners = new Map();

    ws.addEventListener('message', (evt) => {
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      if (msg.method) {
        for (const cb of this.listeners.get(msg.method) || []) {
          try {
            cb(msg.params);
          } catch {}
        }
        return;
      }
      const p = msg.id && this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    });

    const handleClosed = () => {
      if (this.closed) return;
      this.closed = true;
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error('CDP connection closed'));
      }
      this.pending.clear();
      if (this.onClose) this.onClose();
    };
    ws.addEventListener('close', handleClosed);
    ws.addEventListener('error', handleClosed);
  }

  static connect(wsUrl, timeoutMs = 3000) {
    return new Promise((resolvePromise, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error('CDP connect timeout'));
      }, timeoutMs);
      ws.addEventListener(
        'open',
        () => {
          clearTimeout(timer);
          resolvePromise(new CdpSession(ws));
        },
        { once: true },
      );
      ws.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          reject(new Error('CDP connect failed'));
        },
        { once: true },
      );
    });
  }

  send(method, params = {}, timeoutMs = 5000) {
    if (this.closed) return Promise.reject(new Error('CDP connection closed'));
    const id = this.nextId++;
    return new Promise((resolvePromise, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timeout`));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolvePromise, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: false,
    });
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res?.result?.value;
  }

  close() {
    if (!this.closed) {
      try {
        this.ws.close();
      } catch {}
    }
  }
}

function buildInjectExpression(themeBundle, css, js = '', typographyCss = '', pluginAssets = null, locales = {}) {
  const jsHash = computeHash(js + '\n---locales---\n' + JSON.stringify(locales));
  const themeCss = themeBundle?.hostCss || '';
  const themeManifest = themeBundle?.manifest || { activeId: DEFAULT_THEME_ID, activeScheme: 'dark', themes: [] };
  const logoIcons = pluginAssets?.logoIcons && typeof pluginAssets.logoIcons === 'object' ? pluginAssets.logoIcons : {};
  const toolbarSvgs = pluginAssets?.toolbarSvgs && typeof pluginAssets.toolbarSvgs === 'object' ? pluginAssets.toolbarSvgs : {};
  const avatars = pluginAssets?.avatars && typeof pluginAssets.avatars === 'object' ? pluginAssets.avatars : { user: '', hakimi: '' };
  const localConfig = pluginAssets?.localConfig && typeof pluginAssets.localConfig === 'object' ? pluginAssets.localConfig : null;
  const runtimeBlock = js.trim()
    ? `try {\n${js}\n} catch (err) { console.warn('[hakiaura] runtime error:', err); }`
    : '';
  return `(() => {
    try {
      if (window.top !== window) return { status: 'skipped-subframe' };
    } catch {
      return { status: 'skipped-subframe' };
    }
    const themeStyleId = ${JSON.stringify(THEME_STYLE_ID)};
    const styleId = ${JSON.stringify(STYLE_ID)};
    const typographyStyleId = ${JSON.stringify(TYPOGRAPHY_STYLE_ID)};
    const legacyStyleIds = ${JSON.stringify(LEGACY_STYLE_IDS)};
    const themeCss = ${JSON.stringify(themeCss)};
    const themeManifest = ${JSON.stringify(themeManifest)};
    const css = ${JSON.stringify(css)};
    const typographyCss = ${JSON.stringify(typographyCss)};
    const jsHash = ${JSON.stringify(jsHash)};
    const pluginIcons = ${JSON.stringify(logoIcons)};
    const toolbarSvgs = ${JSON.stringify(toolbarSvgs)};
    const avatars = ${JSON.stringify(avatars)};
    const localConfig = ${JSON.stringify(localConfig)};
    const localeBundles = ${JSON.stringify(locales)};
    const hasHostMarker = () => Boolean(
      window.electronNative ||
      window.nativeStorage ||
      window.__APP_CONFIG__ ||
      document.querySelector('[data-testid="app-logo-menu-trigger"], [data-testid="title-menu-bar"], [data-testid="sidebar-split"], .agy-home, link[href*="jetbox.css"]')
    );
    const cleanupLegacy = () => {
      if (globalThis.__agyUiTweaksHeadObserver) {
        try { globalThis.__agyUiTweaksHeadObserver.disconnect(); } catch {}
        delete globalThis.__agyUiTweaksHeadObserver;
      }
      if (typeof globalThis.__agyUiTweaksCleanup === 'function') {
        try { globalThis.__agyUiTweaksCleanup(); } catch {}
      }
      document.documentElement?.removeAttribute?.('data-agy-ui-tweaks');
      for (const lid of legacyStyleIds) {
        const oldEl = document.getElementById(lid);
        if (oldEl) oldEl.remove();
      }
    };
    const upsertStyle = (targetParent, id, text) => {
      let style = document.getElementById(id);
      if (!style) {
        style = document.createElement('style');
        style.id = id;
      }
      if (style.textContent !== text) style.textContent = text;
      if (style.parentNode !== targetParent) {
        targetParent.appendChild(style);
      }
    };
    const ensureStyleOrder = (targetParent) => {
      const ordered = [
        document.getElementById(themeStyleId),
        document.getElementById(styleId),
        document.getElementById(typographyStyleId),
      ].filter(Boolean);
      if (ordered.length === 0) return;
      let alreadyInOrder = targetParent.lastElementChild === ordered[ordered.length - 1];
      if (alreadyInOrder) {
        for (let i = 0; i < ordered.length - 1; i += 1) {
          if (ordered[i].nextElementSibling !== ordered[i + 1]) {
            alreadyInOrder = false;
            break;
          }
        }
      }
      if (!alreadyInOrder) {
        for (const el of ordered) targetParent.appendChild(el);
      }
    };
    const installHeadObserver = () => {
      if (globalThis.__hakiauraHeadObserver) {
        try { globalThis.__hakiauraHeadObserver.disconnect(); } catch {}
        globalThis.__hakiauraHeadObserver = null;
      }
      const head = document.head;
      if (!head || typeof MutationObserver !== 'function') return;
      let reorders = 0;
      const managedIds = new Set([themeStyleId, styleId, typographyStyleId]);
      const obs = new MutationObserver((mutations) => {
        if (reorders >= 10) {
          try { obs.disconnect(); } catch {}
          if (globalThis.__hakiauraHeadObserver === obs) globalThis.__hakiauraHeadObserver = null;
          return;
        }
        let touched = false;
        for (const m of mutations) {
          for (const node of m.addedNodes) {
            if (!node || node.nodeType !== 1) continue;
            if (managedIds.has(node.id)) continue;
            if (node.tagName === 'STYLE' || (node.tagName === 'LINK' && node.rel === 'stylesheet')) {
              touched = true;
              break;
            }
          }
          if (touched) break;
        }
        if (!touched) return;
        reorders += 1;
        ensureStyleOrder(head);
        if (reorders >= 10) {
          try { obs.disconnect(); } catch {}
          if (globalThis.__hakiauraHeadObserver === obs) globalThis.__hakiauraHeadObserver = null;
        }
      });
      obs.observe(head, { childList: true });
      globalThis.__hakiauraHeadObserver = obs;
    };
    const applyThemeAttrs = () => {
      const root = document.documentElement;
      if (!root) return;
      root.setAttribute('data-hakiaura', '1');
      if (themeManifest?.activeId) root.setAttribute('data-hakiaura-theme', themeManifest.activeId);
      if (themeManifest?.activeScheme) root.setAttribute('data-hakiaura-scheme', themeManifest.activeScheme);
      globalThis.__hakiauraThemeState = themeManifest;
    };
    const applyStyle = () => {
      const targetParent = document.head || document.documentElement;
      if (!targetParent) return false;
      cleanupLegacy();
      if (themeCss && themeCss.trim()) {
        upsertStyle(targetParent, themeStyleId, themeCss);
      }
      upsertStyle(targetParent, styleId, css);
      if (typographyCss && typographyCss.trim()) {
        upsertStyle(targetParent, typographyStyleId, typographyCss);
      } else {
        const existingTypo = document.getElementById(typographyStyleId);
        if (existingTypo) existingTypo.remove();
      }
      applyThemeAttrs();
      ensureStyleOrder(targetParent);
      installHeadObserver();
      return true;
    };
    const applyRuntime = () => {
      if (globalThis.__hakiauraRuntimeHash === jsHash) {
        globalThis.__hakiauraPluginIcons = pluginIcons;
        globalThis.__hakiauraToolbarSvgs = toolbarSvgs;
        globalThis.__hakiauraAvatars = avatars;
        globalThis.__hakiauraLocalConfig = localConfig;
        globalThis.__hakiauraLocaleBundles = localeBundles;
        globalThis.__hakiauraThemeState = themeManifest;
        try { globalThis.__hakiaura?.receiveLocalConfig?.(localConfig); } catch {}
        try { globalThis.__hakiaura?.notifyThemeUpdated?.(themeManifest); } catch {}
        try { globalThis.__hakiaura?.scheduleSync?.(); } catch {}
        return;
      }
      try { globalThis.__hakiauraCleanup?.(); } catch {}
      globalThis.__hakiauraPluginIcons = pluginIcons;
      globalThis.__hakiauraToolbarSvgs = toolbarSvgs;
      globalThis.__hakiauraAvatars = avatars;
      globalThis.__hakiauraLocalConfig = localConfig;
      globalThis.__hakiauraLocaleBundles = localeBundles;
      globalThis.__hakiauraThemeState = themeManifest;
      globalThis.__hakiauraRuntimeHash = jsHash;
      ${runtimeBlock}
    };
    const applyAll = () => {
      applyStyle();
      applyRuntime();
    };
    if (!hasHostMarker()) {
      if (document.readyState === 'loading') {
        if (!globalThis.__hakiauraPendingReady) {
          globalThis.__hakiauraPendingReady = true;
          document.addEventListener('DOMContentLoaded', () => {
            globalThis.__hakiauraPendingReady = false;
            if (hasHostMarker()) applyAll();
          }, { once: true });
        }
        return { status: 'deferred' };
      }
      return { status: 'skipped-non-host' };
    }
    if (document.head || document.documentElement) {
      applyAll();
    } else {
      document.addEventListener('DOMContentLoaded', applyAll, { once: true });
    }
    return { status: 'ok' };
  })()`;
}

function buildThemeOnlyExpression(themeBundle) {
  const themeCss = themeBundle?.hostCss || '';
  const themeManifest = themeBundle?.manifest || { activeId: DEFAULT_THEME_ID, activeScheme: 'dark', themes: [] };
  return `(() => {
    try {
      if (window.top !== window) return { status: 'skipped-subframe' };
    } catch {
      return { status: 'skipped-subframe' };
    }
    const targetParent = document.head || document.documentElement;
    if (!targetParent) return { status: 'no-head' };
    const themeStyleId = ${JSON.stringify(THEME_STYLE_ID)};
    const styleId = ${JSON.stringify(STYLE_ID)};
    const typographyStyleId = ${JSON.stringify(TYPOGRAPHY_STYLE_ID)};
    const themeCss = ${JSON.stringify(themeCss)};
    const themeManifest = ${JSON.stringify(themeManifest)};
    let style = document.getElementById(themeStyleId);
    if (!style) {
      style = document.createElement('style');
      style.id = themeStyleId;
      const baseStyle = document.getElementById(styleId);
      if (baseStyle && baseStyle.parentNode === targetParent) {
        targetParent.insertBefore(style, baseStyle);
      } else {
        targetParent.appendChild(style);
      }
    }
    if (style.textContent !== themeCss) style.textContent = themeCss;
    const root = document.documentElement;
    if (root) {
      root.setAttribute('data-hakiaura', '1');
      if (themeManifest?.activeId) root.setAttribute('data-hakiaura-theme', themeManifest.activeId);
      if (themeManifest?.activeScheme) root.setAttribute('data-hakiaura-scheme', themeManifest.activeScheme);
    }
    globalThis.__hakiauraThemeState = themeManifest;
    const ordered = [
      document.getElementById(themeStyleId),
      document.getElementById(styleId),
      document.getElementById(typographyStyleId),
    ].filter(Boolean);
    if (ordered.length > 0 && targetParent.lastElementChild !== ordered[ordered.length - 1]) {
      for (const el of ordered) targetParent.appendChild(el);
    }
    try { globalThis.__hakiaura?.notifyThemeUpdated?.(themeManifest); } catch {}
    return { status: 'ok', theme: themeManifest.activeId };
  })()`;
}

const REMOVE_EXPRESSION = `(() => {
  let hadRuntime = false;
  if (globalThis.__hakiauraHeadObserver) {
    hadRuntime = true;
    try { globalThis.__hakiauraHeadObserver.disconnect(); } catch {}
    delete globalThis.__hakiauraHeadObserver;
  }
  if (globalThis.__agyUiTweaksHeadObserver) {
    hadRuntime = true;
    try { globalThis.__agyUiTweaksHeadObserver.disconnect(); } catch {}
    delete globalThis.__agyUiTweaksHeadObserver;
  }
  if (typeof globalThis.__hakiauraCleanup === 'function') {
    hadRuntime = true;
    try { globalThis.__hakiauraCleanup(); } catch {}
  }
  if (typeof globalThis.__agyUiTweaksCleanup === 'function') {
    hadRuntime = true;
    try { globalThis.__agyUiTweaksCleanup(); } catch {}
  }
  for (const attr of ['data-hakiaura', 'data-hakiaura-theme', 'data-hakiaura-scheme', 'data-hakiaura-locale', 'data-agy-ui-tweaks']) {
    if (document.documentElement?.hasAttribute?.(attr)) {
      hadRuntime = true;
      document.documentElement.removeAttribute(attr);
    }
  }
  for (const key of [
    '__hakiauraRuntimeHash',
    '__hakiauraPluginIcons',
    '__hakiauraToolbarSvgs',
    '__hakiauraAvatars',
    '__hakiauraLocalConfig',
    '__hakiauraLocaleBundles',
    '__hakiauraThemeState',
    '__agyUiTweaksRuntimeHash',
    '__agyUiTweaksPluginIcons',
    '__agyUiTweaksToolbarSvgs',
    '__agyUiTweaksAvatars',
  ]) {
    if (key in globalThis) {
      hadRuntime = true;
      delete globalThis[key];
    }
  }
  const styleIds = [${JSON.stringify(THEME_STYLE_ID)}, ${JSON.stringify(STYLE_ID)}, ${JSON.stringify(TYPOGRAPHY_STYLE_ID)}, ...${JSON.stringify(LEGACY_STYLE_IDS)}];
  let hadStyle = false;
  for (const id of styleIds) {
    const el = document.getElementById(id);
    if (el) {
      hadStyle = true;
      el.remove();
    }
  }
  return { removed: Boolean(hadStyle || hadRuntime) };
})()`;

function buildIframeStyleInjectExpression(cssText = '', styleId = TYPOGRAPHY_STYLE_ID, legacyIds = []) {
  return `(() => {
    const styleId = ${JSON.stringify(styleId)};
    const legacyIds = ${JSON.stringify(legacyIds)};
    const cssText = ${JSON.stringify(cssText)};
    const apply = () => {
      const targetParent = document.head || document.documentElement;
      if (!targetParent) return false;
      for (const lid of legacyIds) {
        if (lid !== styleId) {
          const oldEl = document.getElementById(lid);
          if (oldEl) oldEl.remove();
        }
      }
      const existing = document.getElementById(styleId);
      if (!cssText || !cssText.trim()) {
        if (existing) existing.remove();
        return true;
      }
      const style = existing || document.createElement('style');
      if (!existing) style.id = styleId;
      if (style.textContent !== cssText) style.textContent = cssText;
      if (style.parentNode !== targetParent || targetParent.lastElementChild !== style) {
        targetParent.appendChild(style);
      }
      return true;
    };
    if (document.head || document.documentElement) {
      apply();
      return { status: 'ok' };
    }
    document.addEventListener('DOMContentLoaded', apply, { once: true });
    return { status: 'deferred' };
  })()`;
}

function buildIframeStyleRemoveExpression(styleId = TYPOGRAPHY_STYLE_ID, legacyIds = []) {
  return `(() => {
    let hadStyle = false;
    for (const id of [${JSON.stringify(styleId)}, ...${JSON.stringify(legacyIds)}]) {
      const el = document.getElementById(id);
      if (el) {
        hadStyle = true;
        el.remove();
      }
    }
    return { removed: hadStyle };
  })()`;
}

function buildPluginIframeSyncExpression({ themeCss = '', scheme = '', grainSpec = null, dotGrid = true, typoCss = null, includeTypo = false } = {}) {
  return `(() => {
    const themeStyleId = ${JSON.stringify(THEME_STYLE_ID)};
    const typoStyleId = ${JSON.stringify(TYPOGRAPHY_STYLE_ID)};
    const grainStyleId = 'hakiaura-conv-grain-style';
    const legacyIds = ${JSON.stringify(LEGACY_STYLE_IDS)};
    const themeCss = ${JSON.stringify(themeCss)};
    const scheme = ${JSON.stringify(scheme)};
    const grainSpec = ${JSON.stringify(grainSpec || null)};
    const dotGridEnabled = ${JSON.stringify(Boolean(dotGrid))};
    const includeTypo = ${JSON.stringify(Boolean(includeTypo))};
    const typoCss = ${JSON.stringify(typoCss || '')};

    const syncPluginDotGrid = () => {
      const root = document.documentElement;
      if (!root) return;
      root.setAttribute('data-hakiaura-dot-grid', dotGridEnabled ? '1' : '0');
      let dt = window.__hakiauraPluginDotGrid;
      if (!dotGridEnabled) {
        if (dt) {
          if (dt.raf) cancelAnimationFrame(dt.raf);
          try { document.removeEventListener('pointermove', dt.onMove); } catch {}
          try { document.removeEventListener('pointerleave', dt.onLeave); } catch {}
          try { window.removeEventListener('blur', dt.onLeave); } catch {}
          delete window.__hakiauraPluginDotGrid;
        }
        root.style.setProperty('--hakiaura-dot-active', '0');
        return;
      }
      if (dt) return;
      const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;
      dt = { raf: 0, x: 0, y: 0, onMove: null, onLeave: null };
      const flush = () => {
        dt.raf = 0;
        root.style.setProperty('--hakiaura-dot-x', dt.x.toFixed(1) + 'px');
        root.style.setProperty('--hakiaura-dot-y', dt.y.toFixed(1) + 'px');
        root.style.setProperty('--hakiaura-dot-active', '1');
      };
      dt.onMove = (ev) => {
        dt.x = ev.clientX;
        dt.y = ev.clientY;
        if (!dt.raf) dt.raf = requestAnimationFrame(flush);
      };
      dt.onLeave = () => {
        if (dt.raf) { cancelAnimationFrame(dt.raf); dt.raf = 0; }
        root.style.setProperty('--hakiaura-dot-active', '0');
      };
      document.addEventListener('pointermove', dt.onMove, { passive: true });
      document.addEventListener('pointerleave', dt.onLeave, { passive: true });
      window.addEventListener('blur', dt.onLeave, { passive: true });
      window.__hakiauraPluginDotGrid = dt;
    };

    const syncPluginGrain = () => {
      if (!grainSpec || typeof document === 'undefined') return;
      const root = document.documentElement;
      if (!root) return;
      const TILE_SIZE = 512;
      const BASE_SEED = 20261223;
      const MAX_GRAIN_DPR = 2;
      const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
      const parseColor01 = (str, fallback) => {
        const s = String(str || '').trim();
        if (!s) return fallback;
        const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (hex) {
          let h = hex[1];
          if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
          const n = parseInt(h, 16);
          return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
        }
        const rgb = s.match(/rgba?\\(\\s*([\\d.]+)[\\s,]+([\\d.]+)[\\s,]+([\\d.]+)/i);
        if (rgb) {
          return [clamp01(parseFloat(rgb[1]) / 255), clamp01(parseFloat(rgb[2]) / 255), clamp01(parseFloat(rgb[3]) / 255)];
        }
        return fallback;
      };
      const isLight = Boolean(grainSpec.isLight);
      const bgBase = parseColor01(grainSpec.bgBase, isLight ? [250 / 255, 246 / 255, 239 / 255] : [19 / 255, 26 / 255, 20 / 255]);
      const dustCol = parseColor01(grainSpec.dustCol, isLight ? [0.72, 0.54, 0.34] : [0.94, 0.90, 0.74]);
      const sig = \`\${isLight ? 'L' : 'D'}|\${bgBase.map((v) => Math.round(v * 255)).join(',')}\|\${dustCol.map((v) => Math.round(v * 255)).join(',')}\`;
      const getDpr = () => Math.min(Math.max(1, window.devicePixelRatio || 1), MAX_GRAIN_DPR);

      let st = window.__hakiauraPluginGrain;
      if (!st) {
        st = { sig: '', blobUrl: null, imageUrl: '', dpr: 0, genId: 0, onResize: null };
        window.__hakiauraPluginGrain = st;
      }

      const writeGrainStyle = () => {
        if (!st.imageUrl) return;
        const dpr = getDpr();
        st.dpr = dpr;
        const tileCssPx = (TILE_SIZE / dpr).toFixed(2);
        const parent = document.head || root;
        let el = document.getElementById(grainStyleId);
        if (!el) {
          el = document.createElement('style');
          el.id = grainStyleId;
          parent.appendChild(el);
        }
        const nextCss = \`:root{--hakiaura-conv-grain-image:url("\${st.imageUrl}");--hakiaura-conv-grain-size:\${tileCssPx}px \${tileCssPx}px;}\`;
        if (el.textContent !== nextCss) el.textContent = nextCss;
        root.setAttribute('data-hakiaura-grain', '1');
      };

      if (!st.onResize) {
        st.onResize = () => {
          if (st.imageUrl && getDpr() !== st.dpr) writeGrainStyle();
        };
        window.addEventListener('resize', st.onResize, { passive: true });
      }

      if (st.sig === sig && st.imageUrl) {
        if (getDpr() !== st.dpr || !document.getElementById(grainStyleId)) writeGrainStyle();
        return;
      }

      st.sig = sig;
      const genId = (st.genId += 1);

      const hashU32 = (n) => {
        let t = n >>> 0;
        t = Math.imul(t ^ (t >>> 16), 0x7feb352d);
        t = Math.imul(t ^ (t >>> 15), 0x846ca68b);
        return (t ^ (t >>> 16)) >>> 0;
      };
      const hashF = (n) => (hashU32(n) >>> 8) / 16777216;
      const hash2D = (x, y, salt) =>
        hashF(((Math.imul(x >>> 0, 374761393) ^ Math.imul(y >>> 0, 668265263)) ^ (salt >>> 0)) >>> 0);

      const canvas = document.createElement('canvas');
      canvas.width = TILE_SIZE;
      canvas.height = TILE_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const imgData = ctx.createImageData(TILE_SIZE, TILE_SIZE);
      const data = imgData.data;
      const [baseR, baseG, baseB] = bgBase;
      const [dustR, dustG, dustB] = dustCol;

      // Exact OKLab-matched unified grain formula (synced with 29-conv-atmosphere.js & 60-home-stage.js)
      const jitterAmp = isLight ? 10.5 / 255 : 7.0 / 255;
      const grainCoverage = isLight ? 0.044 : 0.038;
      const fiberR = dustR * 0.52;
      const fiberG = dustG * 0.52;
      const fiberB = dustB * 0.52;
      const saltJitter = (BASE_SEED ^ 0x9e3779b9) >>> 0;
      const saltTile = (0xc2b2ae35 ^ BASE_SEED) >>> 0;
      const saltDust = (BASE_SEED ^ 0x1b873593) >>> 0;

      const invPosR = 1 / Math.max(1e-5, 1 - baseR);
      const invPosG = 1 / Math.max(1e-5, 1 - baseG);
      const invPosB = 1 / Math.max(1e-5, 1 - baseB);
      const invNegR = 1 / Math.max(1e-5, baseR);
      const invNegG = 1 / Math.max(1e-5, baseG);
      const invNegB = 1 / Math.max(1e-5, baseB);

      let off = 0;
      for (let y = 0; y < TILE_SIZE; y += 1) {
        const yRow = y * TILE_SIZE;
        for (let x = 0; x < TILE_SIZE; x += 1) {
          let r = baseR;
          let g = baseG;
          let b = baseB;

          const jitter = (hash2D(x, y, saltJitter) - 0.5) * jitterAmp;
          r += jitter;
          g += jitter;
          b += jitter;

          const gHash = hashF(((yRow + x) ^ saltTile) >>> 0);
          if (gHash < grainCoverage) {
            if (isLight) {
              if (gHash < grainCoverage * 0.75) {
                r += (fiberR - r) * 0.046;
                g += (fiberG - g) * 0.046;
                b += (fiberB - b) * 0.046;
              } else {
                const hi = 4.0 / 255;
                r += hi;
                g += hi;
                b += hi;
              }
            } else {
              const delta = (gHash < grainCoverage * 0.5 ? -4.2 : 4.6) / 255;
              r += delta;
              g += delta;
              b += delta;
            }
          }

          const skyDust = hash2D(x, y, saltDust);
          if (skyDust > 0.9992) {
            const dustBright = (skyDust - 0.9992) / 0.0008;
            if (isLight) {
              const mixA = 0.28 * dustBright;
              r += (dustR - r) * mixA;
              g += (dustG - g) * mixA;
              b += (dustB - b) * mixA;
            } else {
              const addA = 0.085 * dustBright;
              r += dustR * addA;
              g += dustG * addA;
              b += dustB * addA;
            }
          }

          const dr = clamp01(r) - baseR;
          const dg = clamp01(g) - baseG;
          const db = clamp01(b) - baseB;

          let minA = 0;
          if (dr > 0) { const a = dr * invPosR; if (a > minA) minA = a; }
          else if (dr < 0) { const a = -dr * invNegR; if (a > minA) minA = a; }
          if (dg > 0) { const a = dg * invPosG; if (a > minA) minA = a; }
          else if (dg < 0) { const a = -dg * invNegG; if (a > minA) minA = a; }
          if (db > 0) { const a = db * invPosB; if (a > minA) minA = a; }
          else if (db < 0) { const a = -db * invNegB; if (a > minA) minA = a; }

          if (minA > 0.0004) {
            const alpha8 = Math.min(255, Math.ceil(minA * 255));
            const invAq = 255 / alpha8;
            data[off] = Math.round(clamp01(baseR + dr * invAq) * 255);
            data[off + 1] = Math.round(clamp01(baseG + dg * invAq) * 255);
            data[off + 2] = Math.round(clamp01(baseB + db * invAq) * 255);
            data[off + 3] = alpha8;
          }
          off += 4;
        }
      }
      ctx.putImageData(imgData, 0, 0);

      const applyUrl = (url, isBlob) => {
        if (genId !== st.genId) {
          if (isBlob) { try { URL.revokeObjectURL(url); } catch {} }
          return;
        }
        const prevBlob = st.blobUrl;
        st.blobUrl = isBlob ? url : null;
        st.imageUrl = url;
        writeGrainStyle();
        if (prevBlob && prevBlob !== url) {
          try { URL.revokeObjectURL(prevBlob); } catch {}
        }
      };

      const fallbackDataUrl = () => {
        if (genId !== st.genId) return;
        try { applyUrl(canvas.toDataURL('image/png'), false); } catch {}
      };

      if (typeof canvas.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        canvas.toBlob((blob) => {
          if (genId !== st.genId) return;
          if (!blob) { fallbackDataUrl(); return; }
          const blobUrl = URL.createObjectURL(blob);
          const probe = new Image();
          probe.onload = () => {
            if (genId !== st.genId) { try { URL.revokeObjectURL(blobUrl); } catch {} return; }
            applyUrl(blobUrl, true);
          };
          probe.onerror = () => {
            try { URL.revokeObjectURL(blobUrl); } catch {}
            fallbackDataUrl();
          };
          probe.src = blobUrl;
        }, 'image/png');
      } else {
        fallbackDataUrl();
      }
    };

    const apply = () => {
      const targetParent = document.head || document.documentElement;
      if (!targetParent) return false;
      for (const lid of legacyIds) {
        if (lid !== themeStyleId && lid !== typoStyleId) {
          const oldEl = document.getElementById(lid);
          if (oldEl) oldEl.remove();
        }
      }
      if (themeCss && themeCss.trim()) {
        let style = document.getElementById(themeStyleId);
        if (!style) {
          style = document.createElement('style');
          style.id = themeStyleId;
          const typoEl = document.getElementById(typoStyleId);
          if (typoEl && typoEl.parentNode === targetParent) {
            targetParent.insertBefore(style, typoEl);
          } else {
            targetParent.appendChild(style);
          }
        }
        if (style.textContent !== themeCss) style.textContent = themeCss;
      }
      if (includeTypo) {
        const existingTypo = document.getElementById(typoStyleId);
        if (!typoCss || !typoCss.trim()) {
          if (existingTypo) existingTypo.remove();
        } else {
          const style = existingTypo || document.createElement('style');
          if (!existingTypo) style.id = typoStyleId;
          if (style.textContent !== typoCss) style.textContent = typoCss;
          if (style.parentNode !== targetParent || targetParent.lastElementChild !== style) {
            targetParent.appendChild(style);
          }
        }
      }
      if (scheme === 'light' || scheme === 'dark') {
        document.documentElement?.setAttribute?.('data-theme', scheme);
      }
      try { syncPluginGrain(); } catch {}
      try { syncPluginDotGrid(); } catch {}
      try { window.postMessage({ type: 'theme-change', scheme }, '*'); } catch {}
      return true;
    };
    if (document.head || document.documentElement) {
      apply();
      return { status: 'ok' };
    }
    document.addEventListener('DOMContentLoaded', apply, { once: true });
    return { status: 'deferred' };
  })()`;
}

function buildPluginIframeRemoveExpression(styleIds = []) {
  return `(() => {
    let hadStyle = false;
    for (const id of [...${JSON.stringify(styleIds)}, 'hakiaura-conv-grain-style']) {
      const el = document.getElementById(id);
      if (el) {
        hadStyle = true;
        el.remove();
      }
    }
    document.documentElement?.removeAttribute?.('data-hakiaura-grain');
    document.documentElement?.removeAttribute?.('data-hakiaura-dot-grid');
    document.documentElement?.style?.removeProperty?.('--hakiaura-dot-active');
    document.documentElement?.style?.removeProperty?.('--hakiaura-dot-x');
    document.documentElement?.style?.removeProperty?.('--hakiaura-dot-y');
    const dt = window.__hakiauraPluginDotGrid;
    if (dt) {
      if (dt.raf) { try { cancelAnimationFrame(dt.raf); } catch {} }
      if (dt.onMove) { try { document.removeEventListener('pointermove', dt.onMove); } catch {} }
      if (dt.onLeave) {
        try { document.removeEventListener('pointerleave', dt.onLeave); } catch {}
        try { window.removeEventListener('blur', dt.onLeave); } catch {}
      }
      delete window.__hakiauraPluginDotGrid;
    }
    const st = window.__hakiauraPluginGrain;
    if (st) {
      st.genId = (st.genId || 0) + 1;
      if (st.onResize) {
        try { window.removeEventListener('resize', st.onResize); } catch {}
      }
      if (st.blobUrl) {
        try { URL.revokeObjectURL(st.blobUrl); } catch {}
      }
      delete window.__hakiauraPluginGrain;
    }
    if (hadStyle) {
      try { window.postMessage({ type: 'theme-change' }, '*'); } catch {}
    }
    return { removed: hadStyle };
  })()`;
}

async function listManagedTargets(port) {
  const res = await httpGet('127.0.0.1', port, '/json/list', 2000);
  const targets = JSON.parse(res.body);
  if (!Array.isArray(targets)) return { hostTargets: [], gitTreeTargets: [], swarmTargets: [], pluginTargets: [] };
  return {
    hostTargets: targets.filter(isHostPageTarget),
    gitTreeTargets: targets.filter(isGitTreeIframeTarget),
    swarmTargets: targets.filter(isSwarmIframeTarget),
    pluginTargets: targets.filter(isOtherPluginIframeTarget),
  };
}

function buildInspectFontsExpression(definitions = ZONE_DEFINITIONS) {
  const zones = definitions.map((d) => ({
    path: d.path,
    description: d.description,
    inspectSelector: d.inspectSelector,
  }));
  return `(() => {
    const zones = ${JSON.stringify(zones)};
    const styleOrder = [];
    const headChildren = document.head ? Array.from(document.head.children) : [];
    headChildren.forEach((node, idx) => {
      if (node.tagName === 'STYLE' || (node.tagName === 'LINK' && node.rel === 'stylesheet')) {
        if (node.id || node.href) {
          styleOrder.push({ index: idx, tag: node.tagName, id: node.id || null, href: node.href || null });
        }
      }
    });
    const results = zones.map((z) => {
      let els = [];
      try {
        els = Array.from(document.querySelectorAll(z.inspectSelector));
      } catch (err) {
        return { path: z.path, count: 0, error: err?.message || String(err) };
      }
      const first = els[0] || null;
      if (!first) {
        return { path: z.path, count: 0, sample: null };
      }
      const cs = getComputedStyle(first);
      return {
        path: z.path,
        count: els.length,
        sample: {
          tag: first.tagName,
          fontFamily: cs.fontFamily,
          fontSize: cs.fontSize,
          fontWeight: cs.fontWeight,
          lineHeight: cs.lineHeight,
        },
      };
    });
    return {
      url: location.href,
      styleOrder,
      results,
    };
  })()`;
}

function runInitConfigCli() {
  mkdirSync(LOCAL_CONFIG_DIR, { recursive: true });
  const typographyPath = join(LOCAL_CONFIG_DIR, 'typography.json');
  const avatarsPath = join(LOCAL_CONFIG_DIR, 'avatars.json');
  const wrote = [];
  if (!existsSync(typographyPath)) {
    const starter = {
      families: {},
      zones: {},
    };
    writeFileSync(typographyPath, `${JSON.stringify(starter, null, 2)}\n`, 'utf8');
    wrote.push(typographyPath);
  }
  if (!existsSync(avatarsPath)) {
    const starter = {
      _comment: 'Map avatar slots (user, hakimi, happy, thinking, error, neon, carbon, helium, hydrogen, argon, gemini, opus, sonnet, haiku, claude-thinking, claude-error, deepseek, deepseek-thinking, deepseek-error, or any custom <model>, <model>-thinking, <model>-error) to image paths relative to .config/ (e.g. "user": "avatars/me.png"). Use null to hide a slot. Keys starting with _ are ignored.',
    };
    writeFileSync(avatarsPath, `${JSON.stringify(starter, null, 2)}\n`, 'utf8');
    wrote.push(avatarsPath);
  }
  if (wrote.length === 0) {
    console.log(`[${PLUGIN_NAME}] Local config already exists in ${LOCAL_CONFIG_DIR}`);
  } else {
    for (const file of wrote) console.log(`[${PLUGIN_NAME}] Created ${file}`);
  }
  process.exit(0);
}

function runPrintCssCli() {
  const filePath = resolveTypographyFile();
  if (!filePath) {
    console.error(`[${PLUGIN_NAME}] No typography.jsonc or typography.json found in ${PLUGIN_ROOT}`);
    process.exit(1);
  }
  const overridePath = resolveLocalTypographyFile();
  const res = loadAllTypographyCss(filePath, overridePath);
  if (!res.ok) {
    console.error(`[${PLUGIN_NAME}] Typography compile failed: ${res.error}`);
    process.exit(1);
  }
  if (!res.hostCss.trim() && !res.gitTreeCss.trim()) {
    console.log(`/* [${PLUGIN_NAME}] Typography disabled or all fields are null/empty (${basename(filePath)}) */`);
  } else {
    if (res.hostCss.trim()) process.stdout.write(res.hostCss);
    if (res.gitTreeCss.trim()) {
      if (res.hostCss.trim()) process.stdout.write('\n/* === Git Tree iframe CSS === */\n');
      process.stdout.write(res.gitTreeCss);
    }
  }
  process.exit(0);
}

function runListThemesCli() {
  const bundle = loadCompiledThemeBundle();
  console.log(`Active theme: ${bundle.manifest.activeId} (${bundle.manifest.activeScheme})`);
  console.log(`User themes dir: ${USER_THEMES_DIR}`);
  for (const t of bundle.discovery.themes) {
    const mark = t.id === bundle.manifest.activeId ? '*' : ' ';
    console.log(`${mark} ${t.id.padEnd(18)} [${t.scheme.padEnd(5)}] (${t.source.padEnd(7)}) ${t.label} — ${t.name}`);
  }
  if (bundle.discovery.errors.length > 0) {
    console.error('\nLoad errors:');
    for (const e of bundle.discovery.errors) {
      console.error(`  - ${e.filePath}: ${e.error}`);
    }
    process.exit(1);
  }
  process.exit(0);
}

function runPrintThemeCli() {
  const idx = process.argv.indexOf('--print-theme');
  const requestedId = idx >= 0 && process.argv[idx + 1] && !process.argv[idx + 1].startsWith('-')
    ? process.argv[idx + 1]
    : '';
  const bundle = loadCompiledThemeBundle(requestedId);
  if (!bundle.active) {
    console.error(`[${PLUGIN_NAME}] No themes found in ${THEMES_DIR}`);
    process.exit(1);
  }
  process.stdout.write(bundle.hostCss);
  process.stdout.write('\n/* === Swarm Iframe Bridge === */\n');
  process.stdout.write(bundle.swarmCss);
  process.exit(0);
}

function runCheckThemeCli() {
  const bundle = loadCompiledThemeBundle();
  let issues = 0;

  if (bundle.discovery.errors.length > 0) {
    for (const e of bundle.discovery.errors) {
      console.error(`[error] theme parse failed (${e.filePath}): ${e.error}`);
      issues += 1;
    }
  }

  for (const theme of bundle.discovery.themes) {
    for (const mode of ['harmonized', 'vivid']) {
      const compiled = compileTheme(theme, { modelSpec: bundle.discovery.modelSpec, modelColorMode: mode });
      if (mode === 'harmonized') {
        console.log(`[ok] theme "${theme.id}" (${theme.scheme}) compiled (${compiled.hostCss.length} bytes host, ${compiled.swarmCss.length} bytes swarm)`);
        for (const w of compiled.warnings) {
          console.warn(`[warn] contrast: ${w}`);
        }
      }
    }
  }

  // Static audit: styles/*.css should have zero theme-hardcoded hex/rgba colors
  // (allowed: pure black/white mask-image stops, var(--hakiaura-*) fallbacks are also flagged so styles stay clean)
  const cssFiles = readSortedDirFiles(STYLES_DIR, '.css');
  for (const name of cssFiles) {
    const full = join(STYLES_DIR, name);
    const lines = readFileSync(full, 'utf8').split(/\r?\n/);
    let inComment = false;
    for (let i = 0; i < lines.length; i += 1) {
      let line = lines[i];
      if (inComment) {
        const end = line.indexOf('*/');
        if (end === -1) continue;
        line = line.slice(end + 2);
        inComment = false;
      }
      while (true) {
        const start = line.indexOf('/*');
        if (start === -1) break;
        const end = line.indexOf('*/', start + 2);
        if (end === -1) {
          line = line.slice(0, start);
          inComment = true;
          break;
        }
        line = line.slice(0, start) + line.slice(end + 2);
      }
      const trimmed = line.trim();
      if (!trimmed) continue;
      // Ignore pure alpha-mask gradients using black (rgba(0, 0, 0, ...)) inside mask-image
      const stripped = trimmed
        .replace(/rgba?\(\s*var\(--hakiaura-[a-z0-9_-]+\)(?:\s*,\s*[\d.]+)?\s*\)/gi, '')
        .replace(/rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*[\d.]+\s*\)/gi, '')
        .replace(/rgba?\(\s*255\s*,\s*255\s*,\s*255\s*,\s*0(?:\.0+)?\s*\)/gi, '');
      const hexMatch = stripped.match(/#[0-9a-fA-F]{3,8}\b/);
      const rgbMatch = stripped.match(/rgba?\s*\(\s*\d/);
      if (hexMatch || rgbMatch) {
        console.error(`[hardcoded-color] styles/${name}:${i + 1}: ${trimmed}`);
        issues += 1;
      }
    }
  }

  if (issues > 0) {
    console.error(`\n[check-theme] Found ${issues} issue(s).`);
    process.exit(1);
  }
  console.log('\n[check-theme] All themes & styles passed cleanly!');
  process.exit(0);
}

async function runCli(mode, extraArg = '') {
  if (mode === 'set-theme') {
    const discovery = discoverThemes(THEMES_DIR, USER_THEMES_DIR);
    const targetId = String(extraArg || '').trim().toLowerCase();
    if (!targetId || !discovery.byId.has(targetId)) {
      console.error(`[${PLUGIN_NAME}] Unknown theme "${targetId}". Available: ${discovery.themes.map((t) => t.id).join(', ')}`);
      process.exit(1);
    }
    const saved = writePersistedState({ activeTheme: targetId });
    if (!saved.ok) {
      console.error(`[${PLUGIN_NAME}] Failed to persist theme: ${saved.error}`);
      process.exit(1);
    }
    console.log(`[${PLUGIN_NAME}] Saved activeTheme="${targetId}" to ${USER_STATE_FILE}`);
  }

  const port = readActivePort();
  if (!port) {
    if (mode === 'set-theme') process.exit(0);
    console.error(`[${PLUGIN_NAME}] DevToolsActivePort not found at ${PORT_FILE}`);
    process.exit(1);
  }
  let managed;
  try {
    managed = await listManagedTargets(port);
  } catch (err) {
    if (mode === 'set-theme') process.exit(0);
    console.error(`[${PLUGIN_NAME}] Failed to query CDP on port ${port}: ${err?.message || err}`);
    process.exit(1);
  }
  const { hostTargets, gitTreeTargets, swarmTargets, pluginTargets = [] } = managed;
  if (hostTargets.length === 0 && gitTreeTargets.length === 0 && swarmTargets.length === 0 && pluginTargets.length === 0) {
    if (mode === 'set-theme') process.exit(0);
    console.error(`[${PLUGIN_NAME}] No Antigravity host pages or plugin frames found on port ${port}`);
    process.exit(1);
  }

  const allTypo = mode === 'once' ? readAllTypographyCss() : { hostCss: '', gitTreeCss: '' };
  const pluginAssets = mode === 'once' ? collectPluginToolbarAssets() : null;
  const themeBundle = mode === 'once' || mode === 'set-theme' ? loadCompiledThemeBundle(mode === 'set-theme' ? extraArg : '') : null;
  const tasks = [];

  for (const target of hostTargets) {
    const expr = mode === 'remove'
      ? REMOVE_EXPRESSION
      : mode === 'inspect-fonts'
        ? buildInspectFontsExpression(ZONE_DEFINITIONS)
        : mode === 'set-theme'
          ? buildThemeOnlyExpression(themeBundle)
          : buildInjectExpression(themeBundle, readCss(), readJs(), allTypo.hostCss, pluginAssets, readLocales());
    tasks.push({ target, kind: 'host', expr });
  }
  for (const target of gitTreeTargets) {
    const expr = mode === 'remove'
      ? buildPluginIframeRemoveExpression([THEME_STYLE_ID, TYPOGRAPHY_STYLE_ID, ...LEGACY_STYLE_IDS])
      : mode === 'inspect-fonts'
        ? buildInspectFontsExpression(GIT_TREE_ZONE_DEFINITIONS)
        : mode === 'set-theme'
          ? buildPluginIframeSyncExpression({
              themeCss: themeBundle?.pluginCss || '',
              scheme: themeBundle?.manifest?.activeScheme || '',
              grainSpec: themeBundle?.grainSpec || null,
              includeTypo: false,
            })
          : buildPluginIframeSyncExpression({
              themeCss: themeBundle?.pluginCss || '',
              scheme: themeBundle?.manifest?.activeScheme || '',
              grainSpec: themeBundle?.grainSpec || null,
              typoCss: allTypo.gitTreeCss,
              includeTypo: true,
            });
    tasks.push({ target, kind: 'git-tree', expr });
  }
  for (const target of pluginTargets) {
    if (mode === 'inspect-fonts') continue;
    const expr = mode === 'remove'
      ? buildPluginIframeRemoveExpression([THEME_STYLE_ID, ...LEGACY_STYLE_IDS])
      : buildPluginIframeSyncExpression({
          themeCss: themeBundle?.pluginCss || '',
          scheme: themeBundle?.manifest?.activeScheme || '',
          grainSpec: themeBundle?.grainSpec || null,
          includeTypo: false,
        });
    tasks.push({ target, kind: 'plugin', expr });
  }
  for (const target of swarmTargets) {
    if (mode === 'inspect-fonts') continue;
    const expr = mode === 'remove'
      ? buildIframeStyleRemoveExpression(SWARM_STYLE_ID, LEGACY_STYLE_IDS)
      : buildIframeStyleInjectExpression(themeBundle?.swarmCss || '', SWARM_STYLE_ID, LEGACY_STYLE_IDS);
    tasks.push({ target, kind: 'swarm', expr });
  }

  let okCount = 0;
  for (const item of tasks) {
    const { target, kind, expr } = item;
    let session = null;
    try {
      session = await CdpSession.connect(target.webSocketDebuggerUrl);
      const res = await session.evaluate(expr);
      const label = target.title || target.url;
      if (mode === 'remove') {
        console.log(`[${PLUGIN_NAME}] [${kind}] ${label}: removed=${Boolean(res?.removed)}`);
      } else if (mode === 'inspect-fonts') {
        console.log(`=== [${kind}] ${label} ===`);
        const interesting = (res?.styleOrder || []).filter((s) =>
          s.id === THEME_STYLE_ID || s.id === STYLE_ID || s.id === TYPOGRAPHY_STYLE_ID || /compiled_tailwind|jetbox|styles\.css/i.test(s.href || ''),
        );
        console.log('Style order:', JSON.stringify(interesting));
        for (const r of res?.results || []) {
          if (r.sample) {
            console.log(
              `${r.path.padEnd(28)} count=${String(r.count).padStart(3)} | ${r.sample.fontSize} w=${r.sample.fontWeight} lh=${r.sample.lineHeight} | ${r.sample.fontFamily}`,
            );
          } else {
            console.log(`${r.path.padEnd(28)} count=  0 | (not currently rendered in DOM)`);
          }
        }
      } else {
        console.log(`[${PLUGIN_NAME}] [${kind}] ${label}: status=${res?.status || 'unknown'}`);
      }
      okCount += 1;
    } catch (err) {
      console.warn(`[${PLUGIN_NAME}] [${kind}] ${target.title || target.url}: failed (${err?.message || err})`);
    } finally {
      session?.close();
    }
  }
  process.exitCode = okCount > 0 ? 0 : 1;
}

function parseLsAddress(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  try {
    const parsed = new URL(text.includes('://') ? text : `http://${text}`);
    if (!parsed.hostname || !parsed.port) return null;
    return { host: parsed.hostname, port: Number(parsed.port) };
  } catch {
    return null;
  }
}

function startDaemon() {
  let stopping = false;
  let currentThemeBundle = loadCompiledThemeBundle();
  let currentDotGridEnabled = true;
  const themeSigOf = (bundle) => computeHash(
    (bundle?.hostCss || '') + '\n---\n' + (bundle?.swarmCss || '') + '\n---\n' + (bundle?.pluginCss || '') + '\n---\n' + JSON.stringify(bundle?.grainSpec || null) + '\n---\n' + JSON.stringify(bundle?.manifest || {}),
  );
  let currentThemeSig = themeSigOf(currentThemeBundle);
  let currentCss = readCss();
  let currentJs = readJs();
  let currentTypo = readAllTypographyCss();
  let currentPluginAssets = collectPluginToolbarAssets();
  let currentPluginAssetsHash = computeHash(JSON.stringify(currentPluginAssets));
  let currentLocales = readLocales();
  let currentLocalesHash = computeHash(JSON.stringify(currentLocales));
  const sessions = new Map();
  const targetStates = new Map(); // id -> { state, url, deferredCount, cooldownUntil }
  const sessionPresence = new Map(); // id -> { sleeping, cascadeId }
  let pollTimer = null;
  let watchdogTimer = null;
  const watchers = [];
  let reloadDebounce = null;
  let healthFailures = 0;
  let polling = false;

  const broadcastLsSnapshot = (snapshot, onlyEntry = null) => {
    if (!snapshot || stopping) return;
    const expr = `try { globalThis.__hakiaura?.receiveLsSnapshot?.(${JSON.stringify(snapshot)}); } catch {}`;
    if (onlyEntry) {
      if (onlyEntry.kind === 'host' && !onlyEntry.session.closed) {
        onlyEntry.session.evaluate(expr).catch(() => {});
      }
      return;
    }
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        entry.session.evaluate(expr).catch(() => {});
      }
    }
  };

  const pushLocalConfig = (payload, onlyEntry = null) => {
    if (!payload || stopping) return;
    const expr = `try { globalThis.__hakiaura?.receiveLocalConfig?.(${JSON.stringify(payload)}); } catch {}`;
    if (onlyEntry) {
      if (onlyEntry.kind === 'host' && !onlyEntry.session.closed) {
        onlyEntry.session.evaluate(expr).catch(() => {});
      }
      return;
    }
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        entry.session.evaluate(expr).catch(() => {});
      }
    }
  };

  const pushUpdateCheck = (payload, onlyEntry = null) => {
    if (!payload || stopping) return;
    const expr = `try { globalThis.__hakiaura?.receiveUpdateCheck?.(${JSON.stringify(payload)}); } catch {}`;
    if (onlyEntry) {
      if (onlyEntry.kind === 'host' && !onlyEntry.session.closed) {
        onlyEntry.session.evaluate(expr).catch(() => {});
      }
      return;
    }
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        entry.session.evaluate(expr).catch(() => {});
      }
    }
  };

  const pushSystemFonts = (payload, onlyEntry = null) => {
    if (!payload || stopping) return;
    const expr = `try { globalThis.__hakiaura?.receiveSystemFonts?.(${JSON.stringify(payload)}); } catch {}`;
    if (onlyEntry) {
      if (onlyEntry.kind === 'host' && !onlyEntry.session.closed) {
        onlyEntry.session.evaluate(expr).catch(() => {});
      }
      return;
    }
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        entry.session.evaluate(expr).catch(() => {});
      }
    }
  };

  const broadcastUsageStats = (report, onlyEntry = null) => {
    if (!report || stopping) return;
    const expr = `try { globalThis.__hakiaura?.receiveUsageStats?.(${JSON.stringify(report)}); } catch {}`;
    if (onlyEntry) {
      if (onlyEntry.kind === 'host' && !onlyEntry.session.closed) {
        onlyEntry.session.evaluate(expr).catch(() => {});
      }
      return;
    }
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        entry.session.evaluate(expr).catch(() => {});
      }
    }
  };

  const broadcastQuotaSummary = (payload, onlyEntry = null) => {
    if (!payload || stopping) return;
    const expr = `try { globalThis.__hakiaura?.receiveQuotaSummary?.(${JSON.stringify(payload)}); } catch {}`;
    if (onlyEntry) {
      if (onlyEntry.kind === 'host' && !onlyEntry.session.closed) {
        onlyEntry.session.evaluate(expr).catch(() => {});
      }
      return;
    }
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        entry.session.evaluate(expr).catch(() => {});
      }
    }
  };

  const broadcastPrismHud = (payload, onlyEntry = null) => {
    if (!payload || stopping) return;
    const expr = `try { globalThis.__hakiaura?.receivePrismHud?.(${JSON.stringify(payload)}); } catch {}`;
    if (onlyEntry) {
      if (onlyEntry.kind === 'host' && !onlyEntry.session.closed) {
        onlyEntry.session.evaluate(expr).catch(() => {});
      }
      return;
    }
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        entry.session.evaluate(expr).catch(() => {});
      }
    }
  };

  const prismHudCache = new Map(); // cacheKey -> { fetchedAt, etag, payload }
  const prismHudInFlight = new Map(); // cacheKey -> Promise
  const PRISM_HUD_MIN_TTL_MS = 1400;
  let prismCompatPeriodCache = { fetchedAt: 0, todayTokens: null, monthTokens: null };

  const parseLoopbackPrismBase = (rawUrl) => {
    const str = String(rawUrl || '').trim();
    if (!str) return null;
    try {
      const u = new URL(str);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      const host = String(u.hostname || '').toLowerCase();
      if (!LOOPBACK_HOSTS.has(host)) return null;
      const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
      if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
      const token = u.searchParams.get('token') || '';
      return { host: host === 'localhost' ? '127.0.0.1' : host, port, token };
    } catch {
      return null;
    }
  };

  const postPrismApi = (endpoint, route, params = {}, ifNoneMatch = '', timeoutMs = 4500) =>
    new Promise((resolvePromise, rejectPromise) => {
      const bodyObj = { route, params };
      if (ifNoneMatch) bodyObj.ifNoneMatch = ifNoneMatch;
      const bodyStr = JSON.stringify(bodyObj);
      const queryPath = endpoint.token
        ? `/api/prism/query?token=${encodeURIComponent(endpoint.token)}`
        : '/api/prism/query';
      const headers = {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr),
      };
      if (endpoint.token) {
        headers['X-Sidecar-Token'] = endpoint.token;
        headers.Authorization = `Bearer ${endpoint.token}`;
      }
      const req = httpRequest(
        {
          hostname: endpoint.host,
          port: endpoint.port,
          path: queryPath,
          method: 'POST',
          headers,
          timeout: timeoutMs,
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            if (raw.length < 4 * 1024 * 1024) raw += chunk;
          });
          res.on('end', () => {
            const etag = typeof res.headers?.etag === 'string' ? res.headers.etag : '';
            let parsed = null;
            try {
              parsed = raw ? JSON.parse(raw) : null;
            } catch {}
            if ((res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300 && parsed && typeof parsed === 'object') {
              resolvePromise({ status: res.statusCode, etag: etag || parsed.etag || '', data: parsed });
            } else {
              const err = new Error(parsed?.error || `HTTP ${res.statusCode || 0}`);
              err.status = res.statusCode || 0;
              rejectPromise(err);
            }
          });
        },
      );
      req.on('timeout', () => req.destroy(new Error('Hakiprism request timed out')));
      req.on('error', rejectPromise);
      req.end(bodyStr);
    });

  const projectCompatQuotaWindow = (winKind, win, nowMs) => {
    if (!win || !win.available || typeof win.remaining !== 'number' || !Number.isFinite(win.remaining)) {
      return { available: false };
    }
    const remainingPct = Math.round(Math.max(0, Math.min(1, win.remaining)) * 1000) / 10;
    const resetMs = win.resetAt ? Date.parse(win.resetAt) : NaN;
    const resetInMs = Number.isFinite(resetMs) ? Math.max(0, resetMs - nowMs) : null;
    const cal = win.calibration || null;
    const burnRate =
      typeof cal?.burnRatePctPerHour === 'number' && Number.isFinite(cal.burnRatePctPerHour) && cal.burnRatePctPerHour > 0
        ? cal.burnRatePctPerHour
        : null;
    let projectedRemainingPct = null;
    if (resetInMs !== null && resetInMs > 0) {
      const remHours = resetInMs / 3_600_000;
      if (burnRate !== null) {
        projectedRemainingPct = Math.max(0, Math.round((remainingPct - burnRate * remHours) * 10) / 10);
      } else {
        const windowMs = winKind === '5h' ? 5 * 3_600_000 : 7 * 86_400_000;
        const elapsedMs = windowMs - resetInMs;
        const usedPct = 100 - remainingPct;
        if (elapsedMs >= windowMs * 0.08 && usedPct >= 3) {
          const avgBurnPerHr = usedPct / (elapsedMs / 3_600_000);
          projectedRemainingPct = Math.max(0, Math.round((remainingPct - avgBurnPerHr * remHours) * 10) / 10);
        }
      }
    }
    const projectedBurnPct =
      projectedRemainingPct !== null
        ? Math.max(0, Math.round((remainingPct - projectedRemainingPct) * 10) / 10)
        : 0;
    return {
      available: true,
      remainingPct,
      resetAt: win.resetAt || null,
      resetInMs,
      observedTokens: typeof win.observedTokens === 'number' ? win.observedTokens : 0,
      calibrated: Boolean(cal?.calibrated),
      estimatedFullTokens: cal?.estimatedFullTokens ?? null,
      estimatedFullUsd: cal?.estimatedFullUsd ?? null,
      burnRatePctPerHour: burnRate,
      etaDepletionMs: cal?.etaDepletionMs ?? null,
      depletesBeforeReset: Boolean(cal?.depletesBeforeReset),
      projectedRemainingPct,
      projectedBurnPct,
    };
  };

  const classifyCompatQuotaHealth = (w5h, wWeek) => {
    const list = [w5h, wWeek].filter((w) => w && w.available);
    if (list.length === 0) return 'unknown';
    let minRem = Infinity;
    let minProj = Infinity;
    let depletes = false;
    for (const w of list) {
      if (w.remainingPct < minRem) minRem = w.remainingPct;
      if (w.projectedRemainingPct !== null && w.projectedRemainingPct < minProj) minProj = w.projectedRemainingPct;
      if (w.depletesBeforeReset) depletes = true;
    }
    if (minRem <= 0) return 'depleted';
    if (minRem <= 15 || depletes || minProj <= 5) return 'critical';
    if (minRem <= 35 || minProj <= 25) return 'tight';
    return 'healthy';
  };

  const fetchPrismHudCompat = async (endpoint, { conversationId, includeTotals, includeQuota }) => {
    const nowMs = Date.now();
    const needTotals =
      includeTotals &&
      (prismCompatPeriodCache.todayTokens === null || nowMs - prismCompatPeriodCache.fetchedAt > 30_000);

    const [detailRes, quotaRes, todayRes, monthRes] = await Promise.all([
      conversationId
        ? postPrismApi(endpoint, 'session.detail', { conversationId }, '', 5000).catch(() => null)
        : Promise.resolve(null),
      includeQuota
        ? postPrismApi(endpoint, 'quota.summary', {}, '', 5000).catch(() => null)
        : Promise.resolve(null),
      needTotals
        ? postPrismApi(endpoint, 'overview', { range: 'today' }, '', 5000).catch(() => null)
        : Promise.resolve(null),
      needTotals
        ? postPrismApi(endpoint, 'overview', { range: '30d' }, '', 5000).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (needTotals && (todayRes?.data?.kpi || monthRes?.data?.kpi)) {
      const now = new Date();
      const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-`;
      let monthTok = monthRes?.data?.kpi?.totalTokens ?? null;
      const daily = Array.isArray(monthRes?.data?.daily) ? monthRes.data.daily : null;
      if (daily && daily.length > 0) {
        let sum = 0;
        for (const d of daily) {
          if (typeof d?.date === 'string' && d.date.startsWith(monthPrefix)) {
            sum += Number(d.total || d.totalTokens || ((d.input || 0) + (d.cacheRead || 0) + (d.cacheWrite || 0) + (d.output || 0)));
          }
        }
        if (sum > 0) monthTok = sum;
      }
      prismCompatPeriodCache = {
        fetchedAt: nowMs,
        todayTokens: todayRes?.data?.kpi?.totalTokens ?? prismCompatPeriodCache.todayTokens ?? 0,
        monthTokens: monthTok ?? prismCompatPeriodCache.monthTokens ?? 0,
      };
    }

    const detail = detailRes?.data || null;
    const rawQuota = quotaRes?.data || null;
    let speed = null;
    let ctxWindow = null;
    const tokens = {
      session: null,
      todayTokens: prismCompatPeriodCache.todayTokens,
      monthTokens: prismCompatPeriodCache.monthTokens,
    };

    if (detail && detail.found) {
      const timeline = Array.isArray(detail.timeline) ? detail.timeline : [];
      const okPoints = timeline.filter((pt) => pt.rateStatus === 'ok' && pt.tps > 0);
      speed = {
        latestTps: detail.timingStats?.latestTps ?? null,
        avgTps: detail.timingStats?.avgTps ?? 0,
        medianTps: detail.timingStats?.medianTps ?? 0,
        peakTps: detail.timingStats?.peakTps ?? 0,
        latestRateStatus: detail.timingStats?.latestRateStatus || 'missing',
        rateBasis: detail.timingStats?.rateBasis || 'response',
        medianTtftMs: detail.timingStats?.medianTtftMs ?? 0,
        activeMs: detail.timingStats?.activeMs ?? 0,
        streamingTotalMs: detail.timingStats?.streamingTotalMs ?? 0,
        ttftTotalMs: detail.timingStats?.ttftTotalMs ?? 0,
        responseOutputTokens: detail.tokenStats?.responseOutputTokens ?? 0,
        outputTokens: detail.tokenStats?.outputTokens ?? 0,
        thinkingOutputTokens: detail.tokenStats?.thinkingOutputTokens ?? 0,
        exactOutputSplit: Boolean(detail.exactOutputSplit),
        turns: detail.contextStats?.turns ?? 0,
        steps: detail.contextStats?.steps ?? 0,
        plannerCalls: detail.contextStats?.plannerCalls ?? timeline.length,
        measuredCount: okPoints.length,
        excludedCount: detail.timingStats?.excludedRateCount ?? 0,
        sparkline: okPoints.slice(-24).map((pt) => ({
          i: pt.callIndex,
          tps: pt.tps,
          ttftMs: pt.ttftMs || 0,
          out: pt.responseOutputTokens || pt.outputTokens || 0,
        })),
      };
      tokens.session = {
        totalTokens: detail.tokenStats?.totalTokens ?? 0,
        cacheReadTokens: detail.tokenStats?.cacheReadTokens ?? 0,
        cacheWriteTokens: detail.tokenStats?.cacheWriteTokens ?? 0,
        inputTokens: detail.tokenStats?.inputTokens ?? 0,
        outputTokens: detail.tokenStats?.outputTokens ?? 0,
        cacheHitRate: detail.tokenStats?.cacheHitRate ?? null,
        costUsd: detail.tokenStats?.costUsd ?? 0,
      };
      ctxWindow = {
        model: detail.contextStats?.currentModel || '',
        modelColor: detail.contextStats?.modelColor || '',
        usedTokens: detail.currentWindow?.totalTokens ?? detail.contextStats?.currentContextTokens ?? 0,
        maxTokens: detail.currentWindow?.maxContextTokens ?? detail.contextStats?.maxContextTokens ?? 0,
        pressurePct: detail.currentWindow?.pressurePct ?? detail.contextStats?.pressurePct ?? 0,
        source: detail.currentWindow?.source || 'estimate',
        approximate: Boolean(detail.currentWindow?.approximate),
      };
    }

    const quotaGroups = Array.isArray(rawQuota?.groups)
      ? rawQuota.groups.map((g) => {
          const w5h = projectCompatQuotaWindow('5h', g.windows?.['5h'], nowMs);
          const wWeek = projectCompatQuotaWindow('weekly', g.windows?.weekly, nowMs);
          return {
            id: g.id,
            name: g.name,
            family: g.family,
            models: Array.isArray(g.models) ? g.models : [],
            health: classifyCompatQuotaHealth(w5h, wWeek),
            windows: { '5h': w5h, weekly: wWeek },
          };
        })
      : [];

    return {
      ok: true,
      plugin: 'hakiprism',
      compatFallback: true,
      fetchedAt: new Date(nowMs).toISOString(),
      conversationId: conversationId || null,
      found: Boolean(detail?.found),
      status: detail?.status || 'idle',
      speed,
      tokens,
      context: ctxWindow,
      quota: {
        available: Boolean(rawQuota?.available && quotaGroups.length > 0),
        fetchedAt: rawQuota?.fetchedAt || new Date(nowMs).toISOString(),
        groups: quotaGroups,
      },
    };
  };

  const fetchPrismHudSnapshot = async ({ baseUrl, conversationId = '', force = false, includeTotals = true, includeQuota = true }) => {
    const endpoint = parseLoopbackPrismBase(baseUrl);
    if (!endpoint) return { ok: false, error: 'invalid_endpoint', conversationId: conversationId || null };

    const cacheKey = `${endpoint.port}|${conversationId || '__home__'}|${includeTotals ? 1 : 0}|${includeQuota ? 1 : 0}`;
    const now = Date.now();
    const cached = prismHudCache.get(cacheKey) || null;
    if (!force && cached && now - cached.fetchedAt < PRISM_HUD_MIN_TTL_MS) {
      return cached.payload;
    }
    if (prismHudInFlight.has(cacheKey)) {
      return prismHudInFlight.get(cacheKey);
    }

    const task = (async () => {
      try {
        const res = await postPrismApi(
          endpoint,
          'hud.snapshot',
          { conversationId, includeTotals, includeQuota, forceQuotaRefresh: Boolean(force) },
          !force && cached?.etag ? cached.etag : '',
          5000,
        );
        if (res.data?.unchanged && cached?.payload) {
          cached.fetchedAt = Date.now();
          return cached.payload;
        }
        const payload = res.data;
        prismHudCache.set(cacheKey, { fetchedAt: Date.now(), etag: res.etag || '', payload });
        if (prismHudCache.size > 12) {
          const oldest = prismHudCache.keys().next().value;
          if (oldest && oldest !== cacheKey) prismHudCache.delete(oldest);
        }
        return payload;
      } catch (err) {
        if (err?.status === 404 || /Unknown Hakiprism route/i.test(String(err?.message || ''))) {
          try {
            const payload = await fetchPrismHudCompat(endpoint, { conversationId, includeTotals, includeQuota });
            prismHudCache.set(cacheKey, { fetchedAt: Date.now(), etag: '', payload });
            return payload;
          } catch (compatErr) {
            return cached?.payload || { ok: false, error: compatErr?.message || 'prism_unavailable', conversationId: conversationId || null };
          }
        }
        return cached?.payload || { ok: false, error: err?.message || 'prism_unavailable', conversationId: conversationId || null };
      } finally {
        prismHudInFlight.delete(cacheKey);
      }
    })();

    prismHudInFlight.set(cacheKey, task);
    return task;
  };

  let quotaCache = null; // { fetchedAt, groups }
  let quotaRateLimitedUntil = 0;
  let quotaFetchInFlight = null;
  const QUOTA_CACHE_TTL_MS = 60_000;
  const QUOTA_RATELIMIT_COOLDOWN_MS = 15 * 60_000;

  const fetchQuotaSummaryOnDemand = async (force = false) => {
    const now = Date.now();
    if (!force && quotaCache && now - quotaCache.fetchedAt < QUOTA_CACHE_TTL_MS) {
      return quotaCache;
    }
    if (now < quotaRateLimitedUntil) {
      return quotaCache || { fetchedAt: now, groups: [], rateLimited: true };
    }
    if (quotaFetchInFlight) return quotaFetchInFlight;

    quotaFetchInFlight = (async () => {
      try {
        const res = await lsMonitor.ls.call('RetrieveUserQuotaSummary', {}, 6000);
        const rawGroups = res?.response?.groups ?? res?.groups;
        if (Array.isArray(rawGroups) && rawGroups.length > 0) {
          quotaCache = { fetchedAt: Date.now(), groups: rawGroups };
          return quotaCache;
        }
        return quotaCache || { fetchedAt: Date.now(), groups: [] };
      } catch (err) {
        if (err?.status === 403 || err?.status === 429) {
          quotaRateLimitedUntil = Date.now() + QUOTA_RATELIMIT_COOLDOWN_MS;
        }
        return quotaCache || { fetchedAt: Date.now(), groups: [] };
      } finally {
        quotaFetchInFlight = null;
      }
    })();

    return quotaFetchInFlight;
  };

  const lsMonitor = new HakiauraLsMonitor({
    onSnapshot: (snap) => broadcastLsSnapshot(snap),
  });

  const usageRollup = new HakiauraUsageRollup({
    lsClient: lsMonitor.ls,
  });

  const syncLsMonitorActive = () => {
    if (stopping || !isPluginEnabled()) {
      lsMonitor.setActive(false);
      return;
    }
    let hasAwakeHost = false;
    for (const entry of sessions.values()) {
      if (entry.kind !== 'host' || entry.session.closed) continue;
      if (targetStates.get(entry.id)?.state !== 'INJECTED') continue;
      const pres = sessionPresence.get(entry.id);
      if (!pres || !pres.sleeping) {
        hasAwakeHost = true;
        break;
      }
    }
    lsMonitor.setActive(hasAwakeHost);
  };

  const setTargetState = (id, patch) => {
    const prev = targetStates.get(id) || { state: 'DISCOVERED', url: '', deferredCount: 0, cooldownUntil: 0 };
    const next = { ...prev, ...patch };
    targetStates.set(id, next);
    return next;
  };

  const injectEntry = async (entry, themeOnly = false) => {
    if (stopping || !entry || entry.session.closed) return null;
    const expr = entry.kind === 'git-tree'
      ? buildPluginIframeSyncExpression({
          themeCss: currentThemeBundle.pluginCss,
          scheme: currentThemeBundle.manifest?.activeScheme || '',
          grainSpec: currentThemeBundle.grainSpec,
          dotGrid: currentDotGridEnabled,
          typoCss: currentTypo.gitTreeCss,
          includeTypo: !themeOnly,
        })
      : entry.kind === 'plugin'
        ? buildPluginIframeSyncExpression({
            themeCss: currentThemeBundle.pluginCss,
            scheme: currentThemeBundle.manifest?.activeScheme || '',
            grainSpec: currentThemeBundle.grainSpec,
            dotGrid: currentDotGridEnabled,
            includeTypo: false,
          })
        : entry.kind === 'swarm'
          ? buildIframeStyleInjectExpression(currentThemeBundle.swarmCss, SWARM_STYLE_ID, LEGACY_STYLE_IDS)
          : themeOnly
            ? buildThemeOnlyExpression(currentThemeBundle)
            : buildInjectExpression(currentThemeBundle, currentCss, currentJs, currentTypo.hostCss, currentPluginAssets, currentLocales);
    try {
      const res = await entry.session.evaluate(expr);
      const status = res?.status || '';
      if (entry.id) {
        const cur = targetStates.get(entry.id) || { state: 'AWAITING_DOM', url: entry.target?.url || '', deferredCount: 0, cooldownUntil: 0 };
        if (status === 'ok') {
          setTargetState(entry.id, { state: 'INJECTED', deferredCount: 0, cooldownUntil: 0 });
          syncLsMonitorActive();
          const latestLs = lsMonitor.getLatestSnapshot();
          if (latestLs) broadcastLsSnapshot(latestLs, entry);
        } else if (status === 'skipped-non-host' || status === 'skipped-subframe') {
          setTargetState(entry.id, { state: 'IGNORED', deferredCount: 0, cooldownUntil: 0 });
          entry.session.close();
          if (sessions.get(entry.id)?.session === entry.session) sessions.delete(entry.id);
        } else if (status === 'deferred') {
          const nextCount = cur.deferredCount + 1;
          if (nextCount >= MAX_DEFERRED_PER_DOC) {
            setTargetState(entry.id, {
              state: 'COOLDOWN',
              deferredCount: nextCount,
              cooldownUntil: Date.now() + TARGET_COOLDOWN_MS,
            });
          } else {
            setTargetState(entry.id, { state: 'AWAITING_DOM', deferredCount: nextCount });
          }
        }
      }
      return res;
    } catch {
      return null;
    }
  };

  const applyThemeSelection = async (themeId = '', modelColorMode = '') => {
    const nextBundle = loadCompiledThemeBundle(themeId, modelColorMode);
    if (!nextBundle.active) return;
    const statePatch = {};
    if (themeId) statePatch.activeTheme = nextBundle.active.id;
    if (modelColorMode === 'harmonized' || modelColorMode === 'vivid') {
      statePatch.modelColorMode = modelColorMode;
    }
    if (Object.keys(statePatch).length > 0) {
      writePersistedState(statePatch);
    }
    const nextSig = themeSigOf(nextBundle);
    currentThemeBundle = nextBundle;
    currentThemeSig = nextSig;
    const tasks = [];
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' || entry.kind === 'git-tree' || entry.kind === 'plugin') {
        tasks.push(injectEntry(entry, true));
      } else if (entry.kind === 'swarm') {
        tasks.push(injectEntry(entry, false));
      }
    }
    if (tasks.length > 0) await Promise.allSettled(tasks);
  };

  const handleBridgePayload = (payloadStr, sessionId = '') => {
    let msg;
    try {
      msg = JSON.parse(String(payloadStr || ''));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.action === 'setTheme' && typeof msg.themeId === 'string') {
      const targetId = msg.themeId.trim().toLowerCase();
      if (targetId) void applyThemeSelection(targetId, '');
    } else if (msg.action === 'setModelColorMode' && typeof msg.mode === 'string') {
      const mode = msg.mode.trim().toLowerCase();
      if (mode === 'harmonized' || mode === 'vivid') {
        void applyThemeSelection('', mode);
      }
    } else if (msg.action === 'reloadThemes') {
      void applyThemeSelection('', '');
    } else if (msg.action === 'setDotGrid' && typeof msg.enabled === 'boolean') {
      const next = Boolean(msg.enabled);
      if (next !== currentDotGridEnabled) {
        currentDotGridEnabled = next;
        const tasks = [];
        for (const entry of sessions.values()) {
          if (entry.kind === 'git-tree' || entry.kind === 'plugin') {
            tasks.push(injectEntry(entry, true));
          }
        }
        if (tasks.length > 0) void Promise.allSettled(tasks);
      }
    } else if (msg.action === 'presence') {
      if (sessionId) {
        sessionPresence.set(sessionId, {
          sleeping: Boolean(msg.sleeping),
          cascadeId: typeof msg.cascadeId === 'string' ? msg.cascadeId.trim() : '',
        });
      }
      if (typeof msg.cascadeId === 'string') {
        lsMonitor.setFocusedCascade(msg.cascadeId.trim());
      }
      syncLsMonitorActive();
    } else if (msg.action === 'getUsageStats') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      try {
        const report = usageRollup.getReport({
          force: Boolean(msg.force),
          onUpdate: (updated) => broadcastUsageStats(updated),
        });
        broadcastUsageStats(report, targetEntry);
      } catch (err) {
        console.warn(`[${PLUGIN_NAME}] usage rollup error:`, err?.message || err);
      }
    } else if (msg.action === 'getQuotaSummary') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      void fetchQuotaSummaryOnDemand(Boolean(msg.force)).then((payload) => {
        if (payload) broadcastQuotaSummary(payload, targetEntry);
      });
    } else if (msg.action === 'getPrismHud') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      void fetchPrismHudSnapshot({
        baseUrl: msg.baseUrl,
        conversationId: typeof msg.conversationId === 'string' ? msg.conversationId.trim() : '',
        force: Boolean(msg.force),
        includeTotals: msg.includeTotals !== false,
        includeQuota: msg.includeQuota !== false,
      }).then((payload) => {
        if (payload) broadcastPrismHud(payload, targetEntry);
      });
    } else if (msg.action === 'getLocalConfig') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      pushLocalConfig(collectLocalConfigSnapshot(), targetEntry);
    } else if (msg.action === 'setTypographyOverride') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      try {
        const filePath = resolveLocalTypographyFile() || join(LOCAL_CONFIG_DIR, LOCAL_TYPOGRAPHY_FILES[0]);
        const serialized = sanitizeTypographyOverride(msg.override);
        writeLocalFileAtomic(filePath, serialized);
        pushLocalConfig(collectLocalConfigSnapshot(), targetEntry);
        scheduleReload();
      } catch (err) {
        pushLocalConfig({ ...collectLocalConfigSnapshot(), error: err?.message || String(err) }, targetEntry);
      }
    } else if (msg.action === 'setAvatarSlot') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      try {
        applyAvatarSlotUpdate({ slot: msg.slot, mode: msg.mode, path: msg.path });
        pushLocalConfig(collectLocalConfigSnapshot(), targetEntry);
        scheduleReload();
      } catch (err) {
        pushLocalConfig({ ...collectLocalConfigSnapshot(), error: err?.message || String(err) }, targetEntry);
      }
    } else if (msg.action === 'uploadAvatar') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      try {
        saveUploadedAvatar({ slot: msg.slot, fileName: msg.fileName, dataBase64: msg.dataBase64 });
        pushLocalConfig(collectLocalConfigSnapshot(), targetEntry);
        scheduleReload();
      } catch (err) {
        pushLocalConfig({ ...collectLocalConfigSnapshot(), error: err?.message || String(err) }, targetEntry);
      }
    } else if (msg.action === 'getSystemFonts') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      void collectSystemFonts(Boolean(msg.force)).then((payload) => {
        pushSystemFonts(payload, targetEntry);
      });
    } else if (msg.action === 'exportLocalConfig') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      try {
        const exported = exportLocalConfigToFile();
        pushLocalConfig({ ...collectLocalConfigSnapshot(), notice: exported.filePath }, targetEntry);
      } catch (err) {
        pushLocalConfig({ ...collectLocalConfigSnapshot(), error: err?.message || String(err) }, targetEntry);
      }
    } else if (msg.action === 'importLocalConfig') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      try {
        importLocalConfigData(msg.data);
        pushLocalConfig(collectLocalConfigSnapshot(), targetEntry);
        scheduleReload();
      } catch (err) {
        pushLocalConfig({ ...collectLocalConfigSnapshot(), error: err?.message || String(err) }, targetEntry);
      }
    } else if (msg.action === 'clearLocalOverrides') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      try {
        clearLocalOverrides(msg.scope);
        pushLocalConfig(collectLocalConfigSnapshot(), targetEntry);
        scheduleReload();
      } catch (err) {
        pushLocalConfig({ ...collectLocalConfigSnapshot(), error: err?.message || String(err) }, targetEntry);
      }
    } else if (msg.action === 'checkForUpdates') {
      const targetEntry = sessionId ? sessions.get(sessionId) || null : null;
      void checkForUpdates().then((payload) => {
        pushUpdateCheck(payload, targetEntry);
      });
    }
  };

  const removeFromAllSessions = async () => {
    const tasks = [];
    for (const entry of sessions.values()) {
      if (entry.session.closed) continue;
      const expr = entry.kind === 'git-tree'
        ? buildPluginIframeRemoveExpression([THEME_STYLE_ID, TYPOGRAPHY_STYLE_ID, ...LEGACY_STYLE_IDS])
        : entry.kind === 'plugin'
          ? buildPluginIframeRemoveExpression([THEME_STYLE_ID, ...LEGACY_STYLE_IDS])
          : entry.kind === 'swarm'
            ? buildIframeStyleRemoveExpression(SWARM_STYLE_ID, LEGACY_STYLE_IDS)
            : REMOVE_EXPRESSION;
      tasks.push(entry.session.evaluate(expr).catch(() => {}));
    }
    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
  };

  const closeAllSessions = () => {
    for (const [id, entry] of sessions.entries()) {
      entry.session.close();
      sessions.delete(id);
      sessionPresence.delete(id);
    }
    syncLsMonitorActive();
  };

  const attachTarget = async (target, kind) => {
    const id = target.id || target.webSocketDebuggerUrl;
    if (sessions.has(id) || stopping) return;
    const st = targetStates.get(id);
    if (st && st.url === target.url) {
      if (st.state === 'IGNORED') return;
      if (st.state === 'COOLDOWN' && Date.now() < st.cooldownUntil) return;
    }
    setTargetState(id, { state: 'AWAITING_DOM', url: target.url || '', deferredCount: 0, cooldownUntil: 0 });
    let session = null;
    try {
      session = await CdpSession.connect(target.webSocketDebuggerUrl);
      if (stopping) {
        session.close();
        return;
      }
      const entry = { id, session, target, kind };
      sessions.set(id, entry);
      session.onClose = () => {
        if (sessions.get(id)?.session === session) {
          sessions.delete(id);
          sessionPresence.delete(id);
          syncLsMonitorActive();
        }
      };
      await session.send('Page.enable').catch(() => {});
      if (kind === 'host') {
        await session.send('Runtime.enable').catch(() => {});
        await session.send('Runtime.addBinding', { name: CDP_BRIDGE_NAME }).catch(() => {});
        session.on('Runtime.bindingCalled', (params) => {
          if (params?.name === CDP_BRIDGE_NAME) {
            handleBridgePayload(params.payload, id);
          }
        });
      }
      await injectEntry(entry);
      if (entry.session.closed) return;
      session.on('Page.domContentEventFired', () => {
        setTargetState(id, { state: 'AWAITING_DOM', deferredCount: 0, cooldownUntil: 0 });
        void injectEntry(entry);
      });
      session.on('Page.loadEventFired', () => {
        const cur = targetStates.get(id);
        if (cur?.state !== 'IGNORED') {
          void injectEntry(entry);
        }
      });
    } catch {
      session?.close();
      if (sessions.get(id)?.session === session) {
        sessions.delete(id);
      }
      setTargetState(id, { state: 'COOLDOWN', cooldownUntil: Date.now() + TARGET_COOLDOWN_MS });
    }
  };

  const poll = async () => {
    if (stopping || polling) return;
    polling = true;
    try {
      if (!isPluginEnabled()) {
        if (sessions.size > 0) {
          await removeFromAllSessions();
          closeAllSessions();
        }
        return;
      }
      const port = readActivePort();
      if (!port) {
        closeAllSessions();
        return;
      }
      let managed;
      try {
        managed = await listManagedTargets(port);
      } catch {
        return;
      }
      const wanted = [
        ...managed.hostTargets.map((target) => ({ target, kind: 'host' })),
        ...managed.gitTreeTargets.map((target) => ({ target, kind: 'git-tree' })),
        ...managed.pluginTargets.map((target) => ({ target, kind: 'plugin' })),
        ...managed.swarmTargets.map((target) => ({ target, kind: 'swarm' })),
      ];
      const liveIds = new Set(wanted.map(({ target }) => target.id || target.webSocketDebuggerUrl));
      const nowMs = Date.now();
      for (const [id, entry] of sessions.entries()) {
        if (!liveIds.has(id) || entry.session.closed) {
          entry.session.close();
          sessions.delete(id);
        } else if (entry.kind === 'host' && nowMs - (entry.lastConsoleDiscardAt || 0) >= 60_000) {
          entry.lastConsoleDiscardAt = nowMs;
          entry.session.send('Runtime.discardConsoleEntries').catch(() => {});
        }
      }
      for (const id of targetStates.keys()) {
        if (!liveIds.has(id)) targetStates.delete(id);
      }
      for (const { target, kind } of wanted) {
        const id = target.id || target.webSocketDebuggerUrl;
        if (!sessions.has(id)) {
          await attachTarget(target, kind);
        }
      }
    } finally {
      polling = false;
    }
  };

  const scheduleReload = () => {
    if (stopping) return;
    if (reloadDebounce !== null) clearTimeout(reloadDebounce);
    reloadDebounce = setTimeout(() => {
      reloadDebounce = null;
      if (stopping || !isPluginEnabled()) return;
      const nextThemeBundle = loadCompiledThemeBundle();
      const nextThemeSig = themeSigOf(nextThemeBundle);
      const nextCss = readCss();
      const nextJs = readJs();
      const nextTypo = readAllTypographyCss(currentTypo);
      const nextPluginAssets = collectPluginToolbarAssets();
      const nextPluginAssetsHash = computeHash(JSON.stringify(nextPluginAssets));
      const nextLocales = readLocales();
      const nextLocalesHash = computeHash(JSON.stringify(nextLocales));

      const themeChanged = nextThemeSig !== currentThemeSig;
      const hostFullChanged =
        nextCss !== currentCss ||
        nextJs !== currentJs ||
        nextTypo.hostCss !== currentTypo.hostCss ||
        nextPluginAssetsHash !== currentPluginAssetsHash ||
        nextLocalesHash !== currentLocalesHash;
      const gitTreeChanged = nextTypo.gitTreeCss !== currentTypo.gitTreeCss;

      if (themeChanged || hostFullChanged || gitTreeChanged) {
        currentThemeBundle = nextThemeBundle;
        currentThemeSig = nextThemeSig;
        currentCss = nextCss;
        currentJs = nextJs;
        currentTypo = nextTypo;
        currentPluginAssets = nextPluginAssets;
        currentPluginAssetsHash = nextPluginAssetsHash;
        currentLocales = nextLocales;
        currentLocalesHash = nextLocalesHash;

        for (const entry of sessions.values()) {
          if (entry.kind === 'git-tree' && (gitTreeChanged || themeChanged)) {
            void injectEntry(entry, !gitTreeChanged && themeChanged);
          } else if (entry.kind === 'plugin' && themeChanged) {
            void injectEntry(entry, true);
          } else if (entry.kind === 'swarm' && themeChanged) {
            void injectEntry(entry);
          } else if (entry.kind === 'host' && (hostFullChanged || themeChanged)) {
            void injectEntry(entry, !hostFullChanged && themeChanged);
          }
        }
      }
    }, 150);
    reloadDebounce.unref?.();
  };

  const addDirWatcher = (dirPath, isMatchFn) => {
    if (!existsSync(dirPath)) return;
    try {
      const w = watch(dirPath, { persistent: false }, (_event, filename) => {
        if (stopping) return;
        if (filename) {
          const name = String(filename);
          if (!isMatchFn(name)) return;
        }
        scheduleReload();
      });
      w.on('error', (err) => {
        console.warn(`[${PLUGIN_NAME}] file watcher error (${dirPath}):`, err?.message || err);
      });
      watchers.push(w);
    } catch (err) {
      console.warn(`[${PLUGIN_NAME}] failed to watch dir (${dirPath}):`, err?.message || err);
    }
  };

  addDirWatcher(STYLES_DIR, (name) => name.toLowerCase().endsWith('.css'));
  addDirWatcher(SCRIPTS_DIR, (name) => name.toLowerCase().endsWith('.js'));
  addDirWatcher(LOCALES_DIR, (name) => name.toLowerCase().endsWith('.json'));
  addDirWatcher(THEMES_DIR, (name) => /\.(jsonc|json)$/i.test(name));
  addDirWatcher(USER_THEMES_DIR, (name) => /\.(jsonc|json)$/i.test(name));
  const userConfigWatchFiles = new Set([
    basename(USER_STATE_FILE).toLowerCase(),
    basename(USER_MODELS_FILE).toLowerCase(),
    'models.json',
  ]);
  addDirWatcher(USER_CONFIG_DIR, (name) => userConfigWatchFiles.has(name.toLowerCase()));
  addDirWatcher(TOOLBAR_ICON_OVERRIDES_DIR, (name) => name.toLowerCase().endsWith('.svg'));
  const isAvatarFile = (name) => AVATAR_EXTS.some((ext) => name.toLowerCase().endsWith(ext));
  addDirWatcher(AVATARS_DIR, isAvatarFile);
  addDirWatcher(USER_AVATARS_DIR, isAvatarFile);
  const localConfigWatchFiles = new Set(
    [...LOCAL_TYPOGRAPHY_FILES, ...LOCAL_AVATARS_FILES].map((name) => name.toLowerCase()),
  );
  let localConfigDirWatched = false;
  let localAvatarsDirWatched = false;
  const ensureLocalConfigWatchers = () => {
    if (!localConfigDirWatched && existsSync(LOCAL_CONFIG_DIR)) {
      localConfigDirWatched = true;
      addDirWatcher(LOCAL_CONFIG_DIR, (name) => {
        const lower = name.toLowerCase();
        if (lower === 'avatars') {
          ensureLocalConfigWatchers();
          return true;
        }
        return localConfigWatchFiles.has(lower);
      });
    }
    if (!localAvatarsDirWatched && existsSync(LOCAL_AVATARS_DIR)) {
      localAvatarsDirWatched = true;
      addDirWatcher(LOCAL_AVATARS_DIR, isAvatarFile);
    }
  };
  ensureLocalConfigWatchers();
  const rootWatchTargets = [...TYPOGRAPHY_FILES, basename(LEGACY_CSS_FILE), basename(LEGACY_JS_FILE)];
  addDirWatcher(PLUGIN_ROOT, (name) => {
    const lower = name.toLowerCase();
    if (lower === '.config') {
      ensureLocalConfigWatchers();
      return true;
    }
    return rootWatchTargets.some((targetBase) =>
      process.platform === 'win32' ? lower === targetBase.toLowerCase() : name === targetBase,
    );
  });

  const hasInjectedHost = () => {
    for (const entry of sessions.values()) {
      if (entry.kind === 'host' && !entry.session.closed && targetStates.get(entry.id)?.state === 'INJECTED') {
        return true;
      }
    }
    return false;
  };

  // Adaptive poll timer (stays ref'd so the headless process stays alive without an HTTP server).
  const scheduleNextPoll = () => {
    if (stopping) return;
    if (pollTimer !== null) clearTimeout(pollTimer);
    const delay = hasInjectedHost() ? POLL_MS_STEADY : POLL_MS_ACTIVE;
    pollTimer = setTimeout(async () => {
      pollTimer = null;
      await poll();
      scheduleNextPoll();
    }, delay);
  };

  const ls = parseLsAddress(process.env.ANTIGRAVITY_LS_ADDRESS);
  if (ls) {
    watchdogTimer = setInterval(async () => {
      if (stopping) return;
      try {
        await httpGet(ls.host, ls.port, '/healthz', 3000);
        healthFailures = 0;
      } catch {
        healthFailures += 1;
        if (healthFailures >= HEALTH_MAX_FAILURES) {
          await shutdown('language server gone');
        }
      }
    }, HEALTH_POLL_MS);
    watchdogTimer.unref?.();
  }

  const shutdown = async (reason) => {
    if (stopping) return;
    stopping = true;
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (watchdogTimer !== null) {
      clearInterval(watchdogTimer);
      watchdogTimer = null;
    }
    if (reloadDebounce !== null) {
      clearTimeout(reloadDebounce);
      reloadDebounce = null;
    }
    lsMonitor.stop();
    sessionPresence.clear();
    for (const w of watchers) {
      try { w.close(); } catch {}
    }
    watchers.length = 0;
    await Promise.race([
      removeFromAllSessions(),
      new Promise((resolveTimeout) => setTimeout(resolveTimeout, 800)),
    ]);
    closeAllSessions();
    console.log(`[${PLUGIN_NAME}] stopping (${reason})`);
    process.exit(0);
  };

  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, () => {
      void shutdown(sig);
    });
  }

  void poll().finally(() => scheduleNextPoll());
}

if (process.argv.includes('--init-config')) {
  runInitConfigCli();
} else if (process.argv.includes('--print-css')) {
  runPrintCssCli();
} else if (process.argv.includes('--list-themes')) {
  runListThemesCli();
} else if (process.argv.includes('--print-theme')) {
  runPrintThemeCli();
} else if (process.argv.includes('--check-theme')) {
  runCheckThemeCli();
} else if (process.argv.includes('--set-theme')) {
  const idx = process.argv.indexOf('--set-theme');
  void runCli('set-theme', process.argv[idx + 1] || '');
} else if (process.argv.includes('--inspect-fonts')) {
  void runCli('inspect-fonts');
} else if (process.argv.includes('--remove')) {
  void runCli('remove');
} else if (process.argv.includes('--once')) {
  void runCli('once');
} else {
  startDaemon();
}
