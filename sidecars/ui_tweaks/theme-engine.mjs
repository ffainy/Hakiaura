import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { deflateSync } from 'node:zlib';

// Pre-bake a deterministic 64x64 monochrome noise PNG once at module load
// so user bubbles avoid expensive per-bubble runtime SVG <feTurbulence> filters.
const PNG_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  let crc = 0xffffffff;
  for (let i = 0; i < typeBuf.length; i += 1) crc = PNG_CRC_TABLE[(crc ^ typeBuf[i]) & 0xff] ^ (crc >>> 8);
  for (let i = 0; i < data.length; i += 1) crc = PNG_CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildGrainPngDataUri(size = 64, seed = 0x51a9c3) {
  const raw = Buffer.alloc((size * 2 + 1) * size); // Grayscale + Alpha (color type 4)
  let s = seed >>> 0;
  for (let y = 0; y < size; y += 1) {
    const rowOff = y * (size * 2 + 1);
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < size; x += 1) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const lum = (s >>> 24) & 0xff;
      const alpha = Math.round(((s >>> 16) & 0xff) * 0.20);
      raw[rowOff + 1 + x * 2] = lum;
      raw[rowOff + 2 + x * 2] = alpha;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 4; // grayscale + alpha
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return `url("data:image/png;base64,${png.toString('base64')}")`;
}

const USER_BUBBLE_GRAIN_PNG_URI = buildGrainPngDataUri(64);

export const DEFAULT_THEME_ID = 'moss-forest';
export const DEFAULT_MODEL_COLOR_MODE = 'harmonized';
export const USER_CONFIG_DIR = join(homedir(), '.gemini', 'config', 'hakiaura');
export const USER_THEMES_DIR = join(USER_CONFIG_DIR, 'themes');
export const USER_MODELS_FILE = join(USER_CONFIG_DIR, 'models.jsonc');
export const USER_STATE_FILE = join(USER_CONFIG_DIR, 'state.json');

const BUILTIN_MODEL_SPEC = {
  defaultMode: 'harmonized',
  harmonize: { darkBlend: 0.12, lightBlend: 0.10 },
  models: {
    neon:     { label: 'Neon',     followAccent: true, dark: { ink: '#7de8b2', dot: '#5ce09e', aura: '#57b885' }, light: { ink: '#1f7a53', dot: '#2f9e6d', aura: '#3cb07d' } },
    carbon:   { label: 'Carbon',   dark: { ink: '#f0d27f', dot: '#ebc975', aura: '#ebc975' }, light: { ink: '#996519', dot: '#c4882b', aura: '#d4943a' } },
    hydrogen: { label: 'Hydrogen', dark: { ink: '#7cdbe3', dot: '#60ccd8', aura: '#60ccd8' }, light: { ink: '#256e7d', dot: '#35899b', aura: '#4899ab' } },
    helium:   { label: 'Helium',   dark: { ink: '#c2bff8', dot: '#9f9bef', aura: '#8f8be8' }, light: { ink: '#564ca8', dot: '#6c61c4', aura: '#7b70cf' } },
    argon:    { label: 'Argon',    dark: { ink: '#8ef0c7', dot: '#64dfa9', aura: '#64dfa9' }, light: { ink: '#2a7558', dot: '#3a9472', aura: '#4ca382' } },
    opus:     { label: 'Opus',     dark: { ink: '#f0ad84', dot: '#e89668', aura: '#e89668' }, light: { ink: '#a84a2a', dot: '#cc643f', aura: '#d1714d' } },
    sonnet:   { label: 'Sonnet',   dark: { ink: '#e5c592', dot: '#d9b277', aura: '#d9b277' }, light: { ink: '#945f26', dot: '#ba7e3a', aura: '#c78b46' } },
    haiku:    { label: 'Haiku',    dark: { ink: '#c7bce9', dot: '#b1a2e2', aura: '#b1a2e2' }, light: { ink: '#6d4c96', dot: '#8b66b8', aura: '#9672c2' } },
    gemini:   { label: 'Gemini',   followAccent: true, dark: { ink: '#98dcb4', dot: '#72d19e', aura: '#72d19e' }, light: { ink: '#2b7a57', dot: '#3c9a70', aura: '#47ab7e' } },
    deepseek: { label: 'DeepSeek', dark: { ink: '#7ec3ff', dot: '#4ea3f5', aura: '#3d8ee6' }, light: { ink: '#1e5f99', dot: '#2974b8', aura: '#3b86cc' } },
  },
};

const PERIODIC_ELEMENTS = ['hydrogen', 'helium', 'carbon', 'argon', 'neon'];

const SAFE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const SAFE_CSS_VAL_RE = /^[^;{}\r\n<>]{1,240}$/;

function stripJsonc(text) {
  let out = '';
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inLineComment) {
      if (ch === '\n' || ch === '\r') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    out += ch;
  }

  return out.replace(/,\s*([}\]])/g, '$1');
}

export function parseJsonc(raw) {
  const cleaned = stripJsonc(String(raw || '').replace(/^\uFEFF/, ''));
  return JSON.parse(cleaned);
}

