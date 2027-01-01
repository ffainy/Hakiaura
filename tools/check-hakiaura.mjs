#!/usr/bin/env node
/*
 * Hakiaura unified offline architectural guardrail
 * Usage:
 *   node tools/check-hakiaura.mjs [--only <csv>] [--skip <csv>] [--strict] [--tarball <path>]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { gunzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS_DIR = join(ROOT, 'scripts');
const STYLES_DIR = join(ROOT, 'styles');
const LOCALES_DIR = join(ROOT, 'locales');
const PRESETS_DIR = join(ROOT, 'presets');
const SIDECARS_DIR = join(ROOT, 'sidecars');
const TOOLS_DIR = join(ROOT, 'tools');

const ASSET_SCRIPTS = new Set(['50-mascot-hakimi-live.js', '50-mascot-hakimi.js', '50-mascot-hakimi-sit.js', '50-mascot-xiaoyu-live.js', '50-mascot-xiaoyu.js', '50-mascot-xiaoyu-sit.js', '59-home-hakimi-asset.js']);
const BASE_LOCALE = 'zh-CN';
const ALLOWED_DORMANT_I18N_KEYS = new Set(['settings.avatars.slot.claude']);

function parseArgs(argv) {
  const opts = { only: null, skip: new Set(), strict: false, tarball: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--strict') {
      opts.strict = true;
    } else if (a === '--only' && argv[i + 1]) {
      opts.only = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a === '--skip' && argv[i + 1]) {
      for (const s of argv[++i].split(',').map((x) => x.trim()).filter(Boolean)) opts.skip.add(s);
    } else if (a === '--tarball' && argv[i + 1]) {
      opts.tarball = resolve(argv[++i]);
    }
  }
  return opts;
}

function stripJsonc(input) {
  const text = String(input ?? '').replace(/^\uFEFF/, '');
  let out = '';
  let inString = false;
  let escaped = false;
  let inLine = false;
  let inBlock = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLine) {
      if (ch === '\n' || ch === '\r') { inLine = false; out += ch; }
      continue;
    }
    if (inBlock) {
      if (ch === '*' && next === '/') { inBlock = false; i += 1; }
      else if (ch === '\n' || ch === '\r') out += ch;
      continue;
    }
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === '/' && next === '/') { inLine = true; i += 1; continue; }
    if (ch === '/' && next === '*') { inBlock = true; i += 1; continue; }
    out += ch;
  }
  let cleaned = '';
  inString = false;
  escaped = false;
  for (let i = 0; i < out.length; i += 1) {
    const ch = out[i];
    if (inString) {
      cleaned += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; cleaned += ch; continue; }
    if (ch === ',') {
      let j = i + 1;
      while (j < out.length && /\s/.test(out[j])) j += 1;
      if (out[j] === '}' || out[j] === ']') continue;
    }
    cleaned += ch;
  }
  return cleaned;
}

function parseJsoncFile(file) {
  return JSON.parse(stripJsonc(readFileSync(file, 'utf8')));
}

function findSidecarDir() {
  if (!existsSync(SIDECARS_DIR)) return null;
  for (const entry of readdirSync(SIDECARS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidate = join(SIDECARS_DIR, entry.name);
    if (existsSync(join(candidate, 'main.mjs'))) return candidate;
  }
  return null;
}

function findTypographyBaselineFile() {
  const candidates = [
    join(PRESETS_DIR, '_typography.jsonc'),
    join(PRESETS_DIR, '_typography.json'),
    join(ROOT, 'typography.jsonc'),
    join(ROOT, 'typography.json'),
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

function listFiles(dir, ext) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(ext))
    .map((e) => join(dir, e.name))
    .sort((a, b) => a.localeCompare(b));
}

function walkMjs(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkMjs(full));
    else if (entry.isFile() && entry.name.endsWith('.mjs')) out.push(full);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

const errors = [];
const warnings = [];
const err = (gate, msg) => errors.push(`[${gate}] ${msg}`);
const warn = (gate, msg) => warnings.push(`[${gate}] ${msg}`);

async function checkSyntax() {
  for (const file of listFiles(SCRIPTS_DIR, '.js')) {
    try {
      new vm.Script(readFileSync(file, 'utf8'), { filename: relative(ROOT, file) });
    } catch (e) {
      err('syntax', `${relative(ROOT, file)}: ${e.message}`);
    }
  }
  for (const file of [...walkMjs(SIDECARS_DIR), ...walkMjs(TOOLS_DIR)]) {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (e) {
      err('syntax', `${relative(ROOT, file)}: ${String(e.stderr || e.message).trim()}`);
    }
  }
  const sidecarDirForImport = findSidecarDir();
  if (sidecarDirForImport) {
    for (const file of walkMjs(sidecarDirForImport)) {
      if (file.endsWith('main.mjs')) continue;
      try {
        await import(pathToFileURL(file).href);
      } catch (e) {
        err('syntax', `ESM import failed (${relative(ROOT, file)}): ${e.message}`);
      }
    }
  }
  const jsonFiles = [
    join(ROOT, 'plugin.json'),
    join(ROOT, 'agy-market.json'),
    ...listFiles(LOCALES_DIR, '.json'),
    ...listFiles(PRESETS_DIR, '.jsonc'),
    ...listFiles(PRESETS_DIR, '.json'),
  ];
  const typoFile = findTypographyBaselineFile();
  if (typoFile && !jsonFiles.includes(typoFile)) jsonFiles.push(typoFile);
  const sidecarDir = findSidecarDir();
  if (sidecarDir && existsSync(join(sidecarDir, 'sidecar.json'))) {
    jsonFiles.push(join(sidecarDir, 'sidecar.json'));
  }
  for (const file of jsonFiles) {
    if (!existsSync(file)) continue;
    try {
      parseJsoncFile(file);
    } catch (e) {
      err('syntax', `${relative(ROOT, file)}: invalid JSON/JSONC (${e.message})`);
    }
  }
}

async function checkTheme() {
  const sidecarDir = findSidecarDir();
  if (!sidecarDir) {
    err('theme', 'No sidecar directory with main.mjs found under sidecars/');
    return;
  }
  try {
    const out = execFileSync(process.execPath, [join(sidecarDir, 'main.mjs'), '--check-theme'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const lines = out.split(/\r?\n/).filter((l) => l.startsWith('[hardcoded-color]') || l.startsWith('[contrast]') || l.startsWith('[error]'));
    for (const line of lines) {
      // Ignore alpha-mask gradients using #000 (not visual colors)
      if (/mask(?:-image)?\s*:.*#000/i.test(line)) continue;
      warn('theme', line);
    }
  } catch (e) {
    const combined = `${e.stdout || ''}\n${e.stderr || ''}`;
    for (const line of combined.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/mask(?:-image)?\s*:.*#000/i.test(trimmed)) continue;
      if (trimmed.startsWith('[hardcoded-color]')) warn('theme', trimmed);
      else if (trimmed.startsWith('[contrast]') || trimmed.startsWith('[error]')) err('theme', trimmed);
    }
  }
}

async function checkCssHygiene() {
  const cssFiles = listFiles(STYLES_DIR, '.css');
  const zMap = new Map(); // zNum -> Array<{ file, line, selector }>
  const varDefs = new Map(); // name -> Set<source>
  const varRefs = new Set();

  const scanRefs = (text) => {
    for (const m of text.matchAll(/var\(\s*(--hakiaura-[a-z0-9-]+)/gi)) varRefs.add(m[1]);
    for (const m of text.matchAll(/getPropertyValue\(\s*['"](--hakiaura-[a-z0-9-]+)['"]/gi)) varRefs.add(m[1]);
  };

  for (const file of cssFiles) {
    const rel = relative(ROOT, file);
    const content = readFileSync(file, 'utf8');
    scanRefs(content);
    const lines = content.split(/\r?\n/);
    let lastSelector = '';
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.includes('{') && !line.trim().startsWith('/*')) {
        lastSelector = line.split('{')[0].trim();
      }
      const zMatch = line.match(/z-index\s*:\s*(\d+)/);
      if (zMatch) {
        const zVal = Number(zMatch[1]);
        if (zVal >= 10000) {
          if (zVal > 10200) warn('css-hygiene', `${rel}:${i + 1}: z-index ${zVal} exceeds overlay ceiling 10200 (${lastSelector})`);
          if (!zMap.has(zVal)) zMap.set(zVal, []);
          zMap.get(zVal).push({ file: rel, line: i + 1, selector: lastSelector });
        }
      }
      if (rel.endsWith('00-tokens.css')) {
        const defMatch = line.match(/^\s*(--hakiaura-[a-z0-9-]+)\s*:/i);
        if (defMatch) {
          if (!varDefs.has(defMatch[1])) varDefs.set(defMatch[1], new Set());
          varDefs.get(defMatch[1]).add(rel);
        }
      }
    }
  }

  for (const file of listFiles(SCRIPTS_DIR, '.js')) {
    if (ASSET_SCRIPTS.has(file.split(/[\\/]/).pop())) continue;
    scanRefs(readFileSync(file, 'utf8'));
  }
  const sidecarDir = findSidecarDir();
  if (sidecarDir) {
    for (const file of walkMjs(sidecarDir)) {
      const content = readFileSync(file, 'utf8');
      scanRefs(content);
    }
  }

  // Flag unused tokens defined in 00-tokens.css
  for (const [token, sources] of varDefs) {
    if (!varRefs.has(token)) {
      warn('css-hygiene', `Unused token ${token} defined in ${Array.from(sources).join(', ')}`);
    }
  }

  // Flag cross-file z-index collisions >= 10000
  for (const [zVal, sites] of zMap) {
    const distinctFiles = new Set(sites.map((s) => s.file));
    if (distinctFiles.size > 1) {
      const desc = sites.map((s) => `${s.file}:${s.line} (${s.selector || 'rule'})`).join(' vs ');
      warn('css-hygiene', `z-index ${zVal} collision across stylesheets: ${desc}`);
    }
  }
}

async function checkTypography() {
  const sidecarDir = findSidecarDir();
  const typoFile = findTypographyBaselineFile();
  if (!sidecarDir || !typoFile) {
    err('typography', 'Missing sidecar typography.mjs or baseline typography jsonc');
    return;
  }
  const mod = await import(pathToFileURL(join(sidecarDir, 'typography.mjs')).href);
  const cfg = parseJsoncFile(typoFile);
  const zones = cfg.zones || {};
  const getPath = (obj, dot) => dot.split('.').reduce((acc, k) => (acc && typeof acc === 'object' ? acc[k] : undefined), obj);

  const allDefs = [...(mod.ZONE_DEFINITIONS || []), ...(mod.GIT_TREE_ZONE_DEFINITIONS || [])];
  for (const def of allDefs) {
    if (!getPath(zones, def.path)) {
      warn('typography', `Zone "${def.path}" in typography.mjs is missing from ${relative(ROOT, typoFile)}`);
    }
  }
}

async function checkI18n() {
  const localeFiles = listFiles(LOCALES_DIR, '.json');
  const locales = new Map();
  for (const file of localeFiles) {
    const name = file.split(/[\\/]/).pop();
    const data = parseJsoncFile(file);
    const meta = data._meta && typeof data._meta === 'object' ? data._meta : {};
    const id = String(meta.id || name.replace(/\.json$/i, '')).trim();
    if (!id || !meta.label) err('i18n', `locales/${name}: missing _meta.id or _meta.label`);
    const keys = new Map();
    for (const [k, v] of Object.entries(data)) {
      if (k === '_meta') continue;
      if (typeof v !== 'string' || !v.trim()) err('i18n', `locales/${name}: invalid/empty key "${k}"`);
      else keys.set(k, v);
    }
    locales.set(id, { name, keys });
  }

  const base = locales.get(BASE_LOCALE);
  if (!base) {
    err('i18n', `Base locale "${BASE_LOCALE}" missing`);
    return;
  }
  const placeholders = (s) => Array.from(new Set(Array.from(s.matchAll(/\{(\w+)\}/g), (m) => m[1]))).sort().join(',');
  for (const [id, loc] of locales) {
    if (id === BASE_LOCALE) continue;
    for (const k of base.keys.keys()) {
      if (!loc.keys.has(k)) err('i18n', `locales/${loc.name}: missing key "${k}"`);
    }
    for (const [k, v] of loc.keys) {
      if (!base.keys.has(k)) err('i18n', `locales/${loc.name}: extra key "${k}"`);
      else if (placeholders(base.keys.get(k)) !== placeholders(v)) {
        err('i18n', `locales/${loc.name}: placeholder mismatch for "${k}"`);
      }
    }
  }

  // Collect literal keys + dynamic key prefixes + verify Hakiaura.<prop> bindings
  const usedLiteral = new Map();
  const dynamicPatterns = [
    /^theme\.[^.]+\.(?:label|description)$/,
    /^settings\.fonts\.family\./,
    /^settings\.avatars\.slot\./,
    /^periodic\.effort\./,
    /^periodic\.spec\.[^.]+\.(?:title|series|desc)$/,
    /^mascot\.(?:character\.[^.]+\.label|skin\.[^.]+\.label|variant\.[^.]+\.name|reaction\.[^.]+)$/,
    /^home\.stage\.[^.]+\.(?:label|desc|hint)$/,
    /^home\.quote\.\d+\.(?:text|author)$/,
    /^stats\.quip\.\d+\./,
    /^prismHud\.quota\.health\./,
  ];
  const allScriptText = [];

  for (const file of listFiles(SCRIPTS_DIR, '.js')) {
    const name = file.split(/[\\/]/).pop();
    if (ASSET_SCRIPTS.has(name)) continue;
    const src = readFileSync(file, 'utf8');
    allScriptText.push({ name, src });
    for (const re of [/\b(?:t|trOr)\(\s*'([^']+)'/g, /\b(?:t|trOr)\(\s*"([^"]+)"/g]) {
      for (const m of src.matchAll(re)) {
        if (!usedLiteral.has(m[1])) usedLiteral.set(m[1], new Set());
        usedLiteral.get(m[1]).add(name);
      }
    }
    // Check broken Hakiaura.t( / Hakiaura.onLocaleChange( direct calls (must use Hakiaura.i18n.*)
    for (const bad of src.matchAll(/\bHakiaura\.(t|onLocaleChange)\b/g)) {
      err('i18n', `scripts/${name}: invalid binding "Hakiaura.${bad[1]}" (use Hakiaura.i18n.${bad[1]})`);
    }
  }

  for (const [k, files] of usedLiteral) {
    for (const loc of locales.values()) {
      if (!loc.keys.has(k)) err('i18n', `locales/${loc.name}: missing key "${k}" referenced in ${Array.from(files).join(', ')}`);
    }
  }

  // Unused key check (also allow keys referenced as string literals in config tables)
  const combinedScripts = allScriptText.map((s) => s.src).join('\n');
  for (const k of base.keys.keys()) {
    if (usedLiteral.has(k)) continue;
    if (ALLOWED_DORMANT_I18N_KEYS.has(k)) continue;
    if (dynamicPatterns.some((re) => re.test(k))) continue;
    if (combinedScripts.includes(`'${k}'`) || combinedScripts.includes(`"${k}"`)) continue;
    warn('i18n', `Unused locale key "${k}"`);
  }
}

async function checkModels() {
  const modelsFile = join(PRESETS_DIR, '_models.jsonc');
  if (!existsSync(modelsFile)) {
    err('models', 'Missing presets/_models.jsonc');
    return;
  }
  const spec = parseJsoncFile(modelsFile);
  const keys = Object.keys(spec.models || {});
  if (keys.length === 0) err('models', 'presets/_models.jsonc defines zero models');
  const sidecarDir = findSidecarDir();
  if (sidecarDir) {
    const mainSrc = readFileSync(join(sidecarDir, 'main.mjs'), 'utf8');
    for (const k of keys) {
      if (!mainSrc.includes(k)) {
        warn('models', `Model "${k}" in presets/_models.jsonc not referenced in sidecar main.mjs`);
      }
    }
  }
}

async function checkOwnNodeAndLegacy() {
  const forbiddenLegacy = [
    { re: /\bagy-ui-tweaks\b/, label: 'agy-ui-tweaks legacy identifier' },
    { re: /\bag-cs-/, label: 'ag-cs-* legacy class' },
    { re: /\.hakiaura-mini-hud\b/, label: 'dead .hakiaura-mini-hud selector' },
    { re: /\.hakiaura-conv-particles\b/, label: 'dead .hakiaura-conv-particles selector' },
    { re: /\.hakiaura-model-dot\b/, label: 'dead .hakiaura-model-dot selector' },
  ];

  const targets = [
    ...listFiles(SCRIPTS_DIR, '.js').filter((f) => !ASSET_SCRIPTS.has(f.split(/[\\/]/).pop())),
    ...listFiles(STYLES_DIR, '.css'),
    ...walkMjs(SIDECARS_DIR),
  ];

  for (const file of targets) {
    const rel = relative(ROOT, file);
    const src = readFileSync(file, 'utf8');
    for (const rule of forbiddenLegacy) {
      if (rule.re.test(src)) {
        err('own-node', `${rel}: contains forbidden legacy pattern (${rule.label})`);
      }
    }
    if (file.endsWith('.js') && !rel.endsWith('00-core.js')) {
      const createsResource = /\bnew\s+(?:MutationObserver|ResizeObserver|IntersectionObserver)\b|\bsetInterval\s*\(/.test(src);
      if (createsResource && !src.includes('registerCleanup')) {
        warn('own-node', `${rel}: registers observer/interval without Hakiaura.registerCleanup`);
      }
    }
  }
}

function checkTarball(tarballPath) {
  if (!existsSync(tarballPath)) {
    err('tarball', `Tarball not found: ${tarballPath}`);
    return;
  }
  const buf = gunzipSync(readFileSync(tarballPath));
  const entries = [];
  const seen = new Set();
  let off = 0;
  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = (prefix ? `${prefix}/${rawName}` : rawName).replace(/^\.\//, '');
    const typeFlag = String.fromCharCode(header[156] || 48);
    const sizeOct = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const size = parseInt(sizeOct || '0', 8) || 0;
    off += 512 + Math.ceil(size / 512) * 512;

    if (!fullName) continue;
    if (fullName.includes('..')) err('tarball', `Path traversal entry: ${fullName}`);
    if (typeFlag === '2' || typeFlag === '1') err('tarball', `Forbidden link entry: ${fullName}`);
    if (seen.has(fullName)) err('tarball', `Duplicate entry: ${fullName}`);
    seen.add(fullName);
    entries.push({ name: fullName, size });
  }

  const requiredPrefixes = ['plugin.json', 'agy-market.json', 'locales/', 'presets/', 'styles/', 'scripts/', 'sidecars/', 'assets/'];
  for (const req of requiredPrefixes) {
    const hit = entries.some((e) => e.name === req || e.name.startsWith(req));
    if (!hit) err('tarball', `Missing required entry/prefix: ${req}`);
  }
  const forbiddenRe = /(?:^|\/)(?:\.git|\.config|_aux|tools|node_modules|\.DS_Store|Thumbs\.db)(?:\/|$)|^docs\/showcase\/|^assets\/mascot\/[^/]+\/[^/]+\.png$|\.(?:log|bak|tmp)$/i;
  for (const e of entries) {
    if (forbiddenRe.test(e.name)) err('tarball', `Forbidden entry in release tarball: ${e.name}`);
    if (e.name.startsWith('scripts/') && e.size > 2 * 1024 * 1024) {
      warn('tarball', `Oversized script in tarball (${(e.size / 1024).toFixed(0)} KB): ${e.name}`);
    }
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const gates = [
    ['syntax', checkSyntax],
    ['theme', checkTheme],
    ['css-hygiene', checkCssHygiene],
    ['typography', checkTypography],
    ['i18n', checkI18n],
    ['models', checkModels],
    ['own-node', checkOwnNodeAndLegacy],
  ];
  if (opts.tarball) gates.push(['tarball', () => checkTarball(opts.tarball)]);

  const ran = [];
  for (const [name, fn] of gates) {
    if (opts.only && !opts.only.has(name)) continue;
    if (opts.skip.has(name)) continue;
    ran.push(name);
    await fn();
  }

  console.log(`[check-hakiaura] gates: ${ran.join(', ')}`);
  for (const w of warnings) console.warn(`[WARN] ${w}`);
  for (const e of errors) console.error(`[ERROR] ${e}`);
  console.log(`[check-hakiaura] summary: ${errors.length} error(s), ${warnings.length} warning(s)`);

  if (errors.length > 0 || (opts.strict && warnings.length > 0)) {
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('[check-hakiaura] fatal:', e);
  process.exit(1);
});
