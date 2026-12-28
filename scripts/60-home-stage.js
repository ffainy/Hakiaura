/*
 * Hakiaura Interactive Gemini Star & Hakimi Home Stage
 * - Layer z=0 (.hakiaura-home-star-canvas): OKLab unified grain + 12px dot matrix +
 *   4-point hollow-corona Gemini star (concavity=0.36) with pass.omp.sh organic rim-hugging
 *   stipple spray + live 4-plume aim_spectrum corona when Orbital Stats stage is open.
 * - Layer z=1 (.hakiaura-home-hero-main & .hakiaura-home-hakimi-canvas):
 *   editorial typewriter quotes with dual-rule eyebrow strictly below the star, plus
 *   blank-click GPU WebGL2 Luminance-Ramp ASCII Hakimi portraits (4 unified catgirl poses +
 *   6% SSR Chibi Starlight Hakimi) with stardust-condense reveal, 100% clean star curtain
 *   handover (zero ghosting), subtle 10% original color tint, and interactive cursor scramble.
 * - Layer z=2 (.hakiaura-home-particles-canvas): 7,200 premultiplied chaotic cosmic star-spray
 *   particles with organic clumping, 2D curl eddy turbulence, crisp starlight pinpoints,
 *   mouse star-wind, and composer typing/send energy pulses.
 * - Exposes Hakiaura.homeStageBridge for 62-home-stats.js to glide the star into the Orbital
 *   Stats core and feed live 4-satellite azimuth/color telemetry into the GPU corona.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const STAGE_CLASS = 'hakiaura-home-stage';
  const STAR_CANVAS_CLASS = 'hakiaura-home-star-canvas';
  const HAKIMI_CANVAS_CLASS = 'hakiaura-home-hakimi-canvas';
  const PARTICLE_CANVAS_CLASS = 'hakiaura-home-particles-canvas';
  const STAGE_ATTR = 'data-hakiaura-home-stage';
  const STAR_HOVER_ATTR = 'data-hakiaura-star-hover';
  const HERO_ATTR = 'data-hakiaura-hakimi-hero';

  // Approved visual parameters
  const CELL_SIZE = 2.0;
  const HOLLOW = 1.0;
  const CONCAVITY = 0.36;
  const CURVE_SEGMENTS = 32;
  const PARTICLE_COUNT = 7200;
  const SPRAY_CHAOS = 1.35;
  const SPRAY_CRISP = 1.0;
  const SPRAY_SPREAD = 2.0;
  const MAX_PIXELS = 2_200_000;
  const SDF_TEX_SIZE = 256;
  const SDF_DOMAIN = 1.04;
  const BASE_SEED = 20261223;

  // ============================================================
  // Home Stage Dispersal Aura Presets & Unified Config Store
  // Presets: soft (default, feathery dispersal) / restrained (compact) / sharp (crisp high-contrast)
  // ============================================================
  const AURA_PREF_KEY = 'homeAuraConfig';
  const AURA_PRESET_ORDER = ['soft', 'restrained', 'sharp'];
  const AURA_PALETTES = ['theme', 'vivid', 'omp'];

  const AURA_PRESETS = {
    soft: {
      palette: 'theme',
      dispersalRadius: 4.2,
      irregularity: 0.72,
      armSharpness: 4.2,
      falloffCurve: 2.15,
      edgeNoise: 0.78,
      spiralTwist: 0.55,
      deepBg: 0.0,
      plumeStrength: 0.92,
      dustStrength: 0.88,
      dustPx: 1.5,
      coreGlow: 0.16,
      swirlSpeed: 0.10,
      radialDrift: 7.5,
      hoverGlow: 0.22,
      cardDustPx: 2,
      cardDustOpacity: 0.56,
      cardFloorNear: 0.42,
      cardFlareBoost: 0.40,
      showOrbitRing: false,
      showSats: true,
      starParticles: true,
    },
    restrained: {
      palette: 'theme',
      dispersalRadius: 3.35,
      irregularity: 0.64,
      armSharpness: 4.8,
      falloffCurve: 2.45,
      edgeNoise: 0.68,
      spiralTwist: 0.40,
      deepBg: 0.0,
      plumeStrength: 0.86,
      dustStrength: 0.80,
      dustPx: 1.25,
      coreGlow: 0.14,
      swirlSpeed: 0.08,
      radialDrift: 6.0,
      hoverGlow: 0.20,
      cardDustPx: 2,
      cardDustOpacity: 0.50,
      cardFloorNear: 0.44,
      cardFlareBoost: 0.36,
      showOrbitRing: false,
      showSats: true,
      starParticles: true,
    },
    sharp: {
      palette: 'omp',
      dispersalRadius: 4.5,
      irregularity: 0.78,
      armSharpness: 4.4,
      falloffCurve: 2.05,
      edgeNoise: 0.85,
      spiralTwist: 0.65,
      deepBg: 0.52,
      plumeStrength: 1.0,
      dustStrength: 1.05,
      dustPx: 1.25,
      coreGlow: 0.20,
      swirlSpeed: 0.12,
      radialDrift: 8.5,
      hoverGlow: 0.22,
      cardDustPx: 2,
      cardDustOpacity: 0.62,
      cardFloorNear: 0.46,
      cardFlareBoost: 0.46,
      showOrbitRing: false,
      showSats: true,
      starParticles: true,
    },
  };

  const AURA_PARAM_RANGES = {
    dispersalRadius: [2.0, 6.5],
    irregularity: [0.0, 1.0],
    armSharpness: [1.5, 8.0],
    falloffCurve: [1.1, 3.4],
    edgeNoise: [0.0, 1.2],
    spiralTwist: [0.0, 1.8],
    deepBg: [0.0, 0.85],
    plumeStrength: [0.2, 1.4],
    dustStrength: [0.2, 1.4],
    dustPx: [1.0, 2.5],
    coreGlow: [0.0, 0.45],
    swirlSpeed: [0.0, 0.40],
    radialDrift: [0.0, 20.0],
    hoverGlow: [0.0, 0.60],
    cardDustPx: [2, 5],
    cardDustOpacity: [0.15, 1.0],
    cardFloorNear: [0.0, 0.75],
    cardFlareBoost: [0.0, 1.0],
  };

  const AURA_BOOL_KEYS = new Set(['showOrbitRing', 'showSats', 'starParticles']);

  const sanitizeAuraParam = (key, rawVal, fallback) => {
    if (key === 'palette') return AURA_PALETTES.includes(rawVal) ? rawVal : fallback;
    if (AURA_BOOL_KEYS.has(key)) return typeof rawVal === 'boolean' ? rawVal : fallback;
    const range = AURA_PARAM_RANGES[key];
    if (range) {
      const n = Number(rawVal);
      if (!Number.isFinite(n)) return fallback;
      const clamped = Math.max(range[0], Math.min(range[1], n));
      return key === 'cardDustPx' ? Math.round(clamped) : Math.round(clamped * 1000) / 1000;
    }
    return fallback;
  };

  const loadAuraState = () => {
    const raw = Hakiaura.getPref(AURA_PREF_KEY, '');
    let preset = 'soft';
    const overrides = {};
    if (raw && typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.preset === 'string' && Object.prototype.hasOwnProperty.call(AURA_PRESETS, parsed.preset)) {
            preset = parsed.preset;
          }
          const base = AURA_PRESETS[preset];
          const src = parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {};
          for (const key of Object.keys(base)) {
            if (Object.prototype.hasOwnProperty.call(src, key)) {
              const clean = sanitizeAuraParam(key, src[key], base[key]);
              if (clean !== base[key]) overrides[key] = clean;
            }
          }
        }
      } catch {}
    }
    return { preset, overrides };
  };

  let auraState = loadAuraState();
  const auraListeners = new Set();

  const resolveAuraConfig = (state = auraState) => ({
    preset: state.preset,
    ...AURA_PRESETS[state.preset],
    ...state.overrides,
  });

  const hasAuraOverrides = (state = auraState) => Object.keys(state.overrides).length > 0;

  const commitAuraState = (nextState, changedKey = '') => {
    auraState = nextState;
    try {
      Hakiaura.setPref(AURA_PREF_KEY, JSON.stringify(auraState));
    } catch {}
    const resolved = resolveAuraConfig(auraState);
    for (const cb of Array.from(auraListeners)) {
      try { cb(resolved, auraState, changedKey); } catch (err) { console.warn('[hakiaura] homeAura listener error:', err); }
    }
    return resolved;
  };

  const homeAuraApi = {
    PRESETS: AURA_PRESETS,
    PRESET_ORDER: AURA_PRESET_ORDER,
    PALETTES: AURA_PALETTES,
    getState: () => ({ preset: auraState.preset, overrides: { ...auraState.overrides } }),
    getResolved: () => resolveAuraConfig(auraState),
    isCustomized: () => hasAuraOverrides(auraState),
    setPreset: (presetId) => {
      const nextPreset = Object.prototype.hasOwnProperty.call(AURA_PRESETS, presetId) ? presetId : 'soft';
      return commitAuraState({ preset: nextPreset, overrides: {} }, 'preset');
    },
    setParam: (key, value) => {
      const base = AURA_PRESETS[auraState.preset];
      if (!Object.prototype.hasOwnProperty.call(base, key)) return resolveAuraConfig(auraState);
      const clean = sanitizeAuraParam(key, value, base[key]);
      const nextOverrides = { ...auraState.overrides };
      if (clean === base[key]) delete nextOverrides[key];
      else nextOverrides[key] = clean;
      return commitAuraState({ preset: auraState.preset, overrides: nextOverrides }, key);
    },
    resetPreset: () => commitAuraState({ preset: auraState.preset, overrides: {} }, 'resetPreset'),
    resetAll: () => commitAuraState({ preset: 'soft', overrides: {} }, 'resetAll'),
    onChange: (cb) => {
      if (typeof cb !== 'function') return () => {};
      auraListeners.add(cb);
      return () => auraListeners.delete(cb);
    },
  };
  Hakiaura.homeAura = homeAuraApi;

  const FALLBACK_STAR_Y = 0.28;
  const FALLBACK_RADIUS_SCALE = 0.145;

  // Slight headroom below 33.3ms so 60Hz displays hold steady ~30fps
  const ACTIVE_FRAME_MS = 30.5;
  const TYPE_PULSE_THROTTLE_MS = 65;

  const HERO_HOLD_MS = 60_000;
  const HERO_PRE_BLINK_MS = 380;
  const HERO_CLEAR_MS = 240;

  // Approved GPU WebGL2 ASCII Condense Portrait config
  const PORTRAIT_CFG = {
    assetW: 480,
    assetH: 320,
    durationMs: 4800,
    curtainDelayMs: 110,
    revealMs: 740,
    exitMs: 720,
    charset: ' .·:;-=+*#%@',
    pitch: 5.0,
    scale: 1.30,
    contrast: 1.0,
    alpha: 0.92,
    colorMix: 0.10,
  };

  const HOME_QUOTE_CATEGORIES = [
    'dev', 'dev', 'dev', 'humor', 'humor', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev',
    'hakimi', 'ai', 'ai', 'ai', 'hakimi', 'hakimi', 'hakimi', 'dev', 'dev', 'dev', 'dev', 'dev',
    'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev',
    'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev',
    'dev', 'dev', 'dev', 'dev', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor',
    'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'humor', 'ai', 'ai', 'ai', 'ai',
    'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai', 'ai',
  ];
  const getHomeQuotePoolSize = () => HOME_QUOTE_CATEGORIES.length;
  const getHomeQuotes = () =>
    HOME_QUOTE_CATEGORIES.map((category, idx) => ({
      text: t(`home.quote.${idx}.text`),
      author: t(`home.quote.${idx}.author`),
      category,
    }));

  let lastQuoteIdx = -1;
  const pickNextQuote = () => {
    const pool = getHomeQuotes();
    if (pool.length <= 1) return pool[0];
    let idx = Math.floor(Math.random() * pool.length);
    if (idx === lastQuoteIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length;
    }
    lastQuoteIdx = idx;
    return pool[idx];
  };

  const reducedMql = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let isMotionReduced = Boolean(reducedMql?.matches);
  const onReducedMotionChange = (ev) => {
    isMotionReduced = Boolean(ev.matches);
    mounted?.stage.onMotionPrefChange();
    if (isMotionReduced) mounted?.hakimi.stop();
  };
  try { reducedMql?.addEventListener?.('change', onReducedMotionChange); } catch {}

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  const hashU32 = (n) => {
    let t = n >>> 0;
    t = Math.imul(t ^ (t >>> 16), 0x7feb352d);
    t = Math.imul(t ^ (t >>> 15), 0x846ca68b);
    return (t ^ (t >>> 16)) >>> 0;
  };
  const hashF = (n) => (hashU32(n) >>> 8) / 16777216;

  const parseCssColor01 = (str, fallback) => {
    const s = String(str || '').trim();
    if (!s) return fallback;
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const n = parseInt(h, 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
    const rgb = s.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (rgb) {
      return [
        clamp01(parseFloat(rgb[1]) / 255),
        clamp01(parseFloat(rgb[2]) / 255),
        clamp01(parseFloat(rgb[3]) / 255),
      ];
    }
    const bare = s.match(/^([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)$/);
    if (bare) {
      return [
        clamp01(parseFloat(bare[1]) / 255),
        clamp01(parseFloat(bare[2]) / 255),
        clamp01(parseFloat(bare[3]) / 255),
      ];
    }
    return fallback;
  };

  const mixRgb01 = (a, b, f) => [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];

  // First-quadrant cubic Bezier for Gemini 4-point star (normalized radius = 1)
  const buildStarCurve = (segments = CURVE_SEGMENTS, concavity = CONCAVITY) => {
    const coords = new Float32Array((segments + 1) * 2);
    const normals = new Float32Array((segments + 1) * 2);
    const c = concavity;

    for (let i = 0; i <= segments; i += 1) {
      const f = i / segments;
      const u = 1 - f;
      const uu = u * u;
      const tt = f * f;
      coords[i * 2] = 3 * u * tt * c + tt * f;
      coords[i * 2 + 1] = uu * u + 3 * uu * f * c;

      const dx = 3 * c * (2 * f - 3 * tt) + 3 * tt;
      const dy = -3 * uu + 3 * c * (uu - 2 * u * f);
      const nx = -dy;
      const ny = dx;
      const len = Math.hypot(nx, ny) || 1;
      normals[i * 2] = nx / len;
      normals[i * 2 + 1] = ny / len;
    }
    return { coords, normals, segments };
  };

  const STAR_CURVE = buildStarCurve(CURVE_SEGMENTS, CONCAVITY);

  const starSDFJS = (px, py) => {
    if (px > 1.06 || py > 1.06) return Math.hypot(Math.max(0, px - 1), Math.max(0, py - 1)) + 0.05;
    let inside = false;
    let minSq = 1e9;
    const c = STAR_CURVE.coords;
    for (let i = 0; i < CURVE_SEGMENTS; i += 1) {
      const ax = c[i * 2];
      const ay = c[i * 2 + 1];
      const bx = c[(i + 1) * 2];
      const by = c[(i + 1) * 2 + 1];
      if (px >= ax && px <= bx) {
        const dx = bx - ax;
        const f = dx > 1e-6 ? (px - ax) / dx : 0;
        if (py < ay + (by - ay) * f) inside = true;
      }
      const abx = bx - ax;
      const aby = by - ay;
      const apx = px - ax;
      const apy = py - ay;
      const lenSq = abx * abx + aby * aby;
      const proj = lenSq > 1e-9 ? Math.max(0, Math.min(1, (apx * abx + apy * aby) / lenSq)) : 0;
      const dx = apx - abx * proj;
      const dy = apy - aby * proj;
      const sq = dx * dx + dy * dy;
      if (sq < minSq) minSq = sq;
    }
    const dist = Math.sqrt(minSq);
    return inside ? -dist : dist;
  };

  // IEEE-754 float32 -> float16 encoder for WebGL2 R16F SDF LUT
  const _f32 = new Float32Array(1);
  const _u32 = new Uint32Array(_f32.buffer);
  const floatToHalf = (val) => {
    _f32[0] = val;
    const bits = _u32[0];
    const sign = (bits >>> 16) & 0x8000;
    let exp = ((bits >>> 23) & 0xff) - 127 + 15;
    let mant = (bits >>> 13) & 0x03ff;
    if (exp <= 0) {
      if (exp < -10) return sign;
      mant = (mant | 0x0400) >>> (1 - exp);
      return sign | mant;
    }
    if (exp >= 31) return sign | 0x7c00;
    return sign | (exp << 10) | mant;
  };

  let cachedSdfHalf = null;
  const getBakedSdfHalf = () => {
    if (cachedSdfHalf) return cachedSdfHalf;
    const out = new Uint16Array(SDF_TEX_SIZE * SDF_TEX_SIZE);
    for (let y = 0; y < SDF_TEX_SIZE; y += 1) {
      const py = ((y + 0.5) / SDF_TEX_SIZE) * SDF_DOMAIN;
      const rowOff = y * SDF_TEX_SIZE;
      for (let x = 0; x < SDF_TEX_SIZE; x += 1) {
        const px = ((x + 0.5) / SDF_TEX_SIZE) * SDF_DOMAIN;
        out[rowOff + x] = floatToHalf(starSDFJS(px, py));
      }
    }
    cachedSdfHalf = out;
    return out;
  };

  let cachedParticleData = null;
  const getParticleData = () => {
    if (cachedParticleData) return cachedParticleData;
    const stride = 8;
    const arr = new Float32Array(PARTICLE_COUNT * stride);
    const salt = BASE_SEED ^ 0x4f1bbcdc;

    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const r1 = hashF((i * 11 + 1) ^ salt);
      const r2 = hashF((i * 11 + 2) ^ salt);
      const r3 = hashF((i * 11 + 3) ^ salt);
      const r4 = hashF((i * 11 + 4) ^ salt);
      const r5 = hashF((i * 11 + 5) ^ salt);
      const r6 = hashF((i * 11 + 6) ^ salt);
      const r7 = hashF((i * 11 + 7) ^ salt);
      const r8 = hashF((i * 11 + 8) ^ salt);

      const isFarDust = (i % 5) >= 2; // 60% chaotic cosmic spray + 40% dense rim embers

      // Organic non-uniform clumping along curve (breaks uniform fence spacing)
      const clumpWarp = r1 + 0.08 * Math.sin(r1 * 18.85 + r7 * 6.28) + 0.04 * Math.cos(r1 * 37.7);
      const uCurve = Math.max(0, Math.min(0.9999, clumpWarp));
      const segF = uCurve * STAR_CURVE.segments;
      const segI = Math.min(STAR_CURVE.segments - 1, segF | 0);
      const frac = segF - segI;

      const birthOff = (r7 - 0.35) * 0.05;
      const bx = STAR_CURVE.coords[segI * 2] * (1 - frac) + STAR_CURVE.coords[(segI + 1) * 2] * frac;
      const by = STAR_CURVE.coords[segI * 2 + 1] * (1 - frac) + STAR_CURVE.coords[(segI + 1) * 2 + 1] * frac;
      let nx = STAR_CURVE.normals[segI * 2] * (1 - frac) + STAR_CURVE.normals[(segI + 1) * 2] * frac;
      let ny = STAR_CURVE.normals[segI * 2 + 1] * (1 - frac) + STAR_CURVE.normals[(segI + 1) * 2 + 1] * frac;
      const nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen;
      ny /= nLen;

      // Wide chaotic angular scatter for organic cosmic spray
      const scatterSpan = isFarDust ? 2.45 : 1.55;
      const scatter = (r2 - 0.5) * scatterSpan + (r8 - 0.5) * 0.65;
      const cosA = Math.cos(scatter);
      const sinA = Math.sin(scatter);
      const dx = nx * cosA - ny * sinA;
      const dy = nx * sinA + ny * cosA;

      const signX = hashF((i * 13 + 3) ^ salt) > 0.5 ? 1 : -1;
      const signY = hashF((i * 13 + 9) ^ salt) > 0.5 ? 1 : -1;

      const expSample = -Math.log(Math.max(0.012, 1 - r3 * 0.988));
      const rimCluster = Math.pow(r3, 2.35);
      const maxDist = isFarDust
        ? (0.18 + Math.pow(r8, 1.5) * 0.65 + expSample * 1.15)
        : (0.04 + rimCluster * 0.38 + expSample * 0.24);
      const speed = isFarDust
        ? (0.018 + Math.pow(r4, 1.4) * 0.068)
        : (0.042 + Math.pow(r4, 1.2) * 0.12);

      const styleVal = Math.max(0.001, r6);
      const encodedW = isFarDust ? -styleVal : styleVal;

      const base = i * stride;
      arr[base] = signX * (bx + nx * birthOff);
      arr[base + 1] = signY * (by + ny * birthOff);
      arr[base + 2] = signX * dx;
      arr[base + 3] = signY * dy;
      arr[base + 4] = r5;
      arr[base + 5] = speed;
      arr[base + 6] = maxDist;
      arr[base + 7] = encodedW;
    }

    cachedParticleData = arr;
    return arr;
  };

  // ============================================================
  // Shaders
  // ============================================================
  const FULL_VS = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
    gl_Position = vec4(p, 0.0, 1.0);
  }`;

  const BG_FS = `#version 300 es
  precision highp float;
  precision highp int;

  uniform vec2 uResolution;
  uniform vec2 uCenter;
  uniform float uIsLight;
  uniform float uHollow;
  uniform float uPortraitDim;
  uniform vec2 uMouse;
  uniform float uMouseActive;
  uniform float uStarHover;
  uniform float uFocusAmt;
  uniform float uPulseAge;
  uniform float uPulseAmp;
  uniform vec3 uBgBase;
  uniform vec3 uBgEdge;
  uniform vec3 uBgAura;
  uniform vec3 uStarFloor;
  uniform vec3 uColRim;
  uniform vec3 uColBright;
  uniform vec3 uColMid;
  uniform vec3 uColDeep;
  uniform vec3 uColAccent;
  uniform vec3 uColAccentAlt;
  uniform vec3 uDustCol;
  uniform float uDotGridOn;
  uniform float uDotScale;
  uniform vec3 uDotBaseCol;
  uniform vec3 uDotGlowCol;
  uniform float uTime;
  uniform float uCellSize;
  uniform float uStarRadius;
  uniform uint uSeed;
  uniform int uUseSdfTex;
  uniform sampler2D uSdfTex;
  uniform vec2 uCurve[${CURVE_SEGMENTS + 1}];

  // Dynamic 4-plume mid-field irregular dispersal corona (active when Orbital Stats stage is open)
  uniform float uPlumeAmt;
  uniform vec4 uPlumeBoosts;
  uniform vec3 uPlumeCols[4];
  uniform float uDispersalRadius;
  uniform float uIrregularity;
  uniform float uArmSharpness;
  uniform float uFalloffCurve;
  uniform float uEdgeNoise;
  uniform float uSpiralTwist;
  uniform float uDustPx;
  uniform float uDustStrength;
  uniform float uCoreGlow;
  uniform float uSwirlSpeed;
  uniform float uRadialDrift;
  uniform float uHoverGlow;
  uniform float uDeepBg;

  out vec4 outColor;

  uint hashU32(uint x) {
    x ^= x >> 16u;
    x *= 0x7feb352du;
    x ^= x >> 15u;
    x *= 0x846ca68bu;
    x ^= x >> 16u;
    return x;
  }

  float hashF(uint x) {
    return float(hashU32(x) >> 8u) * (1.0 / 16777216.0);
  }

  float hash2D(uvec2 p, uint salt) {
    return hashF((p.x * 374761393u) ^ (p.y * 668265263u) ^ salt);
  }

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm2(vec2 p) {
    float v = 0.62 * vnoise(p);
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    v += 0.38 * vnoise(rot * p * 2.05 + vec2(5.7, -3.4));
    return v;
  }

  float starSDFPolyline(vec2 p) {
    bool inside = false;
    float minSq = 1e9;

    for (int i = 0; i < ${CURVE_SEGMENTS}; i++) {
      vec2 a = uCurve[i];
      vec2 b = uCurve[i + 1];

      if (p.x >= a.x && p.x <= b.x) {
        float dx = b.x - a.x;
        float f = dx > 1e-6 ? (p.x - a.x) / dx : 0.0;
        float yCurve = mix(a.y, b.y, f);
        if (p.y < yCurve) inside = true;
      }

      vec2 ab = b - a;
      vec2 ap = p - a;
      float lenSq = dot(ab, ab);
      float proj = lenSq > 1e-9 ? clamp(dot(ap, ab) / lenSq, 0.0, 1.0) : 0.0;
      vec2 d = ap - ab * proj;
      minSq = min(minSq, dot(d, d));
    }

    float dist = sqrt(minSq);
    return inside ? -dist : dist;
  }

  float sampleStarSdf(vec2 r) {
    return (uUseSdfTex == 1)
      ? texture(uSdfTex, r / ${SDF_DOMAIN.toFixed(2)}).r
      : starSDFPolyline(r);
  }

  void main() {
    vec2 frag = gl_FragCoord.xy;
    vec2 center = uCenter;
    uvec2 px = uvec2(frag);

    vec2 dCenter = frag - center;
    float rDist = length(dCenter);
    float vigRadius = length(uResolution * 0.5) * 1.18;
    float vNorm = clamp(length(frag - uResolution * 0.5) / vigRadius, 0.0, 1.0);
    float vigAmt = vNorm * vNorm * vNorm;

    float auraNorm = clamp(1.0 - rDist / max(120.0, uStarRadius * 3.0), 0.0, 1.0);
    float aura = auraNorm * auraNorm * auraNorm;

    float statsFade = smoothstep(0.0, 0.55, uPlumeAmt) * (1.0 - uPortraitDim);
    vec3 bgBaseCol = uBgBase;
    vec3 bgEdgeCol = uBgEdge;
    if (uIsLight < 0.5 && uDeepBg > 0.001 && statsFade > 0.001) {
      float dm = uDeepBg * statsFade;
      bgBaseCol = mix(bgBaseCol, vec3(0.032, 0.042, 0.036), dm * 0.78);
      bgEdgeCol = mix(bgEdgeCol, vec3(0.015, 0.020, 0.017), dm * 0.90);
    }

    vec3 bg = mix(bgBaseCol, bgEdgeCol, vigAmt * 0.85);
    float auraBoost = (1.0 + uStarHover * 0.28 + uPulseAmp * exp(-uPulseAge * 3.0) * 0.45)
      * mix(1.0, 0.62, statsFade) * (1.0 - uPortraitDim);
    if (uIsLight > 0.5) {
      bg = mix(bg, uBgAura, clamp(aura * 0.32 * auraBoost, 0.0, 0.48));
    } else {
      bg += uBgAura * aura * auraBoost;
    }

    // OKLab-matched unified stochastic grain (synced with 29-conv-atmosphere.js)
    float jitterAmp = mix(7.0 / 255.0, 10.5 / 255.0, uIsLight);
    float jitter = (hash2D(px, uSeed ^ 0x9e3779b9u) - 0.5) * jitterAmp;
    bg += vec3(jitter);

    uint tileIdx = ((px.y & 511u) * 512u + (px.x & 511u)) ^ 0xc2b2ae35u ^ uSeed;
    float gHash = hashF(tileIdx);
    float grainCov = mix(0.038, 0.044, uIsLight);
    if (gHash < grainCov) {
      if (uIsLight > 0.5) {
        if (gHash < grainCov * 0.75) {
          bg = mix(bg, uDustCol * 0.52, 0.046);
        } else {
          bg += vec3(4.0 / 255.0);
        }
      } else {
        float speckDelta = (gHash < grainCov * 0.5) ? (-4.2 / 255.0) : (4.6 / 255.0);
        bg += vec3(speckDelta);
      }
    }

    float skyDust = hash2D(px, uSeed ^ 0x1b873593u);
    if (skyDust > 0.9992) {
      float dustBright = (skyDust - 0.9992) / 0.0008;
      if (uIsLight > 0.5) {
        bg = mix(bg, uDustCol, 0.28 * dustBright);
      } else {
        bg += uDustCol * (0.085 * dustBright);
      }
    }

    // 12px theme-matched fine dot matrix with subtle cursor glow & pulse ripple
    if (uDotGridOn > 0.5) {
      float pitch = max(4.0, 12.0 * uDotScale);
      vec2 dotLocal = mod(frag, pitch) - 0.5 * pitch;
      float dotDist = length(dotLocal);
      float dotMask = 1.0 - smoothstep(0.58 * uDotScale, 1.15 * uDotScale, dotDist);
      if (dotMask > 0.002) {
        vec2 dotCenter = frag - dotLocal;
        float mNorm = clamp(1.0 - length(dotCenter - uMouse) / (150.0 * uDotScale), 0.0, 1.0);
        float mouseSpot = pow(mNorm, 2.2) * uMouseActive;
        float pulseDot = 0.0;
        if (uPulseAmp > 0.01 && uPulseAge < 2.4) {
          float pRad = length(dotCenter - center);
          float waveR = uStarRadius * (0.95 + uPulseAge * 3.8);
          pulseDot = exp(-pow((pRad - waveR) / (58.0 * uDotScale), 2.0))
            * exp(-uPulseAge * 2.1) * uPulseAmp * 0.36 * (1.0 - uPortraitDim);
        }
        float spot = clamp(mouseSpot + pulseDot, 0.0, 1.0);
        float baseAlpha = mix(0.068, 0.14, uIsLight) * (1.0 - vigAmt * 0.22);
        float glowAlpha = mix(0.22, 0.24, uIsLight) * spot;
        bg = mix(bg, uDotBaseCol, dotMask * baseAlpha);
        bg = mix(bg, uDotGlowCol, dotMask * glowAlpha);
      }
    }

    vec2 cell = floor(frag / uCellSize);
    vec2 cellCenter = (cell + 0.5) * uCellSize;

    // Mid-field Irregular Dispersal Particle Corona (when Orbital Stats is open)
    // - Bounded naturally in starRadius space (outer window stays clean)
    // - 4 evenly-spaced 90-deg plumes rotating smoothly together (zero +/-PI angle snap or flashing)
    // - Outer fringe dissolves organically into sparser crisp particles
    if (uPlumeAmt > 0.006 && uPortraitDim < 0.9) {
      float rStar = rDist / max(1.0, uStarRadius);
      float maxGuard = uDispersalRadius * (1.35 + uIrregularity * 0.75) + 1.4;
      if (rStar < maxGuard) {
        float visAmt = uPlumeAmt * (1.0 - uPortraitDim);
        float baseAng = atan(dCenter.y, dCenter.x);
        float rotAng = uTime * uSwirlSpeed;
        float angEff = baseAng - log(1.0 + max(0.0, rStar - 0.55) * 0.85) * uSpiralTwist;

        float cs = cos(-rotAng);
        float sn = sin(-rotAng);
        vec2 localUv = mat2(cs, -sn, sn, cs) * (dCenter / max(1.0, uStarRadius * 1.55));
        float nWisp = fbm2(localUv * 1.35 + vec2(uTime * 0.04, -uTime * 0.03));
        float nBreak = fbm2(localUv * 2.85 + vec2(-uTime * 0.05, uTime * 0.04) + nWisp * 0.9);
        float angWarped = angEff + (nWisp - 0.5) * (0.32 + 0.45 * uEdgeNoise);

        float quadBase[4] = float[4](2.3561945, 0.7853982, -0.7853982, -2.3561945);
        float hoverBoosts[4] = float[4](uPlumeBoosts.x, uPlumeBoosts.y, uPlumeBoosts.z, uPlumeBoosts.w);

        vec3 plumeCol = vec3(0.0);
        float totalW = 0.0;
        float l2Sum = 0.0;
        for (int i = 0; i < 4; i++) {
          float armA = quadBase[i] + rotAng;
          float ca = 0.5 + 0.5 * cos(angWarped - armA);
          float w = pow(ca, uArmSharpness) * (1.0 + hoverBoosts[i] * uHoverGlow);
          plumeCol += uPlumeCols[i] * w;
          totalW += w;
          l2Sum += w * w;
        }
        plumeCol = totalW > 0.0001 ? (plumeCol / totalW) : uColAccent;
        float lobeEnv = sqrt(l2Sum);

        float dirReach = mix(1.0, 0.42 + 0.96 * clamp(lobeEnv, 0.0, 1.25), uIrregularity);
        float noiseReach = 1.0 + (nWisp - 0.48) * 0.68 * uEdgeNoise + (nBreak - 0.5) * 0.34 * uEdgeNoise;
        float effReach = max(0.85, uDispersalRadius * dirReach * noiseReach);

        vec2 relFrag = abs(dCenter) / max(1.0, uStarRadius);
        vec2 crFrag = min(relFrag, vec2(1.02));
        float sdStar = sampleStarSdf(crFrag) + length(max(relFrag - vec2(1.02), vec2(0.0)));
        float dOutStar = max(0.0, sdStar);
        float u = dOutStar / effReach;

        float rimTight = exp(-dOutStar / 0.16) * smoothstep(-0.03, 0.02, sdStar);
        float plumeBody = exp(-pow(u * 1.48, uFalloffCurve)) * smoothstep(-0.02, 0.06, sdStar);
        float frayMod = mix(1.0, smoothstep(0.18, 0.88, nBreak * 0.72 + nWisp * 0.42), smoothstep(0.18, 0.85, u) * uEdgeNoise);
        float zeroEnvelope = 1.0 - smoothstep(0.92, 1.48, u);
        float bodyDensity = plumeBody * (0.22 + 0.78 * clamp(lobeEnv, 0.0, 1.2)) * frayMod * zeroEnvelope;

        float coreAmbient = (rimTight * 0.72 + exp(-dOutStar / 0.58) * (0.28 + 0.72 * lobeEnv) * 0.32)
          * uCoreGlow * visAmt * smoothstep(-0.04, 0.02, sdStar);

        float dustStep = max(1.0, uDustPx);
        float dcs = cos(-rotAng * 0.65);
        float dsn = sin(-rotAng * 0.65);
        vec2 rotCenter = mat2(dcs, -dsn, dsn, dcs) * dCenter;
        vec2 rDir = rDist > 1.0 ? (rotCenter / rDist) : vec2(1.0, 0.0);
        vec2 driftPos = rotCenter - rDir * (uTime * uRadialDrift);
        uvec2 dId = uvec2(ivec2(floor(driftPos / dustStep)) + 16384);
        uvec2 sId = uvec2(ivec2(floor(rotCenter / dustStep)) + 16384);

        float hStat = hash2D(sId, uSeed ^ 0x5bd1e995u);
        float hDrift = hash2D(dId, uSeed ^ 0x27d4eb2du);
        float hTw = hash2D(dId, uSeed ^ 0x9e3779b1u);
        float hSpark = hash2D(dId, uSeed ^ 0x85ebca6bu);

        float tw = 0.64 + 0.36 * pow(0.5 + 0.5 * sin(uTime * (1.5 + hTw * 3.0) + hTw * 39.0), 1.6);
        float hMix = mix(hStat, hDrift, smoothstep(0.08, 0.65, dOutStar));

        float prob = clamp((rimTight * 0.88 + bodyDensity * 0.92) * uDustStrength * visAmt, 0.0, 0.96);
        float hit = smoothstep(hMix - 0.025, hMix + 0.025, prob * (0.78 + 0.32 * tw));

        float strayZone = exp(-pow(u * 1.05, 1.65)) * frayMod * zeroEnvelope * (0.25 + 0.75 * lobeEnv);
        float strayHit = smoothstep(hSpark - 0.015, hSpark + 0.015, strayZone * 0.075 * uDustStrength * visAmt * tw);

        float anyHit = max(hit, strayHit);
        float sparkHot = smoothstep(0.70, 0.99, hTw);
        vec3 ptCol = uIsLight > 0.5
          ? mix(plumeCol, plumeCol * 0.62, sparkHot * 0.40)
          : mix(plumeCol, vec3(0.98, 0.99, 1.0), rimTight * 0.36 + sparkHot * 0.35);

        float ptBright = anyHit * (0.48 + 0.52 * (0.45 + 0.55 * sparkHot)) * tw * (0.55 + 0.45 * smoothstep(1.35, 0.10, u));

        if (uIsLight > 0.5) {
          bg = mix(bg, plumeCol, clamp(coreAmbient * 0.42, 0.0, 0.38));
          bg = mix(bg, ptCol, clamp(ptBright * 0.66, 0.0, 0.78));
        } else {
          bg += plumeCol * (coreAmbient * 0.88);
          bg += ptCol * (ptBright * 0.94);
        }
      }
    }

    vec3 col = clamp(bg, 0.0, 1.0);
    vec2 rel = abs(cellCenter - center) / max(1.0, uStarRadius);

    // Organic rim-hugging crisp stipple spray outside the 4-point star (pass.omp.sh arc style)
    if (uPortraitDim < 0.995 && rel.x <= 1.95 && rel.y <= 1.95) {
      vec2 clampedRel = min(rel, vec2(1.02));
      float sdBase = sampleStarSdf(clampedRel);
      float extraOut = length(max(rel - vec2(1.02), vec2(0.0)));
      float sdOut = sdBase + extraOut;
      if (sdOut > 0.0 && sdOut < 1.15) {
        vec2 dcS = frag - center;
        float angS = atan(dcS.y, dcS.x);
        float clump = 0.52
          + 0.26 * sin(angS * 5.0 + 1.1)
          + 0.16 * cos(angS * 11.0 - 0.7)
          + 0.12 * sin(angS * 19.0 + sdOut * 6.0);
        vec2 rDir = length(dcS) > 1.0 ? (dcS / length(dcS)) : vec2(1.0, 0.0);
        vec2 tDir = vec2(-rDir.y, rDir.x);
        float swirlOff = sin(sdOut * 9.0 + angS * 4.0 + uTime * 0.7) * 6.0;
        vec2 advPx = frag - rDir * (uTime * 14.0) + tDir * swirlOff;

        uvec2 p1 = uvec2(ivec2(floor(advPx)) + 8192);
        uvec2 p2 = uvec2(ivec2(floor(advPx * 0.5)) + 4096);
        float h1p = hash2D(p1, uSeed ^ 0x6a09e667u);
        float h2p = hash2D(p2, uSeed ^ 0xbb67ae85u);
        float hTw = hash2D(p1, uSeed ^ 0x3c6ef372u);

        float nearSpray = exp(-sdOut / 0.068) * 0.56;
        float midSpray = exp(-sdOut / 0.26) * 0.16 * clump;
        float farSpray = exp(-sdOut / 0.72) * 0.048 * clump;
        float sprayProb = (nearSpray + midSpray + farSpray) * (1.0 - uPortraitDim);

        float tw = pow(0.5 + 0.5 * sin(uTime * (2.6 + hTw * 5.8) + hTw * 43.0), 1.8);
        bool hit1 = h1p < sprayProb * (0.68 + 0.48 * tw);
        bool hit2 = (sdOut < 0.32) && (h2p < nearSpray * 0.42 * clump * (0.7 + 0.4 * tw));
        if (hit1 || hit2) {
          float whiteMix = clamp((0.55 + 0.45 * hTw) * ${SPRAY_CRISP.toFixed(2)}, 0.0, 1.0);
          vec3 speckCol = uIsLight > 0.5
            ? mix(uColMid, uColRim, whiteMix)
            : mix(uColBright, vec3(0.98, 0.99, 1.0), whiteMix);
          if (hTw > 0.90) speckCol = mix(speckCol, uColAccent, 0.65);
          float br = (hit2 ? 0.92 : 0.78) * (0.52 + 0.48 * tw) * (1.0 - uPortraitDim) * smoothstep(1.12, 0.02, sdOut);
          col = uIsLight > 0.5
            ? mix(col, speckCol, clamp(br * 0.72, 0.0, 0.85))
            : clamp(mix(col, speckCol, clamp(br * (0.42 + 0.52 * ${SPRAY_CRISP.toFixed(2)}), 0.0, 0.96)), 0.0, 1.0);
        }
      }
    }

    // Star body (completely hidden when uPortraitDim >= 0.995 so zero ghosting behind portrait)
    if (uPortraitDim < 0.995 && rel.x <= 1.01 && rel.y <= 1.01) {
      float sd = sampleStarSdf(rel);
      if (sd <= 0.0) {
        float dIn = -sd;
        float depthNorm = clamp(dIn / ${CONCAVITY.toFixed(2)}, 0.0, 1.0);

        uvec2 cId = uvec2(cell);
        float h0 = hash2D(cId, uSeed ^ 0x2025b312u);
        float h1 = hash2D(cId, uSeed ^ 0x517cc1b7u);
        float h2 = hash2D(cId, uSeed ^ 0x7a93d4e1u);
        float h3 = hash2D(cId, uSeed ^ 0x94d049bbu);

        float speedMul = 1.0 + uStarHover * 0.25 - uFocusAmt * 0.12;
        float freq = (1.6 + h1 * 4.2) * speedMul;
        float phase = h2 * 6.2831853;
        float slowBreath = 0.5 + 0.5 * sin(uTime * freq + phase);
        float fastTwinkle = pow(0.5 + 0.5 * sin(uTime * (freq * 1.9 + 1.2) + h3 * 6.2831853), 2.6);
        float driftWave = 0.5 + 0.5 * sin(uTime * 1.1 - dIn * 14.0 + h0 * 3.14);
        float shimmer = slowBreath * 0.52 + fastTwinkle * 0.33 + driftWave * 0.15;

        float mDist = length(cellCenter - uMouse);
        float mouseGlow = exp(-mDist / max(36.0, uStarRadius * 0.78)) * uMouseActive;

        float radialNorm = length(rel);
        float waveFront = uPulseAge * 1.65;
        float pulseRing = exp(-pow((radialNorm - waveFront) / 0.13, 2.0)) * exp(-uPulseAge * 2.4) * uPulseAmp;

        float rimBand = exp(-dIn / (0.042 + uStarHover * 0.009));
        float subRim = exp(-dIn / 0.12);

        float tipKeep = smoothstep(0.42, 0.88, max(rel.x, rel.y));
        float coreMask = (1.0 - smoothstep(0.05, 0.36, radialNorm)) * (1.0 - tipKeep);
        float centerFloorProb = mix(0.42, 0.12, uHollow);
        float fillProb = mix(0.985, centerFloorProb, pow(depthNorm, 0.68));
        fillProb -= coreMask * 0.28 * uHollow;
        fillProb = clamp(fillProb + pulseRing * 0.42 + mouseGlow * 0.16 + uStarHover * rimBand * 0.12, 0.04, 1.0);

        float cellLevel = (fillProb - h0) + (shimmer - 0.44) * mix(0.24, 0.58, depthNorm);

        float floorMix = (0.72 * (1.0 - depthNorm * 0.45)) * (1.0 - coreMask * 0.45 * uHollow);
        vec3 starColor = mix(bg, uStarFloor, floorMix);

        bool isAccentSpark = (h3 > 0.895);
        vec3 sparkCol = (h1 > 0.5) ? uColAccent : uColAccentAlt;

        if (rimBand > 0.48 && (h0 < 0.92 + 0.08 * shimmer)) {
          float hot = clamp(rimBand * 0.82 + shimmer * 0.32 + uStarHover * 0.22 + mouseGlow * 0.25 + pulseRing * 0.45, 0.0, 1.0);
          starColor = mix(uColBright, uColRim, hot);
          if (isAccentSpark && (shimmer > 0.55 || pulseRing > 0.15)) {
            starColor = mix(starColor, sparkCol, 0.42);
          }
        } else if (cellLevel > 0.0) {
          float lum = clamp(cellLevel * 1.65 + subRim * 0.45 + (shimmer - 0.5) * 0.45 + pulseRing * 0.55 + mouseGlow * 0.28, 0.0, 1.0);
          if (lum > 0.78) {
            starColor = mix(uColBright, uColRim, (lum - 0.78) / 0.22 * (0.45 + 0.55 * rimBand));
          } else if (lum > 0.42) {
            starColor = mix(uColMid, uColBright, (lum - 0.42) / 0.36);
          } else {
            starColor = mix(uColDeep, uColMid, lum / 0.42);
          }
          if (isAccentSpark) {
            starColor = mix(starColor, sparkCol, 0.58 + 0.25 * shimmer);
          }
          float coreCalm = 1.0 - coreMask * 0.26 * uHollow;
          if (uIsLight > 0.5) {
            starColor = mix(uStarFloor, starColor, clamp((0.76 + 0.26 * shimmer) * coreCalm, 0.0, 1.0));
          } else {
            starColor *= (0.82 + 0.26 * shimmer) * coreCalm;
          }
        } else if (cellLevel > -0.14 && h3 < 0.65) {
          float ember = (cellLevel + 0.14) / 0.14;
          vec3 emberCol = uIsLight > 0.5
            ? mix(uStarFloor, uColDeep, 0.48 + 0.45 * shimmer)
            : uColDeep * (0.45 + 0.55 * shimmer);
          starColor = mix(starColor, emberCol, ember * 0.80 * (1.0 - coreMask * 0.35 * uHollow));
        }

        starColor = mix(starColor, bg, uPortraitDim);
        col = clamp(starColor, 0.0, 1.0);
      }
    }

    outColor = vec4(col, 1.0);
  }`;

  const PT_VS = `#version 300 es
  precision highp float;

  layout(location = 0) in vec2 aOrigin;
  layout(location = 1) in vec2 aDir;
  layout(location = 2) in vec4 aParams;

  uniform vec2 uResolution;
  uniform vec2 uCenter;
  uniform float uTime;
  uniform float uCellSize;
  uniform float uStarRadius;
  uniform float uSpreadRadius;
  uniform float uPortraitDim;
  uniform float uIsLight;
  uniform vec2 uMouse;
  uniform vec2 uMouseVel;
  uniform float uMouseActive;
  uniform float uPulseAge;
  uniform float uPulseAmp;
  uniform vec3 uPtBirthA;
  uniform vec3 uPtBirthB;
  uniform vec3 uPtMid;
  uniform vec3 uPtTail;
  uniform vec3 uColAccent;
  uniform vec3 uColAccentAlt;

  out vec3 vColor;
  out float vAlpha;

  void main() {
    bool isFarDust = aParams.w < 0.0;
    float style = abs(aParams.w);
    float life = fract(aParams.x + uTime * aParams.y);

    float effSpread = (isFarDust ? 4.4 : 2.1) * ${SPRAY_SPREAD.toFixed(2)};
    float reachBasis = isFarDust ? uSpreadRadius : uStarRadius;
    float pulseKick = exp(-uPulseAge * 3.2) * uPulseAmp * (isFarDust ? 18.0 : 10.0) * smoothstep(0.0, 0.35, life);
    float travel = pow(life, isFarDust ? 0.72 : 0.85) * aParams.z * effSpread * reachBasis + pulseKick;
    vec2 perp = vec2(-aDir.y, aDir.x);

    // Chaotic curl-like 2D turbulent drift (organic shattered starlight instead of neat radial rays)
    float ph1 = aParams.x * 62.8318 + style * 17.3;
    float ph2 = aParams.z * 23.7 + aParams.y * 91.0;
    float eddyAmp = (isFarDust ? 38.0 : 15.0) * ${SPRAY_CHAOS.toFixed(2)} * pow(life, 0.85);
    vec2 basePos = uCenter + aOrigin * uStarRadius + aDir * (uCellSize * 0.65 + travel);
    vec2 curl = vec2(
      sin(basePos.y * 0.017 + uTime * 0.65 + ph1) + 0.55 * cos(basePos.x * 0.029 - uTime * 0.42 + ph2),
      cos(basePos.x * 0.017 - uTime * 0.58 + ph2) + 0.55 * sin(basePos.y * 0.029 + uTime * 0.48 + ph1)
    );
    float tanJitter = sin(life * (3.2 + style * 5.0) + ph1) * (isFarDust ? 22.0 : 9.0) * ${SPRAY_CHAOS.toFixed(2)} * life;
    vec2 posPx = basePos + curl * eddyAmp + perp * tanJitter;

    vec2 toP = posPx - uMouse;
    float mDist = length(toP);
    float windRadius = isFarDust ? 165.0 : 110.0;
    float windMask = smoothstep(windRadius, 0.0, mDist) * uMouseActive;
    if (windMask > 0.001) {
      vec2 away = mDist > 1.0 ? (toP / mDist) : aDir;
      vec2 swirl = vec2(-away.y, away.x);
      float push = windMask * windMask * (isFarDust ? 34.0 : 16.0);
      posPx += away * push + uMouseVel * (windMask * 0.42) + swirl * (windMask * 6.0);
    }

    float pSize = (style > 0.80 && life < 0.62) ? max(1.0, uCellSize) : 1.0;
    vec2 snapped = (floor(posPx / pSize) + 0.5) * pSize;

    vec2 ndc = (snapped / uResolution) * 2.0 - 1.0;
    gl_Position = vec4(ndc, 0.0, 1.0);
    gl_PointSize = pSize;

    float birthIn = smoothstep(0.0, isFarDust ? 0.04 : 0.025, life);
    float dimOut = pow(1.0 - life, isFarDust ? 1.38 : 2.15);
    float twinkle = 0.48 + 0.52 * pow(0.5 + 0.5 * sin(uTime * (3.6 + aParams.y * 24.0) + aParams.x * 79.0), 2.4);
    float windSpark = 1.0 + windMask * 0.35 + exp(-uPulseAge * 3.5) * uPulseAmp * 0.30;

    vAlpha = clamp(birthIn * dimOut * twinkle * windSpark * (isFarDust ? 0.92 : 1.0), 0.0, 1.0) * (1.0 - uPortraitDim);

    vec3 birthCol = mix(uPtBirthA, uPtBirthB, style);
    vec3 c = mix(birthCol, uPtMid, smoothstep(0.0, 0.45, life));
    vec3 baseCol = mix(c, uPtTail, smoothstep(0.45, 0.95, life));

    if (style < 0.52) {
      vec3 crispStar = uIsLight > 0.5 ? uPtBirthA : mix(vec3(0.94, 0.97, 1.0), uPtBirthA, style * 1.4);
      baseCol = mix(baseCol, crispStar, clamp(${SPRAY_CRISP.toFixed(2)} * 0.88, 0.0, 1.0));
    }

    if (style > 0.88) {
      vec3 acc = (fract(aParams.x * 17.3) > 0.5) ? uColAccent : uColAccentAlt;
      baseCol = mix(baseCol, acc, 0.72);
    }

    vColor = baseCol;
  }`;

  const PT_FS = `#version 300 es
  precision highp float;

  in vec3 vColor;
  in float vAlpha;

  out vec4 outColor;

  void main() {
    if (vAlpha <= 0.004) discard;
    outColor = vec4(vColor * vAlpha, vAlpha);
  }`;

  // GPU WebGL2 True Luminance-Ramp ASCII Condense Portrait Shader
  const PORTRAIT_FS = `#version 300 es
  precision highp float;

  uniform vec2 uRes;
  uniform vec4 uRect;
  uniform float uDpr;
  uniform float uTime;
  uniform float uReveal;
  uniform float uExit;
  uniform float uPitch;
  uniform float uContrast;
  uniform float uAlpha;
  uniform float uColorMix;
  uniform float uIsEgg;
  uniform float uIsLight;
  uniform vec2 uMouseCss;
  uniform float uMouseActive;
  uniform vec3 uColDeep;
  uniform vec3 uColMid;
  uniform vec3 uColHi;
  uniform vec3 uColGold;
  uniform vec3 uColGoldHi;
  uniform sampler2D uPortraitTex;
  uniform sampler2D uAtlasTex;
  uniform float uAtlasCount;

  out vec4 outColor;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec4 samplePortrait(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
    vec4 tex = texture(uPortraitTex, uv);
    if (tex.a <= 0.015) return vec4(0.0);
    float rawLum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
    float silLum = mix(0.22, 1.0, rawLum) * tex.a;
    float edgeX = smoothstep(0.0, 0.03, uv.x) * smoothstep(1.0, 0.97, uv.x);
    float edgeY = smoothstep(0.0, 0.025, uv.y) * smoothstep(1.0, 0.975, uv.y);
    float lum = pow(clamp(silLum * edgeX * edgeY, 0.0, 1.0), 1.0 / max(0.3, uContrast));
    return vec4(tex.rgb, lum);
  }

  vec3 shadeColor(vec3 origRgb, float lum, float spark, float spotlight) {
    vec3 themeCol;
    if (uIsEgg > 0.5) {
      themeCol = mix(uColMid, uColGold, smoothstep(0.18, 0.62, lum));
      themeCol = mix(themeCol, uColGoldHi, smoothstep(0.62, 0.95, lum));
    } else {
      themeCol = mix(uColDeep, uColMid, smoothstep(0.08, 0.52, lum));
      themeCol = mix(themeCol, uColHi, smoothstep(0.52, 0.88, lum));
      themeCol = mix(themeCol, uColGold, smoothstep(0.76, 0.98, lum) * 0.55 + spark * 0.35);
    }
    vec3 vividOrig = uIsLight > 0.5 ? mix(origRgb, origRgb * 0.72, 0.35) : clamp(origRgb * 1.12, 0.0, 1.0);
    vec3 col = mix(themeCol, vividOrig, uColorMix);
    if (spotlight > 0.01) {
      col = mix(col, uIsEgg > 0.5 ? uColGoldHi : uColGold, spotlight * 0.42);
    }
    return col;
  }

  void main() {
    if (uReveal <= 0.002 || uExit >= 0.998) discard;

    vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
    vec2 rel = css - uRect.xy;
    if (rel.x < -12.0 || rel.y < -12.0 || rel.x > uRect.z + 12.0 || rel.y > uRect.w + 12.0) discard;

    // Stardust condense scale & randomized cell materialize/dissolve
    float s = mix(1.14, 1.0, uReveal) * mix(1.0, 0.92, uExit);
    float cellH = max(5.2, uPitch * 1.6);
    float cellW = cellH * 0.62;
    vec2 cellId = floor(rel / vec2(cellW, cellH));
    vec2 cellLocal = fract(rel / vec2(cellW, cellH));

    float n = hash12(cellId);
    float inWave = smoothstep(n * 0.65, n * 0.65 + 0.35, uReveal);
    float outWave = 1.0 - smoothstep(n * 0.65, n * 0.65 + 0.35, uExit);
    float waveFront = inWave * outWave;
    if (waveFront <= 0.004) discard;

    vec2 rawUv = ((cellId + 0.5) * vec2(cellW, cellH)) / uRect.zw;
    vec2 uv = (rawUv - 0.5) * s + 0.5;
    vec4 sp = samplePortrait(uv);
    float breath = 0.95 + 0.05 * sin(uTime * 1.9 - uv.y * 4.2 + uv.x * 2.0);
    float lum = sp.a * breath;
    if (lum <= 0.035) discard;

    float spotlight = exp(-length(css - uMouseCss) / 115.0) * uMouseActive;
    float edgeSpark = (1.0 - inWave) * inWave * 4.0;
    float scrambleAmt = clamp(edgeSpark * 0.95 + spotlight * 0.52, 0.0, 1.0);
    float glyphNorm = scrambleAmt > 0.18
      ? mix(lum, hash12(cellId + floor(uTime * 16.0)), scrambleAmt * 0.65)
      : lum;
    float idx = clamp(floor(glyphNorm * (uAtlasCount - 0.01)), 0.0, uAtlasCount - 1.0);
    float glyphCov = texture(uAtlasTex, vec2((idx + cellLocal.x) / uAtlasCount, cellLocal.y)).a;
    if (glyphCov <= 0.02) discard;

    float spark = smoothstep(0.88, 0.99, n);
    vec3 outCol = mix(shadeColor(sp.rgb, lum, spark, spotlight), uColGoldHi, clamp(edgeSpark * 0.72, 0.0, 1.0));
    float outAlpha = glyphCov * (0.36 + 0.64 * lum) * waveFront * uAlpha;
    if (outAlpha <= 0.004) discard;
    outColor = vec4(outCol * outAlpha, outAlpha);
  }`;

  const compileShader = (ctx, type, src) => {
    const s = ctx.createShader(type);
    if (!s) throw new Error('createShader failed');
    ctx.shaderSource(s, src);
    ctx.compileShader(s);
    if (!ctx.getShaderParameter(s, ctx.COMPILE_STATUS)) {
      const info = ctx.getShaderInfoLog(s) || 'shader compile error';
      ctx.deleteShader(s);
      throw new Error(info);
    }
    return s;
  };

  const createProgram = (ctx, vsSrc, fsSrc) => {
    const vs = compileShader(ctx, ctx.VERTEX_SHADER, vsSrc);
    const fs = compileShader(ctx, ctx.FRAGMENT_SHADER, fsSrc);
    const p = ctx.createProgram();
    if (!p) {
      ctx.deleteShader(vs);
      ctx.deleteShader(fs);
      throw new Error('createProgram failed');
    }
    ctx.attachShader(p, vs);
    ctx.attachShader(p, fs);
    ctx.linkProgram(p);
    ctx.deleteShader(vs);
    ctx.deleteShader(fs);
    if (!ctx.getProgramParameter(p, ctx.LINK_STATUS)) {
      const info = ctx.getProgramInfoLog(p) || 'program link error';
      ctx.deleteProgram(p);
      throw new Error(info);
    }
    return p;
  };

  // ============================================================
  // Blank-Click GPU WebGL2 ASCII Condense Hakimi Portrait Layer
  // ============================================================
  const createHakimiAssetStore = () => {
    const registry = globalThis.__hakiauraHomeHakimiAssets || { regular: [], easterEggs: [], easterEggChance: 0.06, hydrated: false };
    const regular = Array.isArray(registry.regular) ? registry.regular : [];
    const easterEggs = Array.isArray(registry.easterEggs) ? registry.easterEggs : [];
    const allEntries = [...regular, ...easterEggs];
    const byId = new Map(allEntries.map((e) => [e.id, e]));
    const cache = new Map();
    const inflight = new Map();
    let lastRegularId = '';
    let disposed = false;
    let hydratePromise = null;
    let resolveHydrate = null;

    const applyHydratedBundle = (payload) => {
      if (!payload || !payload.ok) return;
      const incoming = new Map();
      for (const item of [...(payload.regular || []), ...(payload.easterEggs || [])]) {
        if (item && item.id && item.url) incoming.set(item.id, item.url);
      }
      for (const entry of allEntries) {
        const u = incoming.get(entry.id);
        if (u) entry.url = u;
      }
      registry.hydrated = true;
      if (resolveHydrate) {
        const fn = resolveHydrate;
        resolveHydrate = null;
        fn(true);
      }
    };

    const unsubHomeAssets = Hakiaura.onHomeAssetsUpdate?.((payload) => {
      applyHydratedBundle(payload);
    }) || null;

    const ensureHydrated = () => {
      if (disposed) return Promise.resolve(false);
      if (registry.hydrated && allEntries.every((e) => Boolean(e.url))) return Promise.resolve(true);
      if (hydratePromise) return hydratePromise;
      hydratePromise = new Promise((resolve) => {
        resolveHydrate = resolve;
        const sent = Hakiaura.requestHomeAssets?.();
        if (!sent) {
          resolveHydrate = null;
          hydratePromise = null;
          resolve(false);
          return;
        }
        setTimeout(() => {
          if (resolveHydrate) {
            const fn = resolveHydrate;
            resolveHydrate = null;
            hydratePromise = null;
            fn(false);
          }
        }, 4000);
      });
      return hydratePromise;
    };

    const ensureEntry = (idOrMeta) => {
      const meta = typeof idOrMeta === 'string' ? byId.get(idOrMeta) : idOrMeta;
      if (!meta || disposed) return Promise.resolve(null);
      if (!meta.url) {
        return ensureHydrated().then(() => (meta.url && !disposed ? ensureEntry(meta) : null));
      }
      if (cache.has(meta.id)) return Promise.resolve(cache.get(meta.id));
      if (inflight.has(meta.id)) return inflight.get(meta.id);

      const p = new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          inflight.delete(meta.id);
          if (disposed) {
            resolve(null);
            return;
          }
          const decoded = {
            width: meta.width || PORTRAIT_CFG.assetW,
            height: meta.height || PORTRAIT_CFG.assetH,
            img,
            meta,
          };
          cache.set(meta.id, decoded);
          resolve(decoded);
        };
        img.onerror = () => {
          inflight.delete(meta.id);
          resolve(null);
        };
        img.src = meta.url;
      });

      inflight.set(meta.id, p);
      return p;
    };

    const pickMeta = (forceId) => {
      if (forceId && byId.has(forceId)) return byId.get(forceId);
      const eggChance = Number.isFinite(registry.easterEggChance) ? registry.easterEggChance : 0.06;
      if (easterEggs.length > 0 && Math.random() < eggChance) {
        return easterEggs[Math.floor(Math.random() * easterEggs.length)];
      }
      if (regular.length === 0) return allEntries[0] || null;
      const pool = regular.length > 1 ? regular.filter((e) => e.id !== lastRegularId) : regular;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      if (chosen) lastRegularId = chosen.id;
      return chosen;
    };

    return {
      allEntries,
      getEntrySync: (id) => cache.get(id) || null,
      ensureEntry,
      pickMeta,
      preloadAll: () => ensureHydrated().then(() => Promise.all(allEntries.map((e) => ensureEntry(e)))),
      dispose() {
        disposed = true;
        try { unsubHomeAssets?.(); } catch {}
        cache.clear();
        inflight.clear();
      },
    };
  };

  const buildAsciiAtlasCanvas = () => {
    const chars = Array.from(PORTRAIT_CFG.charset);
    const cellW = 32;
    const cellH = 48;
    const c = document.createElement('canvas');
    c.width = cellW * chars.length;
    c.height = cellH;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 36px "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      chars.forEach((ch, i) => {
        ctx.fillText(ch, i * cellW + cellW * 0.5, cellH * 0.53);
      });
    }
    return { canvas: c, count: chars.length };
  };

  const createHakimiLayer = (homeRoot, onActiveChange, onExitProgress) => {
    const canvas = document.createElement('canvas');
    canvas.className = HAKIMI_CANVAS_CLASS;
    canvas.setAttribute('data-hakiaura-own', '1');
    canvas.setAttribute('aria-hidden', 'true');
    homeRoot.appendChild(canvas);

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    });

    const assets = createHakimiAssetStore();
    let prog = null;
    let vao = null;
    let portraitTex = null;
    let atlasTex = null;
    let atlasCount = 12;
    let loc = null;
    let webglDead = !gl;

    let cssW = 0;
    let cssH = 0;
    let dpr = 1;
    let startedAt = -1;
    let lastPaint = 0;
    let rafId = 0;
    let activeEntry = null;
    let disposed = false;
    let paletteCache = null;

    let mouseCssX = -9999;
    let mouseCssY = -9999;
    let mouseActive = 0;
    let mouseTarget = 0;

    const readPortraitPalette = () => {
      const rootEl = document.documentElement;
      const cs = getComputedStyle(rootEl);
      const isLight = rootEl.getAttribute('data-hakiaura-scheme') === 'light';
      return {
        isLight: isLight ? 1.0 : 0.0,
        deep: parseCssColor01(cs.getPropertyValue('--hakiaura-home-hakimi-deep'), isLight ? [132 / 255, 122 / 255, 180 / 255] : [47 / 255, 92 / 255, 68 / 255]),
        mid: parseCssColor01(cs.getPropertyValue('--hakiaura-home-hakimi-ink'), isLight ? [84 / 255, 77 / 255, 150 / 255] : [96 / 255, 184 / 255, 136 / 255]),
        hi: parseCssColor01(cs.getPropertyValue('--hakiaura-home-hakimi-hi'), isLight ? [44 / 255, 36 / 255, 96 / 255] : [176 / 255, 238 / 255, 202 / 255]),
        gold: parseCssColor01(cs.getPropertyValue('--hakiaura-home-hakimi-warm'), isLight ? [196 / 255, 124 / 255, 42 / 255] : [240 / 255, 206 / 255, 124 / 255]),
        goldHi: parseCssColor01(cs.getPropertyValue('--hakiaura-home-hakimi-gold-bright'), isLight ? [136 / 255, 74 / 255, 18 / 255] : [255 / 255, 244 / 255, 204 / 255]),
      };
    };

    const getPalette = () => {
      if (!paletteCache) paletteCache = readPortraitPalette();
      return paletteCache;
    };

    const buildGl = () => {
      if (!gl) {
        webglDead = true;
        return;
      }
      try {
        prog = createProgram(gl, FULL_VS, PORTRAIT_FS);
        vao = gl.createVertexArray();
        portraitTex = gl.createTexture();
        atlasTex = gl.createTexture();

        loc = Object.fromEntries([
          'uRes', 'uRect', 'uDpr', 'uTime', 'uReveal', 'uExit', 'uPitch', 'uContrast',
          'uAlpha', 'uColorMix', 'uIsEgg', 'uIsLight', 'uMouseCss', 'uMouseActive',
          'uColDeep', 'uColMid', 'uColHi', 'uColGold', 'uColGoldHi',
          'uPortraitTex', 'uAtlasTex', 'uAtlasCount',
        ].map((n) => [n, gl.getUniformLocation(prog, n)]));

        const atlas = buildAsciiAtlasCanvas();
        atlasCount = atlas.count;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
        atlas.canvas.width = 0;
        atlas.canvas.height = 0;
      } catch (err) {
        console.warn('[hakiaura] home portrait WebGL2 init failed:', err);
        webglDead = true;
      }
    };

    const uploadPortraitTex = (entry) => {
      if (webglDead || !gl || !portraitTex || !entry?.img) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, portraitTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, entry.img);
    };

    const clear = () => {
      if (webglDead || !gl || canvas.width === 0 || canvas.height === 0) return;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };

    const layout = () => {
      if (webglDead || disposed) return;
      const w = homeRoot.clientWidth;
      const h = homeRoot.clientHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.75);
      if (w <= 0 || h <= 0) return;
      cssW = w;
      cssH = h;
      dpr = nextDpr;
      if (startedAt >= 0) {
        const bw = Math.max(1, Math.round(w * dpr));
        const bh = Math.max(1, Math.round(h * dpr));
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
          gl.viewport(0, 0, bw, bh);
        }
      }
    };

    const releaseBuffer = () => {
      if (canvas.width !== 0 || canvas.height !== 0) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    const stop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      const wasPlaying = startedAt >= 0;
      startedAt = -1;
      activeEntry = null;
      clear();
      releaseBuffer();
      if (typeof onExitProgress === 'function') onExitProgress(0);
      if (wasPlaying && typeof onActiveChange === 'function') {
        onActiveChange(false, null);
      }
    };

    const drawFrame = (now) => {
      if (webglDead || !gl || !prog || startedAt < 0 || !activeEntry) return;
      const elapsed = now - startedAt;
      if (elapsed >= PORTRAIT_CFG.durationMs) {
        stop();
        return;
      }

      const bw = Math.max(1, Math.round(cssW * dpr));
      const bh = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
        gl.viewport(0, 0, bw, bh);
      }

      mouseActive += (mouseTarget - mouseActive) * 0.2;

      const rawReveal = clamp01((elapsed - PORTRAIT_CFG.curtainDelayMs) / PORTRAIT_CFG.revealMs);
      const reveal = 1 - Math.pow(1 - rawReveal, 3);
      let exitFrac = 0;
      if (elapsed > PORTRAIT_CFG.durationMs - PORTRAIT_CFG.exitMs) {
        exitFrac = clamp01((elapsed - (PORTRAIT_CFG.durationMs - PORTRAIT_CFG.exitMs)) / PORTRAIT_CFG.exitMs);
      }
      if (typeof onExitProgress === 'function') onExitProgress(exitFrac);

      const pw = Math.min(Math.max(cssW * 0.50, 440), cssH * 1.04, 720) * PORTRAIT_CFG.scale;
      const ph = (pw * (activeEntry.height || PORTRAIT_CFG.assetH)) / (activeEntry.width || PORTRAIT_CFG.assetW);
      const pl = (cssW - pw) * 0.5;
      const pt = (cssH - 96) * 0.44 - ph * 0.5;
      const pal = getPalette();

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform2f(loc.uRes, bw, bh);
      gl.uniform4f(loc.uRect, pl, pt, pw, ph);
      gl.uniform1f(loc.uDpr, dpr);
      gl.uniform1f(loc.uTime, now * 0.001);
      gl.uniform1f(loc.uReveal, reveal);
      gl.uniform1f(loc.uExit, exitFrac * exitFrac);
      gl.uniform1f(loc.uPitch, PORTRAIT_CFG.pitch);
      gl.uniform1f(loc.uContrast, PORTRAIT_CFG.contrast);
      gl.uniform1f(loc.uAlpha, PORTRAIT_CFG.alpha);
      gl.uniform1f(loc.uColorMix, PORTRAIT_CFG.colorMix);
      gl.uniform1f(loc.uIsEgg, activeEntry.meta?.goldenBoost ? 1.0 : 0.0);
      gl.uniform1f(loc.uIsLight, pal.isLight);
      gl.uniform2f(loc.uMouseCss, mouseCssX, mouseCssY);
      gl.uniform1f(loc.uMouseActive, mouseActive);
      gl.uniform3fv(loc.uColDeep, pal.deep);
      gl.uniform3fv(loc.uColMid, pal.mid);
      gl.uniform3fv(loc.uColHi, pal.hi);
      gl.uniform3fv(loc.uColGold, pal.gold);
      gl.uniform3fv(loc.uColGoldHi, pal.goldHi);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, portraitTex);
      gl.uniform1i(loc.uPortraitTex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(loc.uAtlasTex, 1);
      gl.uniform1f(loc.uAtlasCount, atlasCount);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const tick = (now) => {
      rafId = 0;
      if (disposed || document.hidden || isMotionReduced || startedAt < 0) {
        if (startedAt >= 0 && isMotionReduced) stop();
        return;
      }
      if (now - lastPaint >= 24) {
        lastPaint = now;
        drawFrame(now);
      }
      if (startedAt >= 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const startPlayback = (entry) => {
      if (disposed || webglDead || document.hidden || isMotionReduced || startedAt >= 0 || !entry) return false;
      activeEntry = entry;
      startedAt = performance.now();
      lastPaint = 0;
      layout();
      if (cssW <= 0 || cssH <= 0) {
        startedAt = -1;
        activeEntry = null;
        return false;
      }
      uploadPortraitTex(entry);
      if (typeof onExitProgress === 'function') onExitProgress(0);
      if (typeof onActiveChange === 'function') onActiveChange(true, entry.meta);
      drawFrame(startedAt);
      if (!rafId) rafId = requestAnimationFrame(tick);
      return true;
    };

    const play = (_ignoredMode, forceId) => {
      if (disposed || webglDead || document.hidden || isMotionReduced) return false;
      if (startedAt >= 0) return false;
      const meta = assets.pickMeta(forceId);
      if (!meta) return false;
      const cached = assets.getEntrySync(meta.id);
      if (cached) return startPlayback(cached);
      void assets.ensureEntry(meta).then((decoded) => {
        if (decoded && !disposed) startPlayback(decoded);
      });
      return true;
    };

    const onContextLost = (e) => {
      e.preventDefault();
      stop();
    };
    const onContextRestored = () => {
      if (disposed) return;
      prog = null;
      vao = null;
      portraitTex = null;
      atlasTex = null;
      webglDead = false;
      buildGl();
      layout();
    };

    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    if (!webglDead) {
      buildGl();
      layout();
      void assets.preloadAll();
    }

    return {
      canvas,
      layout,
      stop,
      isPlaying: () => startedAt >= 0,
      updatePointer(localX, localY) {
        mouseCssX = localX;
        mouseCssY = localY;
        mouseTarget = 1;
      },
      clearPointer() {
        mouseTarget = 0;
      },
      refreshTheme() {
        paletteCache = null;
      },
      play,
      setHidden(sleeping) {
        if (sleeping || document.hidden) {
          stop();
        }
      },
      getStatus: () => ({
        playing: startedAt >= 0,
        mode: 'ascii-condense',
        activeId: activeEntry?.meta?.id || null,
        poolCount: assets.allEntries.length,
      }),
      dispose() {
        disposed = true;
        stop();
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        try {
          if (gl) {
            if (prog) gl.deleteProgram(prog);
            if (vao) gl.deleteVertexArray(vao);
            if (portraitTex) gl.deleteTexture(portraitTex);
            if (atlasTex) gl.deleteTexture(atlasTex);
            gl.getExtension('WEBGL_lose_context')?.loseContext();
          }
        } catch {}
        assets.dispose();
        canvas.remove();
      },
    };
  };

  // ============================================================
  // Split 2-Canvas Gemini Star Stage Layer (with Orbital Glide & 4-Plume Corona)
  // ============================================================
  const createStarStage = (homeRoot, stageEl, getStarAnchorEl) => {
    const bgCanvas = document.createElement('canvas');
    bgCanvas.className = STAR_CANVAS_CLASS;
    bgCanvas.setAttribute('data-hakiaura-own', '1');
    bgCanvas.setAttribute('aria-hidden', 'true');
    stageEl.appendChild(bgCanvas);

    const ptCanvas = document.createElement('canvas');
    ptCanvas.className = PARTICLE_CANVAS_CLASS;
    ptCanvas.setAttribute('data-hakiaura-own', '1');
    ptCanvas.setAttribute('aria-hidden', 'true');
    homeRoot.appendChild(ptCanvas);

    const glBg = bgCanvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    });
    const glPt = ptCanvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    });

    let bgProg = null;
    let ptProg = null;
    let bgLoc = null;
    let ptLoc = null;
    let bgVao = null;
    let ptVao = null;
    let ptBuf = null;
    let sdfTex = null;
    let useSdfTex = 0;

    let cssW = 0;
    let cssH = 0;
    let bufW = 0;
    let bufH = 0;
    let canvasScale = 1;
    let cachedRect = null;

    // Smoothed live star geometry vs target geometry (buffer pixel space, y=0 at bottom)
    let starCx = 0;
    let starCy = 0;
    let starRadiusBuf = 0;
    let targetCx = 0;
    let targetCy = 0;
    let targetRadiusBuf = 0;
    let hasAnchorGeom = false;
    let snappedInitial = false;

    // Orbital Stats stage override
    let statsStageOpen = false;
    let statsCoreCss = null; // { cxCss, cyCss, radiusCss } | null
    const plumeAngles = new Float32Array([0.4, 2.0, 3.6, 5.1]);
    const plumeBoosts = new Float32Array([0.3, 0.3, 0.3, 0.3]);
    const plumeCols = new Float32Array([
      114 / 255, 209 / 255, 158 / 255,
      96 / 255, 204 / 255, 216 / 255,
      235 / 255, 201 / 255, 117 / 255,
      232 / 255, 150 / 255, 104 / 255,
    ]);

    let paletteCache = null;
    let modelCache = null;
    let modelSig = '';

    let simTime = 0;
    let lastNow = performance.now();
    let lastPaint = 0;
    let rafId = 0;
    let paused = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    let disposed = false;
    let webglDead = !glBg || !glPt;
    let drawnOnce = false;
    let bufferDirty = false;
    let dotGridOn = Boolean(Hakiaura.getPref('dotGrid', true));
    let auraCfg = resolveAuraConfig(auraState);

    const fx = {
      mouseX: -9999,
      mouseY: -9999,
      mouseCssX: 0,
      mouseCssY: 0,
      smoothCssX: 0,
      smoothCssY: 0,
      velX: 0,
      velY: 0,
      mouseActive: 0,
      mouseTarget: 0,
      starHover: 0,
      starHoverTarget: 0,
      focusAmt: 0,
      focusTarget: 0,
      portraitPlaying: false,
      portraitExitFrac: 0,
      portraitDim: 0,
      plumeAmt: 0,
      pulseAge: 10,
      pulseAmp: 0,
    };

    const readThemePalette = () => {
      const rootEl = document.documentElement;
      const cs = getComputedStyle(rootEl);
      const isLight = rootEl.getAttribute('data-hakiaura-scheme') === 'light';
      return {
        isLight: isLight ? 1.0 : 0.0,
        bgBase: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-bg-base'), isLight ? [250 / 255, 246 / 255, 239 / 255] : [19 / 255, 26 / 255, 20 / 255]),
        bgEdge: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-bg-edge'), isLight ? [239 / 255, 231 / 255, 218 / 255] : [12 / 255, 17 / 255, 13 / 255]),
        bgAura: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-bg-aura'), isLight ? [245 / 255, 226 / 255, 194 / 255] : [26 / 255, 23 / 255, 11 / 255]),
        starFloor: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-floor'), isLight ? [247 / 255, 240 / 255, 228 / 255] : [14 / 255, 17 / 255, 13 / 255]),
        colRim: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-rim'), isLight ? [0.56, 0.30, 0.08] : [1.00, 0.95, 0.80]),
        colBright: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-bright'), isLight ? [0.77, 0.48, 0.16] : [1.00, 0.84, 0.46]),
        colMid: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-mid'), isLight ? [0.87, 0.63, 0.27] : [0.95, 0.65, 0.24]),
        colDeep: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-deep'), isLight ? [0.92, 0.78, 0.52] : [0.58, 0.27, 0.07]),
        dustCol: parseCssColor01(cs.getPropertyValue('--hakiaura-home-star-dust'), isLight ? [0.72, 0.54, 0.34] : [0.94, 0.90, 0.74]),
        ptBirthA: parseCssColor01(cs.getPropertyValue('--hakiaura-home-pt-birth-a'), isLight ? [0.60, 0.33, 0.09] : [1.00, 0.99, 0.95]),
        ptBirthB: parseCssColor01(cs.getPropertyValue('--hakiaura-home-pt-birth-b'), isLight ? [0.74, 0.45, 0.15] : [1.00, 0.94, 0.78]),
        ptMid: parseCssColor01(cs.getPropertyValue('--hakiaura-home-pt-mid'), isLight ? [0.84, 0.59, 0.24] : [0.95, 0.84, 0.56]),
        ptTail: parseCssColor01(cs.getPropertyValue('--hakiaura-home-pt-tail'), isLight ? [0.91, 0.75, 0.47] : [0.76, 0.62, 0.36]),
        gold: parseCssColor01(cs.getPropertyValue('--hakiaura-gold'), isLight ? [0.78, 0.51, 0.20] : [0.92, 0.79, 0.46]),
        accent: parseCssColor01(cs.getPropertyValue('--hakiaura-accent-bright'), isLight ? [0.42, 0.38, 0.69] : [0.45, 0.82, 0.62]),
        dotBase: parseCssColor01(cs.getPropertyValue('--hakiaura-dot-base-rgb'), isLight ? [88 / 255, 66 / 255, 45 / 255] : [166 / 255, 216 / 255, 181 / 255]),
        dotGlow: parseCssColor01(cs.getPropertyValue('--hakiaura-dot-glow-rgb'), isLight ? [68 / 255, 58 / 255, 102 / 255] : [170 / 255, 229 / 255, 198 / 255]),
      };
    };

    const getThemePalette = () => {
      if (!paletteCache) paletteCache = readThemePalette();
      return paletteCache;
    };

    const readModelAccent = () => {
      const pal = getThemePalette();
      const trigger = homeRoot.querySelector('[data-testid="model-selector-trigger"]');
      let base = null;
      let isOrch = false;
      let tone = 'default';

      if (trigger) {
        tone = trigger.getAttribute('data-hakiaura-model-tone') || 'default';
        isOrch = trigger.getAttribute('data-hakiaura-orchestrator') === '1';
        const ts = getComputedStyle(trigger);
        base = parseCssColor01(ts.getPropertyValue('--hakiaura-model-dot'), null);
      }
      if (!base) base = pal.accent;

      const alt = isOrch
        ? pal.gold
        : (pal.isLight > 0.5 ? mixRgb01(base, [1, 1, 1], 0.18) : mixRgb01(base, [1, 1, 1], 0.32));

      const nextSig = `${pal.isLight}|${tone}|${isOrch ? '1' : '0'}|${base.map((x) => Math.round(x * 255)).join(',')}`;
      const changed = Boolean(modelSig && modelSig !== nextSig);
      modelSig = nextSig;
      modelCache = { colAccent: base, colAccentAlt: alt };
      if (changed) triggerPulse(0.65);
      return modelCache;
    };

    const getModelAccent = () => {
      if (!modelCache) return readModelAccent();
      return modelCache;
    };

    const buildGlResources = () => {
      if (!glBg || !glPt) {
        webglDead = true;
        return;
      }
      try {
        bgProg = createProgram(glBg, FULL_VS, BG_FS);
        ptProg = createProgram(glPt, PT_VS, PT_FS);

        bgLoc = {
          res: glBg.getUniformLocation(bgProg, 'uResolution'),
          center: glBg.getUniformLocation(bgProg, 'uCenter'),
          isLight: glBg.getUniformLocation(bgProg, 'uIsLight'),
          hollow: glBg.getUniformLocation(bgProg, 'uHollow'),
          portraitDim: glBg.getUniformLocation(bgProg, 'uPortraitDim'),
          mouse: glBg.getUniformLocation(bgProg, 'uMouse'),
          mouseActive: glBg.getUniformLocation(bgProg, 'uMouseActive'),
          starHover: glBg.getUniformLocation(bgProg, 'uStarHover'),
          focusAmt: glBg.getUniformLocation(bgProg, 'uFocusAmt'),
          pulseAge: glBg.getUniformLocation(bgProg, 'uPulseAge'),
          pulseAmp: glBg.getUniformLocation(bgProg, 'uPulseAmp'),
          bgBase: glBg.getUniformLocation(bgProg, 'uBgBase'),
          bgEdge: glBg.getUniformLocation(bgProg, 'uBgEdge'),
          bgAura: glBg.getUniformLocation(bgProg, 'uBgAura'),
          starFloor: glBg.getUniformLocation(bgProg, 'uStarFloor'),
          colRim: glBg.getUniformLocation(bgProg, 'uColRim'),
          colBright: glBg.getUniformLocation(bgProg, 'uColBright'),
          colMid: glBg.getUniformLocation(bgProg, 'uColMid'),
          colDeep: glBg.getUniformLocation(bgProg, 'uColDeep'),
          colAccent: glBg.getUniformLocation(bgProg, 'uColAccent'),
          colAccentAlt: glBg.getUniformLocation(bgProg, 'uColAccentAlt'),
          dustCol: glBg.getUniformLocation(bgProg, 'uDustCol'),
          dotGridOn: glBg.getUniformLocation(bgProg, 'uDotGridOn'),
          dotScale: glBg.getUniformLocation(bgProg, 'uDotScale'),
          dotBaseCol: glBg.getUniformLocation(bgProg, 'uDotBaseCol'),
          dotGlowCol: glBg.getUniformLocation(bgProg, 'uDotGlowCol'),
          time: glBg.getUniformLocation(bgProg, 'uTime'),
          cell: glBg.getUniformLocation(bgProg, 'uCellSize'),
          radius: glBg.getUniformLocation(bgProg, 'uStarRadius'),
          seed: glBg.getUniformLocation(bgProg, 'uSeed'),
          useSdfTex: glBg.getUniformLocation(bgProg, 'uUseSdfTex'),
          sdfTex: glBg.getUniformLocation(bgProg, 'uSdfTex'),
          curve: glBg.getUniformLocation(bgProg, 'uCurve'),
          plumeAmt: glBg.getUniformLocation(bgProg, 'uPlumeAmt'),
          plumeBoosts: glBg.getUniformLocation(bgProg, 'uPlumeBoosts'),
          plumeCols: glBg.getUniformLocation(bgProg, 'uPlumeCols'),
          dispersalRadius: glBg.getUniformLocation(bgProg, 'uDispersalRadius'),
          irregularity: glBg.getUniformLocation(bgProg, 'uIrregularity'),
          armSharpness: glBg.getUniformLocation(bgProg, 'uArmSharpness'),
          falloffCurve: glBg.getUniformLocation(bgProg, 'uFalloffCurve'),
          edgeNoise: glBg.getUniformLocation(bgProg, 'uEdgeNoise'),
          spiralTwist: glBg.getUniformLocation(bgProg, 'uSpiralTwist'),
          dustPx: glBg.getUniformLocation(bgProg, 'uDustPx'),
          dustStrength: glBg.getUniformLocation(bgProg, 'uDustStrength'),
          coreGlow: glBg.getUniformLocation(bgProg, 'uCoreGlow'),
          swirlSpeed: glBg.getUniformLocation(bgProg, 'uSwirlSpeed'),
          radialDrift: glBg.getUniformLocation(bgProg, 'uRadialDrift'),
          hoverGlow: glBg.getUniformLocation(bgProg, 'uHoverGlow'),
          deepBg: glBg.getUniformLocation(bgProg, 'uDeepBg'),
        };

        ptLoc = {
          res: glPt.getUniformLocation(ptProg, 'uResolution'),
          center: glPt.getUniformLocation(ptProg, 'uCenter'),
          time: glPt.getUniformLocation(ptProg, 'uTime'),
          cell: glPt.getUniformLocation(ptProg, 'uCellSize'),
          radius: glPt.getUniformLocation(ptProg, 'uStarRadius'),
          spreadRadius: glPt.getUniformLocation(ptProg, 'uSpreadRadius'),
          portraitDim: glPt.getUniformLocation(ptProg, 'uPortraitDim'),
          isLight: glPt.getUniformLocation(ptProg, 'uIsLight'),
          mouse: glPt.getUniformLocation(ptProg, 'uMouse'),
          mouseVel: glPt.getUniformLocation(ptProg, 'uMouseVel'),
          mouseActive: glPt.getUniformLocation(ptProg, 'uMouseActive'),
          pulseAge: glPt.getUniformLocation(ptProg, 'uPulseAge'),
          pulseAmp: glPt.getUniformLocation(ptProg, 'uPulseAmp'),
          ptBirthA: glPt.getUniformLocation(ptProg, 'uPtBirthA'),
          ptBirthB: glPt.getUniformLocation(ptProg, 'uPtBirthB'),
          ptMid: glPt.getUniformLocation(ptProg, 'uPtMid'),
          ptTail: glPt.getUniformLocation(ptProg, 'uPtTail'),
          colAccent: glPt.getUniformLocation(ptProg, 'uColAccent'),
          colAccentAlt: glPt.getUniformLocation(ptProg, 'uColAccentAlt'),
        };

        bgVao = glBg.createVertexArray();
        glBg.useProgram(bgProg);
        glBg.uniform2fv(bgLoc.curve, STAR_CURVE.coords);

        useSdfTex = 0;
        try {
          while (glBg.getError() !== glBg.NO_ERROR) {}
          sdfTex = glBg.createTexture();
          glBg.activeTexture(glBg.TEXTURE0);
          glBg.bindTexture(glBg.TEXTURE_2D, sdfTex);
          glBg.texParameteri(glBg.TEXTURE_2D, glBg.TEXTURE_MIN_FILTER, glBg.LINEAR);
          glBg.texParameteri(glBg.TEXTURE_2D, glBg.TEXTURE_MAG_FILTER, glBg.LINEAR);
          glBg.texParameteri(glBg.TEXTURE_2D, glBg.TEXTURE_WRAP_S, glBg.CLAMP_TO_EDGE);
          glBg.texParameteri(glBg.TEXTURE_2D, glBg.TEXTURE_WRAP_T, glBg.CLAMP_TO_EDGE);
          glBg.pixelStorei(glBg.UNPACK_ALIGNMENT, 2);
          glBg.texImage2D(
            glBg.TEXTURE_2D,
            0,
            glBg.R16F,
            SDF_TEX_SIZE,
            SDF_TEX_SIZE,
            0,
            glBg.RED,
            glBg.HALF_FLOAT,
            getBakedSdfHalf(),
          );
          if (glBg.getError() === glBg.NO_ERROR) {
            glBg.uniform1i(bgLoc.sdfTex, 0);
            useSdfTex = 1;
          } else {
            glBg.deleteTexture(sdfTex);
            sdfTex = null;
          }
        } catch {
          if (sdfTex) {
            try { glBg.deleteTexture(sdfTex); } catch {}
            sdfTex = null;
          }
          useSdfTex = 0;
        }

        ptVao = glPt.createVertexArray();
        ptBuf = glPt.createBuffer();
        glPt.bindVertexArray(ptVao);
        glPt.bindBuffer(glPt.ARRAY_BUFFER, ptBuf);
        glPt.bufferData(glPt.ARRAY_BUFFER, getParticleData(), glPt.STATIC_DRAW);
        const bytes = 8 * 4;
        glPt.enableVertexAttribArray(0);
        glPt.vertexAttribPointer(0, 2, glPt.FLOAT, false, bytes, 0);
        glPt.enableVertexAttribArray(1);
        glPt.vertexAttribPointer(1, 2, glPt.FLOAT, false, bytes, 8);
        glPt.enableVertexAttribArray(2);
        glPt.vertexAttribPointer(2, 4, glPt.FLOAT, false, bytes, 16);
        glPt.bindVertexArray(null);
      } catch (err) {
        console.warn('[hakiaura] home star stage WebGL2 init failed:', err);
        webglDead = true;
      }
    };

    const deleteGlResources = () => {
      try {
        if (glBg) {
          if (bgProg) glBg.deleteProgram(bgProg);
          if (bgVao) glBg.deleteVertexArray(bgVao);
          if (sdfTex) glBg.deleteTexture(sdfTex);
        }
        if (glPt) {
          if (ptProg) glPt.deleteProgram(ptProg);
          if (ptVao) glPt.deleteVertexArray(ptVao);
          if (ptBuf) glPt.deleteBuffer(ptBuf);
        }
      } catch {}
      bgProg = null;
      ptProg = null;
      bgVao = null;
      ptVao = null;
      ptBuf = null;
      sdfTex = null;
      useSdfTex = 0;
    };

    const applyBufferSize = (W, H) => {
      if (webglDead || W <= 0 || H <= 0) return false;
      let resized = false;
      if (bgCanvas.width !== W || bgCanvas.height !== H) {
        bgCanvas.width = W;
        bgCanvas.height = H;
        glBg.viewport(0, 0, W, H);
        resized = true;
      }
      if (ptCanvas.width !== W || ptCanvas.height !== H) {
        ptCanvas.width = W;
        ptCanvas.height = H;
        glPt.viewport(0, 0, W, H);
        resized = true;
      }
      return resized;
    };

    const releaseBackingStore = () => {
      if (bgCanvas.width !== 0 || bgCanvas.height !== 0) {
        bgCanvas.width = 0;
        bgCanvas.height = 0;
      }
      if (ptCanvas.width !== 0 || ptCanvas.height !== 0) {
        ptCanvas.width = 0;
        ptCanvas.height = 0;
      }
    };

    const syncAnchorGeometry = () => {
      if (bufW <= 0 || bufH <= 0) return;
      const homeRect = homeRoot.getBoundingClientRect();
      cachedRect = homeRect;

      if (statsStageOpen && statsCoreCss) {
        targetCx = statsCoreCss.cxCss * canvasScale;
        targetCy = bufH - statsCoreCss.cyCss * canvasScale;
        targetRadiusBuf = Math.max(46, statsCoreCss.radiusCss * canvasScale);
        hasAnchorGeom = true;
        return;
      }

      const anchor = typeof getStarAnchorEl === 'function' ? getStarAnchorEl() : null;
      if (anchor && anchor.isConnected) {
        const ar = anchor.getBoundingClientRect();
        if (ar.width > 16 && ar.height > 16 && homeRect.width > 0 && homeRect.height > 0) {
          const cxCss = ar.left + ar.width * 0.5 - homeRect.left;
          const cyCss = ar.top + ar.height * 0.5 - homeRect.top;
          const radCss = Math.min(ar.width, ar.height) * 0.485;
          targetCx = cxCss * canvasScale;
          targetCy = bufH - cyCss * canvasScale;
          targetRadiusBuf = Math.max(44, radCss * canvasScale);
          hasAnchorGeom = true;
          if (!snappedInitial) {
            starCx = targetCx;
            starCy = targetCy;
            starRadiusBuf = targetRadiusBuf;
            snappedInitial = true;
          }
          return;
        }
      }
      if (!hasAnchorGeom) {
        targetCx = bufW * 0.5;
        targetCy = bufH * (1.0 - FALLBACK_STAR_Y);
        targetRadiusBuf = Math.min(bufW, bufH) * FALLBACK_RADIUS_SCALE;
        if (!snappedInitial) {
          starCx = targetCx;
          starCy = targetCy;
          starRadiusBuf = targetRadiusBuf;
        }
      }
    };

    const layout = () => {
      if (webglDead || disposed) return;
      const w = homeRoot.clientWidth;
      const h = homeRoot.clientHeight;
      if (w <= 0 || h <= 0) return;
      const area = w * h;
      const nextScale = area > MAX_PIXELS ? Math.sqrt(MAX_PIXELS / area) : 1;
      const W = Math.max(1, Math.round(w * nextScale));
      const H = Math.max(1, Math.round(h * nextScale));
      cssW = w;
      cssH = h;
      canvasScale = nextScale;
      bufW = W;
      bufH = H;
      const resized = !document.hidden ? applyBufferSize(W, H) : false;
      if (resized) bufferDirty = true;
      syncAnchorGeometry();
      if (!document.hidden && (resized || bufferDirty || isMotionReduced || paused)) {
        drawSingleFrame(0);
        lastPaint = performance.now();
      }
    };

    const drawSingleFrame = (dt) => {
      if (webglDead || disposed || !bgProg || !ptProg || bufW <= 0 || bufH <= 0) return;
      if (bgCanvas.width !== bufW || bgCanvas.height !== bufH || ptCanvas.width !== bufW || ptCanvas.height !== bufH) {
        applyBufferSize(bufW, bufH);
      }

      if (!isMotionReduced) {
        simTime += dt;
        const posK = Math.min(1, dt * 7.5);
        if (targetRadiusBuf > 0) {
          starCx += (targetCx - starCx) * posK;
          starCy += (targetCy - starCy) * posK;
          starRadiusBuf += (targetRadiusBuf - starRadiusBuf) * posK;
        }

        const pSmooth = 1 - Math.exp(-dt / 0.28);
        fx.smoothCssX += (fx.mouseCssX - fx.smoothCssX) * pSmooth;
        fx.smoothCssY += (fx.mouseCssY - fx.smoothCssY) * pSmooth;

        const lerpRate = Math.min(1, dt * 8.5);
        fx.mouseActive += (fx.mouseTarget - fx.mouseActive) * lerpRate;
        fx.starHover += (fx.starHoverTarget - fx.starHover) * lerpRate;
        fx.focusAmt += (fx.focusTarget - fx.focusAmt) * Math.min(1, dt * 5.0);

        // 100% clean star hide while portrait is visible; re-emerge smoothly at portrait exit >= 72%
        const hideStar = fx.portraitPlaying && fx.portraitExitFrac < 0.72;
        const dimTarget = hideStar ? 1.0 : (statsStageOpen && !statsCoreCss ? 0.65 : 0.0);
        const dimRate = dimTarget > fx.portraitDim ? 10.5 : 4.2;
        fx.portraitDim += (dimTarget - fx.portraitDim) * Math.min(1, dt * dimRate);
        if (dimTarget >= 1.0 && fx.portraitDim > 0.996) fx.portraitDim = 1.0;
        if (dimTarget <= 0.0 && fx.portraitDim < 0.004) fx.portraitDim = 0.0;

        const plumeTarget = (statsStageOpen && statsCoreCss) ? auraCfg.plumeStrength : 0.0;
        fx.plumeAmt += (plumeTarget - fx.plumeAmt) * Math.min(1, dt * 5.2);
        if (plumeTarget <= 0.0 && fx.plumeAmt < 0.003) fx.plumeAmt = 0.0;

        fx.velX *= Math.pow(0.04, dt);
        fx.velY *= Math.pow(0.04, dt);
        fx.pulseAge += dt;
      } else if (targetRadiusBuf > 0) {
        starCx = targetCx;
        starCy = targetCy;
        starRadiusBuf = targetRadiusBuf;
      }

      const W = bufW;
      const H = bufH;
      const starRadius = starRadiusBuf > 0 ? starRadiusBuf : Math.min(W, H) * FALLBACK_RADIUS_SCALE;
      const spreadRadius = Math.max(starRadius, Math.min(W, H) * 0.24);
      const cx = starCx || W * 0.5;
      const cy = starCy || H * (1.0 - FALLBACK_STAR_Y);

      const pal = getThemePalette();
      const mod = getModelAccent();

      // Pass 1 (z=0): Grain + dot matrix + 4-plume corona + rim spray + Gemini star
      glBg.disable(glBg.BLEND);
      glBg.useProgram(bgProg);
      glBg.bindVertexArray(bgVao);
      glBg.uniform2f(bgLoc.res, W, H);
      glBg.uniform2f(bgLoc.center, cx, cy);
      glBg.uniform1f(bgLoc.isLight, pal.isLight);
      glBg.uniform1f(bgLoc.hollow, HOLLOW);
      glBg.uniform1f(bgLoc.portraitDim, fx.portraitDim);
      glBg.uniform2f(bgLoc.mouse, fx.mouseX, fx.mouseY);
      glBg.uniform1f(bgLoc.mouseActive, fx.mouseActive);
      glBg.uniform1f(bgLoc.starHover, fx.starHover);
      glBg.uniform1f(bgLoc.focusAmt, fx.focusAmt);
      glBg.uniform1f(bgLoc.pulseAge, fx.pulseAge);
      glBg.uniform1f(bgLoc.pulseAmp, fx.pulseAmp);
      glBg.uniform3fv(bgLoc.bgBase, pal.bgBase);
      glBg.uniform3fv(bgLoc.bgEdge, pal.bgEdge);
      glBg.uniform3fv(bgLoc.bgAura, pal.bgAura);
      glBg.uniform3fv(bgLoc.starFloor, pal.starFloor);
      glBg.uniform3fv(bgLoc.colRim, pal.colRim);
      glBg.uniform3fv(bgLoc.colBright, pal.colBright);
      glBg.uniform3fv(bgLoc.colMid, pal.colMid);
      glBg.uniform3fv(bgLoc.colDeep, pal.colDeep);
      glBg.uniform3fv(bgLoc.colAccent, mod.colAccent);
      glBg.uniform3fv(bgLoc.colAccentAlt, mod.colAccentAlt);
      glBg.uniform3fv(bgLoc.dustCol, pal.dustCol);
      glBg.uniform1f(bgLoc.dotGridOn, dotGridOn ? 1.0 : 0.0);
      glBg.uniform1f(bgLoc.dotScale, canvasScale);
      glBg.uniform3fv(bgLoc.dotBaseCol, pal.dotBase);
      glBg.uniform3fv(bgLoc.dotGlowCol, pal.dotGlow);
      glBg.uniform1f(bgLoc.time, simTime);
      glBg.uniform1f(bgLoc.cell, CELL_SIZE);
      glBg.uniform1f(bgLoc.radius, starRadius);
      glBg.uniform1ui(bgLoc.seed, BASE_SEED >>> 0);
      glBg.uniform1i(bgLoc.useSdfTex, useSdfTex);
      glBg.uniform1f(bgLoc.plumeAmt, fx.plumeAmt);
      glBg.uniform4f(bgLoc.plumeBoosts, plumeBoosts[0], plumeBoosts[1], plumeBoosts[2], plumeBoosts[3]);
      glBg.uniform3fv(bgLoc.plumeCols, plumeCols);
      glBg.uniform1f(bgLoc.dispersalRadius, auraCfg.dispersalRadius);
      glBg.uniform1f(bgLoc.irregularity, auraCfg.irregularity);
      glBg.uniform1f(bgLoc.armSharpness, auraCfg.armSharpness);
      glBg.uniform1f(bgLoc.falloffCurve, auraCfg.falloffCurve);
      glBg.uniform1f(bgLoc.edgeNoise, auraCfg.edgeNoise);
      glBg.uniform1f(bgLoc.spiralTwist, auraCfg.spiralTwist);
      glBg.uniform1f(bgLoc.dustPx, auraCfg.dustPx * canvasScale);
      glBg.uniform1f(bgLoc.dustStrength, auraCfg.dustStrength);
      glBg.uniform1f(bgLoc.coreGlow, auraCfg.coreGlow);
      glBg.uniform1f(bgLoc.swirlSpeed, auraCfg.swirlSpeed);
      glBg.uniform1f(bgLoc.radialDrift, auraCfg.radialDrift * canvasScale);
      glBg.uniform1f(bgLoc.hoverGlow, auraCfg.hoverGlow);
      glBg.uniform1f(bgLoc.deepBg, auraCfg.deepBg);
      if (useSdfTex === 1 && sdfTex) {
        glBg.activeTexture(glBg.TEXTURE0);
        glBg.bindTexture(glBg.TEXTURE_2D, sdfTex);
      }
      glBg.drawArrays(glBg.TRIANGLES, 0, 3);

      // Pass 2 (z=2): 7,200 chaotic cosmic star-spray particles
      glPt.clearColor(0, 0, 0, 0);
      glPt.clear(glPt.COLOR_BUFFER_BIT);
      if (auraCfg.starParticles && fx.portraitDim < 0.995) {
        glPt.enable(glPt.BLEND);
        glPt.blendFunc(glPt.ONE, glPt.ONE_MINUS_SRC_ALPHA);
        glPt.useProgram(ptProg);
        glPt.bindVertexArray(ptVao);
        glPt.uniform2f(ptLoc.res, W, H);
        glPt.uniform2f(ptLoc.center, cx, cy);
        glPt.uniform1f(ptLoc.time, simTime);
        glPt.uniform1f(ptLoc.cell, CELL_SIZE);
        glPt.uniform1f(ptLoc.radius, starRadius);
        glPt.uniform1f(ptLoc.spreadRadius, spreadRadius);
        glPt.uniform1f(ptLoc.portraitDim, fx.portraitDim);
        glPt.uniform1f(ptLoc.isLight, pal.isLight);
        glPt.uniform2f(ptLoc.mouse, fx.mouseX, fx.mouseY);
        glPt.uniform2f(ptLoc.mouseVel, fx.velX, fx.velY);
        glPt.uniform1f(ptLoc.mouseActive, fx.mouseActive);
        glPt.uniform1f(ptLoc.pulseAge, fx.pulseAge);
        glPt.uniform1f(ptLoc.pulseAmp, fx.pulseAmp);
        glPt.uniform3fv(ptLoc.ptBirthA, pal.ptBirthA);
        glPt.uniform3fv(ptLoc.ptBirthB, pal.ptBirthB);
        glPt.uniform3fv(ptLoc.ptMid, pal.ptMid);
        glPt.uniform3fv(ptLoc.ptTail, pal.ptTail);
        glPt.uniform3fv(ptLoc.colAccent, mod.colAccent);
        glPt.uniform3fv(ptLoc.colAccentAlt, mod.colAccentAlt);
        glPt.drawArrays(glPt.POINTS, 0, PARTICLE_COUNT);
      }

      drawnOnce = true;
      bufferDirty = false;
    };

    const frame = (now) => {
      rafId = 0;
      if (disposed || paused || document.hidden || webglDead) return;
      if (isMotionReduced) {
        if (!drawnOnce || bufferDirty) drawSingleFrame(0);
        return;
      }
      if (!bufferDirty && lastPaint > 0 && now - lastPaint < ACTIVE_FRAME_MS) {
        rafId = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) * 0.001));
      lastNow = now;
      lastPaint = now;
      drawSingleFrame(dt);
      rafId = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (disposed || paused || document.hidden || webglDead) return;
      if (isMotionReduced) {
        drawSingleFrame(0);
        return;
      }
      if (rafId) return;
      lastNow = performance.now();
      lastPaint = 0;
      rafId = requestAnimationFrame(frame);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const triggerPulse = (strength = 0.72) => {
      if (disposed || webglDead || isMotionReduced) return;
      fx.pulseAge = 0;
      fx.pulseAmp = Math.max(fx.pulseAmp * 0.4, strength);
    };

    const hitTestStar = (clientX, clientY) => {
      if (bufW <= 0 || bufH <= 0) return false;
      const rect = cachedRect || homeRoot.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      if (localX < 0 || localY < 0 || localX > rect.width || localY > rect.height) return false;
      const starRadius = starRadiusBuf > 0 ? starRadiusBuf : Math.min(bufW, bufH) * FALLBACK_RADIUS_SCALE;
      if (starRadius <= 1) return false;
      const cx = starCx || bufW * 0.5;
      const cy = starCy || bufH * (1.0 - FALLBACK_STAR_Y);
      const gx = localX * canvasScale;
      const gy = bufH - localY * canvasScale;
      const rx = Math.abs(gx - cx) / starRadius;
      const ry = Math.abs(gy - cy) / starRadius;
      return starSDFJS(rx, ry) <= 0.05;
    };

    let lastPtrX = null;
    let lastPtrY = null;

    const updatePointer = (clientX, clientY, allowHover) => {
      const rect = cachedRect || homeRoot.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const gx = localX * canvasScale;
      const gy = bufH - localY * canvasScale;
      if (lastPtrX !== null) {
        const dvx = (gx - lastPtrX) * 1.4;
        const dvy = (gy - lastPtrY) * 1.4;
        fx.velX = Math.max(-55, Math.min(55, fx.velX * 0.65 + dvx * 0.35));
        fx.velY = Math.max(-55, Math.min(55, fx.velY * 0.65 + dvy * 0.35));
      }
      lastPtrX = gx;
      lastPtrY = gy;
      fx.mouseX = gx;
      fx.mouseY = gy;
      fx.mouseCssX = localX;
      fx.mouseCssY = localY;
      fx.mouseTarget = 1;

      const overStar = Boolean(allowHover && hitTestStar(clientX, clientY));
      fx.starHoverTarget = overStar ? 1 : 0;
      return overStar;
    };

    const clearPointer = () => {
      fx.mouseTarget = 0;
      fx.starHoverTarget = 0;
      lastPtrX = null;
      lastPtrY = null;
    };

    const setFocus = (focused) => {
      fx.focusTarget = focused ? 1 : 0;
    };

    const setPortraitActive = (active) => {
      fx.portraitPlaying = Boolean(active);
      if (!active) fx.portraitExitFrac = 0;
    };

    const setPortraitExitFrac = (f) => {
      fx.portraitExitFrac = clamp01(f);
    };

    const setStatsStage = (open, coreGeom = null) => {
      statsStageOpen = Boolean(open);
      statsCoreCss = open && coreGeom ? coreGeom : null;
      syncAnchorGeometry();
      if ((paused || isMotionReduced) && !document.hidden) drawSingleFrame(0);
    };

    const setPlumeTelemetry = (angles4, boosts4, cols12) => {
      if (angles4 && angles4.length >= 4) plumeAngles.set(angles4);
      if (boosts4 && boosts4.length >= 4) plumeBoosts.set(boosts4);
      if (cols12 && cols12.length >= 12) plumeCols.set(cols12);
    };

    const getLiveStarCss = () => {
      const inv = canvasScale > 0 ? 1 / canvasScale : 1;
      return {
        cx: starCx * inv,
        cy: (bufH - starCy) * inv,
        r: starRadiusBuf * inv,
      };
    };

    const getLivePointerCss = () => ({
      x: fx.mouseCssX,
      y: fx.mouseCssY,
      smoothX: fx.smoothCssX,
      smoothY: fx.smoothCssY,
      active: fx.mouseActive,
      w: cssW,
      h: cssH,
    });

    const setHidden = (sleeping, releaseVram = document.hidden) => {
      paused = Boolean(sleeping || document.hidden);
      if (paused) {
        stopLoop();
        if (releaseVram) releaseBackingStore();
      } else {
        const resized = bufW > 0 && bufH > 0 ? applyBufferSize(bufW, bufH) : false;
        if (resized) bufferDirty = true;
        syncAnchorGeometry();
        lastNow = performance.now();
        lastPaint = 0;
        if (!document.hidden && (resized || bufferDirty || isMotionReduced)) {
          drawSingleFrame(0);
          lastPaint = lastNow;
        }
        if (!isMotionReduced) wake();
      }
    };

    const onContextLost = (e) => {
      e.preventDefault();
      stopLoop();
    };
    const onContextRestored = () => {
      if (disposed) return;
      deleteGlResources();
      webglDead = false;
      buildGlResources();
      paletteCache = null;
      modelCache = null;
      layout();
      if (!paused) wake();
      else if (!document.hidden) drawSingleFrame(0);
    };

    bgCanvas.addEventListener('webglcontextlost', onContextLost);
    ptCanvas.addEventListener('webglcontextlost', onContextLost);
    bgCanvas.addEventListener('webglcontextrestored', onContextRestored);
    ptCanvas.addEventListener('webglcontextrestored', onContextRestored);

    let modelObs = null;
    let watchedTrigger = null;
    const bindModelObserver = () => {
      const trigger = homeRoot.querySelector('[data-testid="model-selector-trigger"]');
      if (trigger === watchedTrigger) return;
      modelObs?.disconnect();
      modelObs = null;
      watchedTrigger = trigger;
      if (trigger && typeof MutationObserver === 'function') {
        modelObs = new MutationObserver(() => {
          modelCache = null;
          readModelAccent();
          if ((paused || isMotionReduced) && !document.hidden) drawSingleFrame(0);
        });
        modelObs.observe(trigger, {
          attributes: true,
          attributeFilter: ['data-hakiaura-model-tone', 'data-hakiaura-orchestrator', 'data-model-label'],
        });
      }
      modelCache = null;
      readModelAccent();
    };

    if (!webglDead) {
      buildGlResources();
      bindModelObserver();
      layout();
      if (!paused && !isMotionReduced) {
        wake();
      } else if (!document.hidden && !drawnOnce) {
        drawSingleFrame(0);
      }
    }

    return {
      layout,
      syncAnchorGeometry,
      updatePointer,
      clearPointer,
      hitTestStar,
      setFocus,
      setPortraitActive,
      setPortraitExitFrac,
      setStatsStage,
      setPlumeTelemetry,
      getLiveStarCss,
      getLivePointerCss,
      triggerPulse,
      setHidden,
      syncModel: bindModelObserver,
      onMotionPrefChange() {
        if (disposed || webglDead) return;
        if (isMotionReduced) {
          stopLoop();
          if (!document.hidden) drawSingleFrame(0);
        } else if (!paused) {
          wake();
        }
      },
      refreshTheme() {
        if (disposed || webglDead) return;
        paletteCache = null;
        modelCache = null;
        readModelAccent();
        if (!document.hidden && bufW > 0 && bufH > 0) drawSingleFrame(0);
      },
      setDotGridEnabled(enabled) {
        const next = Boolean(enabled);
        if (next === dotGridOn) return;
        dotGridOn = next;
        bufferDirty = true;
        if (!disposed && !webglDead && !document.hidden && bufW > 0 && bufH > 0) drawSingleFrame(0);
      },
      refreshAuraConfig(nextCfg) {
        auraCfg = nextCfg || resolveAuraConfig(auraState);
        bufferDirty = true;
        if (!disposed && !webglDead && !document.hidden && bufW > 0 && bufH > 0) drawSingleFrame(0);
      },
      getStatus: () => ({
        webgl2: !webglDead,
        useSdfTex: Boolean(useSdfTex),
        cellSize: CELL_SIZE,
        concavity: CONCAVITY,
        particles: PARTICLE_COUNT,
        starRadius: Math.round(starRadiusBuf),
        starCx: Math.round(starCx),
        starCy: Math.round(starCy),
        width: cssW,
        height: cssH,
        paused,
      }),
      dispose() {
        disposed = true;
        stopLoop();
        modelObs?.disconnect();
        modelObs = null;
        watchedTrigger = null;
        bgCanvas.removeEventListener('webglcontextlost', onContextLost);
        ptCanvas.removeEventListener('webglcontextlost', onContextLost);
        bgCanvas.removeEventListener('webglcontextrestored', onContextRestored);
        ptCanvas.removeEventListener('webglcontextrestored', onContextRestored);
        deleteGlResources();
        try { glBg?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
        try { glPt?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
        releaseBackingStore();
        bgCanvas.remove();
        ptCanvas.remove();
      },
    };
  };

  // ============================================================
  // Editorial Home Hero (Upper Star Anchor + Dual-Rule Eyebrow + Quote)
  // ============================================================
  const createHomeHero = (homeRoot, onAnchorMounted) => {
    let greetingEl = null;
    let heroEl = null;
    let anchorEl = null;
    let quoteEl = null;
    let quoteSizerEl = null;
    let quoteTextEl = null;
    let caretEl = null;
    let authorEl = null;
    let starHintEl = null;
    let eggBadgeEl = null;
    let revealTimer = 0;
    let typeTimer = 0;
    let holdTimer = 0;
    let clearTimer = 0;
    let currentQuote = pickNextQuote();
    let typedChars = [];
    let typedIndex = 0;
    let phase = 'idle';
    let holdStartedAt = 0;
    let holdRemainingMs = HERO_HOLD_MS;
    let stageActive = false;
    let eggActive = false;
    let heroPaused = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    let disposed = false;

    const PAUSE_PUNCT_RE = /^[，。！？；：、—.,!?;:…]$/;

    const clearTypeTimers = () => {
      if (typeTimer) { clearTimeout(typeTimer); typeTimer = 0; }
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      if (clearTimer) { clearTimeout(clearTimer); clearTimer = 0; }
    };

    const formatFullQuote = (q) => `“${q.text}”`;
    const setCaretTyping = (isTyping) => {
      if (caretEl) caretEl.setAttribute('data-typing', isTyping ? '1' : '0');
    };
    const setAuthorVisible = (visible) => {
      if (authorEl) authorEl.setAttribute('data-revealed', visible ? '1' : '0');
    };

    const canAnimateNow = () =>
      !disposed &&
      !heroPaused &&
      !stageActive &&
      !document.hidden &&
      Boolean(heroEl && heroEl.isConnected);

    const scheduleHoldTimer = (ms) => {
      if (holdTimer) clearTimeout(holdTimer);
      phase = 'holding';
      holdRemainingMs = Math.max(1000, ms);
      if (!canAnimateNow()) return;
      holdStartedAt = Date.now();
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        if (!canAnimateNow()) return;
        if (Hakiaura.homeStats?.isOpen?.()) {
          scheduleHoldTimer(4000);
          return;
        }
        rotateToNextQuote();
      }, holdRemainingMs);
    };

    const finishTypingCurrent = () => {
      if (!quoteTextEl || !authorEl) return;
      quoteTextEl.textContent = formatFullQuote(currentQuote);
      typedIndex = typedChars.length;
      setCaretTyping(false);
      setAuthorVisible(true);
      scheduleHoldTimer(HERO_HOLD_MS);
    };

    const stepTypeNext = () => {
      typeTimer = 0;
      if (!canAnimateNow() || !quoteTextEl) return;
      if (typedIndex >= typedChars.length) {
        finishTypingCurrent();
        return;
      }
      phase = 'typing';
      setCaretTyping(true);
      const ch = typedChars[typedIndex];
      typedIndex += 1;
      quoteTextEl.textContent = typedChars.slice(0, typedIndex).join('');

      if (typedIndex >= typedChars.length) {
        typeTimer = setTimeout(() => {
          typeTimer = 0;
          if (!disposed) finishTypingCurrent();
        }, 120);
        return;
      }

      const isAscii = ch.charCodeAt(0) < 128;
      let delay = isAscii ? 26 + Math.floor(Math.random() * 18) : 44 + Math.floor(Math.random() * 24);
      if (PAUSE_PUNCT_RE.test(ch)) delay += 115;
      typeTimer = setTimeout(stepTypeNext, delay);
    };

    const startTypingQuote = (quoteObj, { immediate = false } = {}) => {
      clearTypeTimers();
      currentQuote = quoteObj;
      const full = formatFullQuote(currentQuote);
      typedChars = Array.from(full);
      typedIndex = 0;
      holdRemainingMs = HERO_HOLD_MS;

      if (quoteSizerEl) quoteSizerEl.textContent = full;
      if (authorEl) authorEl.textContent = `— ${currentQuote.author}`;
      if (quoteEl) quoteEl.removeAttribute('data-clearing');

      if (immediate || isMotionReduced) {
        finishTypingCurrent();
        return;
      }

      if (quoteTextEl) quoteTextEl.textContent = '';
      setAuthorVisible(false);
      setCaretTyping(false);
      phase = 'preblink';

      if (!canAnimateNow()) return;
      typeTimer = setTimeout(() => {
        typeTimer = 0;
        if (canAnimateNow()) stepTypeNext();
      }, HERO_PRE_BLINK_MS);
    };

    const rotateToNextQuote = () => {
      clearTypeTimers();
      phase = 'clearing';
      setAuthorVisible(false);
      if (quoteEl) quoteEl.setAttribute('data-clearing', '1');
      clearTimer = setTimeout(() => {
        clearTimer = 0;
        if (disposed) return;
        startTypingQuote(pickNextQuote());
      }, HERO_CLEAR_MS);
    };

    const setPaused = (nextPaused) => {
      const val = Boolean(nextPaused);
      if (val === heroPaused) return;
      heroPaused = val;
      if (val) {
        if (phase === 'holding' && holdStartedAt > 0) {
          holdRemainingMs = Math.max(1000, holdRemainingMs - (Date.now() - holdStartedAt));
          holdStartedAt = 0;
        }
        clearTypeTimers();
        return;
      }
      if (!canAnimateNow()) return;
      if (phase === 'holding') scheduleHoldTimer(holdRemainingMs);
      else if (phase === 'typing') stepTypeNext();
      else if (phase === 'preblink') {
        typeTimer = setTimeout(() => {
          typeTimer = 0;
          if (canAnimateNow()) stepTypeNext();
        }, 220);
      } else if (phase === 'clearing') {
        startTypingQuote(pickNextQuote());
      }
    };

    const buildHeroDom = () => {
      const hero = document.createElement('div');
      hero.className = 'hakiaura-home-hero';
      hero.setAttribute('data-hakiaura-own', '1');
      hero.setAttribute('data-stage-active', stageActive ? '1' : '0');
      hero.setAttribute('data-egg-active', eggActive ? '1' : '0');

      const starAnchor = document.createElement('div');
      starAnchor.className = 'hakiaura-home-star-anchor';
      starAnchor.setAttribute('aria-hidden', 'true');

      const main = document.createElement('div');
      main.className = 'hakiaura-home-hero-main';

      // Approved dual-rule eyebrow (─── HAKIAURA ───)
      const eyebrow = document.createElement('span');
      eyebrow.className = 'hakiaura-home-hero-eyebrow';
      const ruleL = document.createElement('span');
      ruleL.className = 'hakiaura-home-eyebrow-rule';
      ruleL.setAttribute('aria-hidden', 'true');
      const eyeText = document.createElement('span');
      eyeText.textContent = 'HAKIAURA';
      const ruleR = document.createElement('span');
      ruleR.className = 'hakiaura-home-eyebrow-rule is-right';
      ruleR.setAttribute('aria-hidden', 'true');
      eyebrow.append(ruleL, eyeText, ruleR);

      const quote = document.createElement('blockquote');
      quote.className = 'hakiaura-home-hero-quote';

      const sizer = document.createElement('span');
      sizer.className = 'hakiaura-home-hero-quote-sizer';
      sizer.setAttribute('aria-hidden', 'true');

      const live = document.createElement('span');
      live.className = 'hakiaura-home-hero-quote-live';

      const textSpan = document.createElement('span');
      textSpan.className = 'hakiaura-home-hero-quote-text';

      const caret = document.createElement('span');
      caret.className = 'hakiaura-home-hero-caret';
      caret.setAttribute('aria-hidden', 'true');
      caret.setAttribute('data-typing', '0');

      live.append(textSpan, caret);
      quote.append(sizer, live);

      const author = document.createElement('span');
      author.className = 'hakiaura-home-hero-author';
      author.setAttribute('data-revealed', '0');

      const starHint = document.createElement('span');
      starHint.className = 'hakiaura-home-star-hint';
      starHint.setAttribute('aria-hidden', 'true');
      starHint.textContent = t('home.starHint');

      main.append(eyebrow, quote, author, starHint);

      const eggBadge = document.createElement('div');
      eggBadge.className = 'hakiaura-home-hero-egg-badge';
      eggBadge.setAttribute('aria-hidden', 'true');
      eggBadge.textContent = t('home.eggBadge');

      hero.append(starAnchor, main, eggBadge);

      anchorEl = starAnchor;
      quoteEl = quote;
      quoteSizerEl = sizer;
      quoteTextEl = textSpan;
      caretEl = caret;
      authorEl = author;
      starHintEl = starHint;
      eggBadgeEl = eggBadge;
      return hero;
    };

    const clearStageLayoutTags = () => {
      homeRoot.querySelectorAll('[data-hakiaura-home-greeting-wrap]').forEach((el) => el.removeAttribute('data-hakiaura-home-greeting-wrap'));
      homeRoot.querySelectorAll('[data-hakiaura-home-composer-wrap]').forEach((el) => el.removeAttribute('data-hakiaura-home-composer-wrap'));
    };

    const syncStageLayoutTags = (target) => {
      for (let cur = target?.parentElement; cur && cur !== homeRoot; cur = cur.parentElement) {
        if (!cur.classList.contains('hakiaura-home-hero') && cur.getAttribute('data-hakiaura-home-greeting-wrap') !== '1') {
          cur.setAttribute('data-hakiaura-home-greeting-wrap', '1');
        }
      }
      const composer = homeRoot.querySelector('.surface-composer-card, #antigravity\\.agentSidePanelInputBox');
      if (composer) {
        for (let cur = composer.parentElement; cur && cur !== homeRoot; cur = cur.parentElement) {
          if (cur.hasAttribute('data-hakiaura-home-greeting-wrap')) break;
          if (cur.getAttribute('data-hakiaura-home-composer-wrap') !== '1') {
            cur.setAttribute('data-hakiaura-home-composer-wrap', '1');
          }
        }
      }
    };

    const detach = () => {
      clearTypeTimers();
      if (revealTimer) { clearTimeout(revealTimer); revealTimer = 0; }
      clearStageLayoutTags();
      heroEl?.remove();
      greetingEl?.removeAttribute(HERO_ATTR);
      heroEl = null;
      anchorEl = null;
      greetingEl = null;
      quoteEl = null;
      quoteSizerEl = null;
      quoteTextEl = null;
      caretEl = null;
      authorEl = null;
      starHintEl = null;
      eggBadgeEl = null;
    };

    const sync = () => {
      if (disposed) return;
      const target = homeRoot.querySelector('[data-testid="home-greeting"]');
      if (!target || !target.isConnected) {
        detach();
        return;
      }
      if (greetingEl !== target || !heroEl || !heroEl.isConnected || heroEl.parentElement !== target) {
        detach();
        greetingEl = target;
        greetingEl.setAttribute(HERO_ATTR, '1');
        heroEl = buildHeroDom();
        greetingEl.appendChild(heroEl);
        syncStageLayoutTags(target);
        startTypingQuote(currentQuote);
        if (typeof onAnchorMounted === 'function') onAnchorMounted();
      } else {
        syncStageLayoutTags(target);
      }
    };

    const refreshLocale = () => {
      if (starHintEl) starHintEl.textContent = t('home.starHint');
      if (eggBadgeEl) eggBadgeEl.textContent = t('home.eggBadge');
      if (!heroEl) return;
      if (stageActive) {
        currentQuote = pickNextQuote();
        return;
      }
      startTypingQuote(pickNextQuote());
    };

    const setStageActive = (playing, meta) => {
      if (disposed) return;
      if (revealTimer) { clearTimeout(revealTimer); revealTimer = 0; }
      if (playing) {
        Hakiaura.homeStats?.close?.();
        clearTypeTimers();
        stageActive = true;
        eggActive = Boolean(meta?.goldenBoost);
        homeRoot.setAttribute('data-hakiaura-stage-active', '1');
        if (heroEl) {
          heroEl.setAttribute('data-stage-active', '1');
          heroEl.setAttribute('data-egg-active', eggActive ? '1' : '0');
        }
        return;
      }

      const next = pickNextQuote();
      currentQuote = next;
      if (quoteSizerEl) quoteSizerEl.textContent = formatFullQuote(next);
      if (quoteTextEl) quoteTextEl.textContent = '';
      if (authorEl) {
        authorEl.textContent = `— ${next.author}`;
        authorEl.setAttribute('data-revealed', '0');
      }
      revealTimer = setTimeout(() => {
        revealTimer = 0;
        if (disposed) return;
        stageActive = false;
        eggActive = false;
        homeRoot.removeAttribute('data-hakiaura-stage-active');
        if (heroEl) {
          heroEl.setAttribute('data-stage-active', '0');
          heroEl.setAttribute('data-egg-active', '0');
        }
        startTypingQuote(next);
        if (typeof onAnchorMounted === 'function') onAnchorMounted();
      }, 160);
    };

    sync();

    return {
      sync,
      getStarAnchor: () => anchorEl,
      setStageActive,
      setPaused,
      refreshLocale,
      getStatus: () => ({
        heroMounted: Boolean(heroEl && heroEl.isConnected),
        quote: currentQuote,
        phase,
        stageActive,
        eggActive,
      }),
      dispose() {
        disposed = true;
        detach();
      },
    };
  };

  // ============================================================
  // Lifecycle & Home Interactions
  // ============================================================
  let mounted = null;

  const INTERACTIVE_UI_SEL =
    'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="menu"], [role="listbox"], [role="dialog"], .surface-composer-card, .hakiaura-mascot, .hakiaura-mascot-menu, .hakiaura-ps-drawer, .hakiaura-ps-backdrop, .hakiaura-settings-drawer, .hakiaura-settings-backdrop, .hakiaura-dcard, .hakiaura-stats-nav-pill, .hakiaura-stats-empty, .hakiaura-aura-tuner, .hakiaura-ctx-menu';

  const isInteractiveTarget = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest(INTERACTIVE_UI_SEL));
  };

  const isComposerTarget = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest('.surface-composer-card, #antigravity\\.agentSidePanelInputBox, [data-lexical-editor="true"]'));
  };

  const unmountHomeStage = () => {
    if (!mounted) return;
    try {
      const { homeRoot } = mounted;
      homeRoot.removeEventListener('pointerenter', mounted.onPointerEnter);
      homeRoot.removeEventListener('pointermove', mounted.onPointerMove);
      homeRoot.removeEventListener('pointerleave', mounted.onPointerLeave);
      homeRoot.removeEventListener('pointerdown', mounted.onPointerDown);
      homeRoot.removeEventListener('click', mounted.onClick);
      homeRoot.removeEventListener('focusin', mounted.onFocusIn);
      homeRoot.removeEventListener('focusout', mounted.onFocusOut);
      homeRoot.removeEventListener('input', mounted.onInput, true);
      homeRoot.removeEventListener('keydown', mounted.onKeyDown, true);
      mounted.ro?.disconnect();
      mounted.hero.dispose();
      mounted.hakimi.dispose();
      mounted.stage.dispose();
      mounted.stageEl.remove();
      homeRoot.removeAttribute(STAGE_ATTR);
      homeRoot.removeAttribute(STAR_HOVER_ATTR);
      homeRoot.removeAttribute('data-hakiaura-stage-active');
    } catch {}
    mounted = null;
  };

  const mountHomeStage = (homeRoot) => {
    const stageEl = document.createElement('div');
    stageEl.className = STAGE_CLASS;
    stageEl.setAttribute('data-hakiaura-own', '1');
    stageEl.setAttribute('aria-hidden', 'true');
    homeRoot.setAttribute(STAGE_ATTR, '1');
    homeRoot.prepend(stageEl);

    let hero = null;
    let stage = null;

    const hakimi = createHakimiLayer(
      homeRoot,
      (playing, meta) => {
        stage?.setPortraitActive(playing);
        hero?.setStageActive(playing, meta);
        if (!playing) {
          stage?.triggerPulse(0.55);
        }
      },
      (exitFrac) => {
        stage?.setPortraitExitFrac(exitFrac);
      },
    );

    hero = createHomeHero(homeRoot, () => {
      requestAnimationFrame(() => stage?.syncAnchorGeometry());
    });

    stage = createStarStage(homeRoot, stageEl, () => hero?.getStarAnchor?.() || null);
    requestAnimationFrame(() => stage.syncAnchorGeometry());

    let lastStarHover = false;
    let downX = 0;
    let downY = 0;
    let downValid = false;
    let downInStar = false;
    let lastTypePulseAt = 0;

    const setStarHoverAttr = (val) => {
      if (val === lastStarHover) return;
      lastStarHover = val;
      if (val) homeRoot.setAttribute(STAR_HOVER_ATTR, '1');
      else homeRoot.removeAttribute(STAR_HOVER_ATTR);
    };

    const statsCanTrigger = () => Boolean(Hakiaura.getPref('homeStatsCard', true));

    const onPointerEnter = () => {
      stage.syncAnchorGeometry();
    };

    const onPointerMove = (ev) => {
      const rect = homeRoot.getBoundingClientRect();
      if (hakimi.isPlaying()) {
        hakimi.updatePointer(ev.clientX - rect.left, ev.clientY - rect.top);
      }
      const allowHover = statsCanTrigger() && !hakimi.isPlaying() && !isInteractiveTarget(ev.target);
      const overStar = stage.updatePointer(ev.clientX, ev.clientY, allowHover);
      setStarHoverAttr(overStar);
    };

    const onPointerLeave = () => {
      stage.clearPointer();
      hakimi.clearPointer();
      setStarHoverAttr(false);
    };

    const onPointerDown = (ev) => {
      if (ev.button !== 0 || isInteractiveTarget(ev.target)) {
        downValid = false;
        downInStar = false;
        return;
      }
      downX = ev.clientX;
      downY = ev.clientY;
      downValid = true;
      downInStar = !hakimi.isPlaying() && stage.hitTestStar(ev.clientX, ev.clientY);
    };

    const onClick = (ev) => {
      if (!downValid) return;
      const wasInStar = downInStar;
      downValid = false;
      downInStar = false;

      if (isInteractiveTarget(ev.target)) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 8) return;

      // Clicking star toggles Orbital Stats stage (open when closed, close when open)
      if (wasInStar && stage.hitTestStar(ev.clientX, ev.clientY)) {
        if (statsCanTrigger()) {
          stage.triggerPulse(1.0);
          setStarHoverAttr(false);
          if (Hakiaura.homeStats?.isOpen?.()) Hakiaura.homeStats.close();
          else Hakiaura.homeStats?.open?.();
        }
        return;
      }

      if (Hakiaura.homeStats?.isOpen?.()) {
        Hakiaura.homeStats.close();
        return;
      }

      if (hakimi.isPlaying()) {
        hakimi.stop();
        return;
      }

      // Blank-space click outside the star hides star/particles/quote and plays GPU ASCII Hakimi
      if (!isMotionReduced) {
        setStarHoverAttr(false);
        stage.triggerPulse(0.85);
        hakimi.play();
      }
    };

    const onFocusIn = (ev) => {
      if (isComposerTarget(ev.target)) stage.setFocus(true);
    };

    const onFocusOut = (ev) => {
      if (!isComposerTarget(ev.relatedTarget)) stage.setFocus(false);
    };

    const onInput = (ev) => {
      if (!isComposerTarget(ev.target)) return;
      const now = performance.now();
      if (now - lastTypePulseAt < TYPE_PULSE_THROTTLE_MS) return;
      lastTypePulseAt = now;
      stage.triggerPulse(0.50);
    };

    const onKeyDown = (ev) => {
      if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
      if (!isComposerTarget(ev.target)) return;
      stage.triggerPulse(1.25);
    };

    homeRoot.addEventListener('pointerenter', onPointerEnter, { passive: true });
    homeRoot.addEventListener('pointermove', onPointerMove, { passive: true });
    homeRoot.addEventListener('pointerleave', onPointerLeave, { passive: true });
    homeRoot.addEventListener('pointerdown', onPointerDown, { passive: true });
    homeRoot.addEventListener('click', onClick);
    homeRoot.addEventListener('focusin', onFocusIn, { passive: true });
    homeRoot.addEventListener('focusout', onFocusOut, { passive: true });
    homeRoot.addEventListener('input', onInput, true);
    homeRoot.addEventListener('keydown', onKeyDown, true);

    let ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => {
        stage.layout();
        hakimi.layout();
      });
      ro.observe(homeRoot);
    }

    return {
      homeRoot,
      stageEl,
      stage,
      hakimi,
      hero,
      ro,
      onPointerEnter,
      onPointerMove,
      onPointerLeave,
      onPointerDown,
      onClick,
      onFocusIn,
      onFocusOut,
      onInput,
      onKeyDown,
    };
  };

  const syncHomeStage = () => {
    if (Hakiaura.destroyed) return;
    const homeRoot = document.querySelector('.agy-home');
    if (!homeRoot || !homeRoot.isConnected) {
      unmountHomeStage();
      return;
    }
    if (mounted && (mounted.homeRoot !== homeRoot || !mounted.stageEl.isConnected)) {
      unmountHomeStage();
    }
    if (!mounted) {
      mounted = mountHomeStage(homeRoot);
    } else {
      mounted.hero.sync();
      mounted.stage.syncAnchorGeometry();
      mounted.stage.syncModel();
    }
  };

  const onSleepChange = (sleeping) => {
    if (!mounted) return;
    mounted.stage.setHidden(sleeping, Boolean(document.hidden));
    mounted.hakimi.setHidden(sleeping);
    mounted.hero.setPaused(sleeping || document.hidden);
  };

  const onVisibilityChange = () => {
    if (!mounted) return;
    const sleeping = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    mounted.stage.setHidden(sleeping, Boolean(document.hidden));
    mounted.hakimi.setHidden(sleeping);
    mounted.hero.setPaused(sleeping);
  };

  // Bridge for 62-home-stats.js Orbital Stage synchronization
  Hakiaura.homeStageBridge = {
    setStatsStage: (open, coreGeom) => mounted?.stage.setStatsStage(open, coreGeom),
    setPlumeTelemetry: (angles4, boosts4, cols12) => mounted?.stage.setPlumeTelemetry(angles4, boosts4, cols12),
    getLiveStarCss: () => mounted?.stage.getLiveStarCss() || null,
    getLivePointerCss: () => mounted?.stage.getLivePointerCss() || null,
    triggerPulse: (strength = 0.9) => mounted?.stage.triggerPulse(strength),
  };

  globalThis.__hakiauraHomeStage = {
    isMounted: () => Boolean(mounted),
    triggerPulse: (strength = 0.9) => mounted?.stage.triggerPulse(strength),
    triggerHakimi: (mode, assetId) => (mounted ? mounted.hakimi.play(mode, assetId) : false),
    getState: () =>
      mounted
        ? {
            mounted: true,
            stage: mounted.stage.getStatus(),
            hakimi: mounted.hakimi.getStatus(),
            hero: mounted.hero.getStatus(),
          }
        : { mounted: false, quotePoolSize: getHomeQuotePoolSize() },
    smokeTestOffscreen: () => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      let bgOk = false;
      let ptOk = false;
      let prOk = false;
      if (gl) {
        try { const p1 = createProgram(gl, FULL_VS, BG_FS); bgOk = Boolean(p1); gl.deleteProgram(p1); } catch {}
        try { const p2 = createProgram(gl, PT_VS, PT_FS); ptOk = Boolean(p2); gl.deleteProgram(p2); } catch {}
        try { const p3 = createProgram(gl, FULL_VS, PORTRAIT_FS); prOk = Boolean(p3); gl.deleteProgram(p3); } catch {}
        try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
      }
      return {
        webgl2: Boolean(gl),
        bgOk,
        ptOk,
        prOk,
        sdfSamples: getBakedSdfHalf().length,
        particles: PARTICLE_COUNT,
      };
    },
  };

  const unsubscribeTheme = Hakiaura.onThemeChange(() => {
    if (!mounted) return;
    mounted.stage.refreshTheme();
    mounted.hakimi.refreshTheme();
  });
  const unsubscribeDotGrid = Hakiaura.onPrefChange('dotGrid', (val) => {
    if (!mounted) return;
    mounted.stage.setDotGridEnabled?.(Boolean(val));
  });
  const unsubscribeHomeAura = homeAuraApi.onChange((resolved) => {
    if (!mounted) return;
    mounted.stage.refreshAuraConfig?.(resolved);
  });
  const unsubscribeLocale = I18n?.onLocaleChange?.(() => {
    if (!mounted) return;
    mounted.hero.refreshLocale?.();
  }) || null;

  const unsubscribeSleep = Hakiaura.onSleepChange(onSleepChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
  Hakiaura.subscribeSync(syncHomeStage);
  Hakiaura.registerCleanup(() => {
    try { reducedMql?.removeEventListener?.('change', onReducedMotionChange); } catch {}
    unsubscribeTheme();
    unsubscribeDotGrid();
    unsubscribeHomeAura();
    unsubscribeLocale?.();
    unsubscribeSleep();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    unmountHomeStage();
    delete Hakiaura.homeStageBridge;
    delete Hakiaura.homeAura;
    delete globalThis.__hakiauraHomeStage;
  });
})();
