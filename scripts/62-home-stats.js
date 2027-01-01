/*
 * Hakiaura Star-Triggered Dynamic Orbital Bayer Usage Stats Stage
 * - Hidden by default: clicking the Hero 4-point star glides the star smoothly into the
 *   center of an orbital telemetry stage (inspired by pass.omp.sh) with 4 inclined 3D
 *   orbiting satellites, real-time aim_spectrum star corona plumes, and per-card live
 *   animated 4px Bayer pixel-dust canvases driven by --hakiaura-glow = max(--near, --pick).
 * - Tabs: 01 概览 (4 orbital KPI cards + 24-week heatmap ribbon + Hakimi quip) /
 *         02 模型 (orbital model breakdown cards + overflow strip) /
 *         03 模型配额 (live 5h & weekly quota orbital cards).
 * - Strictly lazy: zero rAF loop & zero background scanning while closed.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'homeStatsCard';
  const STAGE_CLASS = 'hakiaura-home-stats';
  const SAT_LAYER_CLASS = 'hakiaura-sat-layer';
  const TUNER_CLASS = 'hakiaura-aura-tuner';

  // Approved dynamic parameters
  const ORBIT_SPEED = 1.5;
  const DUST_SPEED = 1.0;

  const DEFAULT_AURA_CFG = {
    palette: 'theme',
    cardDustPx: 2,
    cardDustOpacity: 0.56,
    cardFloorNear: 0.42,
    cardFlareBoost: 0.40,
    showOrbitRing: false,
    showSats: true,
    starParticles: true,
  };

  const getAuraCfg = () => Hakiaura.homeAura?.getResolved?.() || DEFAULT_AURA_CFG;

  const AURA_PALETTE_OVERRIDES = {
    vivid: {
      dark: [
        [72, 238, 166],
        [66, 214, 255],
        [255, 208, 92],
        [255, 132, 92],
      ],
      light: [
        [98, 72, 212],
        [22, 144, 184],
        [218, 134, 28],
        [218, 92, 68],
      ],
    },
    omp: {
      dark: [
        [255, 136, 56],
        [52, 232, 174],
        [236, 86, 224],
        [74, 128, 255],
      ],
      light: [
        [216, 102, 34],
        [28, 158, 120],
        [176, 58, 178],
        [58, 94, 208],
      ],
    },
  };

  const BAYER_8 = new Uint8Array([
     0, 32,  8, 40,  2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44,  4, 36, 14, 46,  6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
     3, 35, 11, 43,  1, 33,  9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47,  7, 39, 13, 45,  5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
  ]);

  const SAT_ORBITS = [
    { orbit: 1.36, tilt: -0.40, squash: 0.76, sway: 0.030, pace: 0.31, phase0: 0.4 },
    { orbit: 1.62, tilt:  0.34, squash: 0.66, sway: 0.035, pace: 0.23, phase0: 2.0 },
    { orbit: 1.86, tilt: -0.14, squash: 0.58, sway: 0.030, pace: 0.19, phase0: 3.6 },
    { orbit: 2.08, tilt:  0.52, squash: 0.52, sway: 0.040, pace: 0.27, phase0: 5.1 },
  ];

  const ICONS = {
    star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c.7 5.5 3.5 8.3 9 9-5.5.7-8.3 3.5-9 9-.7-5.5-3.5-8.3-9-9 5.5-.7 8.3-3.5 9-9Z"/></svg>',
    burst: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/></svg>',
    hex: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 10-12h-7l0-8Z"/></svg>',
    cache: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6"/><path d="M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6"/></svg>',
    pulse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="2.2" fill="currentColor" stroke="none"/><circle cx="10.5" cy="18" r="2.2" fill="currentColor" stroke="none"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  };

  const TUNER_SLIDER_GROUPS = [
    {
      titleKey: 'settings.aura.group.dispersal',
      items: [
        { key: 'dispersalRadius', labelKey: 'settings.aura.param.dispersalRadius', min: 2.0, max: 6.5, step: 0.1, unit: '×R' },
        { key: 'irregularity', labelKey: 'settings.aura.param.irregularity', min: 0.0, max: 1.0, step: 0.02 },
        { key: 'armSharpness', labelKey: 'settings.aura.param.armSharpness', min: 1.5, max: 8.0, step: 0.1 },
        { key: 'falloffCurve', labelKey: 'settings.aura.param.falloffCurve', min: 1.1, max: 3.4, step: 0.05 },
        { key: 'edgeNoise', labelKey: 'settings.aura.param.edgeNoise', min: 0.0, max: 1.2, step: 0.02 },
        { key: 'spiralTwist', labelKey: 'settings.aura.param.spiralTwist', min: 0.0, max: 1.8, step: 0.05 },
        { key: 'deepBg', labelKey: 'settings.aura.param.deepBg', min: 0.0, max: 0.85, step: 0.02 },
      ],
    },
    {
      titleKey: 'settings.aura.group.particles',
      items: [
        { key: 'plumeStrength', labelKey: 'settings.aura.param.plumeStrength', min: 0.2, max: 1.4, step: 0.02 },
        { key: 'dustStrength', labelKey: 'settings.aura.param.dustStrength', min: 0.2, max: 1.4, step: 0.02 },
        { key: 'dustPx', labelKey: 'settings.aura.param.dustPx', min: 1.0, max: 2.5, step: 0.25, unit: 'px' },
        { key: 'coreGlow', labelKey: 'settings.aura.param.coreGlow', min: 0.0, max: 0.45, step: 0.01 },
        { key: 'swirlSpeed', labelKey: 'settings.aura.param.swirlSpeed', min: 0.0, max: 0.40, step: 0.01 },
        { key: 'radialDrift', labelKey: 'settings.aura.param.radialDrift', min: 0.0, max: 20.0, step: 0.5 },
        { key: 'hoverGlow', labelKey: 'settings.aura.param.hoverGlow', min: 0.0, max: 0.60, step: 0.02 },
      ],
    },
    {
      titleKey: 'settings.aura.group.cardDither',
      items: [
        { key: 'cardDustPx', labelKey: 'settings.aura.param.cardDustPx', min: 2, max: 5, step: 1, unit: 'px' },
        { key: 'cardDustOpacity', labelKey: 'settings.aura.param.cardDustOpacity', min: 0.15, max: 1.0, step: 0.02 },
        { key: 'cardFloorNear', labelKey: 'settings.aura.param.cardFloorNear', min: 0.0, max: 0.75, step: 0.02 },
        { key: 'cardFlareBoost', labelKey: 'settings.aura.param.cardFlareBoost', min: 0.0, max: 1.0, step: 0.02 },
      ],
    },
  ];

  const TUNER_LAYERS = [
    { key: 'starParticles', labelKey: 'settings.aura.layer.starParticles.title' },
    { key: 'showSats', labelKey: 'settings.aura.layer.showSats.title' },
    { key: 'showOrbitRing', labelKey: 'settings.aura.layer.showOrbitRing.title' },
  ];

  const formatTunerVal = (val, step, unit = '') => {
    const num = Number(val);
    const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    return `${Number.isFinite(num) ? num.toFixed(digits) : '0'}${unit}`;
  };

  const smoothstep = (e0, e1, x) => {
    const u = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return u * u * (3 - 2 * u);
  };

  const parseRgb255 = (str, fallback) =>
    Hakiaura.color?.parseRgb255?.(str, fallback) || fallback;

  const makeFlareRgb = (rgb, isLight, boost = 0.40) => {
    const b = Math.max(0, Math.min(1, Number(boost) || 0));
    if (isLight) {
      return [
        Math.min(255, Math.round(rgb[0] + 38 * b)),
        Math.min(255, Math.round(rgb[1] + 38 * b)),
        Math.min(255, Math.round(rgb[2] + 38 * b)),
      ];
    }
    const w = 0.48 * b;
    return [
      Math.min(255, Math.round(rgb[0] * (1 - w) + 245 * w)),
      Math.min(255, Math.round(rgb[1] * (1 - w) + 245 * w)),
      Math.min(255, Math.round(rgb[2] * (1 - w) + 245 * w)),
    ];
  };

  const rgbToHex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('')}`;

  const reducedMql = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let isMotionReduced = Boolean(reducedMql?.matches);
  const onReducedMotionChange = (ev) => {
    isMotionReduced = Boolean(ev.matches);
    if (isMotionReduced) stopAnimLoop();
    else if (isOpen) startAnimLoop();
  };
  try { reducedMql?.addEventListener?.('change', onReducedMotionChange); } catch {}

  const formatQuipNum = (n) => {
    if (n >= 100) return Math.round(n).toLocaleString('en-US');
    if (n >= 10) return Number(n.toFixed(1)).toLocaleString('en-US');
    return String(Math.max(0.1, Number(n.toFixed(1))));
  };

  const formatInt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

  const formatTokens = (n) => {
    const num = Number(n) || 0;
    if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
    if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
    return String(Math.round(num));
  };

  const TOKEN_QUIPS = [
    (r) => {
      const fish = Math.max(1, Math.round(r.totalTokens / 100_000));
      const freeFish = Math.round(r.cacheReadTokens / 100_000);
      return freeFish > 0
        ? t('stats.quip.0.free', { fish: fish.toLocaleString('en-US'), freeFish: freeFish.toLocaleString('en-US') })
        : t('stats.quip.0.normal', { fish: fish.toLocaleString('en-US') });
    },
    (r) => {
      const kbs = (r.totalTokens * 2.5) / 50_000_000;
      return kbs >= 0.5
        ? t('stats.quip.1.broken', { kbs: formatQuipNum(kbs) })
        : t('stats.quip.1.worn', { pct: Math.max(1, Math.round(kbs * 100)) });
    },
    (r) => {
      const pct = r.cacheHitRate != null ? Math.round(r.cacheHitRate) : 0;
      return r.cacheReadTokens > 0
        ? t('stats.quip.2.cached', { tokens: formatTokens(r.cacheReadTokens), pct })
        : t('stats.quip.2.none');
    },
    (r) => {
      const sheets = r.totalTokens / 1200;
      const meters = sheets * 0.0001;
      const floors = meters / 3;
      return floors >= 1
        ? t('stats.quip.3.tall', { floors: formatQuipNum(floors) })
        : t('stats.quip.3.short', { cm: Math.max(1, Math.round(meters * 100)) });
    },
    (r) => {
      const mins = r.totalTokens / 220;
      const years = mins / 525_600;
      if (years >= 1) return t('stats.quip.4.years', { year: new Date().getFullYear() + Math.round(years) });
      return t('stats.quip.4.days', { days: Math.max(1, Math.round(mins / 1440)).toLocaleString('en-US') });
    },
    (r) => t('stats.quip.5', { cups: Math.max(1, Math.round(r.totalTokens / 500_000)).toLocaleString('en-US') }),
    (r) => t('stats.quip.6', { days: Math.max(1, Math.round(r.totalTokens / 2_400_000)).toLocaleString('en-US') }),
    (r) => {
      const books = r.outputTokens / 300_000;
      return books >= 1
        ? t('stats.quip.7.books', { tokens: formatTokens(r.outputTokens), books: formatQuipNum(books) })
        : t('stats.quip.7.one', { tokens: formatTokens(r.outputTokens) });
    },
    (r) => t('stats.quip.8', { tokens: formatTokens(r.messages > 0 ? Math.round(r.totalTokens / r.messages) : 0) }),
    (r) => {
      const km = (r.totalTokens * 0.0025) / 1000;
      return km >= 1
        ? t('stats.quip.9.km', { km: formatQuipNum(km) })
        : t('stats.quip.9.meters', { meters: Math.max(1, Math.round(km * 1000)) });
    },
    (r) => t('stats.quip.10', { hours: Math.max(1, Math.round(r.totalTokens / 1_440_000)).toLocaleString('en-US') }),
    (r) => t('stats.quip.11', { tokens: formatTokens(r.totalTokens), days: Math.max(1, r.activeDays || 1) }),
  ];

  let quipIdx = 0;
  let quipAnimTimer = null;
  let quipFadePending = false;

  const formatTokenQuip = (r) => {
    if (!r || !r.totalTokens || r.totalTokens <= 0) return t('stats.quip.empty');
    return (TOKEN_QUIPS[quipIdx] || TOKEN_QUIPS[0])(r);
  };

  const pickRandomNextQuip = () => {
    if (TOKEN_QUIPS.length <= 1) return;
    let next = Math.floor(Math.random() * TOKEN_QUIPS.length);
    if (next === quipIdx) next = (quipIdx + 1 + Math.floor(Math.random() * (TOKEN_QUIPS.length - 1))) % TOKEN_QUIPS.length;
    quipIdx = next;
  };

  const computeSmoothQuotaColors = (pct, poolKey) => {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const isClaude = poolKey === 'claude';
    const highStart = isClaude ? 'var(--hakiaura-quota-claude-bar-a)' : 'var(--hakiaura-quota-gemini-bar-a)';
    const highEnd = isClaude ? 'var(--hakiaura-quota-claude-bar-b)' : 'var(--hakiaura-quota-gemini-bar-b)';
    const stop60 = isClaude
      ? 'color-mix(in oklch, var(--hakiaura-quota-claude-bar-a) 55%, var(--hakiaura-warning))'
      : 'var(--hakiaura-gold)';
    const stop40 = isClaude
      ? 'color-mix(in oklch, var(--hakiaura-warning) 52%, var(--hakiaura-danger))'
      : 'var(--hakiaura-warning)';
    const stop20 = 'var(--hakiaura-danger)';
    const stop0 = 'color-mix(in oklch, var(--hakiaura-danger) 82%, var(--foreground))';

    const mix = (cA, cB, f) => {
      const pctB = Math.round(Math.max(0, Math.min(1, f)) * 100);
      if (pctB <= 0) return cA;
      if (pctB >= 100) return cB;
      return `color-mix(in oklch, ${cA} ${100 - pctB}%, ${cB} ${pctB}%)`;
    };

    if (p >= 80) return { startColor: highStart, endColor: highEnd };
    if (p >= 60) { const f = (80 - p) / 20; return { startColor: mix(highStart, stop60, f * 0.78), endColor: mix(highEnd, stop60, f) }; }
    if (p >= 40) { const f = (60 - p) / 20; return { startColor: mix(stop60, stop40, f * 0.82), endColor: mix(stop60, stop40, f) }; }
    if (p >= 20) { const f = (40 - p) / 20; return { startColor: mix(stop40, stop20, f * 0.72), endColor: mix(stop40, stop20, f) }; }
    const f = (20 - p) / 20;
    return { startColor: stop20, endColor: mix(stop20, stop0, f * 0.45) };
  };

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let isOpen = false;
  let activeTab = 'overview'; // 'overview' | 'models' | 'quota'
  let activeRange = 'all'; // 'all' | '30d' | '7d'
  let loading = false;
  let bridgeStale = false;
  let loadTimeoutId = null;
  let report = Hakiaura.getUsageStats?.() || null;

  let homeRootEl = null;
  let heroEl = null;
  let stageEl = null;
  let satLayerEl = null;
  let orbitRingEl = null;
  let hoverReadoutEl = null;
  let defaultLegendEl = null;
  let tunerOpen = false;
  let tunerEl = null;
  let tunerBtnEl = null;
  let tunerRefs = null;

  // Live animation state (active ONLY while stats stage is open)
  let animRafId = 0;
  let animTime = 0;
  let animLastNow = 0;
  let lastDustPaint = 0;
  const activeDustCards = [];
  const satStates = SAT_ORBITS.map((cfg, i) => ({
    ...cfg,
    idx: i,
    angle: cfg.phase0,
    azimuthGl: cfg.phase0,
    near: 0.25,
    repX: 0,
    repY: 0,
    el: null,
    cardEl: null,
    dc: null,
    color01: [114 / 255, 209 / 255, 158 / 255],
  }));
  const plumeAngles = new Float32Array(4);
  const plumeBoosts = new Float32Array(4);
  const plumeCols = new Float32Array(12);

  const readSchemeColors = () => {
    const rootEl = document.documentElement;
    const cs = getComputedStyle(rootEl);
    const isLight = rootEl.getAttribute('data-hakiaura-scheme') === 'light';
    const auraCfg = getAuraCfg();
    const palOverride = AURA_PALETTE_OVERRIDES[auraCfg.palette]?.[isLight ? 'light' : 'dark'] || null;
    const acc = palOverride ? palOverride[0] : parseRgb255(cs.getPropertyValue('--hakiaura-accent-bright'), isLight ? [84, 77, 150] : [114, 209, 158]);
    const cyan = palOverride ? palOverride[1] : parseRgb255(cs.getPropertyValue('--hakiaura-chart-c3'), isLight ? [46, 123, 140] : [96, 204, 216]);
    const gold = palOverride ? palOverride[2] : parseRgb255(cs.getPropertyValue('--hakiaura-gold'), isLight ? [200, 131, 50] : [235, 201, 117]);
    const coral = palOverride ? palOverride[3] : parseRgb255(cs.getPropertyValue('--hakiaura-chart-orange'), isLight ? [196, 109, 51] : [232, 150, 104]);
    const gemini = parseRgb255(cs.getPropertyValue('--hakiaura-quota-gemini-dot'), isLight ? [47, 158, 109] : [92, 224, 158]);
    const claude = parseRgb255(cs.getPropertyValue('--hakiaura-quota-claude-dot'), isLight ? [204, 100, 63] : [232, 150, 104]);
    return { isLight, acc, cyan, gold, coral, gemini, claude, palOverride };
  };

  const resolveToneRgb = (tone, fallbackRgb) => {
    if (!tone || !stageEl) return fallbackRgb;
    const probe = document.createElement('span');
    probe.setAttribute('data-hakiaura-model-tone', tone);
    probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;';
    stageEl.appendChild(probe);
    const cs = getComputedStyle(probe);
    const dotVal = cs.getPropertyValue('--hakiaura-model-dot') || cs.getPropertyValue('--hakiaura-model-ink');
    probe.remove();
    return parseRgb255(dotVal, fallbackRgb);
  };

  const iconForTone = (tone, idx) => {
    if (tone === 'neon' || tone === 'gemini') return 'star';
    if (tone === 'opus' || tone === 'sonnet' || tone === 'claude') return 'burst';
    if (tone === 'carbon') return 'hex';
    if (tone === 'hydrogen' || tone === 'haiku' || tone === 'argon') return 'bolt';
    return ['star', 'burst', 'hex', 'bolt'][idx % 4];
  };

  // Live refined Bayer pixel-dust renderer per visible card (emblem-anchored, text-zone protected)
  const drawCardDust = (dc, tNow, isLight, auraCfg = getAuraCfg()) => {
    const rect = dc.cardEl.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const dpx = Math.max(2, Math.round(auraCfg.cardDustPx || 2));
    const gw = Math.max(16, Math.ceil(rect.width / dpx));
    const gh = Math.max(12, Math.ceil(rect.height / dpx));
    if (dc.gw !== gw || dc.gh !== gh) {
      dc.gw = gw;
      dc.gh = gh;
      dc.canvas.width = gw;
      dc.canvas.height = gh;
      dc.imgData = dc.ctx.createImageData(gw, gh);
      dc.u32 = new Uint32Array(dc.imgData.data.buffer);
    }

    const floorNear = Math.max(0, Math.min(0.75, auraCfg.cardFloorNear ?? 0.42));
    const effNear = floorNear + (1 - floorNear) * dc.near;
    const glow = Math.max(effNear, dc.hover);
    const [cr, cg, cb] = dc.rgb;
    const [fr, fg, fb] = makeFlareRgb(dc.rgb, isLight, auraCfg.cardFlareBoost ?? 0.40);
    const u32 = dc.u32;
    u32.fill(0);

    const ox = dc.corner === 'tr' ? gw * 0.90 : dc.corner === 'tl' ? gw * 0.10 : gw * 0.50;
    const oy = dc.corner === 'tc' ? -gh * 0.08 : gh * 0.14;
    const reachBoost = 0.68 + 0.28 * glow;
    const rx = (dc.corner === 'tc' ? gw * 0.58 : gw * 0.54) * reachBoost;
    const ry = (dc.corner === 'tc' ? gh * 0.58 : gh * 0.62) * reachBoost;
    const driftT = tNow * DUST_SPEED * 2.4;
    const shimmerT = tNow * (1.2 + DUST_SPEED * 1.0);
    const opMul = (auraCfg.cardDustOpacity ?? 0.56) * (0.58 + 0.52 * glow);
    const hasMouse = dc.hover > 0.05 && dc.mx >= 0;
    const mgx = dc.mx / dpx;
    const mgy = dc.my / dpx;
    const slotSalt = (dc.slotIdx * 2654435761) >>> 0;

    for (let y = 0; y < gh; y += 1) {
      const dy = (y - oy) / ry;
      const dy2 = dy * dy;
      if (dy2 > 1.35) continue;
      const rowOff = y * gw;
      const topBias = Math.max(0, 1 - y / (gh * 0.42)) * 0.12;

      for (let x = 0; x < gw; x += 1) {
        const dx = (x - ox) / rx;
        const d2 = dx * dx + dy2;
        if (d2 > 1.32) continue;
        const d = Math.sqrt(d2);
        const invD = d > 0.01 ? 1 / d : 0;
        const sx = Math.floor(x - dx * invD * driftT);
        const sy = Math.floor(y - dy * invD * driftT);

        let h = Math.imul(sx + 4096, 374761393) ^ Math.imul(sy + 4096, 668265263) ^ slotSalt;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        const rnd = ((h ^ (h >>> 16)) >>> 0) / 4294967295;

        let hs = Math.imul(x + 17, 2146121005) ^ Math.imul(y + 31, 2221713035);
        hs = Math.imul(hs ^ (hs >>> 15), 2246822519);
        const rndS = ((hs ^ (hs >>> 16)) >>> 0) / 4294967295;

        const tw = 0.5 + 0.5 * Math.sin(shimmerT * (0.9 + rndS * 1.9) + rndS * 18.84);
        let density = Math.pow(Math.max(0, 1 - d + (rnd - 0.5) * 0.16), 1.85) + topBias * Math.max(0, 1 - d * 0.9);
        if (dc.corner !== 'tc') {
          const xFrac = x / gw;
          const textSide = dc.corner === 'tr' ? smoothstep(0.55, 0.25, xFrac) : smoothstep(0.45, 0.75, xFrac);
          density *= (1.0 - textSide * 0.55);
        }
        if (hasMouse) {
          const md = Math.hypot(x - mgx, y - mgy);
          const mRad = 18 * (2 / dpx);
          if (md < mRad) density += (1 - md / mRad) * 0.22 * dc.hover;
        }
        density *= (0.76 + 0.34 * tw) * (0.78 + 0.34 * glow);
        if (density <= 0.02) continue;

        const b = (BAYER_8[((y & 7) << 3) | (x & 7)] + 0.5) / 64;
        const thresh = b * 0.72 + rnd * 0.28;
        if (density <= thresh) continue;

        const alpha = Math.min(1, (0.28 + (density - thresh) * 1.38) * opMul);
        if (alpha <= 0.02) continue;

        const hot = Math.max(0, Math.min(1, (1 - d * 1.35) * (0.40 + 0.50 * glow) + (tw > 0.85 ? 0.22 : 0)));
        const r = (cr + (fr - cr) * hot) | 0;
        const g = (cg + (fg - cg) * hot) | 0;
        const bCol = (cb + (fb - cb) * hot) | 0;
        const aByte = Math.min(255, Math.max(0, (alpha * (isLight ? 156 : 205)) | 0));
        u32[rowOff + x] = (aByte << 24) | (bCol << 16) | (g << 8) | r;
      }
    }
    dc.ctx.putImageData(dc.imgData, 0, 0);
  };

  const syncOrbitalCore = () => {
    if (!isOpen || !stageEl || !homeRootEl) {
      Hakiaura.homeStageBridge?.setStatsStage?.(false, null);
      return;
    }
    const homeRect = homeRootEl.getBoundingClientRect();
    const coreSlot = stageEl.querySelector('.hakiaura-orbital-core-slot');
    if (coreSlot && homeRect.width > 920) {
      const cr = coreSlot.getBoundingClientRect();
      if (cr.width > 40 && cr.height > 40) {
        const cxCss = cr.left + cr.width * 0.5 - homeRect.left;
        const cyCss = cr.top + cr.height * 0.46 - homeRect.top;
        const radiusCss = Math.min(112, Math.max(76, Math.min(cr.width, cr.height) * 0.42));
        Hakiaura.homeStageBridge?.setStatsStage?.(true, { cxCss, cyCss, radiusCss });
        if (orbitRingEl) {
          const sr = stageEl.getBoundingClientRect();
          orbitRingEl.style.left = `${cr.left + cr.width * 0.5 - sr.left}px`;
          orbitRingEl.style.top = `${cr.top + cr.height * 0.46 - sr.top}px`;
          const ringD = Math.round(radiusCss * 2.40);
          orbitRingEl.style.width = `${ringD}px`;
          orbitRingEl.style.height = `${ringD}px`;
        }
        return;
      }
    }
    Hakiaura.homeStageBridge?.setStatsStage?.(true, null);
  };

  const animStep = (now) => {
    animRafId = 0;
    if (!isOpen || Hakiaura.destroyed || Hakiaura.isWindowSleeping?.() || document.hidden || isMotionReduced) {
      return;
    }
    const dt = animLastNow > 0 ? Math.min(0.05, Math.max(0.001, (now - animLastNow) * 0.001)) : 0.016;
    animLastNow = now;
    animTime += dt;

    const auraCfg = getAuraCfg();
    const floorNear = Math.max(0, Math.min(0.75, auraCfg.cardFloorNear ?? 0.42));
    const star = Hakiaura.homeStageBridge?.getLiveStarCss?.();
    const ptr = Hakiaura.homeStageBridge?.getLivePointerCss?.();
    const homeW = homeRootEl?.clientWidth || window.innerWidth;
    const showSats = Boolean(auraCfg.showSats && star && star.r > 20 && homeW > 920 && satLayerEl);
    const baseOmega = ((Math.PI * 2) / 24) * ORBIT_SPEED;
    const repDecay = 1 - Math.exp(-dt / 0.2);

    for (let i = 0; i < 4; i += 1) {
      const s = satStates[i];
      s.angle += dt * baseOmega;
      const swayAng = s.angle + s.sway * 1.5 * Math.sin(animTime * s.pace + i * 1.7);
      const ca = Math.cos(swayAng);
      const sa = Math.sin(swayAng);
      const ct = Math.cos(s.tilt);
      const st = Math.sin(s.tilt);
      const rad = (star?.r || 94) * s.orbit;
      const minor = 1 - s.squash;
      const ox = (ca * ct - sa * st * minor) * rad;
      const oy = (ca * st + sa * ct * minor) * rad;
      const across = sa;
      s.azimuthGl = Math.atan2(-oy, ox);

      let bx = (star?.cx || homeW * 0.5) + ox;
      let by = (star?.cy || window.innerHeight * 0.44) + oy;
      let tRepX = 0;
      let tRepY = 0;
      if (ptr && ptr.active > 0.05) {
        bx += (ptr.smoothX - ptr.w * 0.5) * 0.008 * (1 + i * 0.45);
        by += (ptr.smoothY - ptr.h * 0.5) * 0.008 * (1 + i * 0.45);
        const dx = bx - ptr.x;
        const dy = by - ptr.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 160 && dist > 0.5) {
          const push = Math.pow(1 - dist / 160, 2) * 30 * ptr.active;
          tRepX = (dx / dist) * push;
          tRepY = (dy / dist) * push;
        }
      }
      s.repX += (tRepX - s.repX) * repDecay;
      s.repY += (tRepY - s.repY) * repDecay;

      const near = smoothstep(-0.1, 0.82, across);
      s.near = near;
      const cssNear = floorNear + (1 - floorNear) * near;
      if (s.cardEl) s.cardEl.style.setProperty('--hakiaura-near', cssNear.toFixed(3));
      if (s.dc) s.dc.near = near;

      if (s.el) {
        if (showSats) {
          const sc = 1 + 0.16 * across;
          const op = 1 - smoothstep(0.05, -0.35, across) * 0.52;
          s.el.style.display = 'flex';
          s.el.style.transform = `translate3d(${(bx + s.repX).toFixed(1)}px, ${(by + s.repY).toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
          s.el.style.opacity = op.toFixed(3);
          s.el.style.zIndex = across >= 0 ? '24' : '1';
        } else {
          s.el.style.display = 'none';
        }
      }

      plumeAngles[i] = s.azimuthGl;
      // Only pass smooth card-hover boost so background 4-color plumes never flash with 3D orbit depth
      plumeBoosts[i] = s.dc?.hover || 0;
      plumeCols[i * 3] = s.color01[0];
      plumeCols[i * 3 + 1] = s.color01[1];
      plumeCols[i * 3 + 2] = s.color01[2];
    }

    Hakiaura.homeStageBridge?.setPlumeTelemetry?.(plumeAngles, plumeBoosts, plumeCols);

    // Paint per-card Bayer dust at ~30fps
    if (activeDustCards.length > 0 && now - lastDustPaint >= 30) {
      lastDustPaint = now;
      const isLight = document.documentElement.getAttribute('data-hakiaura-scheme') === 'light';
      for (let i = 0; i < activeDustCards.length; i += 1) {
        const dc = activeDustCards[i];
        dc.hover += (dc.hoverTarget - dc.hover) * 0.22;
        drawCardDust(dc, animTime, isLight, auraCfg);
      }
    }

    animRafId = requestAnimationFrame(animStep);
  };

  const startAnimLoop = () => {
    if (animRafId || !isOpen || isMotionReduced || document.hidden || Hakiaura.isWindowSleeping?.()) return;
    animLastNow = performance.now();
    lastDustPaint = 0;
    animRafId = requestAnimationFrame(animStep);
  };

  const stopAnimLoop = () => {
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
  };

  const updateStarAria = () => {
    if (!heroEl) return;
    heroEl.setAttribute('data-stats-enabled', enabled ? '1' : '0');
    heroEl.setAttribute('data-stats-open', isOpen ? '1' : '0');
  };

  const registerCardDust = (el, canvas, corner, rgb, flareRgb, slotIdx) => {
    const dc = {
      cardEl: el,
      canvas,
      ctx: canvas.getContext('2d'),
      imgData: null,
      u32: null,
      gw: 0,
      gh: 0,
      corner,
      rgb,
      flareRgb,
      slotIdx: slotIdx >= 0 ? slotIdx : activeDustCards.length + 10,
      hover: 0,
      hoverTarget: 0,
      near: slotIdx >= 0 ? 0.25 : 0.30,
      mx: -1,
      my: -1,
    };
    activeDustCards.push(dc);

    el.addEventListener('pointerenter', () => {
      dc.hoverTarget = 1;
      if (slotIdx >= 0 && satStates[slotIdx]?.el) satStates[slotIdx].el.classList.add('is-picked');
    });
    el.addEventListener('pointermove', (ev) => {
      const r = el.getBoundingClientRect();
      dc.mx = ev.clientX - r.left;
      dc.my = ev.clientY - r.top;
    });
    el.addEventListener('pointerleave', () => {
      dc.hoverTarget = 0;
      dc.mx = -1;
      dc.my = -1;
      if (slotIdx >= 0 && satStates[slotIdx]?.el) satStates[slotIdx].el.classList.remove('is-picked');
    });

    if (slotIdx >= 0 && satStates[slotIdx]) {
      satStates[slotIdx].cardEl = el;
      satStates[slotIdx].dc = dc;
    }
    if (isMotionReduced && dc.ctx) {
      requestAnimationFrame(() => drawCardDust(dc, 0, document.documentElement.getAttribute('data-hakiaura-scheme') === 'light'));
    }
    return dc;
  };

  const buildOrbitalCard = ({
    glow = 'tr',
    rgb,
    isLight,
    kicker,
    value,
    sub = '',
    icon = 'star',
    alignRight = false,
    accentVal = false,
    barPct = null,
    quotaRows = null,
    tone = '',
    poolKey = '',
    slotIdx = -1,
  }) => {
    const auraCfg = getAuraCfg();
    const colorHex = rgbToHex(rgb);
    const flareRgb = makeFlareRgb(rgb, isLight, auraCfg.cardFlareBoost ?? 0.40);
    const el = document.createElement('div');
    el.className = `hakiaura-dcard${alignRight ? ' is-align-r' : ''}`;
    el.setAttribute('data-glow', glow);
    if (tone) el.setAttribute('data-hakiaura-model-tone', tone);
    if (poolKey) el.setAttribute('data-quota-pool', poolKey);
    el.style.setProperty('--hakiaura-card-accent', colorHex);
    el.style.setProperty('--hakiaura-card-accent-rgb', rgb.join(','));
    el.style.setProperty('--hakiaura-card-flare', `rgb(${flareRgb.join(',')})`);
    el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    el.addEventListener('click', (ev) => ev.stopPropagation());

    const dustCanvas = document.createElement('canvas');
    dustCanvas.className = 'hakiaura-dcard-dust';
    dustCanvas.setAttribute('aria-hidden', 'true');
    el.appendChild(dustCanvas);

    const inner = document.createElement('div');

    const top = document.createElement('div');
    top.className = 'hakiaura-dcard-top';
    const kEl = document.createElement('div');
    kEl.className = 'hakiaura-dcard-kicker';
    kEl.textContent = kicker;
    const emb = document.createElement('div');
    emb.className = 'hakiaura-dcard-emblem';
    emb.innerHTML = ICONS[icon] || ICONS.star;
    top.append(kEl, emb);
    inner.appendChild(top);

    const valEl = document.createElement('div');
    valEl.className = `hakiaura-dcard-val${accentVal ? ' is-accent' : ''}`;
    valEl.textContent = value;
    valEl.title = value;
    inner.appendChild(valEl);

    if (sub) {
      const subEl = document.createElement('div');
      subEl.className = 'hakiaura-dcard-sub';
      subEl.textContent = sub;
      subEl.title = sub;
      inner.appendChild(subEl);
    }

    if (barPct !== null && Number.isFinite(barPct)) {
      const track = document.createElement('div');
      track.className = 'hakiaura-px-bar';
      const fill = document.createElement('div');
      fill.className = 'hakiaura-px-bar-fill';
      fill.style.width = `${Math.max(2, Math.min(100, Math.round(barPct)))}%`;
      if (poolKey) {
        const { startColor, endColor } = computeSmoothQuotaColors(barPct, poolKey);
        fill.style.setProperty('--quota-bar-start', startColor);
        fill.style.setProperty('--quota-bar-end', endColor);
      }
      track.appendChild(fill);
      inner.appendChild(track);
    }

    if (Array.isArray(quotaRows) && quotaRows.length > 0) {
      const qWrap = document.createElement('div');
      qWrap.className = 'hakiaura-dcard-quota-rows';
      for (const qr of quotaRows) {
        const row = document.createElement('div');
        const meta = document.createElement('div');
        meta.className = 'hakiaura-dcard-quota-meta';
        const l = document.createElement('span');
        l.textContent = qr.label;
        const r = document.createElement('span');
        r.textContent = qr.rightText;
        meta.append(l, r);

        const track = document.createElement('div');
        track.className = 'hakiaura-px-bar';
        track.style.marginTop = '4px';
        const fill = document.createElement('div');
        fill.className = 'hakiaura-px-bar-fill';
        fill.style.width = `${Math.max(0, Math.min(100, qr.pct))}%`;
        const { startColor, endColor } = computeSmoothQuotaColors(qr.pct, qr.poolKey);
        fill.style.setProperty('--quota-bar-start', startColor);
        fill.style.setProperty('--quota-bar-end', endColor);
        track.appendChild(fill);

        row.append(meta, track);
        qWrap.appendChild(row);
      }
      inner.appendChild(qWrap);
    }

    el.appendChild(inner);
    registerCardDust(el, dustCanvas, glow, rgb, flareRgb, slotIdx);
    return el;
  };

  const rebuildSatellites = (specs) => {
    if (!satLayerEl) return;
    satLayerEl.replaceChildren();
    for (let i = 0; i < 4; i += 1) {
      const sp = specs[i] || specs[i % Math.max(1, specs.length)];
      const s = satStates[i];
      s.cardEl = null;
      s.dc = null;
      if (!sp) {
        s.el = null;
        continue;
      }
      const rgb = sp.rgb;
      s.color01 = [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
      const node = document.createElement('div');
      node.className = 'hakiaura-sat-node';
      node.style.setProperty('--hakiaura-sat-color', rgbToHex(rgb));
      node.style.setProperty('--hakiaura-sat-rgb', rgb.join(','));
      node.innerHTML = ICONS[sp.icon || 'star'] || ICONS.star;
      satLayerEl.appendChild(node);
      s.el = node;
    }
  };

  const buildHeatmapRibbon = (r, colors) => {
    const auraCfg = getAuraCfg();
    const rgb = colors.acc;
    const flareRgb = makeFlareRgb(rgb, colors.isLight, auraCfg.cardFlareBoost ?? 0.40);
    const wrap = document.createElement('div');
    wrap.className = 'hakiaura-dcard hakiaura-heat-ribbon';
    wrap.setAttribute('data-glow', 'tc');
    wrap.style.setProperty('--hakiaura-card-accent', rgbToHex(rgb));
    wrap.style.setProperty('--hakiaura-card-accent-rgb', rgb.join(','));
    wrap.style.setProperty('--hakiaura-card-flare', `rgb(${flareRgb.join(',')})`);
    wrap.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    wrap.addEventListener('click', (ev) => ev.stopPropagation());

    const dustCanvas = document.createElement('canvas');
    dustCanvas.className = 'hakiaura-dcard-dust';
    dustCanvas.setAttribute('aria-hidden', 'true');
    wrap.appendChild(dustCanvas);

    const inner = document.createElement('div');

    const heatmap = report?.heatmap;
    if (heatmap && Array.isArray(heatmap.cells) && heatmap.cells.length > 0) {
      const heatWrap = document.createElement('div');
      heatWrap.className = 'hakiaura-stats-heatmap';
      const frag = document.createDocumentFragment();
      for (let i = 0; i < heatmap.cells.length; i += 1) {
        const c = heatmap.cells[i];
        const cell = document.createElement('span');
        cell.className = 'hakiaura-stats-heat-cell';
        cell.setAttribute('data-level', String(c.level || 0));
        if (c.future) cell.setAttribute('data-future', '1');
        const tip = c.future
          ? c.date
          : c.total > 0
            ? (c.sessions > 0
              ? t('stats.heatmap.tip', { date: c.date, tokens: formatTokens(c.total), sessions: c.sessions })
              : c.calls > 0
                ? t('stats.heatmap.tipCalls', { date: c.date, tokens: formatTokens(c.total), calls: formatInt(c.calls) })
                : `${c.date} · ${formatTokens(c.total)} Tokens`)
            : t('stats.heatmap.tipEmpty', { date: c.date });
        cell.title = tip;
        if (!c.future) {
          cell.addEventListener('pointerenter', () => {
            if (hoverReadoutEl && defaultLegendEl) {
              hoverReadoutEl.textContent = tip;
              hoverReadoutEl.hidden = false;
              defaultLegendEl.hidden = true;
            }
          });
        }
        frag.appendChild(cell);
      }
      heatWrap.addEventListener('pointerleave', () => {
        if (hoverReadoutEl && defaultLegendEl) {
          hoverReadoutEl.hidden = true;
          defaultLegendEl.hidden = false;
        }
      });
      heatWrap.appendChild(frag);
      inner.appendChild(heatWrap);
    }

    const foot = document.createElement('div');
    foot.className = 'hakiaura-stats-footer';

    const analogy = document.createElement('button');
    analogy.type = 'button';
    analogy.className = `hakiaura-stats-analogy${quipFadePending ? ' is-entering' : ''}`;
    quipFadePending = false;
    const textSpan = document.createElement('span');
    textSpan.className = 'hakiaura-stats-analogy-text';
    textSpan.textContent = formatTokenQuip(r);
    analogy.appendChild(textSpan);
    analogy.title = t('stats.analogy.title');
    analogy.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (quipAnimTimer !== null) {
        clearTimeout(quipAnimTimer);
        quipAnimTimer = null;
      }
      analogy.classList.remove('is-entering');
      analogy.classList.add('is-leaving');
      quipAnimTimer = setTimeout(() => {
        quipAnimTimer = null;
        pickRandomNextQuip();
        textSpan.textContent = formatTokenQuip(r);
        analogy.classList.remove('is-leaving');
        void analogy.offsetWidth;
        analogy.classList.add('is-entering');
      }, 135);
    });

    const rightMeta = document.createElement('div');
    rightMeta.className = 'hakiaura-stats-footer-right';

    const readout = document.createElement('span');
    readout.className = 'hakiaura-stats-hover-readout';
    readout.hidden = true;
    hoverReadoutEl = readout;

    const legend = document.createElement('div');
    legend.className = 'hakiaura-stats-legend';
    if (report?.pendingBackfill > 0) {
      const bf = document.createElement('span');
      bf.className = 'hakiaura-stats-backfill';
      bf.textContent = t('stats.backfill');
      legend.appendChild(bf);
    }
    const less = document.createElement('span');
    less.textContent = t('stats.legend.less');
    legend.appendChild(less);
    for (let lv = 0; lv <= 4; lv += 1) {
      const sw = document.createElement('span');
      sw.className = 'hakiaura-stats-heat-cell is-legend';
      sw.setAttribute('data-level', String(lv));
      legend.appendChild(sw);
    }
    const more = document.createElement('span');
    more.textContent = t('stats.legend.more');
    legend.appendChild(more);
    defaultLegendEl = legend;

    rightMeta.append(readout, legend);
    foot.append(analogy, rightMeta);
    inner.appendChild(foot);
    wrap.appendChild(inner);
    registerCardDust(wrap, dustCanvas, 'tc', rgb, flareRgb, -1);
    return wrap;
  };

  const renderOrbitalGrid = (bodyEl, cardConfigs, captionText) => {
    rebuildSatellites(cardConfigs);

    const row = document.createElement('div');
    row.className = 'hakiaura-orbital-row';
    const colL = document.createElement('div');
    colL.className = 'hakiaura-orbital-col';
    const colC = document.createElement('div');
    colC.className = 'hakiaura-orbital-core-slot';
    const cap = document.createElement('span');
    cap.className = 'hakiaura-orbital-core-caption';
    cap.textContent = captionText;
    colC.appendChild(cap);
    const colR = document.createElement('div');
    colR.className = 'hakiaura-orbital-col';

    cardConfigs.forEach((cfg, idx) => {
      const isLeft = idx < 2;
      const card = buildOrbitalCard({
        ...cfg,
        glow: isLeft ? 'tr' : 'tl',
        alignRight: isLeft,
        slotIdx: idx,
      });
      if (isLeft) colL.appendChild(card);
      else colR.appendChild(card);
    });

    row.append(colL, colC, colR);
    bodyEl.appendChild(row);
  };

  const renderOverviewTab = (bodyEl, colors) => {
    const r = report?.ranges?.[activeRange] || null;
    if (!r) {
      rebuildSatellites([{ rgb: colors.acc, icon: 'star' }, { rgb: colors.cyan, icon: 'cache' }, { rgb: colors.gold, icon: 'hex' }, { rgb: colors.coral, icon: 'pulse' }]);
      const empty = document.createElement('div');
      empty.className = 'hakiaura-stats-empty';
      empty.textContent = bridgeStale
        ? t('stats.empty.bridgeStale')
        : loading
          ? t('stats.empty.loading')
          : t('stats.empty.none');
      bodyEl.appendChild(empty);
      return;
    }

    const tokenSub = r.totalTokens > 0
      ? t('stats.kpi.tokensSub', { mainPct: r.mainPct, subPct: r.subagentPct })
      : t('stats.kpi.tokensSub.none');
    const cacheVal = r.cacheHitRate != null ? `${r.cacheHitRate.toFixed(1)}%` : '—';
    const cacheSub = r.cacheReadTokens > 0 ? t('stats.kpi.cacheSub', { tokens: formatTokens(r.cacheReadTokens) }) : '';
    const topName = r.topModel?.name || '—';
    const topTone = r.topModel?.tone || '';
    const topShare = r.models?.[0]?.sharePct || 0;
    const topSub = topShare ? t('stats.kpi.topSub', { pct: topShare }) : '';
    const topRgb = colors.palOverride
      ? colors.gold
      : (topTone ? resolveToneRgb(topTone, colors.gold) : colors.gold);

    const daysRange = activeRange === '7d' ? 7 : activeRange === '30d' ? 30 : Math.max(30, r.activeDays || 30);
    const daysPct = Math.min(100, Math.round(((r.activeDays || 0) / daysRange) * 100));
    const sessDetail = `${t('stats.kpi.messages')} ${formatInt(r.messages)} · ${t('stats.kpi.activeDays')} ${formatInt(r.activeDays)}`;

    const cards = [
      {
        kicker: t('stats.kpi.tokens'),
        value: formatTokens(r.totalTokens),
        sub: tokenSub,
        rgb: colors.acc,
        isLight: colors.isLight,
        icon: 'star',
        barPct: r.totalTokens > 0 ? Math.max(12, r.mainPct || 80) : 0,
      },
      {
        kicker: t('stats.kpi.cacheHit'),
        value: cacheVal,
        sub: cacheSub,
        rgb: colors.cyan,
        isLight: colors.isLight,
        icon: 'cache',
        barPct: r.cacheHitRate != null ? r.cacheHitRate : 0,
      },
      {
        kicker: t('stats.kpi.topModel'),
        value: topName,
        sub: topSub,
        rgb: topRgb,
        isLight: colors.isLight,
        icon: iconForTone(topTone, 2),
        tone: topTone,
        accentVal: true,
        barPct: topShare,
      },
      {
        kicker: t('stats.kpi.sessions'),
        value: formatInt(r.sessions),
        sub: sessDetail,
        rgb: colors.coral,
        isLight: colors.isLight,
        icon: 'pulse',
        barPct: daysPct,
      },
    ];

    renderOrbitalGrid(bodyEl, cards, `✦ ${t('stats.tab.overview')}`);
    bodyEl.appendChild(buildHeatmapRibbon(r, colors));
  };

  const renderModelsTab = (bodyEl, colors) => {
    const r = report?.ranges?.[activeRange] || null;
    const models = r?.models || [];
    if (models.length === 0) {
      rebuildSatellites([{ rgb: colors.acc, icon: 'star' }, { rgb: colors.coral, icon: 'burst' }, { rgb: colors.gold, icon: 'hex' }, { rgb: colors.cyan, icon: 'bolt' }]);
      const empty = document.createElement('div');
      empty.className = 'hakiaura-stats-empty';
      empty.textContent = loading ? t('stats.models.emptyLoading') : t('stats.models.empty');
      bodyEl.appendChild(empty);
      return;
    }

    const fallbackRgbs = [colors.acc, colors.coral, colors.gold, colors.cyan];
    const top4 = models.slice(0, 4).map((m, idx) => {
      const rgb = resolveToneRgb(m.tone, fallbackRgbs[idx % 4]);
      const parts = [formatTokens(m.total), `${m.sharePct}%`];
      if (m.cacheHitRate != null) parts.push(t('stats.models.cacheHit', { pct: m.cacheHitRate.toFixed(1) }));
      parts.push(t('stats.models.calls', { count: formatInt(m.calls) }));
      return {
        kicker: `${t('stats.models.input', { tokens: formatTokens(m.input) })} · ${t('stats.models.output', { tokens: formatTokens(m.output) })}`,
        value: m.name,
        sub: parts.join(' · '),
        rgb,
        isLight: colors.isLight,
        icon: iconForTone(m.tone, idx),
        tone: m.tone || '',
        accentVal: true,
        barPct: m.sharePct,
      };
    });

    renderOrbitalGrid(bodyEl, top4, `✦ ${t('stats.tab.models')}`);

    const overflowCount = Math.max(0, models.length - 4);
    if (overflowCount > 0) {
      const strip = document.createElement('div');
      strip.className = 'hakiaura-dcard hakiaura-stats-overflow-strip';
      strip.setAttribute('data-glow', 'tc');
      const flareRgb = makeFlareRgb(colors.acc, colors.isLight, getAuraCfg().cardFlareBoost ?? 0.40);
      strip.style.setProperty('--hakiaura-card-accent', rgbToHex(colors.acc));
      strip.style.setProperty('--hakiaura-card-accent-rgb', colors.acc.join(','));
      strip.style.setProperty('--hakiaura-card-flare', `rgb(${flareRgb.join(',')})`);
      strip.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      strip.addEventListener('click', (ev) => ev.stopPropagation());

      const dustCanvas = document.createElement('canvas');
      dustCanvas.className = 'hakiaura-dcard-dust';
      dustCanvas.setAttribute('aria-hidden', 'true');
      strip.appendChild(dustCanvas);

      const inner = document.createElement('div');
      const grid = document.createElement('div');
      grid.className = `hakiaura-stats-overflow-grid${overflowCount === 1 ? ' is-single' : ''}`;

      for (let i = 4; i < models.length; i += 1) {
        const m = models[i];
        const rgb = resolveToneRgb(m.tone, fallbackRgbs[i % 4]);
        const item = document.createElement('div');
        item.className = 'hakiaura-stats-overflow-item';
        item.setAttribute('data-hakiaura-model-tone', m.tone || 'default');
        item.style.setProperty('--hakiaura-item-accent', rgbToHex(rgb));
        item.style.setProperty('--hakiaura-item-accent-rgb', rgb.join(','));

        const head = document.createElement('div');
        head.className = 'hakiaura-stats-overflow-head';

        const name = document.createElement('span');
        name.className = 'hakiaura-stats-overflow-name';
        name.title = m.name;
        const dot = document.createElement('span');
        dot.className = 'hakiaura-stats-model-dot';
        const nm = document.createElement('span');
        nm.className = 'hakiaura-stats-overflow-name-text';
        nm.textContent = m.name;
        name.append(dot, nm);

        const stat = document.createElement('span');
        stat.className = 'hakiaura-stats-overflow-stat';
        const tok = document.createElement('span');
        tok.className = 'hakiaura-stats-overflow-tok';
        tok.textContent = formatTokens(m.total);
        const share = document.createElement('span');
        share.className = 'hakiaura-stats-overflow-share';
        share.textContent = `${m.sharePct}%`;
        stat.append(tok, share);

        head.append(name, stat);

        const track = document.createElement('div');
        track.className = 'hakiaura-px-bar is-mini';
        const fill = document.createElement('div');
        fill.className = 'hakiaura-px-bar-fill';
        fill.style.width = `${Math.max(3, Math.min(100, Math.round(m.sharePct)))}%`;
        track.appendChild(fill);

        const meta = document.createElement('div');
        meta.className = 'hakiaura-stats-overflow-meta';
        const io = document.createElement('span');
        io.textContent = `${t('stats.models.input', { tokens: formatTokens(m.input) })} · ${t('stats.models.output', { tokens: formatTokens(m.output) })}`;
        const detail = document.createElement('span');
        const detailParts = [];
        if (m.cacheHitRate != null) detailParts.push(t('stats.models.cacheHit', { pct: m.cacheHitRate.toFixed(1) }));
        detailParts.push(t('stats.models.calls', { count: formatInt(m.calls) }));
        detail.textContent = detailParts.join(' · ');
        meta.append(io, detail);

        item.append(head, track, meta);
        grid.appendChild(item);
      }

      const foot = document.createElement('div');
      foot.className = 'hakiaura-stats-footer hakiaura-stats-overflow-foot';
      const footLabel = document.createElement('span');
      footLabel.className = 'hakiaura-stats-overflow-foot-label';
      footLabel.textContent = `✦ ${t('stats.models.moreLabel', { count: overflowCount })}`;
      const footNote = document.createElement('span');
      footNote.className = 'hakiaura-stats-overflow-foot-note';
      footNote.textContent = t('stats.models.note', { count: models.length, tokens: formatTokens(r.totalTokens) });
      foot.append(footLabel, footNote);

      inner.append(grid, foot);
      strip.appendChild(inner);
      registerCardDust(strip, dustCanvas, 'tc', colors.acc, flareRgb, -1);
      bodyEl.appendChild(strip);
    } else {
      const note = document.createElement('div');
      note.className = 'hakiaura-stats-stage-note';
      note.textContent = t('stats.models.note', { count: models.length, tokens: formatTokens(r.totalTokens) });
      bodyEl.appendChild(note);
    }
  };

  const renderQuotaTab = (bodyEl, colors) => {
    const snap = Hakiaura.readQuotaSnapshot?.() || null;
    const groups = snap?.groups || [];
    if (groups.length === 0) {
      rebuildSatellites([{ rgb: colors.gemini, icon: 'star' }, { rgb: colors.cyan, icon: 'hex' }, { rgb: colors.claude, icon: 'burst' }, { rgb: colors.gold, icon: 'bolt' }]);
      const empty = document.createElement('div');
      empty.className = 'hakiaura-stats-empty';
      empty.textContent = t('stats.quota.loading');
      bodyEl.appendChild(empty);
      return;
    }

    // If 1-2 pools have both 5h & weekly windows, split cleanly into 4 orbital cards flanking the star
    const splitWindows = [];
    for (let i = 0; i < groups.length; i += 1) {
      const g = groups[i];
      const baseRgb = g.poolKey === 'claude' ? colors.claude : g.poolKey === 'gemini' ? colors.gemini : resolveToneRgb(g.tone, colors.acc);
      const secRgb = g.poolKey === 'claude' ? colors.gold : colors.cyan;
      if (g.pct5h !== null) {
        splitWindows.push({
          kicker: `${g.name} · ${t('stats.quota.window5h')}`,
          value: `${g.pct5h}%`,
          sub: g.reset5hText ? `${g.reset5hText}${g.modelsText ? ` · ${g.modelsText}` : ''}` : (g.modelsText || (g.pct5h >= 100 ? t('stats.quota.full') : t('stats.quota.remaining', { pct: g.pct5h }))),
          rgb: baseRgb,
          isLight: colors.isLight,
          icon: g.poolKey === 'claude' ? 'burst' : 'star',
          poolKey: g.poolKey || '',
          tone: g.tone || '',
          accentVal: true,
          barPct: g.pct5h,
        });
      }
      if (g.pctWeek !== null) {
        splitWindows.push({
          kicker: `${g.name} · ${t('stats.quota.windowWeek')}`,
          value: `${g.pctWeek}%`,
          sub: g.resetWeekText ? `${g.resetWeekText}${g.modelsText ? ` · ${g.modelsText}` : ''}` : (g.modelsText || (g.pctWeek >= 100 ? t('stats.quota.full') : t('stats.quota.remaining', { pct: g.pctWeek }))),
          rgb: secRgb,
          isLight: colors.isLight,
          icon: g.poolKey === 'claude' ? 'bolt' : 'hex',
          poolKey: g.poolKey || '',
          tone: g.tone || '',
          barPct: g.pctWeek,
        });
      }
    }

    let cards;
    if (splitWindows.length >= 2 && splitWindows.length <= 4) {
      cards = splitWindows;
    } else {
      cards = groups.slice(0, 4).map((g, idx) => {
        const rgb = g.poolKey === 'claude' ? colors.claude : g.poolKey === 'gemini' ? colors.gemini : resolveToneRgb(g.tone, colors.acc);
        const rows = [];
        if (g.pct5h !== null) {
          rows.push({
            label: t('stats.quota.window5h'),
            rightText: g.reset5hText ? `${g.pct5h}% · ${g.reset5hText}` : `${g.pct5h}%`,
            pct: g.pct5h,
            poolKey: g.poolKey,
          });
        }
        if (g.pctWeek !== null) {
          rows.push({
            label: t('stats.quota.windowWeek'),
            rightText: g.resetWeekText ? `${g.pctWeek}% · ${g.resetWeekText}` : `${g.pctWeek}%`,
            pct: g.pctWeek,
            poolKey: g.poolKey,
          });
        }
        return {
          kicker: t('stats.tab.quota'),
          value: g.name,
          sub: g.modelsText || '',
          rgb,
          isLight: colors.isLight,
          icon: iconForTone(g.tone || g.poolKey, idx),
          poolKey: g.poolKey || '',
          tone: g.tone || '',
          accentVal: true,
          quotaRows: rows,
        };
      });
    }

    renderOrbitalGrid(bodyEl, cards, `✦ ${t('stats.tab.quota')}`);

    const note = document.createElement('div');
    note.className = 'hakiaura-stats-stage-note';
    note.textContent = t('stats.quota.note');
    bodyEl.appendChild(note);
  };

  const renderCard = () => {
    if (!stageEl) return;
    activeDustCards.length = 0;
    hoverReadoutEl = null;
    defaultLegendEl = null;

    const colors = readSchemeColors();
    const frag = document.createDocumentFragment();

    // Stage ornaments (+ registration crosshairs & dashed star orbit)
    const ornaments = document.createElement('div');
    ornaments.className = 'hakiaura-stage-ornaments';
    ornaments.setAttribute('aria-hidden', 'true');
    for (const cls of ['is-c1', 'is-c2', 'is-c3', 'is-c4']) {
      const cr = document.createElement('span');
      cr.className = `hakiaura-orn-cross ${cls}`;
      ornaments.appendChild(cr);
    }
    const ring = document.createElement('div');
    ring.className = 'hakiaura-orbit-ring';
    ring.setAttribute('data-hidden', getAuraCfg().showOrbitRing ? '0' : '1');
    ornaments.appendChild(ring);
    orbitRingEl = ring;
    frag.appendChild(ornaments);

    // Floating indexed top bar (─── [ 01 概览 · 02 模型 · 03 配额 | ALL 30D 7D | ↻ ✦ ] ───)
    const head = document.createElement('div');
    head.className = 'hakiaura-stats-header';

    const ruleL = document.createElement('span');
    ruleL.className = 'hakiaura-stats-index-rule';
    const ruleR = document.createElement('span');
    ruleR.className = 'hakiaura-stats-index-rule is-right';

    const navPill = document.createElement('div');
    navPill.className = 'hakiaura-stats-nav-pill';
    navPill.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    navPill.addEventListener('click', (ev) => ev.stopPropagation());

    const tabs = document.createElement('div');
    tabs.className = 'hakiaura-stats-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [key, idxStr, label] of [
      ['overview', '01', t('stats.tab.overview')],
      ['models', '02', t('stats.tab.models')],
      ['quota', '03', t('stats.tab.quota')],
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hakiaura-stats-tab${activeTab === key ? ' is-active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', activeTab === key ? 'true' : 'false');
      const idxSpan = document.createElement('span');
      idxSpan.className = 'hakiaura-stats-tab-idx';
      idxSpan.textContent = idxStr;
      const lblSpan = document.createElement('span');
      lblSpan.textContent = label;
      btn.append(idxSpan, lblSpan);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (activeTab !== key) {
          activeTab = key;
          if (key === 'overview') {
            pickRandomNextQuip();
            quipFadePending = true;
          }
          if (key === 'quota') Hakiaura.requestQuotaSummary?.(false);
          renderCard();
        }
      });
      tabs.appendChild(btn);
    }
    navPill.appendChild(tabs);

    if (activeTab !== 'quota') {
      const div1 = document.createElement('span');
      div1.className = 'hakiaura-stats-divider';
      const ranges = document.createElement('div');
      ranges.className = 'hakiaura-stats-ranges';
      for (const [rKey, rLabel] of [
        ['all', t('stats.range.all')],
        ['30d', t('stats.range.30d')],
        ['7d', t('stats.range.7d')],
      ]) {
        const rbtn = document.createElement('button');
        rbtn.type = 'button';
        rbtn.className = `hakiaura-stats-range${activeRange === rKey ? ' is-active' : ''}`;
        rbtn.textContent = rLabel;
        rbtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (activeRange !== rKey) {
            activeRange = rKey;
            if (activeTab === 'overview') {
              pickRandomNextQuip();
              quipFadePending = true;
            }
            renderCard();
          }
        });
        ranges.appendChild(rbtn);
      }
      navPill.append(div1, ranges);
    }

    const div2 = document.createElement('span');
    div2.className = 'hakiaura-stats-divider';

    const controls = document.createElement('div');
    controls.className = 'hakiaura-stats-controls';

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = `hakiaura-stats-icon-btn${loading ? ' is-spinning' : ''}`;
    refreshBtn.title = t(activeTab === 'quota' ? 'stats.refresh.quota' : 'stats.refresh.usage');
    refreshBtn.setAttribute('aria-label', t('stats.refresh.aria'));
    refreshBtn.innerHTML = ICONS.refresh;
    refreshBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeTab === 'quota') {
        Hakiaura.requestQuotaSummary?.(true);
        renderCard();
      } else {
        requestData(true);
      }
    });

    const tunerBtn = document.createElement('button');
    tunerBtn.type = 'button';
    tunerBtn.className = `hakiaura-stats-icon-btn is-tuner${tunerOpen ? ' is-active' : ''}`;
    tunerBtn.title = t('stats.tuner.title');
    tunerBtn.setAttribute('aria-label', t('stats.tuner.aria'));
    tunerBtn.setAttribute('aria-expanded', tunerOpen ? 'true' : 'false');
    tunerBtn.innerHTML = ICONS.sliders;
    tunerBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      toggleTuner();
    });
    tunerBtnEl = tunerBtn;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hakiaura-stats-icon-btn is-return';
    closeBtn.title = t('stats.close.title');
    closeBtn.setAttribute('aria-label', t('stats.close.aria'));
    closeBtn.innerHTML = ICONS.star;
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeCard();
    });

    controls.append(refreshBtn, tunerBtn, closeBtn);
    navPill.append(div2, controls);
    head.append(ruleL, navPill, ruleR);
    frag.appendChild(head);

    // Body
    const body = document.createElement('div');
    body.className = 'hakiaura-stats-body';
    if (activeTab === 'overview') renderOverviewTab(body, colors);
    else if (activeTab === 'models') renderModelsTab(body, colors);
    else renderQuotaTab(body, colors);
    frag.appendChild(body);

    stageEl.replaceChildren(frag);
    requestAnimationFrame(() => syncOrbitalCore());
  };

  const requestData = (force = false) => {
    if (loadTimeoutId !== null) {
      clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
    bridgeStale = false;
    const prismInfo = Hakiaura.getSidecarRuntimeInfo?.('hakiprism/prism', false);
    const prismBaseUrl = prismInfo?.baseUrl || '';
    const sent = Hakiaura.requestUsageStats?.(force, prismBaseUrl);
    if (sent) {
      loading = true;
      loadTimeoutId = setTimeout(() => {
        loadTimeoutId = null;
        if (loading && !report && !Hakiaura.destroyed) {
          loading = false;
          bridgeStale = true;
          if (isOpen && stageEl) renderCard();
        }
      }, 3500);
      if (isOpen) renderCard();
    } else {
      bridgeStale = true;
      if (isOpen) renderCard();
    }
  };

  // ============================================================
  // Floating Right-Side Live Aura Tuner Drawer (live WYSIWYG over Home Stage)
  // ============================================================
  const syncTunerTriggerState = () => {
    if (!tunerBtnEl) return;
    const isCustom = Boolean(Hakiaura.homeStageBridge?.supportsCustomTuner?.());
    const active = isCustom ? Boolean(Hakiaura.homeStageBridge?.isCustomTunerOpen?.()) : tunerOpen;
    tunerBtnEl.classList.toggle('is-active', active);
    tunerBtnEl.setAttribute('aria-expanded', active ? 'true' : 'false');
  };

  const syncTunerUi = () => {
    if (!tunerRefs || !Hakiaura.homeAura) return;
    const auraApi = Hakiaura.homeAura;
    const resolved = auraApi.getResolved();
    const state = auraApi.getState();
    const customized = auraApi.isCustomized();

    if (tunerRefs.customBadge) tunerRefs.customBadge.hidden = !customized;
    if (tunerRefs.resetBtn) tunerRefs.resetBtn.hidden = !customized;

    for (const [id, btn] of tunerRefs.presetBtns) {
      btn.classList.toggle('is-active', state.preset === id);
    }
    for (const [id, btn] of tunerRefs.paletteBtns) {
      btn.classList.toggle('is-active', (resolved.palette || 'theme') === id);
    }
    for (const [key, item] of tunerRefs.sliders) {
      const val = resolved[key];
      if (document.activeElement !== item.input) item.input.value = String(val);
      item.valEl.textContent = formatTunerVal(val, item.step, item.unit);
    }
    for (const [key, sw] of tunerRefs.switches) {
      sw.setAttribute('aria-checked', resolved[key] ? 'true' : 'false');
    }
  };

  const destroyTunerDom = () => {
    tunerEl?.remove();
    tunerEl = null;
    tunerRefs = null;
  };

  const buildTunerDom = () => {
    destroyTunerDom();
    if (!homeRootEl || !Hakiaura.homeAura) return null;
    const auraApi = Hakiaura.homeAura;

    const panel = document.createElement('aside');
    panel.className = TUNER_CLASS;
    panel.setAttribute('data-hakiaura-own', '1');
    panel.setAttribute('aria-label', t('stats.tuner.aria'));
    panel.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    panel.addEventListener('click', (ev) => ev.stopPropagation());

    const head = document.createElement('div');
    head.className = 'hakiaura-aura-tuner-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'hakiaura-aura-tuner-title-wrap';
    const titleEl = document.createElement('span');
    titleEl.className = 'hakiaura-aura-tuner-title';
    titleEl.textContent = t('stats.tuner.title');
    const customBadge = document.createElement('span');
    customBadge.className = 'hakiaura-aura-tuner-badge';
    customBadge.textContent = t('settings.aura.customized');
    titleWrap.append(titleEl, customBadge);

    const headActions = document.createElement('div');
    headActions.className = 'hakiaura-aura-tuner-actions';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'hakiaura-aura-tuner-reset';
    resetBtn.textContent = t('settings.aura.advanced.resetPreset');
    resetBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      auraApi.resetPreset();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hakiaura-stats-icon-btn';
    closeBtn.title = t('stats.tuner.close');
    closeBtn.setAttribute('aria-label', t('stats.tuner.close'));
    closeBtn.innerHTML = ICONS.close;
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeTuner();
    });

    headActions.append(resetBtn, closeBtn);
    head.append(titleWrap, headActions);

    const scroll = document.createElement('div');
    scroll.className = 'hakiaura-aura-tuner-body';

    const presetBtns = new Map();
    const paletteBtns = new Map();
    const sliders = new Map();
    const switches = new Map();

    // Presets (Soft / Restrained / Sharp)
    const presetSec = document.createElement('div');
    presetSec.className = 'hakiaura-aura-tuner-sec';
    const presetLbl = document.createElement('div');
    presetLbl.className = 'hakiaura-aura-tuner-sec-title';
    presetLbl.textContent = t('settings.aura.preset.title');
    const presetSeg = document.createElement('div');
    presetSeg.className = 'hakiaura-aura-tuner-seg';
    for (const [id, labelKey] of [
      ['soft', 'settings.aura.preset.soft'],
      ['restrained', 'settings.aura.preset.restrained'],
      ['sharp', 'settings.aura.preset.sharp'],
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hakiaura-aura-tuner-seg-btn';
      btn.textContent = t(labelKey);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        auraApi.setPreset(id);
      });
      presetSeg.appendChild(btn);
      presetBtns.set(id, btn);
    }
    presetSec.append(presetLbl, presetSeg);
    scroll.appendChild(presetSec);

    // Palette (Follow Theme / Vivid / Aurora)
    const palSec = document.createElement('div');
    palSec.className = 'hakiaura-aura-tuner-sec';
    const palLbl = document.createElement('div');
    palLbl.className = 'hakiaura-aura-tuner-sec-title';
    palLbl.textContent = t('settings.aura.palette.title');
    const palSeg = document.createElement('div');
    palSeg.className = 'hakiaura-aura-tuner-seg';
    for (const [id, labelKey] of [
      ['theme', 'settings.aura.palette.theme'],
      ['vivid', 'settings.aura.palette.vivid'],
      ['omp', 'settings.aura.palette.omp'],
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hakiaura-aura-tuner-seg-btn';
      btn.textContent = t(labelKey);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        auraApi.setParam('palette', id);
      });
      palSeg.appendChild(btn);
      paletteBtns.set(id, btn);
    }
    palSec.append(palLbl, palSeg);
    scroll.appendChild(palSec);

    // Parameter Slider Groups
    for (const group of TUNER_SLIDER_GROUPS) {
      const sec = document.createElement('div');
      sec.className = 'hakiaura-aura-tuner-sec';
      const st = document.createElement('div');
      st.className = 'hakiaura-aura-tuner-sec-title';
      st.textContent = t(group.titleKey);
      sec.appendChild(st);

      for (const spec of group.items) {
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
          auraApi.setParam(spec.key, v);
          valEl.textContent = formatTunerVal(v, spec.step, spec.unit);
        });

        row.append(meta, inp);
        sec.appendChild(row);
        sliders.set(spec.key, { input: inp, valEl, step: spec.step, unit: spec.unit || '' });
      }
      scroll.appendChild(sec);
    }

    // Layer Switches
    const layerSec = document.createElement('div');
    layerSec.className = 'hakiaura-aura-tuner-sec';
    const layerTitle = document.createElement('div');
    layerTitle.className = 'hakiaura-aura-tuner-sec-title';
    layerTitle.textContent = t('settings.aura.group.layers');
    layerSec.appendChild(layerTitle);

    for (const spec of TUNER_LAYERS) {
      const row = document.createElement('div');
      row.className = 'hakiaura-aura-tuner-switch-row';
      const lbl = document.createElement('span');
      lbl.textContent = t(spec.labelKey);
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'hakiaura-aura-tuner-switch';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', 'false');
      sw.setAttribute('aria-label', t(spec.labelKey));
      const thumb = document.createElement('span');
      thumb.className = 'hakiaura-aura-tuner-switch-thumb';
      sw.appendChild(thumb);
      sw.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const cur = Boolean(auraApi.getResolved()[spec.key]);
        auraApi.setParam(spec.key, !cur);
      });
      row.append(lbl, sw);
      layerSec.appendChild(row);
      switches.set(spec.key, sw);
    }
    scroll.appendChild(layerSec);

    panel.append(head, scroll);
    homeRootEl.appendChild(panel);
    tunerEl = panel;
    tunerRefs = { customBadge, resetBtn, presetBtns, paletteBtns, sliders, switches };
    syncTunerUi();
    return panel;
  };

  const openTuner = () => {
    if (Hakiaura.destroyed) return false;
    if (Hakiaura.homeStageBridge?.supportsCustomTuner?.()) {
      const ok = Hakiaura.homeStageBridge.openCustomTuner();
      syncTunerTriggerState();
      return Boolean(ok);
    }
    if (!enabled) {
      Hakiaura.setPref(PREF_KEY, true);
      enabled = true;
    }
    if (!isOpen) {
      openCard();
      if (!isOpen) return false;
    }
    if (!tunerEl || !tunerEl.isConnected) {
      buildTunerDom();
    }
    if (!tunerEl) return false;
    tunerOpen = true;
    tunerEl.setAttribute('data-open', '1');
    syncTunerTriggerState();
    syncTunerUi();
    return true;
  };

  const closeTuner = () => {
    Hakiaura.homeStageBridge?.closeCustomTuner?.();
    if (!tunerOpen && !tunerEl) {
      syncTunerTriggerState();
      return;
    }
    tunerOpen = false;
    syncTunerTriggerState();
    destroyTunerDom();
  };

  const toggleTuner = () => {
    if (Hakiaura.homeStageBridge?.supportsCustomTuner?.()) {
      if (Hakiaura.homeStageBridge.isCustomTunerOpen()) closeTuner();
      else openTuner();
      return;
    }
    if (tunerOpen) closeTuner();
    else openTuner();
  };

  const unmountCard = () => {
    stopAnimLoop();
    closeTuner();
    Hakiaura.homeStageBridge?.setStatsStage?.(false, null);
    activeDustCards.length = 0;
    if (heroEl) {
      heroEl.removeAttribute('data-stats-open');
      heroEl.removeAttribute('data-stats-enabled');
    }
    stageEl?.remove();
    satLayerEl?.remove();
    stageEl = null;
    satLayerEl = null;
    orbitRingEl = null;
    tunerBtnEl = null;
    heroEl = null;
    homeRootEl = null;
    hoverReadoutEl = null;
    defaultLegendEl = null;
    isOpen = false;
  };

  const ensureMounted = () => {
    const homeRoot = document.querySelector('.agy-home');
    const hero = homeRoot?.querySelector('.hakiaura-home-hero') || null;
    if (!homeRoot || !hero || !hero.isConnected) {
      unmountCard();
      return false;
    }

    if (homeRootEl !== homeRoot || heroEl !== hero) {
      unmountCard();
      homeRootEl = homeRoot;
      heroEl = hero;
    }

    if (!satLayerEl || !satLayerEl.isConnected || satLayerEl.parentElement !== homeRootEl) {
      satLayerEl?.remove();
      const sl = document.createElement('div');
      sl.className = SAT_LAYER_CLASS;
      sl.setAttribute('data-hakiaura-own', '1');
      sl.setAttribute('data-open', isOpen ? '1' : '0');
      sl.setAttribute('aria-hidden', 'true');
      homeRootEl.appendChild(sl);
      satLayerEl = sl;
    }

    if (!stageEl || !stageEl.isConnected || stageEl.parentElement !== homeRootEl) {
      stageEl?.remove();
      const el = document.createElement('section');
      el.className = STAGE_CLASS;
      el.setAttribute('data-hakiaura-own', '1');
      el.setAttribute('data-open', isOpen ? '1' : '0');
      el.setAttribute('aria-label', t('stats.card.aria'));
      homeRootEl.appendChild(el);
      stageEl = el;
    }

    updateStarAria();
    return true;
  };

  const openCard = () => {
    if (!enabled || Hakiaura.destroyed) return;
    if (!ensureMounted()) return;
    if (isOpen) return;
    isOpen = true;
    quipIdx = 0;
    quipFadePending = false;
    stageEl.setAttribute('data-open', '1');
    satLayerEl?.setAttribute('data-open', '1');
    homeRootEl?.removeAttribute('data-hakiaura-star-hover');
    updateStarAria();
    renderCard();
    startAnimLoop();
    requestData(false);
    if (activeTab === 'quota') {
      Hakiaura.requestQuotaSummary?.(false);
    }
  };

  const closeCard = () => {
    if (!isOpen) return;
    closeTuner();
    isOpen = false;
    stopAnimLoop();
    for (let i = 0; i < activeDustCards.length; i += 1) {
      const c = activeDustCards[i]?.canvas;
      if (c) {
        c.width = 0;
        c.height = 0;
      }
    }
    activeDustCards.length = 0;
    stageEl?.setAttribute('data-open', '0');
    satLayerEl?.setAttribute('data-open', '0');
    Hakiaura.homeStageBridge?.setStatsStage?.(false, null);
    Hakiaura.homeStageBridge?.triggerPulse?.(0.65);
    updateStarAria();
  };

  const toggleCard = () => {
    if (!enabled) return;
    if (isOpen) closeCard();
    else openCard();
  };

  const onKeyDown = (ev) => {
    if (!isOpen) return;
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      if (tunerOpen) {
        closeTuner();
      } else {
        closeCard();
      }
    }
  };

  const onWindowResize = () => {
    if (isOpen) syncOrbitalCore();
  };

  const onSleepOrVis = () => {
    if (!isOpen) return;
    if (document.hidden || Hakiaura.isWindowSleeping?.()) stopAnimLoop();
    else startAnimLoop();
  };

  const syncHomeStats = () => {
    if (Hakiaura.destroyed) return;
    if (!ensureMounted()) return;
    if (!enabled && isOpen) closeCard();
  };

  const unsubStats = Hakiaura.onUsageStatsUpdate((payload) => {
    if (loadTimeoutId !== null) {
      clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
    report = payload;
    loading = false;
    bridgeStale = false;
    if (isOpen && stageEl) renderCard();
  });

  const unsubQuotaSummary = Hakiaura.onQuotaSummaryUpdate
    ? Hakiaura.onQuotaSummaryUpdate(() => {
        if (isOpen && activeTab === 'quota' && stageEl) renderCard();
      })
    : () => {};

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
    if (!enabled) closeCard();
    updateStarAria();
  });

  const unsubTheme = Hakiaura.onThemeChange(() => {
    if (isOpen && stageEl) renderCard();
  });

  const unsubHomeAura = Hakiaura.homeAura?.onChange?.((resolved, _state, changedKey) => {
    if (orbitRingEl) orbitRingEl.setAttribute('data-hidden', resolved.showOrbitRing ? '0' : '1');
    if (tunerOpen) syncTunerUi();
    if (!isOpen || !stageEl) return;
    if (!changedKey || changedKey === 'preset' || changedKey === 'palette' || changedKey === 'resetPreset' || changedKey === 'resetAll' || changedKey === 'cardFlareBoost') {
      renderCard();
      return;
    }
    if (isMotionReduced) {
      const isLight = document.documentElement.getAttribute('data-hakiaura-scheme') === 'light';
      for (let i = 0; i < activeDustCards.length; i += 1) {
        drawCardDust(activeDustCards[i], animTime, isLight, resolved);
      }
    }
  }) || null;

  const unsubLocale = I18n?.onLocaleChange?.(() => {
    if (stageEl) stageEl.setAttribute('aria-label', t('stats.card.aria'));
    if (isOpen && stageEl) renderCard();
    if (tunerOpen) {
      buildTunerDom();
      tunerEl?.setAttribute('data-open', '1');
    }
  }) || null;

  const unsubSleep = Hakiaura.onSleepChange?.(onSleepOrVis) || null;

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('visibilitychange', onSleepOrVis);
  window.addEventListener('resize', onWindowResize, { passive: true });

  Hakiaura.homeStats = {
    open: openCard,
    close: closeCard,
    toggle: toggleCard,
    isOpen: () => isOpen,
    refresh: () => requestData(true),
    openTuner,
    closeTuner,
    isTunerOpen: () => tunerOpen,
  };

  Hakiaura.subscribeSync(syncHomeStats);
  Hakiaura.registerCleanup(() => {
    try { reducedMql?.removeEventListener?.('change', onReducedMotionChange); } catch {}
    if (loadTimeoutId !== null) { clearTimeout(loadTimeoutId); loadTimeoutId = null; }
    if (quipAnimTimer !== null) { clearTimeout(quipAnimTimer); quipAnimTimer = null; }
    unsubStats();
    unsubQuotaSummary();
    unsubPref();
    unsubTheme();
    unsubHomeAura?.();
    unsubLocale?.();
    unsubSleep?.();
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('visibilitychange', onSleepOrVis);
    window.removeEventListener('resize', onWindowResize);
    unmountCard();
    delete Hakiaura.homeStats;
  });
})();
