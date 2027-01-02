/*
 * Hakiaura Shared Utilities, Single Model Registry & Declarative Preferences
 * - Hakiaura.color: unified CSS color parsing (replaces 5 duplicated parsers)
 * - Hakiaura.models: unified model tone classification, effort memory, and single
 *   shared MutationObserver on [data-testid="model-selector-trigger"]
 * - Hakiaura.prefs: declarative preference schema, defaults, reset, and pure-data search
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  // ── 1. Unified CSS Color Parser ───────────────────────────────────────────
  const parseRgb255 = (raw, fallback = null) => {
    const s = String(raw || '').trim();
    if (!s) return fallback;
    const mHex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (mHex) {
      const h = mHex[1];
      if (h.length === 3) {
        return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
      }
      const n = parseInt(h, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const mRgb = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i.exec(s);
    if (mRgb) {
      return [
        Math.max(0, Math.min(255, Math.round(Number(mRgb[1])))),
        Math.max(0, Math.min(255, Math.round(Number(mRgb[2])))),
        Math.max(0, Math.min(255, Math.round(Number(mRgb[3])))),
      ];
    }
    const mTriplet = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(s);
    if (mTriplet) {
      return [
        Math.min(255, Number(mTriplet[1])),
        Math.min(255, Number(mTriplet[2])),
        Math.min(255, Number(mTriplet[3])),
      ];
    }
    return fallback;
  };

  const parseRgb01 = (raw, fallback = null) => {
    const rgb = parseRgb255(raw, null);
    if (!rgb) return fallback;
    return [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
  };

  const toRgbStr = (raw, fallback = '') => {
    const rgb = parseRgb255(raw, null);
    return rgb ? `${rgb[0]}, ${rgb[1]}, ${rgb[2]}` : fallback;
  };

  // ── 2. Single Model Registry, Effort Memory & Shared Trigger Observer ─────
  const EFFORT_MEM_KEY = 'hakiaura-effort-memory-v1';

  const readEffortMemory = () => {
    try {
      const raw = localStorage.getItem(EFFORT_MEM_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const rememberFamilyEffort = (familyKey, effortId) => {
    const fk = String(familyKey || '').trim().toLowerCase();
    const ef = String(effortId || '').trim().toLowerCase();
    if (!fk || !ef) return;
    try {
      const mem = readEffortMemory();
      mem[fk] = ef;
      localStorage.setItem(EFFORT_MEM_KEY, JSON.stringify(mem));
    } catch {}
  };

  const getPreferredEffortForFamily = (familyKey) => {
    const fk = String(familyKey || '').trim().toLowerCase();
    if (!fk) return '';
    const mem = readEffortMemory();
    return typeof mem[fk] === 'string' ? mem[fk] : '';
  };

  const classifyTone = (label, dynamicTones = null) => {
    const s = String(label || '').trim().toLowerCase();
    if (!s) return 'default';
    if (/\bneon\b/.test(s)) return 'neon';
    if (/\bcarbon\b/.test(s)) return 'carbon';
    if (/\bhydrogen\b/.test(s)) return 'hydrogen';
    if (/\bhelium\b/.test(s)) return 'helium';
    if (/\bargon\b/.test(s)) return 'argon';
    if (/\bopus\b/.test(s)) return 'opus';
    if (/\bsonnet\b/.test(s)) return 'sonnet';
    if (/\bhaiku\b/.test(s)) return 'haiku';
    if (/\bclaude\b/.test(s)) return 'claude';
    if (/(?:^|[^a-z])deepseek(?=$|[^a-z])/.test(s)) return 'deepseek';
    if (/\bgemini\b/.test(s)) return 'gemini';
    if (Array.isArray(dynamicTones)) {
      for (let i = 0; i < dynamicTones.length; i += 1) {
        const tone = String(dynamicTones[i] || '').trim().toLowerCase();
        if (!tone) continue;
        const escaped = tone.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i').test(s)) {
          return tone;
        }
      }
    }
    return 'default';
  };

  // Single shared MutationObserver watching all [data-testid="model-selector-trigger"] nodes
  const triggerListeners = new Set();
  const observedTriggers = new Map(); // triggerEl -> MutationObserver

  const emitTriggerChange = (triggerEl) => {
    for (const cb of triggerListeners) {
      try {
        cb(triggerEl || null);
      } catch (err) {
        console.warn('[hakiaura] model trigger listener error:', err);
      }
    }
  };

  const syncModelTriggerObservers = () => {
    if (Hakiaura.destroyed || triggerListeners.size === 0) return;
    const activeSet = new Set(document.querySelectorAll('[data-testid="model-selector-trigger"]'));
    for (const [el, obs] of observedTriggers.entries()) {
      if (!el.isConnected || !activeSet.has(el)) {
        try { obs.disconnect(); } catch {}
        observedTriggers.delete(el);
      }
    }
    if (typeof MutationObserver !== 'function') return;
    for (const el of activeSet) {
      if (observedTriggers.has(el)) continue;
      const obs = new MutationObserver(() => emitTriggerChange(el));
      obs.observe(el, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['data-hakiaura-model-tone', 'data-hakiaura-orchestrator', 'aria-label'],
      });
      observedTriggers.set(el, obs);
    }
  };

  const onTriggerChange = (cb) => {
    if (typeof cb !== 'function') return () => {};
    triggerListeners.add(cb);
    syncModelTriggerObservers();
    return () => {
      triggerListeners.delete(cb);
      if (triggerListeners.size === 0) {
        for (const obs of observedTriggers.values()) {
          try { obs.disconnect(); } catch {}
        }
        observedTriggers.clear();
      }
    };
  };

  // ── 3. Declarative Preferences Registry (SSOT for defaults, reset & search) ─
  const PREF_SCHEMA = Object.freeze({
    inkTextRender:       { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.inkTextRender.title',       descKey: 'settings.pref.inkTextRender.desc' },
    streamInk:           { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.streamInk.title',           descKey: 'settings.pref.streamInk.desc' },
    readingLock:         { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.readingLock.title',         descKey: 'settings.pref.readingLock.desc' },
    codeBlockFold:       { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.codeBlockFold.title',       descKey: 'settings.pref.codeBlockFold.desc' },
    singleTildeGuard:    { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.singleTildeGuard.title',    descKey: 'settings.pref.singleTildeGuard.desc' },
    userBubbleCode:      { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.userBubbleCode.title',      descKey: 'settings.pref.userBubbleCode.desc' },
    composerDrafts:      { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.composerDrafts.title',      descKey: 'settings.pref.composerDrafts.desc' },
    contextMenu:         { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.contextMenu.title',         descKey: 'settings.pref.contextMenu.desc' },
    fileMentionLink:     { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.fileMentionLink.title',     descKey: 'settings.pref.fileMentionLink.desc' },
    outlineNav:          { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.outlineNav.title',          descKey: 'settings.pref.outlineNav.desc' },
    prismHud:            { tab: 'reading',     defaultValue: true,  titleKey: 'settings.pref.prismHud.title',            descKey: 'settings.pref.prismHud.descActive' },
    dotGrid:             { tab: 'atmosphere',  defaultValue: true,  titleKey: 'settings.pref.dotGrid.title',             descKey: 'settings.pref.dotGrid.desc' },
    composerHalftone:    { tab: 'atmosphere',  defaultValue: true,  titleKey: 'settings.pref.composerHalftone.title',    descKey: 'settings.pref.composerHalftone.desc' },
    homeStatsCard:       { tab: 'atmosphere',  defaultValue: true,  titleKey: 'settings.pref.homeStatsCard.title',       descKey: 'settings.pref.homeStatsCard.desc' },
    perfTailwindReindex: { tab: 'performance', defaultValue: true,  titleKey: 'settings.pref.perfTailwindReindex.title', descKey: 'settings.pref.perfTailwindReindex.desc' },
    perfOffscreenFreeze: { tab: 'performance', defaultValue: true,  titleKey: 'settings.pref.perfOffscreenFreeze.title', descKey: 'settings.pref.perfOffscreenFreeze.desc' },
    middleAutoscroll:    { tab: 'performance', defaultValue: true,  titleKey: 'settings.pref.middleAutoscroll.title',    descKey: 'settings.pref.middleAutoscroll.desc' },
    sidebarFlip:         { tab: 'performance', defaultValue: true,  titleKey: 'settings.pref.sidebarFlip.title',         descKey: 'settings.pref.sidebarFlip.desc' },
    iframeThemeBridge:   { tab: 'performance', defaultValue: true,  titleKey: 'settings.pref.iframeThemeBridge.title',   descKey: 'settings.pref.iframeThemeBridge.desc' },
    strictFocusGuard:    { tab: 'performance', defaultValue: true,  titleKey: 'settings.pref.strictFocusGuard.title',    descKey: 'settings.pref.strictFocusGuard.desc' },
  });

  const getDefault = (key) =>
    Object.prototype.hasOwnProperty.call(PREF_SCHEMA, key) ? PREF_SCHEMA[key].defaultValue : true;

  const resetKeys = (keys) => {
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      Hakiaura.setPref(k, getDefault(k));
    }
  };

  const exportSnapshot = () => {
    const out = {};
    for (const key of Object.keys(PREF_SCHEMA)) {
      out[key] = Hakiaura.getPref(key, PREF_SCHEMA[key].defaultValue);
    }
    return out;
  };

  const importSnapshot = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const [key, def] of Object.entries(PREF_SCHEMA)) {
      if (typeof obj[key] === typeof def.defaultValue) {
        Hakiaura.setPref(key, obj[key]);
      }
    }
  };

  // ── 4. Shared Overlay Exit Helper (bidirectional transitions + safe cleanup) ─
  const dismissElement = (el, opts = {}) => {
    if (!el) return;
    const immediate = opts === true || Boolean(opts?.immediate) || Hakiaura.destroyed;
    const attr = opts?.attr || 'data-hakiaura-closing';
    const timeoutMs = Number.isFinite(opts?.timeoutMs) ? opts.timeoutMs : 230;
    const onDone = typeof opts?.onDone === 'function' ? opts.onDone : null;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      try { el.remove(); } catch {}
      if (onDone) {
        try { onDone(); } catch {}
      }
    };
    const reducedMotion = Boolean(
      typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    if (immediate || !el.isConnected || reducedMotion) {
      finish();
      return;
    }
    if (el.getAttribute(attr) === '1') return;
    el.setAttribute(attr, '1');
    try { el.style.pointerEvents = 'none'; } catch {}
    if (opts?.clearOpenAttr) {
      try { el.removeAttribute(opts.clearOpenAttr); } catch {}
    }
    let timer = null;
    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      el.removeEventListener('transitionend', onEnd);
      el.removeEventListener('animationend', onEnd);
      finish();
    };
    const onEnd = (ev) => {
      if (ev.target === el) cleanup();
    };
    el.addEventListener('transitionend', onEnd);
    el.addEventListener('animationend', onEnd);
    timer = setTimeout(cleanup, timeoutMs);
  };

  Hakiaura.color = {
    parseRgb255,
    parseRgb01,
    toRgbStr,
  };

  Hakiaura.models = {
    EFFORT_MEM_KEY,
    classifyTone,
    readEffortMemory,
    rememberFamilyEffort,
    getPreferredEffortForFamily,
    onTriggerChange,
    notifyToneChanged: emitTriggerChange,
  };

  Hakiaura.prefs = {
    SCHEMA: PREF_SCHEMA,
    getDefault,
    resetKeys,
    exportSnapshot,
    importSnapshot,
  };

  Hakiaura.overlay = {
    dismiss: dismissElement,
  };

  Hakiaura.subscribeSync(syncModelTriggerObservers);
  Hakiaura.registerCleanup(() => {
    for (const obs of observedTriggers.values()) {
      try { obs.disconnect(); } catch {}
    }
    observedTriggers.clear();
    triggerListeners.clear();
    delete Hakiaura.color;
    delete Hakiaura.models;
    delete Hakiaura.prefs;
    delete Hakiaura.overlay;
  });
})();
