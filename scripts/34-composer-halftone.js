/*
 * Hakiaura Composer Optical Halftone Aura (1-Pass WebGL2)
 * - U-shaped screen-space hexagonal halftone cradle wrapping Left + Bottom + Right
 *   (clean top bar & mascot perch; flanks start softly from top corners and build into bottom)
 * - Always follows the active model identity color (muted on blur, luminous on focus)
 * - Directional bottom compression adapts automatically to AGY's real tight bottom gap
 * - Zero FBO, interior pixels discarded, 30fps throttled, auto-pauses on sleep / hidden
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
  const TARGET_FRAME_MS = 32; // ~30fps low-power
  const MAX_DPR = 2;

  let enabled = Boolean(Hakiaura.getPref(PREF_KEY, true));
  const instances = new Map(); // cardEl -> Instance
  let rafId = 0;
  let lastTick = 0;
  let lastDraw = 0;

  const motionReduced = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // ── Color Parsing & 4-Stop Optical Palette Derivation ──────────────────────
  function parseCssColor(str) {
    const s = String(str || '').trim();
    if (!s) return null;
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const n = parseInt(h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const rgb = s.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (rgb) {
      return [
        clamp(Math.round(parseFloat(rgb[1])), 0, 255),
        clamp(Math.round(parseFloat(rgb[2])), 0, 255),
        clamp(Math.round(parseFloat(rgb[3])), 0, 255),
      ];
    }
    const bare = s.match(/^([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)$/);
    if (bare) {
      return [
        clamp(Math.round(parseFloat(bare[1])), 0, 255),
        clamp(Math.round(parseFloat(bare[2])), 0, 255),
        clamp(Math.round(parseFloat(bare[3])), 0, 255),
      ];
    }
    return null;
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

  // ── 1-Pass WebGL2 Shaders ──────────────────────────────────────────────────
  const VS = `#version 300 es
    const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
    void main() { gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0); }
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
      float uShape = mix(0.32, 1.0, pow(ramp, 1.15)) * topCleanQ;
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
      float vyP = clamp((p.y + uHalfBox.y) / max(2.0 * uHalfBox.y, 1.0), 0.0, 1.0);
      float isSideP = smoothstep(uHalfBox.x - uCorner - 6.0, uHalfBox.x - 1.0, abs(p.x));
      float topCleanP = mix(
        smoothstep(-uHalfBox.y + 1.0, -uHalfBox.y + 8.0, p.y),
        smoothstep(-uHalfBox.y - 7.0, -uHalfBox.y + 5.0, p.y),
        isSideP
      );
      float rim = mix(0.32, 1.0, pow(smoothstep(0.0, 1.0, vyP), 1.15)) * topCleanP;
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

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const u = {};
    [
      'uSize', 'uBuffer', 'uHalfBox', 'uCenter', 'uCorner', 'uPadX', 'uPadBottom',
      'uPitch', 'uReach', 'uEnergy', 'uPhase', 'uFocus',
      'uThinking', 'uIsLight', 'uPulse', 'uIdlePal', 'uFocusPal',
    ].forEach((name) => { u[name] = gl.getUniformLocation(prog, name); });

    return { gl, prog, vao, u };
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
      if (!baseRgb) {
        const dotEl = trigger.querySelector('.hakiaura-model-dot');
        if (dotEl) baseRgb = parseCssColor(getComputedStyle(dotEl).backgroundColor);
      }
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
    const canvas = document.createElement('canvas');
    canvas.className = CANVAS_CLASS;
    canvas.setAttribute('data-hakiaura-own', '1');
    canvas.setAttribute('aria-hidden', 'true');

    const glState = createGlState(canvas);
    if (!glState) return null;

    card.setAttribute(HOST_ATTR, '1');
    card.appendChild(canvas);

    const inst = {
      card,
      canvas,
      glState,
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
      cleanups: [],
    };

    const triggerPulse = (ox = 0, oy = 0, amp = 0.9) => {
      inst.pulseOriginX = ox;
      inst.pulseOriginY = oy;
      inst.pulseAt = performance.now() * 0.001;
      inst.pulseAmp = amp;
    };
    inst.triggerPulse = triggerPulse;

    const syncGeometry = () => {
      if (!card.isConnected) return;
      const rect = card.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 40) {
        if (inst.visible) {
          inst.visible = false;
          ensureLoop();
        }
        return;
      }
      const wasHidden = !inst.visible;
      inst.visible = true;

      const gaps = computeAvailableGaps(card, rect);
      const padX = gaps.padX;
      const padTop = 10;
      const padBottom = gaps.padBottom;
      const radiusRaw = parseFloat(getComputedStyle(card).borderBottomLeftRadius);
      const corner = Number.isFinite(radiusRaw) && radiusRaw > 4 ? Math.min(24, radiusRaw) : 16;

      inst.cardW = rect.width;
      inst.cardH = rect.height;
      inst.corner = corner;

      if (inst.padX !== padX) {
        inst.padX = padX;
        canvas.style.setProperty('--ht-pad-x', `${padX}px`);
      }
      if (inst.padTop !== padTop) {
        inst.padTop = padTop;
        canvas.style.setProperty('--ht-pad-top', `${padTop}px`);
      }
      if (inst.padBottom !== padBottom) {
        inst.padBottom = padBottom;
        canvas.style.setProperty('--ht-pad-bottom', `${padBottom}px`);
      }

      const totalW = Math.ceil(rect.width + padX * 2);
      const totalH = Math.ceil(rect.height + padTop + padBottom);
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const bufW = Math.max(1, Math.round(totalW * dpr));
      const bufH = Math.max(1, Math.round(totalH * dpr));

      inst.totalW = totalW;
      inst.totalH = totalH;
      if (canvas.width !== bufW || canvas.height !== bufH) {
        canvas.width = bufW;
        canvas.height = bufH;
        inst.bufW = bufW;
        inst.bufH = bufH;
        inst.glState.gl.viewport(0, 0, inst.bufW, inst.bufH);
      }
      if (wasHidden) ensureLoop();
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
        inst.focused = true;
        triggerPulse(0, inst.cardH * 0.15, 0.85);
      }
    };
    const onFocusOut = () => {
      queueMicrotask(() => {
        if (!card.isConnected) return;
        if (!card.matches(':focus-within')) {
          inst.focused = false;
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

    inst.unsubResize = observeTarget(card, () => syncGeometry());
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
        inst.unsubPaneResize = observeTarget(paneEl, () => syncGeometry());
      }
    };
    inst.bindPaneObserver = bindPaneObserver;
    bindPaneObserver();

    bindTriggerObserver(false);
    syncGeometry();
    syncColors(true, false);
    inst.thinking = detectThinkingForCard(card);
    inst.thinkingSmooth = inst.thinking ? 1 : 0;

    return inst;
  }

  function destroyInstance(inst) {
    if (!inst) return;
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

    try {
      const { gl, prog, vao } = inst.glState;
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {}

    try { inst.canvas.remove(); } catch {}
    try { inst.card.removeAttribute(HOST_ATTR); } catch {}
  }

  function drawInstance(inst, dt, nowSec, reduced) {
    if (inst.totalW <= 0 || inst.totalH <= 0 || inst.bufW <= 0 || inst.bufH <= 0) return;

    const lerpK = Math.min(1, dt * 6.5);
    inst.focusSmooth += ((inst.focused ? 1 : 0) - inst.focusSmooth) * lerpK;
    inst.thinkingSmooth += ((inst.thinking ? 1 : 0) - inst.thinkingSmooth) * Math.min(1, dt * 4.5);

    for (let i = 0; i < 12; i += 1) {
      inst.curIdlePal[i] += (inst.tgtIdlePal[i] - inst.curIdlePal[i]) * lerpK;
      inst.curFocusPal[i] += (inst.tgtFocusPal[i] - inst.curFocusPal[i]) * lerpK;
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

    const { gl, u } = inst.glState;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.uniform2f(u.uSize, inst.totalW, inst.totalH);
    gl.uniform2f(u.uBuffer, inst.bufW, inst.bufH);
    gl.uniform2f(u.uHalfBox, inst.cardW * 0.5, inst.cardH * 0.5);
    gl.uniform2f(u.uCenter, inst.padX + inst.cardW * 0.5, inst.padTop + inst.cardH * 0.5);
    gl.uniform1f(u.uCorner, inst.corner);
    gl.uniform1f(u.uPadX, inst.padX);
    gl.uniform1f(u.uPadBottom, inst.padBottom);
    gl.uniform1f(u.uPitch, PITCH);
    gl.uniform1f(u.uReach, REACH);
    gl.uniform1f(u.uEnergy, ENERGY);
    gl.uniform1f(u.uPhase, inst.phase);
    gl.uniform1f(u.uFocus, inst.focusSmooth);
    gl.uniform1f(u.uThinking, inst.thinkingSmooth);
    gl.uniform1f(u.uIsLight, inst.isLight ? 1.0 : 0.0);
    gl.uniform4f(u.uPulse, inst.pulseOriginX, inst.pulseOriginY, pulseR, pulseE);
    gl.uniform3fv(u.uIdlePal, inst.curIdlePal);
    gl.uniform3fv(u.uFocusPal, inst.curFocusPal);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function hasVisibleInstance() {
    for (const inst of instances.values()) {
      if (inst.visible && inst.card.isConnected) return true;
    }
    return false;
  }

  function shouldRun() {
    return enabled && !Hakiaura.destroyed && hasVisibleInstance() && !document.hidden && !Hakiaura.isWindowSleeping?.();
  }

  function tick(now) {
    rafId = 0;
    if (!shouldRun()) return;
    rafId = requestAnimationFrame(tick);

    if (now - lastDraw < TARGET_FRAME_MS - 1.5) return;
    const dt = Math.min(0.08, Math.max(0.001, (now - lastTick) * 0.001));
    lastTick = now;
    lastDraw = now;

    const nowSec = now * 0.001;
    const reduced = motionReduced();
    for (const inst of instances.values()) {
      if (!inst.visible || !inst.card.isConnected) continue;
      drawInstance(inst, dt, nowSec, reduced);
    }
  }

  function ensureLoop() {
    if (!shouldRun()) {
      stopLoop();
      return;
    }
    if (!rafId) {
      lastTick = performance.now();
      lastDraw = 0;
      rafId = requestAnimationFrame(tick);
    }
  }

  function syncCards() {
    if (Hakiaura.destroyed) return;

    if (!enabled) {
      for (const inst of instances.values()) destroyInstance(inst);
      instances.clear();
      stopLoop();
      return;
    }

    const cards = Array.from(document.querySelectorAll(CARD_SEL));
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
        inst.thinking = detectThinkingForCard(card);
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
      inst.syncGeometry();
    }
  };
  window.addEventListener('resize', onWindowResize, { passive: true });

  const unsubTheme = Hakiaura.onThemeChange?.(() => {
    for (const inst of instances.values()) {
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

  Hakiaura.subscribeSync(syncCards);
  Hakiaura.registerCleanup(() => {
    stopLoop();
    window.removeEventListener('resize', onWindowResize);
    try { unsubTheme?.(); } catch {}
    try { unsubSleep?.(); } catch {}
    try { unsubPref?.(); } catch {}
    for (const inst of instances.values()) destroyInstance(inst);
    instances.clear();
  });

  syncCards();
})();
