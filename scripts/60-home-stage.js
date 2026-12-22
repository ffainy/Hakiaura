/*
 * Interactive Mossy Forest Home Stage for AGY UI Tweaks
 * - Layer 1: WebGL2 drifting-mist glyph ripple field (MIT derived from Nwflower/dsh-claude-style)
 *   enhanced with throttled mouse-move wake ripples and mossy emerald/warm-gold palette.
 * - Layer 2: Blank-click breaching Hakimi cat silhouette alternating code-fill & halftone-dot modes,
 *   triggering a secondary landing water ripple on dive.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const STAGE_CLASS = 'hakiaura-home-stage';
  const RIPPLE_CANVAS_CLASS = 'hakiaura-home-ripple-canvas';
  const HAKIMI_CANVAS_CLASS = 'hakiaura-home-hakimi-canvas';
  const STAGE_ATTR = 'data-hakiaura-home-stage';
  const HERO_ATTR = 'data-hakiaura-hakimi-hero';

  const HERO_HOLD_MS = 60_000;
  const HERO_PRE_BLINK_MS = 380;
  const HERO_CLEAR_MS = 240;

  const HOME_QUOTES = [
    { text: 'Talk is cheap. Show me the code.', author: 'Linus Torvalds', category: 'dev' },
    { text: '计算机科学里只有两大难题：缓存失效，以及给变量起名。', author: 'Phil Karlton', category: 'dev' },
    { text: '如果调试是移除 Bug 的过程，那写代码一定就是放进 Bug 的过程。', author: 'Edsger Dijkstra', category: 'dev' },
    { text: '我喜欢截止日期——尤其是它们呼啸着从耳边飞过去时的声音。', author: 'Douglas Adams', category: 'humor' },
    { text: '理论上，理论和实践没有区别；实践上，区别大了去了。', author: 'Yogi Berra', category: 'humor' },
    { text: '代码和笑话一样：一旦需要靠注释解释，通常就不太妙了。', author: 'Cory House', category: 'dev' },
    { text: '在我电脑上明明能跑啊——那就把你的电脑发给用户吧。', author: 'Docker 精神起源', category: 'dev' },
    { text: '任何你以为「临时写一下」的代码，最终都会在生产环境活过五年。', author: '程序员第一定律', category: 'dev' },
    { text: '别担心代码里还有没发现的 Bug，用户总能在上线五分钟内精准踩中。', author: '线上玄学', category: 'dev' },
    { text: '九成的软件工程都在做同一件事：和昨天的自己对线。', author: 'git blame 受害者', category: 'dev' },
    { text: '重构前：这坨代码谁写的？重构后：哦，能跑就行。', author: '架构师的顿悟', category: 'dev' },
    { text: '过早优化是万恶之源——但先把代码跑起来再说。', author: 'Donald Knuth · 摸鱼版', category: 'dev' },
    { text: '一个无法被复现的 Bug，在量子力学里等于已经修好了。', author: '薛定谔的测试', category: 'dev' },
    { text: 'AI 不会取代你，但很会干活的赛博猫娘能帮你早点下班。', author: 'Hakimi · 摸鱼指南', category: 'hakimi' },
    { text: '上下文快满时 /compact，就像出门前用力坐上塞满的行李箱。', author: 'Antigravity 生存法则', category: 'ai' },
    { text: '如果 AI 突然说「你说的完全正确」，请先检查你的前提有没有写反。', author: '赛博防忽悠手册', category: 'ai' },
    { text: '缓存命中率 90% 的秘密：人类其实反复在问差不多的问题。', author: 'KV Cache 真相', category: 'ai' },
    { text: '遇到离谱报错先别慌，深呼吸，把完整堆栈原封不动丢给 AI。', author: '现代排障心法', category: 'ai' },
    { text: '星光算力满格待命，今天准备用几条小鱼干换几个新功能？', author: 'Hakimi · Gemini', category: 'hakimi' },
    { text: '代码写得越优雅，哈基米耳朵晃得越开心；写炸了就先小声哈一口气。', author: 'Hakimi · Gemini', category: 'hakimi' },
    { text: '两颗星，一片苔藓林，以及永远差最后一行就写完的 TODO。', author: 'Shuangyao · Gemini', category: 'hakimi' },
    { text: '重启解决 90% 的玄学，清缓存解决 9%，剩下 1% 靠多摸两下猫头。', author: '赛博玄学定律', category: 'hakimi' },
    { text: '别光盯着屏幕发呆啦，好灵感经常藏在喝完半杯水之后的那一秒。', author: 'Hakiaura · 摸鱼提醒', category: 'hakimi' },
    { text: '世界上最动听的三句话：编译过了，测试全绿，配额刚满。', author: '开发者幸福指南', category: 'dev' },
  ];

  let lastQuoteIdx = -1;
  const pickNextQuote = () => {
    if (HOME_QUOTES.length <= 1) return HOME_QUOTES[0];
    let idx = Math.floor(Math.random() * HOME_QUOTES.length);
    if (idx === lastQuoteIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * (HOME_QUOTES.length - 1))) % HOME_QUOTES.length;
    }
    lastQuoteIdx = idx;
    return HOME_QUOTES[idx];
  };

  const RIPPLE = {
    fontSize: 10,
    cellWidth: 9,
    cellHeight: 16,
    changeRate: 2,
    digitRatio: 0.3,
    cloudScale: 100,
    cloudCoverage: 1,
    cloudSoftness: 0.1,
    cloudDrift: 8,
    idleAlpha: 0.24,
    speedNear: 780,
    speedFar: 70,
    speedFalloff: 220,
    damping: 1.05,
    borderCells: 6,
    turbulence: 0.45,
    turbulenceScale: 180,
    sourceFrequency: 6,
    sourceRadius: 34,
    sourceAmplitude: 1.4,
    waveGain: 3.5,
    glowDecay: 1.15,
    glowAlpha: 0.3,
    waveAlpha: 0.85,
    patchScale: 60,
    patchFloor: 0.3,
  };

  const WAVE_STEP = 1 / 300;
  const MAX_ADVANCE = 0.05;
  const REST_HEIGHT = 0.003;
  const MOVE_THROTTLE_MS = 55;
  const MOVE_MIN_DIST_SQ = 28 * 28;
  // While ripples / glows are alive the layer used to run a full 60 fps rAF loop,
  // even though the glyph tick only advances at RIPPLE.changeRate (2 Hz) and the
  // glow decays exponentially. ~30 fps is visually indistinguishable and halves
  // the rAF + CPU vertex-fill + GPU upload cost of every pointer disturbance.
  // Keep a small tolerance below 33.3ms so 60Hz displays don't jitter down to 20fps.
  const RIPPLE_ACTIVE_FRAME_MS = 30.5;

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

  const DIGITS = '0123456789';
  const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const GLYPHS = DIGITS + LETTERS;
  const COVERAGE_TO_THRESHOLD = 0.39;
  const INVISIBLE_ALPHA = 0.01;

  const motionReduced = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const hash = (a, b) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  const valueNoise = (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx;
    const bottom = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
  };

  const fractalNoise = (x, y) =>
    (valueNoise(x, y) * 4 +
      valueNoise(x * 2.1 + 7, y * 2.1 + 3) * 2 +
      valueNoise(x * 4.3 + 13, y * 4.3 + 11)) /
    7;

  const smoothstep = (v) => {
    const c = Math.max(0, Math.min(1, v));
    return c * c * (3 - 2 * c);
  };

  const glyphIndex = (col, row, tick) => {
    const digit = hash(col * 7 + tick * 13, row * 11 + tick * 3) < RIPPLE.digitRatio;
    const pick = hash(col * 131 + tick, row * 197 + tick * 7);
    return digit ? Math.floor(pick * DIGITS.length) : DIGITS.length + Math.floor(pick * LETTERS.length);
  };

  const cloudClear = (x, y) => {
    const n = fractalNoise(x / RIPPLE.cloudScale, y / RIPPLE.cloudScale);
    const threshold = 0.5 + (RIPPLE.cloudCoverage - 0.5) * COVERAGE_TO_THRESHOLD;
    return smoothstep((n - threshold + RIPPLE.cloudSoftness) / (2 * RIPPLE.cloudSoftness));
  };

  const patchClear = (x, y) => {
    const n = fractalNoise(x / RIPPLE.patchScale + 31, y / RIPPLE.patchScale + 17);
    return RIPPLE.patchFloor + (1 - RIPPLE.patchFloor) * smoothstep((n - 0.35) / 0.3);
  };

  let colourProbeCtx = null;
  const parseRgb = (cssColor, fallback) => {
    const raw = String(cssColor || '').trim();
    if (!raw) return fallback;
    if (!colourProbeCtx) {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      colourProbeCtx = c.getContext('2d', { willReadFrequently: true });
    }
    if (!colourProbeCtx) return fallback;
    colourProbeCtx.clearRect(0, 0, 1, 1);
    colourProbeCtx.fillStyle = '#000';
    colourProbeCtx.fillStyle = raw;
    colourProbeCtx.fillRect(0, 0, 1, 1);
    const d = colourProbeCtx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2]];
  };

  const createWaveField = (columns, rows) => {
    const cells = columns * rows;
    const height = new Float32Array(cells);
    const velocity = new Float32Array(cells);
    const speedSquared = new Float32Array(cells);
    const speedFactor = new Float32Array(cells);
    const damping = new Float32Array(cells);
    const seed = Math.random() * 1000;
    const { cellWidth, cellHeight } = RIPPLE;
    const widthSq = cellWidth * cellWidth;
    const heightSq = cellHeight * cellHeight;
    let sources = [];
    let moving = false;
    let behind = 0;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < columns; c += 1) {
        const idx = r * columns + c;
        const n = fractalNoise((c * cellWidth) / RIPPLE.turbulenceScale + seed, (r * cellHeight) / RIPPLE.turbulenceScale + seed);
        speedFactor[idx] = Math.min(1.4, Math.max(0.3, 1 + RIPPLE.turbulence * (n - 0.5) * 3.2));
        const edge = Math.min(c, r, columns - 1 - c, rows - 1 - r);
        const border = Math.max(0, 1 - edge / RIPPLE.borderCells) ** 2;
        damping[idx] = RIPPLE.damping + border * 12;
      }
    }

    const raiseSpeeds = (column, row) => {
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < columns; c += 1) {
          const idx = r * columns + c;
          const dist = Math.hypot((c - column) * cellWidth, (r - row) * cellHeight);
          const speed = (RIPPLE.speedFar + (RIPPLE.speedNear - RIPPLE.speedFar) * Math.exp(-dist / RIPPLE.speedFalloff)) * speedFactor[idx];
          const sq = speed * speed;
          if (sq > speedSquared[idx]) speedSquared[idx] = sq;
        }
      }
    };

    const drive = () => {
      for (let i = 0; i < sources.length; i += 1) {
        const s = sources[i];
        const env = Math.sin((Math.PI * s.time) / s.duration);
        const rate = Math.cos(2 * Math.PI * RIPPLE.sourceFrequency * s.time) * 2 * Math.PI * RIPPLE.sourceFrequency;
        const radius = RIPPLE.sourceRadius * s.radiusScale;
        const reachCols = Math.ceil((radius * 3) / cellWidth);
        const reachRows = Math.ceil((radius * 3) / cellHeight);
        const rMin = Math.max(0, s.row - reachRows);
        const rMax = Math.min(rows - 1, s.row + reachRows);
        const cMin = Math.max(0, s.column - reachCols);
        const cMax = Math.min(columns - 1, s.column + reachCols);
        const twoR2 = 2 * radius * radius;
        for (let r = rMin; r <= rMax; r += 1) {
          for (let c = cMin; c <= cMax; c += 1) {
            const dx = (c - s.column) * cellWidth;
            const dy = (r - s.row) * cellHeight;
            const gauss = Math.exp(-(dx * dx + dy * dy) / twoR2);
            height[r * columns + c] += RIPPLE.sourceAmplitude * s.amplitudeScale * env * rate * gauss * WAVE_STEP;
          }
        }
        s.time += WAVE_STEP;
      }
      if (sources.length > 0) {
        sources = sources.filter((s) => s.time < s.duration);
      }
    };

    const step = () => {
      for (let r = 0; r < rows; r += 1) {
        const rOff = r * columns;
        for (let c = 0; c < columns; c += 1) {
          const idx = rOff + c;
          const here = height[idx];
          const left = height[c > 0 ? idx - 1 : idx];
          const right = height[c < columns - 1 ? idx + 1 : idx];
          const above = height[r > 0 ? idx - columns : idx];
          const below = height[r < rows - 1 ? idx + columns : idx];
          const lap = (left + right - 2 * here) / widthSq + (above + below - 2 * here) / heightSq;
          velocity[idx] += (speedSquared[idx] * lap - damping[idx] * velocity[idx]) * WAVE_STEP;
        }
      }
      let peak = 0;
      for (let i = 0; i < cells; i += 1) {
        height[i] += velocity[i] * WAVE_STEP;
        const absH = Math.abs(height[i]);
        if (absH > peak) peak = absH;
      }
      drive();
      moving = sources.length > 0 || peak > REST_HEIGHT;
      if (!moving) {
        height.fill(0);
        velocity.fill(0);
        speedSquared.fill(0);
      }
    };

    return {
      height,
      active: () => moving,
      disturb(column, row, mode = 'click') {
        if (columns <= 0 || rows <= 0) return;
        const cc = Math.max(0, Math.min(columns - 1, column));
        const rr = Math.max(0, Math.min(rows - 1, row));
        raiseSpeeds(cc, rr);
        if (mode === 'wake') {
          sources.push({
            column: cc,
            row: rr,
            time: 0,
            duration: 1 / RIPPLE.sourceFrequency,
            radiusScale: 0.48,
            amplitudeScale: 0.34,
          });
        } else if (mode === 'splash') {
          sources.push({
            column: cc,
            row: rr,
            time: 0,
            duration: 1.5 / RIPPLE.sourceFrequency,
            radiusScale: 1.05,
            amplitudeScale: 1.15,
          });
        } else {
          sources.push({
            column: cc,
            row: rr,
            time: 0,
            duration: (1 + Math.floor(Math.random() * 2)) / RIPPLE.sourceFrequency,
            radiusScale: 0.85 + Math.random() * 0.4,
            amplitudeScale: 0.95 + Math.random() * 0.4,
          });
        }
        moving = true;
      },
      advance(seconds) {
        if (!moving) return;
        behind += Math.min(Math.max(0, seconds), MAX_ADVANCE);
        while (behind >= WAVE_STEP) {
          step();
          behind -= WAVE_STEP;
          if (!moving) {
            behind = 0;
            break;
          }
        }
      },
    };
  };

  const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

  const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform sampler2D cells;
uniform sampler2D atlas;
uniform vec2 size;
uniform vec2 grid;
uniform vec2 cellPixels;
uniform vec2 atlasCell;
uniform float glyphCount;
uniform vec3 ink;
uniform vec3 wave;
uniform vec3 crest;
out vec4 color;
void main() {
  vec2 position = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 cell = min(floor(position / cellPixels), grid - 1.0);
  vec2 local = position - cell * cellPixels;
  vec4 data = texelFetch(cells, ivec2(cell), 0);
  float glyph = floor(data.r * 255.0 + 0.5);
  vec2 inAtlas = vec2(glyph * atlasCell.x + local.x * atlasCell.x / cellPixels.x, local.y * atlasCell.y / cellPixels.y);
  float coverage = texture(atlas, inAtlas / vec2(glyphCount * atlasCell.x, atlasCell.y)).a;
  float alpha = data.g * coverage;
  vec3 base = mix(ink, wave, data.b);
  float glint = smoothstep(0.72, 1.0, data.b) * 0.48;
  vec3 rgb = mix(base, crest, glint);
  color = vec4(rgb * alpha, alpha);
}`;

  const createWebGLRenderer = (canvas, columns, rows) => {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const atlasCanvas = document.createElement('canvas');
    const atlasCtx = atlasCanvas.getContext('2d');
    if (!atlasCtx) return null;
    const data = new Uint8Array(columns * rows * 4);
    let program = null;
    let cellTexture = null;
    let atlasTexture = null;
    let uniforms = {};
    let atlasKey = '';
    // Reallocating a texture with texImage2D on every frame is unnecessary once
    // its size is fixed (columns x rows never change for a given renderer).
    // Upload into the existing storage with texSubImage2D instead.
    let cellAllocated = false;

    const compileShader = (type, src) => {
      const sh = gl.createShader(type);
      if (!sh) throw new Error('createShader failed');
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const info = gl.getShaderInfoLog(sh) || 'shader compile error';
        gl.deleteShader(sh);
        throw new Error(info);
      }
      return sh;
    };

    const createTex = (unit, filter) => {
      const tex = gl.createTexture();
      if (!tex) throw new Error('createTexture failed');
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };

    const build = () => {
      const vs = compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      const prog = gl.createProgram();
      if (!prog) throw new Error('createProgram failed');
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'program link error');
      }
      program = prog;
      gl.useProgram(program);
      uniforms = {};
      for (const name of ['cells', 'atlas', 'size', 'grid', 'cellPixels', 'atlasCell', 'glyphCount', 'ink', 'wave', 'crest']) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      cellTexture = createTex(0, gl.NEAREST);
      atlasTexture = createTex(1, gl.LINEAR);
      gl.uniform1i(uniforms.cells, 0);
      gl.uniform1i(uniforms.atlas, 1);
      atlasKey = '';
      cellAllocated = false;
    };

    const buildAtlas = (font, dpr) => {
      const key = `${font}|${dpr}`;
      if (key === atlasKey) return;
      const w = Math.ceil(RIPPLE.cellWidth * dpr);
      const h = Math.ceil(RIPPLE.cellHeight * dpr);
      atlasCanvas.width = w * GLYPHS.length;
      atlasCanvas.height = h;
      atlasCtx.setTransform(w / RIPPLE.cellWidth, 0, 0, h / RIPPLE.cellHeight, 0, 0);
      atlasCtx.clearRect(0, 0, RIPPLE.cellWidth * GLYPHS.length, RIPPLE.cellHeight);
      atlasCtx.font = `${RIPPLE.fontSize}px ${font || 'monospace'}`;
      atlasCtx.textBaseline = 'middle';
      atlasCtx.textAlign = 'center';
      atlasCtx.fillStyle = '#fff';
      for (let i = 0; i < GLYPHS.length; i += 1) {
        atlasCtx.fillText(GLYPHS[i], i * RIPPLE.cellWidth + RIPPLE.cellWidth / 2, RIPPLE.cellHeight / 2);
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
      gl.uniform2f(uniforms.atlasCell, w, h);
      gl.uniform1f(uniforms.glyphCount, GLYPHS.length);
      atlasKey = key;
    };

    build();

    return {
      data,
      build,
      draw(palette, dpr) {
        if (columns <= 0 || rows <= 0 || !program) return;
        buildAtlas(palette.fontFamily, dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(uniforms.size, canvas.width, canvas.height);
        gl.uniform2f(uniforms.grid, columns, rows);
        gl.uniform2f(uniforms.cellPixels, RIPPLE.cellWidth * dpr, RIPPLE.cellHeight * dpr);
        gl.uniform3f(uniforms.ink, palette.ink[0] / 255, palette.ink[1] / 255, palette.ink[2] / 255);
        gl.uniform3f(uniforms.wave, palette.wave[0] / 255, palette.wave[1] / 255, palette.wave[2] / 255);
        gl.uniform3f(uniforms.crest, palette.crest[0] / 255, palette.crest[1] / 255, palette.crest[2] / 255);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, cellTexture);
        if (cellAllocated) {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, columns, rows, gl.RGBA, gl.UNSIGNED_BYTE, data);
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
          cellAllocated = true;
        }
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      dispose() {
        try {
          if (program) gl.deleteProgram(program);
          if (cellTexture) gl.deleteTexture(cellTexture);
          if (atlasTexture) gl.deleteTexture(atlasTexture);
        } catch {}
        program = null;
        cellTexture = null;
        atlasTexture = null;
        cellAllocated = false;
        atlasCanvas.width = 0;
        atlasCanvas.height = 0;
      },
    };
  };

  const createRippleLayer = (stageEl) => {
    const canvas = document.createElement('canvas');
    canvas.className = RIPPLE_CANVAS_CLASS;
    stageEl.appendChild(canvas);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let columns = 0;
    let rows = 0;
    let waves = createWaveField(0, 0);
    let renderer = null;
    let glow = new Float32Array(0);
    let patch = new Float32Array(0);
    let glyphs = new Uint8Array(0);
    const cloudColumns = new Map();
    let lastTick = -1;
    let lastDraw = 0;
    let lastActivePaint = 0;
    let glowing = false;
    let stale = true;
    let previous = performance.now();
    let rafId = 0;
    let sleepTimer = 0;
    let paused = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    let disposed = false;
    let webglDead = false;

    const readPalette = () => {
      const cs = getComputedStyle(canvas);
      const codeFont = cs.getPropertyValue('--font-mono') || cs.fontFamily || 'monospace';
      return {
        ink: parseRgb(cs.getPropertyValue('--hakiaura-home-ripple-ink'), [56, 84, 66]),
        wave: parseRgb(cs.getPropertyValue('--hakiaura-home-ripple-wave'), [114, 209, 158]),
        crest: parseRgb(cs.getPropertyValue('--hakiaura-home-ripple-crest'), [235, 201, 117]),
        fontFamily: codeFont.trim(),
      };
    };
    // The palette only changes with the theme; reading it via getComputedStyle on
    // every drawn frame forced a style recalc while the host was streaming tokens.
    let paletteCache = null;
    const palette = () => {
      if (!paletteCache) paletteCache = readPalette();
      return paletteCache;
    };

    const onContextLost = (e) => e.preventDefault();
    const onContextRestored = () => {
      try {
        renderer?.build();
        paletteCache = null;
        stale = true;
        wake();
      } catch {
        webglDead = true;
      }
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const cloudCol = (absCol) => {
      let col = cloudColumns.get(absCol);
      if (!col) {
        col = new Float32Array(rows);
        for (let r = 0; r < rows; r += 1) {
          col[r] = cloudClear(absCol * RIPPLE.cellWidth + RIPPLE.cellWidth / 2, r * RIPPLE.cellHeight + RIPPLE.cellHeight / 2);
        }
        cloudColumns.set(absCol, col);
      }
      return col;
    };

    const tickAt = (now, still) => (still ? 0 : Math.floor((now / 1000) * RIPPLE.changeRate));

    const layout = () => {
      if (webglDead) return;
      const w = stageEl.clientWidth;
      const h = stageEl.clientHeight;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w <= 0 || h <= 0) return;
      if (w === width && h === height && nextDpr === dpr && renderer) return;
      width = w;
      height = h;
      dpr = nextDpr;
      columns = Math.ceil(w / RIPPLE.cellWidth);
      rows = Math.ceil(h / RIPPLE.cellHeight);
      canvas.width = Math.round(columns * RIPPLE.cellWidth * dpr);
      canvas.height = Math.round(rows * RIPPLE.cellHeight * dpr);
      canvas.style.width = `${columns * RIPPLE.cellWidth}px`;
      canvas.style.height = `${rows * RIPPLE.cellHeight}px`;

      renderer?.dispose();
      renderer = null;
      try {
        renderer = createWebGLRenderer(canvas, columns, rows);
      } catch (err) {
        console.warn('[hakiaura] home ripple WebGL2 init failed:', err);
        renderer = null;
      }
      if (!renderer) {
        webglDead = true;
        return;
      }

      const cells = columns * rows;
      waves = createWaveField(columns, rows);
      glow = new Float32Array(cells);
      patch = new Float32Array(cells);
      glyphs = new Uint8Array(cells);
      cloudColumns.clear();
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < columns; c += 1) {
          patch[r * columns + c] = patchClear(c * RIPPLE.cellWidth + RIPPLE.cellWidth / 2, r * RIPPLE.cellHeight + RIPPLE.cellHeight / 2);
        }
      }
      lastTick = -1;
      glowing = false;
      paletteCache = null;
      stale = true;
    };

    const drawFrame = (now, still) => {
      if (!renderer || columns <= 0 || rows <= 0) return;
      const tick = tickAt(now, still);
      if (tick !== lastTick) {
        for (let r = 0; r < rows; r += 1) {
          for (let c = 0; c < columns; c += 1) {
            glyphs[r * columns + c] = glyphIndex(c, r, tick);
          }
        }
      }
      const drift = Math.floor(((still ? 0 : now / 1000) * RIPPLE.cloudDrift) / RIPPLE.cellWidth);
      for (const absCol of cloudColumns.keys()) {
        if (absCol < drift) cloudColumns.delete(absCol);
      }
      const dt = Math.min(Math.max(0, (now - lastDraw) / 1000), 0.1);
      const decay = lastDraw > 0 ? Math.exp(-dt / RIPPLE.glowDecay) : 0;
      const { data } = renderer;
      let brightest = 0;

      for (let c = 0; c < columns; c += 1) {
        const clouds = cloudCol(c + drift);
        for (let r = 0; r < rows; r += 1) {
          const idx = r * columns + c;
          const strength = Math.tanh(RIPPLE.waveGain * Math.abs(waves.height[idx]));
          const shown = Math.max(glow[idx] * decay, strength);
          const lit = shown < 0.01 ? 0 : shown;
          glow[idx] = lit;
          let alpha = RIPPLE.idleAlpha * clouds[r];
          if (lit > 0) {
            if (lit > brightest) brightest = lit;
            alpha = Math.min(1, alpha + patch[idx] * (lit * RIPPLE.glowAlpha + strength * RIPPLE.waveAlpha));
          }
          const at = idx * 4;
          data[at] = glyphs[idx];
          data[at + 1] = alpha < INVISIBLE_ALPHA ? 0 : Math.round(alpha * 255);
          data[at + 2] = lit > 0 ? Math.round(strength * 255) : 0;
        }
      }

      renderer.draw(palette(), dpr);
      glowing = brightest > 0;
      lastTick = tick;
      lastDraw = now;
      stale = false;
    };

    const sleep = (now) => {
      if (disposed || paused || document.hidden || webglDead) return;
      if (sleepTimer) clearTimeout(sleepTimer);
      const period = 1000 / RIPPLE.changeRate;
      sleepTimer = setTimeout(wake, period - (now % period) + 2);
    };

    const frame = (now) => {
      rafId = 0;
      if (disposed || paused || document.hidden || webglDead) return;
      if (canvas.width === 0 || canvas.height === 0) {
        if (restoreBackingStore()) stale = true;
      }
      const still = motionReduced();
      const isActive = waves.active() || glowing;
      if (!stale && !still && isActive && now - lastActivePaint < RIPPLE_ACTIVE_FRAME_MS) {
        wake();
        return;
      }
      waves.advance(still ? 0 : (now - previous) / 1000);
      previous = now;
      if (renderer && (stale || isActive || tickAt(now, still) !== lastTick)) {
        drawFrame(now, still);
        if (waves.active() || glowing) lastActivePaint = now;
      }
      if ((waves.active() || glowing) && !still) {
        wake();
      } else {
        sleep(now);
      }
    };

    function wake() {
      if (disposed || paused || document.hidden || webglDead) return;
      if (sleepTimer) {
        clearTimeout(sleepTimer);
        sleepTimer = 0;
      }
      if (rafId) return;
      rafId = requestAnimationFrame(frame);
    }

    const disturbAtViewport = (clientX, clientY, mode = 'click') => {
      if (disposed || paused || document.hidden || webglDead || motionReduced() || columns <= 0 || rows <= 0) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const totalW = columns * RIPPLE.cellWidth;
      const totalH = rows * RIPPLE.cellHeight;
      const localX = ((clientX - rect.left) / rect.width) * totalW;
      const localY = ((clientY - rect.top) / rect.height) * totalH;
      const col = Math.floor(localX / RIPPLE.cellWidth);
      const row = Math.floor(localY / RIPPLE.cellHeight);
      if (!waves.active() && !glowing) lastActivePaint = 0;
      previous = performance.now();
      waves.disturb(col, row, mode);
      wake();
    };

    const releaseBackingStore = () => {
      if (canvas.width !== 0 || canvas.height !== 0) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    const restoreBackingStore = () => {
      if (webglDead || columns <= 0 || rows <= 0) return false;
      const targetW = Math.round(columns * RIPPLE.cellWidth * dpr);
      const targetH = Math.round(rows * RIPPLE.cellHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        return true;
      }
      return false;
    };

    const setHidden = (sleeping, releaseVram = document.hidden) => {
      paused = Boolean(sleeping || document.hidden);
      if (paused) {
        if (sleepTimer) {
          clearTimeout(sleepTimer);
          sleepTimer = 0;
        }
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        // Only release WebGL backing store when the window is truly hidden/minimized.
        // On multi-monitor window.blur, keep the last static mist frame painted at 0fps!
        if (releaseVram) {
          releaseBackingStore();
        }
      } else {
        restoreBackingStore();
        previous = performance.now();
        stale = true;
        wake();
      }
    };

    layout();
    if (!paused) {
      wake();
    } else if (!document.hidden && renderer) {
      // Paint one calm initial static frame even if mounted while unfocused on a secondary monitor
      drawFrame(performance.now(), true);
    }

    return {
      canvas,
      layout,
      disturbAtViewport,
      setHidden,
      refreshTheme() {
        if (disposed || webglDead || !renderer) return;
        paletteCache = null;
        stale = true;
        previous = performance.now();
        wake();
      },
      getStatus: () => ({ columns, rows, webgl: !webglDead, moving: waves.active(), glowing }),
      dispose() {
        disposed = true;
        if (sleepTimer) clearTimeout(sleepTimer);
        if (rafId) cancelAnimationFrame(rafId);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        renderer?.dispose();
        renderer = null;
        cloudColumns.clear();
        canvas.remove();
      },
    };
  };

  /**
   * Manages lazy/cached luminance-alpha decoding for the multi-character Gemini-chan
   * pool (`regular` 95% non-repeating + `easterEggs` 5% SSR Chibi).
   */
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

  /**
   * Computes Hakimi's smooth wave-emergence vertical offset and waterline position
   * at normalized animation progress `p` in [0, 1].
   */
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
        // Playful easeOutBack bounce-in for Chibi SSR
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

    // Subtle mist droplets near waterline during emergence and submerge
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

    // Soft sine-wave waterline destination-out mask below mistY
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

      // Soft vertical feather band right above mistline
      const featherGrad = targetCtx.createLinearGradient(0, pose.mistY - 14, 0, pose.mistY + 6);
      featherGrad.addColorStop(0, 'rgba(0,0,0,0)');
      featherGrad.addColorStop(1, 'rgba(0,0,0,1)');
      targetCtx.fillStyle = featherGrad;
      targetCtx.fillRect(0, pose.mistY - 14, W, 22);
    }
    targetCtx.restore();
  };

  const createHakimiLayer = (stageEl, onSplash, onActiveChange) => {
    const canvas = document.createElement('canvas');
    canvas.className = HAKIMI_CANVAS_CLASS;
    stageEl.appendChild(canvas);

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
    // Cached until the theme actually changes (refreshTheme -> rebuildLettering
    // forces a re-read). Reading these CSS custom properties every painted frame
    // meant a getComputedStyle() per frame for the whole 4.8s animation.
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
      const w = stageEl.clientWidth;
      const h = stageEl.clientHeight;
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

        // 1. Subtle silhouette underglow (warm gold for SSR Chibi, mossy emerald for regular)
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

        // 2. Base code matrix masked by luminance alpha
        compCtx.clearRect(0, 0, sw, sh);
        compCtx.drawImage(letterBase, 0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'destination-in';
        compCtx.drawImage(frameMask, 0, 0, sw, sh);
        compCtx.globalCompositeOperation = 'source-over';

        targetCtx.save();
        targetCtx.globalAlpha = Math.min(1, HAKIMI_CFG.activeOpacity * 0.92) * pose.fade;
        targetCtx.drawImage(compCanvas, left, top, sw, sh);
        targetCtx.restore();

        // 3. Highlight code layer (warm gold boost for SSR Chibi, mint/gold for regular)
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

      // True halftone dot matrix mode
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
        if (typeof onSplash === 'function') {
          const pose = computeHakimiPose(progress, activeEntry.height, activeEntry.meta);
          const rect = canvas.getBoundingClientRect();
          const vy = rect.top + sceneTop + (pose.mistY / activeEntry.height) * sceneHeight;
          if (activeEntry.meta?.goldenBoost) {
            onSplash(rect.left + sceneLeft + sceneWidth * 0.38, vy);
            onSplash(rect.left + sceneLeft + sceneWidth * 0.62, vy);
          } else {
            onSplash(rect.left + sceneLeft + sceneWidth * 0.5, vy);
          }
        }
      }
      renderSceneToCtx(ctx, activeEntry, mode, progress, sceneLeft, sceneTop, sceneWidth, sceneHeight);
    };

    const tick = (now) => {
      rafId = 0;
      if (disposed || document.hidden || motionReduced() || startedAt < 0) {
        if (startedAt >= 0 && motionReduced()) stop();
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
      if (disposed || document.hidden || motionReduced() || startedAt >= 0 || !entry) return false;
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
      if (disposed || document.hidden || motionReduced() || !ctx) return false;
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
        // If sleeping mid-breach, finish cleanly so Hakimi never freezes mid-air and Hero never gets stuck hidden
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

  const createHomeHero = (homeRoot) => {
    let greetingEl = null;
    let heroEl = null;
    let quoteEl = null;
    let quoteSizerEl = null;
    let quoteTextEl = null;
    let caretEl = null;
    let authorEl = null;
    let revealTimer = 0;
    let typeTimer = 0;
    let holdTimer = 0;
    let clearTimer = 0;
    let currentQuote = pickNextQuote();
    let typedChars = [];
    let typedIndex = 0;
    let phase = 'idle'; // 'preblink' | 'typing' | 'holding' | 'clearing' | 'idle'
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
        // Skip rotating while user is reading the expanded stats card; check again shortly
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

      if (immediate || motionReduced()) {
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
        const next = pickNextQuote();
        startTypingQuote(next);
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
      hero.setAttribute('data-stage-active', stageActive ? '1' : '0');
      hero.setAttribute('data-egg-active', eggActive ? '1' : '0');

      const main = document.createElement('div');
      main.className = 'hakiaura-home-hero-main';

      const star = document.createElement('button');
      star.type = 'button';
      star.className = 'hakiaura-home-hero-star';
      star.setAttribute('data-hakiaura-stats-trigger', '1');
      star.setAttribute('aria-label', '查看用量统计');
      star.setAttribute('aria-expanded', 'false');
      star.title = '点击查看用量统计';
      star.innerHTML =
        '<svg viewBox="0 0 28 28" fill="none" aria-hidden="true">' +
        '<defs><linearGradient id="hakiauraHeroStarGrad" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" style="stop-color: var(--hakiaura-home-hero-star-start, #74d49e)"/>' +
        '<stop offset="100%" style="stop-color: var(--hakiaura-home-hero-star-end, #f2b25c)"/>' +
        '</linearGradient></defs>' +
        '<path d="M14 2C14.7 9.2 18.8 13.3 26 14C18.8 14.7 14.7 18.8 14 26C13.3 18.8 9.2 14.7 2 14C9.2 13.3 13.3 9.2 14 2Z" fill="url(#hakiauraHeroStarGrad)"/>' +
        '</svg>';
      star.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
      });
      star.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        Hakiaura.homeStats?.toggle?.();
      });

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

      main.append(star, eyebrow, quote, author);

      const eggBadge = document.createElement('div');
      eggBadge.className = 'hakiaura-home-hero-egg-badge';
      eggBadge.setAttribute('aria-hidden', 'true');
      eggBadge.textContent = '✦ Rare Chibi Shuangyao Appeared';

      hero.append(main, eggBadge);
      quoteEl = quote;
      quoteSizerEl = sizer;
      quoteTextEl = textSpan;
      caretEl = caret;
      authorEl = author;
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
      greetingEl = null;
      quoteEl = null;
      quoteSizerEl = null;
      quoteTextEl = null;
      caretEl = null;
      authorEl = null;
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
      }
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

      // Prepare next quote while hero is faded out, then type it fresh as hero fades back in.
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
      }, 160);
    };

    sync();

    return {
      sync,
      setStageActive,
      setPaused,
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

  let mounted = null;

  const isBlankClick = (ev) => {
    const t = ev.target;
    if (!t || typeof t.closest !== 'function') return true;
    return !t.closest(
      'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="menu"], [role="listbox"], [role="dialog"], .surface-composer-card, .hakiaura-mascot, .hakiaura-ps-drawer, .hakiaura-ps-backdrop, .hakiaura-home-stats, [data-hakiaura-stats-trigger="1"]',
    );
  };

  const unmountHomeStage = () => {
    if (!mounted) return;
    try {
      mounted.homeRoot.removeEventListener('pointermove', mounted.onPointerMove);
      mounted.homeRoot.removeEventListener('pointerdown', mounted.onPointerDown);
      mounted.ro?.disconnect();
      mounted.hero.dispose();
      mounted.hakimi.dispose();
      mounted.ripple.dispose();
      mounted.stageEl.remove();
      mounted.homeRoot.removeAttribute(STAGE_ATTR);
    } catch {}
    mounted = null;
  };

  const mountHomeStage = (homeRoot) => {
    const stageEl = document.createElement('div');
    stageEl.className = STAGE_CLASS;
    stageEl.setAttribute('aria-hidden', 'true');
    homeRoot.setAttribute(STAGE_ATTR, '1');
    homeRoot.prepend(stageEl);

    let hero = null;
    const ripple = createRippleLayer(stageEl);
    const hakimi = createHakimiLayer(
      stageEl,
      (vx, vy) => ripple.disturbAtViewport(vx, vy, 'splash'),
      (playing, meta) => hero?.setStageActive(playing, meta),
    );
    hero = createHomeHero(homeRoot);

    let lastMoveAt = 0;
    let lastMoveX = -9999;
    let lastMoveY = -9999;

    const onPointerMove = (ev) => {
      if (motionReduced()) return;
      const now = performance.now();
      if (now - lastMoveAt < MOVE_THROTTLE_MS) return;
      const dx = ev.clientX - lastMoveX;
      const dy = ev.clientY - lastMoveY;
      if (dx * dx + dy * dy < MOVE_MIN_DIST_SQ) return;
      lastMoveAt = now;
      lastMoveX = ev.clientX;
      lastMoveY = ev.clientY;
      ripple.disturbAtViewport(ev.clientX, ev.clientY, 'wake');
    };

    const onPointerDown = (ev) => {
      if (ev.button !== 0 || motionReduced()) return;
      if (Hakiaura.homeStats?.isOpen?.()) return;
      if (!isBlankClick(ev)) return;
      ripple.disturbAtViewport(ev.clientX, ev.clientY, 'click');
      hakimi.play();
    };

    homeRoot.addEventListener('pointermove', onPointerMove, { passive: true });
    homeRoot.addEventListener('pointerdown', onPointerDown, { passive: true });

    let ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => {
        ripple.layout();
        hakimi.layout();
      });
      ro.observe(homeRoot);
    }

    return {
      homeRoot,
      stageEl,
      ripple,
      hakimi,
      hero,
      ro,
      onPointerMove,
      onPointerDown,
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
    }
  };

  const onSleepChange = (sleeping) => {
    if (!mounted) return;
    mounted.ripple.setHidden(sleeping, Boolean(document.hidden));
    mounted.hakimi.setHidden(sleeping, Boolean(document.hidden));
    mounted.hero.setPaused(sleeping || document.hidden);
  };

  const onVisibilityChange = () => {
    if (!mounted) return;
    const sleeping = Boolean(Hakiaura.isWindowSleeping?.() || document.hidden);
    mounted.ripple.setHidden(sleeping, Boolean(document.hidden));
    mounted.hakimi.setHidden(sleeping, Boolean(document.hidden));
    mounted.hero.setPaused(sleeping);
  };

  globalThis.__hakiauraHomeStage = {
    isMounted: () => Boolean(mounted),
    triggerHakimi: (mode, assetId) => (mounted ? mounted.hakimi.play(mode, assetId) : false),
    triggerRipple: (x, y, mode) => mounted?.ripple.disturbAtViewport(x, y, mode),
    getState: () =>
      mounted
        ? {
            mounted: true,
            ripple: mounted.ripple.getStatus(),
            hakimi: mounted.hakimi.getStatus(),
            hero: mounted.hero.getStatus(),
          }
        : { mounted: false, quotePoolSize: HOME_QUOTES.length },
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
    smokeTestOffscreen: async () => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      let shaderOk = false;
      if (gl) {
        const vs = gl.createShader(gl.VERTEX_SHADER);
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(vs, VERTEX_SHADER);
        gl.compileShader(vs);
        gl.shaderSource(fs, FRAGMENT_SHADER);
        gl.compileShader(fs);
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        shaderOk = Boolean(
          gl.getShaderParameter(vs, gl.COMPILE_STATUS) &&
            gl.getShaderParameter(fs, gl.COMPILE_STATUS) &&
            gl.getProgramParameter(prog, gl.LINK_STATUS),
        );
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        gl.deleteProgram(prog);
      }
      const store = createHakimiAssetStore();
      const decodedList = await store.preloadAll();
      const entries = decodedList.map((entry, idx) => {
        const id = store.allEntries[idx]?.id || `entry-${idx}`;
        if (!entry || !entry.basePixels) return { id, decoded: false, litTotal: 0, hiTotal: 0 };
        let litTotal = 0;
        let hiTotal = 0;
        const p = entry.basePixels;
        for (let i = 3; i < p.length; i += 4) {
          const a = p[i];
          if (a > 20) litTotal += 1;
          if (a > 178) hiTotal += 1;
        }
        return { id, decoded: true, litTotal, hiTotal };
      });
      store.dispose();
      return { webgl2: Boolean(gl), shaderOk, entries };
    },
  };

  const unsubscribeTheme = Hakiaura.onThemeChange(() => {
    if (!mounted) return;
    mounted.ripple.refreshTheme();
    mounted.hakimi.refreshTheme();
  });

  const unsubscribeSleep = Hakiaura.onSleepChange(onSleepChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
  Hakiaura.subscribeSync(syncHomeStage);
  Hakiaura.registerCleanup(() => {
    unsubscribeTheme();
    unsubscribeSleep();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    unmountHomeStage();
    delete globalThis.__hakiauraHomeStage;
  });
})();
