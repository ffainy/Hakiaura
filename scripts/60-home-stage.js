/*
 * Interactive Mossy Forest Home Stage for AGY UI Tweaks
 * - Layer 1: WebGL2 drifting-mist glyph ripple field (MIT derived from Nwflower/dsh-claude-style)
 *   enhanced with throttled mouse-move wake ripples and mossy emerald/warm-gold palette.
 * - Layer 2: Blank-click breaching Hakimi cat silhouette alternating code-fill & halftone-dot modes,
 *   triggering a secondary landing water ripple on dive.
 */
(() => {
  const AgyTweaks = globalThis.__agyUiTweaks;
  if (!AgyTweaks) return;

  const STAGE_CLASS = 'agy-home-stage';
  const RIPPLE_CANVAS_CLASS = 'agy-home-ripple-canvas';
  const HAKIMI_CANVAS_CLASS = 'agy-home-hakimi-canvas';
  const STAGE_ATTR = 'data-agy-home-stage';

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

  const HAKIMI_CFG = {
    maskW: 220,
    maskH: 130,
    durationMs: 4400,
    frameRate: 24,
    fontSize: 7.5,
    activeOpacity: 0.72,
    dotStep: 2,
    phrases: [
      '// hakimi.purr()',
      'await agy.think()',
      'hakimem.remember(cat)',
      'const { skills } = ctx',
      'MCP.connect("moss")',
      'yield claw.pat()',
      'type Mood = "cozy"',
      'ctx.plugin(Hakimi)',
      'const forest = "#131a14"',
      'await agent.run()',
      'ctx.on("turn/end", purr)',
      'const tools = ctx.tools',
      'useSession("hakimi")',
      '// Mossy Deep Forest',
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
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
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
    let glowing = false;
    let stale = true;
    let previous = performance.now();
    let rafId = 0;
    let sleepTimer = 0;
    let disposed = false;
    let webglDead = false;

    const readPalette = () => {
      const cs = getComputedStyle(canvas);
      const codeFont = cs.getPropertyValue('--font-mono') || cs.fontFamily || 'monospace';
      return {
        ink: parseRgb(cs.getPropertyValue('--agy-home-ripple-ink'), [56, 84, 66]),
        wave: parseRgb(cs.getPropertyValue('--agy-home-ripple-wave'), [114, 209, 158]),
        crest: parseRgb(cs.getPropertyValue('--agy-home-ripple-crest'), [235, 201, 117]),
        fontFamily: codeFont.trim(),
      };
    };

    const onContextLost = (e) => e.preventDefault();
    const onContextRestored = () => {
      try {
        renderer?.build();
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
        console.warn('[agy-ui-tweaks] home ripple WebGL2 init failed:', err);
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

      renderer.draw(readPalette(), dpr);
      glowing = brightest > 0;
      lastTick = tick;
      lastDraw = now;
      stale = false;
    };

    const sleep = (now) => {
      if (disposed || document.hidden || webglDead) return;
      if (sleepTimer) clearTimeout(sleepTimer);
      const period = 1000 / RIPPLE.changeRate;
      sleepTimer = setTimeout(wake, period - (now % period) + 2);
    };

    const frame = (now) => {
      rafId = 0;
      if (disposed || document.hidden || webglDead) return;
      const still = motionReduced();
      waves.advance(still ? 0 : (now - previous) / 1000);
      previous = now;
      if (renderer && (stale || waves.active() || glowing || tickAt(now, still) !== lastTick)) {
        drawFrame(now, still);
      }
      if ((waves.active() || glowing) && !still) {
        wake();
      } else {
        sleep(now);
      }
    };

    function wake() {
      if (disposed || document.hidden || webglDead) return;
      if (sleepTimer) {
        clearTimeout(sleepTimer);
        sleepTimer = 0;
      }
      if (rafId) return;
      rafId = requestAnimationFrame(frame);
    }

    const disturbAtViewport = (clientX, clientY, mode = 'click') => {
      if (disposed || webglDead || motionReduced() || columns <= 0 || rows <= 0) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const totalW = columns * RIPPLE.cellWidth;
      const totalH = rows * RIPPLE.cellHeight;
      const localX = ((clientX - rect.left) / rect.width) * totalW;
      const localY = ((clientY - rect.top) / rect.height) * totalH;
      const col = Math.floor(localX / RIPPLE.cellWidth);
      const row = Math.floor(localY / RIPPLE.cellHeight);
      previous = performance.now();
      waves.disturb(col, row, mode);
      wake();
    };

    const setHidden = (hidden) => {
      if (hidden) {
        if (sleepTimer) {
          clearTimeout(sleepTimer);
          sleepTimer = 0;
        }
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        previous = performance.now();
        stale = true;
        wake();
      }
    };

    layout();
    wake();

    return {
      canvas,
      layout,
      disturbAtViewport,
      setHidden,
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
   * Draws an organic leaping Hakimi cat silhouette into `maskCtx` (size maskW x maskH)
   * at normalized animation progress `p` in [0, 1].
   */
  const drawHakimiMask = (maskCtx, p) => {
    const W = HAKIMI_CFG.maskW;
    const H = HAKIMI_CFG.maskH;
    maskCtx.clearRect(0, 0, W, H);

    // Parabolic leap emerging from mistline (y = 0.78*H), cresting at center-top, diving back in
    const u = Math.max(0, Math.min(1, p));
    const cx = W * (0.14 + 0.72 * u);
    const mistY = H * 0.78;
    const baseY = H * 0.94;
    const peakLift = H * 0.60;
    const arc = 4 * u * (1 - u);
    const cy = baseY - peakLift * arc;

    // Slope dy/du = -peakLift * 4 * (1 - 2u), dx/du = 0.72 * W
    const dx = 0.72 * W;
    const dy = -peakLift * 4 * (1 - 2 * u);
    const angle = Math.max(-0.56, Math.min(0.56, Math.atan2(dy, dx)));
    const wag = Math.sin(u * Math.PI * 3.5) * 7.5;

    maskCtx.save();

    // Soft feather clip above mistline so emergence and re-entry dissolve smoothly
    maskCtx.beginPath();
    maskCtx.rect(0, 0, W, mistY + 4);
    maskCtx.clip();

    maskCtx.save();
    maskCtx.translate(cx, cy);
    maskCtx.rotate(angle);
    maskCtx.scale(0.92, 0.92);
    maskCtx.filter = 'blur(0.85px)';
    maskCtx.fillStyle = '#ffffff';

    // 1. Sleek leaping cat body + pointed ears + arched spine + paws + hind legs
    maskCtx.beginPath();
    // Start at neck-back junction, trace head & pointed ears clockwise
    maskCtx.moveTo(14, -10);
    // Back (left) pointed ear
    maskCtx.quadraticCurveTo(16, -21, 20, -25);
    maskCtx.quadraticCurveTo(23, -19, 25, -13);
    // Ear gap & front (right) pointed ear
    maskCtx.quadraticCurveTo(28, -22, 32, -23);
    maskCtx.quadraticCurveTo(34, -16, 33, -9);
    // Forehead, cute nose bridge, muzzle & chin
    maskCtx.bezierCurveTo(38, -7, 42, -3, 41, 1);
    maskCtx.quadraticCurveTo(40, 6, 33, 8);
    // Chest to outstretched front paws
    maskCtx.quadraticCurveTo(29, 10, 26, 10);
    maskCtx.bezierCurveTo(32, 11, 39, 12, 41, 15);
    maskCtx.bezierCurveTo(42, 18, 36, 19, 29, 16);
    maskCtx.quadraticCurveTo(23, 14, 19, 12);
    // Secondary tucked front paw
    maskCtx.bezierCurveTo(25, 16, 30, 20, 26, 22);
    maskCtx.bezierCurveTo(22, 23, 17, 17, 13, 12);
    // Sleek tummy curve toward hind legs
    maskCtx.bezierCurveTo(2, 11, -10, 10, -18, 8);
    // Outstretched trailing hind leg 1
    maskCtx.bezierCurveTo(-25, 13, -34, 17, -38, 15);
    maskCtx.bezierCurveTo(-41, 13, -34, 9, -26, 5);
    // Trailing hind leg 2
    maskCtx.bezierCurveTo(-34, 7, -42, 8, -43, 5);
    maskCtx.bezierCurveTo(-44, 2, -35, 0, -24, -2);
    // Rump up along gracefully arched feline spine back to neck
    maskCtx.bezierCurveTo(-18, -8, -4, -15, 14, -10);
    maskCtx.closePath();
    maskCtx.fill();

    // 2. Expressive S-curved animated cat tail
    maskCtx.beginPath();
    maskCtx.lineCap = 'round';
    maskCtx.lineJoin = 'round';
    maskCtx.lineWidth = 4.8;
    maskCtx.strokeStyle = '#ffffff';
    maskCtx.moveTo(-22, -3);
    maskCtx.bezierCurveTo(-34, -9 + wag * 0.35, -43, -2 + wag * 0.75, -53, -12 + wag);
    maskCtx.stroke();

    // 3. Three delicate feline whiskers
    maskCtx.lineWidth = 1.15;
    maskCtx.beginPath();
    maskCtx.moveTo(39, 0);
    maskCtx.lineTo(49, -2.5);
    maskCtx.moveTo(39, 2);
    maskCtx.lineTo(50, 2.2);
    maskCtx.moveTo(38, 4);
    maskCtx.lineTo(48, 6.5);
    maskCtx.stroke();

    maskCtx.restore();

    // 4. Trailing sparkle/mist droplets near emergence & dive
    const splashFactor = u < 0.35 ? 1 - u / 0.35 : u > 0.65 ? (u - 0.65) / 0.35 : 0;
    if (splashFactor > 0.05) {
      maskCtx.fillStyle = '#ffffff';
      for (let i = 0; i < 6; i += 1) {
        const side = i % 2 === 0 ? -1 : 1;
        const dxDrop = side * (8 + i * 5.5) + (u < 0.5 ? -6 : 6);
        const dyDrop = -Math.abs(Math.sin(u * 11 + i * 1.4)) * (10 + i * 2.2) * splashFactor;
        const rad = (1.2 + (i % 3) * 0.65) * Math.min(1, splashFactor * 1.3);
        maskCtx.beginPath();
        maskCtx.arc(cx + dxDrop, mistY - 2 + dyDrop, rad, 0, Math.PI * 2);
        maskCtx.fill();
      }
    }

    // Soft mistline fade band along bottom [mistY - 6 .. mistY + 4]
    maskCtx.globalCompositeOperation = 'destination-out';
    const fadeGrad = maskCtx.createLinearGradient(0, mistY - 8, 0, mistY + 4);
    fadeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    fadeGrad.addColorStop(1, 'rgba(0,0,0,1)');
    maskCtx.fillStyle = fadeGrad;
    maskCtx.fillRect(0, mistY - 8, W, 14);
    maskCtx.globalCompositeOperation = 'source-over';

    maskCtx.restore();

    return { cxNorm: cx / W, mistYNorm: mistY / H };
  };

  const createHakimiLayer = (stageEl, onSplash) => {
    const canvas = document.createElement('canvas');
    canvas.className = HAKIMI_CANVAS_CLASS;
    stageEl.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = HAKIMI_CFG.maskW;
    maskCanvas.height = HAKIMI_CFG.maskH;
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });

    const lettering = document.createElement('canvas');
    const letterCtx = lettering.getContext('2d');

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
    let splashed = false;
    let disposed = false;

    const readTheme = () => {
      const cs = getComputedStyle(canvas);
      return {
        fontFamily: (cs.getPropertyValue('--font-mono') || cs.fontFamily || 'monospace').trim(),
        codeInk: (cs.getPropertyValue('--agy-home-hakimi-ink') || '#79d4a3').trim(),
        dotInk: (cs.getPropertyValue('--agy-home-hakimi-dot') || '#68c996').trim(),
        crestInk: (cs.getPropertyValue('--agy-home-ripple-crest') || '#ebc975').trim(),
      };
    };

    const rebuildLettering = () => {
      if (!letterCtx || sceneWidth <= 0 || sceneHeight <= 0) return;
      const theme = readTheme();
      lettering.width = Math.ceil(sceneWidth * dpr);
      lettering.height = Math.ceil(sceneHeight * dpr);
      letterCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      letterCtx.clearRect(0, 0, sceneWidth, sceneHeight);
      letterCtx.fillStyle = theme.codeInk;
      letterCtx.font = `500 ${HAKIMI_CFG.fontSize}px ${theme.fontFamily}`;
      letterCtx.textBaseline = 'middle';

      let seed = 0x9e3779b9;
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 0x100000000;
      };

      const fs = HAKIMI_CFG.fontSize;
      for (let y = fs; y < sceneHeight; y += fs * 1.24) {
        for (let x = -rand() * fs * 10; x < sceneWidth; ) {
          const text = HAKIMI_CFG.phrases[Math.floor(rand() * HAKIMI_CFG.phrases.length)];
          const w = letterCtx.measureText(text).width;
          letterCtx.globalAlpha = 0.55 + rand() * 0.45;
          letterCtx.fillText(text, x, y);
          x += w + fs * (0.4 + rand() * 0.7);
        }
      }
      letterCtx.globalAlpha = 1;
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

      sceneWidth = Math.min(Math.max(w * 0.78, 560), h * 1.45, 980);
      sceneHeight = (sceneWidth * HAKIMI_CFG.maskH) / HAKIMI_CFG.maskW;
      sceneLeft = (w - sceneWidth) / 2;
      sceneTop = h * 0.4 - sceneHeight / 2;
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
      startedAt = -1;
      clear();
    };

    const paintFrame = (now) => {
      if (!ctx || !maskCtx || startedAt < 0) return;
      clear();
      const progress = (now - startedAt) / HAKIMI_CFG.durationMs;
      if (progress >= 1) {
        startedAt = -1;
        return;
      }
      const fade = Math.min(1, progress * 12, (1 - progress) * 9);
      const pos = drawHakimiMask(maskCtx, progress);

      if (!splashed && progress >= 0.76) {
        splashed = true;
        if (typeof onSplash === 'function') {
          const rect = canvas.getBoundingClientRect();
          const vx = rect.left + sceneLeft + pos.cxNorm * sceneWidth;
          const vy = rect.top + sceneTop + pos.mistYNorm * sceneHeight;
          onSplash(vx, vy);
        }
      }

      if (mode === 'code' && lettering.width > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, HAKIMI_CFG.activeOpacity * 1.15) * fade;
        ctx.drawImage(lettering, sceneLeft, sceneTop, sceneWidth, sceneHeight);
        ctx.globalCompositeOperation = 'destination-in';
        ctx.globalAlpha = 1;
        ctx.drawImage(maskCanvas, sceneLeft, sceneTop, sceneWidth, sceneHeight);
        ctx.restore();
        return;
      }

      // Halftone dots mode
      const theme = readTheme();
      const imgData = maskCtx.getImageData(0, 0, HAKIMI_CFG.maskW, HAKIMI_CFG.maskH).data;
      const step = HAKIMI_CFG.dotStep;
      const cellW = (sceneWidth / HAKIMI_CFG.maskW) * step;
      const cellH = (sceneHeight / HAKIMI_CFG.maskH) * step;
      ctx.save();
      for (let y = 0; y < HAKIMI_CFG.maskH; y += step) {
        for (let x = 0; x < HAKIMI_CFG.maskW; x += step) {
          const a = imgData[(y * HAKIMI_CFG.maskW + x) * 4 + 3] / 255;
          if (a < 0.08) continue;
          const isCrest = a > 0.92 && ((x + y) % 10 === 0);
          ctx.fillStyle = isCrest ? theme.crestInk : theme.dotInk;
          ctx.globalAlpha = a * HAKIMI_CFG.activeOpacity * fade * (isCrest ? 0.95 : 0.85);
          ctx.beginPath();
          ctx.arc(
            sceneLeft + (x + step * 0.5) * (sceneWidth / HAKIMI_CFG.maskW),
            sceneTop + (y + step * 0.5) * (sceneHeight / HAKIMI_CFG.maskH),
            Math.min(cellW, cellH) * 0.44 * a,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      ctx.restore();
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

    const play = (forceMode) => {
      if (disposed || document.hidden || motionReduced() || !ctx || !maskCtx) return false;
      if (startedAt >= 0) return false;
      layout();
      if (width <= 0 || height <= 0) return false;
      mode = forceMode || (mode === 'code' ? 'dots' : 'code');
      splashed = false;
      startedAt = performance.now();
      lastPaint = -Infinity;
      paintFrame(startedAt);
      lastPaint = startedAt;
      if (!rafId) rafId = requestAnimationFrame(tick);
      return true;
    };

    const setHidden = (hidden) => {
      if (hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (startedAt >= 0 && !rafId) {
        rafId = requestAnimationFrame(tick);
      }
    };

    layout();

    return {
      canvas,
      layout,
      play,
      setHidden,
      drawMaskAt: (p) => (maskCtx ? drawHakimiMask(maskCtx, p) : null),
      getMaskSample: (p) => {
        if (!maskCtx) return null;
        drawHakimiMask(maskCtx, p);
        const data = maskCtx.getImageData(0, 0, HAKIMI_CFG.maskW, HAKIMI_CFG.maskH).data;
        let lit = 0;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] > 20) lit += 1;
        }
        return { width: HAKIMI_CFG.maskW, height: HAKIMI_CFG.maskH, litPixels: lit };
      },
      getStatus: () => ({ playing: startedAt >= 0, mode, sceneWidth: Math.round(sceneWidth), sceneHeight: Math.round(sceneHeight) }),
      dispose() {
        disposed = true;
        stop();
        maskCanvas.width = 0;
        maskCanvas.height = 0;
        lettering.width = 0;
        lettering.height = 0;
        canvas.remove();
      },
    };
  };

  let mounted = null;

  const isBlankClick = (ev) => {
    const t = ev.target;
    if (!t || typeof t.closest !== 'function') return true;
    return !t.closest(
      'button, a, input, textarea, select, [contenteditable="true"], [role="button"], [role="menu"], [role="listbox"], [role="dialog"], .surface-composer-card, .agy-mascot, .agy-ps-drawer, .agy-mini-hud, .agy-ps-backdrop',
    );
  };

  const unmountHomeStage = () => {
    if (!mounted) return;
    try {
      mounted.homeRoot.removeEventListener('pointermove', mounted.onPointerMove);
      mounted.homeRoot.removeEventListener('pointerdown', mounted.onPointerDown);
      mounted.ro?.disconnect();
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

    const ripple = createRippleLayer(stageEl);
    const hakimi = createHakimiLayer(stageEl, (vx, vy) => {
      ripple.disturbAtViewport(vx, vy, 'splash');
    });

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
      ro,
      onPointerMove,
      onPointerDown,
    };
  };

  const syncHomeStage = () => {
    if (AgyTweaks.destroyed) return;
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
    }
  };

  const onVisibilityChange = () => {
    if (!mounted) return;
    mounted.ripple.setHidden(document.hidden);
    mounted.hakimi.setHidden(document.hidden);
  };

  globalThis.__agyUiTweaksHomeStage = {
    isMounted: () => Boolean(mounted),
    triggerHakimi: (mode) => (mounted ? mounted.hakimi.play(mode) : false),
    triggerRipple: (x, y, mode) => mounted?.ripple.disturbAtViewport(x, y, mode),
    getState: () =>
      mounted
        ? { mounted: true, ripple: mounted.ripple.getStatus(), hakimi: mounted.hakimi.getStatus() }
        : { mounted: false },
    smokeTestOffscreen: () => {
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
      const mc = document.createElement('canvas');
      mc.width = HAKIMI_CFG.maskW;
      mc.height = HAKIMI_CFG.maskH;
      const mctx = mc.getContext('2d', { willReadFrequently: true });
      const samples = [0.15, 0.45, 0.8].map((p) => {
        drawHakimiMask(mctx, p);
        const d = mctx.getImageData(0, 0, HAKIMI_CFG.maskW, HAKIMI_CFG.maskH).data;
        let lit = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 20) lit += 1;
        return { p, lit };
      });
      return { webgl2: Boolean(gl), shaderOk, samples };
    },
  };

  document.addEventListener('visibilitychange', onVisibilityChange);
  AgyTweaks.subscribeSync(syncHomeStage);
  AgyTweaks.registerCleanup(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    unmountHomeStage();
    delete globalThis.__agyUiTweaksHomeStage;
  });
})();
