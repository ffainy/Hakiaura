/*
 * Hakiaura Composer Optical Halftone Aura (1-Pass WebGL2)
 * - U-shaped screen-space hexagonal halftone cradle wrapping Left + Bottom + Right
 *   (clean top bar & mascot perch; flanks start softly from top corners and build into bottom)
 * - Always follows the active model identity color (muted on blur, luminous on focus)
 * - Directional bottom compression adapts automatically to AGY's real tight bottom gap
 * - U-strip 3-quad geometry (skips ~75% interior pixels), OffscreenCanvas Worker
 *   rendering decoupled from main-thread streaming (with automatic main-thread fallback),
 *   direct premultiplied compositing, auto-pauses on sleep / hidden
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_KEY = 'composerHalftone';
  const CANVAS_CLASS = 'hakiaura-composer-halftone';
  const HOST_ATTR = 'data-hakiaura-halftone';
  const CARD_SEL = '.surface-composer-card';
  const TRIGGER_SEL = '[data-testid="model-selector-trigger"]';
  const EXCLUDE_ANCESTOR_SEL = '.agy-floating-composer-pill, .agy-floating-composer-expanded, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]';

  // Approved visual parameters
  const PITCH = 2.8;
  const REACH = 1.0;
  const ENERGY = 1.0;
  const SPEED = 1.0;
  const IDLE_FRAME_MS = 30.5;   // ~30fps calm idle breath
  const REDUCED_FRAME_MS = 62;  // ~16fps under prefers-reduced-motion
  const FALLBACK_ACTIVE_MS = 16; // smooth cadence on main-thread fallback
  const MAX_DPR = 1.5;          // 2.8px dots are visually identical at 1.5x vs 2x with 44% fewer pixels

  let enabled = Boolean(Hakiaura.getPref(PREF_KEY, true));
  const instances = new Map(); // cardEl -> Instance
  const instancesById = new Map(); // id -> Instance
  let nextInstanceId = 1;
  let rafId = 0;
  let lastTick = 0;
  let lastDraw = 0;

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

  // Cached prefers-reduced-motion listener (avoids per-frame matchMedia allocations)
  const reducedMql = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let isMotionReduced = Boolean(reducedMql?.matches);
  const onReducedMotionChange = (ev) => {
    isMotionReduced = Boolean(ev.matches);
    postWorkerMessage({ type: 'reduced', value: isMotionReduced });
  };
  try { reducedMql?.addEventListener?.('change', onReducedMotionChange); } catch {}

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // ── Color Parsing & 4-Stop Optical Palette Derivation ──────────────────────
  function parseCssColor(str) {
    return Hakiaura.color?.parseRgb255?.(str, null) || null;
  }

  function rgbToHsl(r255, g255, b255) {
    const r = r255 / 255;
    const g = g255 / 255;
    const b = b255 / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) * 0.5;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        default: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return [h, s, l];
  }

  function hslToRgb01(h, s, l) {
    const hh = ((h % 1) + 1) % 1;
    const ss = clamp(s, 0, 1);
    const ll = clamp(l, 0, 1);
    if (ss === 0) return [ll, ll, ll];
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
    const p = 2 * ll - q;
    const hue2rgb = (t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    return [hue2rgb(hh + 1 / 3), hue2rgb(hh), hue2rgb(hh - 1 / 3)];
  }

  function deriveModelPalettes(baseRgb, goldRgb, isLight, tone, isOrchestrator = false) {
    const [h, s, l] = rgbToHsl(baseRgb[0], baseRgb[1], baseRgb[2]);
    const [gh, gs] = goldRgb ? rgbToHsl(goldRgb[0], goldRgb[1], goldRgb[2]) : [0.11, 0.72];
    const useGoldWing = (isOrchestrator || tone === 'neon' || tone === 'gemini' || tone === 'default') && goldRgb;

    if (!isLight) {
      const fs = clamp(Math.max(s, 0.52) * 1.08, 0.48, 0.88);
      const wingH = useGoldWing ? gh : h + 0.075;
      const wingS = useGoldWing ? clamp(gs * 1.05, 0.58, 0.90) : clamp(fs * 1.05, 0.56, 0.92);
      const focus = [
        ...hslToRgb01(h, clamp(fs * 1.06, 0.52, 0.90), clamp(l * 0.44, 0.20, 0.34)), // shade
        ...hslToRgb01(h, fs, clamp(l * 1.04, 0.52, 0.68)),                            // mid
        ...hslToRgb01(wingH, wingS, useGoldWing ? 0.64 : clamp(l * 1.02, 0.54, 0.68)), // wing
        ...hslToRgb01(useGoldWing ? gh : h + 0.015, clamp(fs * 0.95, 0.62, 0.92), 0.88), // highLight
      ];

      const is = clamp(s * 0.78, 0.30, 0.68);
      const idle = [
        ...hslToRgb01(h, clamp(is * 1.05, 0.32, 0.72), clamp(l * 0.32, 0.16, 0.26)),
        ...hslToRgb01(h, is, clamp(l * 0.76, 0.38, 0.50)),
        ...hslToRgb01(h + 0.045, clamp(is * 0.95, 0.28, 0.64), clamp(l * 0.74, 0.38, 0.48)),
        ...hslToRgb01(h, clamp(is * 0.85, 0.34, 0.68), 0.72),
      ];
      return { idle, focus };
    }

    // Light paper (multiply pigment model: outer shade lighter, inner core richer & deeper)
    const fs = clamp(Math.max(s, 0.42) * 1.10, 0.40, 0.74);
    const wingH = useGoldWing ? gh : h + 0.068;
    const wingS = useGoldWing ? clamp(gs * 1.04, 0.46, 0.72) : clamp(fs * 1.04, 0.42, 0.74);
    const focus = [
      ...hslToRgb01(h, clamp(fs * 0.84, 0.32, 0.64), clamp(l + 0.14, 0.56, 0.68)), // shade
      ...hslToRgb01(h, fs, clamp(l, 0.40, 0.50)),                                   // mid
      ...hslToRgb01(wingH, wingS, clamp(l + 0.02, 0.44, 0.54)),                     // wing
      ...hslToRgb01(h, clamp(fs * 1.12, 0.44, 0.80), clamp(l - 0.14, 0.26, 0.36)),  // highLight (rich core)
    ];

    const is = clamp(s * 0.74, 0.24, 0.54);
    const idle = [
      ...hslToRgb01(h, clamp(is * 0.82, 0.22, 0.48), clamp(l + 0.22, 0.66, 0.76)),
      ...hslToRgb01(h, is, clamp(l + 0.10, 0.52, 0.62)),
      ...hslToRgb01(h + 0.045, clamp(is * 0.92, 0.24, 0.50), clamp(l + 0.12, 0.54, 0.64)),
      ...hslToRgb01(h, clamp(is * 1.04, 0.28, 0.58), clamp(l - 0.02, 0.40, 0.50)),
    ];
    return { idle, focus };
  }

  // ── 1-Pass WebGL2 Shaders (U-Strip 3-Quad Geometry, Zero VBO) ──────────────
  const VS = `#version 300 es
    uniform vec2 uSize;
    uniform float uPadX;
    uniform float uPadBottom;
    uniform float uCorner;
    void main() {
      int quad = gl_VertexID / 6;
      int corner = gl_VertexID % 6;
      float xL = min(uPadX + uCorner + 8.0, uSize.x * 0.5);
      float xR = max(uSize.x - uPadX - uCorner - 8.0, uSize.x * 0.5);
      float yB = max(0.0, uSize.y - uPadBottom - 6.0);

      float x0 = 0.0;
      float x1 = xL;
      float y0 = 0.0;
      float y1 = uSize.y;
      if (quad == 1) {
        x0 = xR;
        x1 = uSize.x;
      } else if (quad == 2) {
        x0 = xL;
        x1 = xR;
        y0 = yB;
      }

      float cx = (corner == 1 || corner == 3 || corner == 4) ? x1 : x0;
      float cy = (corner == 2 || corner == 4 || corner == 5) ? y1 : y0;
      vec2 safeSize = max(uSize, vec2(1.0));
      vec2 ndc = vec2((cx / safeSize.x) * 2.0 - 1.0, 1.0 - (cy / safeSize.y) * 2.0);
      gl_Position = vec4(ndc, 0.0, 1.0);
    }
  `;

  const FS = `#version 300 es
    precision highp float;
    out vec4 outColor;

    uniform vec2 uSize;
    uniform vec2 uBuffer;
    uniform vec2 uHalfBox;
    uniform vec2 uCenter;
    uniform float uCorner;
    uniform float uPadX;
    uniform float uPadBottom;
    uniform float uPitch;
    uniform float uReach;
    uniform float uEnergy;
    uniform float uPhase;
    uniform float uFocus;
    uniform float uThinking;
    uniform float uIsLight;
    uniform vec4 uPulse;

    uniform vec3 uIdlePal[4];
    uniform vec3 uFocusPal[4];

    float sat(float x) { return clamp(x, 0.0, 1.0); }
    float sq(float x) { return x * x; }
    float gauss(float x) { return exp(-x * x); }

    float contour(vec2 p) {
      vec2 d = abs(p) - uHalfBox + uCorner;
      vec2 v = max(d, vec2(0.0));
      if (min(d.x, d.y) <= 0.0) return max(d.x, d.y) - uCorner;
      return pow(pow(v.x, 2.4) + pow(v.y, 2.4), 1.0 / 2.4) - uCorner;
    }

    vec2 lattice(vec2 p, float pitch) {
      vec2 cell = pitch * vec2(1.0, 1.732050808);
      vec2 a = mod(p + 0.5 * cell, cell) - 0.5 * cell;
      vec2 b = mod(p, cell) - 0.5 * cell;
      return dot(a, a) < dot(b, b) ? a : b;
    }

    vec3 roll(vec3 c) {
      return min(c, vec3(0.82)) + 0.18 * (1.0 - exp(-5.0 * max(c - 0.82, vec3(0.0))));
    }

    float ign(vec2 px) {
      return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec2 css = vec2(gl_FragCoord.x, uBuffer.y - gl_FragCoord.y) * (uSize / uBuffer);
      vec2 p = css - uCenter;
      float aa = 0.585 * max(uSize.x / uBuffer.x, uSize.y / uBuffer.y);

      float sd = contour(p);
      if (sd < -1.2) discard;

      vec2 f = lattice(css - vec2(0.0, 1.5), uPitch);
      vec2 q = p - f;
      float dist = max(0.0, contour(q));

      float roomX = min(css.x, uSize.x - css.x);
      float roomBottom = uSize.y - css.y;
      float fadeX = smoothstep(0.0, min(14.0, max(2.0, uPadX * 0.48)), roomX);
      // When docked tightly near the window bottom, let the halftone reach all the way to the rim
      // without leaving a dead dark gap; keep soft 8px feathering when spacious (e.g. centered Home)
      float bottomFadeSpan = mix(1.5, 8.0, smoothstep(18.0, 30.0, uPadBottom));
      float fadeB = smoothstep(0.0, bottomFadeSpan, roomBottom);
      float edgeFade = fadeX * fadeB;
      if (edgeFade <= 0.001) discard;

      // U-shaped cradle: clean top bar; left/right start softly right from top corners & ramp to bottom
      float vy = clamp((q.y + uHalfBox.y) / max(2.0 * uHalfBox.y, 1.0), 0.0, 1.0);
      float isSideQ = smoothstep(uHalfBox.x - uCorner - 6.0, uHalfBox.x - 1.0, abs(q.x));
      float topCleanQ = mix(
        smoothstep(-uHalfBox.y + 1.0, -uHalfBox.y + 8.0, q.y),
        smoothstep(-uHalfBox.y - 7.0, -uHalfBox.y + 5.0, q.y),
        isSideQ
      );
      float ramp = smoothstep(0.0, 1.0, vy);
      float rampCurve = ramp * (0.88 + 0.12 * ramp);
      float uShape = mix(0.32, 1.0, rampCurve) * topCleanQ;
      if (uShape <= 0.001) discard;

      // Directional reach adaptation for both tight side pane & tight AGY bottom gap
      float belowAmt = smoothstep(0.0, 1.0, (q.y - uHalfBox.y) / max(dist, 0.001));
      float sideScale = clamp(uPadX / 44.0, 0.24, 1.0);
      float bottomScale = clamp(uPadBottom / 30.0, 0.62, 1.0);
      float dirReach = mix(mix(0.66, 1.0, ramp) * sideScale, bottomScale, belowAmt * 0.85);

      // Traveling-wave spatial breath across stationary dots
      float wind = uPhase;
      float breathAmp = mix(0.085, 0.155, uFocus);
      float wave1 = sin(q.x * 0.015 + 2.0 * wind + q.y * 0.014 + 5.94);
      float wave2 = cos(q.y * 0.036 - 1.15 * wind + q.x * 0.006 + 18.9);
      float breath = 0.93 + breathAmp * (0.62 * wave1 + 0.38 * wave2);

      // AI thinking outward ripple
      float crest = 0.5 + 0.5 * cos(0.24 * dist - 9.0 * wind + q.x * 0.005 + 0.8 * sin(2.0 * wind));
      float surge = uThinking * (0.28 + 0.72 * sq(crest));

      // Interactive pulse wavefront (focus / model switch / send / typing)
      float hit = length(q - uPulse.xy);
      float ring = hit - uPulse.z;
      float pulse = uPulse.w * gauss(ring / 26.0);
      float wake = uPulse.w * gauss((ring + 22.0) / 74.0);

      float morphF = sat(uFocus * 1.28 - 0.28 * sat(dist / 36.0));
      vec3 shade     = mix(uIdlePal[0], uFocusPal[0], morphF);
      vec3 mid       = mix(uIdlePal[1], uFocusPal[1], morphF);
      vec3 wing      = mix(uIdlePal[2], uFocusPal[2], morphF);
      vec3 highLight = mix(uIdlePal[3], uFocusPal[3], morphF);

      float focusReach = mix(0.76, 1.08, uFocus) * uReach * dirReach;
      float focusPower = mix(0.56, 1.08, uFocus) * uEnergy;

      float decayR = (27.0 + 10.0 * uFocus + 7.5 * surge) * focusReach;
      float decayL = (17.5 + 7.0 * uFocus + 6.0 * surge) * focusReach;

      float power = uShape * breath * focusPower * (1.0 + 0.30 * surge);
      float normR = sat((power * 0.86 + (0.12 + 0.18 * surge + 0.28 * pulse) * uShape) * exp(-dist / max(decayR, 2.0)));
      float radius = 0.44 * uPitch * normR;

      float dotCover = (1.0 - smoothstep(-aa, aa, length(f) - radius)) * smoothstep(0.0, 0.52 * aa, radius);

      float hue = 0.5 + 0.5 * sin(q.x / max(uHalfBox.x, 1.0) * 3.8 + cos(wind) + wind + vy * 3.6);
      vec3 tint = mix(
        mix(mid, wing, 0.34 * hue),
        highLight,
        sat(0.46 * exp(-dist / max(9.5 * focusReach, 2.0)) + 0.24 * surge + 0.32 * pulse)
      );

      float attenuation = exp(-dist / max(decayL, 1.5));

      float fog = max(0.0, sd);
      float rim = uShape;
      float airScale = mix(0.54, 1.0, uFocus) * uEnergy;
      vec3 air = shade * airScale * (
        0.28 * sq(rim) * exp(-fog / max(7.8 * focusReach, 2.0)) +
        0.055 * rim * exp(-fog / max(22.0 * focusReach, 4.0))
      );

      vec3 field = tint * power * dotCover * attenuation * (1.0 + 0.65 * pulse + 0.14 * wake);
      field += highLight * dotCover * (0.20 * surge + 0.28 * pulse) * uShape * exp(-dist / max(28.0 * focusReach, 4.0));

      float innerMask = smoothstep(-0.8, 0.6, sd);

      vec2 px = gl_FragCoord.xy;
      float dither = (ign(px) - ign(px.yx + vec2(29.0, 73.0))) * (1.15 / 255.0);

      if (uIsLight < 0.5) {
        vec3 col = edgeFade * innerMask * roll(air + field);
        col = clamp(col + dither, 0.0, 1.0);
        float a = max(col.r, max(col.g, col.b));
        outColor = vec4(col, a);
      } else {
        float dotInk = sat(dotCover * attenuation * power * (0.78 + 0.48 * pulse + 0.20 * surge));
        float airInk = sat(airScale * rim * (0.15 * rim * exp(-fog / max(8.5 * focusReach, 2.0)) + 0.036 * exp(-fog / max(24.0 * focusReach, 4.0))));
        float ink = edgeFade * innerMask * sat(airInk + dotInk * 0.94);
        vec3 pigmentCol = mix(shade, tint, sat(dotInk / max(ink, 0.001)));
        ink = sat(ink + dither * 0.6);
        outColor = vec4(pigmentCol * ink, ink);
      }
    }
  `;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[hakiaura][halftone] shader compile error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function createGlState(canvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      premultipliedAlpha: true,
    });
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VS);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[hakiaura][halftone] program link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }

    gl.useProgram(prog);
    gl.disable(gl.DITHER);
    gl.clearColor(0, 0, 0, 0);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const u = {};
    [
      'uSize', 'uBuffer', 'uHalfBox', 'uCenter', 'uCorner', 'uPadX', 'uPadBottom',
      'uPitch', 'uReach', 'uEnergy', 'uPhase', 'uFocus',
      'uThinking', 'uIsLight', 'uPulse', 'uIdlePal', 'uFocusPal',
    ].forEach((name) => { u[name] = gl.getUniformLocation(prog, name); });

    gl.uniform1f(u.uPitch, PITCH);
    gl.uniform1f(u.uReach, REACH);
    gl.uniform1f(u.uEnergy, ENERGY);

    return { gl, prog, vao, u };
  }

  // ── Shared OffscreenCanvas Web Worker (Decoupled from Main-Thread Streaming) ─
  let sharedWorker = null;
  let workerState = 'idle'; // 'idle' | 'probing' | 'ready' | 'fallback'
  let workerProbeTimer = null;
  let workerSleepingSent = null;
  let workerFpsCapSent = null;

  function buildWorkerSource() {
    return `(() => {
      const VS = ${JSON.stringify(VS)};
      const FS = ${JSON.stringify(FS)};
      const PITCH = ${PITCH};
      const REACH = ${REACH};
      const ENERGY = ${ENERGY};
      const SPEED = ${SPEED};
      const IDLE_FRAME_MS = ${IDLE_FRAME_MS};
      const REDUCED_FRAME_MS = ${REDUCED_FRAME_MS};

      const insts = new Map();
      let rafId = 0;
      let sleeping = false;
      let reduced = false;
      let fpsCap = 0;
      let lastTick = 0;
      let lastDraw = 0;

      const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
      const smoothstep = (a, b, x) => {
        const t = clamp((x - a) / (b - a));
        return t * t * (3 - 2 * t);
      };

      function compileShader(gl, type, src) {
        const s = gl.createShader(type);
        if (!s) return null;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          gl.deleteShader(s);
          return null;
        }
        return s;
      }

      function createGlState(canvas) {
        const gl = canvas.getContext('webgl2', {
          alpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          powerPreference: 'low-power',
          premultipliedAlpha: true,
        });
        if (!gl) return null;
        const vs = compileShader(gl, gl.VERTEX_SHADER, VS);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS);
        if (!vs || !fs) {
          if (vs) gl.deleteShader(vs);
          if (fs) gl.deleteShader(fs);
          return null;
        }
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          gl.deleteProgram(prog);
          return null;
        }
        gl.useProgram(prog);
        gl.disable(gl.DITHER);
        gl.clearColor(0, 0, 0, 0);
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const u = {};
        [
          'uSize', 'uBuffer', 'uHalfBox', 'uCenter', 'uCorner', 'uPadX', 'uPadBottom',
          'uPitch', 'uReach', 'uEnergy', 'uPhase', 'uFocus',
          'uThinking', 'uIsLight', 'uPulse', 'uIdlePal', 'uFocusPal',
        ].forEach((name) => { u[name] = gl.getUniformLocation(prog, name); });
        gl.uniform1f(u.uPitch, PITCH);
        gl.uniform1f(u.uReach, REACH);
        gl.uniform1f(u.uEnergy, ENERGY);
        return { gl, prog, vao, u };
      }

      function applyGeometry(inst, g) {
        inst.cardW = g.cardW;
        inst.cardH = g.cardH;
        inst.corner = g.corner;
        inst.padX = g.padX;
        inst.padTop = g.padTop;
        inst.padBottom = g.padBottom;
        inst.totalW = g.totalW;
        inst.totalH = g.totalH;
        inst.bufW = g.bufW;
        inst.bufH = g.bufH;
        inst.visible = g.visible !== false;
        const { gl, u } = inst.glState;
        if (inst.canvas.width !== g.bufW || inst.canvas.height !== g.bufH) {
          inst.canvas.width = g.bufW;
          inst.canvas.height = g.bufH;
          gl.viewport(0, 0, g.bufW, g.bufH);
        }
        gl.uniform2f(u.uSize, g.totalW, g.totalH);
        gl.uniform2f(u.uBuffer, g.bufW, g.bufH);
        gl.uniform2f(u.uHalfBox, g.cardW * 0.5, g.cardH * 0.5);
        gl.uniform2f(u.uCenter, g.padX + g.cardW * 0.5, g.padTop + g.cardH * 0.5);
        gl.uniform1f(u.uCorner, g.corner);
        gl.uniform1f(u.uPadX, g.padX);
        gl.uniform1f(u.uPadBottom, g.padBottom);
      }

      function applyColors(inst, c) {
        inst.isLight = Boolean(c.isLight);
        inst.tgtIdlePal.set(c.idle);
        inst.tgtFocusPal.set(c.focus);
        const { gl, u } = inst.glState;
        gl.uniform1f(u.uIsLight, inst.isLight ? 1.0 : 0.0);
        if (c.instant) {
          inst.curIdlePal.set(c.idle);
          inst.curFocusPal.set(c.focus);
          gl.uniform3fv(u.uIdlePal, inst.curIdlePal);
          gl.uniform3fv(u.uFocusPal, inst.curFocusPal);
          inst.palDirty = false;
        } else {
          inst.palDirty = true;
        }
      }

      function hasVisible() {
        for (const inst of insts.values()) {
          if (inst.visible && inst.bufW > 0 && inst.bufH > 0) return true;
        }
        return false;
      }

      function needsHighFps(nowSec) {
        if (reduced) return false;
        for (const inst of insts.values()) {
          if (!inst.visible) continue;
          if (inst.thinking || inst.thinkingSmooth > 0.01) return true;
          if (Math.abs((inst.focused ? 1 : 0) - inst.focusSmooth) > 0.01) return true;
          if (inst.palDirty) return true;
          const pdt = nowSec - inst.pulseAt;
          if (pdt >= 0 && pdt < 1.35 && inst.pulseAmp > 0) return true;
        }
        return false;
      }

      function stopLoop() {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }

      function ensureLoop() {
        if (sleeping || !hasVisible()) {
          stopLoop();
          return;
        }
        if (!rafId) {
          lastTick = performance.now();
          lastDraw = 0;
          rafId = requestAnimationFrame(tick);
        }
      }

      function drawOne(inst, dt, nowSec) {
        if (!inst.visible || inst.totalW <= 0 || inst.totalH <= 0 || inst.bufW <= 0 || inst.bufH <= 0) return;
        const lerpK = Math.min(1, dt * 6.5);
        inst.focusSmooth += ((inst.focused ? 1 : 0) - inst.focusSmooth) * lerpK;
        inst.thinkingSmooth += ((inst.thinking ? 1 : 0) - inst.thinkingSmooth) * Math.min(1, dt * 4.5);

        const { gl, u } = inst.glState;
        if (inst.palDirty) {
          let maxDiff = 0;
          for (let i = 0; i < 12; i += 1) {
            const di = (inst.tgtIdlePal[i] - inst.curIdlePal[i]) * lerpK;
            const df = (inst.tgtFocusPal[i] - inst.curFocusPal[i]) * lerpK;
            inst.curIdlePal[i] += di;
            inst.curFocusPal[i] += df;
            const rem = Math.max(Math.abs(inst.tgtIdlePal[i] - inst.curIdlePal[i]), Math.abs(inst.tgtFocusPal[i] - inst.curFocusPal[i]));
            if (rem > maxDiff) maxDiff = rem;
          }
          if (maxDiff < 0.0005) {
            inst.curIdlePal.set(inst.tgtIdlePal);
            inst.curFocusPal.set(inst.tgtFocusPal);
            inst.palDirty = false;
          }
          gl.uniform3fv(u.uIdlePal, inst.curIdlePal);
          gl.uniform3fv(u.uFocusPal, inst.curFocusPal);
        }

        const baseRate = (Math.PI * 2) / 14;
        const speedFactor = reduced ? 0.125 : SPEED;
        inst.phase = (inst.phase + dt * baseRate * speedFactor) % (Math.PI * 2 * 100);

        const pdt = nowSec - inst.pulseAt;
        let pulseR = 0;
        let pulseE = 0;
        if (pdt >= 0 && pdt < 1.35 && inst.pulseAmp > 0) {
          pulseR = 460 * pdt - 65 * pdt * pdt;
          pulseE = inst.pulseAmp * smoothstep(0, 0.07, pdt) * (1 - smoothstep(0.45, 1.35, pdt));
        }

        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(u.uPhase, inst.phase);
        gl.uniform1f(u.uFocus, inst.focusSmooth);
        gl.uniform1f(u.uThinking, inst.thinkingSmooth);
        gl.uniform4f(u.uPulse, inst.pulseOriginX, inst.pulseOriginY, pulseR, pulseE);
        gl.drawArrays(gl.TRIANGLES, 0, 18);
      }

      function tick(now) {
        rafId = 0;
        if (sleeping || !hasVisible()) return;
        rafId = requestAnimationFrame(tick);

        const nowSec = now * 0.001;
        const baseTargetMs = reduced ? REDUCED_FRAME_MS : (needsHighFps(nowSec) ? 0 : IDLE_FRAME_MS);
        const capMs = fpsCap > 0 ? Math.max(0, 1000 / fpsCap - 1.5) : 0;
        const targetMs = Math.max(baseTargetMs, capMs);
        if (targetMs > 0 && now - lastDraw < targetMs) return;

        const dt = Math.min(0.1, Math.max(0.001, (now - lastTick) * 0.001));
        lastTick = now;
        lastDraw = now;

        for (const inst of insts.values()) {
          drawOne(inst, dt, nowSec);
        }
      }

      function destroyInst(id) {
        const inst = insts.get(id);
        if (!inst) return;
        insts.delete(id);
        try {
          const { gl, prog, vao } = inst.glState;
          gl.deleteVertexArray(vao);
          gl.deleteProgram(prog);
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {}
        if (!hasVisible()) stopLoop();
      }

      self.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || !msg.type) return;
        switch (msg.type) {
          case 'init': {
            const glState = createGlState(msg.canvas);
            if (!glState) {
              self.postMessage({ type: 'init-failed', id: msg.id });
              return;
            }
            const inst = {
              id: msg.id,
              canvas: msg.canvas,
              glState,
              visible: msg.geom.visible !== false,
              isLight: Boolean(msg.colors.isLight),
              focused: Boolean(msg.state.focused),
              focusSmooth: msg.state.focused ? 1 : 0,
              thinking: Boolean(msg.state.thinking),
              thinkingSmooth: msg.state.thinking ? 1 : 0,
              phase: msg.phase || 0,
              pulseOriginX: 0,
              pulseOriginY: 0,
              pulseAt: -10,
              pulseAmp: 0,
              cardW: 0,
              cardH: 0,
              corner: 16,
              padX: 0,
              padTop: 10,
              padBottom: 14,
              totalW: 0,
              totalH: 0,
              bufW: 0,
              bufH: 0,
              curIdlePal: new Float32Array(12),
              curFocusPal: new Float32Array(12),
              tgtIdlePal: new Float32Array(12),
              tgtFocusPal: new Float32Array(12),
              palDirty: false,
            };
            insts.set(msg.id, inst);
            applyGeometry(inst, msg.geom);
            applyColors(inst, { ...msg.colors, instant: true });
            ensureLoop();
            break;
          }
          case 'geom': {
            const inst = insts.get(msg.id);
            if (!inst) return;
            applyGeometry(inst, msg.geom);
            ensureLoop();
            break;
          }
          case 'visible': {
            const inst = insts.get(msg.id);
            if (!inst) return;
            inst.visible = Boolean(msg.visible);
            ensureLoop();
            break;
          }
          case 'colors': {
            const inst = insts.get(msg.id);
            if (!inst) return;
            applyColors(inst, msg.colors);
            break;
          }
          case 'state': {
            const inst = insts.get(msg.id);
            if (!inst) return;
            if (typeof msg.focused === 'boolean') inst.focused = msg.focused;
            if (typeof msg.thinking === 'boolean') inst.thinking = msg.thinking;
            break;
          }
          case 'pulse': {
            const inst = insts.get(msg.id);
            if (!inst) return;
            inst.pulseOriginX = msg.ox;
            inst.pulseOriginY = msg.oy;
            inst.pulseAt = performance.now() * 0.001;
            inst.pulseAmp = msg.amp;
            break;
          }
          case 'remove':
            destroyInst(msg.id);
            break;
          case 'sleep':
            sleeping = Boolean(msg.sleeping);
            ensureLoop();
            break;
          case 'reduced':
            reduced = Boolean(msg.value);
            break;
          case 'fpsCap':
            fpsCap = Number(msg.fps) || 0;
            break;
          case 'dispose':
            stopLoop();
            for (const id of Array.from(insts.keys())) destroyInst(id);
            self.postMessage({ type: 'disposed' });
            break;
        }
      };

      self.postMessage({ type: 'ready' });
    })();`;
  }

  function postWorkerMessage(msg, transfer) {
    if (!sharedWorker || workerState !== 'ready') return false;
    try {
      if (transfer && transfer.length > 0) sharedWorker.postMessage(msg, transfer);
      else sharedWorker.postMessage(msg);
      return true;
    } catch {
      return false;
    }
  }

  function teardownWorker() {
    if (workerProbeTimer !== null) {
      clearTimeout(workerProbeTimer);
      workerProbeTimer = null;
    }
    if (sharedWorker) {
      const w = sharedWorker;
      sharedWorker = null;
      let terminated = false;
      const finish = () => {
        if (terminated) return;
        terminated = true;
        try { w.terminate(); } catch {}
      };
      const prevOnMsg = w.onmessage;
      w.onmessage = (ev) => {
        if (ev?.data?.type === 'disposed') {
          finish();
          return;
        }
        try { prevOnMsg?.(ev); } catch {}
      };
      try {
        w.postMessage({ type: 'dispose' });
        setTimeout(finish, 80);
      } catch {
        finish();
      }
    }
    workerSleepingSent = null;
    workerFpsCapSent = null;
  }

  function fallbackToMainThread() {
    if (workerState === 'fallback') return;
    workerState = 'fallback';
    teardownWorker();
    for (const inst of instances.values()) {
      if (!inst.glState) inst.fallbackToMainCanvas();
    }
    ensureLoop();
  }

  function ensureWorkerProbed() {
    if (workerState !== 'idle') return;
    const canOffscreen =
      typeof OffscreenCanvas === 'function' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.transferControlToOffscreen === 'function' &&
      typeof Worker === 'function' &&
      typeof Blob === 'function' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function';

    if (!canOffscreen) {
      workerState = 'fallback';
      return;
    }

    workerState = 'probing';
    let blobUrl = '';
    try {
      const blob = new Blob([buildWorkerSource()], { type: 'text/javascript' });
      blobUrl = URL.createObjectURL(blob);
      const w = new Worker(blobUrl);
      URL.revokeObjectURL(blobUrl);
      blobUrl = '';
      sharedWorker = w;

      w.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || !msg.type) return;
        if (msg.type === 'ready') {
          if (Hakiaura.destroyed || sharedWorker !== w) return;
          if (workerProbeTimer !== null) {
            clearTimeout(workerProbeTimer);
            workerProbeTimer = null;
          }
          workerState = 'ready';
          workerSleepingSent = null;
          workerFpsCapSent = null;
          postWorkerMessage({ type: 'reduced', value: isMotionReduced });
          syncWorkerFpsCap();
          for (const inst of instances.values()) {
            if (!inst.offscreenTransferred && !inst.glState) {
              inst.attachRenderer();
            }
          }
          syncWorkerSleepState();
        } else if (msg.type === 'init-failed') {
          const inst = instancesById.get(msg.id);
          if (inst && inst.card.isConnected) {
            inst.fallbackToMainCanvas();
          }
        }
      };

      w.onerror = () => {
        if (sharedWorker === w) fallbackToMainThread();
      };

      workerProbeTimer = setTimeout(() => {
        workerProbeTimer = null;
        if (workerState === 'probing') fallbackToMainThread();
      }, 1200);
    } catch {
      if (blobUrl) {
        try { URL.revokeObjectURL(blobUrl); } catch {}
      }
      workerState = 'fallback';
    }
  }

  function isCardEligible(card) {
    if (!card || !card.isConnected) return false;
    if (card.closest(EXCLUDE_ANCESTOR_SEL)) return false;
    const rect = card.getBoundingClientRect();
    return rect.width >= 120 && rect.height >= 40;
  }

  function resolveTriggerForCard(card) {
    const scope = card.closest('[data-testid="agent-input-box"]') || card.parentElement || card;
    return card.querySelector(TRIGGER_SEL) || scope.querySelector(TRIGGER_SEL) || null;
  }

  function detectThinkingForCard(card) {
    const convView = card.closest('[data-testid="conversation-view"]');
    if (convView && convView.getAttribute('data-hakiaura-conv-thinking') === '1') return true;
    const scope = card.closest('[data-testid="agent-input-box"]') || card;
    if (scope.querySelector('[data-testid="input-cancel-button"]')) return true;
    if (scope.querySelector('button[data-hakiaura-recording="1"], button[data-tooltip-id="input-send-button-record-tooltip"][aria-pressed="true"]')) {
      return true;
    }
    return false;
  }

  const PANE_SEL = '[data-testid="conversation-view"], [data-main-content-body], .agy-home, main';

  function findBoundingPane(card) {
    return card.closest(PANE_SEL) || document.body;
  }

  function computeAvailableGaps(card, rect) {
    const desiredX = Math.round(54 * REACH);
    let leftSpace = rect.left;
    let rightSpace = window.innerWidth - rect.right;
    let bottomSpace = window.innerHeight - rect.bottom;

    // Walk up through all pane & scroll/clip ancestors to clamp strictly inside the narrowest container
    let cur = card.parentElement;
    let depth = 0;
    while (cur && cur !== document.body && depth < 14) {
      const cs = getComputedStyle(cur);
      const cr = cur.getBoundingClientRect();
      if (cr.width > 0 && cr.height > 0) {
        const isClipX =
          cs.overflowX === 'auto' || cs.overflowX === 'scroll' ||
          cs.overflowX === 'hidden' || cs.overflowX === 'clip';
        const isScrollY = cs.overflowY === 'auto' || cs.overflowY === 'scroll';
        const isPane = typeof cur.matches === 'function' && cur.matches(PANE_SEL);

        if (isClipX || isPane) {
          leftSpace = Math.min(leftSpace, Math.max(0, rect.left - cr.left));
          rightSpace = Math.min(rightSpace, Math.max(0, cr.right - rect.right));
        }
        if (isScrollY || isPane) {
          bottomSpace = Math.min(bottomSpace, Math.max(0, cr.bottom - rect.bottom));
        }
      }
      cur = cur.parentElement;
      depth += 1;
    }

    // Leave a 2px horizontal safety margin so the canvas NEVER triggers a horizontal scrollbar;
    // extend bottom all the way to the viewport/pane rim so no dead gap remains underneath.
    const safeSide = Math.max(0, Math.floor(Math.min(leftSpace, rightSpace)) - 2);
    const padX = Math.min(desiredX, safeSide);
    const padBottom = Math.max(8, Math.min(48, Math.ceil(bottomSpace)));
    return { padX, padBottom };
  }

  function readCardModelColors(inst) {
    const docStyle = getComputedStyle(document.documentElement);
    const isLight = document.documentElement.getAttribute('data-hakiaura-scheme') === 'light';
    const goldRgb = parseCssColor(docStyle.getPropertyValue('--hakiaura-gold'));
    const fallbackAccent = parseCssColor(docStyle.getPropertyValue('--hakiaura-accent')) || (isLight ? [84, 77, 150] : [87, 184, 133]);

    const trigger = inst.trigger && inst.trigger.isConnected
      ? inst.trigger
      : resolveTriggerForCard(inst.card);
    inst.trigger = trigger;

    let tone = 'default';
    let isOrchestrator = false;
    let baseRgb = null;
    if (trigger) {
      tone = trigger.getAttribute('data-hakiaura-model-tone') || 'default';
      isOrchestrator = trigger.getAttribute('data-hakiaura-orchestrator') === '1';
      const tStyle = getComputedStyle(trigger);
      const rawDot = tStyle.getPropertyValue('--hakiaura-model-dot').trim();
      if (rawDot) baseRgb = parseCssColor(rawDot);
    }
    if (!baseRgb) {
      const convView = inst.card.closest('[data-testid="conversation-view"]');
      if (convView) {
        const vStyle = getComputedStyle(convView);
        baseRgb = parseCssColor(vStyle.getPropertyValue('--hakiaura-aura-primary-rgb'));
      }
    }
    if (!baseRgb) baseRgb = fallbackAccent;

    const derived = deriveModelPalettes(baseRgb, goldRgb, isLight, tone, isOrchestrator);
    return {
      isLight,
      tone,
      isOrchestrator,
      sig: `${isLight ? 'L' : 'D'}|${tone}|${isOrchestrator ? 'O' : 'S'}|${baseRgb.join(',')}|${goldRgb ? goldRgb.join(',') : ''}`,
      idle: derived.idle,
      focus: derived.focus,
    };
  }

  function createInstance(card) {
    ensureWorkerProbed();

    const makeCanvas = () => {
      const c = document.createElement('canvas');
      c.className = CANVAS_CLASS;
      c.setAttribute('data-hakiaura-own', '1');
      c.setAttribute('aria-hidden', 'true');
      return c;
    };

    const id = nextInstanceId;
    nextInstanceId += 1;

    const canvas = makeCanvas();
    card.setAttribute(HOST_ATTR, '1');
    card.appendChild(canvas);

    const inst = {
      id,
      card,
      canvas,
      glState: null,
      offscreenTransferred: false,
      trigger: null,
      triggerObs: null,
      unsubResize: null,
      unsubPaneResize: null,
      paneEl: null,
      visible: true,
      isLight: false,
      colorSig: '',
      lastModelKey: '',
      focused: card.matches(':focus-within'),
      focusSmooth: card.matches(':focus-within') ? 1 : 0,
      thinking: false,
      thinkingSmooth: 0,
      phase: Math.random() * Math.PI * 2,
      pulseOriginX: 0,
      pulseOriginY: 0,
      pulseAt: -10,
      pulseAmp: 0,
      lastTypePulse: 0,
      cardW: 0,
      cardH: 0,
      corner: 16,
      padX: -1,
      padTop: -1,
      padBottom: -1,
      totalW: 0,
      totalH: 0,
      bufW: 0,
      bufH: 0,
      curIdlePal: new Float32Array(12),
      curFocusPal: new Float32Array(12),
      tgtIdlePal: new Float32Array(12),
      tgtFocusPal: new Float32Array(12),
      palDirty: false,
      cleanups: [],
    };
    instancesById.set(id, inst);

    const getGeomPayload = () => ({
      cardW: inst.cardW,
      cardH: inst.cardH,
      corner: inst.corner,
      padX: inst.padX,
      padTop: inst.padTop,
      padBottom: inst.padBottom,
      totalW: inst.totalW,
      totalH: inst.totalH,
      bufW: inst.bufW,
      bufH: inst.bufH,
      visible: inst.visible,
    });

    const uploadMainStaticGeometry = () => {
      if (!inst.glState || inst.bufW <= 0 || inst.bufH <= 0) return;
      const { gl, u } = inst.glState;
      if (inst.canvas.width !== inst.bufW || inst.canvas.height !== inst.bufH) {
        inst.canvas.width = inst.bufW;
        inst.canvas.height = inst.bufH;
        gl.viewport(0, 0, inst.bufW, inst.bufH);
      }
      gl.uniform2f(u.uSize, inst.totalW, inst.totalH);
      gl.uniform2f(u.uBuffer, inst.bufW, inst.bufH);
      gl.uniform2f(u.uHalfBox, inst.cardW * 0.5, inst.cardH * 0.5);
      gl.uniform2f(u.uCenter, inst.padX + inst.cardW * 0.5, inst.padTop + inst.cardH * 0.5);
      gl.uniform1f(u.uCorner, inst.corner);
      gl.uniform1f(u.uPadX, inst.padX);
      gl.uniform1f(u.uPadBottom, inst.padBottom);
    };

    const uploadMainColors = (instant) => {
      if (!inst.glState) return;
      const { gl, u } = inst.glState;
      gl.uniform1f(u.uIsLight, inst.isLight ? 1.0 : 0.0);
      if (instant) {
        gl.uniform3fv(u.uIdlePal, inst.curIdlePal);
        gl.uniform3fv(u.uFocusPal, inst.curFocusPal);
        inst.palDirty = false;
      } else {
        inst.palDirty = true;
      }
    };

    const fallbackToMainCanvas = () => {
      if (inst.glState || !card.isConnected) return;
      if (inst.offscreenTransferred) {
        const fresh = makeCanvas();
        fresh.style.setProperty('--ht-pad-x', `${inst.padX}px`);
        fresh.style.setProperty('--ht-pad-top', `${inst.padTop}px`);
        fresh.style.setProperty('--ht-pad-bottom', `${inst.padBottom}px`);
        try { inst.canvas.replaceWith(fresh); } catch { card.appendChild(fresh); }
        inst.canvas = fresh;
        inst.offscreenTransferred = false;
      }
      const glState = createGlState(inst.canvas);
      if (!glState) return;
      inst.glState = glState;
      const targetCanvas = inst.canvas;
      const onContextLost = (e) => {
        e.preventDefault();
        inst.glState = null;
        stopLoop();
      };
      const onContextRestored = () => {
        if (!card.isConnected || inst.offscreenTransferred) return;
        const rebuilt = createGlState(targetCanvas);
        if (!rebuilt) return;
        inst.glState = rebuilt;
        uploadMainStaticGeometry();
        uploadMainColors(true);
        ensureLoop();
      };
      targetCanvas.addEventListener('webglcontextlost', onContextLost);
      targetCanvas.addEventListener('webglcontextrestored', onContextRestored);
      inst.cleanups.push(() => {
        targetCanvas.removeEventListener('webglcontextlost', onContextLost);
        targetCanvas.removeEventListener('webglcontextrestored', onContextRestored);
      });
      uploadMainStaticGeometry();
      uploadMainColors(true);
      ensureLoop();
    };
    inst.fallbackToMainCanvas = fallbackToMainCanvas;

    const attachRenderer = () => {
      if (inst.offscreenTransferred || inst.glState || !card.isConnected) return;
      if (workerState === 'ready' && sharedWorker) {
        try {
          const offscreen = inst.canvas.transferControlToOffscreen();
          inst.offscreenTransferred = true;
          const ok = postWorkerMessage(
            {
              type: 'init',
              id: inst.id,
              canvas: offscreen,
              geom: getGeomPayload(),
              colors: {
                isLight: inst.isLight,
                idle: Array.from(inst.tgtIdlePal),
                focus: Array.from(inst.tgtFocusPal),
              },
              state: {
                focused: inst.focused,
                thinking: inst.thinking,
              },
              phase: inst.phase,
            },
            [offscreen],
          );
          if (ok) {
            syncWorkerSleepState();
            return;
          }
        } catch {
          fallbackToMainCanvas();
          return;
        }
      }
      if (workerState === 'fallback') {
        fallbackToMainCanvas();
      }
    };
    inst.attachRenderer = attachRenderer;

    const triggerPulse = (ox = 0, oy = 0, amp = 0.9) => {
      if (inst.offscreenTransferred) {
        postWorkerMessage({ type: 'pulse', id: inst.id, ox, oy, amp });
        return;
      }
      inst.pulseOriginX = ox;
      inst.pulseOriginY = oy;
      inst.pulseAt = performance.now() * 0.001;
      inst.pulseAmp = amp;
    };
    inst.triggerPulse = triggerPulse;

    const setFocused = (nextFocused) => {
      const val = Boolean(nextFocused);
      if (val === inst.focused) return;
      inst.focused = val;
      if (inst.offscreenTransferred) {
        postWorkerMessage({ type: 'state', id: inst.id, focused: val });
      }
    };

    const setThinking = (nextThinking) => {
      const val = Boolean(nextThinking);
      if (val === inst.thinking) return;
      inst.thinking = val;
      if (inst.offscreenTransferred) {
        postWorkerMessage({ type: 'state', id: inst.id, thinking: val });
      }
    };
    inst.setThinking = setThinking;

    const syncGeometry = () => {
      if (!card.isConnected) return;
      const rect = card.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 40) {
        if (inst.visible) {
          inst.visible = false;
          if (inst.offscreenTransferred) {
            postWorkerMessage({ type: 'visible', id: inst.id, visible: false });
            syncWorkerSleepState();
          } else {
            ensureLoop();
          }
        }
        return;
      }
      const wasHidden = !inst.visible;
      inst.visible = true;

      const gaps = computeAvailableGaps(card, rect);
      const padX = gaps.padX;
      const padTop = 10;
      const padBottom = gaps.padBottom;
      if (inst.cachedCorner === undefined) {
        const radiusRaw = parseFloat(getComputedStyle(card).borderBottomLeftRadius);
        inst.cachedCorner = Number.isFinite(radiusRaw) && radiusRaw > 4 ? Math.min(24, radiusRaw) : 16;
      }
      const corner = inst.cachedCorner;

      const totalW = Math.ceil(rect.width + padX * 2);
      const totalH = Math.ceil(rect.height + padTop + padBottom);
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const bufW = Math.max(1, Math.round(totalW * dpr));
      const bufH = Math.max(1, Math.round(totalH * dpr));

      const geomChanged =
        wasHidden ||
        inst.cardW !== rect.width ||
        inst.cardH !== rect.height ||
        inst.corner !== corner ||
        inst.padX !== padX ||
        inst.padTop !== padTop ||
        inst.padBottom !== padBottom ||
        inst.totalW !== totalW ||
        inst.totalH !== totalH ||
        inst.bufW !== bufW ||
        inst.bufH !== bufH;

      inst.cardW = rect.width;
      inst.cardH = rect.height;
      inst.corner = corner;
      inst.totalW = totalW;
      inst.totalH = totalH;
      inst.bufW = bufW;
      inst.bufH = bufH;

      if (inst.padX !== padX) {
        inst.padX = padX;
        inst.canvas.style.setProperty('--ht-pad-x', `${padX}px`);
      }
      if (inst.padTop !== padTop) {
        inst.padTop = padTop;
        inst.canvas.style.setProperty('--ht-pad-top', `${padTop}px`);
      }
      if (inst.padBottom !== padBottom) {
        inst.padBottom = padBottom;
        inst.canvas.style.setProperty('--ht-pad-bottom', `${padBottom}px`);
      }

      if (!geomChanged) return;

      if (inst.offscreenTransferred) {
        postWorkerMessage({ type: 'geom', id: inst.id, geom: getGeomPayload() });
        if (wasHidden) syncWorkerSleepState();
      } else if (inst.glState) {
        uploadMainStaticGeometry();
        if (wasHidden) ensureLoop();
      }
    };
    inst.syncGeometry = syncGeometry;

    const syncColors = (instant = false, allowModelPulse = false) => {
      if (!card.isConnected) return;
      const info = readCardModelColors(inst);
      inst.isLight = info.isLight;

      const nextKey = `${info.tone}|${info.isOrchestrator ? 'O' : 'S'}`;
      const modelChanged = Boolean(
        inst.lastModelKey &&
        !inst.lastModelKey.startsWith('default|') &&
        info.tone !== 'default' &&
        inst.lastModelKey !== nextKey,
      );
      inst.lastModelKey = nextKey;

      if (info.sig !== inst.colorSig || instant) {
        inst.colorSig = info.sig;
        inst.tgtIdlePal.set(info.idle);
        inst.tgtFocusPal.set(info.focus);
        if (instant) {
          inst.curIdlePal.set(info.idle);
          inst.curFocusPal.set(info.focus);
        } else if (allowModelPulse && modelChanged) {
          triggerPulse(-inst.cardW * 0.34, inst.cardH * 0.32, 1.15);
        }
        if (inst.offscreenTransferred) {
          postWorkerMessage({
            type: 'colors',
            id: inst.id,
            colors: {
              isLight: inst.isLight,
              idle: info.idle,
              focus: info.focus,
              instant,
            },
          });
        } else if (inst.glState) {
          uploadMainColors(instant);
        }
      }
    };
    inst.syncColors = syncColors;

    const bindTriggerObserver = (syncOnChange = false) => {
      const trigger = resolveTriggerForCard(card);
      if (trigger === inst.trigger && inst.triggerObs) return;
      const changed = trigger !== inst.trigger;
      if (inst.triggerObs) {
        try { inst.triggerObs.disconnect(); } catch {}
        inst.triggerObs = null;
      }
      inst.trigger = trigger;
      if (trigger && typeof MutationObserver === 'function') {
        const obs = new MutationObserver(() => {
          if (Hakiaura.destroyed) return;
          syncColors(false, true);
        });
        obs.observe(trigger, {
          attributes: true,
          attributeFilter: ['data-hakiaura-model-tone', 'data-hakiaura-model-sig', 'data-hakiaura-orchestrator', 'data-model-label'],
        });
        inst.triggerObs = obs;
      }
      if (syncOnChange && changed && trigger) {
        syncColors(false, true);
      }
    };
    inst.bindTriggerObserver = bindTriggerObserver;

    // Focus / Blur / Typing / Send Listeners
    const onFocusIn = () => {
      if (!inst.focused) {
        setFocused(true);
        triggerPulse(0, inst.cardH * 0.15, 0.85);
      }
    };
    const onFocusOut = () => {
      queueMicrotask(() => {
        if (!card.isConnected) return;
        if (!card.matches(':focus-within')) {
          setFocused(false);
        }
      });
    };
    const onInput = () => {
      const now = performance.now();
      if (now - inst.lastTypePulse > 450) {
        inst.lastTypePulse = now;
        triggerPulse(-inst.cardW * 0.22, 0, 0.28);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        triggerPulse(inst.cardW * 0.42, inst.cardH * 0.28, 1.25);
      }
    };
    const onClick = (e) => {
      const target = e.target;
      if (target && target.closest?.('[data-testid="send-button"], .agy-send-button')) {
        triggerPulse(inst.cardW * 0.42, inst.cardH * 0.28, 1.25);
      }
    };

    card.addEventListener('focusin', onFocusIn);
    card.addEventListener('focusout', onFocusOut);
    card.addEventListener('input', onInput);
    card.addEventListener('keydown', onKeyDown, true);
    card.addEventListener('click', onClick, true);
    inst.cleanups.push(() => {
      card.removeEventListener('focusin', onFocusIn);
      card.removeEventListener('focusout', onFocusOut);
      card.removeEventListener('input', onInput);
      card.removeEventListener('keydown', onKeyDown, true);
      card.removeEventListener('click', onClick, true);
    });

    const observeTarget = (el, cb) => {
      if (!el) return null;
      if (typeof Hakiaura.observeResize === 'function') {
        return Hakiaura.observeResize(el, cb);
      }
      if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(cb);
        ro.observe(el);
        return () => ro.disconnect();
      }
      return null;
    };

    const scheduleSyncGeometry = () => {
      if (Hakiaura.destroyed || !card.isConnected) return;
      const split = document.querySelector('[data-testid="sidebar-split"]');
      if (split && split.hasAttribute('data-split-transition')) {
        if (inst.geomDeferTimer) clearTimeout(inst.geomDeferTimer);
        inst.geomDeferTimer = setTimeout(() => {
          inst.geomDeferTimer = 0;
          scheduleSyncGeometry();
        }, 240);
        return;
      }
      if (inst.geomRaf) return;
      inst.geomRaf = requestAnimationFrame(() => {
        inst.geomRaf = 0;
        syncGeometry();
      });
    };
    inst.scheduleSyncGeometry = scheduleSyncGeometry;
    inst.cleanups.push(() => {
      if (inst.geomRaf) {
        cancelAnimationFrame(inst.geomRaf);
        inst.geomRaf = 0;
      }
      if (inst.geomDeferTimer) {
        clearTimeout(inst.geomDeferTimer);
        inst.geomDeferTimer = 0;
      }
    });

    inst.unsubResize = observeTarget(card, () => scheduleSyncGeometry());
    // Also watch the bounding pane so opening/closing/resizing sidebars immediately reclamps padX
    const bindPaneObserver = () => {
      if (inst.paneEl && inst.paneEl.isConnected) return;
      if (inst.unsubPaneResize) {
        try { inst.unsubPaneResize(); } catch {}
        inst.unsubPaneResize = null;
      }
      inst.paneEl = null;
      const paneEl = findBoundingPane(card);
      if (paneEl && paneEl !== card && paneEl !== document.body) {
        inst.paneEl = paneEl;
        inst.unsubPaneResize = observeTarget(paneEl, () => scheduleSyncGeometry());
      }
    };
    inst.bindPaneObserver = bindPaneObserver;
    bindPaneObserver();

    bindTriggerObserver(false);
    syncGeometry();
    syncColors(true, false);
    inst.thinking = detectThinkingForCard(card);
    inst.thinkingSmooth = inst.thinking ? 1 : 0;
    attachRenderer();

    return inst;
  }

  function destroyInstance(inst) {
    if (!inst) return;
    instancesById.delete(inst.id);
    if (inst.triggerObs) {
      try { inst.triggerObs.disconnect(); } catch {}
      inst.triggerObs = null;
    }
    if (inst.unsubResize) {
      try { inst.unsubResize(); } catch {}
      inst.unsubResize = null;
    }
    if (inst.unsubPaneResize) {
      try { inst.unsubPaneResize(); } catch {}
      inst.unsubPaneResize = null;
    }
    inst.paneEl = null;
    for (let i = 0; i < inst.cleanups.length; i += 1) {
      try { inst.cleanups[i](); } catch {}
    }
    inst.cleanups.length = 0;

    if (inst.offscreenTransferred) {
      postWorkerMessage({ type: 'remove', id: inst.id });
      inst.offscreenTransferred = false;
    }
    if (inst.glState) {
      try {
        const { gl, prog, vao } = inst.glState;
        gl.deleteVertexArray(vao);
        gl.deleteProgram(prog);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
      inst.glState = null;
    }

    try { inst.canvas.remove(); } catch {}
    try { inst.card.removeAttribute(HOST_ATTR); } catch {}
  }

  function drawInstance(inst, dt, nowSec, reduced) {
    if (!inst.glState || inst.totalW <= 0 || inst.totalH <= 0 || inst.bufW <= 0 || inst.bufH <= 0) return;

    const lerpK = Math.min(1, dt * 6.5);
    inst.focusSmooth += ((inst.focused ? 1 : 0) - inst.focusSmooth) * lerpK;
    inst.thinkingSmooth += ((inst.thinking ? 1 : 0) - inst.thinkingSmooth) * Math.min(1, dt * 4.5);

    const { gl, u } = inst.glState;
    if (inst.palDirty) {
      let maxDiff = 0;
      for (let i = 0; i < 12; i += 1) {
        inst.curIdlePal[i] += (inst.tgtIdlePal[i] - inst.curIdlePal[i]) * lerpK;
        inst.curFocusPal[i] += (inst.tgtFocusPal[i] - inst.curFocusPal[i]) * lerpK;
        const rem = Math.max(
          Math.abs(inst.tgtIdlePal[i] - inst.curIdlePal[i]),
          Math.abs(inst.tgtFocusPal[i] - inst.curFocusPal[i]),
        );
        if (rem > maxDiff) maxDiff = rem;
      }
      if (maxDiff < 0.0005) {
        inst.curIdlePal.set(inst.tgtIdlePal);
        inst.curFocusPal.set(inst.tgtFocusPal);
        inst.palDirty = false;
      }
      gl.uniform3fv(u.uIdlePal, inst.curIdlePal);
      gl.uniform3fv(u.uFocusPal, inst.curFocusPal);
    }

    const baseRate = (Math.PI * 2) / 14;
    const speedFactor = reduced ? 0.125 : SPEED;
    inst.phase = (inst.phase + dt * baseRate * speedFactor) % (Math.PI * 2 * 100);

    const pdt = nowSec - inst.pulseAt;
    let pulseR = 0;
    let pulseE = 0;
    if (pdt >= 0 && pdt < 1.35 && inst.pulseAmp > 0) {
      pulseR = 460 * pdt - 65 * pdt * pdt;
      pulseE = inst.pulseAmp * smoothstep(0, 0.07, pdt) * (1 - smoothstep(0.45, 1.35, pdt));
    }

    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(u.uPhase, inst.phase);
    gl.uniform1f(u.uFocus, inst.focusSmooth);
    gl.uniform1f(u.uThinking, inst.thinkingSmooth);
    gl.uniform4f(u.uPulse, inst.pulseOriginX, inst.pulseOriginY, pulseR, pulseE);

    gl.drawArrays(gl.TRIANGLES, 0, 18);
  }

  function stopLoop() {
    if (rafId) {
      cancelRaf(rafId);
      rafId = 0;
    }
  }

  function hasVisibleMainInstance() {
    for (const inst of instances.values()) {
      if (inst.glState && inst.visible && inst.card.isConnected) return true;
    }
    return false;
  }

  function hasAnyVisibleInstance() {
    for (const inst of instances.values()) {
      if (inst.visible && inst.card.isConnected) return true;
    }
    return false;
  }

  function isGloballyPaused() {
    return !enabled || Hakiaura.destroyed || document.hidden || Boolean(Hakiaura.isWindowSleeping?.()) || !hasAnyVisibleInstance();
  }

  function syncWorkerSleepState() {
    if (workerState !== 'ready' || !sharedWorker) return;
    const nextSleeping = isGloballyPaused();
    if (nextSleeping !== workerSleepingSent) {
      workerSleepingSent = nextSleeping;
      postWorkerMessage({ type: 'sleep', sleeping: nextSleeping });
    }
  }

  function syncWorkerFpsCap() {
    if (workerState !== 'ready' || !sharedWorker) return;
    const nextFps = Number(Hakiaura.motion?.getFps?.() ?? Hakiaura.getPref?.('perfMotionFps', 0) ?? 0) || 0;
    if (nextFps !== workerFpsCapSent) {
      workerFpsCapSent = nextFps;
      postWorkerMessage({ type: 'fpsCap', fps: nextFps });
    }
  }

  function shouldRun() {
    return !isGloballyPaused() && hasVisibleMainInstance();
  }

  function mainNeedsActiveFps(nowSec) {
    if (isMotionReduced) return false;
    for (const inst of instances.values()) {
      if (!inst.glState || !inst.visible || !inst.card.isConnected) continue;
      if (inst.thinking || inst.thinkingSmooth > 0.01) return true;
      if (inst.palDirty) return true;
      const pdt = nowSec - inst.pulseAt;
      if (pdt >= 0 && pdt < 1.35 && inst.pulseAmp > 0) return true;
    }
    return false;
  }

  function tick(now) {
    rafId = 0;
    if (!shouldRun()) return;
    rafId = scheduleRaf(tick);

    const nowSec = now * 0.001;
    const baseTargetMs = isMotionReduced
      ? REDUCED_FRAME_MS
      : (mainNeedsActiveFps(nowSec) ? FALLBACK_ACTIVE_MS : IDLE_FRAME_MS);
    const motionMs = Hakiaura.motion?.getFrameIntervalMs?.() || 0;
    const effectiveTargetMs = motionMs > 0
      ? (motionMs >= baseTargetMs ? 0 : Math.max(0, baseTargetMs - 2))
      : baseTargetMs;
    if (effectiveTargetMs > 16 && now - lastDraw < effectiveTargetMs) return;

    const dt = Math.min(0.1, Math.max(0.001, (now - lastTick) * 0.001));
    lastTick = now;
    lastDraw = now;

    for (const inst of instances.values()) {
      if (!inst.glState || !inst.visible || !inst.card.isConnected) continue;
      drawInstance(inst, dt, nowSec, isMotionReduced);
    }
  }

  function ensureLoop() {
    syncWorkerSleepState();
    if (!shouldRun()) {
      stopLoop();
      return;
    }
    if (!rafId) {
      lastTick = performance.now();
      lastDraw = 0;
      rafId = scheduleRaf(tick);
    }
  }

  function syncCards() {
    if (Hakiaura.destroyed) return;

    if (!enabled) {
      for (const inst of instances.values()) destroyInstance(inst);
      instances.clear();
      instancesById.clear();
      stopLoop();
      syncWorkerSleepState();
      return;
    }

    const cards = Array.from(document.querySelectorAll(CARD_SEL));
    const needsMount = cards.some((card) => !instances.has(card) && !card.closest(EXCLUDE_ANCESTOR_SEL));
    if (needsMount && Hakiaura.shouldDeferMount?.('composerHalftone')) return;
    const validSet = new Set();

    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      let inst = instances.get(card);
      if (inst) {
        // Geometry is kept fresh by the ResizeObservers created in createInstance,
        // and palettes by the trigger MutationObserver / theme hook. Re-measuring
        // (getBoundingClientRect + getComputedStyle) on every sync would force
        // layout/style flushes while the host is streaming tokens.
        if (!card.isConnected || card.closest(EXCLUDE_ANCESTOR_SEL)) continue;
        validSet.add(card);
        if (!inst.canvas.isConnected) {
          card.appendChild(inst.canvas);
        }
        inst.bindPaneObserver();
        inst.bindTriggerObserver(true);
        inst.setThinking(detectThinkingForCard(card));
        continue;
      }
      if (!isCardEligible(card)) continue;
      validSet.add(card);
      inst = createInstance(card);
      if (inst) instances.set(card, inst);
    }

    for (const [card, inst] of instances.entries()) {
      if (!validSet.has(card)) {
        destroyInstance(inst);
        instances.delete(card);
      }
    }

    ensureLoop();
  }

  const onWindowResize = () => {
    if (Hakiaura.destroyed || !enabled) return;
    for (const inst of instances.values()) {
      inst.scheduleSyncGeometry?.();
    }
  };
  const onVisibilityChange = () => {
    ensureLoop();
  };
  window.addEventListener('resize', onWindowResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityChange);

  const unsubTheme = Hakiaura.onThemeChange?.(() => {
    for (const inst of instances.values()) {
      inst.cachedCorner = undefined;
      inst.syncColors(false, false);
    }
  });

  const unsubSleep = Hakiaura.onSleepChange?.(() => {
    ensureLoop();
  });

  const unsubPref = Hakiaura.onPrefChange?.(PREF_KEY, (next) => {
    enabled = Boolean(next);
    syncCards();
  });

  const unsubMotion = Hakiaura.motion?.onChange
    ? Hakiaura.motion.onChange(() => { syncWorkerFpsCap(); })
    : Hakiaura.onPrefChange?.('perfMotionFps', () => { syncWorkerFpsCap(); });

  Hakiaura.subscribeSync(syncCards);
  Hakiaura.registerCleanup(() => {
    stopLoop();
    window.removeEventListener('resize', onWindowResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    try { reducedMql?.removeEventListener?.('change', onReducedMotionChange); } catch {}
    try { unsubTheme?.(); } catch {}
    try { unsubSleep?.(); } catch {}
    try { unsubPref?.(); } catch {}
    try { unsubMotion?.(); } catch {}
    for (const inst of instances.values()) destroyInstance(inst);
    instances.clear();
    instancesById.clear();
    teardownWorker();
    workerState = 'idle';
  });

  syncCards();
})();
