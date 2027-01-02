/*
 * Hakiaura Composer Model Capsule & Footer Instrument Enhancements
 * - Strips redundant "Gemini" / "Claude" prefixes to surface clean element names
 * - Preserves host brand logo SVG while rendering 4-pip Starlight Micro-Gems for Effort
 * - Renders compact gilded "ORCH" orbital emblem + dual-tone rim when Orchestrator is active
 * - Syncs active model tone & orchestrator state onto .surface-composer-card for footer linkage
 * - Enhances the footer mic button with live 5-bar audio waveform pill while recording
 * - Groups right auxiliary buttons (Permissions / Context Ring / Mic) into a non-invasive tray
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
  const localizeEffortDisplay = (display) => {
    const raw = String(display || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!raw) return '';
    const id = raw === 'extra high' ? 'extraHigh' : raw;
    const key = `periodic.effort.${id}`;
    const val = I18n ? I18n.t(key) : key;
    return val === key ? display : val;
  };

  const TRIGGER_SELECTOR = '[data-testid="model-selector-trigger"]';
  const PERM_SELECTOR = '[data-testid="permissions-selector-trigger"]';
  const MIC_SELECTOR = '.agy-composer-footer button[data-tooltip-id="input-send-button-record-tooltip"]';
  const AUX_SELECTORS = [
    '[data-testid="permissions-selector-trigger"]',
    '[data-testid="context-usage-indicator"]',
    'button[data-tooltip-id="input-send-button-record-tooltip"]',
  ];
  const PRIMARY_ACTION_SEL = '[data-testid="send-button"], .agy-send-button, [data-testid="voice-live-pill"], [data-testid="input-cancel-button"]';

  const DISPLAY_CLASS = 'hakiaura-model-display';
  const ICON_CLASS = 'hakiaura-model-icon';
  const ORCH_CLASS = 'hakiaura-model-orch-pill';
  const CONTROLS_CLASS = 'hakiaura-model-controls';
  const EFFORT_BTN_CLASS = 'hakiaura-effort-trigger';
  const ORCH_BTN_CLASS = 'hakiaura-orch-trigger';
  const EFFORT_POPOVER_CLASS = 'hakiaura-effort-popover';
  const EFFORT_MEM_KEY = 'hakiaura-effort-memory-v1';
  const MIC_WAVE_CLASS = 'hakiaura-mic-wave-wrap';
  const AUX_TRAY_BG_CLASS = 'hakiaura-aux-tray-bg';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const triggerObservers = new Map();
  const permObservers = new Map();
  const micObservers = new Map();
  const controlsByTrigger = new Map(); // btn -> { wrap, effortBtn, orchBtn, lastWheelAt }
  const trayResizeCleanups = new Map(); // hostEl -> unsubFn
  const trayAuxBtnsMap = new WeakMap(); // hostEl -> auxBtns[]
  const trayGeomCache = new WeakMap();  // hostEl -> { left, top, width, height }
  const trayPendingMeasure = new WeakSet();

  let effortPopoverEl = null;
  let effortPopoverOwner = null; // { triggerBtn, effortBtn, stopLoop, setIdx, commitStep, cancelAutoClose }
  let effortAutoCloseTimer = 0;
  let lastPreOrchState = null;   // { baseKey, effortId, usedFallback }
  let lastOrchPlannerValue = null;

  const GEMINI4_ELEMENT_NAMES = {
    neon: 'Neon',
    carbon: 'Carbon',
    hydrogen: 'Hydrogen',
    helium: 'Helium',
    argon: 'Argon',
  };

  const EFFORT_META = {
    ultra: { id: 'ultra', display: 'Ultra', tier: 'peak', order: 8, rank: 5 },
    max: { id: 'max', display: 'Max', tier: 'peak', order: 7, rank: 5 },
    'extra high': { id: 'extraHigh', display: 'Extra High', tier: 'xhigh', order: 6, rank: 4 },
    xhigh: { id: 'xhigh', display: 'XHigh', tier: 'xhigh', order: 6, rank: 4 },
    extra: { id: 'extra', display: 'Extra', tier: 'xhigh', order: 6, rank: 4 },
    high: { id: 'high', display: 'High', tier: 'high', order: 5, rank: 3 },
    medium: { id: 'medium', display: 'Medium', tier: 'medium', order: 4, rank: 2 },
    low: { id: 'low', display: 'Low', tier: 'low', order: 3, rank: 1 },
    light: { id: 'light', display: 'Light', tier: 'low', order: 2, rank: 1 },
    minimal: { id: 'minimal', display: 'Minimal', tier: 'low', order: 1, rank: 1 },
    none: { id: 'none', display: 'None', tier: 'low', order: 0, rank: 1 },
    off: { id: 'off', display: 'Off', tier: 'low', order: 0, rank: 1 },
  };

  const EFFORT_TAIL_RE =
    /\s*(?:\((Extra\s+High|XHigh|Extra|High|Medium|Low|Minimal|Light|Max|Ultra|None|Off)\)|\b(Extra\s+High|XHigh|Extra|High|Medium|Low|Minimal|Light|Max|Ultra|None|Off))$/i;

  const ACRONYM_TOKENS = new Map([
    ['gpt', 'GPT'],
    ['glm', 'GLM'],
    ['o1', 'o1'],
    ['o3', 'o3'],
    ['o4', 'o4'],
    ['r1', 'R1'],
    ['r2', 'R2'],
    ['ai', 'AI'],
    ['vl', 'VL'],
    ['moe', 'MoE'],
  ]);

  const classifyTone = (text) =>
    Hakiaura.models?.classifyTone?.(text) || 'default';

  const prettifySlugToken = (tok) => {
    const lower = tok.toLowerCase();
    if (ACRONYM_TOKENS.has(lower)) return ACRONYM_TOKENS.get(lower);
    if (/^[vr]\d+(?:\.\d+)*$/i.test(tok)) return tok[0].toUpperCase() + tok.slice(1);
    if (/^\d+(?:\.\d+)?[bm]$/i.test(tok)) return tok.slice(0, -1) + tok.slice(-1).toUpperCase();
    if (/^[a-z]/.test(tok)) return tok[0].toUpperCase() + tok.slice(1);
    return tok;
  };

  const stripSnapshotSuffix = (name) =>
    String(name || '')
      .replace(/(?:[-_\s]+(?:\d{8}|\d{4}-\d{2}-\d{2}|(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])|latest|preview))+$/i, '')
      .trim();

  const prettifyExternalSlug = (name, forceTitle = false) => {
    const raw = String(name || '').trim();
    if (!raw) return '';
    const isLowerSlug = (forceTitle || /[-_]/.test(raw)) && !/[A-Z]/.test(raw);
    const cleaned = stripSnapshotSuffix(raw) || raw;
    if (!isLowerSlug) return cleaned;
    return cleaned
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map(prettifySlugToken)
      .join(' ');
  };

  const stripBrandPrefix = (name) => {
    const s = String(name || '').trim();
    if (!s) return '';
    // Strip "Gemini" / "Gemini 4" / "Gemini 4.0" prefix when followed by an element or variant name
    const gemStripped = s.replace(/^gemini(?:\s+\d+(?:\.\d+)?)?\s+/i, '').trim();
    if (gemStripped && gemStripped !== s) {
      return GEMINI4_ELEMENT_NAMES[gemStripped.toLowerCase()] || gemStripped;
    }
    // Strip "Claude" prefix when followed by Opus / Sonnet / Haiku
    const claudeStripped = s.replace(/^claude[-_\s]+/i, '').trim();
    if (claudeStripped && claudeStripped !== s && /\b(opus|sonnet|haiku)\b/i.test(claudeStripped)) {
      return prettifyExternalSlug(claudeStripped);
    }
    // Strip "DeepSeek" prefix (host whale brand SVG already sits to the left) & clean slug/date noise
    const dsStripped = s.replace(/^deepseek[-_\s]+/i, '').trim();
    if (dsStripped && dsStripped !== s) {
      return prettifyExternalSlug(dsStripped, true);
    }
    return GEMINI4_ELEMENT_NAMES[s.toLowerCase()] || prettifyExternalSlug(s);
  };

  const isNonSelectableOption = (opt) =>
    !opt ||
    typeof opt !== 'object' ||
    opt.disabled === true ||
    opt.isUpgrade === true ||
    opt.upgradeOnly === true ||
    opt.isPlanLocked === true ||
    opt.kind === 'upgrade' ||
    opt.kind === 'upsell' ||
    opt.kind === 'plan_locked';

  const isOrchestratorOption = (opt) =>
    Boolean(opt && /\borchestrator\b/i.test(`${opt.label || ''} ${opt.modelId || ''}`));

  const isSameOption = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.value !== undefined && b.value !== undefined && a.value === b.value) return true;
    if (a.modelId && b.modelId && a.modelId === b.modelId) return true;
    if (a.label && b.label && a.label === b.label) return true;
    return false;
  };

  const slugFromBaseName = (baseName) =>
    String(baseName || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const normalizeMemoryEffortId = (meta) => {
    if (!meta) return '';
    if (meta.id === 'extra' || meta.id === 'extraHigh') return 'xhigh';
    return meta.id;
  };

  const rememberFamilyEffort = (famId, effortId) => {
    if (!famId || !effortId) return;
    try {
      const raw = localStorage.getItem(EFFORT_MEM_KEY);
      const mem = raw ? JSON.parse(raw) : {};
      if (!mem || typeof mem !== 'object') return;
      mem[famId] = effortId;
      localStorage.setItem(EFFORT_MEM_KEY, JSON.stringify(mem));
    } catch {}
  };

  const parseOptionLabel = (label) => {
    const cleaned = String(label || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return { base: '', baseKey: '', meta: null };
    const m = cleaned.match(EFFORT_TAIL_RE);
    if (!m) return { base: cleaned, baseKey: cleaned.toLowerCase(), meta: null };
    const rawEff = (m[1] || m[2] || '').toLowerCase().replace(/\s+/g, ' ');
    const base = cleaned.slice(0, m.index).trim();
    return { base, baseKey: base.toLowerCase(), meta: EFFORT_META[rawEff] || null };
  };

  const findCanonicalOrchestratorOption = (fp, opts) => {
    if (Array.isArray(fp?.groups)) {
      for (let i = 0; i < fp.groups.length; i += 1) {
        const g = fp.groups[i];
        if (!Array.isArray(g?.options)) continue;
        const hit = g.options.find((o) => !isNonSelectableOption(o) && isOrchestratorOption(o));
        if (hit) return hit;
      }
    }
    if (!isNonSelectableOption(fp?.selectedModel) && isOrchestratorOption(fp?.selectedModel)) {
      return fp.selectedModel;
    }
    return opts.find((o) => isOrchestratorOption(o)) || null;
  };

  const collectFamilyVariants = (options, baseKey) => {
    if (!Array.isArray(options) || !baseKey) return [];
    const byOrder = new Map();
    for (let i = 0; i < options.length; i += 1) {
      const opt = options[i];
      if (isNonSelectableOption(opt) || isOrchestratorOption(opt)) continue;
      const optLabel = String(opt.label || opt.modelId || '').replace(/\s+/g, ' ').trim();
      if (!optLabel) continue;
      const parsed = parseOptionLabel(optLabel);
      if (parsed.baseKey !== baseKey || !parsed.meta) continue;
      if (!byOrder.has(parsed.meta.order)) {
        byOrder.set(parsed.meta.order, {
          option: opt,
          label: optLabel,
          base: parsed.base,
          baseKey: parsed.baseKey,
          meta: parsed.meta,
          effortId: normalizeMemoryEffortId(parsed.meta),
          effortDisplay: parsed.meta.display,
          order: parsed.meta.order,
        });
      }
    }
    const sorted = Array.from(byOrder.values()).sort((a, b) => a.order - b.order);
    const total = sorted.length >= 5 ? 5 : 4;
    return sorted.map((item, idx) => {
      const lit = sorted.length >= 5
        ? Math.min(total, Math.max(1, sorted.length === total ? idx + 1 : Math.ceil(((idx + 1) / sorted.length) * total)))
        : Math.min(total, Math.max(1, item.meta.rank));
      const isPeak = sorted.length >= 4 && idx === sorted.length - 1 && (item.meta.rank >= 4);
      const tier = isPeak ? 'peak' : lit === 4 && total >= 5 ? 'xhigh' : item.meta.tier;
      return { ...item, idx, total, lit, tier, isPeak };
    });
  };

  const resolveActivePlannerOption = (fp, planners, rawModelName) => {
    if (!planners.length) return null;
    const pickedVal = fp?.orchestratorPick?.model;
    if (pickedVal !== undefined && pickedVal !== null) {
      const byVal = planners.find((p) => p.value === pickedVal);
      if (byVal) return byVal;
    }
    if (rawModelName) {
      const target = rawModelName.toLowerCase();
      const byName = planners.find((p) => {
        const parsed = parseOptionLabel(p.label || p.modelId || '');
        const stripped = stripBrandPrefix(parsed.base).toLowerCase();
        return stripped === target || parsed.baseKey === target;
      });
      if (byName) return byName;
    }
    if (fp?.orchestratorDefaultPlanner) {
      const byDef = planners.find((p) => isSameOption(p, fp.orchestratorDefaultPlanner));
      if (byDef) return byDef;
    }
    return planners[0];
  };

  const resolveControlState = (btn, raw, parsed, forceFresh = false) => {
    const fp = btn ? Hakiaura.getModelFiberProps?.(btn, forceFresh) : null;
    const opts = Array.isArray(fp?.modelOptions)
      ? fp.modelOptions.filter((o) => !isNonSelectableOption(o))
      : [];
    const planners = Array.isArray(fp?.orchestratorPlanners)
      ? fp.orchestratorPlanners.filter((o) => !isNonSelectableOption(o))
      : [];
    const canonicalOrchOpt = findCanonicalOrchestratorOption(fp, opts);
    const isOrchActive = Boolean(
      parsed.isOrchestrator ||
      (fp?.selectedModel && isOrchestratorOption(fp.selectedModel)),
    );
    const canToggleOrch = Boolean(
      canonicalOrchOpt &&
      planners.length > 0 &&
      typeof fp?.orchestratorPick?.select === 'function' &&
      typeof fp?.setSelectedModel === 'function' &&
      !fp?.isModePresetsActive,
    );
    const activePlannerOpt = isOrchActive ? resolveActivePlannerOption(fp, planners, parsed.modelName) : null;

    let activeOpt = null;
    let activeBase = '';
    let activeBaseKey = '';
    let activeMeta = null;
    let variants = [];

    if (isOrchActive && activePlannerOpt) {
      activeOpt = activePlannerOpt;
      const pInfo = parseOptionLabel(activePlannerOpt.label || activePlannerOpt.modelId || '');
      activeBase = pInfo.base;
      activeBaseKey = pInfo.baseKey;
      activeMeta = pInfo.meta;
      variants = collectFamilyVariants(planners, activeBaseKey);
    } else if (!isOrchActive) {
      activeOpt =
        (fp?.selectedModel && !isOrchestratorOption(fp.selectedModel) ? fp.selectedModel : null) ||
        opts.find((o) => !isOrchestratorOption(o) && String(o.label || '').trim() === raw) ||
        null;
      const mInfo = parseOptionLabel(activeOpt?.label || activeOpt?.modelId || raw);
      activeBase = mInfo.base;
      activeBaseKey = mInfo.baseKey;
      activeMeta = mInfo.meta;
      variants = collectFamilyVariants(opts, activeBaseKey);
    }

    let activeVariantIdx = -1;
    if (variants.length > 0) {
      if (activeOpt) {
        activeVariantIdx = variants.findIndex((v) => isSameOption(v.option, activeOpt));
      }
      if (activeVariantIdx < 0 && activeMeta) {
        activeVariantIdx = variants.findIndex((v) => v.order === activeMeta.order);
      }
    }

    const activeVariant = activeVariantIdx >= 0 ? variants[activeVariantIdx] : null;
    const effortTotal = activeVariant ? activeVariant.total : parsed.effortTotal;
    const effortLit = activeVariant ? activeVariant.lit : parsed.effortLit;
    const effortTier = activeVariant ? activeVariant.tier : parsed.effortTier;
    const effortDisplay = activeVariant ? activeVariant.effortDisplay : parsed.effortDisplay;

    // Preview which planner would be used if toggling Orchestrator ON right now
    let orchPlannerPreview = '';
    if (isOrchActive) {
      orchPlannerPreview = stripBrandPrefix(activeBase) || parsed.modelName;
    } else if (canToggleOrch) {
      const matchPlanner = planners.find((p) => parseOptionLabel(p.label || p.modelId || '').baseKey === activeBaseKey);
      const fallbackPlanner =
        (lastOrchPlannerValue !== null ? planners.find((p) => p.value === lastOrchPlannerValue) : null) ||
        (fp?.orchestratorPick?.model !== undefined ? planners.find((p) => p.value === fp.orchestratorPick.model) : null) ||
        (fp?.orchestratorDefaultPlanner ? planners.find((p) => isSameOption(p, fp.orchestratorDefaultPlanner)) : null) ||
        planners[0];
      const chosen = matchPlanner || fallbackPlanner;
      orchPlannerPreview = chosen ? stripBrandPrefix(parseOptionLabel(chosen.label || chosen.modelId || '').base) : '';
    }

    const canSplit = Boolean(
      btn &&
      btn.closest?.('.agy-composer-footer') &&
      !btn.closest?.('.agy-floating-composer-pill'),
    );
    const showEffortBtn = Boolean(
      canSplit &&
      variants.length > 1 &&
      effortLit > 0 &&
      (isOrchActive ? typeof fp?.orchestratorPick?.select === 'function' : typeof fp?.setSelectedModel === 'function'),
    );
    const showOrchBtn = Boolean(canSplit && canToggleOrch);
    const isDisabled = Boolean(btn?.disabled || btn?.getAttribute?.('aria-disabled') === 'true');

    return {
      fp,
      opts,
      planners,
      canonicalOrchOpt,
      isOrchActive,
      canToggleOrch,
      activePlannerOpt,
      activeOpt,
      activeBase,
      activeBaseKey,
      activeMeta,
      variants,
      activeVariantIdx,
      activeVariant,
      effortTotal,
      effortLit,
      effortTier,
      effortDisplay,
      orchPlannerPreview,
      canSplit,
      showEffortBtn,
      showOrchBtn,
      splitActive: showEffortBtn || showOrchBtn,
      isDisabled,
      modelShortName: stripBrandPrefix(activeBase) || parsed.modelName,
    };
  };

  const resolveFamilyEffortScale = (btn, rawBase, meta) => {
    if (!meta) return { total: 4, lit: 0, tier: '' };

    const baseKey = String(rawBase || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const fp = btn ? Hakiaura.getModelFiberProps?.(btn) : null;
    const opts = Array.isArray(fp?.modelOptions) ? fp.modelOptions : null;

    if (opts && opts.length > 0 && baseKey) {
      const seenOrders = new Map();
      for (let i = 0; i < opts.length; i += 1) {
        const opt = opts[i];
        if (isNonSelectableOption(opt)) continue;
        const optLabel = String(opt.label || opt.modelId || '').replace(/\s+/g, ' ').trim();
        if (!optLabel) continue;
        const m = optLabel.match(EFFORT_TAIL_RE);
        if (!m) continue;
        const optBase = optLabel.slice(0, m.index).trim().toLowerCase();
        if (optBase !== baseKey) continue;
        const effKey = (m[1] || m[2] || '').toLowerCase().replace(/\s+/g, ' ');
        const effMeta = EFFORT_META[effKey];
        if (effMeta && !seenOrders.has(effMeta.order)) {
          seenOrders.set(effMeta.order, effMeta);
        }
      }

      if (seenOrders.size >= 5) {
        const sorted = Array.from(seenOrders.values()).sort((a, b) => a.order - b.order);
        const total = 5;
        const idx = sorted.findIndex((item) => item.order === meta.order);
        const lit = idx >= 0
          ? Math.min(total, Math.max(1, sorted.length === total ? idx + 1 : Math.ceil(((idx + 1) / sorted.length) * total)))
          : Math.min(total, Math.max(1, meta.rank));
        const tier = lit >= total ? 'peak' : lit === 4 ? 'xhigh' : meta.tier;
        return { total, lit, tier };
      }
    }

    // Fallback when fiber options are unavailable or family has <= 4 tiers
    if (meta.rank >= 5 || meta.id === 'extra') {
      const total = 5;
      const lit = Math.min(total, Math.max(1, meta.rank));
      const tier = lit >= total ? 'peak' : 'xhigh';
      return { total, lit, tier };
    }
    const total = 4;
    const lit = Math.min(total, Math.max(1, meta.rank));
    const tier = lit >= total ? 'peak' : meta.tier;
    return { total, lit, tier };
  };

  const parseModelTriggerLabel = (raw, btn = null) => {
    const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      return {
        raw: '',
        isOrchestrator: false,
        modelName: '',
        effortDisplay: '',
        effortTier: '',
        effortLit: 0,
        effortTotal: 4,
        contextLabel: '',
        tone: 'default',
      };
    }

    let working = cleaned;
    let contextLabel = '';
    const ctxMatch = working.match(/\s*·\s*([^·]+)$/);
    if (ctxMatch) {
      contextLabel = ctxMatch[1].trim();
      working = working.slice(0, ctxMatch.index).trim();
    }

    let isOrchestrator = false;
    const orchMatch = working.match(/^orchestrator(?:\s+|$)/i);
    if (orchMatch) {
      isOrchestrator = true;
      working = working.slice(orchMatch[0].length).trim();
      if (working.startsWith('(') && working.endsWith(')')) {
        const inner = working.slice(1, -1).trim();
        if (inner && !/[()]/.test(inner)) {
          working = GEMINI4_ELEMENT_NAMES[inner.toLowerCase()] || inner;
        }
      }
    }

    let effortDisplay = '';
    let effortMeta = null;
    const effortMatch = working.match(EFFORT_TAIL_RE);
    if (effortMatch) {
      const rawEff = (effortMatch[1] || effortMatch[2] || '').toLowerCase().replace(/\s+/g, ' ');
      effortMeta = EFFORT_META[rawEff] || null;
      effortDisplay = effortMeta?.display || effortMatch[1] || effortMatch[2] || '';
      working = working.slice(0, effortMatch.index).trim();
    }

    const scale = resolveFamilyEffortScale(btn, working, effortMeta);
    const modelName = stripBrandPrefix(working);
    const tone = classifyTone(`${working} ${cleaned}`);

    return {
      raw: cleaned,
      isOrchestrator,
      modelName,
      effortDisplay,
      effortTier: scale.tier,
      effortLit: scale.lit,
      effortTotal: scale.total,
      contextLabel,
      tone,
    };
  };

  const getRawLabel = (btn) => {
    const attr = btn.getAttribute('data-model-label');
    if (attr && attr.trim()) return attr.trim();
    const nativeSpan = btn.querySelector(':scope > span.min-w-0');
    return String(nativeSpan?.textContent || '').trim();
  };

  const createOrchGlyphSvg = (cls) => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('fill', 'none');

    const e1 = document.createElementNS(SVG_NS, 'ellipse');
    e1.setAttribute('cx', '8');
    e1.setAttribute('cy', '8');
    e1.setAttribute('rx', '6.4');
    e1.setAttribute('ry', '2.7');
    e1.setAttribute('stroke', 'currentColor');
    e1.setAttribute('stroke-width', '1.25');
    e1.setAttribute('transform', 'rotate(-30 8 8)');
    e1.setAttribute('opacity', '0.86');

    const e2 = document.createElementNS(SVG_NS, 'ellipse');
    e2.setAttribute('cx', '8');
    e2.setAttribute('cy', '8');
    e2.setAttribute('rx', '6.4');
    e2.setAttribute('ry', '2.7');
    e2.setAttribute('stroke', 'currentColor');
    e2.setAttribute('stroke-width', '1.25');
    e2.setAttribute('transform', 'rotate(30 8 8)');
    e2.setAttribute('opacity', '0.54');

    const core = document.createElementNS(SVG_NS, 'circle');
    core.setAttribute('cx', '8');
    core.setAttribute('cy', '8');
    core.setAttribute('r', '2.1');
    core.setAttribute('fill', 'currentColor');

    svg.append(e1, e2, core);
    return svg;
  };

  const createOrchPill = () => {
    const pill = document.createElement('span');
    pill.className = ORCH_CLASS;
    pill.setAttribute('data-hakiaura-own', '1');
    pill.setAttribute('aria-hidden', 'true');

    const svg = createOrchGlyphSvg('hakiaura-model-orch-svg');
    const lbl = document.createElement('span');
    lbl.textContent = t('modelBadge.orchestrator');

    pill.append(svg, lbl);
    return pill;
  };

  const buildGemsNode = (effortLit, effortTotal, effortTier, effortDisplay) => {
    const gems = document.createElement('span');
    gems.className = 'hakiaura-model-gems';
    if (effortTier) {
      gems.setAttribute('data-effort-tier', effortTier);
    }
    const pipTotal = effortTotal || 4;
    gems.setAttribute('data-effort-total', String(pipTotal));
    if (effortDisplay) {
      gems.setAttribute('title', t('modelBadge.effortTitle', { level: localizeEffortDisplay(effortDisplay) }));
    }
    for (let i = 0; i < pipTotal; i += 1) {
      const pip = document.createElement('i');
      if (i < effortLit) pip.className = 'is-lit';
      gems.appendChild(pip);
    }
    return gems;
  };

  const buildDisplayNodes = (parsed, hideInlineEffort = false) => {
    const frag = document.createDocumentFragment();

    if (parsed.modelName) {
      const nameEl = document.createElement('span');
      nameEl.className = 'hakiaura-model-name';
      if (parsed.raw) nameEl.setAttribute('title', parsed.raw);

      const textEl = document.createElement('span');
      textEl.className = 'hakiaura-model-text';
      textEl.textContent = parsed.modelName;
      nameEl.appendChild(textEl);

      frag.appendChild(nameEl);
    }

    if (!hideInlineEffort && parsed.effortLit > 0) {
      const sep = document.createElement('span');
      sep.className = 'hakiaura-model-eff-sep';
      sep.setAttribute('aria-hidden', 'true');
      frag.appendChild(sep);

      frag.appendChild(
        buildGemsNode(parsed.effortLit, parsed.effortTotal, parsed.effortTier, parsed.effortDisplay),
      );
    }

    if (parsed.contextLabel) {
      const ctxEl = document.createElement('span');
      ctxEl.className = 'hakiaura-model-ctx';
      ctxEl.textContent = parsed.contextLabel;
      frag.appendChild(ctxEl);
    }

    return frag;
  };

  // ── Independent Effort Popover & Orchestrator Toggle Controls ──────────────
  const cancelEffortAutoClose = () => {
    if (effortAutoCloseTimer) {
      clearTimeout(effortAutoCloseTimer);
      effortAutoCloseTimer = 0;
    }
  };

  const closeEffortPopover = (immediate) => {
    const isImmediate = immediate === true;
    cancelEffortAutoClose();
    if (effortPopoverOwner?.stopLoop) {
      try { effortPopoverOwner.stopLoop(); } catch {}
    }
    if (effortPopoverOwner?.effortBtn?.isConnected) {
      effortPopoverOwner.effortBtn.setAttribute('aria-expanded', 'false');
    }
    if (effortPopoverEl) {
      const closing = effortPopoverEl;
      effortPopoverEl = null;
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closing, { immediate: isImmediate, timeoutMs: 200 });
      } else {
        try { closing.remove(); } catch {}
      }
    }
    effortPopoverOwner = null;
  };

  const scheduleTriggerRefresh = (btn) => {
    Hakiaura.scheduleSync?.();
    requestAnimationFrame(() => {
      if (!Hakiaura.destroyed && btn?.isConnected) {
        btn.removeAttribute('data-hakiaura-model-sig');
        renderTrigger(btn);
      }
    });
    setTimeout(() => {
      if (!Hakiaura.destroyed && btn?.isConnected) {
        btn.removeAttribute('data-hakiaura-model-sig');
        renderTrigger(btn);
      }
    }, 90);
  };

  const applyEffortVariant = (btn, variant, opts = null) => {
    if (!btn || !btn.isConnected || !variant?.option) return;
    const raw = getRawLabel(btn);
    const parsed = parseModelTriggerLabel(raw, btn);
    const state = resolveControlState(btn, raw, parsed, true);
    if (state.isDisabled || !state.fp) return;

    const slug = slugFromBaseName(variant.base || state.activeBase);
    if (state.isOrchActive) {
      if (typeof state.fp.orchestratorPick?.select !== 'function' || variant.option.value === undefined) return;
      try {
        state.fp.orchestratorPick.select(variant.option.value);
        lastOrchPlannerValue = variant.option.value;
      } catch (err) {
        console.warn('[hakiaura] orchestratorPick.select failed:', err);
      }
      if (variant.effortId) {
        const shortSlug = slugFromBaseName(stripBrandPrefix(variant.base || state.activeBase));
        if (shortSlug) rememberFamilyEffort(`orch-${shortSlug}`, variant.effortId);
        if (slug) rememberFamilyEffort(slug, variant.effortId);
      }
    } else {
      if (typeof state.fp.setSelectedModel !== 'function') return;
      try {
        state.fp.setSelectedModel(variant.option);
      } catch (err) {
        console.warn('[hakiaura] setSelectedModel failed:', err);
      }
      if (slug && variant.effortId) rememberFamilyEffort(slug, variant.effortId);
    }

    const keepOpen = opts?.keepOpen === true;
    const closeDelayMs = typeof opts?.closeDelayMs === 'number' ? opts.closeDelayMs : 0;
    cancelEffortAutoClose();
    if (!keepOpen) {
      if (closeDelayMs > 0) {
        const popSnapshot = effortPopoverEl;
        effortAutoCloseTimer = setTimeout(() => {
          effortAutoCloseTimer = 0;
          if (effortPopoverEl && effortPopoverEl === popSnapshot) {
            closeEffortPopover();
          }
        }, closeDelayMs);
      } else {
        closeEffortPopover();
      }
    }
    scheduleTriggerRefresh(btn);
  };

  const pickPreferredFromList = (options, baseKey, preferredEffortId) => {
    const family = options.filter((o) => {
      if (isNonSelectableOption(o) || isOrchestratorOption(o)) return false;
      return parseOptionLabel(o.label || o.modelId || '').baseKey === baseKey;
    });
    if (!family.length) return null;
    if (preferredEffortId) {
      const exact = family.find((o) => normalizeMemoryEffortId(parseOptionLabel(o.label || o.modelId || '').meta) === preferredEffortId);
      if (exact) return exact;
    }
    const byHigh = family.find((o) => normalizeMemoryEffortId(parseOptionLabel(o.label || o.modelId || '').meta) === 'high');
    if (byHigh) return byHigh;
    const byMed = family.find((o) => normalizeMemoryEffortId(parseOptionLabel(o.label || o.modelId || '').meta) === 'medium');
    return byMed || family[0];
  };

  const toggleOrchestrator = (btn) => {
    if (!btn || !btn.isConnected) return;
    const raw = getRawLabel(btn);
    const parsed = parseModelTriggerLabel(raw, btn);
    const state = resolveControlState(btn, raw, parsed, true);
    if (state.isDisabled || !state.canToggleOrch || !state.fp) return;

    closeEffortPopover();

    if (!state.isOrchActive) {
      const curEffortId = normalizeMemoryEffortId(state.activeMeta);
      let chosenPlanner = pickPreferredFromList(state.planners, state.activeBaseKey, curEffortId);
      let usedFallback = false;
      if (!chosenPlanner) {
        usedFallback = true;
        chosenPlanner =
          (lastOrchPlannerValue !== null ? state.planners.find((p) => p.value === lastOrchPlannerValue) : null) ||
          (state.fp.orchestratorPick?.model !== undefined
            ? state.planners.find((p) => p.value === state.fp.orchestratorPick.model)
            : null) ||
          (state.fp.orchestratorDefaultPlanner
            ? state.planners.find((p) => isSameOption(p, state.fp.orchestratorDefaultPlanner))
            : null) ||
          state.planners[0];
      }
      lastPreOrchState = {
        baseKey: state.activeBaseKey,
        effortId: curEffortId,
        usedFallback,
      };
      if (chosenPlanner && chosenPlanner.value !== undefined) {
        try {
          state.fp.orchestratorPick.select(chosenPlanner.value);
          lastOrchPlannerValue = chosenPlanner.value;
        } catch (err) {
          console.warn('[hakiaura] orchestratorPick.select failed:', err);
        }
      }
      try {
        state.fp.setSelectedModel(state.canonicalOrchOpt);
      } catch (err) {
        console.warn('[hakiaura] setSelectedModel(orch) failed:', err);
      }
    } else {
      if (state.activePlannerOpt?.value !== undefined) {
        lastOrchPlannerValue = state.activePlannerOpt.value;
      }
      const curEffortId = normalizeMemoryEffortId(state.activeMeta);
      let targetDirect = null;
      if (lastPreOrchState?.usedFallback && lastPreOrchState.baseKey) {
        targetDirect = pickPreferredFromList(state.opts, lastPreOrchState.baseKey, lastPreOrchState.effortId);
      }
      if (!targetDirect && state.activeBaseKey) {
        targetDirect = pickPreferredFromList(state.opts, state.activeBaseKey, curEffortId);
      }
      if (!targetDirect) {
        targetDirect = state.opts.find((o) => !isOrchestratorOption(o)) || null;
      }
      lastPreOrchState = null;
      if (targetDirect) {
        try {
          state.fp.setSelectedModel(targetDirect);
        } catch (err) {
          console.warn('[hakiaura] setSelectedModel(direct) failed:', err);
        }
      }
    }

    scheduleTriggerRefresh(btn);
  };

  const EFFORT_WAVE_STATUS_LABELS = ['IDLE PULSE', 'BALANCED SYNC', 'DEEP RESONANCE', 'OVERDRIVE ✦'];

  const computeEffortVisualTier = (variant, idx, total) => {
    if (total <= 1 || idx <= 0) return 0;
    if (variant?.isPeak || idx >= total - 1) return 3;
    const ratio = idx / (total - 1);
    return ratio < 0.45 ? 1 : 2;
  };

  const spawnEffortPeakSparks = (popover, ratio) => {
    const layer = popover.querySelector('.hakiaura-effort-sparks');
    if (!layer) return;
    const scopeBox = popover.querySelector('.hakiaura-effort-scope');
    if (scopeBox) {
      scopeBox.classList.remove('is-kicking');
      void scopeBox.offsetWidth;
      scopeBox.classList.add('is-kicking');
    }

    const xPct = 6 + Math.max(0, Math.min(1, ratio)) * 88;
    const count = 9;
    for (let i = 0; i < count; i += 1) {
      const s = document.createElement('span');
      const isStar = i % 3 === 0;
      s.className = `hakiaura-effort-spark${isStar ? ' is-star' : ''}`;
      if (isStar) s.textContent = '✦';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.42;
      const dist = 16 + Math.random() * 24;
      s.style.left = `${xPct.toFixed(1)}%`;
      s.style.top = '66%';
      s.style.setProperty('--spark-dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
      s.style.setProperty('--spark-dy', `${(Math.sin(angle) * dist - 5).toFixed(1)}px`);
      layer.appendChild(s);
      setTimeout(() => {
        try { s.remove(); } catch {}
      }, 580);
    }
  };

  const drawEffortWaveform = (canvas, scope, nowMs) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 260;
    const h = canvas.clientHeight || 46;
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const t = nowMs * 0.001;
    const lvl = scope.lvl;
    const tier = scope.tier;
    const { dotRgb, goldRgb, mutedColor, isLight } = scope.palette;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle oscilloscope reference grid & center baseline
    ctx.strokeStyle = `rgba(${dotRgb}, ${isLight ? 0.16 : 0.13})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const layers = tier === 0 ? 1 : tier === 1 ? 2 : 3;
    const speed = 1.5 + lvl * 5.3;
    const baseAmp = 3.2 + lvl * 13.0;

    for (let l = 0; l < layers; l += 1) {
      ctx.beginPath();
      const freq = 0.022 + lvl * 0.032 + l * 0.011;
      const amp = baseAmp * (1 - l * 0.24);
      const phase = t * (speed + l * 1.1) + l * 1.7;

      for (let x = 0; x <= w; x += 3) {
        const env = Math.sin((x / w) * Math.PI);
        const y =
          h / 2 +
          Math.sin(x * freq - phase) * amp * env +
          (tier >= 2 ? Math.sin(x * freq * 2.3 + phase * 1.4) * (amp * 0.34) * env : 0);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      if (tier === 0) {
        ctx.strokeStyle = mutedColor;
        ctx.globalAlpha = isLight ? 0.72 : 0.62;
        ctx.lineWidth = 1.4;
        ctx.shadowBlur = 0;
      } else if (tier === 3 && l === 0) {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, `rgba(${dotRgb}, 0.92)`);
        grad.addColorStop(0.55, `rgba(${goldRgb}, 1)`);
        grad.addColorStop(1, isLight ? `rgba(${goldRgb}, 0.95)` : '#fff7cf');
        ctx.strokeStyle = grad;
        ctx.globalAlpha = 1;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = `rgba(${goldRgb}, ${isLight ? 0.55 : 0.85})`;
        ctx.shadowBlur = isLight ? 6 : 10;
      } else {
        const alpha = l === 0 ? 0.95 : Math.max(0.22, 0.52 - l * 0.14);
        const rgb = l === 0 ? dotRgb : (tier === 3 ? goldRgb : dotRgb);
        ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
        ctx.globalAlpha = 1;
        ctx.lineWidth = l === 0 ? 1.9 : 1.25;
        ctx.shadowColor = `rgba(${dotRgb}, ${isLight ? 0.38 : 0.65})`;
        ctx.shadowBlur = l === 0 ? (isLight ? 5 : 8) : 0;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Floating resonance sparks along crest at peak tier
    if (tier === 3) {
      for (let p = 0; p < 6; p += 1) {
        const px = ((t * (54 + p * 13) + p * 47) % Math.max(12, w - 16)) + 8;
        const env = Math.sin((px / w) * Math.PI);
        const py = h / 2 + Math.sin(px * 0.06 - t * 6.4 + p) * 13.5 * env;
        ctx.fillStyle = p % 2 === 0 ? `rgba(${goldRgb}, 0.95)` : (isLight ? `rgba(${dotRgb}, 0.95)` : '#ffffff');
        ctx.beginPath();
        ctx.arc(px, py, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  };

  const positionEffortPopover = (popover, anchorBtn) => {
    if (!popover || !anchorBtn || !anchorBtn.isConnected) return;
    const ar = anchorBtn.getBoundingClientRect();
    const pr = popover.getBoundingClientRect();
    const pad = 12;
    const gap = 8;
    let left = ar.left + ar.width / 2 - pr.width / 2;
    left = Math.max(pad, Math.min(window.innerWidth - pr.width - pad, left));
    let top = ar.top - pr.height - gap;
    let placement = 'top';
    if (top < pad) {
      top = ar.bottom + gap;
      placement = 'bottom';
    }
    popover.setAttribute('data-placement', placement);
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  };

  const openEffortPopover = (triggerBtn, effortBtn) => {
    if (!triggerBtn || !effortBtn || !triggerBtn.isConnected || !effortBtn.isConnected) return;
    if (effortPopoverEl && effortPopoverOwner?.effortBtn === effortBtn) {
      closeEffortPopover();
      return;
    }
    closeEffortPopover(true);

    const raw = getRawLabel(triggerBtn);
    const parsed = parseModelTriggerLabel(raw, triggerBtn);
    const state = resolveControlState(triggerBtn, raw, parsed, true);
    if (state.isDisabled || state.variants.length <= 1) return;

    const variants = state.variants;
    const total = variants.length;
    const initialIdx = state.activeVariantIdx >= 0 ? state.activeVariantIdx : 0;

    const popover = document.createElement('div');
    popover.className = EFFORT_POPOVER_CLASS;
    popover.setAttribute('data-hakiaura-own', '1');
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', t('modelBadge.effortMenuAria'));
    popover.setAttribute('data-hakiaura-model-tone', parsed.tone);
    popover.setAttribute('data-tier-count', String(total));
    popover.style.setProperty('--hakiaura-effort-count', String(total));
    // Adaptive width so 2-3 tiers stay compact and 5+ tiers never crowd labels
    const popWidth = total <= 3 ? 276 : total === 4 ? 296 : Math.min(368, 252 + total * 15);
    popover.style.width = `${popWidth}px`;

    // Mirror active model color tokens onto portal popover
    const cs = getComputedStyle(triggerBtn);
    const rootCs = getComputedStyle(document.documentElement);
    const dot = cs.getPropertyValue('--hakiaura-model-dot').trim();
    const ink = cs.getPropertyValue('--hakiaura-model-ink').trim();
    const dotRgb = cs.getPropertyValue('--hakiaura-model-dot-rgb').trim() || parseColorToRgbStr(dot) || '92, 224, 158';
    const goldRgb = rootCs.getPropertyValue('--hakiaura-gold-rgb').trim() || '235, 201, 117';
    const mutedColor = rootCs.getPropertyValue('--muted-foreground').trim() || '#7d9681';
    const isLight = document.documentElement.getAttribute('data-hakiaura-scheme') === 'light';
    if (dot) popover.style.setProperty('--hakiaura-model-dot', dot);
    if (ink) popover.style.setProperty('--hakiaura-model-ink', ink);
    if (dotRgb) popover.style.setProperty('--hakiaura-model-dot-rgb', dotRgb);

    const sparksLayer = document.createElement('div');
    sparksLayer.className = 'hakiaura-effort-sparks';
    sparksLayer.setAttribute('aria-hidden', 'true');
    popover.appendChild(sparksLayer);

    // Header: Eyebrow + Model pill on left, live current level readout on right
    const head = document.createElement('div');
    head.className = 'hakiaura-effort-pop-head';

    const headLeft = document.createElement('div');
    headLeft.className = 'hakiaura-effort-pop-head-left';
    const headTitle = document.createElement('span');
    headTitle.className = 'hakiaura-effort-pop-title';
    headTitle.textContent = t('modelBadge.effortMenuTitle');
    const headModel = document.createElement('span');
    headModel.className = 'hakiaura-effort-pop-model';
    headModel.textContent = state.isOrchActive
      ? `${t('modelBadge.orchestrator')} · ${state.modelShortName}`
      : state.modelShortName;
    headLeft.append(headTitle, headModel);

    const readout = document.createElement('div');
    readout.className = 'hakiaura-effort-pop-readout';
    const peakStar = document.createElement('span');
    peakStar.className = 'hakiaura-effort-peak-star';
    peakStar.setAttribute('aria-hidden', 'true');
    peakStar.textContent = '✦';
    const readoutText = document.createElement('span');
    readoutText.className = 'hakiaura-effort-readout-text';
    readout.append(peakStar, readoutText);

    head.append(headLeft, readout);
    popover.appendChild(head);

    // Neural Waveform Oscilloscope Viewport
    const scopeBox = document.createElement('div');
    scopeBox.className = 'hakiaura-effort-scope';
    const canvas = document.createElement('canvas');
    canvas.className = 'hakiaura-effort-wave-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const scopeTag = document.createElement('span');
    scopeTag.className = 'hakiaura-effort-scope-tag';
    scopeTag.setAttribute('aria-hidden', 'true');
    const scopeHz = document.createElement('span');
    scopeHz.className = 'hakiaura-effort-scope-hz';
    scopeHz.setAttribute('aria-hidden', 'true');
    scopeBox.append(canvas, scopeTag, scopeHz);
    popover.appendChild(scopeBox);

    // Precision Magnetic Slider Track
    const trackWrap = document.createElement('div');
    trackWrap.className = 'hakiaura-effort-track-wrap';
    trackWrap.setAttribute('role', 'slider');
    trackWrap.setAttribute('tabindex', '0');
    trackWrap.setAttribute('aria-label', t('modelBadge.effortMenuAria'));
    trackWrap.setAttribute('aria-valuemin', '1');
    trackWrap.setAttribute('aria-valuemax', String(total));

    const rail = document.createElement('div');
    rail.className = 'hakiaura-effort-rail';
    const fill = document.createElement('div');
    fill.className = 'hakiaura-effort-fill';
    const dotsWrap = document.createElement('div');
    dotsWrap.className = 'hakiaura-effort-dots';
    const dotNodes = [];
    for (let i = 0; i < total; i += 1) {
      const d = document.createElement('span');
      d.className = 'hakiaura-effort-notch';
      const r = total <= 1 ? 0 : i / (total - 1);
      d.style.setProperty('--notch-r', r.toFixed(6));
      dotsWrap.appendChild(d);
      dotNodes.push(d);
    }
    rail.append(fill, dotsWrap);

    const thumb = document.createElement('div');
    thumb.className = 'hakiaura-effort-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    const thumbCore = document.createElement('span');
    thumbCore.className = 'hakiaura-effort-thumb-core';
    thumbCore.textContent = '✦';
    thumb.appendChild(thumbCore);

    trackWrap.append(rail, thumb);
    popover.appendChild(trackWrap);

    // Aligned Step Labels Row (pixel-aligned to each notch for 2 / 3 / 4 / 5+ tiers)
    const stepsRow = document.createElement('div');
    stepsRow.className = 'hakiaura-effort-steps';
    const stepBtns = variants.map((variant, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hakiaura-effort-step-btn';
      btn.textContent = localizeEffortDisplay(variant.effortDisplay);
      const r = total <= 1 ? 0 : idx / (total - 1);
      btn.style.setProperty('--step-r', r.toFixed(6));
      if (idx === 0) btn.setAttribute('data-edge', 'start');
      else if (idx === total - 1) btn.setAttribute('data-edge', 'end');
      else btn.setAttribute('data-edge', 'mid');
      stepsRow.appendChild(btn);
      return btn;
    });
    popover.appendChild(stepsRow);

    // Interactive Slider & Oscilloscope State
    let curIdx = initialIdx;
    let dragging = false;
    let stopped = false;
    let frameHandle = 0;
    const prefersReducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    const scopeState = {
      lvl: total <= 1 ? 0 : initialIdx / (total - 1),
      tier: computeEffortVisualTier(variants[initialIdx], initialIdx, total),
      palette: { dotRgb, goldRgb, mutedColor, isLight },
    };

    const requestAnimFrame = (cb) =>
      (Hakiaura.motion?.requestFrame ? Hakiaura.motion.requestFrame(cb) : requestAnimationFrame(cb));
    const cancelAnimFrame = (id) => {
      if (!id) return;
      if (Hakiaura.motion?.cancelFrame) Hakiaura.motion.cancelFrame(id);
      else cancelAnimationFrame(id);
    };

    const renderVisual = (ratio, activeIdx, shouldSpark = false) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      const safeIdx = Math.max(0, Math.min(total - 1, activeIdx));
      const variant = variants[safeIdx];
      const tier = computeEffortVisualTier(variant, safeIdx, total);
      const localized = localizeEffortDisplay(variant.effortDisplay);
      const hz = Math.round(12 + Math.pow(clamped, 1.35) * 132);

      popover.setAttribute('data-visual-tier', String(tier));
      popover.style.setProperty('--effort-ratio', clamped.toFixed(4));
      popover.style.setProperty('--effort-pct', `${(clamped * 100).toFixed(2)}%`);

      readoutText.textContent = localized;
      scopeTag.textContent = EFFORT_WAVE_STATUS_LABELS[tier] || EFFORT_WAVE_STATUS_LABELS[0];
      scopeHz.textContent = `${hz} Hz`;

      trackWrap.setAttribute('aria-valuenow', String(safeIdx + 1));
      trackWrap.setAttribute('aria-valuetext', localized);

      dotNodes.forEach((d, i) => d.classList.toggle('is-lit', i <= safeIdx && tier >= 1));
      stepBtns.forEach((b, i) => {
        b.classList.toggle('is-active', i === safeIdx);
        b.setAttribute('aria-pressed', i === safeIdx ? 'true' : 'false');
      });

      scopeState.lvl = clamped;
      scopeState.tier = tier;
      if (prefersReducedMotion || document.hidden || Hakiaura.isSleeping?.()) {
        drawEffortWaveform(canvas, scopeState, performance.now());
      }
      if (shouldSpark && tier === 3) {
        spawnEffortPeakSparks(popover, clamped);
      }
    };

    const commitIdx = (nextIdx, commitOpts = null) => {
      const safeIdx = Math.max(0, Math.min(total - 1, nextIdx));
      const changed = safeIdx !== curIdx;
      curIdx = safeIdx;
      const ratio = total <= 1 ? 0 : safeIdx / (total - 1);
      const variant = variants[safeIdx];
      const tier = computeEffortVisualTier(variant, safeIdx, total);
      const spark = commitOpts?.spark !== false && tier === 3;
      renderVisual(ratio, safeIdx, spark);
      if (changed) {
        const keepOpen = commitOpts?.keepOpen === true;
        const closeDelayMs = keepOpen ? 0 : (tier === 3 ? 380 : 220);
        applyEffortVariant(triggerBtn, variant, { keepOpen, closeDelayMs });
      }
    };

    stepBtns.forEach((btn, idx) => {
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        cancelEffortAutoClose();
        commitIdx(idx, { keepOpen: false, spark: true });
      });
    });

    const ratioFromClientX = (clientX) => {
      const rect = trackWrap.getBoundingClientRect();
      const pad = 10;
      const usable = Math.max(1, rect.width - pad * 2);
      return Math.max(0, Math.min(1, (clientX - rect.left - pad) / usable));
    };

    const nearestIdxFromRatio = (r) => Math.round(r * (total - 1));

    trackWrap.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      cancelEffortAutoClose();
      dragging = true;
      trackWrap.classList.add('is-dragging');
      trackWrap.focus?.();
      try { trackWrap.setPointerCapture?.(ev.pointerId); } catch {}

      const r = ratioFromClientX(ev.clientX);
      const idx = nearestIdxFromRatio(r);
      renderVisual(r, idx, false);
    });

    trackWrap.addEventListener('pointermove', (ev) => {
      if (!dragging) return;
      const r = ratioFromClientX(ev.clientX);
      const idx = nearestIdxFromRatio(r);
      const notch = total <= 1 ? 0 : idx / (total - 1);
      const dist = Math.abs(r - notch);
      // Gentle magnetic detent pull around each available model tier
      const magnetized = dist < 0.065 ? notch + (r - notch) * 0.25 : r;
      renderVisual(magnetized, idx, false);
    });

    const finishDrag = (ev) => {
      if (!dragging) return;
      dragging = false;
      trackWrap.classList.remove('is-dragging');
      const r = ratioFromClientX(ev.clientX);
      const idx = nearestIdxFromRatio(r);
      commitIdx(idx, { keepOpen: false, spark: true });
    };

    trackWrap.addEventListener('pointerup', finishDrag);
    trackWrap.addEventListener('pointercancel', finishDrag);

    // Wheel cycling directly inside the popover (keeps open for smooth multi-step scrolling)
    let lastPopWheelAt = 0;
    popover.addEventListener('wheel', (ev) => {
      if (!ev.deltaY && !ev.deltaX) return;
      ev.preventDefault();
      ev.stopPropagation();
      const now = performance.now();
      if (now - lastPopWheelAt < 110) return;
      lastPopWheelAt = now;
      cancelEffortAutoClose();
      const delta = (ev.deltaY < 0 || ev.deltaX > 0) ? 1 : -1;
      const next = Math.max(0, Math.min(total - 1, curIdx + delta));
      if (next !== curIdx) commitIdx(next, { keepOpen: true, spark: true });
    }, { passive: false });

    popover.style.visibility = 'hidden';
    document.body.appendChild(popover);
    renderVisual(total <= 1 ? 0 : initialIdx / (total - 1), initialIdx, false);
    positionEffortPopover(popover, effortBtn);
    popover.style.visibility = '';

    // Oscilloscope animation loop (auto-stopped on dismiss / sleep / reduced-motion)
    const tickWaveform = (now) => {
      frameHandle = 0;
      if (stopped || !popover.isConnected || popover !== effortPopoverEl) return;
      if (!document.hidden && !Hakiaura.isSleeping?.()) {
        drawEffortWaveform(canvas, scopeState, now);
      }
      if (!prefersReducedMotion) {
        frameHandle = requestAnimFrame(tickWaveform);
      }
    };

    drawEffortWaveform(canvas, scopeState, performance.now());
    if (!prefersReducedMotion) {
      frameHandle = requestAnimFrame(tickWaveform);
    }

    const stopLoop = () => {
      stopped = true;
      cancelAnimFrame(frameHandle);
      frameHandle = 0;
    };

    effortPopoverEl = popover;
    effortPopoverOwner = {
      triggerBtn,
      effortBtn,
      stopLoop,
      stepBy: (delta) => {
        cancelEffortAutoClose();
        const next = Math.max(0, Math.min(total - 1, curIdx + delta));
        if (next !== curIdx) commitIdx(next, { keepOpen: true, spark: true });
      },
      jumpTo: (targetIdx) => {
        cancelEffortAutoClose();
        const safe = Math.max(0, Math.min(total - 1, targetIdx));
        if (safe !== curIdx) commitIdx(safe, { keepOpen: true, spark: true });
      },
      total,
    };
    effortBtn.setAttribute('aria-expanded', 'true');
  };

  const cycleEffortByStep = (triggerBtn, delta) => {
    if (!triggerBtn || !triggerBtn.isConnected || !delta) return;
    const raw = getRawLabel(triggerBtn);
    const parsed = parseModelTriggerLabel(raw, triggerBtn);
    const state = resolveControlState(triggerBtn, raw, parsed, true);
    if (state.isDisabled || state.variants.length <= 1 || state.activeVariantIdx < 0) return;
    const nextIdx = Math.max(0, Math.min(state.variants.length - 1, state.activeVariantIdx + delta));
    if (nextIdx === state.activeVariantIdx) return;
    applyEffortVariant(triggerBtn, state.variants[nextIdx]);
  };

  const onDocPointerDownForPopover = (ev) => {
    if (!effortPopoverEl) return;
    if (effortPopoverEl.contains(ev.target)) return;
    if (effortPopoverOwner?.effortBtn?.contains?.(ev.target)) return;
    closeEffortPopover();
  };

  const onDocKeyDownForPopover = (ev) => {
    if (!effortPopoverEl || !effortPopoverOwner) return;
    if (ev.key === 'Escape' || ev.key === 'Enter') {
      ev.preventDefault();
      ev.stopPropagation();
      const focusBack = effortPopoverOwner?.effortBtn;
      closeEffortPopover();
      focusBack?.focus?.();
      return;
    }
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      ev.stopPropagation();
      effortPopoverOwner.stepBy?.(1);
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      ev.stopPropagation();
      effortPopoverOwner.stepBy?.(-1);
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      ev.stopPropagation();
      effortPopoverOwner.jumpTo?.(0);
    } else if (ev.key === 'End') {
      ev.preventDefault();
      ev.stopPropagation();
      effortPopoverOwner.jumpTo?.((effortPopoverOwner.total || 1) - 1);
    }
  };

  const onWindowDismissPopover = () => {
    if (effortPopoverEl) closeEffortPopover();
  };

  document.addEventListener('pointerdown', onDocPointerDownForPopover, true);
  document.addEventListener('keydown', onDocKeyDownForPopover, true);
  window.addEventListener('resize', onWindowDismissPopover);
  window.addEventListener('blur', onWindowDismissPopover);

  const findModelControlsHost = (btn) => {
    const footer = btn.closest('.agy-composer-footer');
    if (!footer) return null;
    const attachBtn = findAttachButton(footer);
    const host = attachBtn ? findCommonAncestor([attachBtn, btn], footer) : (btn.parentElement || footer);
    if (!host) return null;
    let anchor = btn;
    while (anchor && anchor.parentElement && anchor.parentElement !== host) {
      anchor = anchor.parentElement;
    }
    if (!anchor || anchor.parentElement !== host) return null;
    return { host, anchor };
  };

  const ensureModelControls = (btn) => {
    let rec = controlsByTrigger.get(btn);
    if (!rec) {
      const wrap = document.createElement('span');
      wrap.className = CONTROLS_CLASS;
      wrap.setAttribute('data-hakiaura-own', '1');

      const effortBtn = document.createElement('button');
      effortBtn.type = 'button';
      effortBtn.className = EFFORT_BTN_CLASS;
      effortBtn.setAttribute('data-hakiaura-own', '1');
      effortBtn.setAttribute('aria-haspopup', 'dialog');
      effortBtn.setAttribute('aria-expanded', 'false');
      effortBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openEffortPopover(btn, effortBtn);
      });
      effortBtn.addEventListener('wheel', (ev) => {
        if (!ev.deltaY) return;
        const now = performance.now();
        if (now - rec.lastWheelAt < 140) {
          ev.preventDefault();
          return;
        }
        rec.lastWheelAt = now;
        ev.preventDefault();
        ev.stopPropagation();
        cycleEffortByStep(btn, ev.deltaY < 0 ? 1 : -1);
      }, { passive: false });

      const orchBtn = document.createElement('button');
      orchBtn.type = 'button';
      orchBtn.className = ORCH_BTN_CLASS;
      orchBtn.setAttribute('data-hakiaura-own', '1');
      orchBtn.setAttribute('aria-pressed', 'false');
      orchBtn.appendChild(createOrchGlyphSvg('hakiaura-orch-trigger-svg'));
      orchBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleOrchestrator(btn);
      });

      wrap.append(effortBtn, orchBtn);
      rec = { wrap, effortBtn, orchBtn, lastWheelAt: 0 };
      controlsByTrigger.set(btn, rec);
    }

    const placement = findModelControlsHost(btn);
    if (!placement) return null;
    const { host, anchor } = placement;
    if (rec.wrap.parentElement !== host || rec.wrap.previousElementSibling !== anchor) {
      host.insertBefore(rec.wrap, anchor.nextSibling);
    }
    return rec;
  };

  const removeModelControls = (btn) => {
    const rec = controlsByTrigger.get(btn);
    if (!rec) return;
    if (effortPopoverOwner?.triggerBtn === btn) closeEffortPopover();
    try { rec.wrap.remove(); } catch {}
    controlsByTrigger.delete(btn);
  };

  const syncModelControls = (btn, state) => {
    if (!state.splitActive) {
      removeModelControls(btn);
      btn.removeAttribute('data-hakiaura-split-controls');
      return false;
    }

    const rec = ensureModelControls(btn);
    if (!rec) {
      btn.removeAttribute('data-hakiaura-split-controls');
      return false;
    }

    btn.setAttribute('data-hakiaura-split-controls', '1');

    // Sync Effort keycap
    if (state.showEffortBtn) {
      rec.effortBtn.hidden = false;
      rec.effortBtn.disabled = state.isDisabled;
      if (state.isDisabled) rec.effortBtn.setAttribute('aria-disabled', 'true');
      else rec.effortBtn.removeAttribute('aria-disabled');
      rec.effortBtn.setAttribute('data-effort-tier', state.effortTier || '');
      const levelName = localizeEffortDisplay(state.effortDisplay);
      const effTip = `${t('modelBadge.effortTitle', { level: levelName })} · ${t('modelBadge.effortWheelHint')}`;
      rec.effortBtn.setAttribute('title', effTip);
      rec.effortBtn.setAttribute('aria-label', t('modelBadge.effortTitle', { level: levelName }));
      rec.effortBtn.replaceChildren(
        buildGemsNode(state.effortLit, state.effortTotal, state.effortTier, ''),
      );
    } else {
      rec.effortBtn.hidden = true;
      if (effortPopoverOwner?.triggerBtn === btn) closeEffortPopover();
    }

    // Sync Orchestrator toggle keycap
    if (state.showOrchBtn) {
      rec.orchBtn.hidden = false;
      rec.orchBtn.disabled = state.isDisabled;
      if (state.isDisabled) rec.orchBtn.setAttribute('aria-disabled', 'true');
      else rec.orchBtn.removeAttribute('aria-disabled');
      rec.orchBtn.setAttribute('aria-pressed', state.isOrchActive ? 'true' : 'false');
      const orchTip = state.isOrchActive
        ? (state.orchPlannerPreview ? t('modelBadge.orchDisable', { planner: state.orchPlannerPreview }) : t('modelBadge.orchOn'))
        : (state.orchPlannerPreview ? t('modelBadge.orchEnable', { planner: state.orchPlannerPreview }) : t('modelBadge.orchOff'));
      rec.orchBtn.setAttribute('title', orchTip);
      rec.orchBtn.setAttribute('aria-label', orchTip);
    } else {
      rec.orchBtn.hidden = true;
    }

    return true;
  };

  const parseColorToRgbStr = (str) => {
    const s = String(str || '').trim();
    if (!s) return '';
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      const n = parseInt(h, 16);
      return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    }
    const rgb = s.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (rgb) return `${Math.round(parseFloat(rgb[1]))}, ${Math.round(parseFloat(rgb[2]))}, ${Math.round(parseFloat(rgb[3]))}`;
    return '';
  };

  const mirroredCards = new WeakMap();
  const mirroredBtns = new WeakMap();
  let themeEpoch = 0;

  const syncCardToneAttrs = (btn, parsed, force = false) => {
    const card = btn.closest('.surface-composer-card');
    if (!card) return;
    if (card.getAttribute('data-hakiaura-model-tone') !== parsed.tone) {
      card.setAttribute('data-hakiaura-model-tone', parsed.tone);
    }
    if (parsed.isOrchestrator) {
      if (card.getAttribute('data-hakiaura-orchestrator') !== '1') {
        card.setAttribute('data-hakiaura-orchestrator', '1');
      }
    } else if (card.hasAttribute('data-hakiaura-orchestrator')) {
      card.removeAttribute('data-hakiaura-orchestrator');
    }
    const mirrorKey = `${parsed.tone}|${parsed.isOrchestrator ? 1 : 0}|${themeEpoch}`;
    if (!force && mirroredCards.get(card) === mirrorKey && mirroredBtns.get(btn) === mirrorKey) return;
    mirroredCards.set(card, mirrorKey);
    mirroredBtns.set(btn, mirrorKey);
    // Live bridge: mirror trigger's compiled --hakiaura-model-dot onto the card & trigger RGB var
    // so hot-reload works immediately even before the sidecar process restarts
    queueMicrotask(() => {
      if (!btn.isConnected || !card.isConnected) return;
      const cs = getComputedStyle(btn);
      const dot = cs.getPropertyValue('--hakiaura-model-dot').trim();
      const ink = cs.getPropertyValue('--hakiaura-model-ink').trim();
      const rgb = parseColorToRgbStr(dot);
      if (dot) card.style.setProperty('--hakiaura-model-dot', dot);
      if (ink) card.style.setProperty('--hakiaura-model-ink', ink);
      if (rgb) {
        btn.style.setProperty('--hakiaura-model-dot-rgb', rgb);
        card.style.setProperty('--hakiaura-model-dot-rgb', rgb);
      }
    });
  };

  const resolveFallbackIconUri = (ctrlState) => {
    const candidates = [
      ctrlState?.activePlannerOpt?.iconDetails?.uri,
      ctrlState?.activeOpt?.iconDetails?.uri,
      ctrlState?.canonicalOrchOpt?.iconDetails?.uri,
      ctrlState?.fp?.selectedModel?.iconDetails?.uri,
    ];
    for (let i = 0; i < candidates.length; i += 1) {
      const uri = typeof candidates[i] === 'string' ? candidates[i].trim() : '';
      if (uri) return uri;
    }
    return '';
  };

  const hasNativeBrandIcon = (btn) => Boolean(
    btn.querySelector(
      ':scope > [data-testid="model-selector-icon"]:not([data-hakiaura-own="1"]), ' +
      ':scope > [data-icon]:not([data-hakiaura-own="1"]), ' +
      ':scope > img:not([data-hakiaura-own="1"]), ' +
      ':scope > svg:not(:last-of-type)',
    ),
  );

  const renderTrigger = (btn) => {
    if (!btn || !btn.isConnected) return;
    const raw = getRawLabel(btn);
    if (!raw) return;

    const existingDisplay = btn.querySelector(`:scope > .${DISPLAY_CLASS}`);
    const existingOrch = btn.querySelector(`:scope > .${ORCH_CLASS}`);
    const existingIcon = btn.querySelector(`:scope > .${ICON_CLASS}`);
    const parsed = parseModelTriggerLabel(raw, btn);
    const ctrlState = resolveControlState(btn, raw, parsed, false);
    if (ctrlState.isOrchActive && ctrlState.activeBase) {
      if (parsed.tone === 'default') parsed.tone = classifyTone(ctrlState.activeBase);
      if (!parsed.modelName) parsed.modelName = ctrlState.modelShortName;
    }

    const nativeIconPresent = hasNativeBrandIcon(btn);
    const fallbackIconUri = nativeIconPresent ? '' : resolveFallbackIconUri(ctrlState);

    const sig = [
      raw,
      ctrlState.effortTotal,
      ctrlState.effortLit,
      ctrlState.effortTier,
      ctrlState.effortDisplay,
      ctrlState.isOrchActive ? 1 : 0,
      ctrlState.showEffortBtn ? 1 : 0,
      ctrlState.showOrchBtn ? 1 : 0,
      ctrlState.orchPlannerPreview,
      ctrlState.isDisabled ? 1 : 0,
      nativeIconPresent ? '1' : '0',
      fallbackIconUri,
    ].join('|');

    const splitMounted = syncModelControls(btn, ctrlState);
    const showInlineOrch = parsed.isOrchestrator && !(splitMounted && ctrlState.showOrchBtn);
    const hideInlineEffort = Boolean(splitMounted && ctrlState.showEffortBtn);

    if (
      btn.dataset.hakiauraModelSig === sig &&
      existingDisplay &&
      Boolean(existingOrch) === showInlineOrch &&
      Boolean(existingIcon) === Boolean(fallbackIconUri)
    ) {
      syncCardToneAttrs(btn, parsed);
      return;
    }

    // Inline Orchestrator emblem only shown as fallback when split toggle keycap isn't mounted
    if (showInlineOrch) {
      if (!existingOrch) {
        const orch = createOrchPill();
        btn.insertBefore(orch, btn.firstChild);
      } else if (existingOrch !== btn.firstChild) {
        btn.insertBefore(existingOrch, btn.firstChild);
      }
    } else if (existingOrch) {
      existingOrch.remove();
    }

    const display = existingDisplay || document.createElement('span');
    display.className = DISPLAY_CLASS;
    display.setAttribute('data-hakiaura-own', '1');
    display.setAttribute('aria-hidden', 'true');
    display.replaceChildren(buildDisplayNodes(parsed, hideInlineEffort));

    const chevron = btn.querySelector(':scope > svg:last-of-type');
    if (chevron) {
      if (display.parentNode !== btn || display.nextElementSibling !== chevron) {
        btn.insertBefore(display, chevron);
      }
    } else if (display.parentNode !== btn) {
      btn.appendChild(display);
    }

    // Restore brand emblem when host omits triggerIconDetails (e.g. collapsed Orchestrator mode)
    if (fallbackIconUri) {
      const iconEl = existingIcon || document.createElement('img');
      if (!existingIcon) {
        iconEl.className = ICON_CLASS;
        iconEl.setAttribute('data-hakiaura-own', '1');
        iconEl.setAttribute('alt', '');
        iconEl.setAttribute('aria-hidden', 'true');
        iconEl.setAttribute('draggable', 'false');
        iconEl.setAttribute('referrerpolicy', 'no-referrer');
        iconEl.width = 14;
        iconEl.height = 14;
        iconEl.addEventListener('error', () => {
          try { iconEl.remove(); } catch {}
        });
      }
      if (iconEl.getAttribute('src') !== fallbackIconUri) {
        iconEl.setAttribute('src', fallbackIconUri);
      }
      if (iconEl.parentNode !== btn || iconEl.nextElementSibling !== display) {
        btn.insertBefore(iconEl, display);
      }
    } else if (existingIcon) {
      existingIcon.remove();
    }

    btn.setAttribute('data-hakiaura-model-styled', '1');
    btn.setAttribute('data-hakiaura-model-tone', parsed.tone);
    btn.setAttribute('data-hakiaura-model-sig', sig);
    if (ctrlState.isOrchActive) {
      btn.setAttribute('data-hakiaura-orchestrator', '1');
    } else {
      btn.removeAttribute('data-hakiaura-orchestrator');
    }
    syncCardToneAttrs(btn, parsed);
    Hakiaura.models?.notifyToneChanged?.(btn);
  };

  const ensureTriggerObserved = (btn) => {
    if (!btn || triggerObservers.has(btn) || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver((records) => {
      if (Hakiaura.destroyed) return;
      const onlyOwnChildChanges = records.every((r) => {
        if (r.type !== 'childList') return false;
        const nodes = [...r.addedNodes, ...r.removedNodes];
        return nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.getAttribute?.('data-hakiaura-own') === '1');
      });
      if (onlyOwnChildChanges) return;
      renderTrigger(btn);
    });
    obs.observe(btn, {
      attributes: true,
      attributeFilter: ['data-model-label', 'aria-disabled', 'disabled'],
      childList: true,
    });
    triggerObservers.set(btn, obs);
  };

  // ── Permission Level Semantic Tone Tagging (restricted / auto / full) ─────
  const classifyPermissionLevel = (btn) => {
    if (!btn || !btn.isConnected) return '';
    const textParts = [
      btn.textContent || '',
      btn.getAttribute('aria-label') || '',
      btn.getAttribute('title') || '',
      btn.getAttribute('data-tooltip-content') || '',
      btn.getAttribute('data-permission') || '',
      btn.getAttribute('data-mode') || '',
    ];
    const text = textParts.join(' ').replace(/\s+/g, ' ').trim();

    if (text) {
      // Check sandbox/auto-in-sandbox before broad "proceed" match
      if (/\b(proceed[-_\s]?in[-_\s]?sandbox)\b/i.test(text)) return 'auto';
      if (/\b(turbo|full(?:\s*access)?|unrestricted|always[-_\s]?(?:proceed|allow)|allow[-_\s]?all|bypass|yolo|danger[-_\s]?full[-_\s]?access)\b|完全|无限制|始终允许|全部权限/i.test(text)) {
        return 'full';
      }
      if (/\b(request[-_\s]?review|restricted|strict|review|ask|manual|safe|sandbox|limited|read[-_\s]?only)\b|受限|严格|审核|询问|手动|只读/i.test(text)) {
        return 'restricted';
      }
      if (/\b(auto(?:matic)?|agent[-_\s]?decides?|balanced|standard|default|workspace)\b|自动|智能|默认|标准/i.test(text)) {
        return 'auto';
      }
    }

    // Fallback: inspect host icon class / SVG geometry (Lock vs Shield vs ShieldAlert)
    const svg = btn.querySelector(':scope > svg:first-of-type') || btn.querySelector('svg');
    const btnCls = typeof btn.className === 'string' ? btn.className : '';
    const svgCls = svg ? (typeof svg.className?.baseVal === 'string' ? svg.className.baseVal : (svg.getAttribute('class') || '')) : '';
    const cls = `${btnCls} ${svgCls}`;
    const inner = svg ? (svg.innerHTML || '') : '';

    if (
      /\b(lucide-shield-alert|lucide-shield-off|lucide-triangle-alert|lucide-alert-triangle|lucide-flame|lucide-unlock|text-amber-|text-yellow-|text-orange-|text-warning)\b/i.test(cls) ||
      /M12\s+[789][vV]|M12\s+1[56]h|y1="[789]"/i.test(inner)
    ) {
      return 'full';
    }
    if (
      /\b(lucide-lock|lucide-shield-check|lucide-shield-ban|lucide-shield-x|text-green-|text-emerald-)\b/i.test(cls) ||
      Boolean(svg?.querySelector('rect')) ||
      /m9\s+12\s+2\s+2\s+4-4/i.test(inner)
    ) {
      return 'restricted';
    }
    if (svg) {
      const shapes = svg.querySelectorAll('path, line, circle, polyline, polygon').length;
      if (shapes >= 2) return 'full';
      if (shapes === 1) return 'auto';
    }
    if (/\b(lucide-shield-half|lucide-shield-ellipsis|lucide-shield-plus|lucide-sparkles|lucide-zap|lucide-bot|lucide-shield|text-blue-|text-sky-|text-cyan-)\b/i.test(cls)) {
      return 'auto';
    }
    return '';
  };

  const syncPermissionButton = (btn) => {
    if (!btn || !btn.isConnected) return;
    const level = classifyPermissionLevel(btn);
    if (level) {
      if (btn.getAttribute('data-hakiaura-perm-level') !== level) {
        btn.setAttribute('data-hakiaura-perm-level', level);
      }
    } else if (btn.hasAttribute('data-hakiaura-perm-level')) {
      btn.removeAttribute('data-hakiaura-perm-level');
    }
  };

  const ensurePermObserved = (btn) => {
    if (!btn || permObservers.has(btn) || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver(() => {
      if (Hakiaura.destroyed) return;
      syncPermissionButton(btn);
    });
    obs.observe(btn, {
      attributes: true,
      attributeFilter: ['aria-label', 'title', 'class', 'data-state', 'data-tooltip-content', 'data-permission', 'data-mode'],
      childList: true,
      subtree: true,
      characterData: true,
    });
    permObservers.set(btn, obs);
  };

  // ── Live Recording Audio Waveform Enhancement for Mic Button ───────────────
  const isMicRecording = (btn) => {
    if (!btn || !btn.isConnected) return false;
    if (btn.getAttribute('aria-pressed') === 'true') return true;
    const ds = (btn.getAttribute('data-state') || '').toLowerCase();
    if (ds === 'recording' || ds === 'active' || ds === 'on') return true;
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''}`.toLowerCase();
    if (/\b(stop|cancel|recording|listening)\b/.test(label)) return true;
    const cls = typeof btn.className === 'string' ? btn.className : '';
    if (/\b(text-red-|bg-red-|text-destructive|animate-pulse)\b/.test(cls)) return true;
    const innerSvg = btn.querySelector(':scope > svg');
    const svgCls = innerSvg && typeof innerSvg.className?.baseVal === 'string' ? innerSvg.className.baseVal : '';
    if (/\b(text-red-|fill-red-|animate-pulse)\b/.test(svgCls)) return true;
    return false;
  };

  const syncMicButton = (btn) => {
    if (!btn || !btn.isConnected) return;
    let waveWrap = btn.querySelector(`:scope > .${MIC_WAVE_CLASS}`);
    if (!waveWrap) {
      waveWrap = document.createElement('span');
      waveWrap.className = MIC_WAVE_CLASS;
      waveWrap.setAttribute('data-hakiaura-own', '1');
      waveWrap.setAttribute('aria-hidden', 'true');

      const dot = document.createElement('span');
      dot.className = 'hakiaura-mic-rec-dot';

      const bars = document.createElement('span');
      bars.className = 'hakiaura-mic-wave';
      for (let i = 0; i < 5; i += 1) {
        bars.appendChild(document.createElement('i'));
      }

      waveWrap.append(dot, bars);
      btn.appendChild(waveWrap);
    }

    const rec = isMicRecording(btn);
    let changed = false;
    if (rec) {
      if (btn.getAttribute('data-hakiaura-recording') !== '1') {
        btn.setAttribute('data-hakiaura-recording', '1');
        changed = true;
      }
    } else if (btn.hasAttribute('data-hakiaura-recording')) {
      btn.removeAttribute('data-hakiaura-recording');
      changed = true;
    }
    if (changed) {
      requestAnimationFrame(() => syncFooterInstruments());
      setTimeout(() => syncFooterInstruments(), 240);
    }
  };

  const ensureMicObserved = (btn) => {
    if (!btn || micObservers.has(btn) || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver(() => {
      if (Hakiaura.destroyed) return;
      syncMicButton(btn);
    });
    obs.observe(btn, {
      attributes: true,
      attributeFilter: ['aria-pressed', 'data-state', 'aria-label', 'title', 'class'],
      childList: true,
      subtree: true,
    });
    micObservers.set(btn, obs);
  };

  // ── Non-Invasive Footer Tagging: Left "+" Attach Key & Right Aux Tray Bg ───
  const findCommonAncestor = (els, stopAt) => {
    if (!els.length) return null;
    let node = els[0].parentElement;
    while (node && node !== document.body) {
      if (els.every((el) => node.contains(el))) return node;
      if (node === stopAt) return stopAt;
      node = node.parentElement;
    }
    return stopAt || els[0].parentElement;
  };

  const findAttachButton = (footer) => {
    const byLabel = footer.querySelector('button[aria-label="Add context"], button[aria-label*="Attach" i], button[aria-label*="Add " i]');
    if (byLabel && !byLabel.matches(PRIMARY_ACTION_SEL) && !byLabel.matches(TRIGGER_SELECTOR)) {
      return byLabel;
    }
    const modelBtn = footer.querySelector(TRIGGER_SELECTOR);
    const allBtns = Array.from(footer.querySelectorAll('button'));
    for (let i = 0; i < allBtns.length; i += 1) {
      const b = allBtns[i];
      if (b === modelBtn) break;
      if (b.closest('[data-hakiaura-own="1"]')) continue;
      if (b.matches(PRIMARY_ACTION_SEL)) continue;
      if (b.matches(AUX_SELECTORS.join(', '))) continue;
      return b;
    }
    return null;
  };

  const schedulePositionTrayBg = (host) => {
    if (!host || !host.isConnected || trayPendingMeasure.has(host)) return;
    trayPendingMeasure.add(host);
    Hakiaura.measure(() => {
      trayPendingMeasure.delete(host);
      if (Hakiaura.destroyed || !host.isConnected) return;
      const auxBtns = (trayAuxBtnsMap.get(host) || []).filter((b) => b.isConnected);
      if (!auxBtns.length) return;
      const hr = host.getBoundingClientRect();
      if (hr.width < 10 || hr.height < 10) return;

      let minL = Infinity;
      let maxR = -Infinity;
      let minT = Infinity;
      let maxB = -Infinity;
      for (let i = 0; i < auxBtns.length; i += 1) {
        const r = auxBtns[i].getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.left < minL) minL = r.left;
        if (r.right > maxR) maxR = r.right;
        if (r.top < minT) minT = r.top;
        if (r.bottom > maxB) maxB = r.bottom;
      }
      if (!Number.isFinite(minL) || maxR <= minL) return;

      const padX = 4;
      const padY = 2;
      const left = Math.round((minL - hr.left - padX) * 10) / 10;
      const top = Math.round((minT - hr.top - padY) * 10) / 10;
      const width = Math.round((maxR - minL + padX * 2) * 10) / 10;
      const height = Math.round((maxB - minT + padY * 2) * 10) / 10;
      const prev = trayGeomCache.get(host);
      if (prev && prev.left === left && prev.top === top && prev.width === width && prev.height === height) return;
      trayGeomCache.set(host, { left, top, width, height });

      Hakiaura.mutate(() => {
        if (Hakiaura.destroyed || !host.isConnected) return;
        let bg = host.querySelector(`:scope > .${AUX_TRAY_BG_CLASS}`);
        if (!bg) {
          bg = document.createElement('span');
          bg.className = AUX_TRAY_BG_CLASS;
          bg.setAttribute('data-hakiaura-own', '1');
          bg.setAttribute('aria-hidden', 'true');
          host.insertBefore(bg, host.firstChild);
        }
        bg.style.left = `${left}px`;
        bg.style.top = `${top}px`;
        bg.style.width = `${width}px`;
        bg.style.height = `${height}px`;
      });
    });
  };

  const sameBtnList = (a, b) => {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  };

  const syncFooterInstruments = () => {
    const footers = document.querySelectorAll('.agy-composer-footer');
    const activeHosts = new Set();

    for (let f = 0; f < footers.length; f += 1) {
      const footer = footers[f];

      // 1. Tag left "+" attachment button reliably regardless of aria-label wording
      const attachBtn = findAttachButton(footer);
      footer.querySelectorAll('[data-hakiaura-attach-btn]').forEach((el) => {
        if (el !== attachBtn) el.removeAttribute('data-hakiaura-attach-btn');
      });
      if (attachBtn && attachBtn.getAttribute('data-hakiaura-attach-btn') !== '1') {
        attachBtn.setAttribute('data-hakiaura-attach-btn', '1');
      }

      // 2. Collect visible right auxiliary buttons (Permissions / Context Ring / Mic)
      const auxBtns = [];
      for (let i = 0; i < AUX_SELECTORS.length; i += 1) {
        const el = footer.querySelector(AUX_SELECTORS[i]);
        if (!el || !el.isConnected) continue;
        if (
          footer.getAttribute('data-hakiaura-prism-hud') === '1' &&
          AUX_SELECTORS[i] === '[data-testid="context-usage-indicator"]'
        ) {
          continue;
        }
        auxBtns.push(el);
      }
      if (auxBtns.length === 0) continue;

      auxBtns.forEach((b) => {
        if (b.getAttribute('data-hakiaura-aux-btn') !== '1') {
          b.setAttribute('data-hakiaura-aux-btn', '1');
        }
      });

      const host = findCommonAncestor(auxBtns, footer);
      if (!host) continue;
      activeHosts.add(host);
      if (host.getAttribute('data-hakiaura-aux-host') !== '1') {
        host.setAttribute('data-hakiaura-aux-host', '1');
      }

      // Ensure direct child wrappers containing aux buttons stay above z-index: 0 tray backdrop
      auxBtns.forEach((btn) => {
        let child = btn;
        while (child && child.parentElement && child.parentElement !== host) {
          child = child.parentElement;
        }
        if (child && child.parentElement === host && child.getAttribute('data-hakiaura-aux-layer') !== '1') {
          child.setAttribute('data-hakiaura-aux-layer', '1');
        }
      });

      const prevBtns = trayAuxBtnsMap.get(host);
      const btnsChanged = !sameBtnList(prevBtns, auxBtns);
      trayAuxBtnsMap.set(host, auxBtns);

      const isNewHost = !trayResizeCleanups.has(host);
      if (isNewHost || btnsChanged) {
        schedulePositionTrayBg(host);
      }

      if (isNewHost && typeof Hakiaura.observeResize === 'function') {
        const unsub = Hakiaura.observeResize(host, () => {
          if (!Hakiaura.destroyed) schedulePositionTrayBg(host);
        });
        trayResizeCleanups.set(host, unsub);
      }
    }

    // Clean up detached tray hosts
    for (const [host, unsub] of trayResizeCleanups.entries()) {
      if (!host.isConnected || !activeHosts.has(host)) {
        try { unsub?.(); } catch {}
        trayResizeCleanups.delete(host);
        try { host.querySelector(`:scope > .${AUX_TRAY_BG_CLASS}`)?.remove(); } catch {}
        try { host.removeAttribute('data-hakiaura-aux-host'); } catch {}
      }
    }
  };

  const syncAll = () => {
    if (Hakiaura.destroyed) return;

    const initialTriggers = document.querySelectorAll(TRIGGER_SELECTOR);
    const freshTriggers =
      initialTriggers.length > 0 &&
      !Array.from(initialTriggers).some((btn) => btn.hasAttribute('data-hakiaura-model-styled') || !getRawLabel(btn));
    if (freshTriggers && Hakiaura.shouldDeferMount?.('modelBadge')) return;

    for (const [btn, obs] of triggerObservers.entries()) {
      if (!btn.isConnected) {
        try { obs.disconnect(); } catch {}
        triggerObservers.delete(btn);
        removeModelControls(btn);
      }
    }
    for (const btn of Array.from(controlsByTrigger.keys())) {
      if (!btn.isConnected) removeModelControls(btn);
    }
    for (const [btn, obs] of permObservers.entries()) {
      if (!btn.isConnected) {
        try { obs.disconnect(); } catch {}
        permObservers.delete(btn);
      }
    }
    for (const [btn, obs] of micObservers.entries()) {
      if (!btn.isConnected) {
        try { obs.disconnect(); } catch {}
        micObservers.delete(btn);
      }
    }

    const triggers = document.querySelectorAll(TRIGGER_SELECTOR);
    for (let i = 0; i < triggers.length; i += 1) {
      const btn = triggers[i];
      ensureTriggerObserved(btn);
      renderTrigger(btn);
    }

    const permBtns = document.querySelectorAll(PERM_SELECTOR);
    for (let i = 0; i < permBtns.length; i += 1) {
      const btn = permBtns[i];
      ensurePermObserved(btn);
      syncPermissionButton(btn);
    }

    const mics = document.querySelectorAll(MIC_SELECTOR);
    for (let i = 0; i < mics.length; i += 1) {
      const btn = mics[i];
      ensureMicObserved(btn);
      syncMicButton(btn);
    }

    syncFooterInstruments();
  };

  const unsubTheme = Hakiaura.onThemeChange?.(() => {
    themeEpoch += 1;
    const triggers = document.querySelectorAll(TRIGGER_SELECTOR);
    for (let i = 0; i < triggers.length; i += 1) {
      const btn = triggers[i];
      const raw = getRawLabel(btn);
      if (raw) syncCardToneAttrs(btn, parseModelTriggerLabel(raw, btn), true);
    }
  });

  const unsubLocale = I18n?.onLocaleChange?.(() => {
    themeEpoch += 1;
    document.querySelectorAll(`.${ORCH_CLASS} > span`).forEach((el) => {
      el.textContent = t('modelBadge.orchestrator');
    });
    document.querySelectorAll(TRIGGER_SELECTOR).forEach((btn) => {
      btn.removeAttribute('data-hakiaura-model-sig');
      renderTrigger(btn);
    });
  }) || null;

  Hakiaura.subscribeSync(syncAll);
  Hakiaura.registerCleanup(() => {
    try { unsubTheme?.(); } catch {}
    unsubLocale?.();
    closeEffortPopover(true);
    document.removeEventListener('pointerdown', onDocPointerDownForPopover, true);
    document.removeEventListener('keydown', onDocKeyDownForPopover, true);
    window.removeEventListener('resize', onWindowDismissPopover);
    window.removeEventListener('blur', onWindowDismissPopover);
    for (const btn of Array.from(controlsByTrigger.keys())) {
      removeModelControls(btn);
    }
    for (const obs of triggerObservers.values()) {
      try { obs.disconnect(); } catch {}
    }
    triggerObservers.clear();
    for (const obs of permObservers.values()) {
      try { obs.disconnect(); } catch {}
    }
    permObservers.clear();
    for (const obs of micObservers.values()) {
      try { obs.disconnect(); } catch {}
    }
    micObservers.clear();
    for (const unsub of trayResizeCleanups.values()) {
      try { unsub?.(); } catch {}
    }
    trayResizeCleanups.clear();

    document.querySelectorAll(`.${DISPLAY_CLASS}, .${ICON_CLASS}, .${ORCH_CLASS}, .${CONTROLS_CLASS}, .${EFFORT_POPOVER_CLASS}, .${MIC_WAVE_CLASS}, .${AUX_TRAY_BG_CLASS}`).forEach((el) => {
      try { el.remove(); } catch {}
    });
    document.querySelectorAll(TRIGGER_SELECTOR).forEach((btn) => {
      btn.removeAttribute('data-hakiaura-model-styled');
      btn.removeAttribute('data-hakiaura-model-tone');
      btn.removeAttribute('data-hakiaura-model-sig');
      btn.removeAttribute('data-hakiaura-orchestrator');
      btn.removeAttribute('data-hakiaura-split-controls');
      btn.style.removeProperty('--hakiaura-model-dot-rgb');
    });
    document.querySelectorAll('.surface-composer-card').forEach((card) => {
      card.removeAttribute('data-hakiaura-model-tone');
      card.removeAttribute('data-hakiaura-orchestrator');
      card.style.removeProperty('--hakiaura-model-dot');
      card.style.removeProperty('--hakiaura-model-ink');
      card.style.removeProperty('--hakiaura-model-dot-rgb');
    });
    document.querySelectorAll('[data-hakiaura-recording]').forEach((el) => el.removeAttribute('data-hakiaura-recording'));
    document.querySelectorAll('[data-hakiaura-perm-level]').forEach((el) => el.removeAttribute('data-hakiaura-perm-level'));
    document.querySelectorAll('[data-hakiaura-attach-btn]').forEach((el) => el.removeAttribute('data-hakiaura-attach-btn'));
    document.querySelectorAll('[data-hakiaura-aux-btn]').forEach((el) => el.removeAttribute('data-hakiaura-aux-btn'));
    document.querySelectorAll('[data-hakiaura-aux-host]').forEach((el) => el.removeAttribute('data-hakiaura-aux-host'));
    document.querySelectorAll('[data-hakiaura-aux-layer]').forEach((el) => el.removeAttribute('data-hakiaura-aux-layer'));
  });

  syncAll();
})();
