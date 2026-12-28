/*
 * Hakiaura Core Desktop Mascot Engine — Hakimi V4 Modular Rig (AGY Desktop Exclusive)
 * - Dual Hakimi skins (default: hakimi-pixel 72x68 native grid-locked pixel art, optional: hakimi 288x272 HD chibi)
 * - Full modular layered character rig: behind-body dynamic 4-state tail + earless/tailless body + front-mounted 4-state cat ears
 * - Natural random blinking (half/full + double-blink + idle glance) decoupled from CSS motion
 * - 4-state cat ears (normal/droop/perk/flat) & 4-state cat tail (idle/swish/droop/bristle):
 *   native hard-alpha frame swaps on pixel skin, layered sprite swaps + spring physics on chibi skin
 * - Dual-pipeline head FX (19 hand-crafted 2x pixel sprite matrices vs smooth vector FX) + soft rounded bubble
 * - 12 real AGY desktop states x 3-5 variants + headpat rub, click, 4x tickle/hiss, collar drag, feed, quiet mode
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  const Skins = globalThis.__hakiauraMascotSkins;
  if (!Hakiaura || !Skins || !Skins.skins) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
  const trOr = (key, fallback, vars) => {
    const val = I18n ? I18n.t(key, vars) : key;
    return val === key ? fallback : val;
  };
  const skinLabel = (id, cfg) => trOr(`mascot.skin.${id}.label`, cfg?.label || id);
  const variantName = (v) => {
    if (!v) return '';
    return trOr(`mascot.variant.${v.id}.name`, v.name || v.id || '');
  };
  const localizedReactionText = (payload) => {
    if (!payload) return '';
    if (payload.id) {
      const key = `mascot.reaction.${payload.id}`;
      const val = I18n ? I18n.t(key, payload.vars || undefined) : key;
      if (val !== key) return val;
    }
    return payload.text || '';
  };

  const SKIN_STORAGE_KEY = 'hakiaura:mascot-skin';
  const QUIET_STORAGE_KEY = 'hakiaura:mascot-quiet';
  const HIDE_STORAGE_KEY = 'hakiaura:mascot-hidden';
  const SCALE_STORAGE_KEY = 'hakiaura:mascot-scale';
  const DEFAULT_SKIN = 'hakimi-pixel';

  const MIN_SHOW_MS = 900;
  const SLEEP_AFTER_MS = 60000;
  const LISTENING_HOLD_MS = 2600;
  const LONG_TASK_MS = 25000;
  const REACTION_PRIORITY = 10;
  const MAX_CLONES = 5;
  const RIVAL_COOLDOWN_MS = 180 * 60 * 1000;
  const BACK_COOLDOWN_MS = 60 * 60 * 1000;
  const SUBAGENT_BUBBLE_COOLDOWN_MS = 4 * 60 * 1000;

  const MOMENTS = {
    error:      { state: 'error',      priority: 8, holdMs: 4800 },
    cancelled:  { state: 'cancelled',  priority: 7, holdMs: 3600 },
    compacting: { state: 'compacting', priority: 7, holdMs: 5200 },
    happy:      { state: 'happy',      priority: 5, holdMs: 4400 },
  };

  const pickPose = (preferred, fallback = 'idle') =>
    (skin?.bodies && skin.bodies[preferred]) ? preferred : fallback;

  // Built-in variants for LS fine-grained & special states (skin.variants[key] takes precedence if present)
  const EXTRA_VARIANTS = {
    delegating: [
      { id: 'swarm-lead', pose: 'delegating', anim: 'cheer', fx: 'swarm-stars' },
      { id: 'swarm-watch', pose: 'delegating', anim: 'sway', fx: 'swarm-stars' },
    ],
    drawing: [
      { id: 'paint-brush', pose: 'drawing', anim: 'draw', fx: 'palette' },
      { id: 'paint-joy', pose: 'drawing', anim: 'cheer', fx: 'palette' },
    ],
    compacting: [
      { id: 'compact-squish', pose: 'compacting', anim: 'squish', fx: 'compact' },
    ],
    reading: [
      { id: 'read-inspect', pose: 'reading', anim: 'tilt', fx: 'magnifier' },
      { id: 'read-focus', pose: 'reading', anim: 'lean', fx: 'stars-soft' },
    ],
    writing: [
      { id: 'write-code', pose: 'typing', anim: 'type', fx: 'code-rain' },
      { id: 'write-rush', pose: 'typing', anim: 'rush', fx: 'token-stream' },
    ],
    running: [
      { id: 'run-cmd', pose: 'working', anim: 'work', fx: 'terminal' },
      { id: 'run-bolt', pose: 'working', anim: 'rush', fx: 'spark-rush' },
    ],
    searching: [
      { id: 'search-radar', pose: 'searching', anim: 'sway', fx: 'radar' },
      { id: 'search-web', pose: 'searching', anim: 'tilt', fx: 'magnifier' },
    ],
    sulk: [
      { id: 'sulk-pout', pose: 'sulk', anim: 'sulk', fx: 'rain-cloud' },
    ],
  };

  // Grounded companion cat loaf slots lined up cleanly to the left of Hakimi on the composer rim
  const CLONE_SLOTS = [
    { x: -102, y: 0, delay: '0s' },
    { x: -178, y: 0, delay: '-0.65s' },
    { x: -254, y: 0, delay: '-1.3s' },
    { x: -330, y: 0, delay: '-0.35s' },
    { x: -406, y: 0, delay: '-1.0s' },
  ];

  const GEMINI_COLORS = ['#9ca8ff', '#f376b8', '#f4c85b', '#72d19e'];
  const CODE_TOKENS = ['const', '=>', '{}', '01', 'async', 'await', '<✦/>', 'fn()', '&&'];
  const THOUGHT_TOKENS = ['if ?', 'O(n)', 'λ', '=>', 'ast', 'diff'];

  /* ============================================================================
     19 Crisp 2x Pixel-Art Head FX Matrices (Lazy-rendered & cached)
     ============================================================================ */
  const PIXEL_MATRICES = {
    'star-lg': {
      grid: [
        '....1....',
        '....1....',
        '...121...',
        '..12321..',
        '1123W3211',
        '..12321..',
        '...121...',
        '....1....',
        '....1....',
      ],
      pal: { '1': '#2d2244', '2': '$A', '3': '$B', 'W': '#ffffff' },
    },
    'star-sm': {
      grid: [
        '...1...',
        '..121..',
        '.12W21.',
        '..121..',
        '...1...',
      ],
      pal: { '1': '#2d2244', '2': '$A', 'W': '#ffffff' },
    },
    heart: {
      grid: [
        '.11...11.',
        '1221.1221',
        '12W212221',
        '122222221',
        '.1222221.',
        '..12221..',
        '...121...',
        '....1....',
      ],
      pal: { '1': '#3c182c', '2': '$A', 'W': '#ffd6ea' },
    },
    note: {
      grid: [
        '....1111',
        '....1221',
        '....1211',
        '....121.',
        '....121.',
        '.111121.',
        '12W2221.',
        '122221..',
        '.1111...',
      ],
      pal: { '1': '#242040', '2': '$A', 'W': '#ffffff' },
    },
    question: {
      grid: [
        '.11111.',
        '1222221',
        '1211121',
        '....121',
        '..1121.',
        '..121..',
        '..11...',
        '..121..',
        '..111..',
      ],
      pal: { '1': '#2b223d', '2': '$A' },
    },
    bang: {
      grid: [
        '.111.',
        '12W21',
        '12221',
        '12221',
        '.121.',
        '.111.',
        '.....',
        '.121.',
        '.111.',
      ],
      pal: { '1': '#3b1c20', '2': '$A', 'W': '#fff7cc' },
    },
    bolt: {
      grid: [
        '...111.',
        '..1221.',
        '.12W21.',
        '1222111',
        '1112221',
        '..12W1.',
        '.1221..',
        '.121...',
        '.11....',
      ],
      pal: { '1': '#3a2414', '2': '#ffd44c', 'W': '#ffffff' },
    },
    drop: {
      grid: [
        '..11..',
        '.1221.',
        '12W221',
        '122221',
        '122221',
        '.1221.',
        '..11..',
      ],
      pal: { '1': '#20324e', '2': '#74c8ff', 'W': '#e4f6ff' },
    },
    cloud: {
      grid: [
        '...1111....',
        '..1222211..',
        '.122332221.',
        '12333332221',
        '13333333331',
        '.111111111.',
      ],
      pal: { '1': '#1f2836', '2': '#9cb3c9', '3': '#6c8299' },
    },
    zzz: {
      grid: [
        '1111111',
        '1222221',
        '1111211',
        '...121.',
        '..121..',
        '.121111',
        '1222221',
        '1111111',
      ],
      pal: { '1': '#222b4a', '2': '#9ad4ff' },
    },
    fish: {
      grid: [
        '..11111....',
        '.1GHHGG1.11',
        '1G1GGBG11B1',
        '1GGGGGGGB1.',
        '1GGBGGG11B1',
        '.11BBBB1.11',
        '...1111....',
      ],
      pal: { '1': '#2e243d', 'G': '#f4c85b', 'H': '#fff2c2', 'B': '#d98a3c' },
    },
    fishbone: {
      grid: [
        '.111.1.1.1...',
        '1WW1.W.W.W.11',
        '1W1W1W1W1W1S1',
        '1WWWWWWWWWW1.',
        '1WSS1S1S1S1S1',
        '.111.S.S.S.11',
        '.....1.1.1...',
      ],
      pal: { '1': '#2e243d', 'W': '#e6ecf7', 'S': '#9aa7c4' },
    },
    wrench: {
      grid: [
        '....111..',
        '...12W21.',
        '...121121',
        '....1221.',
        '...1221..',
        '..1221...',
        '.1221....',
        '12W1.....',
        '111......',
      ],
      pal: { '1': '#242938', '2': '#b2bdd4', 'W': '#f0f5ff' },
    },
    magnifier: {
      grid: [
        '..1111...',
        '.12WW21..',
        '12W33221.',
        '12333221.',
        '.122221..',
        '..111121.',
        '......121',
        '.......11',
      ],
      pal: { '1': '#262b40', '2': '#96b4d8', '3': '#76e0ff', 'W': '#ffffff' },
    },
    terminal: {
      grid: [
        '11111111111',
        '12222222221',
        '12G22222221',
        '122G2222221',
        '12G22GGG221',
        '12222222221',
        '11111111111',
      ],
      pal: { '1': '#182b20', '2': '#101d15', 'G': '#72e8a8' },
    },
    bell: {
      grid: [
        '...111...',
        '..12W21..',
        '.12W2221.',
        '.1222221.',
        '122222221',
        '133333331',
        '111121111',
        '...111...',
      ],
      pal: { '1': '#3d2814', '2': '#ffd452', '3': '#d99a26', 'W': '#fff7cc' },
    },
    'battery-low': {
      grid: [
        '111111111..',
        '1222222211.',
        '12RR2222121',
        '12RR2222121',
        '1222222211.',
        '111111111..',
      ],
      pal: { '1': '#3a1a22', '2': '#1e161d', 'R': '#ff5c72' },
    },
    paw: {
      grid: [
        '.11...11.',
        '1221.1221',
        '.1111111.',
        '121222121',
        '1222W2221',
        '.1222221.',
        '..11111..',
      ],
      pal: { '1': '#3c2038', '2': '#ff9cc8', 'W': '#ffdbf0' },
    },
    coffee: {
      grid: [
        '..W..W...',
        '.W..W....',
        '11111111.',
        '122222211',
        '12W2222121',
        '122222211',
        '.122221..',
        '..1111...',
      ],
      pal: { '1': '#2e2230', '2': '#d8b48c', 'W': '#fff6e8' },
    },
    palette: {
      grid: [
        '..11111..',
        '.122R2Y1.',
        '12B2222G1',
        '122211221',
        '12P21.121',
        '.1222221.',
        '..11111..',
      ],
      pal: { '1': '#2f2238', '2': '#f2d9b8', 'R': '#ff6b8b', 'Y': '#ffd452', 'G': '#72d19e', 'B': '#74c8ff', 'P': '#c996ff' },
    },
    compact: {
      grid: [
        '...111...',
        '..12221..',
        '.1222221.',
        '...121...',
        '111111111',
        '1BBBBBBB1',
        '1BWWWWW11',
        '111111111',
      ],
      pal: { '1': '#26243d', '2': '#72d19e', 'B': '#9ca8ff', 'W': '#ffffff' },
    },
    steam: {
      grid: [
        '..111....',
        '.1WWW11..',
        '1WWWWW11.',
        '1WWWWWWW1',
        '.11WWWWW1',
        '...11111.',
      ],
      pal: { '1': '#6e5266', 'W': '#fff2f6' },
    },
    'swarm-star': {
      grid: [
        '...1...',
        '..121..',
        '112W211',
        '..121..',
        '...1...',
        '.1...1.',
        '1B1.1G1',
        '.1...1.',
      ],
      pal: { '1': '#2a2240', '2': '#f4c85b', 'W': '#ffffff', 'B': '#9ca8ff', 'G': '#72d19e' },
    },
  };

  const pixelSpriteCache = new Map();
  const renderPixelSprite = (name, colorA = '#9ca8ff', colorB = '#f376b8') => {
    const key = `${name}|${colorA}|${colorB}`;
    if (pixelSpriteCache.has(key)) return pixelSpriteCache.get(key);
    const def = PIXEL_MATRICES[name];
    if (!def) return null;
    const rows = def.grid.length;
    const cols = def.grid[0].length;
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = cols * scale;
    canvas.height = rows * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    for (let y = 0; y < rows; y += 1) {
      const line = def.grid[y];
      for (let x = 0; x < cols; x += 1) {
        const ch = line[x];
        if (ch === '.' || !def.pal[ch]) continue;
        let col = def.pal[ch];
        if (col === '$A') col = colorA;
        if (col === '$B') col = colorB;
        ctx.fillStyle = col;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    const entry = { url: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height };
    pixelSpriteCache.set(key, entry);
    return entry;
  };

  /* ============================================================================
     Skin Storage & Helpers
     ============================================================================ */
  const readStoredSkin = () => {
    try {
      const saved = localStorage.getItem(SKIN_STORAGE_KEY);
      if (saved && Skins.skins[saved]) return saved;
    } catch {}
    return null;
  };

  const writeStoredSkin = (name) => {
    try {
      localStorage.setItem(SKIN_STORAGE_KEY, name);
    } catch {}
  };

  const readQuietMode = () => {
    try {
      return localStorage.getItem(QUIET_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  };

  const writeQuietMode = (val) => {
    try {
      localStorage.setItem(QUIET_STORAGE_KEY, val ? '1' : '0');
    } catch {}
  };

  const readHiddenMode = () => {
    try {
      return localStorage.getItem(HIDE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  };

  const writeHiddenMode = (val) => {
    try {
      localStorage.setItem(HIDE_STORAGE_KEY, val ? '1' : '0');
    } catch {}
  };

  const readUserScale = () => {
    try {
      const raw = Number(localStorage.getItem(SCALE_STORAGE_KEY));
      if (Number.isFinite(raw) && raw >= 0.6 && raw <= 1.5) return Math.round(raw * 20) / 20;
    } catch {}
    return 1;
  };

  const writeUserScale = (val) => {
    try {
      if (Math.abs(val - 1) < 0.01) localStorage.removeItem(SCALE_STORAGE_KEY);
      else localStorage.setItem(SCALE_STORAGE_KEY, String(Math.round(val * 20) / 20));
    } catch {}
  };

  const resolveInitialSkinName = () => {
    const stored = readStoredSkin();
    if (stored) return stored;
    if (Skins.skins[DEFAULT_SKIN]) return DEFAULT_SKIN;
    if (Skins.active && Skins.skins[Skins.active]) return Skins.active;
    return Object.keys(Skins.skins)[0] || null;
  };

  let activeName = resolveInitialSkinName();
  let skin = activeName ? Skins.skins[activeName] : null;
  if (!skin) return;

  const isPixelSkin = () => Boolean(skin.pixelated);
  const motionReduced = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const isOpenEyePose = (pose) => Array.isArray(skin.openEyePoses) && skin.openEyePoses.includes(pose);

  // Lazy per-skin asset hydration & image preloader (only loads & decodes the active skin)
  const preloadedSkins = new Set();
  const hydratingSkins = new Set();

  const ensureSkinHydrated = (skinId) => {
    const cfg = Skins.skins[skinId];
    if (!cfg || cfg.hydrated || (cfg.bodies && Object.keys(cfg.bodies).length > 0)) {
      if (cfg) cfg.hydrated = true;
      return;
    }
    if (hydratingSkins.has(skinId)) return;
    if (Hakiaura.requestMascotSkin?.(skinId)) {
      hydratingSkins.add(skinId);
    }
  };

  const preloadActiveSkin = () => {
    if (!skin) return;
    if (!skin.hydrated && (!skin.bodies || Object.keys(skin.bodies).length === 0)) {
      ensureSkinHydrated(activeName);
      return;
    }
    if (preloadedSkins.has(activeName)) return;
    preloadedSkins.add(activeName);
    const urls = [];
    if (skin.bodies) {
      for (const u of Object.values(skin.bodies)) if (u) urls.push(u);
    }
    if (skin.parts) {
      for (const group of Object.values(skin.parts)) {
        if (!group) continue;
        for (const u of Object.values(group)) if (u) urls.push(u);
      }
    }
    if (skin.ears) {
      for (const pair of Object.values(skin.ears)) {
        if (!pair) continue;
        for (const side of ['L', 'R']) {
          const v = pair[side];
          if (typeof v === 'string') urls.push(v);
          else if (Array.isArray(v)) for (const u of v) if (u) urls.push(u);
        }
      }
    }
    for (const u of urls) {
      const im = new Image();
      im.src = u;
    }
  };

  const freshStage = (now) => ({
    level: { state: 'idle', priority: 1 },
    moment: null,
    queued: null,
    reaction: null,
    waking: false,
    asleep: false,
    quietSince: now,
    listeningUntil: 0,
    current: null,
    pose: 'idle',
    variant: null,
    lastVariantByKey: Object.create(null),
    lastClickIdx: -1,
    eyeFrame: '',
    earStateL: 'normal',
    earStateR: 'normal',
    tailState: 'idle',
    earMood: 'normal',
    tailMood: 'idle',
    timer: null,
    variantTimer: null,
    fxTimer: null,
    fxKind: null,
    blinkTimer: null,
    blinkSeqTimers: [],
    earAutoTimer: null,
    earSeqTimers: [],
    earAnims: [],
    tailSeqTimers: [],
    tailAnims: [],
    reactionClearTimer: null,
    bubbleTimer: null,
    sulkTimer: null,
    clicks: [],
    press: null,
    petAccum: 0,
    lastPetX: null,
    lastPetAt: 0,
    petStreak: 0,
    lastPetStreakAt: 0,
    annoyance: 0,
    annoyanceAt: now,
    sulking: false,
    keyTickCount: 0,
    subagentCount: 0,
    previewSubagentCount: null,
    previewState: null,
  });

  const state = {
    root: null,
    rig: null,
    tailImg: null,
    earL: null,
    earR: null,
    bodyImg: null,
    clonesLayer: null,
    fxLayer: null,
    bubble: null,
    menu: null,
    anchor: null,
    wasRunning: false,
    runStartedAt: 0,
    lastCancelClickAt: 0,
    lastModelFamily: '',
    lastRivalAt: 0,
    lastBackAt: 0,
    lastSubagentBubbleAt: 0,
    userScale: readUserScale(),
    quietMode: readQuietMode(),
    hidden: readHiddenMode(),
    stage: freshStage(Date.now()),
  };

  /* ============================================================================
     Layered Body, 4-State Cat Ears & 4-State Dynamic Tail Rendering
     ============================================================================ */
  const resolveBodySrc = (pose, eyeFrame) => {
    const bodies = skin.bodies || {};
    if (eyeFrame && isOpenEyePose(pose)) {
      const safeEye = ((eyeFrame === 'lookL' || eyeFrame === 'lookR') && pose !== 'idle') ? '' : eyeFrame;
      if (safeEye && bodies[`${pose}_${safeEye}`]) return bodies[`${pose}_${safeEye}`];
    }
    return bodies[pose] || bodies.idle || '';
  };

  const placeModularPart = (el, partKey, anchorX, anchorY, src) => {
    if (!el || !skin.partMeta) return;
    const m = skin.partMeta[partKey];
    if (!m) return;
    const scale = Number.isFinite(skin.scale) ? skin.scale : 2;
    const leftPx = Math.round((anchorX - m.rx) * scale);
    const topPx = Math.round((anchorY - m.ry) * scale);
    const wPx = Math.round(m.w * scale);
    const hPx = Math.round(m.h * scale);
    el.style.left = `${leftPx}px`;
    el.style.top = `${topPx}px`;
    el.style.width = `${wPx}px`;
    el.style.height = `${hPx}px`;
    el.style.transformOrigin = isPixelSkin()
      ? 'center center'
      : `${Math.round(m.rx * scale)}px ${Math.round(m.ry * scale)}px`;
    if (src && el.src !== src) el.src = src;
  };

  const refreshEars = () => {
    if (!state.earL || !state.earR) return;
    const pose = state.stage.pose || 'idle';
    const parts = skin.parts;
    const anchor = skin.anchors?.[pose] || skin.anchors?.idle;
    if (!parts?.earL || !parts?.earR || !anchor) return;

    const stL = parts.earL[state.stage.earStateL] ? state.stage.earStateL : 'normal';
    const stR = parts.earR[state.stage.earStateR] ? state.stage.earStateR : 'normal';
    if (isPixelSkin()) {
      state.earL.style.transform = '';
      state.earR.style.transform = '';
    }
    placeModularPart(state.earL, `earL_${stL}`, anchor.earL[0], anchor.earL[1], parts.earL[stL]);
    placeModularPart(state.earR, `earR_${stR}`, anchor.earR[0], anchor.earR[1], parts.earR[stR]);
  };

  const refreshTail = () => {
    if (!state.tailImg) return;
    const pose = state.stage.pose || 'idle';
    const parts = skin.parts;
    const anchor = skin.anchors?.[pose] || skin.anchors?.idle;
    if (!parts?.tail || !anchor) return;

    const st = parts.tail[state.stage.tailState] ? state.stage.tailState : 'idle';
    if (isPixelSkin()) {
      state.tailImg.style.transform = '';
    }
    placeModularPart(state.tailImg, `tail_${st}`, anchor.tail[0], anchor.tail[1], parts.tail[st]);
  };

  const resolvePoseBottomOffset = (pose) => {
    if (!pose || pose === 'drag') return 0;
    const raw = skin?.poseBottomOffsets?.[pose];
    return Number.isFinite(raw) ? raw : 0;
  };

  const refreshRigImages = () => {
    if (!state.bodyImg) return;
    const pose = state.stage.pose || 'idle';
    if (state.rig) {
      state.rig.style.setProperty('--hakiaura-mascot-pose-bottom', `${resolvePoseBottomOffset(pose)}px`);
    }
    const src = resolveBodySrc(pose, state.stage.eyeFrame);
    if (src && state.bodyImg.src !== src) state.bodyImg.src = src;
    refreshEars();
    refreshTail();
  };

  /* ============================================================================
     Independent Natural Blink & Glance Scheduler
     ============================================================================ */
  const clearBlinkSeq = () => {
    for (const t of state.stage.blinkSeqTimers) clearTimeout(t);
    state.stage.blinkSeqTimers = [];
  };

  const triggerBlinkOnce = (allowDouble = true) => {
    if (document.hidden || motionReduced() || !isOpenEyePose(state.stage.pose)) return;
    clearBlinkSeq();
    const doDouble = allowDouble && Math.random() < 0.26;
    const seq = doDouble
      ? [
          { f: 'half',  ms: 52 },
          { f: 'blink', ms: 90 },
          { f: 'half',  ms: 48 },
          { f: '',      ms: 130 },
          { f: 'half',  ms: 45 },
          { f: 'blink', ms: 85 },
          { f: 'half',  ms: 45 },
          { f: '',      ms: 0 },
        ]
      : [
          { f: 'half',  ms: 55 },
          { f: 'blink', ms: 105 },
          { f: 'half',  ms: 50 },
          { f: '',      ms: 0 },
        ];
    let acc = 0;
    for (const step of seq) {
      state.stage.blinkSeqTimers.push(setTimeout(() => {
        if (Hakiaura.destroyed || !state.bodyImg) return;
        state.stage.eyeFrame = step.f;
        refreshRigImages();
      }, acc));
      acc += step.ms;
    }
  };

  const triggerGlance = () => {
    if (document.hidden || motionReduced() || state.stage.pose !== 'idle') return;
    clearBlinkSeq();
    const seq = [
      { f: 'lookL', ms: 620 },
      { f: 'half',  ms: 55 },
      { f: 'blink', ms: 80 },
      { f: 'lookR', ms: 680 },
      { f: '',      ms: 0 },
    ];
    let acc = 0;
    for (const step of seq) {
      state.stage.blinkSeqTimers.push(setTimeout(() => {
        if (Hakiaura.destroyed || !state.bodyImg) return;
        state.stage.eyeFrame = step.f;
        refreshRigImages();
      }, acc));
      acc += step.ms;
    }
  };

  const scheduleNextBlink = () => {
    if (state.stage.blinkTimer) {
      clearTimeout(state.stage.blinkTimer);
      state.stage.blinkTimer = null;
    }
    if (motionReduced()) return;
    const curKey = state.stage.current?.key || 'idle';
    const base = curKey === 'typing' ? 3800 : 2600;
    const span = curKey === 'typing' ? 2800 : 2800;
    state.stage.blinkTimer = setTimeout(() => {
      state.stage.blinkTimer = null;
      if (Hakiaura.destroyed) return;
      if (!document.hidden && isOpenEyePose(state.stage.pose)) {
        if (state.stage.pose === 'idle' && !state.stage.reaction && Math.random() < 0.14) {
          triggerGlance();
        } else {
          triggerBlinkOnce(true);
        }
      }
      scheduleNextBlink();
    }, base + Math.random() * span);
  };

  /* ============================================================================
     Independent 4-State Cat-Ear & 4-State Dynamic Cat-Tail Engine
     ============================================================================ */
  const clearEarSeq = () => {
    for (const t of state.stage.earSeqTimers) clearTimeout(t);
    state.stage.earSeqTimers = [];
    for (const a of state.stage.earAnims) {
      try { a.cancel(); } catch {}
    }
    state.stage.earAnims = [];
  };

  const clearTailSeq = () => {
    for (const t of state.stage.tailSeqTimers) clearTimeout(t);
    state.stage.tailSeqTimers = [];
    for (const a of state.stage.tailAnims) {
      try { a.cancel(); } catch {}
    }
    state.stage.tailAnims = [];
  };

  const quotaMood = () => {
    const m = Hakiaura.latestQuotaMood;
    if (m === 'empty' || m === 'critical' || m === 'low' || m === 'ok') return m;
    const pct = Hakiaura.latestQuotaPct;
    if (typeof pct !== 'number' || !Number.isFinite(pct)) return 'ok';
    if (pct <= 0) return 'empty';
    if (pct <= 10) return 'critical';
    if (pct <= 25) return 'low';
    return 'ok';
  };

  const baseEarMoodFor = (stateKey, pose, variantId) => {
    if (pose === 'error' || pose === 'hiss' || stateKey === 'cancelled' || variantId === 'puffed' || variantId === 'jealous') return 'flat';
    if (pose === 'shy' || pose === 'drag' || pose === 'sleeping' || stateKey === 'low-quota' || stateKey === 'sulk') return 'droop';
    if (stateKey === 'listening' || stateKey === 'waiting' || stateKey === 'waking' || stateKey === 'delegating' || stateKey === 'compacting') return 'perk';
    if (stateKey === 'happy' || pose === 'eating' || variantId === 'music' || stateKey === 'drawing') return 'wiggle';
    const qm = quotaMood();
    if (qm === 'critical' || qm === 'empty') return 'droop';
    if (qm === 'low' && stateKey === 'idle') return 'droop';
    if (stateKey === 'thinking' || stateKey === 'working' || stateKey === 'reading' || stateKey === 'searching') return 'radar';
    return 'normal';
  };

  const baseTailMoodFor = (stateKey, pose, variantId) => {
    if (pose === 'error' || pose === 'hiss' || stateKey === 'cancelled' || variantId === 'jealous') return 'bristle';
    if (pose === 'shy' || pose === 'drag' || pose === 'sleeping' || stateKey === 'low-quota' || stateKey === 'sulk') return 'droop';
    if (stateKey === 'happy' || pose === 'eating' || variantId === 'music' || stateKey === 'waking' || stateKey === 'delegating' || stateKey === 'drawing') return 'swish';
    const qm = quotaMood();
    if (qm === 'critical' || qm === 'empty') return 'droop';
    return 'idle';
  };

  /* ============================================================================
     Mini Hakimi Clones (Swarm / Subagent Companions)
     ============================================================================ */
  const cloneSpriteCache = new Map();
  const cloneSpritePending = new Map();

  const loadCloneImg = (src) => new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });

  const resolveCloneSpriteSrc = (skinId, skinCfg, slotIndex = 0) => {
    if (Array.isArray(skinCfg?.clones) && skinCfg.clones.length > 0) {
      return skinCfg.clones[slotIndex % skinCfg.clones.length] || '';
    }
    if (cloneSpriteCache.has(skinId)) return cloneSpriteCache.get(skinId);
    const fallback = skinCfg?.bodies?.happy || skinCfg?.bodies?.idle || '';
    if (!skinCfg?.parts || !skinCfg?.partMeta || !skinCfg?.anchors) return fallback;
    if (!cloneSpritePending.has(skinId)) {
      const bodyKey = skinCfg.bodies?.happy ? 'happy' : 'idle';
      const earKeyL = skinCfg.parts.earL?.perk ? 'perk' : 'normal';
      const earKeyR = skinCfg.parts.earR?.perk ? 'perk' : 'normal';
      const tailKey = skinCfg.parts.tail?.swish ? 'swish' : 'idle';
      const anc = skinCfg.anchors[bodyKey] || skinCfg.anchors.idle;
      const bodySrc = skinCfg.bodies?.[bodyKey] || fallback;
      const earLSrc = skinCfg.parts.earL?.[earKeyL] || '';
      const earRSrc = skinCfg.parts.earR?.[earKeyR] || '';
      const tailSrc = skinCfg.parts.tail?.[tailKey] || '';
      if (!anc || !bodySrc || !earLSrc || !earRSrc || !tailSrc) return fallback;

      const task = Promise.all([
        loadCloneImg(bodySrc),
        loadCloneImg(earLSrc),
        loadCloneImg(earRSrc),
        loadCloneImg(tailSrc),
      ])
        .then(([bodyIm, earLIm, earRIm, tailIm]) => {
          if (!bodyIm || !earLIm || !earRIm || !tailIm) return;
          const lw = skinCfg.width || 72;
          const lh = skinCfg.height || 68;
          const padL = 4;
          const padR = 8;
          const padT = 8;
          const cw = lw + padL + padR;
          const ch = lh + padT;
          const mult = skinCfg.pixelated ? 2 : 4;
          const canvas = document.createElement('canvas');
          canvas.width = cw * mult;
          canvas.height = ch * mult;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.imageSmoothingEnabled = !skinCfg.pixelated;
          const drawPart = (im, metaKey, anchorPt) => {
            const m = skinCfg.partMeta[metaKey];
            if (!m || !anchorPt) return;
            ctx.drawImage(
              im,
              (anchorPt[0] - m.rx + padL) * mult,
              (anchorPt[1] - m.ry + padT) * mult,
              m.w * mult,
              m.h * mult,
            );
          };
          drawPart(tailIm, `tail_${tailKey}`, anc.tail);
          ctx.drawImage(bodyIm, padL * mult, padT * mult, lw * mult, lh * mult);
          drawPart(earLIm, `earL_${earKeyL}`, anc.earL);
          drawPart(earRIm, `earR_${earKeyR}`, anc.earR);
          const url = canvas.toDataURL('image/png');
          cloneSpriteCache.set(skinId, url);
          if (state.clonesLayer && !Hakiaura.destroyed && activeName === skinId) {
            state.clonesLayer.querySelectorAll('.hakiaura-mascot-clone img').forEach((el) => {
              el.src = url;
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          cloneSpritePending.delete(skinId);
        });
      cloneSpritePending.set(skinId, task);
    }
    return fallback;
  };

  const renderClones = (count) => {
    const layer = state.clonesLayer;
    if (!layer) return;
    const curKey = state.stage.current?.key || 'idle';
    const suppressed =
      count <= 0 ||
      state.quietMode ||
      document.hidden ||
      Hakiaura.isWindowSleeping?.() ||
      curKey === 'sleeping' ||
      curKey === 'error';
    const visibleCount = suppressed ? 0 : Math.min(MAX_CLONES, count);
    const extra = suppressed ? 0 : Math.max(0, count - MAX_CLONES);
    const sig = `${activeName}|${visibleCount}|${extra}`;
    if (layer.getAttribute('data-clone-sig') === sig) return;
    layer.setAttribute('data-clone-sig', sig);
    layer.replaceChildren();
    if (visibleCount <= 0) return;

    const hasCustomClones = Array.isArray(skin?.clones) && skin.clones.length > 0;
    const scale = skin?.scale || 2;
    const cloneW = hasCustomClones && skin?.cloneSize?.width ? Math.round(skin.cloneSize.width * scale) : 50;
    const cloneH = hasCustomClones && skin?.cloneSize?.height ? Math.round(skin.cloneSize.height * scale) : 46;
    layer.style.setProperty('--hakiaura-clone-w', `${cloneW}px`);
    layer.style.setProperty('--hakiaura-clone-h', `${cloneH}px`);
    layer.setAttribute('data-clone-mode', hasCustomClones ? 'loaf' : 'float');

    for (let i = 0; i < visibleCount; i += 1) {
      const src = resolveCloneSpriteSrc(activeName, skin, i);
      if (!src) continue;
      const slot = CLONE_SLOTS[i % CLONE_SLOTS.length];
      const wrap = document.createElement('span');
      wrap.className = 'hakiaura-mascot-clone';
      wrap.style.setProperty('--clone-x', `${slot.x}px`);
      wrap.style.setProperty('--clone-y', `${slot.y}px`);
      wrap.style.setProperty('--clone-delay', slot.delay);
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.draggable = false;
      wrap.appendChild(img);
      layer.appendChild(wrap);
    }
    if (extra > 0) {
      const lastSlot = CLONE_SLOTS[(visibleCount - 1) % CLONE_SLOTS.length];
      const badge = document.createElement('span');
      badge.className = 'hakiaura-mascot-clone-extra';
      badge.style.setProperty('--clone-extra-x', `${lastSlot.x - Math.round(cloneW * 0.52)}px`);
      badge.textContent = `+${extra}`;
      layer.appendChild(badge);
    }
  };

  const runEarFrameLoop = (steps) => {
    let idx = 0;
    const tick = () => {
      if (Hakiaura.destroyed || document.hidden || motionReduced()) return;
      const [l, r, ms] = steps[idx % steps.length];
      state.stage.earStateL = l;
      state.stage.earStateR = r;
      refreshEars();
      idx += 1;
      state.stage.earSeqTimers.push(setTimeout(tick, ms));
    };
    tick();
  };

  const runTailFrameLoop = (steps) => {
    let idx = 0;
    const tick = () => {
      if (Hakiaura.destroyed || document.hidden || motionReduced()) return;
      const [st, ms] = steps[idx % steps.length];
      state.stage.tailState = st;
      refreshTail();
      idx += 1;
      state.stage.tailSeqTimers.push(setTimeout(tick, ms));
    };
    tick();
  };

  const applyBaseEarPosture = (mood) => {
    clearEarSeq();
    state.stage.earMood = mood;
    if (!state.earL || !state.earR) return;

    const staticSprite = mood === 'flat' ? 'flat'
      : mood === 'droop' ? 'droop'
      : mood === 'perk' || mood === 'wiggle' ? 'perk'
      : 'normal';

    state.stage.earStateL = staticSprite;
    state.stage.earStateR = staticSprite;
    state.earL.style.transform = '';
    state.earR.style.transform = '';
    refreshEars();

    if (motionReduced() || document.hidden) return;

    if (isPixelSkin()) {
      if (mood === 'wiggle') runEarFrameLoop([['perk', 'normal', 260], ['normal', 'perk', 260]]);
      else if (mood === 'radar') runEarFrameLoop([['perk', 'normal', 540], ['normal', 'perk', 540], ['droop', 'perk', 420], ['normal', 'normal', 760]]);
      else if (mood === 'flat') runEarFrameLoop([['flat', 'flat', 140], ['droop', 'flat', 100], ['flat', 'droop', 100]]);
      return;
    }

    // Chibi: combine native 4-state ear art with silky spring micro-motion around exact root pivot
    try {
      if (mood === 'wiggle') {
        state.stage.earAnims.push(
          state.earL.animate([{ transform: 'rotate(-7deg)' }, { transform: 'rotate(5deg)' }, { transform: 'rotate(-7deg)' }], { duration: 720, iterations: Infinity, easing: 'ease-in-out' }),
          state.earR.animate([{ transform: 'rotate(5deg)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(5deg)' }], { duration: 720, iterations: Infinity, easing: 'ease-in-out' }),
        );
      } else if (mood === 'radar') {
        state.stage.earAnims.push(
          state.earL.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-7deg)' }, { transform: 'rotate(0deg)' }], { duration: 2400, iterations: Infinity, easing: 'ease-in-out' }),
          state.earR.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(7deg)' }, { transform: 'rotate(0deg)' }], { duration: 2400, iterations: Infinity, easing: 'ease-in-out', delay: 340 }),
        );
      } else if (mood === 'flat') {
        state.stage.earAnims.push(
          state.earL.animate([{ transform: 'rotate(-4deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(2deg)' }], { duration: 240, iterations: Infinity }),
          state.earR.animate([{ transform: 'rotate(4deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(5deg)' }, { transform: 'rotate(-2deg)' }], { duration: 240, iterations: Infinity }),
        );
      } else if (mood === 'perk') {
        state.stage.earAnims.push(
          state.earL.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(3deg) translateY(-1px)' }, { transform: 'rotate(0deg)' }], { duration: 1900, iterations: Infinity, easing: 'ease-in-out' }),
          state.earR.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-3deg) translateY(-1px)' }, { transform: 'rotate(0deg)' }], { duration: 1900, iterations: Infinity, easing: 'ease-in-out' }),
        );
      } else if (mood === 'droop') {
        state.stage.earAnims.push(
          state.earL.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'rotate(0deg)' }], { duration: 2800, iterations: Infinity, easing: 'ease-in-out' }),
          state.earR.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(0deg)' }], { duration: 2800, iterations: Infinity, easing: 'ease-in-out' }),
        );
      }
    } catch {}
  };

  const applyBaseTailPosture = (mood) => {
    clearTailSeq();
    state.stage.tailMood = mood;
    if (!state.tailImg) return;

    state.stage.tailState = mood;
    state.tailImg.style.transform = '';
    refreshTail();

    if (motionReduced() || document.hidden) return;

    if (isPixelSkin()) {
      if (mood === 'swish') {
        runTailFrameLoop([['swish', 300], ['idle', 260]]);
      } else if (mood === 'idle') {
        runTailFrameLoop([['idle', 1650], ['swish', 520]]);
      } else if (mood === 'bristle') {
        try {
          state.stage.tailAnims.push(
            state.tailImg.animate([
              { transform: 'translate(0px, 0px)' },
              { transform: 'translate(2px, -2px)' },
              { transform: 'translate(0px, 0px)' },
              { transform: 'translate(-2px, 0px)' },
            ], { duration: 280, iterations: Infinity, easing: 'steps(1)' }),
          );
        } catch {}
      }
      return;
    }

    // Chibi: smooth springy tail sway around tail root pivot
    try {
      if (mood === 'swish') {
        state.stage.tailAnims.push(
          state.tailImg.animate([
            { transform: 'rotate(-8deg)' },
            { transform: 'rotate(10deg)' },
            { transform: 'rotate(-8deg)' },
          ], { duration: 760, iterations: Infinity, easing: 'ease-in-out' }),
        );
      } else if (mood === 'bristle') {
        state.stage.tailAnims.push(
          state.tailImg.animate([
            { transform: 'rotate(-4deg) scale(1.03)' },
            { transform: 'rotate(5deg) scale(1.05)' },
            { transform: 'rotate(-5deg) scale(1.02)' },
            { transform: 'rotate(3deg) scale(1.04)' },
          ], { duration: 220, iterations: Infinity }),
        );
      } else if (mood === 'droop') {
        state.stage.tailAnims.push(
          state.tailImg.animate([
            { transform: 'rotate(-2deg)' },
            { transform: 'rotate(3deg)' },
            { transform: 'rotate(-2deg)' },
          ], { duration: 3200, iterations: Infinity, easing: 'ease-in-out' }),
        );
      } else {
        state.stage.tailAnims.push(
          state.tailImg.animate([
            { transform: 'rotate(-5deg)' },
            { transform: 'rotate(6deg)' },
            { transform: 'rotate(-5deg)' },
          ], { duration: 2300, iterations: Infinity, easing: 'ease-in-out' }),
        );
      }
    } catch {}
  };

  const triggerEarAction = (action) => {
    if (document.hidden || motionReduced() || !state.earL || !state.earR) return;
    const curKey = state.stage.current?.key || 'idle';
    const restoreMood = baseEarMoodFor(curKey, state.stage.pose, state.stage.variant?.id);
    clearEarSeq();
    state.stage.earMood = action;

    if (isPixelSkin()) {
      let seq = [];
      if (action === 'twitchL') seq = [['droop', 'normal', 95], ['normal', 'normal', 70], ['droop', 'normal', 85], ['normal', 'normal', 40]];
      else if (action === 'twitchR') seq = [['normal', 'droop', 95], ['normal', 'normal', 70], ['normal', 'droop', 85], ['normal', 'normal', 40]];
      else if (action === 'perk') seq = [['perk', 'perk', 360], ['normal', 'normal', 40]];
      else if (action === 'radar') seq = [['perk', 'normal', 320], ['normal', 'perk', 320], ['droop', 'perk', 280], ['perk', 'droop', 280], ['normal', 'normal', 40]];
      let acc = 0;
      for (const [l, r, ms] of seq) {
        state.stage.earSeqTimers.push(setTimeout(() => {
          if (Hakiaura.destroyed) return;
          state.stage.earStateL = l;
          state.stage.earStateR = r;
          refreshEars();
        }, acc));
        acc += ms;
      }
      state.stage.earSeqTimers.push(setTimeout(() => {
        if (!Hakiaura.destroyed) applyBaseEarPosture(restoreMood);
      }, acc + 30));
      return;
    }

    try {
      if (action === 'twitchL') {
        state.stage.earAnims.push(state.earL.animate([
          { transform: 'rotate(0deg)' },
          { transform: 'rotate(-13deg) scaleY(0.92)' },
          { transform: 'rotate(2deg) scaleY(1.02)' },
          { transform: 'rotate(-8deg) scaleY(0.95)' },
          { transform: 'rotate(0deg)' },
        ], { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }));
        state.stage.earSeqTimers.push(setTimeout(() => applyBaseEarPosture(restoreMood), 420));
      } else if (action === 'twitchR') {
        state.stage.earAnims.push(state.earR.animate([
          { transform: 'rotate(0deg)' },
          { transform: 'rotate(13deg) scaleY(0.92)' },
          { transform: 'rotate(-2deg) scaleY(1.02)' },
          { transform: 'rotate(8deg) scaleY(0.95)' },
          { transform: 'rotate(0deg)' },
        ], { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }));
        state.stage.earSeqTimers.push(setTimeout(() => applyBaseEarPosture(restoreMood), 420));
      } else if (action === 'perk') {
        state.stage.earStateL = 'perk';
        state.stage.earStateR = 'perk';
        refreshEars();
        state.stage.earAnims.push(
          state.earL.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(8deg) translateY(-1.5px)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0deg)' }], { duration: 520, easing: 'ease-out' }),
          state.earR.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-8deg) translateY(-1.5px)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(0deg)' }], { duration: 520, easing: 'ease-out' }),
        );
        state.stage.earSeqTimers.push(setTimeout(() => applyBaseEarPosture(restoreMood), 540));
      } else if (action === 'radar') {
        state.stage.earAnims.push(
          state.earL.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(-10deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0deg)' }], { duration: 1100, easing: 'ease-in-out' }),
          state.earR.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-10deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(0deg)' }], { duration: 1100, easing: 'ease-in-out' }),
        );
        state.stage.earSeqTimers.push(setTimeout(() => applyBaseEarPosture(restoreMood), 1140));
      } else {
        applyBaseEarPosture(restoreMood);
      }
    } catch {
      applyBaseEarPosture(restoreMood);
    }
  };

  const scheduleNextEarTwitch = () => {
    if (state.stage.earAutoTimer) {
      clearTimeout(state.stage.earAutoTimer);
      state.stage.earAutoTimer = null;
    }
    if (motionReduced()) return;
    const sleepMode = state.stage.pose === 'sleeping';
    const delay = sleepMode ? (6000 + Math.random() * 5000) : (3200 + Math.random() * 4000);
    state.stage.earAutoTimer = setTimeout(() => {
      state.stage.earAutoTimer = null;
      if (Hakiaura.destroyed) return;
      if (!document.hidden && !state.stage.reaction) {
        const curKey = state.stage.current?.key || 'idle';
        const mood = baseEarMoodFor(curKey, state.stage.pose, state.stage.variant?.id);
        if (mood === 'normal' || mood === 'perk' || mood === 'droop') {
          if (!sleepMode && Math.random() < 0.16) triggerEarAction('radar');
          else triggerEarAction(Math.random() < 0.5 ? 'twitchL' : 'twitchR');
        }
      }
      scheduleNextEarTwitch();
    }, delay);
  };

  /* ============================================================================
     Dual-Pipeline Head FX Engine (2x Pixel Sprites vs Smooth Vector)
     ============================================================================ */
  const stopFx = () => {
    if (state.stage.fxTimer) {
      clearInterval(state.stage.fxTimer);
      state.stage.fxTimer = null;
    }
    state.stage.fxKind = null;
    if (state.fxLayer) state.fxLayer.replaceChildren();
  };

  const snap2 = (n) => Math.round(n / 2) * 2;

  const spawnSmooth = ({ text, cls, color, startX, startY, dx, dy, duration = 1200, scaleFrom = 0.72, scaleTo = 1.04, rot = 0 }) => {
    const layer = state.fxLayer;
    if (!layer || !layer.isConnected || document.hidden || motionReduced() || state.quietMode) return;
    if (layer.childElementCount >= 10) return;
    const el = document.createElement('span');
    el.className = `hakiaura-mascot-fx-p ${cls || ''}`;
    el.textContent = text;
    if (color) el.style.color = color;
    el.style.left = `calc(50% + ${Math.round(startX)}px)`;
    el.style.top = `${Math.round(startY)}px`;
    layer.appendChild(el);
    try {
      const anim = el.animate([
        { opacity: 0, transform: `translate(-50%, 0) scale(${scaleFrom}) rotate(0deg)` },
        { opacity: 1, offset: 0.2, transform: `translate(calc(-50% + ${dx * 0.25}px), ${dy * 0.25}px) scale(${scaleTo}) rotate(${rot * 0.35}deg)` },
        { opacity: 0.92, offset: 0.72, transform: `translate(calc(-50% + ${dx * 0.8}px), ${dy * 0.8}px) scale(${scaleTo}) rotate(${rot * 0.8}deg)` },
        { opacity: 0, transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(${scaleTo * 0.86}) rotate(${rot}deg)` },
      ], { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
      anim.onfinish = () => el.remove();
      anim.oncancel = () => el.remove();
    } catch {
      setTimeout(() => el.remove(), duration);
    }
  };

  const spawnPixel = ({ sprite, colorA, colorB, startX, startY, dx, dy, duration = 1150 }) => {
    const layer = state.fxLayer;
    if (!layer || !layer.isConnected || document.hidden || motionReduced() || state.quietMode) return;
    if (layer.childElementCount >= 10) return;
    const sp = renderPixelSprite(sprite, colorA, colorB);
    if (!sp) return;
    const el = document.createElement('img');
    el.className = 'hakiaura-mascot-fx-px';
    el.src = sp.url;
    el.width = sp.w;
    el.height = sp.h;
    el.alt = '';
    el.style.left = `calc(50% + ${snap2(startX - sp.w / 2)}px)`;
    el.style.top = `${snap2(startY)}px`;
    layer.appendChild(el);
    const ddx = snap2(dx);
    const ddy = snap2(dy);
    try {
      const anim = el.animate([
        { opacity: 0, transform: 'translate(0px, 0px)' },
        { opacity: 1, offset: 0.14, transform: `translate(${snap2(ddx * 0.15)}px, ${snap2(ddy * 0.15)}px)` },
        { opacity: 1, offset: 0.78, transform: `translate(${snap2(ddx * 0.85)}px, ${snap2(ddy * 0.85)}px)` },
        { opacity: 0, transform: `translate(${ddx}px, ${ddy}px)` },
      ], { duration, easing: 'steps(7, end)', fill: 'forwards' });
      anim.onfinish = () => el.remove();
      anim.oncancel = () => el.remove();
    } catch {
      setTimeout(() => el.remove(), duration);
    }
  };

  const spawnPixelTag = ({ text, cls, startX, startY, dx, dy, duration = 1150 }) => {
    const layer = state.fxLayer;
    if (!layer || !layer.isConnected || document.hidden || motionReduced() || state.quietMode) return;
    if (layer.childElementCount >= 10) return;
    const el = document.createElement('span');
    el.className = `hakiaura-mascot-fx-p ${cls || 'is-code'}`;
    el.textContent = text;
    el.style.left = `calc(50% + ${Math.round(startX)}px)`;
    el.style.top = `${Math.round(startY)}px`;
    layer.appendChild(el);
    try {
      const anim = el.animate([
        { opacity: 0, transform: 'translate(-50%, 2px) scale(0.84)' },
        { opacity: 1, offset: 0.2, transform: `translate(calc(-50% + ${dx * 0.25}px), ${dy * 0.25}px) scale(1.02)` },
        { opacity: 0.94, offset: 0.74, transform: `translate(calc(-50% + ${dx * 0.82}px), ${dy * 0.82}px) scale(1)` },
        { opacity: 0, transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(0.9)` },
      ], { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
      anim.onfinish = () => el.remove();
      anim.oncancel = () => el.remove();
    } catch {
      setTimeout(() => el.remove(), duration);
    }
  };

  const runFxTick = (fxKind) => {
    if (!fxKind || document.hidden || motionReduced() || state.quietMode) return;
    const isPx = isPixelSkin();
    const rand = (min, max) => min + Math.random() * (max - min);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

    switch (fxKind) {
      case 'music':
        isPx
          ? spawnPixel({ sprite: 'note', colorA: pick(GEMINI_COLORS), startX: rand(-30, 30), startY: rand(12, 26), dx: rand(-12, 12), dy: -32, duration: 1350 })
          : spawnSmooth({ text: pick(['♪', '♫', '♩']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-30, 30), startY: rand(12, 28), dx: rand(-14, 14), dy: -34, duration: 1450, rot: rand(-16, 16) });
        break;
      case 'stars-soft':
        isPx
          ? spawnPixel({ sprite: pick(['star-sm', 'star-lg']), colorA: pick(GEMINI_COLORS), colorB: '#ffffff', startX: rand(-40, 40), startY: rand(16, 36), dx: rand(-10, 10), dy: -28, duration: 1450 })
          : spawnSmooth({ text: pick(['✦', '✧', '·']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-42, 42), startY: rand(16, 38), dx: rand(-10, 10), dy: -30, duration: 1500, scaleFrom: 0.55, scaleTo: 0.95 });
        break;
      case 'gemini-stars':
        for (let i = 0; i < 2; i += 1) {
          const col = pick(GEMINI_COLORS);
          isPx
            ? spawnPixel({ sprite: pick(['star-lg', 'star-sm']), colorA: col, colorB: pick(GEMINI_COLORS), startX: rand(-38, 38), startY: rand(10, 32), dx: rand(-18, 18), dy: rand(-38, -22), duration: 1080 })
            : spawnSmooth({ text: pick(['✦', '✧']), cls: 'is-star', color: col, startX: rand(-40, 40), startY: rand(12, 34), dx: rand(-18, 18), dy: rand(-40, -24), duration: 1120, rot: rand(-36, 36) });
        }
        break;
      case 'code-thought':
        isPx
          ? spawnPixelTag({ text: pick(THOUGHT_TOKENS), cls: 'is-code', startX: rand(-30, 30), startY: rand(12, 24), dx: rand(-10, 10), dy: -32, duration: 1250 })
          : spawnSmooth({ text: pick(THOUGHT_TOKENS), cls: 'is-code', startX: rand(-34, 34), startY: rand(12, 26), dx: rand(-12, 12), dy: -34, duration: 1320 });
        break;
      case 'note-pad':
        isPx
          ? spawnPixelTag({ text: pick(['TODO', 'SPEC', 'NOTE', '✦']), cls: 'is-badge', startX: rand(-28, 28), startY: rand(12, 24), dx: rand(-8, 8), dy: -28, duration: 1250 })
          : spawnSmooth({ text: pick([t('mascot.fx.notePad'), '✦ TODO', 'SPEC']), cls: 'is-badge', startX: rand(-28, 28), startY: rand(12, 24), dx: rand(-10, 10), dy: -30, duration: 1300 });
        break;
      case 'question':
        isPx
          ? spawnPixel({ sprite: 'question', colorA: pick(['#f4c85b', '#9ca8ff']), startX: rand(-26, 28), startY: rand(10, 24), dx: rand(-8, 10), dy: -28, duration: 1150 })
          : spawnSmooth({ text: pick(['?', '？', '·?']), cls: 'is-star', color: pick(['#9ca8ff', '#f4c85b']), startX: rand(-24, 32), startY: rand(12, 24), dx: rand(-10, 12), dy: -28, duration: 1180, rot: rand(-12, 12) });
        break;
      case 'radar':
        isPx
          ? spawnPixel({ sprite: pick(['star-sm', 'question']), colorA: '#72d19e', startX: rand(-34, 34), startY: 12, dx: rand(-16, 16), dy: -30, duration: 1000 })
          : spawnSmooth({ text: pick(['((✦))', '◎', '✦']), cls: 'is-star', color: '#72d19e', startX: rand(-30, 30), startY: 14, dx: rand(-12, 12), dy: -32, duration: 1100 });
        break;
      case 'terminal':
        isPx
          ? spawnPixel({ sprite: 'terminal', startX: rand(-32, 32), startY: rand(12, 26), dx: rand(-12, 12), dy: -34, duration: 1120 })
          : spawnSmooth({ text: pick(['>_ run', '$ sh', '✓ ok', 'exec']), cls: 'is-code', startX: rand(-34, 34), startY: rand(12, 28), dx: rand(-12, 12), dy: -34, duration: 1150 });
        break;
      case 'wrench':
        isPx
          ? spawnPixel({ sprite: pick(['wrench', 'star-sm']), colorA: '#f4c85b', startX: rand(-32, 32), startY: rand(12, 28), dx: rand(-14, 14), dy: -32, duration: 1100 })
          : spawnSmooth({ text: pick(['🔧', '⚙️', '✦']), cls: 'is-star', color: '#f4c85b', startX: rand(-32, 32), startY: rand(12, 28), dx: rand(-14, 14), dy: -32, duration: 1100, rot: rand(-30, 30) });
        break;
      case 'magnifier':
        isPx
          ? spawnPixel({ sprite: 'magnifier', startX: rand(-30, 30), startY: rand(12, 26), dx: rand(-12, 12), dy: -30, duration: 1180 })
          : spawnSmooth({ text: pick(['🔍', 'grep', 'read']), cls: 'is-code', startX: rand(-32, 32), startY: rand(12, 28), dx: rand(-12, 12), dy: -32, duration: 1180 });
        break;
      case 'code-rain':
        isPx
          ? spawnPixelTag({ text: pick(CODE_TOKENS), cls: 'is-code', startX: rand(-36, 36), startY: rand(14, 30), dx: rand(-12, 12), dy: -38, duration: 980 })
          : spawnSmooth({ text: pick(CODE_TOKENS), cls: 'is-code', startX: rand(-40, 40), startY: rand(14, 32), dx: rand(-14, 14), dy: -42, duration: 1020 });
        break;
      case 'token-stream':
        isPx
          ? spawnPixel({ sprite: pick(['star-sm', 'star-lg']), colorA: pick(GEMINI_COLORS), startX: rand(-36, 36), startY: rand(16, 34), dx: rand(-18, 18), dy: -38, duration: 880 })
          : spawnSmooth({ text: pick(['✦', '▪', '1', '0', '✧']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-38, 38), startY: rand(18, 36), dx: rand(-20, 20), dy: -40, duration: 900 });
        break;
      case 'spark-rush':
        isPx
          ? spawnPixel({ sprite: pick(['bolt', 'star-sm']), colorA: '#f4c85b', startX: rand(-38, 38), startY: rand(14, 32), dx: rand(-20, 20), dy: -34, duration: 760 })
          : spawnSmooth({ text: pick(['⚡', '✦', '»']), cls: 'is-star', color: pick(['#f4c85b', '#72d19e', '#9ca8ff']), startX: rand(-40, 40), startY: rand(16, 34), dx: rand(-22, 22), dy: -34, duration: 760, rot: rand(-22, 22) });
        break;
      case 'bell':
        isPx
          ? spawnPixel({ sprite: 'bell', startX: rand(-24, 24), startY: rand(10, 22), dx: rand(-8, 8), dy: -30, duration: 1120 })
          : spawnSmooth({ text: pick(['🔔', t('mascot.fx.awaitingDecision')]), cls: 'is-warn', startX: rand(-22, 22), startY: 12, dx: rand(-8, 8), dy: -30, duration: 1250 });
        break;
      case 'confetti':
        for (let i = 0; i < 2; i += 1) {
          const col = pick(GEMINI_COLORS);
          isPx
            ? spawnPixel({ sprite: pick(['star-lg', 'star-sm', 'heart']), colorA: col, colorB: '#ffffff', startX: rand(-30, 30), startY: rand(14, 28), dx: rand(-34, 34), dy: rand(-42, -20), duration: 1020 })
            : spawnSmooth({ text: pick(['✦', '★', '✧', '♦']), cls: 'is-star', color: col, startX: rand(-32, 32), startY: rand(16, 32), dx: rand(-38, 38), dy: rand(-44, -22), duration: 1080, rot: rand(-80, 80) });
        }
        break;
      case 'hearts':
        isPx
          ? spawnPixel({ sprite: 'heart', colorA: pick(['#f376b8', '#ff94cc', '#ff649c']), startX: rand(-30, 30), startY: rand(12, 28), dx: rand(-14, 14), dy: -34, duration: 1180 })
          : spawnSmooth({ text: pick(['♥', '♡']), cls: 'is-star', color: pick(['#f376b8', '#ffb3d6', '#ff6b9d']), startX: rand(-32, 32), startY: rand(14, 30), dx: rand(-16, 16), dy: -36, duration: 1200 });
        break;
      case 'fish':
        isPx
          ? spawnPixel({ sprite: pick(['fish', 'star-sm']), colorA: '#f4c85b', startX: rand(-28, 28), startY: rand(12, 26), dx: rand(-14, 14), dy: -32, duration: 1180 })
          : spawnSmooth({ text: pick(['🐟', '✦']), cls: 'is-star', color: '#f4c85b', startX: rand(-30, 30), startY: rand(14, 28), dx: rand(-18, 18), dy: -34, duration: 1180 });
        break;
      case 'fishbone':
        isPx
          ? spawnPixel({ sprite: 'fishbone', startX: rand(-24, 24), startY: rand(12, 24), dx: rand(-10, 10), dy: -30, duration: 1320 })
          : spawnSmooth({ text: pick([t('mascot.fx.hungry'), t('mascot.fx.fishLow')]), cls: 'is-warn', startX: rand(-22, 22), startY: 14, dx: rand(-8, 8), dy: -30, duration: 1350 });
        break;
      case 'battery-low':
        isPx
          ? spawnPixel({ sprite: 'battery-low', startX: rand(-24, 24), startY: rand(12, 24), dx: rand(-8, 8), dy: -28, duration: 1200 })
          : spawnSmooth({ text: pick(['🪫 LOW', t('mascot.fx.saveFish')]), cls: 'is-err', startX: rand(-24, 24), startY: 14, dx: rand(-8, 8), dy: -28, duration: 1200 });
        break;
      case 'done-badge':
        isPx
          ? spawnPixelTag({ text: pick(['OK!', 'DONE', '✦']), cls: 'is-badge', startX: rand(-16, 16), startY: 14, dx: rand(-6, 6), dy: -28, duration: 1180 })
          : spawnSmooth({ text: pick(['✨ DONE!', '✦ OK!', '✓']), cls: 'is-badge', color: '#87efc0', startX: rand(-18, 18), startY: 16, dx: rand(-8, 8), dy: -30, duration: 1250 });
        break;
      case 'shock':
        isPx
          ? spawnPixel({ sprite: pick(['bolt', 'drop', 'bang']), colorA: '#ff6f80', startX: rand(-34, 34), startY: rand(10, 26), dx: rand(-16, 16), dy: -28, duration: 840 })
          : spawnSmooth({ text: pick(['⚡', '💧', '!']), cls: 'is-star', color: pick(['#f4c85b', '#9ca8ff', '#ff7b89']), startX: rand(-36, 36), startY: rand(10, 26), dx: rand(-18, 18), dy: -28, duration: 820, rot: rand(-18, 18) });
        break;
      case 'err-tags':
        isPx
          ? spawnPixelTag({ text: pick(['ERR!', '500', 'NaN', '!?']), cls: 'is-err', startX: rand(-30, 30), startY: rand(12, 24), dx: rand(-12, 12), dy: -28, duration: 1020 })
          : spawnSmooth({ text: pick(['ERR!', '500', 'NaN', '!?']), cls: 'is-err', startX: rand(-32, 32), startY: rand(12, 26), dx: rand(-14, 14), dy: -30, duration: 1020 });
        break;
      case 'rain-cloud':
        isPx
          ? spawnPixel({ sprite: pick(['cloud', 'drop']), startX: rand(-24, 24), startY: 10, dx: rand(-6, 6), dy: 16, duration: 1100 })
          : spawnSmooth({ text: pick(['☁', '💧', '·']), cls: 'is-star', color: '#9ab6cc', startX: rand(-24, 24), startY: 10, dx: rand(-6, 6), dy: 18, duration: 1120 });
        break;
      case 'bang':
        isPx
          ? spawnPixel({ sprite: 'bang', colorA: '#f4c85b', startX: rand(-16, 16), startY: 12, dx: rand(-10, 10), dy: -30, duration: 820 })
          : spawnSmooth({ text: '❗', cls: 'is-star', color: '#f4c85b', startX: rand(-18, 18), startY: 14, dx: rand(-12, 12), dy: -32, duration: 800 });
        break;
      case 'paw':
        isPx
          ? spawnPixel({ sprite: 'paw', startX: rand(-28, 28), startY: rand(12, 26), dx: rand(-14, 14), dy: -30, duration: 960 })
          : spawnSmooth({ text: pick(['🐾', '💢', t('mascot.fx.hiss')]), cls: 'is-star', color: '#ff96c2', startX: rand(-28, 28), startY: rand(12, 26), dx: rand(-14, 14), dy: -30, duration: 960 });
        break;
      case 'zzz':
        isPx
          ? spawnPixel({ sprite: 'zzz', startX: rand(16, 28), startY: 20, dx: 16, dy: -30, duration: 1650 })
          : spawnSmooth({ text: pick(['Z', 'z', 'z']), cls: 'is-star', color: '#9cd2ff', startX: rand(16, 30), startY: 20, dx: 16, dy: -30, duration: 1750, scaleFrom: 0.65, scaleTo: 1.08 });
        break;
      case 'coffee':
        isPx
          ? spawnPixel({ sprite: 'coffee', startX: rand(-24, 24), startY: rand(12, 24), dx: rand(-8, 8), dy: -30, duration: 1450 })
          : spawnSmooth({ text: pick(['☕', '🌙', '✦']), cls: 'is-star', color: '#f4c85b', startX: rand(-24, 24), startY: 16, dx: rand(-8, 8), dy: -30, duration: 1450 });
        break;
      case 'tickle-burst':
        for (let i = 0; i < 3; i += 1) {
          isPx
            ? spawnPixel({ sprite: pick(['heart', 'star-lg', 'note']), colorA: pick(GEMINI_COLORS), colorB: '#ffffff', startX: rand(-34, 34), startY: rand(12, 30), dx: rand(-40, 40), dy: rand(-44, -18), duration: 880 })
            : spawnSmooth({ text: pick(['♥', '✦', '★', '♪']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-38, 38), startY: rand(12, 34), dx: rand(-44, 44), dy: rand(-46, -20), duration: 900, rot: rand(-70, 70) });
        }
        break;
      case 'palette':
        isPx
          ? spawnPixel({ sprite: pick(['palette', 'star-sm']), colorA: pick(GEMINI_COLORS), colorB: '#ffffff', startX: rand(-32, 32), startY: rand(10, 26), dx: rand(-16, 16), dy: -34, duration: 1120 })
          : spawnSmooth({ text: pick(['🎨', '✦', '🖌️']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-32, 32), startY: rand(12, 26), dx: rand(-16, 16), dy: -36, duration: 1150, rot: rand(-20, 20) });
        break;
      case 'compact':
        isPx
          ? spawnPixel({ sprite: 'compact', startX: rand(-24, 24), startY: rand(10, 24), dx: rand(-8, 8), dy: -28, duration: 960 })
          : spawnSmooth({ text: pick([t('mascot.fx.compacting'), '⇣ compact', '✦']), cls: 'is-badge', startX: rand(-26, 26), startY: rand(12, 24), dx: rand(-10, 10), dy: -30, duration: 1020 });
        break;
      case 'steam':
        isPx
          ? spawnPixel({ sprite: pick(['steam', 'bang']), colorA: '#ff7086', startX: rand(-28, 28), startY: rand(8, 22), dx: rand(-16, 16), dy: -34, duration: 860 })
          : spawnSmooth({ text: pick(['💢', '💨', '！']), cls: 'is-star', color: '#ff7b89', startX: rand(-28, 28), startY: rand(10, 22), dx: rand(-16, 16), dy: -36, duration: 880, rot: rand(-18, 18) });
        break;
      case 'swarm-stars':
        isPx
          ? spawnPixel({ sprite: pick(['swarm-star', 'star-sm']), colorA: pick(GEMINI_COLORS), startX: rand(-36, 36), startY: rand(10, 26), dx: rand(-18, 18), dy: -34, duration: 1080 })
          : spawnSmooth({ text: pick([t('mascot.fx.swarmDeploy'), '✧', '★']), cls: 'is-star', color: pick(GEMINI_COLORS), startX: rand(-36, 36), startY: rand(12, 26), dx: rand(-18, 18), dy: -36, duration: 1120, rot: rand(-25, 25) });
        break;
      default:
        break;
    }
  };

  const startFx = (fxKind) => {
    stopFx();
    state.stage.fxKind = fxKind || null;
    if (!fxKind || !state.fxLayer || motionReduced() || document.hidden || state.quietMode) return;

    if (fxKind === 'orbit') {
      if (isPixelSkin()) {
        const box = document.createElement('span');
        box.className = 'hakiaura-mascot-px-orbit';
        const cols = ['#f376b8', '#f4c85b', '#9ca8ff', '#72d19e'];
        cols.forEach((c, idx) => {
          const sp = renderPixelSprite('star-sm', c, '#ffffff');
          if (!sp) return;
          const st = document.createElement('img');
          st.className = 'hakiaura-mascot-px-orbit-star';
          st.src = sp.url;
          st.width = sp.w;
          st.height = sp.h;
          st.alt = '';
          st.style.animationDelay = `${-idx * 0.4}s`;
          box.appendChild(st);
        });
        state.fxLayer.appendChild(box);
      } else {
        const ring = document.createElement('span');
        ring.className = 'hakiaura-mascot-fx-orbit';
        const dot = document.createElement('span');
        dot.className = 'hakiaura-mascot-fx-orbit-dot';
        ring.appendChild(dot);
        state.fxLayer.appendChild(ring);
      }
      state.stage.fxTimer = setInterval(() => runFxTick('stars-soft'), 1050);
      return;
    }

    runFxTick(fxKind);
    let pace = 760;
    if (fxKind === 'code-rain' || fxKind === 'token-stream' || fxKind === 'spark-rush' || fxKind === 'tickle-burst') {
      pace = 400;
    } else if (fxKind === 'music' || fxKind === 'stars-soft' || fxKind === 'zzz' || fxKind === 'coffee') {
      pace = 1100;
    }
    state.stage.fxTimer = setInterval(() => runFxTick(fxKind), pace);
  };

  const inferBubbleTone = (next) => {
    const p = next?.payload;
    const key = next?.key || '';
    if (p) {
      if (p.pose === 'error' || p.pose === 'hiss' || p.pose === 'drag') return 'alert';
      if (p.pose === 'shy' || p.fx === 'hearts' || p.fx === 'tickle-burst') return 'love';
      if (p.pose === 'eating' || p.fx === 'fish' || p.fx === 'confetti' || p.fx === 'stars-soft') return 'gold';
    }
    if (key === 'cancelled' || key === 'error') return 'alert';
    if (key === 'happy') return 'gold';
    return '';
  };

  const showBubble = (text, holdMs = 1950, force = false, tone = '') => {
    const bubble = state.bubble;
    if (!bubble) return;
    if (state.stage.bubbleTimer) {
      clearTimeout(state.stage.bubbleTimer);
      state.stage.bubbleTimer = null;
    }
    if (!text || (state.quietMode && !force)) {
      bubble.classList.remove('is-show');
      return;
    }
    if (tone) bubble.setAttribute('data-tone', tone);
    else bubble.removeAttribute('data-tone');
    bubble.textContent = text;
    bubble.classList.add('is-show');
    state.stage.bubbleTimer = setTimeout(() => {
      state.stage.bubbleTimer = null;
      bubble.classList.remove('is-show');
    }, holdMs);
  };

  /* ============================================================================
     State Machine & Variant Selection (12 AGY States × 3-5 Variants)
     ============================================================================ */
  const isLateNight = () => {
    const h = new Date().getHours();
    return h >= 0 && h < 5;
  };

  const isLowQuota = () => {
    const pct = Hakiaura.latestQuotaPct;
    return typeof pct === 'number' && Number.isFinite(pct) && pct > 0 && pct < 15;
  };

  const startMoment = (stage, name, now, meta = null) => {
    const next = MOMENTS[name];
    if (!next) return;
    stage.moment = { state: next.state, priority: next.priority, until: now + next.holdMs, meta };
  };

  const takeMoment = (stage, name, now, meta = null) => {
    if (!MOMENTS[name]) return false;
    if (stage.moment !== null && now < stage.moment.until && stage.moment.priority > MOMENTS[name].priority) {
      stage.queued = { name, meta };
      return false;
    }
    startMoment(stage, name, now, meta);
    return true;
  };

  const decideStage = (stage, now, level) => {
    if (stage.moment !== null && now >= stage.moment.until) {
      stage.moment = null;
      if (stage.queued !== null) {
        startMoment(stage, stage.queued.name, now, stage.queued.meta);
        stage.queued = null;
      }
    }
    if (stage.reaction !== null) {
      return {
        key: stage.reaction.key,
        mode: stage.reaction.mode,
        priority: REACTION_PRIORITY,
        payload: stage.reaction.payload || null,
      };
    }
    if (stage.previewState) {
      return { key: stage.previewState, mode: 'loop', priority: 9 };
    }
    if (stage.sulking) {
      return { key: 'sulk', mode: 'loop', priority: 9 };
    }
    const held = stage.moment;
    const pick = held !== null && held.priority >= level.priority ? held : level;
    if (pick.state !== 'idle') {
      stage.asleep = false;
      stage.waking = false;
      stage.quietSince = now;
      return { key: pick.state, mode: 'loop', priority: pick.priority, meta: pick.meta || null };
    }
    if (stage.listeningUntil > now) {
      stage.asleep = false;
      stage.waking = false;
      return { key: 'listening', mode: 'loop', priority: 3 };
    }
    if (!stage.asleep && now - stage.quietSince >= SLEEP_AFTER_MS) {
      stage.asleep = true;
    }
    if (stage.asleep) return { key: 'sleeping', mode: 'loop', priority: 1 };
    if (stage.waking) return { key: 'waking', mode: 'once', priority: 2 };
    if (isLowQuota() && Math.random() < 0.35) {
      return { key: 'low-quota', mode: 'loop', priority: 1 };
    }
    return { key: 'idle', mode: 'loop', priority: 1 };
  };

  const pickVariantForState = (key, avoidSame = true, meta = null) => {
    const list = skin.variants?.[key] || EXTRA_VARIANTS[key] || skin.variants?.idle || [];
    if (list.length === 0) return { id: key, pose: 'idle', anim: 'breathe', fx: null };
    if (list.length === 1) return list[0];

    // Special contextual weighting
    if (key === 'happy' && meta?.longTask) {
      const grandPool = list.filter((v) => v.id === 'grand' || v.id === 'confetti' || v.id === 'fish');
      if (grandPool.length > 0) return grandPool[Math.floor(Math.random() * grandPool.length)];
    }
    if (key === 'sleeping' && isLateNight() && Math.random() < 0.45) {
      const nightVar = list.find((v) => v.id === 'late-night');
      if (nightVar) return nightVar;
    }
    if (key === 'idle' && !avoidSame && Math.random() < 0.58) {
      const calm = list.find((v) => v.id === 'breathe');
      if (calm) {
        state.stage.lastVariantByKey[key] = calm.id;
        return calm;
      }
    }

    const lastId = state.stage.lastVariantByKey[key];
    let candidate = list[Math.floor(Math.random() * list.length)];
    if (avoidSame && candidate.id === lastId) {
      const idx = list.indexOf(candidate);
      candidate = list[(idx + 1) % list.length];
    }
    state.stage.lastVariantByKey[key] = candidate.id;
    return candidate;
  };

  const applyVariant = (stateKey, variant) => {
    state.stage.variant = variant;
    state.stage.pose = variant?.pose || 'idle';
    clearBlinkSeq();
    state.stage.eyeFrame = '';
    if (state.rig) {
      state.rig.dataset.anim = motionReduced() ? 'none' : (variant?.anim || 'breathe');
    }
    if (state.root) {
      state.root.setAttribute('data-animation', stateKey);
      state.root.setAttribute('data-variant', variant?.id || stateKey);
    }
    refreshRigImages();
    applyBaseEarPosture(baseEarMoodFor(stateKey, state.stage.pose, variant?.id));
    applyBaseTailPosture(baseTailMoodFor(stateKey, state.stage.pose, variant?.id));
    startFx(variant?.fx || null);
    renderClones(state.stage.previewSubagentCount ?? state.stage.subagentCount);
    if (variant?.glance) triggerGlance();
  };

  const scheduleVariantRoll = (key) => {
    if (state.stage.variantTimer) {
      clearTimeout(state.stage.variantTimer);
      state.stage.variantTimer = null;
    }
    if (state.stage.reaction) return;
    const list = skin.variants?.[key] || EXTRA_VARIANTS[key];
    if (!Array.isArray(list) || list.length <= 1) return;

    // For idle: stay calm most of the time, run a brief 4.5-6.5s skit every 22-40s then return to calm breathe
    let delay;
    let returnToCalm = false;
    if (key === 'idle') {
      if (state.stage.variant && state.stage.variant.id !== 'breathe') {
        delay = 4800 + Math.random() * 2200;
        returnToCalm = true;
      } else {
        delay = 22000 + Math.random() * 18000;
      }
    } else if (key === 'sleeping') {
      delay = 14000 + Math.random() * 10000;
    } else {
      delay = 6500 + Math.random() * 4500;
    }

    state.stage.variantTimer = setTimeout(() => {
      state.stage.variantTimer = null;
      if (Hakiaura.destroyed || document.hidden || !state.stage.current) return;
      if (state.stage.reaction || state.stage.current.key !== key) return;
      const nextVar = returnToCalm
        ? (list.find((v) => v.id === 'breathe') || pickVariantForState(key, false))
        : pickVariantForState(key, true);
      applyVariant(key, nextVar);
      scheduleVariantRoll(key);
    }, delay);
  };

  const switchSettles = (stage, next, now) => {
    const current = stage.current;
    return (
      current === null ||
      current.mode !== 'loop' ||
      current.priority === REACTION_PRIORITY ||
      next.priority > current.priority ||
      now - current.start >= MIN_SHOW_MS
    );
  };

  const nextDecisionAt = (stage, now, waitSettle) => {
    let at = Infinity;
    if (stage.moment !== null) at = Math.min(at, stage.moment.until);
    if (waitSettle && stage.current !== null) at = Math.min(at, stage.current.start + MIN_SHOW_MS);
    if (stage.listeningUntil > now) at = Math.min(at, stage.listeningUntil);
    if (stage.current !== null && stage.current.mode === 'once' && stage.current.key === 'waking') {
      at = Math.min(at, stage.current.start + 1100);
    }
    if (!stage.asleep && stage.level?.state === 'idle' && stage.listeningUntil <= now) {
      at = Math.min(at, stage.quietSince + SLEEP_AFTER_MS);
    }
    return at;
  };

  const showStage = (next, now) => {
    if (!state.root) return;
    state.stage.current = { key: next.key, mode: next.mode, priority: next.priority, start: now };
    if (state.stage.reaction && state.stage.reaction.key === next.key) {
      state.stage.reaction.fresh = false;
    }
    const variant = next.payload || pickVariantForState(next.key, next.key !== 'idle', next.meta);
    applyVariant(next.key, variant);
    if (next.key === 'listening' || next.key === 'waiting' || next.key === 'waking') {
      triggerEarAction('perk');
    }
    if (next.payload && (next.payload.text || next.payload.id)) {
      const bubbleText = localizedReactionText(next.payload);
      if (bubbleText) showBubble(bubbleText, next.payload.holdMs || 1950, false, inferBubbleTone(next));
    } else if (next.key === 'cancelled') {
      showBubble(t('mascot.bubble.cancelled'), 1800, false, 'alert');
    } else if (next.key === 'compacting') {
      showBubble(t('mascot.bubble.compacting'), 2600, false, 'gold');
    } else if (next.key === 'drawing') {
      showBubble(t('mascot.bubble.drawing'), 2000, false, 'gold');
    } else if (next.key === 'happy' && next.meta?.longTask) {
      showBubble(t('mascot.bubble.longTaskDone'), 2400, false, 'gold');
    }
    scheduleVariantRoll(next.key);
    if (!state.root.hasAttribute('data-ready')) state.root.setAttribute('data-ready', '');
  };

  function stepMascot() {
    if (Hakiaura.destroyed || !state.root) return;
    const now = Date.now();
    if (state.stage.waking && state.stage.current?.key === 'waking' && now - state.stage.current.start >= 1100) {
      state.stage.waking = false;
    }

    const next = decideStage(state.stage, now, state.stage.level);
    const switching =
      !state.stage.current ||
      next.key !== state.stage.current.key ||
      Boolean(state.stage.reaction?.fresh);
    const settled = switchSettles(state.stage, next, now);
    if (switching && settled) showStage(next, now);

    if (state.stage.timer) {
      clearTimeout(state.stage.timer);
      state.stage.timer = null;
    }
    const at = nextDecisionAt(state.stage, now, switching && !settled);
    if (at !== Infinity) {
      state.stage.timer = setTimeout(() => {
        state.stage.timer = null;
        stepMascot();
      }, Math.max(20, at - now));
    }
  }

  /* ============================================================================
     Right-Click Context Menu & Skin / Quiet / Feed Controls
     ============================================================================ */
  const closeSkinMenu = () => {
    if (state.menu) {
      state.menu.remove();
      state.menu = null;
    }
  };

  const listSwitchableSkins = () =>
    Object.entries(Skins.skins)
      .filter(([, cfg]) => Boolean(cfg && cfg.label))
      .sort((a, b) => (a[1].order ?? 99) - (b[1].order ?? 99));

  const triggerReactionPayload = (payload, onDone = null) => {
    if (!payload) return;
    if (state.stage.reactionClearTimer) {
      clearTimeout(state.stage.reactionClearTimer);
      state.stage.reactionClearTimer = null;
    }
    const holdMs = payload.holdMs || 2000;
    state.stage.reaction = {
      key: `react-${payload.id || 'act'}`,
      mode: 'once',
      fresh: true,
      payload,
    };
    stepMascot();
    state.stage.reactionClearTimer = setTimeout(() => {
      state.stage.reactionClearTimer = null;
      if (state.stage.reaction?.payload === payload) {
        state.stage.reaction = null;
        if (typeof onDone === 'function') {
          onDone();
        } else {
          stepMascot();
        }
      }
    }, holdMs);
  };

  const applyUserScale = (nextScale, persist = true) => {
    const clamped = Math.max(0.6, Math.min(1.5, Math.round(nextScale * 20) / 20));
    state.userScale = clamped;
    if (state.root) {
      state.root.style.setProperty('--hakiaura-mascot-user-scale', String(clamped));
    }
    if (persist) writeUserScale(clamped);
  };

  /* ============================================================================
     Progressive Annoyance -> Sulk -> Headpat Coax Chain + Model Jealousy
     ============================================================================ */
  const decayAnnoyance = (now) => {
    const dtSec = Math.max(0, (now - state.stage.annoyanceAt) / 1000);
    if (dtSec > 0) {
      state.stage.annoyance = Math.max(0, state.stage.annoyance - dtSec / 18);
      state.stage.annoyanceAt = now;
    }
  };

  const clearSulkTimer = () => {
    if (state.stage.sulkTimer) {
      clearTimeout(state.stage.sulkTimer);
      state.stage.sulkTimer = null;
    }
  };

  const handleHeadpat = (fromRub = false) => {
    const now = Date.now();
    decayAnnoyance(now);
    state.stage.quietSince = now;

    // Coax out of sulking immediately with a 2-step coaxed -> forgiven chain!
    if (state.stage.sulking) {
      state.stage.sulking = false;
      state.stage.annoyance = 0;
      state.stage.petStreak = 0;
      clearSulkTimer();
      triggerReactionPayload(
        { id: 'coaxed', pose: 'shy', anim: 'shy', fx: 'hearts', holdMs: 1700 },
        () => {
          triggerReactionPayload({
            id: 'forgiven',
            pose: 'happy',
            anim: 'bounce',
            fx: 'hearts',
            holdMs: 2200,
          });
        },
      );
      return;
    }

    state.stage.annoyance = Math.max(0, state.stage.annoyance - 1.5);
    if (!fromRub) {
      state.stage.petStreak = now - state.stage.lastPetStreakAt < 4500 ? state.stage.petStreak + 1 : 1;
      state.stage.lastPetStreakAt = now;
      if (state.stage.petStreak >= 3) {
        state.stage.petStreak = 0;
        triggerReactionPayload({
          id: 'pet-streak',
          pose: 'shy',
          anim: 'shy',
          fx: 'hearts',
          holdMs: 2500,
        });
        return;
      }
    }

    const pats = skin.reactions?.headpat || [];
    if (pats.length > 0) {
      triggerReactionPayload(pats[Math.floor(Math.random() * pats.length)]);
    } else {
      triggerReactionPayload({ id: 'headpat-fallback', pose: 'happy', anim: 'shy', fx: 'hearts', holdMs: 2000 });
    }
  };

  const handleBodyPoke = () => {
    const now = Date.now();
    decayAnnoyance(now);
    state.stage.quietSince = now;

    if (state.stage.sulking) {
      triggerReactionPayload({
        id: 'sulk-recoil',
        pose: pickPose('sulk', 'shy'),
        anim: 'recoil',
        fx: 'rain-cloud',
        holdMs: 900,
      });
      return;
    }

    state.stage.annoyance += 1;
    const lv = state.stage.annoyance;
    if (lv >= 7) {
      state.stage.sulking = true;
      clearSulkTimer();
      state.stage.reaction = null;
      stepMascot();
      showBubble(t('mascot.bubble.sulk'), 3200, false, 'alert');
      state.stage.sulkTimer = setTimeout(() => {
        state.stage.sulkTimer = null;
        state.stage.sulking = false;
        state.stage.annoyance = 0;
        stepMascot();
      }, 14000);
      return;
    }
    if (lv >= 5.5) {
      triggerReactionPayload({
        id: 'redhot',
        pose: 'hiss',
        anim: 'hiss',
        fx: 'steam',
        holdMs: 2200,
      });
      return;
    }
    if (lv >= 4) {
      triggerReactionPayload({
        id: 'puffed',
        pose: pickPose('sulk', 'hiss'),
        anim: 'squish',
        fx: 'steam',
        holdMs: 2100,
      });
      return;
    }
    if (lv >= 2.5) {
      triggerReactionPayload({
        id: 'annoyed',
        pose: 'listening',
        anim: 'shake',
        fx: 'paw',
        holdMs: 1800,
      });
      return;
    }

    const list = skin.reactions?.click || [];
    if (list.length > 0) {
      let idx = Math.floor(Math.random() * list.length);
      if (list.length > 1 && idx === state.stage.lastClickIdx) {
        idx = (idx + 1) % list.length;
      }
      state.stage.lastClickIdx = idx;
      triggerReactionPayload(list[idx]);
    }
  };

  const classifyModelFamily = (label) => {
    const low = String(label || '').toLowerCase();
    if (!low) return '';
    if (/\b(claude|opus|sonnet|haiku|gpt|openai|anthropic|o1|o3|o4)\b/.test(low)) return 'rival';
    if (/\b(gemini|neon|carbon|hydrogen|helium|argon|orchestrator)\b/.test(low)) return 'gemini';
    return '';
  };

  const checkModelJealousy = (card) => {
    const btn = card?.querySelector?.('[data-testid="model-selector-trigger"]');
    const fp = btn ? Hakiaura.getModelFiberProps?.(btn) : null;
    const label = String(btn?.getAttribute?.('data-model-label') || fp?.selectedModel?.label || '').trim();
    const fam = classifyModelFamily(label);
    if (!fam) return;
    const prev = state.lastModelFamily;
    state.lastModelFamily = fam;
    if (!prev || prev === fam || state.stage.reaction || state.stage.sulking) return;

    const now = Date.now();
    if (prev === 'gemini' && fam === 'rival' && now - state.lastRivalAt >= RIVAL_COOLDOWN_MS) {
      state.lastRivalAt = now;
      const rivalName = /claude|opus|sonnet|haiku/i.test(label) ? 'Claude' : 'GPT';
      triggerReactionPayload({
        id: 'jealous',
        pose: pickPose('sulk', 'hiss'),
        anim: 'shake',
        fx: 'steam',
        vars: { rival: rivalName },
        holdMs: 3000,
      });
    } else if (prev === 'rival' && fam === 'gemini' && now - state.lastBackAt >= BACK_COOLDOWN_MS) {
      state.lastBackAt = now;
      triggerReactionPayload({
        id: 'model-back',
        pose: 'happy',
        anim: 'bounce',
        fx: 'hearts',
        holdMs: 2600,
      });
    }
  };

  const triggerFeed = () => {
    const list = skin.reactions?.feed || [];
    if (list.length === 0) return;
    const item = list[Math.floor(Math.random() * list.length)];
    triggerReactionPayload(item);
  };

  const toggleQuietMode = () => {
    state.quietMode = !state.quietMode;
    writeQuietMode(state.quietMode);
    if (state.quietMode) {
      stopFx();
      showBubble(t('mascot.bubble.quietOn'), 1800, true);
    } else {
      startFx(state.stage.variant?.fx || null);
      showBubble(t('mascot.bubble.quietOff'), 1600, true);
    }
  };

  const switchSkin = (nextName) => {
    if (!nextName || !Skins.skins[nextName] || nextName === activeName) return;
    closeSkinMenu();
    const prevRunning = state.wasRunning;
    const prevLevel = state.stage?.level || { state: 'idle', priority: 1 };
    const anchor = state.anchor;

    unmountMascot();
    activeName = nextName;
    skin = Skins.skins[activeName];
    Skins.active = activeName;
    writeStoredSkin(activeName);
    ensureSkinHydrated(activeName);
    preloadActiveSkin();

    state.wasRunning = prevRunning;
    state.stage.level = prevLevel;

    if (anchor && anchor.isConnected) {
      mountToAnchor(anchor);
      stepMascot();
      showBubble(t('mascot.bubble.skinSwitched', { name: skinLabel(activeName, skin) }), 1600, true);
    } else {
      syncMascot();
    }
  };

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MENU_ICON_SHAPES = {
    pixel: [
      ['rect', { x: '3.5', y: '3.5', width: '7', height: '7', rx: '1.6' }],
      ['rect', { x: '13.5', y: '3.5', width: '7', height: '7', rx: '1.6' }],
      ['rect', { x: '3.5', y: '13.5', width: '7', height: '7', rx: '1.6' }],
      ['rect', { x: '13.5', y: '13.5', width: '7', height: '7', rx: '1.6' }],
    ],
    chibi: [
      ['path', { d: 'M10.5 4.2C11.1 8.6 12.7 10.2 17 10.8C12.7 11.4 11.1 13 10.5 17.4C9.9 13 8.3 11.4 4 10.8C8.3 10.2 9.9 8.6 10.5 4.2Z' }],
      ['path', { d: 'M18.5 3.5V7.5M16.5 5.5H20.5' }],
      ['path', { d: 'M18 16.5V19.5M16.5 18H19.5' }],
    ],
    dice: [
      ['rect', { x: '3.5', y: '3.5', width: '17', height: '17', rx: '3.6' }],
      ['circle', { cx: '8.5', cy: '8.5', r: '1.25', fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: '12', cy: '12', r: '1.25', fill: 'currentColor', stroke: 'none' }],
      ['circle', { cx: '15.5', cy: '15.5', r: '1.25', fill: 'currentColor', stroke: 'none' }],
    ],
    fish: [
      ['path', { d: 'M3.2 12C5.8 7.2 11.2 6.4 16.2 12C11.2 17.6 5.8 16.8 3.2 12Z' }],
      ['path', { d: 'M16.2 12L20.8 7.8C20.1 10.6 20.1 13.4 20.8 16.2Z' }],
      ['path', { d: 'M10.8 9.2C10.1 10.8 10.1 13.2 10.8 14.8' }],
      ['circle', { cx: '7.5', cy: '11.3', r: '1.05', fill: 'currentColor', stroke: 'none' }],
    ],
    quiet: [
      ['path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }],
    ],
    settings: [
      ['path', { d: 'M12 3c.6 5.4 3.6 8.4 9 9-5.4.6-8.4 3.6-9 9-.6-5.4-3.6-8.4-9-9 5.4-.6 8.4-3.6 9-9Z' }],
    ],
  };

  const buildMenuIcon = (iconKey) => {
    const slot = document.createElement('span');
    slot.className = 'hakiaura-mascot-menu-icon';
    slot.setAttribute('aria-hidden', 'true');
    const shapes = iconKey ? MENU_ICON_SHAPES[iconKey] : null;
    if (shapes) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.85');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      for (const [tag, attrs] of shapes) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        svg.appendChild(el);
      }
      slot.appendChild(svg);
    } else if (iconKey) {
      slot.textContent = iconKey;
    }
    return slot;
  };

  const openSkinMenu = (clientX, clientY) => {
    closeSkinMenu();
    const entries = listSwitchableSkins();
    if (entries.length === 0) return;

    const menu = document.createElement('div');
    menu.className = 'hakiaura-mascot-menu';
    menu.setAttribute('role', 'menu');

    const title = document.createElement('div');
    title.className = 'hakiaura-mascot-menu-title';
    title.textContent = t('mascot.menu.title');
    menu.appendChild(title);

    const addAction = (iconKey, label, active, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hakiaura-mascot-menu-item${active ? ' is-active' : ''}`;
      btn.setAttribute('role', 'menuitem');

      const main = document.createElement('span');
      main.className = 'hakiaura-mascot-menu-main';
      main.appendChild(buildMenuIcon(iconKey));

      const left = document.createElement('span');
      left.className = 'hakiaura-mascot-menu-label';
      left.textContent = label;
      main.appendChild(left);

      const check = document.createElement('span');
      check.className = 'hakiaura-mascot-menu-check';
      check.textContent = active ? '✓' : '';

      btn.appendChild(main);
      btn.appendChild(check);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeSkinMenu();
        onClick();
      });
      menu.appendChild(btn);
    };

    for (const [id, cfg] of entries) {
      const iconKey = cfg.icon || (cfg.pixelated ? 'pixel' : 'chibi');
      addAction(iconKey, skinLabel(id, cfg), id === activeName, () => switchSkin(id));
    }

    const sep = document.createElement('div');
    sep.className = 'hakiaura-mascot-menu-sep';
    menu.appendChild(sep);

    addAction('dice', t('mascot.menu.randomAction'), false, () => {
      const curKey = state.stage.current?.key || 'idle';
      const nextVar = pickVariantForState(curKey, true);
      applyVariant(curKey, nextVar);
      showBubble(variantName(nextVar), 1400, true);
      scheduleVariantRoll(curKey);
    });
    addAction('fish', t('mascot.menu.feed'), false, triggerFeed);
    addAction('quiet', t('mascot.menu.quiet'), state.quietMode, toggleQuietMode);
    if (Math.abs(state.userScale - 1) >= 0.01) {
      addAction('dice', t('mascot.menu.resetScale', { pct: Math.round(state.userScale * 100) }), false, () => {
        applyUserScale(1, true);
        showBubble(t('mascot.bubble.scaleReset'), 1400, true);
      });
    }

    const sepSettings = document.createElement('div');
    sepSettings.className = 'hakiaura-mascot-menu-sep';
    menu.appendChild(sepSettings);
    addAction('settings', t('mascot.menu.settings'), false, () => {
      Hakiaura.openSettings?.();
    });

    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const x = Math.max(8, Math.min(clientX, window.innerWidth - rect.width - 10));
    const y = Math.max(8, Math.min(clientY - rect.height - 8 < 8 ? clientY : clientY - rect.height - 6, window.innerHeight - rect.height - 10));
    menu.style.left = `${Math.round(x)}px`;
    menu.style.top = `${Math.round(y)}px`;
    state.menu = menu;
  };

  /* ============================================================================
     DOM Construction & Gesture Handling (Headpat, Click, 4x Tickle/Hiss, Drag)
     ============================================================================ */
  const buildNode = () => {
    const scale = Number.isFinite(skin.scale) ? skin.scale : 2;
    const root = document.createElement('span');
    root.className = 'hakiaura-mascot';
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('data-skin', activeName);
    if (isPixelSkin()) root.setAttribute('data-pixelated', '1');

    const boxW = (skin.width || 69) * scale;
    const boxH = (skin.height || 66) * scale;
    const hitBox = skin.hitBox || { left: 14, top: 10, width: 110, height: 118 };
    root.style.setProperty('--hakiaura-mascot-scale', String(scale));
    root.style.setProperty('--hakiaura-mascot-box-w', `${boxW}px`);
    root.style.setProperty('--hakiaura-mascot-box-h', `${boxH}px`);
    root.style.setProperty('--hakiaura-mascot-right', `${skin.right ?? 10}px`);
    root.style.setProperty('--hakiaura-mascot-bottom-offset', `${skin.bottomOffset ?? -3}px`);
    root.style.setProperty('--hakiaura-mascot-hit-left', `${hitBox.left}px`);
    root.style.setProperty('--hakiaura-mascot-hit-top', `${hitBox.top}px`);
    root.style.setProperty('--hakiaura-mascot-hit-w', `${hitBox.width}px`);
    root.style.setProperty('--hakiaura-mascot-hit-h', `${hitBox.height}px`);
    root.style.setProperty('--hakiaura-mascot-user-scale', String(state.userScale));

    const clonesLayer = document.createElement('span');
    clonesLayer.className = 'hakiaura-mascot-clones';
    root.appendChild(clonesLayer);

    const fxLayer = document.createElement('span');
    fxLayer.className = 'hakiaura-mascot-fx';
    root.appendChild(fxLayer);

    const bubble = document.createElement('span');
    bubble.className = 'hakiaura-mascot-bubble';
    root.appendChild(bubble);

    const rig = document.createElement('span');
    rig.className = 'hakiaura-mascot-rig';
    rig.dataset.anim = 'breathe';

    const tailImg = document.createElement('img');
    tailImg.className = 'hakiaura-mascot-tail';
    tailImg.alt = '';
    tailImg.draggable = false;

    const earL = document.createElement('img');
    earL.className = 'hakiaura-mascot-ear hakiaura-mascot-ear-l';
    earL.alt = '';
    earL.draggable = false;

    const earR = document.createElement('img');
    earR.className = 'hakiaura-mascot-ear hakiaura-mascot-ear-r';
    earR.alt = '';
    earR.draggable = false;

    const bodyImg = document.createElement('img');
    bodyImg.className = 'hakiaura-mascot-body';
    bodyImg.alt = '';
    bodyImg.draggable = false;

    rig.appendChild(tailImg);
    rig.appendChild(bodyImg);
    rig.appendChild(earL);
    rig.appendChild(earR);
    root.appendChild(rig);

    const hit = document.createElement('span');
    hit.className = 'hakiaura-mascot-hit';
    hit.title = t('mascot.tooltip', { name: skinLabel(activeName, skin) });

    hit.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      state.stage.press = null;
      openSkinMenu(ev.clientX, ev.clientY);
    });

    hit.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      closeSkinMenu();
      state.stage.quietSince = Date.now();
      state.stage.press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, lifted: false };
      try { hit.setPointerCapture(ev.pointerId); } catch {}
    });

    hit.addEventListener('pointermove', (ev) => {
      const p = state.stage.press;
      if (p && ev.pointerId === p.id) {
        if (typeof ev.buttons === 'number' && (ev.buttons & 1) === 0) {
          endPress(ev, false);
          return;
        }
        if (p.lifted || Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 5) return;
        p.lifted = true;
        if (state.stage.reactionClearTimer) {
          clearTimeout(state.stage.reactionClearTimer);
          state.stage.reactionClearTimer = null;
        }
        const dragVar = pickVariantForState('drag', false);
        state.stage.reaction = { key: 'drag', mode: 'loop', fresh: true, payload: dragVar };
        stepMascot();
        return;
      }

      // Hover headpat gesture: gentle horizontal rubbing across top 50% (ears/head zone)
      const rect = hit.getBoundingClientRect();
      if (rect.height <= 0) return;
      const relY = (ev.clientY - rect.top) / rect.height;
      if (relY > 0.50) {
        state.stage.petAccum = 0;
        hit.classList.remove('is-petting');
        return;
      }
      hit.classList.add('is-petting');
      const now = Date.now();
      if (now - state.stage.lastPetAt > 460) state.stage.petAccum = 0;
      if (state.stage.lastPetX !== null) {
        state.stage.petAccum += Math.abs(ev.clientX - state.stage.lastPetX);
      }
      state.stage.lastPetX = ev.clientX;
      state.stage.lastPetAt = now;
      if (state.stage.petAccum > 95 && (!state.stage.reaction || state.stage.sulking)) {
        state.stage.petAccum = 0;
        handleHeadpat(true);
      }
    });

    hit.addEventListener('pointerleave', () => {
      state.stage.petAccum = 0;
      state.stage.lastPetX = null;
      hit.classList.remove('is-petting');
    });

    const endPress = (ev, allowPoke) => {
      const p = state.stage.press;
      if (!p || ev.pointerId !== p.id) return;
      const lifted = p.lifted;
      state.stage.press = null;
      try { hit.releasePointerCapture?.(ev.pointerId); } catch {}
      if (lifted) {
        state.stage.reaction = null;
        stepMascot();
        showBubble(t('mascot.bubble.landed'), 1400);
        return;
      }
      if (!allowPoke) return;
      const rect = hit.getBoundingClientRect();
      const relY = rect.height > 0 ? (p.y - rect.top) / rect.height : 0.6;
      if (relY <= 0.42) {
        handleHeadpat(false);
        return;
      }
      handleBodyPoke();
    };

    hit.addEventListener('wheel', (ev) => {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      const delta = ev.deltaY < 0 ? 0.05 : -0.05;
      applyUserScale(state.userScale + delta, true);
      showBubble(t('mascot.bubble.scale', { pct: Math.round(state.userScale * 100) }), 900, true);
    }, { passive: false });

    hit.addEventListener('pointerup', (ev) => endPress(ev, true));
    hit.addEventListener('pointercancel', (ev) => endPress(ev, false));
    hit.addEventListener('lostpointercapture', (ev) => endPress(ev, false));
    hit.addEventListener('click', (ev) => ev.stopPropagation());
    root.appendChild(hit);

    return { root, rig, tailImg, earL, earR, bodyImg, clonesLayer, fxLayer, bubble };
  };

  const mountToAnchor = (card) => {
    preloadActiveSkin();
    const built = buildNode();
    state.root = built.root;
    state.rig = built.rig;
    state.tailImg = built.tailImg;
    state.earL = built.earL;
    state.earR = built.earR;
    state.bodyImg = built.bodyImg;
    state.clonesLayer = built.clonesLayer;
    state.fxLayer = built.fxLayer;
    state.bubble = built.bubble;
    card.setAttribute('data-hakiaura-mascot-anchor', 'composer');
    card.appendChild(state.root);
    state.anchor = card;
    scheduleNextBlink();
    scheduleNextEarTwitch();
  };

  const unmountMascot = () => {
    closeSkinMenu();
    if (state.stage.timer) clearTimeout(state.stage.timer);
    if (state.stage.variantTimer) clearTimeout(state.stage.variantTimer);
    if (state.stage.reactionClearTimer) clearTimeout(state.stage.reactionClearTimer);
    if (state.stage.bubbleTimer) clearTimeout(state.stage.bubbleTimer);
    if (state.stage.blinkTimer) clearTimeout(state.stage.blinkTimer);
    if (state.stage.earAutoTimer) clearTimeout(state.stage.earAutoTimer);
    clearSulkTimer();
    clearBlinkSeq();
    clearEarSeq();
    clearTailSeq();
    stopFx();
    state.root?.remove();
    if (state.anchor) {
      state.anchor.removeAttribute('data-hakiaura-mascot-anchor');
      state.anchor.style?.removeProperty?.('--hakiaura-mascot-lift');
    }
    state.root = null;
    state.rig = null;
    state.tailImg = null;
    state.earL = null;
    state.earR = null;
    state.bodyImg = null;
    state.clonesLayer = null;
    state.fxLayer = null;
    state.bubble = null;
    state.anchor = null;
    state.stage = freshStage(Date.now());
  };

  /* ============================================================================
     AGY Desktop DOM Status Detection
     ============================================================================ */
  const hasPendingApprovalUi = (view) => {
    if (!view) return false;
    if (view.querySelector('[data-testid="approval-card"], [data-testid="ask-question-card"], [data-testid="review-changes-bar"]')) {
      return true;
    }
    // Lightweight scan of visible primary confirmation buttons near the bottom of conversation
    const buttons = view.querySelectorAll('button');
    const len = buttons.length;
    const start = Math.max(0, len - 18);
    for (let i = start; i < len; i += 1) {
      const btn = buttons[i];
      if (btn.disabled || btn.closest('[data-testid="agent-input-box"]')) continue;
      const tid = btn.getAttribute('data-testid') || '';
      if (/accept|approve|proceed|allow|confirm/i.test(tid)) return true;
      const txt = (btn.textContent || '').trim();
      if (/^(Proceed|Approve|Allow|Accept|Run command|继续|允许|批准|确认执行)$/i.test(txt)) return true;
    }
    return false;
  };

  const detectStatusFromDom = (card) => {
    const cancelBtn = card.querySelector('[data-testid="input-cancel-button"]');
    const sidebarLoading = document.querySelector('[data-testid="conversation-row-sidebar"][data-selected="true"] [data-testid="status-loading-spinner"]');
    const isRunning = Boolean(cancelBtn || sidebarLoading);

    let isThinking = false;
    let isWorking = false;
    let isWaiting = false;
    let hasError = false;

    const view = card.closest('[data-testid="conversation-view"]');
    if (view) {
      if (isRunning) {
        isThinking = Boolean(
          view.querySelector('[data-testid="thinking-collapsible-trigger"] .shimmer-active, [data-testid="thinking-collapsible-trigger"] .animate-pulse'),
        );
        if (!isThinking) {
          isWorking = Boolean(
            view.querySelector('[data-testid="tool-group-collapsible"] [data-testid="status-loading-spinner"], [data-testid="tool-group-collapsible"] .animate-spin, [data-testid="tool-group-collapsible"] .animate-pulse, [data-testid*="tool-call"] .animate-spin'),
          );
        }
      }
      isWaiting = hasPendingApprovalUi(view);
      hasError = Boolean(
        view.querySelector('[data-testid="error-banner"], [data-testid="quota-exhausted-banner"], [role="alert"].text-error'),
      );
    }

    return { isRunning, isThinking, isWorking, isWaiting, hasError };
  };

  const syncClearance = (card) => {
    const inputBox = card.closest('[data-testid="agent-input-box"]') || document.getElementById('antigravity.agentSidePanelInputBox');
    if (!inputBox) return;
    const hasPopup = Boolean(
      inputBox.querySelector('[role="listbox"], [data-radix-popper-content-wrapper]') ||
      document.querySelector('[data-testid="slash-command-menu"], [data-testid="mention-menu"]'),
    );
    if (hasPopup) {
      if (inputBox.getAttribute('data-hakiaura-mascot-tucked') !== '1') {
        inputBox.setAttribute('data-hakiaura-mascot-tucked', '1');
      }
    } else if (inputBox.hasAttribute('data-hakiaura-mascot-tucked')) {
      inputBox.removeAttribute('data-hakiaura-mascot-tucked');
    }
  };

  const resolvePrimaryComposerCard = () => {
    const cards = Array.from(document.querySelectorAll('.surface-composer-card')).filter((c) => {
      if (!c.isConnected) return false;
      if (c.closest('.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]')) {
        return false;
      }
      return true;
    });
    return cards.find((c) => c.closest('[data-testid="conversation-view"]')) || cards[0] || null;
  };

  const syncMascot = () => {
    if (Hakiaura.destroyed) return;
    if (state.hidden) {
      if (state.root) unmountMascot();
      return;
    }
    if (skin && !skin.hydrated) ensureSkinHydrated(activeName);
    const card = resolvePrimaryComposerCard();
    if (!card) {
      unmountMascot();
      return;
    }
    if ((!state.root || state.root.parentElement !== card) && Hakiaura.shouldDeferMount?.('mascot')) return;

    syncClearance(card);

    let needsStep = false;
    if (!state.root) {
      mountToAnchor(card);
      needsStep = true;
    } else if (state.root.parentElement !== card) {
      state.anchor?.removeAttribute('data-hakiaura-mascot-anchor');
      card.setAttribute('data-hakiaura-mascot-anchor', 'composer');
      card.appendChild(state.root);
      state.anchor = card;
      needsStep = true;
    }

    const domInfo = detectStatusFromDom(card);
    const ls = Hakiaura.getLsState?.();
    const lsReady = Boolean(ls && ls.connected);
    const now = Date.now();

    checkModelJealousy(card);

    const activeSubagents = lsReady ? (ls.focusedSubagents || ls.subagents || 0) : 0;
    if (activeSubagents !== state.stage.subagentCount) {
      state.stage.subagentCount = activeSubagents;
    }
    renderClones(state.stage.previewSubagentCount ?? state.stage.subagentCount);

    const isRunning = lsReady ? Boolean(ls.focusedRunning || ls.running > 0 || activeSubagents > 0 || domInfo.isRunning) : domInfo.isRunning;
    const isWaiting = lsReady ? Boolean(ls.focusedWaiting || ls.waiting || domInfo.isWaiting) : domInfo.isWaiting;
    const hasError = domInfo.hasError;

    if (!state.wasRunning && isRunning) {
      state.runStartedAt = now;
    } else if (state.wasRunning && !isRunning) {
      const elapsed = state.runStartedAt > 0 ? now - state.runStartedAt : 0;
      const wasCancelled = now - state.lastCancelClickAt < 2600;
      if (hasError) {
        takeMoment(state.stage, 'error', now);
      } else if (wasCancelled) {
        takeMoment(state.stage, 'cancelled', now);
      } else {
        takeMoment(state.stage, 'happy', now, { longTask: elapsed >= LONG_TASK_MS });
      }
      state.runStartedAt = 0;
      needsStep = true;
    }
    state.wasRunning = isRunning;

    const lsCat = lsReady ? ls.category : null;
    let nextLevel;
    if (hasError) {
      nextLevel = { state: 'error', priority: 8 };
    } else if (isWaiting || lsCat === 'asking') {
      nextLevel = { state: 'waiting', priority: 7 };
    } else if (lsCat === 'compacting') {
      nextLevel = { state: 'compacting', priority: 7 };
    } else if (lsCat === 'drawing') {
      nextLevel = { state: 'drawing', priority: 6 };
    } else if (lsCat === 'delegating' || activeSubagents > 0) {
      nextLevel = { state: 'delegating', priority: 6 };
    } else if (lsCat === 'reading' || lsCat === 'writing' || lsCat === 'running' || lsCat === 'searching') {
      nextLevel = { state: lsCat, priority: 6 };
    } else if (domInfo.isThinking) {
      nextLevel = { state: 'thinking', priority: 6 };
    } else if (domInfo.isWorking) {
      nextLevel = { state: 'working', priority: 6 };
    } else if (isRunning) {
      nextLevel = { state: 'typing', priority: 5 };
    } else {
      nextLevel = { state: 'idle', priority: 1 };
    }

    if (state.root) {
      const busyLv = lsReady && ls.running >= 3 ? '2' : lsReady && ls.running >= 2 ? '1' : '';
      if (busyLv) state.root.setAttribute('data-busy', busyLv);
      else state.root.removeAttribute('data-busy');
    }

    if (!state.stage.level || state.stage.level.state !== nextLevel.state) {
      state.stage.level = nextLevel;
      needsStep = true;
    }

    if (needsStep || !state.stage.current) stepMascot();
  };

  const handleLsEvent = (ev, snap) => {
    if (Hakiaura.destroyed || !state.root || !ev) return;
    const now = Date.now();
    if (ev.type === 'compact') {
      takeMoment(state.stage, 'compacting', now);
      stepMascot();
    } else if (ev.type === 'subagent_start') {
      triggerEarAction('perk');
      if (now - state.lastSubagentBubbleAt >= SUBAGENT_BUBBLE_COOLDOWN_MS) {
        state.lastSubagentBubbleAt = now;
        const cnt = snap?.focusedSubagents || snap?.subagents || 1;
        showBubble(cnt >= 3 ? t('mascot.bubble.swarmMany', { count: cnt }) : t('mascot.bubble.swarmOne'), 2200, false, 'gold');
      }
    } else if (ev.type === 'turn_done_big') {
      takeMoment(state.stage, 'happy', now, { longTask: true });
      stepMascot();
    } else if (ev.type === 'turn_error') {
      takeMoment(state.stage, 'error', now);
      stepMascot();
    } else if (ev.type === 'turn_canceled') {
      takeMoment(state.stage, 'cancelled', now);
      stepMascot();
    }
  };

  const handleQuotaEvent = (ev) => {
    if (Hakiaura.destroyed || !state.root || !ev) return;
    if (ev.type === 'quota_refilled') {
      triggerReactionPayload({
        id: 'quota-refilled',
        pose: 'happy',
        anim: 'cheer',
        fx: 'fish',
        holdMs: 3000,
      });
    } else if (ev.type === 'reset_soon') {
      triggerEarAction('perk');
      showBubble(t('mascot.bubble.resetSoon'), 2400, false, 'gold');
    } else if (ev.type === 'quota_mood_changed') {
      const curKey = state.stage.current?.key || 'idle';
      applyBaseEarPosture(baseEarMoodFor(curKey, state.stage.pose, state.stage.variant?.id));
      applyBaseTailPosture(baseTailMoodFor(curKey, state.stage.pose, state.stage.variant?.id));
    }
  };

  /* ============================================================================
     Global Activity, Composer Typing, Cancel Detection & Visibility Hooks
     ============================================================================ */
  const onSleepChange = (sleeping) => {
    try {
      if (sleeping) {
        closeSkinMenu();
        state.stage.press = null;
        clearBlinkSeq();
        clearEarSeq();
        clearTailSeq();
        if (state.stage.fxTimer) {
          clearInterval(state.stage.fxTimer);
          state.stage.fxTimer = null;
        }
        if (state.fxLayer) state.fxLayer.replaceChildren();
        renderClones(0);
      } else {
        if (state.stage.fxKind) startFx(state.stage.fxKind);
        renderClones(state.stage.previewSubagentCount ?? state.stage.subagentCount);
        const curKey = state.stage.current?.key || 'idle';
        applyBaseEarPosture(baseEarMoodFor(curKey, state.stage.pose, state.stage.variant?.id));
        applyBaseTailPosture(baseTailMoodFor(curKey, state.stage.pose, state.stage.variant?.id));
        scheduleNextBlink();
        scheduleNextEarTwitch();
        if (!Hakiaura.destroyed) Hakiaura.scheduleSync();
      }
    } catch {}
  };

  let lastActivityAt = 0;
  const onUserActivity = () => {
    const now = Date.now();
    if (now - lastActivityAt < 250) return;
    lastActivityAt = now;
    if (!state.stage) return;
    state.stage.quietSince = now;
    if (!state.stage.asleep) return;
    state.stage.asleep = false;
    state.stage.waking = !motionReduced();
    stepMascot();
  };

  const onGlobalPointerDown = (ev) => {
    if (state.menu && !state.menu.contains(ev.target)) closeSkinMenu();
    if (ev.target?.closest?.('[data-testid="input-cancel-button"]')) {
      state.lastCancelClickAt = Date.now();
    }
    onUserActivity();
  };

  const onGlobalKeyDown = (ev) => {
    if (ev.key === 'Escape') {
      if (state.menu) closeSkinMenu();
      if (state.wasRunning) state.lastCancelClickAt = Date.now();
    }
    onUserActivity();
  };

  const onComposerInput = (ev) => {
    if (Hakiaura.destroyed || !state.root) return;
    const target = ev.target;
    if (!target || !target.closest?.('[data-testid="agent-input-box"]')) return;
    const now = Date.now();
    state.stage.quietSince = now;
    const wasListening = state.stage.listeningUntil > now;
    state.stage.listeningUntil = now + LISTENING_HOLD_MS;
    state.stage.keyTickCount += 1;
    if (!wasListening) {
      stepMascot();
    } else if (state.stage.current?.key === 'listening' && state.stage.keyTickCount % 6 === 0) {
      triggerEarAction(Math.random() < 0.5 ? 'twitchL' : 'twitchR');
    }
  };

  const setQuietMode = (next) => {
    const val = Boolean(next);
    if (state.quietMode === val) return;
    toggleQuietMode();
  };

  const setHiddenMode = (next) => {
    const val = Boolean(next);
    if (state.hidden === val) return;
    state.hidden = val;
    writeHiddenMode(val);
    if (val) {
      unmountMascot();
    } else {
      syncMascot();
    }
  };

  Hakiaura.mascot = {
    getState: () => ({
      skin: activeName,
      quietMode: state.quietMode,
      hidden: state.hidden,
      scale: state.userScale,
      currentState: state.stage.current?.key || 'idle',
      subagents: state.stage.previewSubagentCount ?? state.stage.subagentCount,
      sulking: state.stage.sulking,
      annoyance: Number(state.stage.annoyance.toFixed(1)),
    }),
    listSkins: () => listSwitchableSkins().map(([id, cfg]) => ({
      id,
      label: skinLabel(id, cfg),
      pixelated: Boolean(cfg.pixelated),
    })),
    setSkin: (id) => switchSkin(id),
    setQuiet: (val) => setQuietMode(val),
    setHidden: (val) => setHiddenMode(val),
    setScale: (val) => applyUserScale(val, true),
    feed: () => triggerFeed(),
    previewState: (key, subagents = null) => {
      state.stage.previewState = key || null;
      state.stage.previewSubagentCount = typeof subagents === 'number' ? subagents : null;
      renderClones(state.stage.previewSubagentCount ?? state.stage.subagentCount);
      stepMascot();
    },
  };

  document.addEventListener('pointerdown', onGlobalPointerDown, { passive: true, capture: true });
  document.addEventListener('keydown', onGlobalKeyDown, { passive: true });
  document.addEventListener('input', onComposerInput, { passive: true, capture: true });
  let mascotSyncRaf = 0;
  const scheduleSyncMascot = () => {
    if (Hakiaura.destroyed || mascotSyncRaf) return;
    mascotSyncRaf = requestAnimationFrame(() => {
      mascotSyncRaf = 0;
      if (!Hakiaura.destroyed) syncMascot();
    });
  };

  const unsubscribeSleep = Hakiaura.onSleepChange(onSleepChange);
  const unsubscribeMascotSkin = Hakiaura.onMascotSkinUpdate
    ? Hakiaura.onMascotSkinUpdate((payload) => {
        if (!payload || !payload.ok || !payload.skinId) return;
        hydratingSkins.delete(payload.skinId);
        const target = Skins.skins[payload.skinId];
        if (!target) return;
        target.bodies = payload.bodies || {};
        target.parts = payload.parts || {};
        target.clones = Array.isArray(payload.clones) ? payload.clones : [];
        target.hydrated = true;
        if (payload.skinId === activeName) {
          preloadActiveSkin();
          refreshRigImages();
          renderClones(state.stage.previewSubagentCount ?? state.stage.subagentCount);
          stepMascot();
        }
      })
    : () => {};
  ensureSkinHydrated(activeName);
  const unsubscribeLsUpdate = Hakiaura.onLsUpdate ? Hakiaura.onLsUpdate(scheduleSyncMascot) : () => {};
  const unsubscribeLsEvent = Hakiaura.onLsEvent ? Hakiaura.onLsEvent(handleLsEvent) : () => {};
  const unsubscribeQuotaEvent = Hakiaura.onQuotaEvent ? Hakiaura.onQuotaEvent(handleQuotaEvent) : () => {};
  const unsubscribeLocale = I18n?.onLocaleChange?.(() => {
    if (state.menu) closeSkinMenu();
    if (state.root) {
      const hit = state.root.querySelector('.hakiaura-mascot-hit');
      if (hit) hit.title = t('mascot.tooltip', { name: skinLabel(activeName, skin) });
    }
  }) || null;
  window.addEventListener('blur', closeSkinMenu);
  Hakiaura.subscribeSync(scheduleSyncMascot);
  Hakiaura.registerCleanup(() => {
    if (mascotSyncRaf) {
      cancelAnimationFrame(mascotSyncRaf);
      mascotSyncRaf = 0;
    }
    unsubscribeLocale?.();
    Hakiaura.mascot = null;
    document.removeEventListener('pointerdown', onGlobalPointerDown, true);
    document.removeEventListener('keydown', onGlobalKeyDown);
    document.removeEventListener('input', onComposerInput, true);
    unsubscribeSleep();
    unsubscribeMascotSkin();
    unsubscribeLsUpdate();
    unsubscribeLsEvent();
    unsubscribeQuotaEvent();
    window.removeEventListener('blur', closeSkinMenu);
    document.querySelectorAll('[data-hakiaura-mascot-tucked]').forEach((el) => el.removeAttribute('data-hakiaura-mascot-tucked'));
    unmountMascot();
  });
})();