export function parseHexRgb(color, fallback = [128, 128, 128]) {
  const s = String(color || '').trim();
  const m6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (m6) {
    const n = parseInt(m6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    return [
      parseInt(m3[1][0] + m3[1][0], 16),
      parseInt(m3[1][1] + m3[1][1], 16),
      parseInt(m3[1][2] + m3[1][2], 16),
    ];
  }
  const mRgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(s);
  if (mRgb) {
    return [
      Math.min(255, Number(mRgb[1])),
      Math.min(255, Number(mRgb[2])),
      Math.min(255, Number(mRgb[3])),
    ];
  }
  return fallback;
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((v) => clampByte(v).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbStr(rgb) {
  return `${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])}`;
}

export function rgba(rgb, alpha) {
  const a = Math.max(0, Math.min(1, Number(alpha)));
  const aText = Number(a.toFixed(4)).toString();
  return `rgba(${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])}, ${aText})`;
}

export function mixRgb(a, b, ratioB) {
  const t = Math.max(0, Math.min(1, Number(ratioB)));
  const s = 1 - t;
  return [
    clampByte(a[0] * s + b[0] * t),
    clampByte(a[1] * s + b[1] * t),
    clampByte(a[2] * s + b[2] * t),
  ];
}

export function mixHex(hexA, hexB, ratioB) {
  return rgbToHex(mixRgb(parseHexRgb(hexA), parseHexRgb(hexB), ratioB));
}

function relLuminance([r, g, b]) {
  const lin = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(hexA, hexB) {
  const l1 = relLuminance(parseHexRgb(hexA));
  const l2 = relLuminance(parseHexRgb(hexB));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function safeVal(val, fallback) {
  const s = typeof val === 'string' ? val.trim() : '';
  return s && SAFE_CSS_VAL_RE.test(s) ? s : fallback;
}

function defaultDarkSyntax(fg) {
  return {
    comment: '#6d8572',
    punctuation: '#9cb4a1',
    property: '#e58e88',
    deleted: '#e87a7a',
    inserted: '#72d19e',
    tag: '#e58e88',
    constant: '#e5b878',
    number: '#e5b878',
    string: '#98d696',
    attrName: '#e5b878',
    builtin: '#ebc975',
    operator: '#72d1b8',
    variable: '#e5988e',
    attrValue: '#98d696',
    keyword: '#c2a7e6',
    function: '#78c4d4',
    className: '#ebc975',
    regex: '#72d1b8',
    defaultFg: fg,
  };
}

function defaultLightSyntax(fg) {
  return {
    comment: '#8c7e72',
    punctuation: '#6f6257',
    property: '#b44d3c',
    deleted: '#c44d4d',
    inserted: '#2f7d54',
    tag: '#b44d3c',
    constant: '#b56826',
    number: '#b56826',
    string: '#4b7b44',
    attrName: '#a86428',
    builtin: '#9d6220',
    operator: '#2d7c74',
    variable: '#9d4e3d',
    attrValue: '#4b7b44',
    keyword: '#7e519e',
    function: '#2b6f86',
    className: '#a4661f',
    regex: '#2d7c74',
    defaultFg: fg,
  };
}

function normalizeThemeSpec(raw, sourceInfo) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Theme root must be an object');
  }
  const fallbackId = basename(sourceInfo.filePath || 'custom', '.jsonc').replace(/\.json$/i, '');
  const id = String(raw.id || fallbackId).trim().toLowerCase();
  if (!SAFE_ID_RE.test(id)) {
    throw new Error(`Invalid theme id: "${id}"`);
  }
  const scheme = raw.scheme === 'light' ? 'light' : 'dark';
  const isLight = scheme === 'light';
  const p = raw.palette || {};

  const canvas = safeVal(p.canvas, isLight ? '#faf6ef' : '#131a14');
  const sidebar = safeVal(p.sidebar, isLight ? mixHex(canvas, '#000000', 0.03) : mixHex(canvas, '#000000', 0.16));
  const recessed = safeVal(p.recessed, isLight ? mixHex(canvas, '#000000', 0.05) : mixHex(canvas, '#000000', 0.25));
  const surface = safeVal(p.surface, isLight ? '#ffffff' : mixHex(canvas, '#ffffff', 0.04));
  const surfaceRaised = safeVal(p.surfaceRaised, isLight ? mixHex(canvas, '#000000', 0.025) : mixHex(surface, '#ffffff', 0.045));
  const surfaceGlass = safeVal(p.surfaceGlass, isLight ? mixHex(surface, canvas, 0.35) : mixHex(canvas, surface, 0.6));
  const secondarySurface = safeVal(p.secondarySurface, isLight ? mixHex(canvas, '#000000', 0.06) : mixHex(surfaceRaised, '#ffffff', 0.03));
  const mutedSurface = safeVal(p.mutedSurface, isLight ? mixHex(canvas, '#000000', 0.03) : surface);
  const composer = safeVal(p.composer, isLight ? surface : sidebar);
  const userBubble = safeVal(p.userBubble, isLight ? mixHex(canvas, safeVal(p.accent, '#544d96'), 0.06) : surfaceRaised);

  const fg = safeVal(p.fg, isLight ? '#2d2219' : '#dcead7');
  const fgSecondary = safeVal(p.fgSecondary, isLight ? mixHex(fg, canvas, 0.28) : mixHex(fg, canvas, 0.26));
  const fgMuted = safeVal(p.fgMuted, isLight ? mixHex(fg, canvas, 0.48) : mixHex(fg, canvas, 0.48));
  const fgPlaceholder = safeVal(p.fgPlaceholder, isLight ? mixHex(fg, canvas, 0.62) : mixHex(fg, canvas, 0.63));
  const fgControl = safeVal(p.fgControl, isLight ? mixHex(fg, canvas, 0.40) : mixHex(fgSecondary, fgMuted, 0.5));
  const fgOnAccent = safeVal(p.fgOnAccent, isLight ? '#fffaf3' : '#0c150e');
  const fgOnPrimaryBtn = safeVal(p.fgOnPrimaryBtn, isLight ? '#fffaf3' : '#eefbf2');

  const accent = safeVal(p.accent, isLight ? '#544d96' : '#57b885');
  const accentBright = safeVal(p.accentBright, isLight ? mixHex(accent, '#ffffff', 0.14) : mixHex(accent, '#ffffff', 0.22));
  const accentDeep = safeVal(p.accentDeep, isLight ? mixHex(accent, '#000000', 0.22) : mixHex(accent, '#000000', 0.36));
  const secondary = safeVal(p.secondary, isLight ? '#c88332' : '#ebc975');
  const link = safeVal(p.link, accent);

  const tint = safeVal(p.tint, isLight ? fgSecondary : fg);
  const highlight = safeVal(p.highlight, '#ffffff');
  const shadow = safeVal(p.shadow, isLight ? fg : '#040a06');
  const borderSolid = safeVal(p.borderSolid, mixHex(canvas, tint, isLight ? 0.16 : 0.12));
  const cardBorderSolid = safeVal(p.cardBorderSolid, mixHex(canvas, tint, isLight ? 0.22 : 0.18));

  const sem = raw.semantic || {};
  const semantic = {
    success: safeVal(sem.success, isLight ? '#368058' : '#5ccb8a'),
    warning: safeVal(sem.warning, isLight ? '#b97a20' : '#ebc975'),
    danger: safeVal(sem.danger, isLight ? '#c44d4d' : '#e87a7a'),
    info: safeVal(sem.info, isLight ? '#2e7b8c' : '#70c7d4'),
    important: safeVal(sem.important, isLight ? '#7e55a8' : '#c2a7e6'),
  };

  const baseSyntax = isLight ? defaultLightSyntax(fg) : defaultDarkSyntax(fg);
  const syntax = { ...baseSyntax };
  if (raw.syntax && typeof raw.syntax === 'object') {
    for (const k of Object.keys(baseSyntax)) {
      if (raw.syntax[k]) syntax[k] = safeVal(raw.syntax[k], baseSyntax[k]);
    }
  }

  const baseCharts = isLight
    ? {
        c1: accent, c2: secondary, c3: semantic.info, c4: semantic.important, c5: semantic.danger, c6: semantic.success,
        blue: semantic.info, green: semantic.success, purple: semantic.important, yellow: semantic.warning, orange: accentBright, red: semantic.danger,
      }
    : {
        c1: accentBright, c2: secondary, c3: '#60ccd8', c4: '#b7a8e6', c5: '#e88a8a', c6: '#98d88a',
        blue: '#60ccd8', green: semantic.success, purple: '#b7a8e6', yellow: secondary, orange: '#e5a56e', red: semantic.danger,
      };
  const charts = { ...baseCharts };
  if (raw.charts && typeof raw.charts === 'object') {
    for (const k of Object.keys(baseCharts)) {
      if (raw.charts[k]) charts[k] = safeVal(raw.charts[k], baseCharts[k]);
    }
  }

  // Optional per-theme escape-hatch overrides (independent model registry handles defaults)
  const models = {};
  if (raw.models && typeof raw.models === 'object') {
    for (const [tone, m] of Object.entries(raw.models)) {
      const safeTone = String(tone || '').trim().toLowerCase();
      if (!SAFE_ID_RE.test(safeTone) || !m || typeof m !== 'object') continue;
      models[safeTone] = {
        ink: safeVal(m.ink, ''),
        dot: safeVal(m.dot, ''),
        auraPrimary: safeVal(m.auraPrimary, ''),
        auraSecondary: safeVal(m.auraSecondary, ''),
      };
    }
  }

  const periodicTiles = {};
  if (raw.periodicTiles && typeof raw.periodicTiles === 'object') {
    for (const [el, t] of Object.entries(raw.periodicTiles)) {
      const safeEl = String(el || '').trim().toLowerCase();
      if (!SAFE_ID_RE.test(safeEl) || !t || typeof t !== 'object') continue;
      periodicTiles[safeEl] = {
        bg: safeVal(t.bg, ''),
        lip: safeVal(t.lip, ''),
        symbol: safeVal(t.symbol, ''),
        num: safeVal(t.num, ''),
        pip: safeVal(t.pip, ''),
      };
    }
  }

  const h = raw.home || {};
  const home = {
    starBgBase: safeVal(h.starBgBase, canvas),
    starBgEdge: safeVal(h.starBgEdge, isLight ? recessed : mixHex(canvas, '#000000', 0.34)),
    starBgAura: safeVal(h.starBgAura, isLight ? mixHex(canvas, secondary, 0.22) : '#1a170b'),
    starFloor: safeVal(h.starFloor, isLight ? mixHex(canvas, secondary, 0.08) : mixHex(canvas, '#000000', 0.28)),
    starRim: safeVal(h.starRim, isLight ? '#8f4d14' : '#fff2cc'),
    starBright: safeVal(h.starBright, isLight ? '#c47a29' : '#ffd675'),
    starMid: safeVal(h.starMid, isLight ? '#de9f45' : '#f2a63d'),
    starDeep: safeVal(h.starDeep, isLight ? '#ebc785' : '#944512'),
    starDust: safeVal(h.starDust, isLight ? '#b88a57' : '#f0e6bd'),
    ptBirthA: safeVal(h.ptBirthA, isLight ? '#995417' : '#fffcf2'),
    ptBirthB: safeVal(h.ptBirthB, isLight ? '#bd7326' : '#fff0c7'),
    ptMid: safeVal(h.ptMid, isLight ? '#d6963d' : '#f2d68f'),
    ptTail: safeVal(h.ptTail, isLight ? '#e8bf78' : '#c29e5c'),
    rippleCrest: safeVal(h.rippleCrest, secondary),
    hakimiInk: safeVal(h.hakimiInk, accent),
    hakimiDot: safeVal(h.hakimiDot, mixHex(accent, canvas, 0.12)),
    hakimiHi: safeVal(h.hakimiHi, isLight ? accentBright : mixHex(accentBright, fg, 0.35)),
    hakimiWarm: safeVal(h.hakimiWarm, mixHex(secondary, fg, isLight ? 0.08 : 0.12)),
    hakimiGoldBright: safeVal(h.hakimiGoldBright, mixHex(secondary, '#ffffff', isLight ? 0.14 : 0.28)),
    hakimiDeep: safeVal(h.hakimiDeep, accentDeep),
    heroEyebrow: safeVal(h.heroEyebrow, rgba(parseHexRgb(secondary), 0.90)),
    heroQuoteTop: safeVal(h.heroQuoteTop, isLight ? rgba(parseHexRgb(fg), 0.92) : rgba(parseHexRgb(mixHex(accentBright, fg, 0.45)), 0.92)),
    heroQuoteMid: safeVal(h.heroQuoteMid, isLight ? rgba(parseHexRgb(accentDeep), 0.86) : rgba(parseHexRgb(accentBright), 0.82)),
    heroQuoteBot: safeVal(h.heroQuoteBot, isLight ? rgba(parseHexRgb(accent), 0.72) : rgba(parseHexRgb(accent), 0.64)),
    heroAuthor: safeVal(h.heroAuthor, rgba(parseHexRgb(fgMuted), 0.82)),
  };

  const preview = Array.isArray(raw.preview) && raw.preview.length >= 3
    ? raw.preview.slice(0, 4).map((c) => safeVal(c, canvas))
    : [canvas, accent, secondary, fg];

  const overrides = {};
  if (raw.overrides && typeof raw.overrides === 'object') {
    for (const [k, v] of Object.entries(raw.overrides)) {
      if (/^--[a-zA-Z0-9_-]+$/.test(k) && typeof v === 'string' && SAFE_CSS_VAL_RE.test(v.trim())) {
        overrides[k] = v.trim();
      }
    }
  }

  return {
    id,
    name: String(raw.name || id).trim(),
    label: String(raw.label || raw.name || id).trim(),
    description: String(raw.description || '').trim(),
    scheme,
    preview,
    source: sourceInfo.source,
    filePath: sourceInfo.filePath,
    palette: {
      canvas,
      sidebar,
      recessed,
      surface,
      surfaceRaised,
      surfaceGlass,
      secondarySurface,
      mutedSurface,
      composer,
      userBubble,
      fg,
      fgSecondary,
      fgMuted,
      fgPlaceholder,
      fgControl,
      fgOnAccent,
      fgOnPrimaryBtn,
      accent,
      accentBright,
      accentDeep,
      secondary,
      link,
      tint,
      highlight,
      shadow,
      borderSolid,
      cardBorderSolid,
    },
    semantic,
    syntax,
    charts,
    models,
    periodicTiles,
    home,
    overrides,
  };
}

export function loadModelPaletteSpec(builtinThemesDir, userModelsFile = USER_MODELS_FILE) {
  const merged = {
    defaultMode: BUILTIN_MODEL_SPEC.defaultMode,
    harmonize: { ...BUILTIN_MODEL_SPEC.harmonize },
    models: {},
  };
  for (const [k, v] of Object.entries(BUILTIN_MODEL_SPEC.models)) {
    merged.models[k] = {
      ...v,
      dark: { ...v.dark },
      light: { ...v.light },
    };
  }
  const errors = [];

  const applyFile = (filePath) => {
    if (!filePath || !existsSync(filePath)) return;
    try {
      const parsed = parseJsonc(readFileSync(filePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object') return;
      if (parsed.defaultMode === 'harmonized' || parsed.defaultMode === 'vivid') {
        merged.defaultMode = parsed.defaultMode;
      }
      if (parsed.harmonize && typeof parsed.harmonize === 'object') {
        if (Number.isFinite(parsed.harmonize.darkBlend)) {
          merged.harmonize.darkBlend = Math.max(0, Math.min(0.4, Number(parsed.harmonize.darkBlend)));
        }
        if (Number.isFinite(parsed.harmonize.lightBlend)) {
          merged.harmonize.lightBlend = Math.max(0, Math.min(0.4, Number(parsed.harmonize.lightBlend)));
        }
      }
      if (parsed.models && typeof parsed.models === 'object') {
        for (const [rawKey, entry] of Object.entries(parsed.models)) {
          const key = String(rawKey || '').trim().toLowerCase();
          if (!SAFE_ID_RE.test(key) || !entry || typeof entry !== 'object') continue;
          const prev = merged.models[key] || { label: key, followAccent: false, dark: {}, light: {} };
          const nextDark = { ...prev.dark };
          const nextLight = { ...prev.light };
          if (entry.dark && typeof entry.dark === 'object') {
            if (entry.dark.ink) nextDark.ink = safeVal(entry.dark.ink, nextDark.ink || '#dcead7');
            if (entry.dark.dot) nextDark.dot = safeVal(entry.dark.dot, nextDark.dot || '#57b885');
            if (entry.dark.aura) nextDark.aura = safeVal(entry.dark.aura, nextDark.aura || nextDark.dot);
          }
          if (entry.light && typeof entry.light === 'object') {
            if (entry.light.ink) nextLight.ink = safeVal(entry.light.ink, nextLight.ink || '#2d2219');
            if (entry.light.dot) nextLight.dot = safeVal(entry.light.dot, nextLight.dot || '#544d96');
            if (entry.light.aura) nextLight.aura = safeVal(entry.light.aura, nextLight.aura || nextLight.dot);
          }
          merged.models[key] = {
            label: typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim() : prev.label,
            followAccent: typeof entry.followAccent === 'boolean' ? entry.followAccent : Boolean(prev.followAccent),
            dark: nextDark,
            light: nextLight,
          };
        }
      }
    } catch (err) {
      errors.push({ filePath, error: err?.message || String(err) });
    }
  };

  if (builtinThemesDir) {
    applyFile(join(builtinThemesDir, '_models.jsonc'));
    applyFile(join(builtinThemesDir, '_models.json'));
  }
  applyFile(userModelsFile);
  if (userModelsFile.endsWith('.jsonc')) {
    applyFile(userModelsFile.slice(0, -1));
  }

  return { spec: merged, errors };
}

export function discoverThemes(builtinThemesDir, userThemesDir = USER_THEMES_DIR) {
  const map = new Map();
  const modelResult = loadModelPaletteSpec(builtinThemesDir, USER_MODELS_FILE);
  const errors = [...modelResult.errors];

  const scan = (dirPath, source) => {
    if (!dirPath || !existsSync(dirPath)) return;
    let entries;
    try {
      entries = readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }
    const files = entries
      .filter((e) => (e.isFile() || e.isSymbolicLink()) && !e.name.startsWith('_') && /\.(jsonc|json)$/i.test(e.name))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
    for (const fileName of files) {
      const fullPath = join(dirPath, fileName);
      try {
        const raw = readFileSync(fullPath, 'utf8');
        const parsed = parseJsonc(raw);
        const normalized = normalizeThemeSpec(parsed, { source, filePath: fullPath });
        map.set(normalized.id, normalized);
      } catch (err) {
        errors.push({ filePath: fullPath, error: err?.message || String(err) });
      }
    }
  };

  scan(builtinThemesDir, 'builtin');
  scan(userThemesDir, 'user');

  const themes = Array.from(map.values()).sort((a, b) => {
    if (a.id === DEFAULT_THEME_ID) return -1;
    if (b.id === DEFAULT_THEME_ID) return 1;
    if (a.scheme !== b.scheme) return a.scheme === 'dark' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return { themes, byId: map, modelSpec: modelResult.spec, errors };
}

export function readPersistedState(stateFile = USER_STATE_FILE) {
  try {
    if (!existsSync(stateFile)) return {};
    const raw = readFileSync(stateFile, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writePersistedState(patch, stateFile = USER_STATE_FILE) {
  const prev = readPersistedState(stateFile);
  const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
  try {
    mkdirSync(join(stateFile, '..'), { recursive: true });
    writeFileSync(stateFile, JSON.stringify(next, null, 2) + '\n', 'utf8');
    return { ok: true, state: next };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), state: next };
  }
}

export function resolveActiveTheme(discovery, preferredId = '') {
  const state = readPersistedState();
  const candidates = [
    preferredId,
    state.activeTheme,
    DEFAULT_THEME_ID,
    discovery.themes[0]?.id,
  ].filter(Boolean);
  for (const id of candidates) {
    const found = discovery.byId.get(String(id).toLowerCase());
    if (found) return found;
  }
  return null;
}

export function resolveModelColorMode(modelSpec = BUILTIN_MODEL_SPEC, preferredMode = '') {
  const state = readPersistedState();
  for (const candidate of [preferredMode, state.modelColorMode, modelSpec?.defaultMode, DEFAULT_MODEL_COLOR_MODE]) {
    if (candidate === 'harmonized' || candidate === 'vivid') return candidate;
  }
  return DEFAULT_MODEL_COLOR_MODE;
}

function resolveModelsForTheme(theme, modelSpec, mode) {
  const p = theme.palette;
  const isLight = theme.scheme === 'light';
  const spec = modelSpec || BUILTIN_MODEL_SPEC;
  const blend = mode === 'harmonized'
    ? (isLight ? (spec.harmonize?.lightBlend ?? 0.10) : (spec.harmonize?.darkBlend ?? 0.12))
    : 0;
  const ambientTarget = isLight ? p.tint : p.tint;

  const toneKeys = new Set([
    ...Object.keys(spec.models || {}),
    ...Object.keys(theme.models || {}),
  ]);

  const resolved = {};
  for (const tone of toneKeys) {
    const baseEntry = spec.models?.[tone];
    const schemeBase = (isLight ? baseEntry?.light : baseEntry?.dark) || {};
    const useAccent = Boolean(baseEntry?.followAccent) && mode === 'harmonized';

    let ink;
    let dot;
    let auraPrimary;
    let auraSecondary;

    if (useAccent) {
      ink = isLight ? p.accentDeep : mixHex(p.accentBright, p.fg, 0.16);
      dot = isLight ? p.accent : p.accentBright;
      auraPrimary = isLight ? p.accentBright : p.accent;
      auraSecondary = p.secondary;
    } else {
      const rawInk = schemeBase.ink || (isLight ? p.accentDeep : p.accentBright);
      const rawDot = schemeBase.dot || (isLight ? p.accent : p.accentBright);
      const rawAura = schemeBase.aura || rawDot;
      ink = blend > 0 ? mixHex(rawInk, ambientTarget, blend * 0.65) : rawInk;
      dot = blend > 0 ? mixHex(rawDot, ambientTarget, blend * 0.75) : rawDot;
      auraPrimary = blend > 0 ? mixHex(rawAura, ambientTarget, blend) : rawAura;
      auraSecondary = tone === 'carbon' || tone === 'sonnet'
        ? (isLight ? p.accent : p.accentBright)
        : p.secondary;
    }

    const ov = theme.models?.[tone] || {};
    resolved[tone] = {
      ink: ov.ink || ink,
      dot: ov.dot || dot,
      auraPrimary: ov.auraPrimary || auraPrimary,
      auraSecondary: ov.auraSecondary || auraSecondary,
    };
  }
  return resolved;
}

function resolvePeriodicTilesForTheme(theme, resolvedModels) {
  const p = theme.palette;
  const isLight = theme.scheme === 'light';
  const tileKeys = new Set([
    ...PERIODIC_ELEMENTS,
    ...Object.keys(theme.periodicTiles || {}),
  ]);

  const resolved = {};
  for (const el of tileKeys) {
    const m = resolvedModels[el] || resolvedModels.neon || {
      ink: isLight ? p.accentDeep : p.accentBright,
      dot: p.accent,
      auraPrimary: p.accent,
    };

    let derived;
    if (el === 'neon') {
      derived = isLight
        ? {
            bg: m.dot,
            lip: mixHex(m.dot, '#000000', 0.22),
            symbol: p.fgOnPrimaryBtn,
            num: rgba(parseHexRgb(p.fgOnPrimaryBtn), 0.88),
            pip: mixHex(p.secondary, '#ffffff', 0.45),
          }
        : {
            bg: mixHex(p.canvas, m.auraPrimary, 0.42),
            lip: mixHex(p.canvas, m.auraPrimary, 0.25),
            symbol: p.fgOnPrimaryBtn,
            num: rgba(parseHexRgb(p.fgOnPrimaryBtn), 0.86),
            pip: p.secondary,
          };
    } else {
      derived = isLight
        ? {
            bg: mixHex(p.surface, m.auraPrimary, 0.14),
            lip: mixHex(p.surface, m.auraPrimary, 0.27),
            symbol: m.ink,
            num: mixHex(m.ink, p.fgMuted, 0.36),
            pip: p.fg,
          }
        : {
            bg: mixHex(p.canvas, m.auraPrimary, 0.17),
            lip: mixHex(p.canvas, m.auraPrimary, 0.095),
            symbol: mixHex(m.ink, p.fg, 0.26),
            num: mixHex(m.dot, p.fgMuted, 0.34),
            pip: p.fg,
          };
    }

    const ov = theme.periodicTiles?.[el] || {};
    resolved[el] = {
      bg: ov.bg || derived.bg,
      lip: ov.lip || derived.lip,
      symbol: ov.symbol || derived.symbol,
      num: ov.num || derived.num,
      pip: ov.pip || derived.pip,
      accent: ov.accent || m.dot || p.accent,
    };
  }
  return resolved;
}

export function compileTheme(theme, options = {}) {
  const modelSpec = options.modelSpec || BUILTIN_MODEL_SPEC;
  const modelColorMode = options.modelColorMode === 'vivid' ? 'vivid' : 'harmonized';
  const p = theme.palette;
  const sem = theme.semantic;
  const isLight = theme.scheme === 'light';

  const canvasRgb = parseHexRgb(p.canvas);
  const sidebarRgb = parseHexRgb(p.sidebar);
  const recessedRgb = parseHexRgb(p.recessed);
  const surfaceRgb = parseHexRgb(p.surface);
  const surfaceRaisedRgb = parseHexRgb(p.surfaceRaised);
  const surfaceGlassRgb = parseHexRgb(p.surfaceGlass);
  const secondarySurfaceRgb = parseHexRgb(p.secondarySurface);
  const mutedSurfaceRgb = parseHexRgb(p.mutedSurface);
  const composerRgb = parseHexRgb(p.composer);
  const userBubbleRgb = parseHexRgb(p.userBubble);
  const fgRgb = parseHexRgb(p.fg);
  const accentRgb = parseHexRgb(p.accent);
  const accentBrightRgb = parseHexRgb(p.accentBright);
  const accentDeepRgb = parseHexRgb(p.accentDeep);
  const secondaryRgb = parseHexRgb(p.secondary);
  const linkRgb = parseHexRgb(p.link);
  const tintRgb = parseHexRgb(p.tint);
  const highlightRgb = parseHexRgb(p.highlight);
  const shadowRgb = parseHexRgb(p.shadow);
  const dangerRgb = parseHexRgb(sem.danger);
  const successRgb = parseHexRgb(sem.success);
  const warningRgb = parseHexRgb(sem.warning);
  const infoRgb = parseHexRgb(sem.info);
  const importantRgb = parseHexRgb(sem.important);

  // Derived surface/glass tokens respecting dark vs light polarity
  // Unified Smoked Frosted Glass Material System:
  // - Pure 1px theme-derived hairline border (strictly zero inset bevels)
  // - Clean frosted glass surface derived from theme canvas/surface (no milky lift,
  //   no diagonal specular sheen, no grain overlay)
  // - Crisp two-layer contact + ambient outer shadows
  const glassFloatBase = isLight
    ? mixRgb(surfaceRgb, highlightRgb, 0.25)
    : mixRgb(surfaceRgb, surfaceRaisedRgb, 0.35);
  const glassModalBase = isLight
    ? mixRgb(surfaceRgb, highlightRgb, 0.35)
    : mixRgb(canvasRgb, surfaceRgb, 0.85);
  const composerGlassBase = isLight
    ? mixRgb(surfaceRgb, highlightRgb, 0.30)
    : mixRgb(canvasRgb, surfaceRgb, 0.72);
  const tooltipBase = isLight
    ? surfaceRgb
    : mixRgb(canvasRgb, surfaceRaisedRgb, 0.65);

  const glassFloatBg = rgba(glassFloatBase, isLight ? 0.74 : 0.66);
  const glassModalBg = rgba(glassModalBase, isLight ? 0.78 : 0.72);
  const composerGlassBg = rgba(composerGlassBase, isLight ? 0.76 : 0.68);

  const glassFloatSurface = glassFloatBg;
  const glassModalSurface = glassModalBg;
  const composerGlassSurface = composerGlassBg;

  // Layered two-pane modal internals: restrained low-alpha tints without nested slab build-up
  const glassSidebarBg = isLight
    ? rgba(sidebarRgb, 0.42)
    : rgba(recessedRgb, 0.28);
  const glassContentBg = 'transparent';
  const glassInnerBg = isLight ? rgba(surfaceRgb, 0.48) : rgba(tintRgb, 0.035);
  const glassInnerHoverBg = isLight ? rgba(surfaceRgb, 0.70) : rgba(tintRgb, 0.065);
  const glassControlBg = rgba(recessedRgb, isLight ? 0.46 : 0.42);

  // Pure 1px theme-derived hairline borders (zero inset edges)
  const glassEdgeRgb = isLight ? tintRgb : mixRgb(tintRgb, highlightRgb, 0.35);
  const glassFloatBorder = rgba(glassEdgeRgb, isLight ? 0.13 : 0.11);
  const glassModalBorder = rgba(glassEdgeRgb, isLight ? 0.14 : 0.12);
  const composerGlassBorder = rgba(glassEdgeRgb, isLight ? 0.13 : 0.11);
  const glassFloatHighlight = 'transparent';
  const glassModalHighlight = 'transparent';

  // Two-layer outer shadows: tight contact anchor + soft ambient lift (no inset bevels)
  const glassFloatShadow = isLight
    ? `0 2px 8px -2px ${rgba(shadowRgb, 0.08)}, 0 10px 26px -6px ${rgba(shadowRgb, 0.12)}`
    : `0 4px 12px -2px ${rgba(shadowRgb, 0.38)}, 0 12px 32px -6px ${rgba(shadowRgb, 0.46)}`;

  const composerGlassBlur = 'blur(16px) saturate(1.25)';
  const composerGlassShadow = isLight
    ? `0 2px 10px -3px ${rgba(shadowRgb, 0.07)}, 0 10px 24px -8px ${rgba(shadowRgb, 0.10)}`
    : `0 4px 14px -4px ${rgba(shadowRgb, 0.32)}, 0 12px 28px -10px ${rgba(shadowRgb, 0.36)}`;
  const composerGlassFocusShadow = isLight
    ? `0 4px 14px -3px ${rgba(shadowRgb, 0.09)}, 0 12px 28px -8px ${rgba(shadowRgb, 0.13)}`
    : `0 6px 18px -4px ${rgba(shadowRgb, 0.38)}, 0 14px 32px -10px ${rgba(shadowRgb, 0.42)}`;
  const glassModalShadow = isLight
    ? `0 6px 20px -4px ${rgba(shadowRgb, 0.10)}, 0 20px 48px -12px ${rgba(shadowRgb, 0.16)}`
    : `0 8px 24px -4px ${rgba(shadowRgb, 0.44)}, 0 24px 56px -12px ${rgba(shadowRgb, 0.54)}`;
  const backdropScrim = rgba(shadowRgb, isLight ? 0.10 : 0.22);
  const backdropFocusScrim = rgba(shadowRgb, isLight ? 0.16 : 0.42);
  const backdropFocusBlur = 'blur(6px)';

  const borderSubtle = rgba(tintRgb, isLight ? 0.13 : 0.10);
  const borderStrong = rgba(tintRgb, isLight ? 0.24 : 0.18);
  const hoverWash = rgba(tintRgb, isLight ? 0.075 : 0.08);
  const itemHoverBg = rgba(tintRgb, isLight ? 0.065 : 0.07);
  const itemActiveBg = `linear-gradient(90deg, ${rgba(accentRgb, isLight ? 0.15 : 0.17)} 0%, ${rgba(tintRgb, isLight ? 0.05 : 0.06)} 62%, ${rgba(tintRgb, 0.02)} 100%)`;
  const itemActiveRing = `inset 0 0 0 1px ${rgba(accentBrightRgb, isLight ? 0.28 : 0.18)}`;

  const primaryBtnGradStart = rgba(mixRgb(accentRgb, highlightRgb, isLight ? 0.06 : 0.12), 0.95);
  const primaryBtnGradEnd = rgba(accentDeepRgb, 0.98);
  const primaryBtnHoverStart = rgba(accentBrightRgb, 0.98);
  const primaryBtnHoverEnd = rgba(mixRgb(accentDeepRgb, accentRgb, 0.32), 0.99);
  const primaryBtnBorder = rgba(mixRgb(accentBrightRgb, highlightRgb, isLight ? 0.10 : 0.24), isLight ? 0.40 : 0.36);
  const primaryBtnShadow = `inset 0 1px 0 ${rgba(highlightRgb, isLight ? 0.32 : 0.24)}, 0 2px 10px -2px ${rgba(accentDeepRgb, isLight ? 0.30 : 0.40)}`;
  const primaryBtnHoverShadow = `inset 0 1px 0 ${rgba(highlightRgb, isLight ? 0.42 : 0.30)}, 0 4px 14px -2px ${rgba(accentRgb, isLight ? 0.34 : 0.42)}`;

  const dangerFg = isLight ? mixHex(sem.danger, '#000000', 0.18) : mixHex(sem.danger, '#ffffff', 0.48);
  const dangerHoverFg = isLight ? mixHex(sem.danger, '#000000', 0.28) : mixHex(sem.danger, '#ffffff', 0.68);
  const dangerBg = rgba(dangerRgb, isLight ? 0.11 : 0.14);
  const dangerHoverBg = rgba(dangerRgb, isLight ? 0.18 : 0.24);
  const dangerBorder = rgba(dangerRgb, isLight ? 0.32 : 0.34);

  const inlineCodeBg = isLight
    ? rgba(mixRgb(secondaryRgb, tintRgb, 0.50), 0.11)
    : rgba(mixRgb(recessedRgb, shadowRgb, 0.35), 0.78);
  const inlineCodeBorder = isLight
    ? rgba(mixRgb(secondaryRgb, tintRgb, 0.45), 0.18)
    : rgba(tintRgb, 0.11);
  const inlineCodeColor = isLight
    ? mixHex(p.secondary, p.fg, 0.58)
    : mixHex(p.secondary, p.fg, 0.46);
  const inlineCodeShadow = isLight
    ? `inset 0 1px 0 ${rgba(highlightRgb, 0.55)}`
    : `inset 0 1px 0 ${rgba(shadowRgb, 0.28)}`;

  const codeBlockBg = isLight
    ? rgba(surfaceRgb, 0.90)
    : mixHex(p.recessed, p.shadow, 0.22);
  const codeBlockBorder = rgba(tintRgb, isLight ? 0.16 : 0.12);
  const codeBlockShadow = isLight
    ? `inset 0 1px 0 ${rgba(highlightRgb, 0.85)}, 0 2px 10px -4px ${rgba(shadowRgb, 0.09)}, 0 1px 2px ${rgba(shadowRgb, 0.04)}`
    : `inset 0 1px 0 ${rgba(highlightRgb, 0.045)}, 0 4px 16px -6px ${rgba(shadowRgb, 0.45)}`;
  const codeHeaderBg = isLight
    ? rgba(mutedSurfaceRgb, 0.78)
    : rgba(surfaceRgb, 0.68);
  const codeHeaderBorder = rgba(tintRgb, isLight ? 0.12 : 0.09);

  const fileLinkFg = isLight ? mixHex(p.accentDeep, p.fg, 0.12) : mixHex(p.accentBright, p.fg, 0.24);
  const fileLinkBg = rgba(accentRgb, isLight ? 0.055 : 0.075);
  const fileLinkBorder = rgba(isLight ? accentRgb : accentBrightRgb, 0.20);
  const fileLinkHoverFg = isLight ? mixHex(p.accentDeep, '#000000', 0.18) : mixHex(p.accentBright, '#ffffff', 0.22);
  const fileLinkHoverBg = rgba(accentRgb, isLight ? 0.12 : 0.16);
  const fileLinkHoverBorder = rgba(isLight ? accentRgb : accentBrightRgb, isLight ? 0.42 : 0.44);
  const fileLinkHoverShadow = isLight
    ? `0 1px 4px -1px ${rgba(accentRgb, 0.16)}`
    : `0 1px 6px -2px ${rgba(accentRgb, 0.30)}`;

  const fieldBg = isLight ? rgba(surfaceRgb, 0.86) : rgba(recessedRgb, 0.72);
  const fieldHoverBg = isLight ? rgba(surfaceRgb, 0.96) : rgba(surfaceRgb, 0.84);
  const recessedSoftBg = rgba(recessedRgb, isLight ? 0.72 : 0.62);
  const gridLineColor = rgba(tintRgb, isLight ? 0.065 : 0.038);
  const dotBaseRgb = tintRgb;
  const dotGlowRgb = isLight
    ? mixRgb(accentDeepRgb, tintRgb, 0.30)
    : mixRgb(accentBrightRgb, tintRgb, 0.32);
  // OKLab-matched dark/light split: dark uses lower alpha (~0.068 vs 0.14) for equal ΔL,
  // and hover glow stays whisper-subtle (~0.22 dark / ~0.24 light) so content remains primary.
  const dotBaseColor = rgba(dotBaseRgb, isLight ? 0.14 : 0.068);
  const dotGlowColor = rgba(dotGlowRgb, isLight ? 0.24 : 0.22);
  const dotBaseSubtleColor = rgba(dotBaseRgb, isLight ? 0.115 : 0.054);
  const dotGlowSubtleColor = rgba(dotGlowRgb, isLight ? 0.18 : 0.17);
  const vignetteEdge = rgba(shadowRgb, isLight ? 0.09 : 0.34);

  // User message bubble: frosted accent-tinted mist with top-light lift, subtle paper grain & gilded top glint
  const userBubbleHighBase = isLight
    ? mixRgb(secondarySurfaceRgb, shadowRgb, 0.02)
    : mixRgb(surfaceRaisedRgb, tintRgb, 0.08);
  const userBubbleElevated = isLight
    ? mixRgb(surfaceRgb, userBubbleHighBase, 0.634)
    : mixRgb(canvasRgb, userBubbleHighBase, 0.702);
  const userBubbleBase = mixRgb(userBubbleElevated, accentRgb, isLight ? 0.065 : 0.048);
  const userBubbleTop = isLight
    ? mixRgb(userBubbleBase, highlightRgb, 0.34)
    : mixRgb(userBubbleBase, highlightRgb, 0.055);
  const userBubbleBot = isLight
    ? mixRgb(userBubbleBase, shadowRgb, 0.03)
    : mixRgb(userBubbleBase, shadowRgb, 0.14);
  const userBubbleBg = `linear-gradient(180deg, ${rgba(userBubbleTop, 0.40)} 0%, ${rgba(userBubbleBase, 0.40)} 58%, ${rgba(userBubbleBot, 0.40)} 100%)`;

  const userBubbleBorderRgb = isLight ? accentRgb : accentBrightRgb;
  const userBubbleBorder = rgba(userBubbleBorderRgb, isLight ? 0.224 : 0.184);
  const userBubbleHoverBorder = rgba(userBubbleBorderRgb, isLight ? 0.31 : 0.30);

  const userBubbleTopHi = `inset 0 1px 0 ${rgba(highlightRgb, isLight ? 0.425 : 0.055)}`;
  const userBubbleShadow = isLight
    ? `${userBubbleTopHi}, 0 4px 14px -6px ${rgba(shadowRgb, 0.13)}, 0 1px 3px ${rgba(shadowRgb, 0.05)}`
    : `${userBubbleTopHi}, 0 6px 18px -6px ${rgba(shadowRgb, 0.42)}, 0 1px 3px ${rgba(shadowRgb, 0.24)}`;
  const userBubbleHoverShadow = isLight
    ? `${userBubbleTopHi}, 0 8px 22px -8px ${rgba(shadowRgb, 0.17)}, 0 2px 6px ${rgba(shadowRgb, 0.07)}`
    : `${userBubbleTopHi}, 0 10px 26px -8px ${rgba(shadowRgb, 0.52)}, 0 2px 6px ${rgba(shadowRgb, 0.28)}`;
  const userBubbleBlur = isLight ? 'blur(8px) saturate(1.25)' : 'blur(8px) saturate(1.4)';
  const userBubbleGrainUri = USER_BUBBLE_GRAIN_PNG_URI;
  const userBubbleGrainOpacity = isLight ? '0.28' : '0.22';
  const userBubbleGlint = `linear-gradient(90deg, transparent 0%, ${rgba(secondaryRgb, isLight ? 0.34 : 0.36)} 32%, ${rgba(secondaryRgb, isLight ? 0.72 : 0.78)} 62%, ${rgba(secondaryRgb, isLight ? 0.32 : 0.34)} 84%, transparent 100%)`;

  const userBubbleCodeBg = isLight
    ? rgba(mixRgb(secondaryRgb, tintRgb, 0.50), 0.14)
    : rgba(mixRgb(recessedRgb, shadowRgb, 0.42), 0.86);
  const userBubbleCodeBorder = isLight
    ? rgba(mixRgb(secondaryRgb, tintRgb, 0.45), 0.32)
    : rgba(tintRgb, 0.22);

  const userAvatarBg = rgba(surfaceRgb, 0.92);
  const userAvatarBorder = rgba(tintRgb, isLight ? 0.18 : 0.16);
  const userAvatarShadow = `0 2px 8px -2px ${rgba(shadowRgb, isLight ? 0.12 : 0.30)}`;

  // HUD 4-tier tones
  const hudHighDot = sem.success;
  const hudHighInk = isLight ? mixHex(sem.success, '#000000', 0.16) : mixHex(sem.success, '#ffffff', 0.26);
  const hudMidDot = isLight ? mixHex(sem.success, sem.warning, 0.55) : '#c8df78';
  const hudMidInk = isLight ? mixHex(hudMidDot, '#000000', 0.18) : '#dceca0';
  const hudWarnDot = sem.warning;
  const hudWarnInk = isLight ? mixHex(sem.warning, '#000000', 0.16) : mixHex(sem.warning, '#ffffff', 0.26);
  const hudLowDot = sem.danger;
  const hudLowInk = isLight ? mixHex(sem.danger, '#000000', 0.14) : mixHex(sem.danger, '#ffffff', 0.28);

  // Mascot bubble mood tints (adaptive to light & dark, aligned with frosted float language)
  const loveRgb = parseHexRgb(isLight ? '#c8508e' : '#f376b8');
  const mascotBubbleBg = rgba(isLight ? surfaceRgb : mixRgb(surfaceRgb, canvasRgb, 0.30), isLight ? 0.84 : 0.78);
  const mascotBubbleDotBg = rgba(isLight ? surfaceRgb : surfaceRaisedRgb, isLight ? 0.88 : 0.84);
  const mascotLoveBg = rgba(isLight ? mixRgb(surfaceRgb, loveRgb, 0.08) : [31, 24, 34], isLight ? 0.86 : 0.80);
  const mascotLoveDotBg = rgba(isLight ? mixRgb(surfaceRgb, loveRgb, 0.11) : [36, 26, 39], isLight ? 0.90 : 0.84);
  const mascotGoldBg = rgba(isLight ? mixRgb(surfaceRgb, secondaryRgb, 0.10) : [31, 29, 20], isLight ? 0.86 : 0.80);
  const mascotGoldDotBg = rgba(isLight ? mixRgb(surfaceRgb, secondaryRgb, 0.13) : [36, 33, 22], isLight ? 0.90 : 0.84);
  const mascotAlertBg = rgba(isLight ? mixRgb(surfaceRgb, dangerRgb, 0.09) : [38, 22, 25], isLight ? 0.86 : 0.80);
  const mascotAlertDotBg = rgba(isLight ? mixRgb(surfaceRgb, dangerRgb, 0.12) : [42, 24, 28], isLight ? 0.90 : 0.84);

  // Periodic table glass sub-surfaces (restrained low-alpha tiers over smoked glass)
  const psSurface = isLight
    ? rgba(surfaceRgb, 0.50)
    : rgba(tintRgb, 0.03);
  const psSurfaceContainer = isLight
    ? rgba(recessedRgb, 0.48)
    : rgba(recessedRgb, 0.34);
  const psSurfaceHigh = isLight
    ? rgba(surfaceRaisedRgb, 0.65)
    : rgba(tintRgb, 0.06);
  const psSurfaceHighest = isLight
    ? rgba(parseHexRgb(p.secondarySurface), 0.72)
    : rgba(tintRgb, 0.09);

  // Root tokens map
  const rootTokens = {
    '--hakiaura-canvas': p.canvas,
    '--hakiaura-canvas-rgb': rgbStr(canvasRgb),
    '--hakiaura-sidebar-bg': p.sidebar,
    '--hakiaura-sidebar-rgb': rgbStr(sidebarRgb),
    '--hakiaura-recessed': p.recessed,
    '--hakiaura-recessed-rgb': rgbStr(recessedRgb),
    '--hakiaura-surface': p.surface,
    '--hakiaura-surface-rgb': rgbStr(surfaceRgb),
    '--hakiaura-surface-raised': p.surfaceRaised,
    '--hakiaura-surface-raised-rgb': rgbStr(surfaceRaisedRgb),
    '--hakiaura-surface-glass': p.surfaceGlass,
    '--hakiaura-composer-bg': p.composer,
    '--hakiaura-user-bubble': p.userBubble,

    '--hakiaura-fg': p.fg,
    '--hakiaura-fg-rgb': rgbStr(fgRgb),
    '--hakiaura-fg-secondary': p.fgSecondary,
    '--hakiaura-fg-muted': p.fgMuted,
    '--hakiaura-fg-placeholder': p.fgPlaceholder,
    '--hakiaura-fg-on-accent': p.fgOnAccent,
    '--hakiaura-fg-on-primary-btn': p.fgOnPrimaryBtn,

    '--hakiaura-accent': p.accent,
    '--hakiaura-accent-rgb': rgbStr(accentRgb),
    '--hakiaura-accent-bright': p.accentBright,
    '--hakiaura-accent-bright-rgb': rgbStr(accentBrightRgb),
    '--hakiaura-accent-deep': p.accentDeep,
    '--hakiaura-accent-deep-rgb': rgbStr(accentDeepRgb),
    '--hakiaura-gold': p.secondary,
    '--hakiaura-gold-rgb': rgbStr(secondaryRgb),
    '--hakiaura-tint': p.tint,
    '--hakiaura-tint-rgb': rgbStr(tintRgb),
    '--hakiaura-highlight': p.highlight,
    '--hakiaura-highlight-rgb': rgbStr(highlightRgb),
    '--hakiaura-shadow': p.shadow,
    '--hakiaura-shadow-rgb': rgbStr(shadowRgb),

    '--hakiaura-success': sem.success,
    '--hakiaura-success-rgb': rgbStr(successRgb),
    '--hakiaura-warning': sem.warning,
    '--hakiaura-warning-rgb': rgbStr(warningRgb),
    '--hakiaura-info': sem.info,
    '--hakiaura-info-rgb': rgbStr(infoRgb),
    '--hakiaura-important': sem.important,
    '--hakiaura-important-rgb': rgbStr(importantRgb),
    '--hakiaura-danger': sem.danger,
    '--hakiaura-danger-rgb': rgbStr(dangerRgb),
    '--hakiaura-danger-fg': dangerFg,
    '--hakiaura-danger-hover-fg': dangerHoverFg,
    '--hakiaura-danger-bg': dangerBg,
    '--hakiaura-danger-hover-bg': dangerHoverBg,
    '--hakiaura-danger-border': dangerBorder,
    '--hakiaura-danger-hover-border': rgba(dangerRgb, isLight ? 0.48 : 0.50),

    '--hakiaura-hover-wash': hoverWash,
    '--hakiaura-border-subtle': borderSubtle,
    '--hakiaura-border-strong': borderStrong,
    '--hakiaura-card-highlight': rgba(highlightRgb, isLight ? 0.72 : 0.05),
    '--hakiaura-card-shadow-sm': isLight ? `0 2px 8px -4px ${rgba(shadowRgb, 0.10)}` : `0 3px 10px -4px ${rgba(shadowRgb, 0.28)}`,
    '--hakiaura-card-shadow-md': isLight ? `0 8px 24px -10px ${rgba(shadowRgb, 0.14)}, 0 2px 6px -1px ${rgba(shadowRgb, 0.06)}` : `0 10px 28px -12px ${rgba(shadowRgb, 0.38)}, 0 2px 8px -2px ${rgba(shadowRgb, 0.16)}`,

    '--hakiaura-glass-grain': 'none',
    '--hakiaura-glass-float-bg': glassFloatBg,
    '--hakiaura-glass-float-surface': glassFloatSurface,
    '--hakiaura-glass-float-blur': 'blur(16px) saturate(1.25)',
    '--hakiaura-glass-float-border': glassFloatBorder,
    '--hakiaura-glass-float-highlight': glassFloatHighlight,
    '--hakiaura-glass-float-shadow': glassFloatShadow,

    '--hakiaura-glass-modal-bg': glassModalBg,
    '--hakiaura-glass-modal-surface': glassModalSurface,
    '--hakiaura-glass-modal-blur': 'blur(18px) saturate(1.2)',
    '--hakiaura-glass-modal-border': glassModalBorder,
    '--hakiaura-glass-modal-highlight': glassModalHighlight,
    '--hakiaura-glass-modal-shadow': glassModalShadow,
    '--hakiaura-glass-composer-bg': composerGlassBg,
    '--hakiaura-glass-composer-surface': composerGlassSurface,
    '--hakiaura-glass-composer-blur': composerGlassBlur,
    '--hakiaura-glass-composer-border': composerGlassBorder,
    '--hakiaura-glass-composer-shadow': composerGlassShadow,
    '--hakiaura-glass-composer-focus-shadow': composerGlassFocusShadow,
    '--hakiaura-glass-sidebar-bg': glassSidebarBg,
    '--hakiaura-glass-content-bg': glassContentBg,
    '--hakiaura-glass-inner-bg': glassInnerBg,
    '--hakiaura-glass-inner-hover-bg': glassInnerHoverBg,
    '--hakiaura-glass-control-bg': glassControlBg,
    '--hakiaura-glass-tooltip-blur': 'blur(12px) saturate(1.2)',
    '--hakiaura-backdrop-scrim': backdropScrim,
    '--hakiaura-backdrop-focus-scrim': backdropFocusScrim,
    '--hakiaura-backdrop-focus-blur': backdropFocusBlur,
    '--hakiaura-tooltip-bg': rgba(tooltipBase, isLight ? 0.86 : 0.82),
    '--hakiaura-tooltip-shadow': isLight
      ? `0 2px 8px -2px ${rgba(shadowRgb, 0.08)}, 0 8px 18px -6px ${rgba(shadowRgb, 0.10)}`
      : `0 4px 12px -2px ${rgba(shadowRgb, 0.34)}, 0 8px 20px -6px ${rgba(shadowRgb, 0.34)}`,

    '--hakiaura-item-hover-bg': itemHoverBg,
    '--hakiaura-item-active-bg': itemActiveBg,
    '--hakiaura-item-active-ring': itemActiveRing,

    '--hakiaura-primary-btn-bg': `linear-gradient(155deg, ${primaryBtnGradStart}, ${primaryBtnGradEnd})`,
    '--hakiaura-primary-btn-hover-bg': `linear-gradient(155deg, ${primaryBtnHoverStart}, ${primaryBtnHoverEnd})`,
    '--hakiaura-primary-btn-border': primaryBtnBorder,
    '--hakiaura-primary-btn-hover-border': rgba(accentBrightRgb, isLight ? 0.56 : 0.50),
    '--hakiaura-primary-btn-shadow': primaryBtnShadow,
    '--hakiaura-primary-btn-hover-shadow': primaryBtnHoverShadow,

    // Antigravity brand logo — theme dual-accent glaze (warm gold infused with moss green in dark; sunlit amber infused with twilight indigo in light)
    '--hakiaura-brand-logo-base': isLight ? p.accent : p.secondary,
    '--hakiaura-brand-logo-fill': isLight
      ? [
          `radial-gradient(ellipse 68% 58% at 36% 20%, ${mixHex(p.secondary, '#fff3d6', 0.22)} 0%, ${p.secondary} 46%, transparent 80%)`,
          `radial-gradient(ellipse 76% 64% at 82% 88%, ${p.accentDeep} 0%, ${p.accent} 44%, transparent 78%)`,
          `radial-gradient(ellipse 62% 52% at 14% 86%, ${p.accent} 0%, transparent 72%)`,
          `linear-gradient(148deg, ${p.secondary} 0%, ${p.accentBright} 44%, ${p.accent} 74%, ${p.accentDeep} 100%)`,
        ].join(', ')
      : [
          `radial-gradient(ellipse 66% 56% at 36% 20%, ${mixHex(p.secondary, '#fff7dc', 0.34)} 0%, ${p.secondary} 46%, transparent 80%)`,
          `radial-gradient(ellipse 78% 66% at 82% 88%, ${p.accent} 0%, ${p.accentBright} 42%, transparent 78%)`,
          `radial-gradient(ellipse 66% 54% at 14% 86%, ${mixHex(p.accentBright, p.secondary, 0.30)} 0%, transparent 72%)`,
          `linear-gradient(150deg, ${p.secondary} 0%, ${mixHex(p.secondary, p.accentBright, 0.36)} 56%, ${mixHex(p.accent, p.accentDeep, 0.18)} 100%)`,
        ].join(', '),
    '--hakiaura-brand-logo-glow': rgba(isLight ? accentRgb : secondaryRgb, isLight ? 0.24 : 0.36),
    '--hakiaura-brand-logo-glow-secondary': rgba(isLight ? secondaryRgb : accentBrightRgb, isLight ? 0.22 : 0.28),
    // Legacy aliases preserved for backward compatibility
    '--hakiaura-brand-star-core': isLight ? mixHex(p.accentBright, p.secondary, 0.38) : mixHex(p.secondary, '#fff6d8', 0.28),
    '--hakiaura-brand-star-mid': 'var(--hakiaura-brand-logo-base)',
    '--hakiaura-brand-star-edge': isLight ? p.accentDeep : mixHex(p.accentBright, p.secondary, 0.24),
    '--hakiaura-brand-star-glow': 'var(--hakiaura-brand-logo-glow)',
    '--hakiaura-brand-star-fill': 'var(--hakiaura-brand-logo-fill)',

    // Composer thinking/streaming cancel button orbiting halo
    '--hakiaura-stop-orbit-bg': isLight
      ? `conic-gradient(from 0deg, ${p.accent} 0deg, ${p.secondary} 110deg, ${p.accentBright} 210deg, ${p.accentDeep} 300deg, ${p.accent} 360deg)`
      : `conic-gradient(from 0deg, ${p.accentBright} 0deg, ${p.secondary} 95deg, ${p.accent} 195deg, ${mixHex(p.accentDeep, p.canvas, 0.28)} 285deg, ${p.accentBright} 360deg)`,
    '--hakiaura-stop-cap-bg': isLight
      ? `radial-gradient(120% 120% at 50% 0%, ${p.surface}, ${p.secondarySurface})`
      : `radial-gradient(120% 120% at 50% 0%, ${p.surfaceRaised}, ${p.recessed})`,
    '--hakiaura-stop-square-bg': isLight ? p.accentDeep : mixHex(p.fg, p.secondary, 0.24),
    '--hakiaura-stop-square-hover-bg': isLight ? sem.danger : '#ffffff',
    '--hakiaura-stop-shadow': `0 0 14px -2px ${rgba(accentRgb, isLight ? 0.34 : 0.46)}, 0 2px 6px ${rgba(shadowRgb, isLight ? 0.16 : 0.42)}`,

    // Composer footer instrument tokens (Orchestrator pill, recording indicator, voice orb)
    '--hakiaura-orch-pill-ink': isLight ? mixHex(p.secondary, p.fg, 0.32) : p.secondary,
    '--hakiaura-rec-dot': isLight ? mixHex(sem.danger, '#d63b3b', 0.45) : mixHex(sem.danger, '#ff5555', 0.45),
    '--hakiaura-rec-dot-glow': rgba(
      mixRgb(dangerRgb, isLight ? [214, 59, 59] : [255, 85, 85], 0.45),
      isLight ? 0.45 : 0.85,
    ),
    '--hakiaura-rec-pill-fg': mixHex(sem.danger, p.fg, isLight ? 0.14 : 0.22),
    '--hakiaura-voice-orb-base': isLight
      ? `linear-gradient(165deg, ${rgba(highlightRgb, 0.92)}, ${rgba(surfaceRaisedRgb, 0.82)})`
      : `linear-gradient(165deg, ${rgba(highlightRgb, 0.09)}, ${rgba(highlightRgb, 0.02)})`,
    '--hakiaura-voice-orb-rim': rgba(highlightRgb, isLight ? 0.95 : 0.22),
    '--hakiaura-voice-orb-hover-rim': rgba(highlightRgb, isLight ? 0.95 : 0.28),

    // Locked brand quota tokens (accent-independent across all dark/light themes)
    '--hakiaura-quota-gemini-ink': isLight ? '#236e49' : '#78e0a8',
    '--hakiaura-quota-gemini-dot': isLight ? '#33885c' : '#57d192',
    '--hakiaura-quota-gemini-bar-a': isLight ? '#2f7d54' : '#3ea873',
    '--hakiaura-quota-gemini-bar-b': isLight ? '#4aa374' : '#6ee0a4',
    '--hakiaura-quota-claude-ink': isLight ? '#a64d2a' : '#f0b388',
    '--hakiaura-quota-claude-dot': isLight ? '#c46238' : '#e59564',
    '--hakiaura-quota-claude-bar-a': isLight ? '#b0532c' : '#cc7b4e',
    '--hakiaura-quota-claude-bar-b': isLight ? '#d67a4d' : '#f0ab7e',

    // Global settings & edge-case uniformity helpers
    '--hakiaura-row-hover-bg': rgba(tintRgb, isLight ? 0.045 : 0.04),
    '--hakiaura-divider-fade': `linear-gradient(90deg, transparent 0%, ${rgba(tintRgb, isLight ? 0.14 : 0.11)} 10%, ${rgba(tintRgb, isLight ? 0.14 : 0.11)} 90%, transparent 100%)`,
    '--hakiaura-select-option-bg': p.surface,
    '--hakiaura-select-option-fg': p.fg,
    '--hakiaura-range-track': rgba(tintRgb, isLight ? 0.20 : 0.16),
    '--hakiaura-range-thumb': isLight ? p.accent : p.accentBright,

    '--hakiaura-field-bg': fieldBg,
    '--hakiaura-field-hover-bg': fieldHoverBg,
    '--hakiaura-field-inset-shadow': `inset 0 1px 2px ${rgba(shadowRgb, isLight ? 0.08 : 0.28)}`,
    '--hakiaura-recessed-soft-bg': recessedSoftBg,
    '--hakiaura-switch-track': rgba(tintRgb, isLight ? 0.18 : 0.14),
    '--hakiaura-switch-checked-bg': `linear-gradient(135deg, ${p.accent}, ${p.accentDeep})`,
    '--hakiaura-switch-thumb': isLight ? '#ffffff' : p.fgOnPrimaryBtn,

    '--hakiaura-link-color': p.link,
    '--hakiaura-link-rgb': rgbStr(linkRgb),
    '--hakiaura-file-link-fg': fileLinkFg,
    '--hakiaura-file-link-bg': fileLinkBg,
    '--hakiaura-file-link-border': fileLinkBorder,
    '--hakiaura-file-link-hover-fg': fileLinkHoverFg,
    '--hakiaura-file-link-hover-bg': fileLinkHoverBg,
    '--hakiaura-file-link-hover-border': fileLinkHoverBorder,
    '--hakiaura-file-link-hover-shadow': fileLinkHoverShadow,
    '--hakiaura-inline-code-bg': inlineCodeBg,
    '--hakiaura-inline-code-border': inlineCodeBorder,
    '--hakiaura-inline-code-color': inlineCodeColor,
    '--hakiaura-inline-code-shadow': inlineCodeShadow,
    '--hakiaura-code-block-bg': codeBlockBg,
    '--hakiaura-code-block-border': codeBlockBorder,
    '--hakiaura-code-block-shadow': codeBlockShadow,
    '--hakiaura-code-header-bg': codeHeaderBg,
    '--hakiaura-code-header-border': codeHeaderBorder,

    '--hakiaura-section-title-color': `color-mix(in srgb, var(--hakiaura-accent-bright) ${isLight ? '68%' : '58%'}, var(--foreground, ${p.fg}))`,
    '--hakiaura-ws-header-color': isLight ? p.accent : p.secondary,
    '--hakiaura-ws-header-icon-color': `color-mix(in srgb, var(--hakiaura-ws-header-color) 86%, transparent)`,
    '--hakiaura-selected-accent': isLight ? p.accent : p.accentBright,
    '--hakiaura-thinking-row-color': p.secondary,
    '--hakiaura-tree-guide-color': rgba(tintRgb, isLight ? 0.14 : 0.09),
    '--hakiaura-tree-guide-active-color': rgba(accentRgb, isLight ? 0.50 : 0.45),

    '--hakiaura-scrollbar-thumb': rgba(tintRgb, isLight ? 0.24 : 0.24),
    '--hakiaura-scrollbar-thumb-hover': rgba(accentRgb, isLight ? 0.48 : 0.44),
    '--hakiaura-scrollbar-thumb-active': rgba(accentRgb, isLight ? 0.68 : 0.66),

    '--hakiaura-control-bg': rgba(tintRgb, isLight ? 0.05 : 0.045),
    '--hakiaura-control-hover-bg': rgba(tintRgb, isLight ? 0.10 : 0.10),
    '--hakiaura-control-border': rgba(tintRgb, isLight ? 0.15 : 0.11),
    '--hakiaura-control-hover-border': rgba(tintRgb, isLight ? 0.26 : 0.22),
    '--hakiaura-control-ink': p.fgControl,
    '--hakiaura-control-hover-ink': p.fg,

    // Unified Icon Chip (Scheme A: Tinted Glass Chip) & Sidebar Floating Capsule Dock
    '--hakiaura-icon-chip-hover-bg': isLight
      ? `linear-gradient(180deg, ${rgba(highlightRgb, 0.78)} 0%, ${rgba(accentRgb, 0.068)} 100%)`
      : `linear-gradient(180deg, ${rgba(highlightRgb, 0.105)} 0%, ${rgba(accentRgb, 0.08)} 100%)`,
    '--hakiaura-icon-chip-hover-shadow': isLight
      ? `0 2px 6px -1px ${rgba(shadowRgb, 0.09)}, 0 1px 2px ${rgba(shadowRgb, 0.05)}, inset 0 1px 0 ${rgba(highlightRgb, 0.90)}, inset 0 0 0 1px ${rgba(accentRgb, 0.11)}`
      : `0 3px 10px -2px ${rgba(shadowRgb, 0.42)}, inset 0 1px 0 ${rgba(highlightRgb, 0.14)}, inset 0 0 0 1px ${rgba(accentBrightRgb, 0.16)}`,
    '--hakiaura-icon-chip-active-bg': isLight
      ? `linear-gradient(180deg, ${rgba(accentRgb, 0.125)} 0%, ${rgba(accentRgb, 0.065)} 100%)`
      : `linear-gradient(180deg, ${rgba(accentRgb, 0.20)} 0%, ${rgba(accentRgb, 0.10)} 100%)`,
    '--hakiaura-icon-chip-active-shadow': isLight
      ? `inset 0 1px 0 ${rgba(highlightRgb, 0.72)}, inset 0 0 0 1px ${rgba(accentRgb, 0.17)}`
      : `inset 0 1px 0 ${rgba(highlightRgb, 0.16)}, inset 0 0 0 1px ${rgba(accentBrightRgb, 0.26)}`,
    '--hakiaura-icon-chip-active-ink': isLight
      ? mixHex(p.accent, p.accentDeep, 0.28)
      : mixHex(p.accentBright, '#ffffff', 0.14),
    '--hakiaura-icon-chip-indicator': isLight ? p.accent : p.accentBright,
    '--hakiaura-icon-chip-indicator-glow': rgba(accentRgb, isLight ? 0.56 : 0.66),
    '--hakiaura-icon-chip-danger-bg': isLight
      ? `linear-gradient(180deg, ${rgba(dangerRgb, 0.15)} 0%, ${rgba(dangerRgb, 0.09)} 100%)`
      : `linear-gradient(180deg, ${rgba(dangerRgb, 0.24)} 0%, ${rgba(dangerRgb, 0.14)} 100%)`,
    '--hakiaura-icon-chip-danger-shadow': isLight
      ? `0 2px 6px -1px ${rgba(dangerRgb, 0.14)}, inset 0 1px 0 ${rgba(highlightRgb, 0.65)}, inset 0 0 0 1px ${rgba(dangerRgb, 0.22)}`
      : `0 3px 10px -2px ${rgba(shadowRgb, 0.44)}, inset 0 1px 0 ${rgba(highlightRgb, 0.12)}, inset 0 0 0 1px ${rgba(dangerRgb, 0.30)}`,
    '--hakiaura-dock-capsule-bg': rgba(surfaceRgb, isLight ? 0.74 : 0.78),
    '--hakiaura-dock-capsule-border': rgba(tintRgb, 0.13),
    '--hakiaura-dock-capsule-shadow': isLight
      ? `0 4px 14px -4px ${rgba(shadowRgb, 0.11)}, inset 0 1px 0 ${rgba(highlightRgb, 0.86)}`
      : `0 6px 18px -4px ${rgba(shadowRgb, 0.48)}, inset 0 1px 0 ${rgba(highlightRgb, 0.09)}`,
    '--hakiaura-dock-glide-bg': isLight
      ? `linear-gradient(180deg, ${rgba(highlightRgb, 0.84)} 0%, ${rgba(tintRgb, 0.065)} 100%)`
      : `linear-gradient(180deg, ${rgba(highlightRgb, 0.115)} 0%, ${rgba(accentRgb, 0.08)} 100%)`,
    '--hakiaura-dock-glide-shadow': isLight
      ? `0 2px 7px -2px ${rgba(shadowRgb, 0.12)}, inset 0 1px 0 ${rgba(highlightRgb, 0.92)}, inset 0 0 0 1px ${rgba(tintRgb, 0.11)}`
      : `0 3px 10px -2px ${rgba(shadowRgb, 0.44)}, inset 0 1px 0 ${rgba(highlightRgb, 0.15)}, inset 0 0 0 1px ${rgba(tintRgb, 0.13)}`,

    // Right Aux Pane Tab (Soft Mist Jade Chip + 1px bottom accent hairline)
    '--hakiaura-aux-tab-active-bg': isLight
      ? `linear-gradient(180deg, ${rgba(surfaceRgb, 0.92)} 0%, ${rgba(surfaceRgb, 0.74)} 100%)`
      : `linear-gradient(180deg, ${rgba(highlightRgb, 0.085)} 0%, ${rgba(tintRgb, 0.04)} 100%)`,
    '--hakiaura-aux-tab-active-shadow': isLight
      ? `0 1px 4px -1px ${rgba(shadowRgb, 0.09)}, 0 1px 2px ${rgba(shadowRgb, 0.04)}, inset 0 1px 0 ${rgba(highlightRgb, 0.95)}, inset 0 0 0 1px ${rgba(tintRgb, 0.11)}`
      : `0 2px 6px -2px ${rgba(shadowRgb, 0.42)}, inset 0 1px 0 ${rgba(highlightRgb, 0.11)}, inset 0 0 0 1px ${rgba(tintRgb, 0.11)}`,
    '--hakiaura-aux-tab-hover-bg': rgba(tintRgb, isLight ? 0.055 : 0.05),
    '--hakiaura-aux-tab-accent-line': rgba(isLight ? accentRgb : accentBrightRgb, isLight ? 0.76 : 0.78),
    '--hakiaura-aux-tab-accent-glow': rgba(accentRgb, isLight ? 0.24 : 0.34),

    // Conversation stage & avatars
    '--hakiaura-aura-primary-rgb': rgbStr(accentRgb),
    '--hakiaura-aura-secondary-rgb': rgbStr(secondaryRgb),
    '--hakiaura-aura-opacity-scale': isLight ? '1.35' : '1',
    '--hakiaura-grid-line': gridLineColor,
    '--hakiaura-dot-grid-size': '12px',
    '--hakiaura-dot-base-rgb': rgbStr(dotBaseRgb),
    '--hakiaura-dot-glow-rgb': rgbStr(dotGlowRgb),
    '--hakiaura-dot-base': dotBaseColor,
    '--hakiaura-dot-glow': dotGlowColor,
    '--hakiaura-dot-base-subtle': dotBaseSubtleColor,
    '--hakiaura-dot-glow-subtle': dotGlowSubtleColor,
    '--hakiaura-vignette-edge': vignetteEdge,
    '--hakiaura-user-bubble-bg': userBubbleBg,
    '--hakiaura-user-bubble-border': userBubbleBorder,
    '--hakiaura-user-bubble-hover-border': userBubbleHoverBorder,
    '--hakiaura-user-bubble-shadow': userBubbleShadow,
    '--hakiaura-user-bubble-hover-shadow': userBubbleHoverShadow,
    '--hakiaura-user-bubble-blur': userBubbleBlur,
    '--hakiaura-user-bubble-grain': userBubbleGrainUri,
    '--hakiaura-user-bubble-grain-opacity': userBubbleGrainOpacity,
    '--hakiaura-user-bubble-glint': userBubbleGlint,
    '--hakiaura-user-bubble-code-bg': userBubbleCodeBg,
    '--hakiaura-user-bubble-code-border': userBubbleCodeBorder,
    '--hakiaura-user-avatar-bg': userAvatarBg,
    '--hakiaura-user-avatar-border': userAvatarBorder,
    '--hakiaura-user-avatar-shadow': userAvatarShadow,
    '--hakiaura-agent-avatar-base': rgba(isLight ? surfaceRgb : surfaceGlassRgb, isLight ? 0.96 : 0.94),
    '--hakiaura-error-avatar-base': rgba(isLight ? mixRgb(surfaceRgb, dangerRgb, 0.08) : [24, 18, 19], 0.95),
    '--hakiaura-table-bg': rgba(isLight ? surfaceRgb : recessedRgb, isLight ? 0.72 : 0.48),
    '--hakiaura-table-header-bg': rgba(tintRgb, isLight ? 0.065 : 0.055),
    '--hakiaura-table-hover-bg': rgba(tintRgb, isLight ? 0.035 : 0.03),
    '--hakiaura-step-plan-bg': rgba(isLight ? surfaceRaisedRgb : surfaceRgb, isLight ? 0.78 : 0.62),

    // HUD tiers
    '--hakiaura-hud-bg': rgba(isLight ? surfaceRgb : recessedRgb, isLight ? 0.86 : 0.72),
    '--hakiaura-hud-hover-bg': rgba(isLight ? surfaceRaisedRgb : surfaceRaisedRgb, isLight ? 0.95 : 0.88),
    '--hakiaura-hud-high-dot': hudHighDot,
    '--hakiaura-hud-high-ink': hudHighInk,
    '--hakiaura-hud-mid-dot': hudMidDot,
    '--hakiaura-hud-mid-ink': hudMidInk,
    '--hakiaura-hud-warn-dot': hudWarnDot,
    '--hakiaura-hud-warn-ink': hudWarnInk,
    '--hakiaura-hud-low-dot': hudLowDot,
    '--hakiaura-hud-low-ink': hudLowInk,

    // Periodic selector surfaces
    '--hakiaura-ps-surface': psSurface,
    '--hakiaura-ps-surface-container': psSurfaceContainer,
    '--hakiaura-ps-surface-high': psSurfaceHigh,
    '--hakiaura-ps-surface-highest': psSurfaceHighest,
    '--hakiaura-ps-text-disable': rgba(fgRgb, 0.36),
    '--hakiaura-ps-tile-shadow-tight': rgba(shadowRgb, isLight ? 0.14 : 0.45),
    '--hakiaura-ps-tile-shadow-soft': rgba(shadowRgb, isLight ? 0.10 : 0.32),
    '--hakiaura-ps-tile-edge-highlight': rgba(highlightRgb, isLight ? 0.70 : 0.14),
    '--hakiaura-ps-tile-edge-side': rgba(highlightRgb, isLight ? 0.42 : 0.07),
    '--hakiaura-ps-sheen-top': rgba(highlightRgb, isLight ? 0.44 : 0.11),
    '--hakiaura-ps-sheen-bot': rgba(shadowRgb, isLight ? 0.07 : 0.24),
    '--hakiaura-ps-dormant-bg': isLight ? rgba(tintRgb, 0.020) : rgba(highlightRgb, 0.028),
    '--hakiaura-ps-dormant-border': isLight ? rgba(tintRgb, 0.115) : rgba(tintRgb, 0.12),
    '--hakiaura-ps-spotlight-core': isLight ? rgba(accentRgb, 0.095) : rgba(accentBrightRgb, 0.115),
    '--hakiaura-ps-nucleus-ink': '#ffffff',

    // Mascot bubbles
    '--hakiaura-bubble-bg': mascotBubbleBg,
    '--hakiaura-bubble-border': rgba(tintRgb, isLight ? 0.24 : 0.24),
    '--hakiaura-bubble-glow': rgba(accentBrightRgb, isLight ? 0.14 : 0.12),
    '--hakiaura-bubble-ink': p.fg,
    '--hakiaura-bubble-dot-bg': mascotBubbleDotBg,
    '--hakiaura-bubble-dot-border': rgba(tintRgb, isLight ? 0.28 : 0.28),
    '--hakiaura-bubble-love-bg': mascotLoveBg,
    '--hakiaura-bubble-love-border': rgba(loveRgb, 0.38),
    '--hakiaura-bubble-love-glow': rgba(loveRgb, 0.18),
    '--hakiaura-bubble-love-ink': isLight ? '#6e2249' : '#f6e7f2',
    '--hakiaura-bubble-love-dot-bg': mascotLoveDotBg,
    '--hakiaura-bubble-gold-bg': mascotGoldBg,
    '--hakiaura-bubble-gold-border': rgba(secondaryRgb, 0.40),
    '--hakiaura-bubble-gold-glow': rgba(secondaryRgb, 0.18),
    '--hakiaura-bubble-gold-ink': isLight ? '#6b4714' : '#f5eed8',
    '--hakiaura-bubble-gold-dot-bg': mascotGoldDotBg,
    '--hakiaura-bubble-alert-bg': mascotAlertBg,
    '--hakiaura-bubble-alert-border': rgba(dangerRgb, 0.42),
    '--hakiaura-bubble-alert-glow': rgba(dangerRgb, 0.18),
    '--hakiaura-bubble-alert-ink': isLight ? '#7a2525' : '#fae4e6',
    '--hakiaura-bubble-alert-dot-bg': mascotAlertDotBg,

    // Home stage WebGL2 Gemini 4-point star stochastic noise + dispersing particles + Editorial Hero
    '--hakiaura-home-star-bg-base': theme.home.starBgBase,
    '--hakiaura-home-star-bg-edge': theme.home.starBgEdge,
    '--hakiaura-home-star-bg-aura': theme.home.starBgAura,
    '--hakiaura-home-star-floor': theme.home.starFloor,
    '--hakiaura-home-star-rim': theme.home.starRim,
    '--hakiaura-home-star-bright': theme.home.starBright,
    '--hakiaura-home-star-mid': theme.home.starMid,
    '--hakiaura-home-star-deep': theme.home.starDeep,
    '--hakiaura-home-star-dust': theme.home.starDust,
    '--hakiaura-home-pt-birth-a': theme.home.ptBirthA,
    '--hakiaura-home-pt-birth-b': theme.home.ptBirthB,
    '--hakiaura-home-pt-mid': theme.home.ptMid,
    '--hakiaura-home-pt-tail': theme.home.ptTail,
    '--hakiaura-home-ripple-crest': theme.home.rippleCrest,
    '--hakiaura-home-hakimi-ink': theme.home.hakimiInk,
    '--hakiaura-home-hakimi-dot': theme.home.hakimiDot,
    '--hakiaura-home-hakimi-hi': theme.home.hakimiHi,
    '--hakiaura-home-hakimi-warm': theme.home.hakimiWarm,
    '--hakiaura-home-hakimi-gold-bright': theme.home.hakimiGoldBright,
    '--hakiaura-home-hakimi-deep': theme.home.hakimiDeep,
    '--hakiaura-home-star-hint-bg': isLight ? rgba(surfaceRgb, 0.84) : rgba(surfaceRgb, 0.72),
    '--hakiaura-home-star-hint-border': rgba(secondaryRgb, isLight ? 0.30 : 0.28),
    '--hakiaura-home-star-hint-fg': isLight ? mixHex(p.secondary, p.fg, 0.34) : mixHex(p.secondary, p.highlight, 0.36),
    '--hakiaura-home-hero-eyebrow': theme.home.heroEyebrow,
    '--hakiaura-home-hero-quote-top': theme.home.heroQuoteTop,
    '--hakiaura-home-hero-quote-mid': theme.home.heroQuoteMid,
    '--hakiaura-home-hero-quote-bot': theme.home.heroQuoteBot,
    '--hakiaura-home-hero-author': theme.home.heroAuthor,
    '--hakiaura-home-hero-dot-bg': rgba(canvasRgb, isLight ? 0.42 : 0.30),
    '--hakiaura-home-hero-dot-accent': isLight ? rgba(secondaryRgb, 0.18) : rgba(secondaryRgb, 0.20),
    '--hakiaura-home-hero-quote-shadow': isLight
      ? `drop-shadow(0 1px 10px ${rgba(canvasRgb, 0.90)})`
      : `drop-shadow(0 2px 14px ${rgba(shadowRgb, 0.80)})`,
    '--hakiaura-home-hero-eyebrow-shadow': isLight
      ? `0 1px 8px ${rgba(canvasRgb, 0.92)}`
      : `0 1px 12px ${rgba(shadowRgb, 0.88)}, 0 0 14px ${rgba(secondaryRgb, 0.36)}`,
    '--hakiaura-home-hero-author-shadow': isLight
      ? `0 1px 8px ${rgba(canvasRgb, 0.92)}`
      : `0 1px 10px ${rgba(shadowRgb, 0.85)}`,

    // C-scheme E-Ink paper-ink typography rendering tokens (light & dark optical compensation)
    '--hakiaura-ink-prose-fg': isLight
      ? mixHex(p.fg, '#000000', 0.24)
      : mixHex(p.fg, p.canvas, 0.08),
    '--hakiaura-ink-prose-shadow': isLight
      ? '0 0 0.58px color-mix(in srgb, currentColor 28%, transparent), 0 0.25px 0.22px color-mix(in srgb, currentColor 15%, transparent)'
      : `0 0.8px 0.8px ${rgba(shadowRgb, 0.58)}, 0 0 0.42px color-mix(in srgb, currentColor 12%, transparent)`,
    '--hakiaura-ink-ui-shadow': isLight
      ? '0 0 0.48px color-mix(in srgb, currentColor 24%, transparent), 0 0.2px 0.18px color-mix(in srgb, currentColor 12%, transparent)'
      : `0 0.6px 0.6px ${rgba(shadowRgb, 0.46)}, 0 0 0.32px color-mix(in srgb, currentColor 10%, transparent)`,
  };

  // Host + NUX + Onyx + Editor + Charts + Tooltip + Syntax + VS Code tokens
  const hostTokens = {
    'color-scheme': theme.scheme,
    '--background': p.canvas,
    '--content': p.canvas,
    '--shell': p.canvas,
    '--body-background': p.canvas,
    '--shell-canvas': p.sidebar,
    '--sidebar': p.sidebar,
    '--card': p.surface,
    '--popover': p.surface,
    '--glass': 'var(--hakiaura-glass-float-bg)',
    '--secondary': p.secondarySurface,
    '--sidebar-secondary': p.secondarySurface,
    '--muted': p.mutedSurface,
    '--sidebar-muted': p.mutedSurface,
    '--border': p.borderSolid,
    '--card-border': p.cardBorderSolid,
    '--glass-border': 'var(--hakiaura-glass-float-border)',
    '--glass-shadow': 'var(--hakiaura-glass-float-shadow)',
    '--scrim': rgba(shadowRgb, isLight ? 0.20 : 0.36),
    '--home-glow': `radial-gradient(ellipse 65% 45% at 50% 0%, ${rgba(isLight ? secondaryRgb : accentRgb, isLight ? 0.16 : 0.10)}, transparent 72%)`,
    '--glass-highlight': rgba(highlightRgb, isLight ? 0.80 : 0.14),

    '--foreground': p.fg,
    '--popover-foreground': p.fg,
    '--secondary-foreground': p.fgSecondary,
    '--muted-foreground': p.fgMuted,
    '--placeholder': p.fgPlaceholder,
    '--code-foreground': isLight ? p.fg : mixHex(p.fg, '#ffffff', 0.12),

    '--primary': p.accent,
    '--primary-foreground': p.fgOnAccent,
    '--cta': p.accent,
    '--cta-foreground': p.fgOnAccent,
    '--link': p.link,
    '--success': sem.success,
    '--warning': sem.warning,
    '--error': sem.danger,

    '--nux-radius-md': '12px',
    '--nux-radius-lg': '16px',
    '--nux-radius-xl': '16px',
    '--nux-radius-2xl': '20px',
    '--nux-composer-radius': '16px',
    '--nux-composer-frame-radius': '17px',
    '--nux-focus-ring': rgba(accentBrightRgb, isLight ? 0.45 : 0.55),
    '--nux-chip-shadow': isLight
      ? `0 6px 16px -4px ${rgba(shadowRgb, 0.16)}, 0 1px 3px ${rgba(shadowRgb, 0.08)}`
      : `0 6px 18px -4px ${rgba(shadowRgb, 0.52)}, 0 1px 3px ${rgba(shadowRgb, 0.30)}`,

    '--onyx-frame': p.recessed,
    '--onyx-well': mixHex(p.canvas, p.surface, 0.4),
    '--onyx-raised': p.surfaceRaised,
    '--onyx-selected': rgba(accentRgb, isLight ? 0.14 : 0.12),
    '--onyx-key': p.secondarySurface,

    '--fg-cursor': p.accentBright,
    '--focus-ring-color': rgba(accentRgb, 0.45),
    '--focus-ring-offset-color': p.canvas,
    '--bg-selection': rgba(accentRgb, isLight ? 0.22 : 0.26),
    '--bg-selection-overlay': rgba(accentRgb, isLight ? 0.18 : 0.22),
    '--bg-cursor-line': rgba(tintRgb, isLight ? 0.055 : 0.05),
    '--editor-selection-background': rgba(accentRgb, isLight ? 0.24 : 0.28),
    '--editor-comment-selection-background': rgba(secondaryRgb, isLight ? 0.22 : 0.22),
    '--editor-find-match-background': rgba(secondaryRgb, isLight ? 0.32 : 0.28),
    '--editor-find-current-background': rgba(secondaryRgb, isLight ? 0.50 : 0.48),
    '--editor-find-current-border': rgba(secondaryRgb, 0.82),
    '--editor-diff-inserted-line-background': rgba(successRgb, isLight ? 0.13 : 0.15),
    '--editor-diff-inserted-text-background': rgba(successRgb, isLight ? 0.24 : 0.28),
    '--editor-diff-removed-line-background': rgba(dangerRgb, isLight ? 0.12 : 0.14),
    '--editor-diff-removed-text-background': rgba(dangerRgb, isLight ? 0.24 : 0.28),

    '--chart-1': theme.charts.c1,
    '--chart-2': theme.charts.c2,
    '--chart-3': theme.charts.c3,
    '--chart-4': theme.charts.c4,
    '--chart-5': theme.charts.c5,
    '--chart-6': theme.charts.c6,
    '--chart-blue': theme.charts.blue,
    '--chart-green': theme.charts.green,
    '--chart-purple': theme.charts.purple,
    '--chart-yellow': theme.charts.yellow,
    '--chart-orange': theme.charts.orange,
    '--chart-red': theme.charts.red,

    '--rt-color-dark': isLight ? p.surface : mixHex(p.canvas, p.surface, 0.72),
    '--rt-color-white': p.fg,
    '--rt-color-info': p.link,
    '--rt-color-success': sem.success,
    '--rt-color-warning': sem.warning,
    '--rt-color-error': sem.danger,
    '--rt-opacity': '0.96',

    '--syntax-comment': theme.syntax.comment,
    '--syntax-punctuation': theme.syntax.punctuation,
    '--syntax-property': theme.syntax.property,
    '--syntax-deleted': theme.syntax.deleted,
    '--syntax-inserted': theme.syntax.inserted,
    '--syntax-tag': theme.syntax.tag,
    '--syntax-constant': theme.syntax.constant,
    '--syntax-number': theme.syntax.number,
    '--syntax-string': theme.syntax.string,
    '--syntax-attr-name': theme.syntax.attrName,
    '--syntax-builtin': theme.syntax.builtin,
    '--syntax-operator': theme.syntax.operator,
    '--syntax-variable': theme.syntax.variable,
    '--syntax-attr-value': theme.syntax.attrValue,
    '--syntax-keyword': theme.syntax.keyword,
    '--syntax-function': theme.syntax.function,
    '--syntax-class-name': theme.syntax.className,
    '--syntax-regex': theme.syntax.regex,
    '--syntax-default-fg': theme.syntax.defaultFg,

    '--vscode-editor-background': p.canvas,
    '--vscode-editorGutter-background': p.canvas,
    '--vscode-panel-background': p.canvas,
    '--vscode-sideBar-background': p.sidebar,
    '--vscode-titleBar-activeBackground': p.sidebar,
    '--vscode-button-background': p.accent,
    '--vscode-button-hoverBackground': p.accentBright,
    '--vscode-textLink-foreground': p.link,
    '--vscode-editor-findMatchBackground': rgba(secondaryRgb, 0.42),
    '--vscode-editor-findMatchHighlightBackground': rgba(accentRgb, 0.24),
  };

  // PDF SDK tokens (--sdk-*)
  const pdfSdkTokens = {
    '--sdk-background-viewport': p.sidebar,
    '--sdk-background-base': p.canvas,
    '--sdk-background-primary': p.surface,
    '--sdk-background-secondary': p.mutedSurface,
    '--sdk-background-tertiary': p.secondarySurface,
    '--sdk-color-canvas': p.sidebar,
    '--sdk-color-surface': p.surface,
    '--sdk-color-surface-alt': mixHex(p.canvas, p.surface, 0.35),
    '--sdk-color-text-base': p.fg,
    '--sdk-color-text-muted': p.fgMuted,
    '--sdk-color-error': sem.danger,
    '--sdk-color-border-base': rgba(tintRgb, isLight ? 0.14 : 0.12),
    '--sdk-color-border-dark': rgba(tintRgb, isLight ? 0.24 : 0.20),
    '--sdk-color-border-hover': rgba(tintRgb, isLight ? 0.34 : 0.30),
    '--sdk-color-border-light': rgba(tintRgb, isLight ? 0.09 : 0.08),
    '--sdk-primary': p.accent,
    '--sdk-primary-color': p.accent,
    '--sdk-primary-hover': p.accentBright,
    '--sdk-primary-active': p.accentDeep,
    '--sdk-primary-light': rgba(accentRgb, 0.16),
    '--sdk-secondary-color': p.secondarySurface,
    '--sdk-secondary-hover': mixHex(p.secondarySurface, p.tint, 0.08),
    '--sdk-secondary-active': mixHex(p.secondarySurface, p.tint, 0.15),
    '--sdk-action-button-hover-bg': rgba(tintRgb, 0.10),
    '--sdk-action-button-active-bg': rgba(accentRgb, 0.20),
    '--sdk-nav-button-hover-bg': rgba(tintRgb, 0.10),
    '--sdk-nav-button-active-bg': rgba(accentRgb, 0.20),
    '--sdk-button-hover-bg': rgba(tintRgb, 0.10),
    '--sdk-input-bg': p.recessed,
    '--sdk-input-placeholder': p.fgPlaceholder,
    '--sdk-search-bg': p.recessed,
    '--sdk-search-focus-bg': p.recessed,
    '--sdk-search-focus-border': rgba(accentRgb, 0.58),
    '--sdk-search-focus-ring': rgba(accentRgb, 0.20),
    '--sdk-search-icon-color': p.fgMuted,
    '--sdk-search-placeholder': p.fgPlaceholder,
    '--sdk-text-select': rgba(accentRgb, 0.28),
    '--sdk-text-info': sem.info,
    '--sdk-text-success': sem.success,
    '--sdk-text-warning': sem.warning,
    '--sdk-text-error': sem.danger,
    '--sdk-scrollbar-thumb-bg': 'var(--hakiaura-scrollbar-thumb)',
    '--sdk-scrollbar-thumb-hover': 'var(--hakiaura-scrollbar-thumb-hover)',
    '--sdk-scrollbar-thumb-active': 'var(--hakiaura-scrollbar-thumb-active)',
    '--sdk-scrollbar-popover-bg': p.surface,
    '--sdk-scrollbar-popover-item-hover': hoverWash,
    '--sdk-thumbnail-bg': rgba(tintRgb, 0.05),
    '--sdk-thumbnail-bg-active': rgba(accentRgb, 0.14),
    '--sdk-thumbnail-border-hover': rgba(accentBrightRgb, 0.55),
    '--sdk-thumbnail-image-bg': p.surface,
    '--sdk-thumbnail-number-active-color': isLight ? p.accent : p.accentBright,
    '--sdk-comment-card-bg': p.surface,
    '--sdk-comment-avatar-bg': p.secondarySurface,
    '--sdk-comment-badge-bg': p.secondarySurface,
    '--sdk-comment-content-color': p.fgSecondary,
    '--sdk-comment-timestamp-color': p.fgMuted,
    '--sdk-comment-highlight-bg': rgba(secondaryRgb, isLight ? 0.20 : 0.14),
  };

  // Apply explicit overrides
  for (const [k, v] of Object.entries(theme.overrides)) {
    if (k.startsWith('--hakiaura-')) rootTokens[k] = v;
    else if (k.startsWith('--sdk-')) pdfSdkTokens[k] = v;
    else hostTokens[k] = v;
  }

  const fmtDecls = (obj, important = false) =>
    Object.entries(obj)
      .map(([k, v]) => `  ${k}: ${v}${important ? ' !important' : ''};`)
      .join('\n');

  // Model-linked aura & badge rules (derived from standalone model registry + theme harmonization)
  const resolvedModels = resolveModelsForTheme(theme, modelSpec, modelColorMode);
  const modelRules = Object.entries(resolvedModels)
    .map(([tone, m]) => {
      const a1 = rgbStr(parseHexRgb(m.auraPrimary));
      const a2 = rgbStr(parseHexRgb(m.auraSecondary));
      const dotRgb = parseHexRgb(m.dot);
      return [
        `html[data-hakiaura] [data-testid="conversation-view"][data-hakiaura-aura-tone="${tone}"] {`,
        `  --hakiaura-aura-primary-rgb: ${a1};`,
        `  --hakiaura-aura-secondary-rgb: ${a2};`,
        `}`,
        `html[data-hakiaura] [data-testid="model-selector-trigger"][data-hakiaura-model-styled="1"][data-hakiaura-model-tone="${tone}"],`,
        `html[data-hakiaura] .surface-composer-card[data-hakiaura-model-tone="${tone}"],`,
        `html[data-hakiaura] .hakiaura-home-stats [data-hakiaura-model-tone="${tone}"],`,
        `html[data-hakiaura] .hakiaura-ps-drawer [data-hakiaura-model-tone="${tone}"] {`,
        `  --hakiaura-model-ink: ${m.ink};`,
        `  --hakiaura-model-dot: ${m.dot};`,
        `  --hakiaura-model-dot-rgb: ${rgbStr(dotRgb)};`,
        `  --hakiaura-model-tint: ${rgba(dotRgb, isLight ? 0.11 : 0.115)};`,
        `  --hakiaura-model-border: ${rgba(dotRgb, isLight ? 0.30 : 0.28)};`,
        `}`,
      ].join('\n');
    })
    .join('\n');

  // Periodic element tiles rules (auto-derived from resolved models + theme surfaces)
  const resolvedTiles = resolvePeriodicTilesForTheme(theme, resolvedModels);
  const tileRules = Object.entries(resolvedTiles)
    .map(([el, t]) => {
      const elAccentRgb = rgbStr(parseHexRgb(t.accent));
      return [
        `.hakiaura-ps-drawer .hakiaura-ps-theme-${el} {`,
        `  --tile-bg: ${t.bg};`,
        `  --tile-edge-lip: ${t.lip};`,
        `  --tile-symbol-ink: ${t.symbol};`,
        `  --tile-num-ink: ${t.num};`,
        `  --tile-accent: ${t.accent};`,
        `  --tile-accent-rgb: ${elAccentRgb};`,
        t.pip ? `  --tile-pip: ${t.pip};` : null,
        `}`,
        `.hakiaura-ps-drawer[data-active-theme="${el}"] {`,
        `  --ps-active-el: ${t.accent};`,
        `  --ps-active-el-rgb: ${elAccentRgb};`,
        `}`,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');

  const hostCss = `/* Hakiaura Compiled Theme: ${theme.id} (${theme.scheme}, models=${modelColorMode}) */
:root {
${fmtDecls(rootTokens, false)}
}

html[data-hakiaura],
html[data-hakiaura] > body,
html[data-hakiaura] > body.theme-dark,
html[data-hakiaura] > body.dark-theme,
html[data-hakiaura] > body.dark,
html[data-hakiaura] > body.theme-light,
html[data-hakiaura] > body.light-theme,
html[data-hakiaura] > body.light {
${fmtDecls(hostTokens, true)}
}

html[data-hakiaura] body .agy-inset-shell {
  --card-edge: ${rgba(tintRgb, isLight ? 0.16 : 0.12)} !important;
  --sash-line: ${rgba(accentBrightRgb, 0.55)} !important;
  --sash-glow: ${rgba(accentRgb, 0.22)} !important;
  --peek-shadow: 10px 0 32px -6px ${rgba(shadowRgb, isLight ? 0.16 : 0.56)} !important;
}

html[data-hakiaura] body :is(.pdf-sdk-root, [data-jetski-pdf-toolbar="true"], .pdf-toolbar, .pdf-sidebar, .pdf-viewport, .document-comments-floating) {
${fmtDecls(pdfSdkTokens, true)}
}

${modelRules}

${tileRules}
`;

  const swarmCss = `/* Hakiaura Swarm Iframe Theme Bridge (${theme.id} / ${theme.scheme}) */
:root, :host {
  color-scheme: ${theme.scheme};
  --background: ${p.canvas};
  --card: ${p.surface};
  --secondary: ${p.secondarySurface};
  --muted: ${p.mutedSurface};
  --foreground: ${p.fg};
  --secondary-foreground: ${p.fgSecondary};
  --muted-foreground: ${p.fgMuted};
  --placeholder: ${p.fgPlaceholder};
  --border: ${borderSubtle};
  --card-border: ${borderStrong};
  --primary: ${p.accent};
  --primary-foreground: ${p.fgOnAccent};
  --error: ${sem.danger};
  --sw-success: ${sem.success};
  --sw-warning: ${sem.warning};
  --font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Noto Sans CJK SC", system-ui, sans-serif;
  --editor-font-family: "Cascadia Mono", "Cascadia Code", Consolas, "SF Mono", Menlo, "PingFang SC", "Microsoft YaHei UI", ui-monospace, monospace;
}
html, body {
  background-color: var(--background) !important;
  color: var(--foreground) !important;
  font-family: var(--font-family) !important;
}
::-webkit-scrollbar { width: 5px; height: 5px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: ${rgba(tintRgb, 0.24)}; border-radius: 9999px; }
::-webkit-scrollbar-thumb:hover { background: ${rgba(accentRgb, 0.48)}; }
`;

  // Standard host + VS Code CSS variables mirrored onto non-swarm plugin:// Aux Pane iframes
  // (e.g. agy-git-tree, Hakiprism). Uses !important to override inline host styles set at iframe load.
  const pluginCssTokens = {
    'color-scheme': theme.scheme,
    '--background': p.canvas,
    '--foreground': p.fg,
    '--primary': p.accent,
    '--primary-foreground': p.fgOnAccent,
    '--accent': p.accent,
    '--secondary': p.secondarySurface,
    '--secondary-foreground': p.fgSecondary,
    '--muted': p.mutedSurface,
    '--muted-foreground': p.fgMuted,
    '--placeholder': p.fgPlaceholder,
    '--sidebar': p.sidebar,
    '--sidebar-secondary': p.secondarySurface,
    '--sidebar-muted': p.mutedSurface,
    '--content': p.canvas,
    '--card': p.surface,
    '--card-border': p.cardBorderSolid,
    '--border': p.borderSolid,
    '--code-foreground': isLight ? p.fg : mixHex(p.fg, '#ffffff', 0.12),
    '--error': sem.danger,
    '--warning': sem.warning,
    '--success': sem.success,
    '--link': p.link,
    '--vscode-foreground': p.fg,
    '--vscode-editor-background': p.canvas,
    '--vscode-descriptionForeground': p.fgMuted,
    '--vscode-disabledForeground': p.fgMuted,
    '--vscode-errorForeground': sem.danger,
    '--vscode-icon-foreground': p.fg,
    '--vscode-widget-border': p.borderSolid,
    '--vscode-focusBorder': p.accent,
    '--vscode-textLink-foreground': p.link,
    '--vscode-button-background': p.accent,
    '--vscode-button-foreground': p.fgOnAccent,
    '--vscode-button-secondaryBackground': p.secondarySurface,
    '--vscode-input-background': p.secondarySurface,
    '--vscode-input-foreground': p.fg,
    '--vscode-input-border': p.borderSolid,
    '--vscode-editorWidget-background': p.surface,
    '--vscode-textCodeBlock-background': p.surface,
    '--vscode-editorGroupHeader-tabsBackground': p.sidebar,
    '--vscode-button-hoverBackground': 'color-mix(in srgb, var(--primary) 85%, var(--foreground))',
    '--vscode-toolbar-hoverBackground': 'color-mix(in srgb, var(--foreground) 10%, transparent)',
    '--hakiaura-home-star-bg-base': theme.home.starBgBase,
    '--hakiaura-home-star-dust': theme.home.starDust,
    '--hakiaura-dot-grid-size': '12px',
    '--hakiaura-dot-base-subtle': dotBaseSubtleColor,
    '--hakiaura-dot-glow-subtle': dotGlowSubtleColor,
    '--hakiaura-icon-chip-hover-bg': isLight
      ? `linear-gradient(180deg, ${rgba(highlightRgb, 0.78)} 0%, ${rgba(accentRgb, 0.068)} 100%)`
      : `linear-gradient(180deg, ${rgba(highlightRgb, 0.105)} 0%, ${rgba(accentRgb, 0.08)} 100%)`,
    '--hakiaura-icon-chip-hover-shadow': isLight
      ? `0 2px 6px -1px ${rgba(shadowRgb, 0.09)}, 0 1px 2px ${rgba(shadowRgb, 0.05)}, inset 0 1px 0 ${rgba(highlightRgb, 0.90)}, inset 0 0 0 1px ${rgba(accentRgb, 0.11)}`
      : `0 3px 10px -2px ${rgba(shadowRgb, 0.42)}, inset 0 1px 0 ${rgba(highlightRgb, 0.14)}, inset 0 0 0 1px ${rgba(accentBrightRgb, 0.16)}`,
    '--hakiaura-icon-chip-active-bg': isLight
      ? `linear-gradient(180deg, ${rgba(accentRgb, 0.125)} 0%, ${rgba(accentRgb, 0.065)} 100%)`
      : `linear-gradient(180deg, ${rgba(accentRgb, 0.20)} 0%, ${rgba(accentRgb, 0.10)} 100%)`,
    '--hakiaura-icon-chip-active-shadow': isLight
      ? `inset 0 1px 0 ${rgba(highlightRgb, 0.72)}, inset 0 0 0 1px ${rgba(accentRgb, 0.17)}`
      : `inset 0 1px 0 ${rgba(highlightRgb, 0.16)}, inset 0 0 0 1px ${rgba(accentBrightRgb, 0.26)}`,
    '--hakiaura-icon-chip-active-ink': isLight
      ? mixHex(p.accent, p.accentDeep, 0.28)
      : mixHex(p.accentBright, '#ffffff', 0.14),
    '--hakiaura-icon-chip-indicator': isLight ? p.accent : p.accentBright,
    '--hakiaura-icon-chip-indicator-glow': rgba(accentRgb, isLight ? 0.56 : 0.66),
  };

  const grainSpec = {
    isLight,
    bgBase: theme.home.starBgBase,
    dustCol: theme.home.starDust,
  };

  const pluginCss = `/* Hakiaura Plugin Iframe Theme Bridge (${theme.id} / ${theme.scheme}) */
:root {
${fmtDecls(pluginCssTokens, true)}
}
html[data-hakiaura-grain="1"] {
  background-color: var(--background) !important;
}
html[data-hakiaura-grain="1"] body {
  isolation: isolate;
  background-color: var(--background) !important;
}
html[data-hakiaura-grain="1"] body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-image: var(--hakiaura-conv-grain-image, none);
  background-repeat: repeat;
  background-size: var(--hakiaura-conv-grain-size, 512px 512px);
  image-rendering: pixelated;
}
html[data-hakiaura-grain="1"][data-hakiaura-dot-grid="1"] body::before {
  background-image:
    radial-gradient(circle, var(--hakiaura-dot-base-subtle) 0.72px, transparent 1.15px),
    var(--hakiaura-conv-grain-image, none);
  background-repeat: repeat, repeat;
  background-size:
    var(--hakiaura-dot-grid-size, 12px) var(--hakiaura-dot-grid-size, 12px),
    var(--hakiaura-conv-grain-size, 512px 512px);
}
html[data-hakiaura-grain="1"][data-hakiaura-dot-grid="1"] body::after {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-image: radial-gradient(circle, var(--hakiaura-dot-glow-subtle) 0.72px, transparent 1.15px);
  background-repeat: repeat;
  background-size: var(--hakiaura-dot-grid-size, 12px) var(--hakiaura-dot-grid-size, 12px);
  -webkit-mask-image: radial-gradient(
    140px circle at var(--hakiaura-dot-x, -999px) var(--hakiaura-dot-y, -999px),
    rgba(0, 0, 0, 1) 0%,
    rgba(0, 0, 0, 0.48) 36%,
    rgba(0, 0, 0, 0.12) 70%,
    transparent 100%
  );
  mask-image: radial-gradient(
    140px circle at var(--hakiaura-dot-x, -999px) var(--hakiaura-dot-y, -999px),
    rgba(0, 0, 0, 1) 0%,
    rgba(0, 0, 0, 0.48) 36%,
    rgba(0, 0, 0, 0.12) 70%,
    transparent 100%
  );
  opacity: var(--hakiaura-dot-active, 0);
  transition: opacity 220ms ease;
}
@media (prefers-reduced-motion: reduce) {
  html[data-hakiaura-grain="1"][data-hakiaura-dot-grid="1"] body::after {
    display: none !important;
  }
}
html[data-hakiaura-grain="1"] :is(
  body > #root,
  body > #app,
  body > .app,
  body > .app-shell,
  body > main,
  body > [data-root],
  .app-shell .tree-pane,
  .app-shell .detail-pane,
  .app-shell .detail-header,
  .bg-background:not(button):not(input):not(textarea):not([role="switch"]):not(.sticky):not([class*="sticky"]):not(pre):not(code)
) {
  background-color: transparent !important;
}
`;

  return {
    theme,
    hostCss,
    swarmCss,
    pluginCss,
    grainSpec,
    warnings: checkThemeContrast(theme),
  };
}

export function checkThemeContrast(theme) {
  const warnings = [];
  const p = theme.palette;
  const fgRatio = contrastRatio(p.fg, p.canvas);
  if (fgRatio < 7) {
    warnings.push(`[${theme.id}] fg (${p.fg}) vs canvas (${p.canvas}) contrast=${fgRatio.toFixed(2)} (< 7.0 AAA)`);
  }
  const secRatio = contrastRatio(p.fgSecondary, p.canvas);
  if (secRatio < 4.5) {
    warnings.push(`[${theme.id}] fgSecondary (${p.fgSecondary}) vs canvas (${p.canvas}) contrast=${secRatio.toFixed(2)} (< 4.5 AA)`);
  }
  const btnRatio = contrastRatio(p.fgOnPrimaryBtn, p.accentDeep);
  if (btnRatio < 4.5) {
    warnings.push(`[${theme.id}] fgOnPrimaryBtn (${p.fgOnPrimaryBtn}) vs accentDeep (${p.accentDeep}) contrast=${btnRatio.toFixed(2)} (< 4.5 AA)`);
  }
  const linkRatio = contrastRatio(p.link, p.canvas);
  if (linkRatio < 4.0) {
    warnings.push(`[${theme.id}] link (${p.link}) vs canvas (${p.canvas}) contrast=${linkRatio.toFixed(2)} (< 4.0)`);
  }
  return warnings;
}

export function buildThemeManifest(discovery, activeTheme, modelColorMode = DEFAULT_MODEL_COLOR_MODE) {
  return {
    activeId: activeTheme?.id || DEFAULT_THEME_ID,
    activeScheme: activeTheme?.scheme || 'dark',
    modelColorMode,
    userThemesDir: USER_THEMES_DIR,
    userModelsFile: USER_MODELS_FILE,
    themes: discovery.themes.map((t) => ({
      id: t.id,
      name: t.name,
      label: t.label,
      description: t.description,
      scheme: t.scheme,
      preview: t.preview,
      source: t.source,
    })),
  };
}
