/*
 * Hakiaura Interactive Gemini Star & Hakimi Home Stage
 * - Layer z=0 (.hakiaura-home-star-canvas): theme-derived grain + reduced upper-window
 *   hollow-corona Gemini 4-point star anchored above the Hero quote (zero overlap),
 *   using a pre-baked 256x256 R16F SDF texture (with automatic polyline fallback).
 * - Layer z=1 (.hakiaura-home-hero-main & .hakiaura-home-hakimi-canvas):
 *   editorial typewriter quotes strictly below the star, plus blank-click breaching
 *   Hakimi / 5% SSR Chibi Shuangyao portraits alternating code-fill & halftone-dot modes.
 * - Layer z=2 (.hakiaura-home-particles-canvas): premultiplied dual-population
 *   dispersing particles (60% near-rim embers + 40% far-field cosmic dust) sweeping
 *   across the quote & portrait with ~10% active model/theme dual-tone sparks,
 *   GPU mouse star-wind, and composer typing/send energy pulses.
 * - Clicking the Gemini star body opens Hakiaura.homeStats (z=20, cleanly above z=2);
 *   clicking blank space outside the star triggers the Hakimi portrait breach.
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
  const SPREAD = 5.0;
  const CONCAVITY = 0.37;
  const CURVE_SEGMENTS = 32;
  const PARTICLE_COUNT = 4800;
  const MAX_PIXELS = 2_200_000;
  const SDF_TEX_SIZE = 256;
  const SDF_DOMAIN = 1.04;
  const BASE_SEED = 20261223;

  // Fallback geometry used only before the DOM star anchor is measured
  const FALLBACK_STAR_Y = 0.24;
  const FALLBACK_RADIUS_SCALE = 0.125;

  // Keep slight headroom below 33.3ms so 60Hz displays hold steady ~30fps
  const ACTIVE_FRAME_MS = 30.5;
  const TYPE_PULSE_THROTTLE_MS = 65;

  const HERO_HOLD_MS = 60_000;
  const HERO_PRE_BLINK_MS = 380;
  const HERO_CLEAR_MS = 240;

  const HAKIMI_CFG = {
    maskW: 384,
    maskH: 240,
    durationMs: 4800,
    frameRate: 24,
    fontSize: 5.7,
    activeOpacity: 0.46,
    dotStep: 2,
    phrases: [
      '// gemini.hakimi() ✨',
      'const twin = "II"',
      'await agy.think()',
      'hakimem.remember()',
      'starlight.connect("moss")',
      'const { skills } = ctx',
      'MCP.connect("gemini")',
      'castor.link(pollux)',
      'type Mood = "cozy"',
      'ctx.plugin(Hakimi)',
      'const forest = "#131a14"',
      'await agent.run()',
      'useSession("hakimi")',
      'fish.swim({ mood: "happy" })',
    ],
  };

  const HOME_QUOTE_CATEGORIES = [
    'dev', 'dev', 'dev', 'humor', 'humor', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev', 'dev',
    'dev', 'hakimi', 'ai', 'ai', 'ai', 'ai', 'hakimi', 'hakimi', 'hakimi', 'hakimi', 'hakimi', 'dev',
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

  // Cached prefers-reduced-motion watcher
  const reducedMql = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let isMotionReduced = Boolean(reducedMql?.matches);
  const onReducedMotionChange = (ev) => {
    isMotionReduced = Boolean(ev.matches);
    mounted?.stage.onMotionPrefChange();
  };
  try { reducedMql?.addEventListener?.('change', onReducedMotionChange); } catch {}

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  // Deterministic Murmur3-style 32-bit unsigned integer hash (identical to GLSL)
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

  const mixRgb01 = (a, b, t) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];

  // First-quadrant cubic Bezier for Gemini 4-point star (normalized radius = 1)
  const buildStarCurve = (segments = CURVE_SEGMENTS, concavity = CONCAVITY) => {
    const coords = new Float32Array((segments + 1) * 2);
    const normals = new Float32Array((segments + 1) * 2);
    const c = concavity;

    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const u = 1 - t;
      const uu = u * u;
      const tt = t * t;
      coords[i * 2] = 3 * u * tt * c + tt * t;
      coords[i * 2 + 1] = uu * u + 3 * uu * t * c;

      const dx = 3 * c * (2 * t - 3 * tt) + 3 * tt;
      const dy = -3 * uu + 3 * c * (uu - 2 * u * t);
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
      const r1 = hashF((i * 7 + 1) ^ salt);
      const r2 = hashF((i * 7 + 2) ^ salt);
      const r3 = hashF((i * 7 + 3) ^ salt);
      const r4 = hashF((i * 7 + 4) ^ salt);
      const r5 = hashF((i * 7 + 5) ^ salt);
      const r6 = hashF((i * 7 + 6) ^ salt);

      const isFarDust = (i % 5) >= 3; // 60% near-rim embers + 40% far-field cosmic dust

      const segF = r1 * STAR_CURVE.segments;
      const segI = Math.min(STAR_CURVE.segments - 1, segF | 0);
      const frac = segF - segI;

      const bx = STAR_CURVE.coords[segI * 2] * (1 - frac) + STAR_CURVE.coords[(segI + 1) * 2] * frac;
      const by = STAR_CURVE.coords[segI * 2 + 1] * (1 - frac) + STAR_CURVE.coords[(segI + 1) * 2 + 1] * frac;

      let nx = STAR_CURVE.normals[segI * 2] * (1 - frac) + STAR_CURVE.normals[(segI + 1) * 2] * frac;
      let ny = STAR_CURVE.normals[segI * 2 + 1] * (1 - frac) + STAR_CURVE.normals[(segI + 1) * 2 + 1] * frac;
      const nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen;
      ny /= nLen;

      const scatterSpan = isFarDust ? 1.45 : 0.95;
      const scatter = (r2 - 0.5) * scatterSpan;
      const cosA = Math.cos(scatter);
      const sinA = Math.sin(scatter);
      const dx = nx * cosA - ny * sinA;
      const dy = nx * sinA + ny * cosA;

      const signX = (i & 1) ? 1 : -1;
      const signY = (i & 2) ? 1 : -1;

      const expSample = -Math.log(Math.max(0.015, 1 - r3 * 0.985));
      const maxDist = isFarDust
        ? (0.45 + expSample * 0.98)
        : (0.14 + expSample * 0.42);
      const speed = isFarDust
        ? (0.032 + r4 * 0.056)
        : (0.072 + r4 * 0.125);

      const styleVal = Math.max(0.001, r6);
      const encodedW = isFarDust ? -styleVal : styleVal;

      const base = i * stride;
      arr[base] = signX * bx;
      arr[base + 1] = signY * by;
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
  const BG_VS = `#version 300 es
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

    vec3 bg = mix(uBgBase, uBgEdge, vigAmt * 0.85);
    float auraBoost = (1.0 + uStarHover * 0.28 + uPulseAmp * exp(-uPulseAge * 3.0) * 0.45) * (1.0 - uPortraitDim);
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

    // 12px theme-matched fine dot matrix with subtle cursor glow & pulse ripple (bg fill stays untouched)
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

    vec3 col = clamp(bg, 0.0, 1.0);

    vec2 cell = floor(frag / uCellSize);
    vec2 cellCenter = (cell + 0.5) * uCellSize;
    vec2 rel = abs(cellCenter - center) / uStarRadius;

    if (rel.x <= 1.01 && rel.y <= 1.01) {
      float sd = (uUseSdfTex == 1)
        ? texture(uSdfTex, rel / ${SDF_DOMAIN.toFixed(2)}).r
        : starSDFPolyline(rel);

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

        // Completely fade the star into the clean grain canvas while Hakimi portrait is active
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
  uniform float uSpread;
  uniform float uPortraitDim;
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

    float effSpread = isFarDust ? uSpread : mix(1.0, uSpread, 0.30);
    float reachBasis = isFarDust ? uSpreadRadius : uStarRadius;
    float pulseKick = exp(-uPulseAge * 3.2) * uPulseAmp * (isFarDust ? 18.0 : 10.0) * smoothstep(0.0, 0.35, life);
    float travel = pow(life, isFarDust ? 0.78 : 0.88) * aParams.z * effSpread * reachBasis + pulseKick;

    vec2 perp = vec2(-aDir.y, aDir.x);
    float swayAmp = isFarDust ? (10.0 * life) : (4.0 * life);
    float sway = sin(life * (isFarDust ? 4.2 : 5.6) + aParams.x * 31.4159) * swayAmp;

    vec2 posPx = uCenter
      + aOrigin * uStarRadius
      + aDir * (uCellSize * 0.75 + travel)
      + perp * sway;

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

    float pSize = isFarDust
      ? ((style > 0.78 && life < 0.55) ? max(1.0, uCellSize) : max(1.0, uCellSize * 0.5))
      : ((style > 0.56 && life < 0.72) ? max(1.0, uCellSize) : max(1.0, uCellSize * 0.5));
    vec2 snapped = (floor(posPx / pSize) + 0.5) * pSize;

    vec2 ndc = (snapped / uResolution) * 2.0 - 1.0;
    gl_Position = vec4(ndc, 0.0, 1.0);
    gl_PointSize = pSize;

    float birthIn = smoothstep(0.0, isFarDust ? 0.04 : 0.025, life);
    float dimOut = pow(1.0 - life, isFarDust ? 1.48 : 2.35);
    float microFlutter = 0.85 + 0.15 * sin(uTime * (4.0 + aParams.y * 14.0) + aParams.x * 57.0);
    float windSpark = 1.0 + windMask * 0.35 + exp(-uPulseAge * 3.5) * uPulseAmp * 0.30;

    vAlpha = clamp(birthIn * dimOut * microFlutter * windSpark * (isFarDust ? 0.86 : 1.0), 0.0, 1.0) * (1.0 - uPortraitDim);

    vec3 birthCol = mix(uPtBirthA, uPtBirthB, style);
    vec3 c = mix(birthCol, uPtMid, smoothstep(0.0, 0.45, life));
    vec3 baseCol = mix(c, uPtTail, smoothstep(0.45, 0.95, life));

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
  // Blank-Click Breaching Hakimi Portrait Layer (Code-Fill + Halftone + 5% SSR)
  // ============================================================
  const createHakimiAssetStore = () => {
    const registry = globalThis.__hakiauraHomeHakimiAssets || { regular: [], easterEggs: [], easterEggChance: 0.05 };
    const regular = Array.isArray(registry.regular) ? registry.regular : [];
    const easterEggs = Array.isArray(registry.easterEggs) ? registry.easterEggs : [];
    const allEntries = [...regular, ...easterEggs];
    const byId = new Map(allEntries.map((e) => [e.id, e]));
    const cache = new Map();
    const inflight = new Map();
    let lastRegularId = '';
    let disposed = false;

    const firstMeta = allEntries[0] || {};
    const W = firstMeta.width || HAKIMI_CFG.maskW;
    const H = firstMeta.height || HAKIMI_CFG.maskH;

    const ensureEntry = (idOrMeta) => {
      const meta = typeof idOrMeta === 'string' ? byId.get(idOrMeta) : idOrMeta;
      if (!meta || !meta.url || disposed) return Promise.resolve(null);
      if (cache.has(meta.id)) return Promise.resolve(cache.get(meta.id));
      if (inflight.has(meta.id)) return inflight.get(meta.id);

      const p = new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            if (disposed) {
              resolve(null);
              return;
            }
            const ew = meta.width || W;
            const eh = meta.height || H;
            const baseCanvas = document.createElement('canvas');
            baseCanvas.width = ew;
            baseCanvas.height = eh;
            const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });

            const hiCanvas = document.createElement('canvas');
            hiCanvas.width = ew;
            hiCanvas.height = eh;
            const hiCtx = hiCanvas.getContext('2d');

            if (!baseCtx || !hiCtx) {
              resolve(null);
              return;
            }

            baseCtx.clearRect(0, 0, ew, eh);
            baseCtx.drawImage(img, 0, 0, ew, eh);
            const imgData = baseCtx.getImageData(0, 0, ew, eh);
            const basePixels = imgData.data;

            const hiThresh = meta.goldenBoost ? 0.54 : 0.58;
            const hiSpan = 1 - hiThresh;
            const hiData = hiCtx.createImageData(ew, eh);
            const hd = hiData.data;
            for (let i = 0; i < basePixels.length; i += 4) {
              const a = basePixels[i + 3] / 255;
              if (a > hiThresh) {
                const hiA = Math.round(((a - hiThresh) / hiSpan) * 255);
                hd[i] = 255;
                hd[i + 1] = 255;
                hd[i + 2] = 255;
                hd[i + 3] = hiA;
              }
            }
            hiCtx.putImageData(hiData, 0, 0);

            const decoded = { width: ew, height: eh, baseCanvas, hiCanvas, basePixels, meta };
            cache.set(meta.id, decoded);
            resolve(decoded);
          } catch (err) {
            console.warn(`[hakiaura] Hakimi asset "${meta.id}" decode failed:`, err);
            resolve(null);
          } finally {
            inflight.delete(meta.id);
            img.removeAttribute('src');
          }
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
      const eggChance = Number.isFinite(registry.easterEggChance) ? registry.easterEggChance : 0.05;
      if (easterEggs.length > 0 && Math.random() < eggChance) {
        return easterEggs[Math.floor(Math.random() * easterEggs.length)];
      }
      if (regular.length === 0) return allEntries[0] || null;
      const pool = regular.length > 1 ? regular.filter((e) => e.id !== lastRegularId) : regular;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      if (chosen) lastRegularId = chosen.id;
      return chosen;
    };

    const dispose = () => {
      disposed = true;
      for (const item of cache.values()) {
        item.basePixels = null;
        item.baseCanvas.width = 0;
        item.baseCanvas.height = 0;
        item.hiCanvas.width = 0;
        item.hiCanvas.height = 0;
      }
      cache.clear();
      inflight.clear();
    };

    return {
      width: W,
      height: H,
      allEntries,
      getEntrySync: (id) => cache.get(id) || null,
      ensureEntry,
      pickMeta,
      preloadAll: () => Promise.all(allEntries.map((e) => ensureEntry(e))),
      dispose,
    };
  };

  const computeHakimiPose = (p, H, meta) => {
    const u = Math.max(0, Math.min(1, p));
    const fullBody = meta?.bottomFade === false;
    const isEgg = Boolean(meta?.goldenBoost);
    const restMistY = fullBody ? H * 0.99 : H * 0.94;
    let offsetY = 0;
    let mistY = restMistY;
    if (u < 0.24) {
      const t = u / 0.24;
      if (isEgg) {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const t1 = t - 1;
        const bounce = 1 + c3 * t1 * t1 * t1 + c1 * t1 * t1;
        offsetY = (1 - bounce) * 42;
        mistY = H * (0.64 + (restMistY / H - 0.64) * Math.min(1, 1 - (1 - t) ** 3));
      } else {
        const easeOut = 1 - (1 - t) ** 3;
        offsetY = (1 - easeOut) * 46;
        mistY = H * (0.64 + (restMistY / H - 0.64) * easeOut);
      }
    } else if (u <= 0.74) {
      const hoverT = (u - 0.24) / 0.5;
      offsetY = Math.sin(hoverT * Math.PI * 2) * (isEgg ? 4.5 : 3.5);
      mistY = restMistY;
    } else {
      const t = (u - 0.74) / 0.26;
      const easeIn = t * t * t;
      offsetY = easeIn * 54;
      mistY = H * (restMistY / H - (restMistY / H - 0.64) * easeIn);
    }
    const fade = Math.min(1, u * 11, (1 - u) * 9);
    const splashFactor = u < 0.28 ? 1 - u / 0.28 : u > 0.72 ? (u - 0.72) / 0.28 : 0;
    return { u, offsetY, mistY, fade, splashFactor, fullBody };
  };

  const buildWaveMaskedLayer = (targetCtx, sourceCanvas, W, H, pose) => {
    targetCtx.clearRect(0, 0, W, H);
    targetCtx.save();
    targetCtx.drawImage(sourceCanvas, 0, pose.offsetY, W, H);

    if (pose.splashFactor > 0.08) {
      targetCtx.fillStyle = '#ffffff';
      for (let i = 0; i < 6; i += 1) {
        const xDrop = W * (0.28 + i * 0.088) + Math.sin(pose.u * 14 + i) * 5;
        const yDrop = Math.min(H - 3, pose.mistY - 6) - Math.abs(Math.sin(pose.u * 12 + i * 1.3)) * 16 * pose.splashFactor;
        const rad = (1.4 + (i % 3) * 0.7) * Math.min(1, pose.splashFactor * 1.2);
        targetCtx.beginPath();
        targetCtx.arc(xDrop, yDrop, rad, 0, Math.PI * 2);
        targetCtx.fill();
      }
    }

    if (!(pose.fullBody && pose.mistY >= H * 0.985)) {
      targetCtx.globalCompositeOperation = 'destination-out';
      targetCtx.beginPath();
      targetCtx.moveTo(0, H);
      for (let x = 0; x <= W; x += 12) {
        const wave = Math.sin(x * 0.045 + pose.u * Math.PI * 6) * 4.5;
        targetCtx.lineTo(x, pose.mistY + wave);
      }
      targetCtx.lineTo(W, H);
      targetCtx.closePath();
      targetCtx.fillStyle = '#000000';
      targetCtx.fill();

      const featherGrad = targetCtx.createLinearGradient(0, pose.mistY - 14, 0, pose.mistY + 6);
      featherGrad.addColorStop(0, 'rgba(0,0,0,0)');
      featherGrad.addColorStop(1, 'rgba(0,0,0,1)');
      targetCtx.fillStyle = featherGrad;
      targetCtx.fillRect(0, pose.mistY - 14, W, 22);
    }
    targetCtx.restore();
  };

  const createHakimiLayer = (homeRoot, onSplash, onActiveChange) => {
    const canvas = document.createElement('canvas');
    canvas.className = HAKIMI_CANVAS_CLASS;
    canvas.setAttribute('data-hakiaura-own', '1');
    canvas.setAttribute('aria-hidden', 'true');
    homeRoot.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    const assets = createHakimiAssetStore();
    const W = assets.width;
    const H = assets.height;

    const frameMask = document.createElement('canvas');
    frameMask.width = W;
    frameMask.height = H;
    const frameMaskCtx = frameMask.getContext('2d');

    const frameHiMask = document.createElement('canvas');
    frameHiMask.width = W;
    frameHiMask.height = H;
    const frameHiMaskCtx = frameHiMask.getContext('2d');

    const compCanvas = document.createElement('canvas');
    const compCtx = compCanvas.getContext('2d');

    const letterBase = document.createElement('canvas');
    const letterBaseCtx = letterBase.getContext('2d');
    const letterHi = document.createElement('canvas');
    const letterHiCtx = letterHi.getContext('2d');
    const letterGold = document.createElement('canvas');
    const letterGoldCtx = letterGold.getContext('2d');

    let width = 0;
    let height = 0;
    let sceneWidth = 0;
    let sceneHeight = 0;
    let sceneLeft = 0;
    let sceneTop = 0;
    let dpr = 1;
    let startedAt = -1;
    let lastPaint = -Infinity;
    let rafId = 0;
    let mode = 'dots'; // First trigger flips to 'code'
    let activeEntry = null;
    let splashed = false;
    let disposed = false;
    let themeCache = null;

    const readTheme = (force = false) => {
      if (themeCache && !force) return themeCache;
      const cs = getComputedStyle(canvas);
      themeCache = {
        fontFamily: (cs.getPropertyValue('--font-mono') || cs.fontFamily || 'monospace').trim(),
        canvasBg: (cs.getPropertyValue('--hakiaura-canvas') || '#131a14').trim(),
        codeInk: (cs.getPropertyValue('--hakiaura-home-hakimi-ink') || '#5ea37c').trim(),
        dotInk: (cs.getPropertyValue('--hakiaura-home-hakimi-dot') || '#549672').trim(),
        hiInk: (cs.getPropertyValue('--hakiaura-home-hakimi-hi') || '#9ed9b8').trim(),
        warmInk: (cs.getPropertyValue('--hakiaura-home-hakimi-warm') || '#d9bd78').trim(),
        goldBrightInk: (cs.getPropertyValue('--hakiaura-home-hakimi-gold-bright') || '#e8d49c').trim(),
        deepInk: (cs.getPropertyValue('--hakiaura-home-hakimi-deep') || '#2f5c44').trim(),
        crestInk: (cs.getPropertyValue('--hakiaura-home-ripple-crest') || '#ebc975').trim(),
        accentGlow: (cs.getPropertyValue('--hakiaura-accent') || '#57b885').trim(),
      };
      return themeCache;
    };

    const rebuildLettering = () => {
      if (!letterBaseCtx || !letterHiCtx || !letterGoldCtx || sceneWidth <= 0 || sceneHeight <= 0) return;
      const theme = readTheme(true);
      const cw = Math.ceil(sceneWidth * dpr);
      const ch = Math.ceil(sceneHeight * dpr);

      letterBase.width = cw;
      letterBase.height = ch;
      letterHi.width = cw;
      letterHi.height = ch;
      letterGold.width = cw;
      letterGold.height = ch;
      compCanvas.width = cw;
      compCanvas.height = ch;

      letterBaseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      letterHiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      letterGoldCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      letterBaseCtx.clearRect(0, 0, sceneWidth, sceneHeight);
      letterHiCtx.clearRect(0, 0, sceneWidth, sceneHeight);
      letterGoldCtx.clearRect(0, 0, sceneWidth, sceneHeight);

      letterBaseCtx.font = `500 ${HAKIMI_CFG.fontSize}px ${theme.fontFamily}`;
      letterBaseCtx.textBaseline = 'middle';
      letterHiCtx.font = `700 ${HAKIMI_CFG.fontSize}px ${theme.fontFamily}`;
      letterHiCtx.textBaseline = 'middle';
      letterGoldCtx.font = `700 ${HAKIMI_CFG.fontSize}px ${theme.fontFamily}`;
      letterGoldCtx.textBaseline = 'middle';

      let seed = 0x9e3779b9;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0x100000000;
      };

      const fs = HAKIMI_CFG.fontSize;
      for (let y = fs; y < sceneHeight; y += fs * 1.06) {
        for (let x = -rand() * fs * 10; x < sceneWidth; ) {
          const text = HAKIMI_CFG.phrases[Math.floor(rand() * HAKIMI_CFG.phrases.length)];
          const w = letterBaseCtx.measureText(text).width;
          const a = 0.58 + rand() * 0.32;
          letterBaseCtx.fillStyle = theme.codeInk;
          letterBaseCtx.globalAlpha = a;
          letterBaseCtx.fillText(text, x, y);

          const isWarm = rand() > 0.74;
          letterHiCtx.fillStyle = isWarm ? theme.warmInk : theme.hiInk;
          letterHiCtx.globalAlpha = 0.82 + rand() * 0.14;
          letterHiCtx.fillText(text, x, y);

          letterGoldCtx.fillStyle = rand() > 0.35 ? theme.warmInk : theme.goldBrightInk;
          letterGoldCtx.globalAlpha = 0.84 + rand() * 0.12;
          letterGoldCtx.fillText(text, x, y);

          x += w + fs * (0.22 + rand() * 0.32);
        }
      }
      letterBaseCtx.globalAlpha = 1;
      letterHiCtx.globalAlpha = 1;
      letterGoldCtx.globalAlpha = 1;
    };

    const layout = () => {
      if (!ctx) return;
      const w = homeRoot.clientWidth;
      const h = homeRoot.clientHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w <= 0 || h <= 0) return;
      if (w === width && h === height && nextDpr === dpr) return;
      width = w;
      height = h;
      dpr = nextDpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      sceneWidth = Math.min(Math.max(w * 0.56, 460), h * 1.15, 760);
      sceneHeight = (sceneWidth * H) / W;
      sceneLeft = (w - sceneWidth) / 2;
      sceneTop = h * 0.38 - sceneHeight / 2;
      rebuildLettering();
    };

    const clear = () => {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
    };

    const stop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      const wasPlaying = startedAt >= 0;
      startedAt = -1;
      clear();
      if (wasPlaying && typeof onActiveChange === 'function') {
        onActiveChange(false, null);
      }
    };

    const renderSceneToCtx = (targetCtx, entry, renderMode, progress, left, top, sw, sh) => {
      if (!entry || !entry.basePixels || !frameMaskCtx || !frameHiMaskCtx || !compCtx) return;

      const theme = readTheme();
      const ew = entry.width;
      const eh = entry.height;
      const isEgg = Boolean(entry.meta?.goldenBoost);
      const pose = computeHakimiPose(progress, eh, entry.meta);

      if (renderMode === 'code') {
        buildWaveMaskedLayer(frameMaskCtx, entry.baseCanvas, ew, eh, pose);
        buildWaveMaskedLayer(frameHiMaskCtx, entry.hiCanvas, ew, eh, pose);

        compCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        compCtx.clearRect(0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'source-over';
        compCtx.fillStyle = isEgg ? theme.crestInk : theme.accentGlow;
        compCtx.fillRect(0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'destination-in';
        compCtx.drawImage(frameMask, 0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'source-over';

        targetCtx.save();
        targetCtx.globalAlpha = (isEgg ? 0.06 : 0.045) * pose.fade;
        targetCtx.drawImage(compCanvas, left, top, sw, sh);
        targetCtx.restore();

        compCtx.clearRect(0, 0, sw, sh);
        compCtx.drawImage(letterBase, 0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'destination-in';
        compCtx.drawImage(frameMask, 0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'source-over';

        targetCtx.save();
        targetCtx.globalAlpha = Math.min(1, HAKIMI_CFG.activeOpacity * 0.92) * pose.fade;
        targetCtx.drawImage(compCanvas, left, top, sw, sh);
        targetCtx.restore();

        const shimmer = 0.85 + 0.15 * Math.sin(pose.u * Math.PI * 4);
        compCtx.clearRect(0, 0, sw, sh);
        compCtx.drawImage(isEgg ? letterGold : letterHi, 0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'destination-in';
        compCtx.drawImage(frameHiMask, 0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'source-over';

        targetCtx.save();
        targetCtx.globalAlpha = Math.min(1, HAKIMI_CFG.activeOpacity * (isEgg ? 1.05 : 0.95) * shimmer) * pose.fade;
        targetCtx.drawImage(compCanvas, left, top, sw, sh);
        targetCtx.restore();
        return;
      }

      const step = HAKIMI_CFG.dotStep;
      const cellW = (sw / ew) * step;
      const cellH = (sh / eh) * step;
      const shiftY = pose.offsetY;
      const skipMist = pose.fullBody && pose.mistY >= eh * 0.985;

      targetCtx.save();
      for (let sy = 0; sy < eh; sy += step) {
        const srcY = Math.round(sy - shiftY);
        if (srcY < 0 || srcY >= eh) continue;
        for (let sx = 0; sx < ew; sx += step) {
          const lum = entry.basePixels[(srcY * ew + sx) * 4 + 3] / 255;
          if (lum < 0.08) continue;
          let mistFade = 1;
          if (!skipMist) {
            const waveY = pose.mistY + Math.sin(sx * 0.045 + pose.u * Math.PI * 6) * 4.5;
            if (sy >= waveY) continue;
            mistFade = sy > waveY - 12 ? Math.max(0, (waveY - sy) / 12) : 1;
          }
          const alpha = lum * mistFade;
          if (alpha < 0.08) continue;

          let color = theme.dotInk;
          if (lum < 0.42) {
            color = theme.deepInk;
          } else if (isEgg && lum > 0.65) {
            color = (sx + sy) % 4 === 0 ? theme.goldBrightInk : theme.warmInk;
          } else if (lum > 0.78) {
            color = (sx + sy) % 8 === 0 ? theme.warmInk : theme.hiInk;
          }

          targetCtx.fillStyle = color;
          targetCtx.globalAlpha = Math.min(1, (0.24 + alpha * 0.76) * HAKIMI_CFG.activeOpacity * pose.fade * 0.88);
          targetCtx.beginPath();
          targetCtx.arc(
            left + (sx + step * 0.5) * (sw / ew),
            top + (sy + step * 0.5) * (sh / eh),
            Math.min(cellW, cellH) * 0.48 * Math.pow(alpha, 0.75),
            0,
            Math.PI * 2,
          );
          targetCtx.fill();
        }
      }
      targetCtx.restore();
    };

    const paintFrame = (now) => {
      if (!ctx || startedAt < 0 || !activeEntry) return;
      clear();
      const progress = (now - startedAt) / HAKIMI_CFG.durationMs;
      if (progress >= 1) {
        startedAt = -1;
        if (typeof onActiveChange === 'function') onActiveChange(false, null);
        return;
      }
      if (!splashed && progress >= 0.78) {
        splashed = true;
        if (typeof onSplash === 'function') onSplash();
      }
      renderSceneToCtx(ctx, activeEntry, mode, progress, sceneLeft, sceneTop, sceneWidth, sceneHeight);
    };

    const tick = (now) => {
      rafId = 0;
      if (disposed || document.hidden || isMotionReduced || startedAt < 0) {
        if (startedAt >= 0 && isMotionReduced) stop();
        return;
      }
      if (now - lastPaint + 0.5 >= 1000 / HAKIMI_CFG.frameRate) {
        paintFrame(now);
        lastPaint = now;
      }
      if (startedAt >= 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const startPlayback = (entry, nextMode) => {
      if (disposed || document.hidden || isMotionReduced || startedAt >= 0 || !entry) return false;
      layout();
      if (width <= 0 || height <= 0) return false;
      activeEntry = entry;
      mode = nextMode;
      splashed = false;
      startedAt = performance.now();
      lastPaint = -Infinity;
      if (typeof onActiveChange === 'function') onActiveChange(true, entry.meta);
      paintFrame(startedAt);
      lastPaint = startedAt;
      if (!rafId) rafId = requestAnimationFrame(tick);
      return true;
    };

    const play = (forceMode, forceId) => {
      if (disposed || document.hidden || isMotionReduced || !ctx) return false;
      if (startedAt >= 0) return false;
      const meta = assets.pickMeta(forceId);
      if (!meta) return false;
      const nextMode = forceMode || (mode === 'code' ? 'dots' : 'code');
      const cached = assets.getEntrySync(meta.id);
      if (cached) {
        return startPlayback(cached, nextMode);
      }
      void assets.ensureEntry(meta).then((decoded) => {
        if (decoded && !disposed) startPlayback(decoded, nextMode);
      });
      return true;
    };

    const setHidden = (sleeping, releaseVram = document.hidden) => {
      if (sleeping || document.hidden) {
        if (startedAt >= 0) {
          stop();
        } else if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (releaseVram && (canvas.width !== 0 || canvas.height !== 0)) {
          canvas.width = 0;
          canvas.height = 0;
        }
      } else {
        if (canvas.width === 0 || canvas.height === 0) layout();
        if (startedAt >= 0 && !rafId) {
          rafId = requestAnimationFrame(tick);
        }
      }
    };

    const renderPreview = async (previewMode = 'code', progress = 0.48, forceId = 'catgirl') => {
      const targetMeta = assets.pickMeta(forceId);
      const entry = targetMeta ? await assets.ensureEntry(targetMeta) : null;
      if (!entry) return null;
      const pw = 880;
      const ph = 520;
      const prevSw = sceneWidth;
      const prevSh = sceneHeight;
      const prevDpr = dpr;
      dpr = 1;
      sceneWidth = 620;
      sceneHeight = (sceneWidth * entry.height) / entry.width;
      rebuildLettering();

      const out = document.createElement('canvas');
      out.width = pw;
      out.height = ph;
      const octx = out.getContext('2d');
      octx.fillStyle = readTheme().canvasBg;
      octx.fillRect(0, 0, pw, ph);
      renderSceneToCtx(octx, entry, previewMode, progress, (pw - sceneWidth) / 2, (ph - sceneHeight) / 2, sceneWidth, sceneHeight);
      const url = out.toDataURL('image/png');

      dpr = prevDpr;
      sceneWidth = prevSw;
      sceneHeight = prevSh;
      if (sceneWidth > 0 && sceneHeight > 0) rebuildLettering();
      return url;
    };

    layout();
    void assets.preloadAll();

    return {
      canvas,
      layout,
      stop,
      isPlaying: () => startedAt >= 0,
      refreshTheme() {
        themeCache = null;
        rebuildLettering();
      },
      play,
      setHidden,
      renderPreview,
      getStatus: () => ({
        playing: startedAt >= 0,
        mode,
        activeId: activeEntry?.meta?.id || null,
        poolCount: assets.allEntries.length,
        sceneWidth: Math.round(sceneWidth),
        sceneHeight: Math.round(sceneHeight),
      }),
      dispose() {
        disposed = true;
        stop();
        assets.dispose();
        frameMask.width = 0;
        frameMask.height = 0;
        frameHiMask.width = 0;
        frameHiMask.height = 0;
        compCanvas.width = 0;
        compCanvas.height = 0;
        letterBase.width = 0;
        letterBase.height = 0;
        letterHi.width = 0;
        letterHi.height = 0;
        letterGold.width = 0;
        letterGold.height = 0;
        canvas.remove();
      },
    };
  };

  // ============================================================
  // Split 2-Canvas Gemini Star Stage Layer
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

    // Live star geometry in buffer pixel coordinates (gl_FragCoord space, y=0 at bottom)
    let starCx = 0;
    let starCy = 0;
    let starRadiusBuf = 0;
    let hasAnchorGeom = false;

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

    const fx = {
      mouseX: -9999,
      mouseY: -9999,
      velX: 0,
      velY: 0,
      mouseActive: 0,
      mouseTarget: 0,
      starHover: 0,
      starHoverTarget: 0,
      focusAmt: 0,
      focusTarget: 0,
      portraitDim: 0,
      portraitTarget: 0,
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
        if (!base) {
          const dotEl = trigger.querySelector('.hakiaura-model-dot');
          if (dotEl) base = parseCssColor01(getComputedStyle(dotEl).backgroundColor, null);
        }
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
        bgProg = createProgram(glBg, BG_VS, BG_FS);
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
        };

        ptLoc = {
          res: glPt.getUniformLocation(ptProg, 'uResolution'),
          center: glPt.getUniformLocation(ptProg, 'uCenter'),
          time: glPt.getUniformLocation(ptProg, 'uTime'),
          cell: glPt.getUniformLocation(ptProg, 'uCellSize'),
          radius: glPt.getUniformLocation(ptProg, 'uStarRadius'),
          spreadRadius: glPt.getUniformLocation(ptProg, 'uSpreadRadius'),
          spread: glPt.getUniformLocation(ptProg, 'uSpread'),
          portraitDim: glPt.getUniformLocation(ptProg, 'uPortraitDim'),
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

    // Align the reduced Gemini star strictly to the reserved upper .hakiaura-home-star-anchor slot
    const syncAnchorGeometry = () => {
      if (bufW <= 0 || bufH <= 0) return;
      const homeRect = homeRoot.getBoundingClientRect();
      cachedRect = homeRect;
      const anchor = typeof getStarAnchorEl === 'function' ? getStarAnchorEl() : null;
      if (anchor && anchor.isConnected) {
        const ar = anchor.getBoundingClientRect();
        if (ar.width > 16 && ar.height > 16 && homeRect.width > 0 && homeRect.height > 0) {
          const cxCss = ar.left + ar.width * 0.5 - homeRect.left;
          const cyCss = ar.top + ar.height * 0.5 - homeRect.top;
          const radCss = Math.min(ar.width, ar.height) * 0.48;
          starCx = cxCss * canvasScale;
          starCy = bufH - cyCss * canvasScale;
          starRadiusBuf = Math.max(40, radCss * canvasScale);
          hasAnchorGeom = true;
          return;
        }
      }
      if (!hasAnchorGeom) {
        starCx = bufW * 0.5;
        starCy = bufH * (1.0 - FALLBACK_STAR_Y);
        starRadiusBuf = Math.min(bufW, bufH) * FALLBACK_RADIUS_SCALE;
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
      // Resizing a WebGL2 (alpha: false) canvas immediately clears its buffer to solid black;
      // repaint synchronously in the same layout/resize tick so no black frame is ever presented.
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
        const lerpRate = Math.min(1, dt * 8.5);
        fx.mouseActive += (fx.mouseTarget - fx.mouseActive) * lerpRate;
        fx.starHover += (fx.starHoverTarget - fx.starHover) * lerpRate;
        fx.focusAmt += (fx.focusTarget - fx.focusAmt) * Math.min(1, dt * 5.0);
        const dimRate = fx.portraitTarget > fx.portraitDim ? 7.5 : 3.8;
        fx.portraitDim += (fx.portraitTarget - fx.portraitDim) * Math.min(1, dt * dimRate);
        if (Math.abs(fx.portraitTarget - fx.portraitDim) < 0.002) {
          fx.portraitDim = fx.portraitTarget;
        }
        fx.velX *= Math.pow(0.04, dt);
        fx.velY *= Math.pow(0.04, dt);
        fx.pulseAge += dt;
      }

      const W = bufW;
      const H = bufH;
      const starRadius = starRadiusBuf > 0 ? starRadiusBuf : Math.min(W, H) * FALLBACK_RADIUS_SCALE;
      const spreadRadius = Math.max(starRadius, Math.min(W, H) * 0.24);
      const cx = starCx || W * 0.5;
      const cy = starCy || H * (1.0 - FALLBACK_STAR_Y);

      const pal = getThemePalette();
      const mod = getModelAccent();

      // Pass 1 (z=0): Background grain + hollow-corona Gemini star in upper window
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
      if (useSdfTex === 1 && sdfTex) {
        glBg.activeTexture(glBg.TEXTURE0);
        glBg.bindTexture(glBg.TEXTURE_2D, sdfTex);
      }
      glBg.drawArrays(glBg.TRIANGLES, 0, 3);

      // Pass 2 (z=2): Premultiplied dual-population dispersing particles above quote & portrait
      glPt.clearColor(0, 0, 0, 0);
      glPt.clear(glPt.COLOR_BUFFER_BIT);
      if (fx.portraitDim < 0.995) {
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
        glPt.uniform1f(ptLoc.spread, SPREAD);
        glPt.uniform1f(ptLoc.portraitDim, fx.portraitDim);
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
      return starSDFJS(rx, ry) <= 0.04;
    };

    let lastPtrX = null;
    let lastPtrY = null;

    const updatePointer = (clientX, clientY, allowHover) => {
      const rect = cachedRect || homeRoot.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      const gx = (clientX - rect.left) * canvasScale;
      const gy = bufH - (clientY - rect.top) * canvasScale;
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
      fx.portraitTarget = active ? 1 : 0;
    };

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
        if (!isMotionReduced) {
          wake();
        }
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
        if (!document.hidden && bufW > 0 && bufH > 0) {
          drawSingleFrame(0);
        }
      },
      setDotGridEnabled(enabled) {
        const next = Boolean(enabled);
        if (next === dotGridOn) return;
        dotGridOn = next;
        bufferDirty = true;
        if (!disposed && !webglDead && !document.hidden && bufW > 0 && bufH > 0) {
          drawSingleFrame(0);
        }
      },
      getStatus: () => ({
        webgl2: !webglDead,
        useSdfTex: Boolean(useSdfTex),
        cellSize: CELL_SIZE,
        hollow: HOLLOW,
        spread: SPREAD,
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
        releaseBackingStore();
        bgCanvas.remove();
        ptCanvas.remove();
      },
    };
  };

  // ============================================================
  // Editorial Home Hero (Upper Star Anchor + Strictly Below Quote)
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
      if (typeTimer) {
        clearTimeout(typeTimer);
        typeTimer = 0;
      }
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = 0;
      }
      if (clearTimer) {
        clearTimeout(clearTimer);
        clearTimer = 0;
      }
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
      if (phase === 'holding') {
        scheduleHoldTimer(holdRemainingMs);
      } else if (phase === 'typing') {
        stepTypeNext();
      } else if (phase === 'preblink') {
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

      // Reserved upper star anchor slot — sits outside hero-main so star never shifts when quote fades
      const starAnchor = document.createElement('div');
      starAnchor.className = 'hakiaura-home-star-anchor';
      starAnchor.setAttribute('aria-hidden', 'true');

      const main = document.createElement('div');
      main.className = 'hakiaura-home-hero-main';

      const eyebrow = document.createElement('span');
      eyebrow.className = 'hakiaura-home-hero-eyebrow';
      eyebrow.textContent = 'HAKIAURA';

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

    const detach = () => {
      clearTypeTimers();
      if (revealTimer) {
        clearTimeout(revealTimer);
        revealTimer = 0;
      }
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
        startTypingQuote(currentQuote);
        if (typeof onAnchorMounted === 'function') onAnchorMounted();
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
      if (revealTimer) {
        clearTimeout(revealTimer);
        revealTimer = 0;
      }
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
    'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="menu"], [role="listbox"], [role="dialog"], .surface-composer-card, .hakiaura-mascot, .hakiaura-mascot-menu, .hakiaura-ps-drawer, .hakiaura-ps-backdrop, .hakiaura-settings-drawer, .hakiaura-settings-backdrop, .hakiaura-home-stats, .hakiaura-ctx-menu';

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
      null,
      (playing, meta) => {
        stage?.setPortraitActive(playing);
        hero?.setStageActive(playing, meta);
        if (!playing) {
          stage?.triggerPulse(0.55);
        }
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

    const statsCanTrigger = () =>
      Boolean(Hakiaura.getPref('homeStatsCard', true)) && !Hakiaura.homeStats?.isOpen?.();

    const onPointerEnter = () => {
      stage.syncAnchorGeometry();
    };

    const onPointerMove = (ev) => {
      const allowHover = statsCanTrigger() && !hakimi.isPlaying() && !isInteractiveTarget(ev.target);
      const overStar = stage.updatePointer(ev.clientX, ev.clientY, allowHover);
      setStarHoverAttr(overStar);
    };

    const onPointerLeave = () => {
      stage.clearPointer();
      setStarHoverAttr(false);
    };

    const onPointerDown = (ev) => {
      if (ev.button !== 0 || Hakiaura.homeStats?.isOpen?.() || hakimi.isPlaying() || isInteractiveTarget(ev.target)) {
        downValid = false;
        downInStar = false;
        return;
      }
      downX = ev.clientX;
      downY = ev.clientY;
      downValid = true;
      downInStar = stage.hitTestStar(ev.clientX, ev.clientY);
    };

    const onClick = (ev) => {
      if (!downValid) return;
      const wasInStar = downInStar;
      downValid = false;
      downInStar = false;

      if (Hakiaura.homeStats?.isOpen?.() || hakimi.isPlaying() || isInteractiveTarget(ev.target)) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 8) return;

      if (wasInStar && stage.hitTestStar(ev.clientX, ev.clientY)) {
        if (statsCanTrigger()) {
          stage.triggerPulse(1.0);
          setStarHoverAttr(false);
          stage.clearPointer();
          Hakiaura.homeStats?.open?.();
        }
        return;
      }

      // Blank-space click outside the star fades star/particles/quote out and plays Hakimi portrait
      if (!isMotionReduced) {
        setStarHoverAttr(false);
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
    mounted.hakimi.setHidden(sleeping, Boolean(document.hidden));
    mounted.hero.setPaused(sleeping || document.hidden);
  };

  const onVisibilityChange = () => {
    if (!mounted) return;
    const sleeping = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    mounted.stage.setHidden(sleeping, Boolean(document.hidden));
    mounted.hakimi.setHidden(sleeping, Boolean(document.hidden));
    mounted.hero.setPaused(sleeping);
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
    renderPreview: async (mode = 'code', progress = 0.48, assetId = 'catgirl') => {
      if (mounted) return mounted.hakimi.renderPreview(mode, progress, assetId);
      const dummy = document.createElement('div');
      dummy.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:960px;height:600px;pointer-events:none;';
      document.body.appendChild(dummy);
      const layer = createHakimiLayer(dummy);
      try {
        return await layer.renderPreview(mode, progress, assetId);
      } finally {
        layer.dispose();
        dummy.remove();
      }
    },
    smokeTestOffscreen: () => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      let bgOk = false;
      let ptOk = false;
      if (gl) {
        try {
          const p1 = createProgram(gl, BG_VS, BG_FS);
          bgOk = Boolean(p1);
          gl.deleteProgram(p1);
        } catch {}
        try {
          const p2 = createProgram(gl, PT_VS, PT_FS);
          ptOk = Boolean(p2);
          gl.deleteProgram(p2);
        } catch {}
      }
      return {
        webgl2: Boolean(gl),
        bgOk,
        ptOk,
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
    unsubscribeLocale?.();
    unsubscribeSleep();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    unmountHomeStage();
    delete globalThis.__hakiauraHomeStage;
  });
})();
