/*
 * Hakiaura Home Stage Module — Ocean & Whale (61-home-stage-ocean.js)
 * Self-registers 'ocean-whale' into Hakiaura.homeStages:
 * - Single-pass WebGL2 OKLab ocean waves (7 surfaces: Smoke, Thread, Halftone,
 *   Dither, Pixel, Grain, Clean) following the active Hakiaura theme palette,
 *   defaulting to picking a fresh random surface on each home mount.
 * - Blank-click GPU breach whale inside the SAME WebGL2 fragment shader
 *   (alternating 3x3 SDF Dot Matrix and Hakiaura Code-Fill Mask with Ocean-Glow
 *   tinting + C-infinity smooth breach ripple shockwave), lazily hydrated from
 *   assets/home/breach-atlas.webp via sidecar bridge.
 * - 3/4 perspective humpback Sonar Dot-Rim Whale emblem as the Home Stats entry,
 *   gliding smoothly into the Orbital Stats core slot when stats open.
 * - Full parameter store (Hakiaura.homeOcean) + floating right-side Live Tuner
 *   drawer + Settings integration matching the Star & Hakimi stage workflow.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  const homeStages = Hakiaura?.homeStages;
  if (!Hakiaura || !homeStages) return;

  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const {
    ACTIVE_FRAME_MS,
    MAX_PIXELS,
    FULL_VS,
    createProgram,
    clamp01,
    parseCssColor01,
    mixRgb01,
    isMotionReduced: getMotionReduced,
  } = homeStages.utils;

  const scheduleRaf = (cb) => (
    typeof Hakiaura.motion?.requestFrame === 'function'
      ? Hakiaura.motion.requestFrame(cb)
      : requestAnimationFrame(cb)
  );
  const cancelRaf = (id) => {
    if (typeof Hakiaura.motion?.cancelFrame === 'function') {
      Hakiaura.motion.cancelFrame(id);
    } else {
      cancelAnimationFrame(id);
    }
  };

  const OCEAN_CANVAS_CLASS = 'hakiaura-ocean-canvas';
  const EMBLEM_CANVAS_CLASS = 'hakiaura-ocean-emblem-canvas';
  const TUNER_CLASS = 'hakiaura-aura-tuner';
  const ATLAS = { width: 192, height: 108, columns: 12, frames: 137 };
  const WHALE_DURATION_MS = 5700;

  const HAKIAURA_CODE_PHRASES = [
    '// Hakiaura · Ocean Stage',
    'ctx.theme(activePalette)',
    'await hakimi.breach()',
    'oklab(mix(deepSea, starlight))',
    'uniform float uWaveY;',
    'const whale = atlas.sample(frame)',
    'ribbon(p) + breachRipple(x, t)',
    'gl.drawArrays(TRIANGLES, 0, 3)',
    'yield tide.resonance()',
    'surface: smoke | thread | dither',
    'Hakiaura.homeStageBridge.sync()',
    '// Calm sea, sudden leap',
    'const { tokens, cacheHit } = prism',
    'dotMatrix(12px, mouseGlow)',
    'fade = min(1., p*15., (1.-p)*10.)',
    '// Deep sea, warm lantern',
  ];

  // ============================================================
  // Ocean Stage Config Store (Hakiaura.homeOcean)
  // ============================================================
  const OCEAN_PREF_KEY = 'homeOceanConfig';
  const SURFACE_ORDER = ['smoke', 'thread', 'halftone', 'dither', 'pixel', 'grain', 'clean'];
  const SURFACE_MODE_ORDER = ['random', ...SURFACE_ORDER];
  const SURFACE_ID_MAP = {
    smoke: 1,
    thread: 6,
    halftone: 3,
    dither: 4,
    pixel: 5,
    grain: 7,
    clean: 9,
  };
  const SURFACE_LABEL_KEYS = {
    random: 'settings.ocean.surface.random',
    smoke: 'settings.ocean.surface.smoke',
    thread: 'settings.ocean.surface.thread',
    halftone: 'settings.ocean.surface.halftone',
    dither: 'settings.ocean.surface.dither',
    pixel: 'settings.ocean.surface.pixel',
    grain: 'settings.ocean.surface.grain',
    clean: 'settings.ocean.surface.clean',
  };
  const getSurfaceLabel = (id) => t(SURFACE_LABEL_KEYS[id] || SURFACE_LABEL_KEYS.smoke);

  const OCEAN_DEFAULTS = {
    surface: 'random',
    waveY: 0.74,
    size: 1.0,
    tex: 1.0,
    speed: 0.85,
    waveMix: 0.82,
    whaleAlpha: 0.72,
  };

  const OCEAN_PARAM_RANGES = {
    waveY: [0.45, 0.90],
    size: [0.55, 1.60],
    tex: [0.45, 1.80],
    speed: [0.00, 2.20],
    waveMix: [0.25, 1.00],
    whaleAlpha: [0.20, 1.00],
  };

  const OCEAN_SLIDER_SPECS = [
    { key: 'waveY', labelKey: 'settings.ocean.param.waveY', min: 0.45, max: 0.90, step: 0.01 },
    { key: 'size', labelKey: 'settings.ocean.param.size', min: 0.55, max: 1.60, step: 0.05 },
    { key: 'tex', labelKey: 'settings.ocean.param.tex', min: 0.45, max: 1.80, step: 0.05 },
    { key: 'speed', labelKey: 'settings.ocean.param.speed', min: 0.00, max: 2.20, step: 0.05 },
    { key: 'waveMix', labelKey: 'settings.ocean.param.waveMix', min: 0.25, max: 1.00, step: 0.02 },
    { key: 'whaleAlpha', labelKey: 'settings.ocean.param.whaleAlpha', min: 0.20, max: 1.00, step: 0.02 },
  ];

  const sanitizeOceanParam = (key, rawVal, fallback) => {
    if (key === 'surface') {
      const s = String(rawVal || '').trim();
      return SURFACE_MODE_ORDER.includes(s) ? s : fallback;
    }
    const range = OCEAN_PARAM_RANGES[key];
    if (range) {
      const n = Number(rawVal);
      if (!Number.isFinite(n)) return fallback;
      const clamped = Math.max(range[0], Math.min(range[1], n));
      return Math.round(clamped * 1000) / 1000;
    }
    return fallback;
  };

  const loadOceanOverrides = () => {
    const raw = Hakiaura.getPref(OCEAN_PREF_KEY, '');
    const overrides = {};
    if (raw && typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (const key of Object.keys(OCEAN_DEFAULTS)) {
            if (Object.prototype.hasOwnProperty.call(parsed, key)) {
              const clean = sanitizeOceanParam(key, parsed[key], OCEAN_DEFAULTS[key]);
              if (clean !== OCEAN_DEFAULTS[key]) overrides[key] = clean;
            }
          }
        }
      } catch {}
    }
    return overrides;
  };

  let oceanOverrides = loadOceanOverrides();
  const oceanListeners = new Set();
  let lastRolledSurface = '';
  let liveStageCtrl = null;

  const pickRandomSurface = (excludeKey = '') => {
    const pool = excludeKey ? SURFACE_ORDER.filter((k) => k !== excludeKey) : SURFACE_ORDER;
    const chosen = pool[Math.floor(Math.random() * pool.length)] || 'smoke';
    lastRolledSurface = chosen;
    return chosen;
  };

  const resolveOceanConfig = () => ({ ...OCEAN_DEFAULTS, ...oceanOverrides });
  const isOceanCustomized = () => Object.keys(oceanOverrides).length > 0;

  const commitOceanOverrides = (nextOverrides, changedKey = '') => {
    oceanOverrides = nextOverrides;
    try {
      Hakiaura.setPref(OCEAN_PREF_KEY, JSON.stringify(oceanOverrides));
    } catch {}
    const resolved = resolveOceanConfig();
    for (const cb of Array.from(oceanListeners)) {
      try { cb(resolved, changedKey); } catch (err) { console.warn('[hakiaura] homeOcean listener error:', err); }
    }
    return resolved;
  };

  const homeOceanApi = {
    DEFAULTS: OCEAN_DEFAULTS,
    SURFACE_ORDER,
    SURFACE_MODE_ORDER,
    getState: () => ({ ...oceanOverrides }),
    getResolved: resolveOceanConfig,
    isCustomized: isOceanCustomized,
    getActiveSurfaceKey: () => liveStageCtrl?.getEffectiveSurfaceKey?.() || (resolveOceanConfig().surface === 'random' ? (lastRolledSurface || 'smoke') : resolveOceanConfig().surface),
    setParam(key, value) {
      if (!Object.prototype.hasOwnProperty.call(OCEAN_DEFAULTS, key)) return resolveOceanConfig();
      const clean = sanitizeOceanParam(key, value, OCEAN_DEFAULTS[key]);
      const next = { ...oceanOverrides };
      if (clean === OCEAN_DEFAULTS[key]) delete next[key];
      else next[key] = clean;
      return commitOceanOverrides(next, key);
    },
    rerollSurface() {
      return liveStageCtrl?.rerollSurface?.() || pickRandomSurface(lastRolledSurface);
    },
    openTuner: () => Boolean(liveStageCtrl?.openTuner?.()),
    closeTuner: () => { liveStageCtrl?.closeTuner?.(); },
    resetAll: () => commitOceanOverrides({}, 'resetAll'),
    onChange(cb) {
      if (typeof cb !== 'function') return () => {};
      oceanListeners.add(cb);
      return () => oceanListeners.delete(cb);
    },
  };
  Hakiaura.homeOcean = homeOceanApi;

  // ============================================================
  // On-Demand Whale Atlas Hydration via Sidecar Bridge
  // ============================================================
  let cachedAtlasImg = null;
  let atlasLoadingPromise = null;
  let resolveAtlasWaiter = null;

  const unsubOceanAtlas = Hakiaura.onHomeOceanAtlasUpdate?.((payload) => {
    if (!resolveAtlasWaiter) return;
    const fn = resolveAtlasWaiter;
    resolveAtlasWaiter = null;
    fn(payload);
  }) || null;

  const ensureWhaleAtlasImage = () => {
    if (cachedAtlasImg) return Promise.resolve(cachedAtlasImg);
    if (atlasLoadingPromise) return atlasLoadingPromise;

    atlasLoadingPromise = new Promise((resolve) => {
      const decodeUrl = (url) => {
        if (!url) {
          atlasLoadingPromise = null;
          resolve(null);
          return;
        }
        const img = new Image();
        img.onload = () => {
          cachedAtlasImg = img;
          atlasLoadingPromise = null;
          resolve(img);
        };
        img.onerror = () => {
          atlasLoadingPromise = null;
          resolve(null);
        };
        img.src = url;
      };

      let settled = false;
      resolveAtlasWaiter = (payload) => {
        if (settled) return;
        settled = true;
        decodeUrl(payload && payload.ok ? payload.url : '');
      };

      const sent = Hakiaura.requestHomeOceanAtlas?.();
      if (!sent) {
        settled = true;
        resolveAtlasWaiter = null;
        atlasLoadingPromise = null;
        resolve(null);
        return;
      }

      setTimeout(() => {
        if (!settled) {
          settled = true;
          resolveAtlasWaiter = null;
          atlasLoadingPromise = null;
          resolve(null);
        }
      }, 5000);
    });

    return atlasLoadingPromise;
  };

  // ============================================================
  // Pure Math 3/4 Perspective Humpback Sonar Dot-Rim Point Generator
  // (No hidden SVG DOM needed; exact cubic Bezier curve sampling)
  // ============================================================
  const WHALE_VB_W = 360;
  const WHALE_VB_H = 180;

  const WHALE_BODY_PTS = [
    [311.5, 25.0], [328.6, 25.3], [340.8, 33.8], [342.8, 40.0], [339.4, 48.2],
    [314.1, 82.3], [286.2, 103.3], [265.4, 113.8], [252.8, 117.6],
    [233.8, 131.3], [229.8, 131.0], [231.5, 123.6], [230.1, 122.1],
    [195.8, 124.5], [183.2, 131.9], [175.8, 143.3], [166.0, 146.1], [159.2, 150.4], [152.9, 154.8], [148.5, 152.8],
    [149.9, 143.8], [154.0, 136.5], [167.0, 123.2], [166.8, 120.1],
    [132.1, 110.9], [98.0, 91.0], [77.4, 76.6], [50.8, 73.2], [31.4, 62.0],
    [17.0, 62.4], [27.7, 58.4], [36.8, 58.5], [58.5, 64.2], [71.1, 60.2], [94.2, 62.4],
    [104.1, 56.7], [101.7, 61.7], [90.1, 70.2], [90.1, 73.0], [100.9, 78.5], [125.3, 80.8],
    [138.9, 78.7], [140.3, 73.8], [155.2, 73.3],
    [184.5, 62.5], [220.0, 53.5], [252.0, 42.5], [282.0, 31.5],
  ];
  const WHALE_SHARP_IDX = new Set([9, 10, 11, 12, 18, 19, 23, 29, 35, 36, 42]);

  const evalCubic = (p0, c1, c2, p3, u) => {
    const m = 1 - u;
    const mm = m * m;
    const uu = u * u;
    const x = mm * m * p0[0] + 3 * mm * u * c1[0] + 3 * m * uu * c2[0] + uu * u * p3[0];
    const y = mm * m * p0[1] + 3 * mm * u * c1[1] + 3 * m * uu * c2[1] + uu * u * p3[1];
    const tx = 3 * mm * (c1[0] - p0[0]) + 6 * m * u * (c2[0] - c1[0]) + 3 * uu * (p3[0] - c2[0]);
    const ty = 3 * mm * (c1[1] - p0[1]) + 6 * m * u * (c2[1] - c1[1]) + 3 * uu * (p3[1] - c2[1]);
    return { x, y, tx, ty };
  };

  let cachedSonarParticles = null;
  const getSonarWhaleParticles = () => {
    if (cachedSonarParticles) return cachedSonarParticles;
    const particles = [];
    let seed = 0x51a7c3;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    const sampleSegments = (segments, stepPx, role, sprayCount = 0) => {
      for (const [p0, c1, c2, p3] of segments) {
        // Approximate arc length via 8-chord polygon
        let approxLen = 0;
        let prevX = p0[0];
        let prevY = p0[1];
        for (let k = 1; k <= 8; k += 1) {
          const pt = evalCubic(p0, c1, c2, p3, k / 8);
          approxLen += Math.hypot(pt.x - prevX, pt.y - prevY);
          prevX = pt.x;
          prevY = pt.y;
        }
        const steps = Math.max(2, Math.round(approxLen / stepPx));
        for (let i = 0; i < steps; i += 1) {
          const u = i / steps;
          const pt = evalCubic(p0, c1, c2, p3, u);
          const tl = Math.hypot(pt.tx, pt.ty) || 1;
          const tx = pt.tx / tl;
          const ty = pt.ty / tl;
          const nx = -ty;
          const ny = tx;

          const baseSize = role === 'main' ? (1.2 + rand() * 0.72) : (role === 'fin' ? (1.05 + rand() * 0.5) : (0.82 + rand() * 0.35));
          const baseAlpha = role === 'main' ? (0.74 + rand() * 0.26) : (role === 'fin' ? (0.62 + rand() * 0.26) : (0.34 + rand() * 0.24));

          particles.push({
            x: pt.x,
            y: pt.y,
            nx,
            ny,
            r: baseSize,
            alpha: baseAlpha,
            phase: rand() * Math.PI * 2,
            speed: 1.2 + rand() * 1.6,
            tAlong: pt.x / WHALE_VB_W,
            isSpray: false,
            isEye: false,
            drift: 0,
          });

          for (let s = 0; s < sprayCount; s += 1) {
            if (rand() > 0.50) continue;
            const dist = 2.4 + Math.pow(rand(), 1.85) * 14.5;
            const side = rand() > 0.28 ? -1 : 1;
            const jitter = (rand() - 0.5) * 4.5;
            particles.push({
              x: pt.x + nx * dist * side + tx * jitter,
              y: pt.y + ny * dist * side + ty * jitter,
              nx: nx * side,
              ny: ny * side,
              r: 0.7 + rand() * 0.75,
              alpha: (0.16 + rand() * 0.34) * (1 - dist / 18),
              phase: rand() * Math.PI * 2,
              speed: 0.9 + rand() * 1.4,
              tAlong: pt.x / WHALE_VB_W,
              isSpray: true,
              isEye: false,
              drift: 1.4 + rand() * 2.8,
            });
          }
        }
      }
    };

    // Build closed Catmull-Rom -> Cubic Bezier outer silhouette segments
    const bodySegs = [];
    const n = WHALE_BODY_PTS.length;
    for (let i = 0; i < n; i += 1) {
      const p0 = WHALE_BODY_PTS[(i - 1 + n) % n];
      const p1 = WHALE_BODY_PTS[i];
      const p2 = WHALE_BODY_PTS[(i + 1) % n];
      const p3 = WHALE_BODY_PTS[(i + 2) % n];
      const t1 = WHALE_SHARP_IDX.has(i) ? 0.18 : 0.5;
      const t2 = WHALE_SHARP_IDX.has((i + 1) % n) ? 0.18 : 0.5;
      bodySegs.push([
        p1,
        [p1[0] + (p2[0] - p0[0]) * (t1 / 3), p1[1] + (p2[1] - p0[1]) * (t1 / 3)],
        [p2[0] - (p3[0] - p1[0]) * (t2 / 3), p2[1] - (p3[1] - p1[1]) * (t2 / 3)],
        p2,
      ]);
    }
    sampleSegments(bodySegs, 3.4, 'main', 2);

    // Near pectoral fin shoulder integration arc
    sampleSegments([
      [[166.8, 120.1], [180, 107.5], [195, 99.8], [209.5, 101.4]],
      [[209.5, 101.4], [215.2, 102.2], [215.6, 109.5], [206, 117.2]],
      [[206, 117.2], [201.5, 120.8], [198.5, 123.0], [195.8, 124.5]],
    ], 3.8, 'fin', 1);

    // 3/4 perspective long jaw / mouth line
    sampleSegments([
      [[341.8, 39.2], [316, 44.5], [286, 52.5], [256, 64.5]],
      [[256, 64.5], [244, 69.5], [232, 74.2], [222, 77.6]],
    ], 4.2, 'fin', 0);

    // Horizontal tail fluke perspective ridge
    sampleSegments([
      [[22, 61.5], [40, 62.5], [58, 67.5], [75, 68.5]],
      [[75, 68.5], [86, 68.8], [95, 64.5], [102, 58.2]],
    ], 4.6, 'detail', 0);

    // 3 sweeping 3D ventral throat pleats
    sampleSegments([
      [[332, 51], [306, 66], [275, 81], [232, 91.5]],
      [[232, 91.5], [221, 94], [214, 95], [206, 94.5]],
    ], 5.0, 'detail', 0);
    sampleSegments([[[322, 66], [298, 81], [268, 94.5], [224, 102.5]]], 5.4, 'detail', 0);
    sampleSegments([[[308, 81], [285, 95], [258, 106], [222, 111.5]]], 5.8, 'detail', 0);

    // Expressive upper eyelid
    sampleSegments([[[241.5, 64.2], [245.5, 61.0], [251.5, 61.3], [254.6, 64.4]]], 3.2, 'fin', 0);

    // Starlight eye + 5 rostrum tubercles
    particles.push({
      x: 248.2, y: 64.5, nx: 0, ny: -1, r: 2.25, alpha: 1.0,
      phase: 0, speed: 2.2, tAlong: 0.85, isSpray: false, isEye: true, drift: 0,
    });
    for (const [tx, ty] of [[268, 41.5], [282, 36.2], [296, 32.0], [311, 29.0], [325, 28.2]]) {
      particles.push({
        x: tx, y: ty, nx: 0, ny: -1, r: 1.65, alpha: 0.88,
        phase: rand() * Math.PI * 2, speed: 1.8, tAlong: tx / WHALE_VB_W,
        isSpray: false, isEye: true, drift: 0,
      });
    }

    cachedSonarParticles = particles;
    return particles;
  };

  // ============================================================
  // Unified Single-Pass WebGL2 Ocean Waves (7 Surfaces) + Breach Whale Shader
  // ============================================================
  const OCEAN_FS = `#version 300 es
  precision highp float;
  precision highp int;

  out vec4 o;

  uniform vec2 R;
  uniform float unit;
  uniform float time;
  uniform float size;
  uniform float tex;
  uniform float uWaveY;
  uniform float uWaveMix;
  uniform float uIsLight;
  uniform float uStatsDim;
  uniform int surf;
  uniform vec3 K[6];
  uniform vec3 uBgBase;

  uniform float uBreachAge;
  uniform float uBreachAmp;
  uniform float uBreachX;
  uniform float uPulseAge;
  uniform float uPulseAmp;
  uniform vec2 uMouseCss;
  uniform float uMouseActive;
  uniform float uDotGridOn;
  uniform vec3 uDotBaseCol;
  uniform vec3 uDotGlowCol;

  uniform sampler2D uAtlasTex;
  uniform sampler2D uCodeTex;
  uniform float uWhaleActive;
  uniform int uWhaleMode;
  uniform int uWhaleFrame;
  uniform float uWhaleFade;
  uniform float uWhaleOpacity;
  uniform vec4 uWhaleRect;
  uniform vec3 uWhaleInk;
  uniform vec3 uWhaleHi;
  uniform vec3 uWhaleWarm;

  const float TAU = 6.2831853;

  float h1(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
      mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x),
      mix(h1(i + vec2(0.0, 1.0)), h1(i + 1.0), f.x),
      f.y
    );
  }

  float soft(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) {
      s += a * vn(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
      a *= 0.42;
    }
    return s / 0.84;
  }

  vec3 toLin(vec3 c) {
    return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  }

  vec3 toS(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }

  vec3 lab(vec3 c) {
    c = toLin(c);
    vec3 m = pow(mat3(0.4122, 0.2119, 0.0883, 0.5363, 0.6807, 0.2817, 0.0514, 0.1074, 0.63) * c, vec3(1.0 / 3.0));
    return mat3(0.2105, 1.978, 0.0259, 0.7936, -2.4286, 0.7828, -0.0041, 0.4506, -0.8087) * m;
  }

  vec3 unlab(vec3 l) {
    vec3 m = mat3(1.0, 1.0, 1.0, 0.3963, -0.1056, -0.0895, 0.2158, -0.0639, -1.2915) * l;
    m = m * m * m;
    return toS(mat3(4.0767, -1.2684, -0.0042, -3.3077, 2.6098, -0.7034, 0.231, -0.3413, 1.7076) * m);
  }

  vec3 ramp(float t) {
    t = clamp(t, 0.0, 4.9999);
    int i = int(t);
    float f = fract(t);
    f = mix(f, f * f * (3.0 - 2.0 * f), 0.6);
    return unlab(mix(lab(K[i]), lab(K[i + 1]), f));
  }

  float seg(float s, float a, float b) {
    return clamp((s - a) / (b - a), 0.0, 1.0);
  }

  float ph(float n) {
    return TAU * n * time / 36.0;
  }

  vec2 P(vec2 px) {
    vec2 c = vec2(0.5 * R.x / R.y, uWaveY);
    return (px / R.y - c) / size + c;
  }

  float mid(float x) {
    float baseWave = uWaveY
      + 0.115 * sin(x * 4.6 - ph(4.0) + 0.6)
      + 0.045 * sin(x * 8.6 - ph(7.0) + 2.0)
      + 0.020 * sin(x * 2.0 + ph(3.0));

    // Smooth C-infinity breach shockwave radiating outward from whale jump origin
    if (uBreachAmp > 0.002 && uBreachAge < 6.0) {
      float dxRaw = x - uBreachX;
      float dxSmooth = sqrt(dxRaw * dxRaw + 0.022);
      float env = exp(-dxRaw * dxRaw * 4.2) * exp(-uBreachAge * 0.95);
      float onset = smoothstep(0.0, 0.18, uBreachAge);
      baseWave -= cos(dxSmooth * 11.0 - uBreachAge * 7.2) * 0.040 * uBreachAmp * env * onset;
    }

    // Gentle composer typing / send tide swell
    if (uPulseAmp > 0.002 && uPulseAge < 3.0) {
      float envP = exp(-uPulseAge * 1.9) * smoothstep(0.0, 0.12, uPulseAge);
      baseWave -= sin(x * 7.0 - uPulseAge * 6.5) * 0.018 * uPulseAmp * envP;
    }

    return baseWave;
  }

  float ribbon(vec2 p) {
    float e = 0.004;
    float sl = (mid(p.x + e) - mid(p.x - e)) / (2.0 * e);
    float w = 0.40 + 0.07 * sin(p.x * 3.0 + ph(5.0));
    return (p.y - mid(p.x)) / w / sqrt(1.0 + sl * sl * 0.6);
  }

  float TS(float s) {
    return seg(s, -0.42, -0.2)
      + seg(s, -0.2, 0.0)
      + seg(s, 0.0, 0.24)
      + seg(s, 0.24, 0.56)
      + seg(s, 0.56, 1.2);
  }

  float S(vec2 p) { return ribbon(p); }
  float T(vec2 px) { return TS(S(P(px))); }
  float D(vec2 q, float m) { return q.y - mid(q.x) * m; }

  float bayer(vec2 c) {
    ivec2 p = ivec2(mod(c, 8.0));
    int v = 0;
    for (int i = 0; i < 3; i++) {
      int x = (p.x >> i) & 1;
      int y = (p.y >> i) & 1;
      v += ((x ^ y) * 2 + y) << (2 * (2 - i));
    }
    return (float(v) + 0.5) / 64.0;
  }

  vec3 halftone(vec2 px) {
    float z = 15.0 * tex;
    float a = 0.5;
    float aa = 0.6 / (z * unit);
    mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
    vec2 u = r * px / z;
    vec2 c = floor(u);
    float v[9];
    float lo = 1e9;
    for (int i = 0; i < 9; i++) {
      v[i] = T(transpose(r) * (c + vec2(float(i % 3 - 1), float(i / 3 - 1)) + 0.5) * z);
      lo = min(lo, floor(v[i]));
    }
    vec3 res = K[int(clamp(lo, 0.0, 5.0))];
    for (float k = 0.0; k < 3.0; k++) {
      for (int i = 0; i < 9; i++) {
        float p = v[i] - lo - k;
        if (p <= 0.0) continue;
        res = mix(
          res,
          K[int(clamp(lo + k + 1.0, 0.0, 5.0))],
          smoothstep(aa, -aa, length(u - c - vec2(float(i % 3 - 1), float(i / 3 - 1)) - 0.5) - sqrt(clamp(p, 0.0, 1.0)) * 0.74)
        );
      }
    }
    return res;
  }

  vec3 evalSurface(vec2 px) {
    vec3 c;
    if (surf == 9) {
      c = ramp(T(px));
    } else if (surf == 7) {
      vec2 g = floor(px / (1.5 * tex));
      float n = h1(g) + h1(g + 91.7) - 1.0;
      c = ramp(TS(S(P(px)) + n * 0.27)) + (h1(g + 17.0) - 0.5) * 0.1;
    } else if (surf == 4) {
      float z = 4.5 * tex;
      vec2 g = floor(px / z);
      c = K[int(min(floor(T((g + 0.5) * z) + bayer(g)), 5.0))];
    } else if (surf == 5) {
      float z = min(R.x, R.y) / 16.0 * tex;
      c = ramp(T((floor(px / z) + 0.5) * z));
    } else if (surf == 3) {
      c = halftone(px);
    } else if (surf == 6) {
      vec2 q = P(px);
      float n = R.y * size / (10.9 * tex);
      float d = D(q, 0.92);
      float l = d * n + (soft(q * 3.2 + vec2(0.0, time * 0.12)) - 0.5) * 9.0 + 2.0 * sin(q.x * 7.0 + time * 0.9);
      float t = T(px);
      float w = length(vec2(dFdx(l), dFdy(l)));
      float e = smoothstep(0.02, 0.9, min(t, 5.0 - t));
      float th = mix(0.06, 0.36, e);
      c = mix(K[0], ramp(t), smoothstep(w, -w, abs(fract(l) - 0.5) - th));
    } else {
      // Smoke (4-layer FBM wave mist, surf == 1)
      vec2 p = px / R.y / tex;
      vec2 u = p * 2.5 + vec2(0.0, time * 0.16);
      vec2 w = vec2(soft(u + 3.1), soft(u + vec2(8.3, 2.8))) - 0.5;
      u = u * 1.3 + w * 0.5;
      float n = soft(u);
      float n2 = soft(u + vec2(-0.03, 0.13));
      float m = soft(p * 8.0 + vec2(0.0, time * 0.42) + w * 1.4);
      float q = S(P(px) + vec2(0.0, (n - 0.5) * 0.42 + (m - 0.5) * 0.12));
      float b = smoothstep(-0.6, -0.12, q) * smoothstep(1.7, 0.5, q);
      float lit = clamp(0.62 + (n - n2) * 3.8 + (m - 0.5) * 0.9, 0.0, 1.0);
      float t = TS(q);
      t += (1.0 - lit) * 0.95 * smoothstep(1.9, 3.1, t) * smoothstep(4.4, 3.4, t);
      float warm = smoothstep(1.1, 1.9, t) * smoothstep(4.3, 3.6, t);
      float dd = b * mix(mix(0.38, 0.8, warm), 1.0, lit);
      if (uIsLight > 0.5) {
        c = mix(K[0], ramp(clamp(t, 0.95, 4.2)), clamp(pow(dd, 1.15), 0.0, 1.0));
      } else {
        c = toS(toLin(ramp(clamp(t, 0.95, 4.2))) * pow(dd, 1.7) + toLin(K[0]) * (1.0 - min(dd, 1.0)));
      }
    }

    if (surf < 3 || surf > 5) {
      c += (h1(gl_FragCoord.xy) + h1(gl_FragCoord.xy + 5.0) - 1.0) / 170.0;
    }
    return clamp(c, 0.0, 1.0);
  }

  void main() {
    vec2 px = vec2(gl_FragCoord.x, R.y * unit - gl_FragCoord.y) / unit;

    // 1. Wave surface blended smoothly against active Hakiaura canvas
    vec3 waveCol = evalSurface(px);
    float statsFactor = mix(1.0, 0.36, uStatsDim);
    vec3 col = mix(uBgBase, waveCol, uWaveMix * statsFactor);

    // 2. Subtle Hakiaura 12px theme dot matrix with pointer glow
    if (uDotGridOn > 0.5) {
      float pitch = 12.0;
      vec2 dotLocal = mod(px, pitch) - 0.5 * pitch;
      float dotDist = length(dotLocal);
      float dotMask = 1.0 - smoothstep(0.52, 1.05, dotDist);
      if (dotMask > 0.002) {
        vec2 dotCenter = px - dotLocal;
        float mNorm = clamp(1.0 - length(dotCenter - uMouseCss) / 150.0, 0.0, 1.0);
        float spot = pow(mNorm, 2.2) * uMouseActive;
        float baseA = mix(0.055, 0.11, uIsLight) * mix(1.0, 0.4, uStatsDim);
        float glowA = mix(0.20, 0.22, uIsLight) * spot;
        col = mix(col, uDotBaseCol, dotMask * baseA);
        col = mix(col, uDotGlowCol, dotMask * glowA);
      }
    }

    // 3. GPU Breach Whale (Ocean-Glow fluorescent tinting)
    if (uWhaleActive > 0.5 && uWhaleFade > 0.001) {
      vec2 rel = (px - uWhaleRect.xy) / max(uWhaleRect.zw, vec2(1.0));
      if (rel.x >= 0.0 && rel.x <= 1.0 && rel.y >= 0.0 && rel.y <= 1.0) {
        int colIdx = uWhaleFrame % 12;
        int rowIdx = uWhaleFrame / 12;
        ivec2 frameOrigin = ivec2(colIdx * 192, rowIdx * 108);

        float whaleCov = 0.0;
        float radiusHint = 0.5;

        if (uWhaleMode == 0) {
          vec2 gridPos = rel * vec2(192.0, 108.0);
          ivec2 baseCell = ivec2(floor(gridPos));
          float cellPx = uWhaleRect.z / 192.0;
          float aa = clamp(1.05 / max(cellPx, 1.0), 0.05, 0.35);

          float maxCov = 0.0;
          float sumCov = 0.0;
          float maxRad = 0.0;

          for (int dy = -1; dy <= 1; dy++) {
            for (int dx = -1; dx <= 1; dx++) {
              ivec2 c = baseCell + ivec2(dx, dy);
              if (c.x < 0 || c.x >= 192 || c.y < 0 || c.y >= 108) continue;
              vec2 rg = texelFetch(uAtlasTex, frameOrigin + c, 0).rg;
              if (rg.g < 0.015) continue;
              float d = length(gridPos - (vec2(c) + 0.5));
              float circle = smoothstep(rg.r + aa, rg.r - aa, d);
              float cov = circle * rg.g;
              if (cov > maxCov) {
                maxCov = cov;
                maxRad = rg.r;
              }
              sumCov += cov * 0.18;
            }
          }
          whaleCov = clamp(maxCov + min(sumCov, 0.22), 0.0, 1.0);
          radiusHint = maxRad;
        } else {
          vec2 clampedRel = clamp(rel, vec2(0.5 / 192.0, 0.5 / 108.0), vec2(191.5 / 192.0, 107.5 / 108.0));
          vec2 atlasUv = (vec2(float(colIdx), float(rowIdx)) + clampedRel) / vec2(12.0, 12.0);
          float matteG = texture(uAtlasTex, atlasUv).g;
          float textAlpha = texture(uCodeTex, rel).a;
          whaleCov = textAlpha * matteG * mix(1.55, 1.85, uIsLight);
          radiusHint = matteG;
        }

        if (whaleCov > 0.002) {
          vec3 crestMix = mix(uWhaleInk, uWhaleHi, smoothstep(0.18, 0.85, radiusHint));
          vec3 warmSpark = mix(crestMix, uWhaleWarm, smoothstep(0.55, 0.95, rel.y) * 0.42);
          vec3 whaleCol = (uIsLight > 0.5)
            ? mix(warmSpark, waveCol * 0.72, 0.24)
            : mix(warmSpark, max(waveCol, warmSpark), 0.36);

          float finalA = clamp(whaleCov * uWhaleFade * uWhaleOpacity, 0.0, 0.96);
          col = mix(col, whaleCol, finalA);
        }
      }
    }

    o = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  const buildCodeCanvas = (width, height) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.ceil(width * dpr));
    c.height = Math.max(64, Math.ceil(height * dpr));
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#ffffff';
    const fontSize = 8;
    ctx.font = `500 ${fontSize}px "Cascadia Mono", "JetBrains Mono", Consolas, monospace`;
    ctx.textBaseline = 'middle';

    let seed = 0x9e3779b9;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };

    for (let y = fontSize; y < height; y += fontSize * 1.28) {
      for (let x = -random() * fontSize * 10; x < width;) {
        const text = HAKIAURA_CODE_PHRASES[Math.floor(random() * HAKIAURA_CODE_PHRASES.length)];
        const room = ctx.measureText(text).width;
        ctx.globalAlpha = 0.62 + random() * 0.38;
        ctx.fillText(text, x, y);
        x += room + fontSize * (0.4 + random() * 0.7);
      }
    }
    ctx.globalAlpha = 1;
    return c;
  };

  const formatSliderVal = (val, step) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return '0';
    return step >= 0.05 ? n.toFixed(2) : n.toFixed(2);
  };

  // ============================================================
  // Mount Ocean & Whale Home Stage Instance
  // ============================================================
  const mountOceanWhaleStage = (host) => {
    const {
      homeRoot,
      stageEl,
      getHeroAnchorEl,
      setHeroStageActive,
      setEmblemHover,
      isStatsEnabled,
      isInteractiveTarget,
    } = host;

    // 1. Background Ocean + Breach Whale WebGL2 canvas (z=0 inside stageEl)
    const oceanCanvas = document.createElement('canvas');
    oceanCanvas.className = OCEAN_CANVAS_CLASS;
    oceanCanvas.setAttribute('data-hakiaura-own', '1');
    oceanCanvas.setAttribute('aria-hidden', 'true');
    stageEl.appendChild(oceanCanvas);

    // 2. Foreground Sonar Dot-Rim Humpback Whale Emblem canvas (z=2 inside homeRoot)
    const emblemCanvas = document.createElement('canvas');
    emblemCanvas.className = EMBLEM_CANVAS_CLASS;
    emblemCanvas.setAttribute('data-hakiaura-own', '1');
    emblemCanvas.setAttribute('aria-hidden', 'true');
    homeRoot.appendChild(emblemCanvas);

    const gl = oceanCanvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    });
    const emblemCtx = emblemCanvas.getContext('2d');

    let prog = null;
    let vao = null;
    let loc = null;
    let atlasTex = null;
    let codeTex = null;
    let atlasUploaded = false;
    let webglDead = !gl;

    let cfg = resolveOceanConfig();
    // Pick a fresh random surface on each home mount when surface === 'random'
    let rolledSurfaceKey = pickRandomSurface(lastRolledSurface);
    const getEffectiveSurfaceKey = () => (cfg.surface === 'random' ? rolledSurfaceKey : cfg.surface);
    const getEffectiveSurfaceId = () => SURFACE_ID_MAP[getEffectiveSurfaceKey()] ?? 1;

    let cssW = 0;
    let cssH = 0;
    let bufW = 0;
    let bufH = 0;
    let dpr = 1;
    let cachedRect = null;
    let whaleRect = [0, 0, 800, 450];
    let codeTexWidth = 0;

    // Smoothed emblem geometry (glides smoothly into Orbital Stats core slot!)
    let emblemCx = 0;
    let emblemCy = 0;
    let emblemW = 320;
    let targetCx = 0;
    let targetCy = 0;
    let targetW = 320;
    let snappedInitial = false;
    let statsStageOpen = false;
    let statsCoreCss = null;

    let paletteCache = null;
    let dotGridOn = Boolean(Hakiaura.getPref('dotGrid', true));
    let paused = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    let disposed = false;
    let drawnOnce = false;
    let bufferDirty = false;
    let rafId = 0;
    let lastNow = performance.now();
    let lastPaint = 0;
    let simTime = 16.4;

    // Interaction & animation state
    let mouseCssX = -9999;
    let mouseCssY = -9999;
    let smoothCssX = 0;
    let smoothCssY = 0;
    let mouseActive = 0;
    let mouseTarget = 0;
    let hoverAmt = 0;
    let hoverTarget = 0;
    let statsDim = 0;
    let emblemDim = 0;

    let breachAge = 10;
    let breachAmp = 0;
    let breachX = 0.7;
    let pulseAge = 10;
    let pulseAmp = 0;

    // Whale breach state: starts 'code' so first blank click flips to 'dots'
    let whalePlaying = false;
    let whaleMode = 'code';
    let whaleStartAt = 0;
    let whaleCenterXCss = null;

    // Live Tuner drawer state (mirrors 62-home-stats.js floating right-side drawer)
    let tunerEl = null;
    let tunerOpen = false;
    let tunerRefs = null;

    const readThemePalette = () => {
      const rootEl = document.documentElement;
      const cs = getComputedStyle(rootEl);
      const isLight = rootEl.getAttribute('data-hakiaura-scheme') === 'light';
      const canvas = parseCssColor01(
        cs.getPropertyValue('--hakiaura-canvas'),
        isLight ? [244 / 255, 247 / 255, 250 / 255] : [15 / 255, 22 / 255, 32 / 255],
      );
      const accent = parseCssColor01(
        cs.getPropertyValue('--hakiaura-accent'),
        isLight ? [37 / 255, 111 / 255, 168 / 255] : [92 / 255, 174 / 255, 224 / 255],
      );
      const accentBright = parseCssColor01(
        cs.getPropertyValue('--hakiaura-accent-bright'),
        isLight ? [53 / 255, 132 / 255, 191 / 255] : [125 / 255, 196 / 255, 238 / 255],
      );
      const accentDeep = parseCssColor01(
        cs.getPropertyValue('--hakiaura-accent-deep'),
        isLight ? [27 / 255, 84 / 255, 130 / 255] : [43 / 255, 100 / 255, 140 / 255],
      );
      const secondary = parseCssColor01(
        cs.getPropertyValue('--hakiaura-gold'),
        isLight ? [184 / 255, 137 / 255, 70 / 255] : [232 / 255, 168 / 255, 174 / 255],
      );
      const highlight = parseCssColor01(
        cs.getPropertyValue('--hakiaura-highlight'),
        isLight ? [1, 1, 1] : [236 / 255, 246 / 255, 1],
      );
      const dotBase = parseCssColor01(
        cs.getPropertyValue('--hakiaura-dot-base-rgb'),
        isLight ? [91 / 255, 127 / 255, 161 / 255] : [142 / 255, 188 / 255, 224 / 255],
      );
      const dotGlow = parseCssColor01(
        cs.getPropertyValue('--hakiaura-dot-glow-rgb'),
        isLight ? accent : secondary,
      );
      const whaleInk = parseCssColor01(
        cs.getPropertyValue('--hakiaura-home-hakimi-ink'),
        isLight ? accentDeep : accentBright,
      );
      const whaleHi = parseCssColor01(
        cs.getPropertyValue('--hakiaura-home-hakimi-hi'),
        isLight ? accent : highlight,
      );
      const whaleWarm = parseCssColor01(
        cs.getPropertyValue('--hakiaura-home-hakimi-warm'),
        secondary,
      );

      // OKLab 6-stop ocean ramp derived strictly from the active Hakiaura theme
      const stopsRgb = isLight
        ? [
            canvas,
            mixRgb01(canvas, accentBright, 0.24),
            mixRgb01(canvas, accent, 0.54),
            accent,
            secondary,
            canvas,
          ]
        : [
            canvas,
            mixRgb01(canvas, accentDeep, 0.58),
            accentDeep,
            accentBright,
            secondary,
            canvas,
          ];
      const stopsFlat = new Float32Array(18);
      for (let i = 0; i < 6; i += 1) {
        stopsFlat[i * 3] = stopsRgb[i][0];
        stopsFlat[i * 3 + 1] = stopsRgb[i][1];
        stopsFlat[i * 3 + 2] = stopsRgb[i][2];
      }

      return {
        isLight: isLight ? 1.0 : 0.0,
        canvas,
        stopsFlat,
        dotBase,
        dotGlow,
        whaleInk,
        whaleHi,
        whaleWarm,
      };
    };

    const getThemePalette = () => {
      if (!paletteCache) paletteCache = readThemePalette();
      return paletteCache;
    };

    const makeDummyTex = () => {
      const texObj = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texObj);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      return texObj;
    };

    const uploadAtlasToGl = (img) => {
      if (webglDead || !gl || !atlasTex || !img) return;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      atlasUploaded = true;
    };

    const refreshCodeTexture = () => {
      if (webglDead || !gl || !codeTex) return;
      const targetW = Math.round(whaleRect[2]);
      const targetH = Math.round(whaleRect[3]);
      if (targetW <= 0 || targetH <= 0) return;
      if (Math.abs(targetW - codeTexWidth) < 24 && codeTexWidth > 0) return;
      codeTexWidth = targetW;
      const c = buildCodeCanvas(targetW, targetH);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, codeTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      c.width = 0;
      c.height = 0;
    };

    const buildGlResources = () => {
      if (!gl) {
        webglDead = true;
        return;
      }
      try {
        prog = createProgram(gl, FULL_VS, OCEAN_FS);
        vao = gl.createVertexArray();
        atlasTex = makeDummyTex();
        codeTex = makeDummyTex();
        atlasUploaded = false;
        codeTexWidth = 0;

        loc = Object.fromEntries([
          'R', 'unit', 'time', 'size', 'tex', 'uWaveY', 'uWaveMix', 'uIsLight',
          'uStatsDim', 'surf', 'uBgBase', 'uBreachAge', 'uBreachAmp', 'uBreachX',
          'uPulseAge', 'uPulseAmp', 'uMouseCss', 'uMouseActive', 'uDotGridOn',
          'uDotBaseCol', 'uDotGlowCol', 'uAtlasTex', 'uCodeTex', 'uWhaleActive',
          'uWhaleMode', 'uWhaleFrame', 'uWhaleFade', 'uWhaleOpacity', 'uWhaleRect',
          'uWhaleInk', 'uWhaleHi', 'uWhaleWarm',
        ].map((n) => [n, gl.getUniformLocation(prog, n)]));
        loc.K = gl.getUniformLocation(prog, 'K[0]');

        if (cachedAtlasImg) uploadAtlasToGl(cachedAtlasImg);
      } catch (err) {
        console.warn('[hakiaura] ocean home stage WebGL2 init failed:', err);
        webglDead = true;
      }
    };

    const deleteGlResources = () => {
      try {
        if (gl) {
          if (prog) gl.deleteProgram(prog);
          if (vao) gl.deleteVertexArray(vao);
          if (atlasTex) gl.deleteTexture(atlasTex);
          if (codeTex) gl.deleteTexture(codeTex);
        }
      } catch {}
      prog = null;
      vao = null;
      atlasTex = null;
      codeTex = null;
      atlasUploaded = false;
    };

    const computeWhaleRect = () => {
      if (cssW <= 0 || cssH <= 0) return;
      const sceneW = Math.min(Math.max(cssW * 0.86, 660), cssH * 1.55, 1140) * 1.06;
      const sceneH = (sceneW * ATLAS.height) / ATLAS.width;
      const cx = whaleCenterXCss !== null
        ? Math.max(sceneW * 0.32, Math.min(cssW - sceneW * 0.32, whaleCenterXCss))
        : cssW * 0.5;
      const left = cx - sceneW * 0.5;
      const horizonY = cssH * cfg.waveY;
      const top = Math.max(cssH * 0.04, Math.min(cssH * 0.42, horizonY - sceneH * 0.72));
      whaleRect = [left, top, sceneW, sceneH];
    };

    const syncAnchorGeometry = () => {
      if (cssW <= 0 || cssH <= 0) return;
      const homeRect = homeRoot.getBoundingClientRect();
      cachedRect = homeRect;

      if (statsStageOpen && statsCoreCss) {
        targetCx = statsCoreCss.cxCss;
        targetCy = statsCoreCss.cyCss;
        targetW = Math.max(150, Math.min(252, statsCoreCss.radiusCss * 2.25));
        return;
      }

      const anchor = typeof getHeroAnchorEl === 'function' ? getHeroAnchorEl() : null;
      if (anchor && anchor.isConnected) {
        const ar = anchor.getBoundingClientRect();
        if (ar.width > 30 && ar.height > 20 && homeRect.width > 0 && homeRect.height > 0) {
          targetCx = ar.left + ar.width * 0.5 - homeRect.left;
          targetCy = ar.top + ar.height * 0.5 - homeRect.top;
          targetW = Math.min(ar.width, ar.height * 2.05);
          if (!snappedInitial) {
            emblemCx = targetCx;
            emblemCy = targetCy;
            emblemW = targetW;
            snappedInitial = true;
          }
          return;
        }
      }

      targetCx = cssW * 0.5;
      targetCy = cssH * 0.25;
      targetW = Math.min(340, Math.max(220, cssW * 0.28));
      if (!snappedInitial) {
        emblemCx = targetCx;
        emblemCy = targetCy;
        emblemW = targetW;
      }
    };

    const applyBufferSize = (W, H) => {
      if (webglDead || W <= 0 || H <= 0) return false;
      let resized = false;
      if (oceanCanvas.width !== W || oceanCanvas.height !== H) {
        oceanCanvas.width = W;
        oceanCanvas.height = H;
        gl.viewport(0, 0, W, H);
        resized = true;
      }
      if (emblemCtx && (emblemCanvas.width !== W || emblemCanvas.height !== H)) {
        emblemCanvas.width = W;
        emblemCanvas.height = H;
        resized = true;
      }
      return resized;
    };

    const releaseBackingStore = () => {
      if (oceanCanvas.width !== 0 || oceanCanvas.height !== 0) {
        oceanCanvas.width = 0;
        oceanCanvas.height = 0;
      }
      if (emblemCanvas.width !== 0 || emblemCanvas.height !== 0) {
        emblemCanvas.width = 0;
        emblemCanvas.height = 0;
      }
    };

    const drawSonarEmblem = (pal) => {
      if (!emblemCtx || bufW <= 0 || bufH <= 0) return;
      emblemCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      emblemCtx.clearRect(0, 0, cssW, cssH);

      const vis = (1 - emblemDim) * (statsStageOpen && !statsCoreCss ? 0.22 : 1.0);
      if (vis <= 0.008) return;

      const pts = getSonarWhaleParticles();
      const w = Math.max(120, emblemW);
      const h = w * (WHALE_VB_H / WHALE_VB_W);
      const floatY = getMotionReduced() ? 0 : Math.sin(simTime * 0.9) * 3.5;
      const originX = emblemCx - w * 0.5;
      const originY = emblemCy - h * 0.5 + floatY;
      const scaleX = w / WHALE_VB_W;
      const scaleY = h / WHALE_VB_H;
      const scaleAvg = (scaleX + scaleY) * 0.5;
      const isLight = pal.isLight > 0.5;
      const sonarFront = ((simTime * (hoverAmt > 0.2 ? 0.52 : 0.16)) % 1.45) - 0.2;

      const to255 = (c01) => [
        Math.round(c01[0] * 255),
        Math.round(c01[1] * 255),
        Math.round(c01[2] * 255),
      ];
      const mix255 = (a, b, f) => [
        Math.round((a[0] + (b[0] - a[0]) * f) * 255),
        Math.round((a[1] + (b[1] - a[1]) * f) * 255),
        Math.round((a[2] + (b[2] - a[2]) * f) * 255),
      ];
      const eyeRgb = mix255(pal.whaleWarm, pal.whaleHi, isLight ? 0.1 : 0.45);
      const inkHiCache = to255(pal.whaleInk);

      for (let i = 0; i < pts.length; i += 1) {
        const pt = pts[i];
        let x = originX + pt.x * scaleX;
        let y = originY + pt.y * scaleY;

        if (pt.isSpray && !getMotionReduced()) {
          const driftWave = Math.sin(simTime * pt.speed + pt.phase) * pt.drift;
          x += pt.nx * driftWave * scaleX;
          y += pt.ny * driftWave * scaleY;
        }

        if (mouseActive > 0.05) {
          const dx = x - mouseCssX;
          const dy = y - mouseCssY;
          const dist = Math.hypot(dx, dy);
          if (dist < 56 && dist > 0.5) {
            const push = Math.pow(1 - dist / 56, 2) * 6.5 * mouseActive;
            x += (dx / dist) * push;
            y += (dy / dist) * push;
          }
        }

        const tw = getMotionReduced() ? 0.86 : (0.72 + 0.28 * Math.sin(simTime * pt.speed + pt.phase));
        const sonarDist = Math.abs(pt.tAlong - sonarFront);
        const sonarBoost = Math.exp(-sonarDist * sonarDist * 42.0) * (0.28 + hoverAmt * 0.72);
        const pulseBoost = pulseAge < 1.6 ? Math.exp(-pulseAge * 2.6) * pulseAmp * 0.35 : 0;

        let rgb;
        if (pt.isEye) {
          rgb = eyeRgb;
        } else {
          const gradT = Math.max(0, Math.min(1, pt.tAlong * 1.05));
          const targetCol = gradT > 0.65 ? pal.whaleWarm : pal.whaleHi;
          rgb = gradT < 0.04 && sonarBoost < 0.02
            ? inkHiCache
            : mix255(pal.whaleInk, targetCol, Math.min(1, gradT * 0.72 + sonarBoost * 0.5 + pulseBoost * 0.35));
        }

        const rad = pt.r * scaleAvg * (1 + sonarBoost * 0.36 + pulseBoost * 0.2);
        const alpha = Math.min(1, pt.alpha * tw * (0.86 + hoverAmt * 0.28 + sonarBoost * 0.45 + pulseBoost * 0.25) * vis);
        if (alpha <= 0.01) continue;

        emblemCtx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
        emblemCtx.beginPath();
        emblemCtx.arc(x, y, Math.max(0.65, rad), 0, Math.PI * 2);
        emblemCtx.fill();
      }
    };

    const drawSingleFrame = (dt, now) => {
      if (webglDead || disposed || !prog || bufW <= 0 || bufH <= 0) return;
      if (oceanCanvas.width !== bufW || oceanCanvas.height !== bufH) {
        applyBufferSize(bufW, bufH);
      }

      if (!getMotionReduced()) {
        simTime += dt * cfg.speed;
        breachAge += dt;
        pulseAge += dt;

        const posK = Math.min(1, dt * 7.5);
        emblemCx += (targetCx - emblemCx) * posK;
        emblemCy += (targetCy - emblemCy) * posK;
        emblemW += (targetW - emblemW) * posK;

        const pSmooth = 1 - Math.exp(-dt / 0.28);
        smoothCssX += (mouseCssX - smoothCssX) * pSmooth;
        smoothCssY += (mouseCssY - smoothCssY) * pSmooth;

        const rate = Math.min(1, dt * 8.0);
        mouseActive += (mouseTarget - mouseActive) * rate;
        hoverAmt += (hoverTarget - hoverAmt) * rate;
        statsDim += ((statsStageOpen ? 1 : 0) - statsDim) * Math.min(1, dt * 5.8);

        const dimTarget = whalePlaying ? 1.0 : 0.0;
        const dimRate = dimTarget > emblemDim ? 9.5 : 4.2;
        emblemDim += (dimTarget - emblemDim) * Math.min(1, dt * dimRate);
        if (dimTarget >= 1 && emblemDim > 0.996) emblemDim = 1.0;
        if (dimTarget <= 0 && emblemDim < 0.004) emblemDim = 0.0;
      } else {
        emblemCx = targetCx;
        emblemCy = targetCy;
        emblemW = targetW;
        statsDim = statsStageOpen ? 1 : 0;
        emblemDim = whalePlaying ? 1 : 0;
      }

      let whaleFrame = 0;
      let whaleFade = 0;
      if (whalePlaying) {
        const progress = (now - whaleStartAt) / WHALE_DURATION_MS;
        if (progress >= 1) {
          whalePlaying = false;
          setHeroStageActive(false, null);
          triggerPulse(0.5);
        } else {
          whaleFrame = Math.min(ATLAS.frames - 1, Math.floor(progress * ATLAS.frames));
          whaleFade = Math.min(1, progress * 15, (1 - progress) * 10);
        }
      }

      const pal = getThemePalette();

      gl.disable(gl.BLEND);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(loc.uAtlasTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, codeTex);
      gl.uniform1i(loc.uCodeTex, 1);

      gl.uniform2f(loc.R, cssW, cssH);
      gl.uniform1f(loc.unit, dpr);
      gl.uniform1f(loc.time, simTime);
      gl.uniform1f(loc.size, cfg.size);
      gl.uniform1f(loc.tex, cfg.tex);
      gl.uniform1f(loc.uWaveY, cfg.waveY);
      gl.uniform1f(loc.uWaveMix, cfg.waveMix);
      gl.uniform1f(loc.uIsLight, pal.isLight);
      gl.uniform1f(loc.uStatsDim, statsDim);
      gl.uniform1i(loc.surf, getEffectiveSurfaceId());
      gl.uniform3fv(loc.K, pal.stopsFlat);
      gl.uniform3fv(loc.uBgBase, pal.canvas);

      gl.uniform1f(loc.uBreachAge, breachAge);
      gl.uniform1f(loc.uBreachAmp, breachAmp);
      gl.uniform1f(loc.uBreachX, breachX);
      gl.uniform1f(loc.uPulseAge, pulseAge);
      gl.uniform1f(loc.uPulseAmp, pulseAmp);
      gl.uniform2f(loc.uMouseCss, mouseCssX, mouseCssY);
      gl.uniform1f(loc.uMouseActive, mouseActive);
      gl.uniform1f(loc.uDotGridOn, dotGridOn ? 1.0 : 0.0);
      gl.uniform3fv(loc.uDotBaseCol, pal.dotBase);
      gl.uniform3fv(loc.uDotGlowCol, pal.dotGlow);

      gl.uniform1f(loc.uWhaleActive, whalePlaying && atlasUploaded ? 1.0 : 0.0);
      gl.uniform1i(loc.uWhaleMode, whaleMode === 'dots' ? 0 : 1);
      gl.uniform1i(loc.uWhaleFrame, whaleFrame);
      gl.uniform1f(loc.uWhaleFade, whaleFade);
      gl.uniform1f(loc.uWhaleOpacity, cfg.whaleAlpha);
      gl.uniform4fv(loc.uWhaleRect, whaleRect);
      gl.uniform3fv(loc.uWhaleInk, pal.whaleInk);
      gl.uniform3fv(loc.uWhaleHi, pal.whaleHi);
      gl.uniform3fv(loc.uWhaleWarm, pal.whaleWarm);

      gl.drawArrays(gl.TRIANGLES, 0, 3);

      drawSonarEmblem(pal);
      drawnOnce = true;
      bufferDirty = false;
    };

    const frame = (now) => {
      rafId = 0;
      if (disposed || paused || document.hidden || webglDead) return;
      if (getMotionReduced()) {
        if (!drawnOnce || bufferDirty) drawSingleFrame(0, now);
        return;
      }
      const motionMs = Hakiaura.motion?.getFrameIntervalMs?.() || 0;
      const minFrameMs = motionMs > 0
        ? (motionMs >= ACTIVE_FRAME_MS ? 0 : Math.max(0, ACTIVE_FRAME_MS - 2))
        : ACTIVE_FRAME_MS;
      if (!bufferDirty && lastPaint > 0 && minFrameMs > 0 && now - lastPaint < minFrameMs) {
        rafId = scheduleRaf(frame);
        return;
      }
      const dt = Math.min(0.1, Math.max(0, (now - lastNow) * 0.001));
      lastNow = now;
      lastPaint = now;
      drawSingleFrame(dt, now);
      rafId = scheduleRaf(frame);
    };

    const wake = () => {
      if (disposed || paused || document.hidden || webglDead) return;
      if (getMotionReduced()) {
        drawSingleFrame(0, performance.now());
        return;
      }
      if (rafId) return;
      lastNow = performance.now();
      lastPaint = 0;
      rafId = scheduleRaf(frame);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelRaf(rafId);
        rafId = 0;
      }
    };

    const layout = () => {
      if (webglDead || disposed) return;
      const w = homeRoot.clientWidth;
      const h = homeRoot.clientHeight;
      if (w <= 0 || h <= 0) return;
      const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
      const area = w * h * rawDpr * rawDpr;
      const nextDpr = area > MAX_PIXELS ? Math.max(0.75, Math.sqrt(MAX_PIXELS / (w * h))) : rawDpr;
      const W = Math.max(1, Math.round(w * nextDpr));
      const H = Math.max(1, Math.round(h * nextDpr));
      cssW = w;
      cssH = h;
      dpr = nextDpr;
      bufW = W;
      bufH = H;
      const resized = !document.hidden ? applyBufferSize(W, H) : false;
      if (resized) bufferDirty = true;
      syncAnchorGeometry();
      computeWhaleRect();
      if (atlasUploaded) refreshCodeTexture();
      if (!document.hidden && (resized || bufferDirty || getMotionReduced() || paused)) {
        const now = performance.now();
        drawSingleFrame(0, now);
        lastPaint = now;
      }
    };

    const triggerPulse = (strength = 0.72) => {
      if (disposed || webglDead || getMotionReduced()) return;
      pulseAge = 0;
      pulseAmp = Math.min(1.4, Math.max(pulseAmp * 0.45, strength));
    };

    const beginWhale = (clickCssX) => {
      if (disposed || webglDead || getMotionReduced() || whalePlaying) return false;
      whaleMode = whaleMode === 'dots' ? 'code' : 'dots';
      whaleCenterXCss = typeof clickCssX === 'number'
        ? (cssW * 0.5 + (clickCssX - cssW * 0.5) * 0.35)
        : cssW * 0.5;
      computeWhaleRect();
      if (whaleMode === 'code') refreshCodeTexture();

      whalePlaying = true;
      whaleStartAt = performance.now();
      setEmblemHover(false);
      setHeroStageActive(true, null);

      const aspect = cssW / Math.max(1, cssH);
      const normX = whaleCenterXCss / Math.max(1, cssH);
      breachX = (normX - 0.5 * aspect) / cfg.size + 0.5 * aspect;
      breachAge = 0;
      breachAmp = 1.0;

      if (!paused) wake();
      return true;
    };

    const playWhale = (clickCssX) => {
      if (disposed || webglDead || getMotionReduced() || whalePlaying) return false;
      if (atlasUploaded) return beginWhale(clickCssX);
      void ensureWhaleAtlasImage().then((img) => {
        if (disposed || !img) return;
        uploadAtlasToGl(img);
        beginWhale(clickCssX);
      });
      return true;
    };

    const stopWhale = () => {
      if (!whalePlaying) return;
      whalePlaying = false;
      setHeroStageActive(false, null);
      bufferDirty = true;
    };

    const hitTestEmblem = (clientX, clientY) => {
      if (whalePlaying || cssW <= 0 || cssH <= 0) return false;
      const rect = cachedRect || homeRoot.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      const rx = Math.max(60, emblemW * 0.48);
      const ry = Math.max(36, emblemW * (WHALE_VB_H / WHALE_VB_W) * 0.44);
      const dx = (lx - emblemCx) / rx;
      const dy = (ly - emblemCy) / ry;
      return dx * dx + dy * dy <= 1.0;
    };

    // ============================================================
    // Floating Right-Side Live Ocean Tuner Drawer (mirrors Aura Tuner)
    // ============================================================
    const syncTunerUi = () => {
      if (!tunerRefs) return;
      const resolved = resolveOceanConfig();
      const customized = isOceanCustomized();
      if (tunerRefs.customBadge) tunerRefs.customBadge.hidden = !customized;
      if (tunerRefs.resetBtn) tunerRefs.resetBtn.hidden = !customized;
      if (tunerRefs.activeNote) {
        const effKey = getEffectiveSurfaceKey();
        tunerRefs.activeNote.textContent = t('settings.ocean.tuner.activeSurface', {
          name: getSurfaceLabel(effKey),
        });
      }
      for (const [id, btn] of tunerRefs.surfaceBtns) {
        btn.classList.toggle('is-active', resolved.surface === id);
      }
      for (const [key, item] of tunerRefs.sliders) {
        const val = resolved[key];
        if (document.activeElement !== item.input) item.input.value = String(val);
        item.valEl.textContent = formatSliderVal(val, item.step);
      }
    };

    const destroyTunerDom = () => {
      tunerEl?.remove();
      tunerEl = null;
      tunerRefs = null;
    };

    const buildTunerDom = () => {
      destroyTunerDom();
      const panel = document.createElement('aside');
      panel.className = TUNER_CLASS;
      panel.setAttribute('data-hakiaura-own', '1');
      panel.setAttribute('aria-label', t('settings.ocean.tuner.aria'));
      panel.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      panel.addEventListener('click', (ev) => ev.stopPropagation());

      const head = document.createElement('div');
      head.className = 'hakiaura-aura-tuner-head';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'hakiaura-aura-tuner-title-wrap';
      const titleEl = document.createElement('span');
      titleEl.className = 'hakiaura-aura-tuner-title';
      titleEl.textContent = t('settings.ocean.tuner.title');
      const customBadge = document.createElement('span');
      customBadge.className = 'hakiaura-aura-tuner-badge';
      customBadge.textContent = t('settings.aura.customized');
      titleWrap.append(titleEl, customBadge);

      const headActions = document.createElement('div');
      headActions.className = 'hakiaura-aura-tuner-actions';

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'hakiaura-aura-tuner-reset';
      resetBtn.textContent = t('settings.ocean.tuner.reset');
      resetBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        homeOceanApi.resetAll();
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'hakiaura-stats-icon-btn';
      closeBtn.title = t('stats.tuner.close');
      closeBtn.setAttribute('aria-label', t('stats.tuner.close'));
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeTuner();
      });

      headActions.append(resetBtn, closeBtn);
      head.append(titleWrap, headActions);

      const scroll = document.createElement('div');
      scroll.className = 'hakiaura-aura-tuner-body';

      // Quick actions (reroll random surface / preview whale breach)
      const actSec = document.createElement('div');
      actSec.className = 'hakiaura-aura-tuner-sec';
      const actRow = document.createElement('div');
      actRow.className = 'hakiaura-ocean-tuner-actions';

      const rerollBtn = document.createElement('button');
      rerollBtn.type = 'button';
      rerollBtn.className = 'hakiaura-ocean-tuner-action-btn';
      rerollBtn.textContent = t('settings.ocean.tuner.reroll');
      rerollBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        rerollSurface();
        triggerPulse(0.9);
      });

      const previewWhaleBtn = document.createElement('button');
      previewWhaleBtn.type = 'button';
      previewWhaleBtn.className = 'hakiaura-ocean-tuner-action-btn';
      previewWhaleBtn.textContent = t('settings.ocean.tuner.previewWhale');
      previewWhaleBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        playWhale();
      });

      actRow.append(rerollBtn, previewWhaleBtn);
      const activeNote = document.createElement('div');
      activeNote.className = 'hakiaura-ocean-tuner-active-note';
      actSec.append(actRow, activeNote);
      scroll.appendChild(actSec);

      // Surface selector (Random + 7 surfaces)
      const surfSec = document.createElement('div');
      surfSec.className = 'hakiaura-aura-tuner-sec';
      const surfLbl = document.createElement('div');
      surfLbl.className = 'hakiaura-aura-tuner-sec-title';
      surfLbl.textContent = t('settings.ocean.surface.title');
      const surfGrid = document.createElement('div');
      surfGrid.className = 'hakiaura-ocean-tuner-grid';
      const surfaceBtns = new Map();
      for (const id of SURFACE_MODE_ORDER) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hakiaura-aura-tuner-seg-btn';
        btn.textContent = getSurfaceLabel(id);
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          homeOceanApi.setParam('surface', id);
        });
        surfGrid.appendChild(btn);
        surfaceBtns.set(id, btn);
      }
      surfSec.append(surfLbl, surfGrid);
      scroll.appendChild(surfSec);

      // Parameter sliders
      const sliderSec = document.createElement('div');
      sliderSec.className = 'hakiaura-aura-tuner-sec';
      const sliderLbl = document.createElement('div');
      sliderLbl.className = 'hakiaura-aura-tuner-sec-title';
      sliderLbl.textContent = t('settings.ocean.group.params');
      sliderSec.appendChild(sliderLbl);

      const sliders = new Map();
      for (const spec of OCEAN_SLIDER_SPECS) {
        const row = document.createElement('div');
        row.className = 'hakiaura-aura-tuner-slider';
        const meta = document.createElement('div');
        meta.className = 'hakiaura-aura-tuner-slider-meta';
        const lbl = document.createElement('span');
        lbl.textContent = t(spec.labelKey);
        const valEl = document.createElement('code');
        meta.append(lbl, valEl);

        const inp = document.createElement('input');
        inp.type = 'range';
        inp.className = 'hakiaura-aura-tuner-range';
        inp.min = String(spec.min);
        inp.max = String(spec.max);
        inp.step = String(spec.step);
        inp.setAttribute('aria-label', t(spec.labelKey));
        inp.addEventListener('input', () => {
          const v = parseFloat(inp.value);
          homeOceanApi.setParam(spec.key, v);
          valEl.textContent = formatSliderVal(v, spec.step);
        });

        row.append(meta, inp);
        sliderSec.appendChild(row);
        sliders.set(spec.key, { input: inp, valEl, step: spec.step });
      }
      scroll.appendChild(sliderSec);

      panel.append(head, scroll);
      homeRoot.appendChild(panel);
      tunerEl = panel;
      tunerRefs = { customBadge, resetBtn, activeNote, surfaceBtns, sliders };
      syncTunerUi();
      return panel;
    };

    const openTuner = () => {
      if (disposed) return false;
      if (!tunerEl || !tunerEl.isConnected) buildTunerDom();
      if (!tunerEl) return false;
      tunerOpen = true;
      tunerEl.setAttribute('data-open', '1');
      syncTunerUi();
      return true;
    };

    const closeTuner = () => {
      tunerOpen = false;
      destroyTunerDom();
    };

    const rerollSurface = () => {
      rolledSurfaceKey = pickRandomSurface(getEffectiveSurfaceKey());
      if (cfg.surface !== 'random') {
        homeOceanApi.setParam('surface', rolledSurfaceKey);
      } else {
        bufferDirty = true;
        syncTunerUi();
        if (!document.hidden && bufW > 0 && bufH > 0) drawSingleFrame(0, performance.now());
      }
      return rolledSurfaceKey;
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
      layout();
      if (!paused) wake();
      else if (!document.hidden) drawSingleFrame(0, performance.now());
    };

    oceanCanvas.addEventListener('webglcontextlost', onContextLost);
    oceanCanvas.addEventListener('webglcontextrestored', onContextRestored);

    const unsubOceanCfg = homeOceanApi.onChange((nextCfg, changedKey) => {
      cfg = nextCfg;
      if (changedKey === 'surface' && cfg.surface === 'random') {
        rolledSurfaceKey = pickRandomSurface(lastRolledSurface);
      }
      if (changedKey === 'waveY' || changedKey === 'resetAll') {
        computeWhaleRect();
      }
      bufferDirty = true;
      syncTunerUi();
      if (!disposed && !webglDead && !document.hidden && bufW > 0 && bufH > 0) {
        drawSingleFrame(0, performance.now());
      }
    });

    if (!webglDead) {
      buildGlResources();
      layout();
      if (!paused && !getMotionReduced()) wake();
      else if (!document.hidden && !drawnOnce) drawSingleFrame(0, performance.now());
    }

    liveStageCtrl = {
      getEffectiveSurfaceKey,
      rerollSurface,
      openTuner,
      closeTuner,
    };

    return {
      layout,
      syncAnchorGeometry,
      syncModel() {},
      setHidden(sleeping, releaseVram = document.hidden) {
        paused = Boolean(sleeping || document.hidden);
        if (paused) {
          stopLoop();
          if (whalePlaying) stopWhale();
          if (releaseVram) releaseBackingStore();
        } else {
          const resized = bufW > 0 && bufH > 0 ? applyBufferSize(bufW, bufH) : false;
          if (resized) bufferDirty = true;
          syncAnchorGeometry();
          lastNow = performance.now();
          lastPaint = 0;
          if (!document.hidden && (resized || bufferDirty || getMotionReduced())) {
            drawSingleFrame(0, lastNow);
            lastPaint = lastNow;
          }
          if (!getMotionReduced()) wake();
        }
      },
      onMotionPrefChange() {
        if (disposed || webglDead) return;
        if (getMotionReduced()) {
          stopLoop();
          stopWhale();
          if (!document.hidden) drawSingleFrame(0, performance.now());
        } else if (!paused) {
          wake();
        }
      },
      refreshTheme() {
        paletteCache = null;
        bufferDirty = true;
        if (!disposed && !webglDead && !document.hidden && bufW > 0 && bufH > 0) {
          drawSingleFrame(0, performance.now());
        }
      },
      refreshLocale() {
        if (tunerOpen) buildTunerDom();
      },
      setDotGridEnabled(enabled) {
        const next = Boolean(enabled);
        if (next === dotGridOn) return;
        dotGridOn = next;
        bufferDirty = true;
        if (!disposed && !webglDead && !document.hidden && bufW > 0 && bufH > 0) {
          drawSingleFrame(0, performance.now());
        }
      },
      onPointerMove(ev) {
        const rect = cachedRect || homeRoot.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) return;
        mouseCssX = ev.clientX - rect.left;
        mouseCssY = ev.clientY - rect.top;
        mouseTarget = 1;
        const allowHover = isStatsEnabled() && !whalePlaying && !isInteractiveTarget(ev.target);
        const overEmblem = Boolean(allowHover && hitTestEmblem(ev.clientX, ev.clientY));
        hoverTarget = overEmblem ? 1 : 0;
        setEmblemHover(overEmblem);
      },
      onPointerLeave() {
        mouseTarget = 0;
        hoverTarget = 0;
        setEmblemHover(false);
      },
      onEmblemHitTest(clientX, clientY) {
        return hitTestEmblem(clientX, clientY);
      },
      onBlankClick(ev) {
        if (whalePlaying) {
          stopWhale();
          return;
        }
        const rect = cachedRect || homeRoot.getBoundingClientRect();
        const localX = rect ? ev.clientX - rect.left : cssW * 0.5;
        playWhale(localX);
      },
      onFocusChange() {},
      triggerPulse,
      triggerSpecial() {
        return playWhale();
      },
      setStatsStage(open, coreGeom = null) {
        statsStageOpen = Boolean(open);
        statsCoreCss = open && coreGeom ? coreGeom : null;
        if (statsStageOpen && whalePlaying) stopWhale();
        syncAnchorGeometry();
        bufferDirty = true;
        if ((paused || getMotionReduced()) && !document.hidden) {
          drawSingleFrame(0, performance.now());
        }
      },
      setPlumeTelemetry() {},
      getLiveStarCss() {
        return {
          cx: emblemCx,
          cy: emblemCy,
          r: Math.max(48, emblemW * 0.42),
        };
      },
      getLivePointerCss() {
        return {
          x: mouseCssX,
          y: mouseCssY,
          smoothX: smoothCssX,
          smoothY: smoothCssY,
          active: mouseActive,
          w: cssW,
          h: cssH,
        };
      },
      openTuner,
      closeTuner,
      isTunerOpen: () => tunerOpen,
      getStatus: () => ({
        stage: {
          webgl2: !webglDead,
          surfaceMode: cfg.surface,
          activeSurface: getEffectiveSurfaceKey(),
          waveY: cfg.waveY,
          whalePlaying,
          whaleMode,
          width: cssW,
          height: cssH,
          paused,
        },
      }),
      dispose() {
        disposed = true;
        stopLoop();
        closeTuner();
        if (liveStageCtrl?.openTuner === openTuner) liveStageCtrl = null;
        try { unsubOceanCfg?.(); } catch {}
        oceanCanvas.removeEventListener('webglcontextlost', onContextLost);
        oceanCanvas.removeEventListener('webglcontextrestored', onContextRestored);
        deleteGlResources();
        try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
        releaseBackingStore();
        oceanCanvas.remove();
        emblemCanvas.remove();
      },
    };
  };

  // ============================================================
  // Register 'ocean-whale' Stage into Hakiaura.homeStages
  // ============================================================
  homeStages.register({
    id: 'ocean-whale',
    order: 20,
    labelKey: 'home.stage.ocean-whale.label',
    descKey: 'home.stage.ocean-whale.desc',
    hintKey: 'home.stage.ocean-whale.hint',
    label: 'Ocean · Whale',
    description: '7 OKLab ocean wave surfaces (random per home), sonar humpback whale emblem, and blank-click fluorescent breach whale.',
    capabilities: {
      auraTuner: false,
      orbitalCore: true,
      customTuner: true,
    },
    renderSettings(stageCard, ctx) {
      const { createRow, createTextEl, rerender, closeSettings } = ctx;
      const resolved = homeOceanApi.getResolved();

      // Row 1: Ocean wave surface mode (Random per home + 7 surfaces)
      const pillWrap = createTextEl('div', 'hakiaura-ocean-settings-grid');
      for (const id of SURFACE_MODE_ORDER) {
        const btn = createTextEl(
          'button',
          `hakiaura-ocean-settings-pill${resolved.surface === id ? ' is-active' : ''}`,
          getSurfaceLabel(id),
        );
        btn.type = 'button';
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          homeOceanApi.setParam('surface', id);
          rerender();
        });
        pillWrap.appendChild(btn);
      }
      stageCard.appendChild(createRow(
        t('settings.ocean.surface.title'),
        t('settings.ocean.surface.desc'),
        pillWrap,
      ));

      // Row 2: Live advanced tuning launcher (same UX as Star & Hakimi stage)
      const isOnHome = Boolean(document.querySelector('.agy-home'));
      const liveBtn = createTextEl('button', 'hakiaura-settings-action-btn', t('settings.ocean.liveTune.button'));
      liveBtn.type = 'button';
      liveBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!document.querySelector('.agy-home')) {
          liveBtn.textContent = t('settings.ocean.liveTune.needHomeShort');
          return;
        }
        closeSettings();
        requestAnimationFrame(() => {
          homeOceanApi.openTuner();
        });
      });
      stageCard.appendChild(createRow(
        t('settings.ocean.liveTune.title'),
        t(isOnHome ? 'settings.ocean.liveTune.descHome' : 'settings.ocean.liveTune.descAway'),
        liveBtn,
      ));
    },
    resetSettings() {
      homeOceanApi.resetAll();
    },
    smokeTestOffscreen() {
      const c = document.createElement('canvas');
      const testGl = c.getContext('webgl2');
      let oceanOk = false;
      if (testGl) {
        try { const p = createProgram(testGl, FULL_VS, OCEAN_FS); oceanOk = Boolean(p); testGl.deleteProgram(p); } catch {}
        try { testGl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
      }
      return {
        webgl2: Boolean(testGl),
        oceanOk,
        surfaces: SURFACE_ORDER.length,
        sonarParticles: getSonarWhaleParticles().length,
      };
    },
    mount: mountOceanWhaleStage,
  });

  Hakiaura.registerCleanup(() => {
    try { unsubOceanAtlas?.(); } catch {}
    liveStageCtrl?.closeTuner?.();
    liveStageCtrl = null;
    homeStages.unregister('ocean-whale');
    cachedAtlasImg = null;
    atlasLoadingPromise = null;
    resolveAtlasWaiter = null;
    delete Hakiaura.homeOcean;
  });
})();
