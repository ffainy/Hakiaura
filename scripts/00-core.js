(() => {
  const ROOT_ATTR = 'data-hakiaura';
  const SLEEP_ATTR = 'data-hakiaura-sleeping';
  const INK_TEXT_ATTR = 'data-hakiaura-ink-text';
  const DOT_GRID_ATTR = 'data-hakiaura-dot-grid';
  const PREF_PREFIX = 'hakiaura-pref-';
  const SYNC_BASE_MS = 120;        // fastest cadence: one sync per ~8 frames
  const SYNC_BACKOFF_MS = 220;     // sustained-burst cadence (long streaming answers)
  const SYNC_BLUR_MS = 800;        // low-frequency DOM sync cadence when blurred but still visible (multi-monitor)
  const SYNC_BURST_THRESHOLD = 8;  // consecutive fast syncs before backing off
  const SYNC_BURST_RESET_MS = 400; // idle gap that resets the burst counter

  const cleanups = [];
  const syncSubscribers = [];
  const themeListeners = [];
  const sleepListeners = [];
  const lsListeners = [];
  const lsEventListeners = [];
  const quotaEventListeners = [];
  const usageStatsListeners = [];
  const quotaSummaryListeners = [];
  const prismHudListeners = [];
  const localConfigListeners = [];
  const systemFontsListeners = [];
  const updateCheckListeners = [];
  const homeAssetsListeners = [];
  const homeOceanAtlasListeners = [];
  const mascotSkinListeners = [];
  const prefListeners = new Map();

  let lsState = null;
  let usageStatsState = null;
  let quotaSummaryState = null;
  let prismHudState = null;
  let localConfigState =
    globalThis.__hakiauraLocalConfig && typeof globalThis.__hakiauraLocalConfig === 'object'
      ? globalThis.__hakiauraLocalConfig
      : null;
  let systemFontsState = null;
  let updateCheckState = null;
  let lastPresenceSig = '';

  let started = false;
  let destroyed = false;
  let syncRaf = 0;
  let syncTimer = null;
  let lastSyncAt = 0;
  let syncPendingWhileSleep = false;
  let syncBurstCount = 0;
  let syncMinGapMs = SYNC_BASE_MS;
  let bodyObserver = null;
  let lastBodyMutationAt = 0;
  let deferredSyncTimer = null;
  const mountDeferState = new Map();
  const MOUNT_QUIET_MS = 140;
  const MOUNT_MAX_DEFER_MS = 1500;

  // FastDOM two-phase batcher (measure -> mutate in single rAF)
  let fastDomRaf = 0;
  const measureQueue = [];
  const mutateQueue = [];

  // Shared ResizeObserver & IntersectionObserver pools
  let sharedRO = null;
  const roCallbacks = new WeakMap();
  const ioPools = new Map();

  // Editor-mutation WeakMap cache for muting noisy Lexical keystroke bursts
  const editorAncestorCache = new WeakMap();

  // Window visibility vs focus state:
  // - isSleeping / SLEEP_ATTR strictly tracks document.hidden (minimized or fully occluded).
  // - winBlurred tracks multi-monitor unfocused state without freezing visual animations or LS sync.
  let winBlurred = typeof document.hasFocus === 'function' ? !document.hasFocus() : false;
  let isSleeping = Boolean(document.hidden);

  let cachedReduxStore = null;
  let cachedReduxRootEl = null;
  let cachedReduxPath = null;
  let settingsController = null;

  document.documentElement.setAttribute(ROOT_ATTR, '1');
  if (isSleeping) document.documentElement.setAttribute(SLEEP_ATTR, '1');

  // Resilient 3-tier host selector registry (primary -> fallback -> structural)
  const HOST_SELECTORS = Object.freeze({
    composer: [
      '[data-testid="agent-input-box"]',
      '.surface-composer-card',
      'form:has([contenteditable="true"])',
    ],
    editor: [
      '[data-testid="agent-input-box"] [contenteditable="true"]',
      '[data-lexical-editor="true"]',
      '.surface-composer-card [contenteditable="true"]',
    ],
    composerFooter: [
      '.agy-composer-footer',
      '[data-testid="input-box-bottom-toolbar"]',
    ],
    sendButton: [
      '[data-testid="send-button"]',
      'button[aria-label*="Send" i]',
    ],
    cancelButton: [
      '[data-testid="input-cancel-button"]',
      'button[aria-label*="Stop" i], button[aria-label*="Cancel" i]',
    ],
    modelTrigger: [
      '[data-testid="model-selector-trigger"]',
      '.agy-composer-footer button[aria-haspopup="menu"]',
    ],
    homeRoot: [
      '.agy-home',
    ],
    conversationScroll: [
      '[data-testid="conversation-scroll-container"]',
      '[data-main-content-body] .overflow-y-auto',
      'main .overflow-y-auto',
    ],
    agentResponse: [
      '[data-testid="agent-response"]',
      '[data-message-author-role="assistant"]',
    ],
    userMessage: [
      '[data-testid="user-message"]',
      '[data-message-author-role="user"]',
    ],
    settingsScroller: [
      '[data-testid="settings-main-scroller"]',
      '.settings-modal-container',
    ],
    logoTrigger: [
      '[data-testid="app-logo-menu-trigger"]',
    ],
    newConvIcon: [
      '[data-testid="app-icon-new-conversation-button"]',
    ],
    takeoverCard: [
      '[data-testid="interaction-takeover-card"]',
      '.agy-takeover-card',
    ],
    sideQuestionPanel: [
      '[data-testid="side-question-panel"]',
    ],
  });

  const queryHost = (key, root = document) => {
    const list = HOST_SELECTORS[key];
    if (!list || !root || typeof root.querySelector !== 'function') return null;
    for (let i = 0; i < list.length; i += 1) {
      try {
        const hit = root.querySelector(list[i]);
        if (hit) return hit;
      } catch {}
    }
    return null;
  };

  const queryHostAll = (key, root = document) => {
    const list = HOST_SELECTORS[key];
    if (!list || !root || typeof root.querySelectorAll !== 'function') return [];
    for (let i = 0; i < list.length; i += 1) {
      try {
        const hits = root.querySelectorAll(list[i]);
        if (hits && hits.length > 0) return Array.from(hits);
      } catch {}
    }
    return [];
  };

  // Feature preference store (localStorage-backed with live listeners)
  const getPref = (key, fallback) => {
    try {
      const raw = localStorage.getItem(PREF_PREFIX + key);
      if (raw === null) return fallback;
      if (typeof fallback === 'boolean') return raw === '1' || raw === 'true';
      if (typeof fallback === 'number') {
        const num = Number(raw);
        return Number.isFinite(num) ? num : fallback;
      }
      return raw;
    } catch {
      return fallback;
    }
  };

  const setPref = (key, value) => {
    try {
      const serialized = typeof value === 'boolean' ? (value ? '1' : '0') : String(value);
      localStorage.setItem(PREF_PREFIX + key, serialized);
    } catch {}
    const listeners = prefListeners.get(key);
    if (listeners) {
      for (const cb of Array.from(listeners)) {
        try {
          cb(value, key);
        } catch (err) {
          console.warn('[hakiaura] pref listener error:', err);
        }
      }
    }
    return value;
  };

  const onPrefChange = (key, cb) => {
    if (!key || typeof cb !== 'function') return () => {};
    let set = prefListeners.get(key);
    if (!set) {
      set = new Set();
      prefListeners.set(key, set);
    }
    set.add(cb);
    return () => {
      set.delete(cb);
      if (set.size === 0) prefListeners.delete(key);
    };
  };

  // Sync C-scheme E-Ink text rendering preference to <html data-hakiaura-ink-text>
  const syncInkTextAttr = (enabled) => {
    try {
      document.documentElement?.setAttribute?.(INK_TEXT_ATTR, enabled ? '1' : '0');
    } catch {}
  };
  syncInkTextAttr(Boolean(getPref('inkTextRender', true)));
  onPrefChange('inkTextRender', (val) => syncInkTextAttr(Boolean(val)));

  // Sync 12px reactive dot-grid backdrop preference to <html data-hakiaura-dot-grid> & sidecar iframes
  const syncDotGridAttr = (enabled) => {
    try {
      document.documentElement?.setAttribute?.(DOT_GRID_ATTR, enabled ? '1' : '0');
    } catch {}
    try {
      if (typeof globalThis.__hakiauraBridge === 'function') {
        globalThis.__hakiauraBridge(JSON.stringify({ action: 'setDotGrid', enabled: Boolean(enabled) }));
      }
    } catch {}
  };
  syncDotGridAttr(Boolean(getPref('dotGrid', true)));
  onPrefChange('dotGrid', (val) => syncDotGridAttr(Boolean(val)));

  // FastDOM measure -> mutate scheduler
  const flushFastDom = () => {
    fastDomRaf = 0;
    if (destroyed) {
      measureQueue.length = 0;
      mutateQueue.length = 0;
      return;
    }
    while (measureQueue.length > 0) {
      const fn = measureQueue.shift();
      try {
        fn();
      } catch (err) {
        console.warn('[hakiaura] measure error:', err);
      }
    }
    while (mutateQueue.length > 0) {
      const fn = mutateQueue.shift();
      try {
        fn();
      } catch (err) {
        console.warn('[hakiaura] mutate error:', err);
      }
    }
    if (measureQueue.length > 0 || mutateQueue.length > 0) {
      scheduleFastDom();
    }
  };

  const scheduleFastDom = () => {
    if (destroyed || fastDomRaf) return;
    fastDomRaf = requestAnimationFrame(flushFastDom);
  };

  const measure = (fn) => {
    if (destroyed || typeof fn !== 'function') return;
    measureQueue.push(fn);
    scheduleFastDom();
  };

  const mutate = (fn) => {
    if (destroyed || typeof fn !== 'function') return;
    mutateQueue.push(fn);
    scheduleFastDom();
  };

  // Shared ResizeObserver pool
  const observeResize = (el, cb) => {
    if (!el || typeof cb !== 'function' || typeof ResizeObserver !== 'function') return () => {};
    if (!sharedRO) {
      sharedRO = new ResizeObserver((entries) => {
        if (destroyed) return;
        for (let i = 0; i < entries.length; i += 1) {
          const entry = entries[i];
          const set = roCallbacks.get(entry.target);
          if (!set) continue;
          for (const fn of Array.from(set)) {
            try {
              fn(entry);
            } catch (err) {
              console.warn('[hakiaura] resize callback error:', err);
            }
          }
        }
      });
    }
    let set = roCallbacks.get(el);
    if (!set) {
      set = new Set();
      roCallbacks.set(el, set);
      try { sharedRO.observe(el); } catch {}
    }
    set.add(cb);
    return () => {
      const cur = roCallbacks.get(el);
      if (!cur) return;
      cur.delete(cb);
      if (cur.size === 0) {
        roCallbacks.delete(el);
        try { sharedRO?.unobserve(el); } catch {}
      }
    };
  };

  // Shared IntersectionObserver pool keyed by rootMargin + threshold
  const observeIntersection = (el, cb, options = {}) => {
    if (!el || typeof cb !== 'function' || typeof IntersectionObserver !== 'function') return () => {};
    const rootMargin = String(options.rootMargin || '0px');
    const threshold = Array.isArray(options.threshold)
      ? options.threshold.join(',')
      : String(options.threshold ?? 0);
    const key = `${rootMargin}|${threshold}`;
    let pool = ioPools.get(key);
    if (!pool) {
      const callbacks = new WeakMap();
      const io = new IntersectionObserver(
        (entries) => {
          if (destroyed) return;
          for (let i = 0; i < entries.length; i += 1) {
            const entry = entries[i];
            const set = callbacks.get(entry.target);
            if (!set) continue;
            for (const fn of Array.from(set)) {
              try {
                fn(entry);
              } catch (err) {
                console.warn('[hakiaura] intersection callback error:', err);
              }
            }
          }
        },
        {
          rootMargin,
          threshold: options.threshold ?? 0,
        },
      );
      pool = { io, callbacks };
      ioPools.set(key, pool);
    }
    let set = pool.callbacks.get(el);
    if (!set) {
      set = new Set();
      pool.callbacks.set(el, set);
      try { pool.io.observe(el); } catch {}
    }
    set.add(cb);
    return () => {
      const cur = pool.callbacks.get(el);
      if (!cur) return;
      cur.delete(cb);
      if (cur.size === 0) {
        pool.callbacks.delete(el);
        try { pool.io.unobserve(el); } catch {}
      }
    };
  };

  // Window sleep state management (strictly document.hidden; never freezes multi-monitor visible windows)
  const updateSleepState = (next) => {
    const val = Boolean(next);
    if (val === isSleeping) return;
    isSleeping = val;
    if (val) {
      if (syncRaf || syncTimer !== null) syncPendingWhileSleep = true;
      if (syncRaf) {
        cancelAnimationFrame(syncRaf);
        syncRaf = 0;
      }
      if (syncTimer !== null) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      document.documentElement?.setAttribute?.(SLEEP_ATTR, '1');
    } else {
      syncBurstCount = 0;
      syncMinGapMs = SYNC_BASE_MS;
      document.documentElement?.removeAttribute?.(SLEEP_ATTR);
      const hadSlowTimer = syncTimer !== null;
      if (hadSlowTimer) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      if (syncPendingWhileSleep || hadSlowTimer) {
        syncPendingWhileSleep = false;
        scheduleSync();
      }
    }
    for (let i = 0; i < sleepListeners.length; i += 1) {
      try {
        sleepListeners[i](val);
      } catch (err) {
        console.warn('[hakiaura] sleep listener error:', err);
      }
    }
    reportPresence();
  };

  const onVisibilityChange = () => {
    if (destroyed) return;
    if (document.hidden) {
      if (syncRaf || syncTimer !== null) syncPendingWhileSleep = true;
      if (syncRaf) {
        cancelAnimationFrame(syncRaf);
        syncRaf = 0;
      }
      if (syncTimer !== null) {
        clearTimeout(syncTimer);
        syncTimer = null;
      }
      updateSleepState(true);
    } else {
      updateSleepState(false);
      if (syncPendingWhileSleep) {
        syncPendingWhileSleep = false;
        scheduleSync();
      }
    }
  };

  const onWindowBlur = () => {
    if (destroyed) return;
    winBlurred = true;
  };

  const onWindowFocus = () => {
    if (destroyed) return;
    winBlurred = false;
    if (!document.hidden && syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
      scheduleSync();
    }
  };

  const onSleepChange = (cb) => {
    if (typeof cb !== 'function') return () => {};
    sleepListeners.push(cb);
    return () => {
      const idx = sleepListeners.indexOf(cb);
      if (idx >= 0) sleepListeners.splice(idx, 1);
    };
  };

  const resolveCachedFiberByPath = (rootFiber, path) => {
    let cur = rootFiber;
    for (let i = 0; i < path.length && cur; i += 1) {
      cur = path[i] === 'child' ? cur.child : cur.sibling;
    }
    return cur || null;
  };

  // Per-sync active titlebar toolbar cache & model Fiber props cache
  let cachedToolbarEl = undefined;
  const modelFiberCache = new WeakMap();
  const MODEL_FIBER_CACHE_TTL_MS = 1500;

  const getActiveTitlebarToolbar = () => {
    if (cachedToolbarEl !== undefined && (cachedToolbarEl === null || cachedToolbarEl.isConnected)) {
      return cachedToolbarEl;
    }
    const split = document.querySelector('[data-testid="aux-pane-split"]');
    const root = split?.firstElementChild || document;
    const list = root.querySelectorAll('[data-testid="pane-titlebar-toolbar"]');
    let picked = null;
    for (let i = 0; i < list.length; i += 1) {
      const tb = list[i];
      if (!tb.isConnected) continue;
      const r = tb.getBoundingClientRect?.();
      if (!r || (r.width > 0 && r.height > 0)) {
        picked = tb;
        break;
      }
    }
    cachedToolbarEl = picked || list[0] || null;
    return cachedToolbarEl;
  };

  const getModelFiberProps = (modelBtn, forceFresh = false) => {
    if (!modelBtn) return null;
    const labelSig = modelBtn.getAttribute?.('data-model-label') || modelBtn.textContent || '';
    const now = performance.now();
    const cached = modelFiberCache.get(modelBtn);
    if (!forceFresh && cached && cached.label === labelSig && now - cached.at < MODEL_FIBER_CACHE_TTL_MS) {
      return cached.props;
    }
    let found = null;
    try {
      const fk = Object.keys(modelBtn).find((k) => k.startsWith('__reactFiber$'));
      for (let cur = fk && modelBtn[fk], d = 0; cur && d < 35; cur = cur.return, d += 1) {
        const mp = cur.memoizedProps;
        if (mp && Array.isArray(mp.modelOptions) && typeof mp.setSelectedModel === 'function') {
          found = mp;
          break;
        }
        if (mp && mp.value && Array.isArray(mp.value.modelOptions) && typeof mp.value.setSelectedModel === 'function') {
          found = mp.value;
          break;
        }
      }
    } catch {}
    modelFiberCache.set(modelBtn, { label: labelSig, at: now, props: found });
    return found;
  };

  const findHostReduxStore = () => {
    try {
      const rootEl = document.getElementById('root') || document.body?.firstElementChild;
      if (!rootEl) {
        cachedReduxStore = null;
        cachedReduxRootEl = null;
        cachedReduxPath = null;
        return null;
      }
      const fk = Object.keys(rootEl).find((k) => k.startsWith('__reactContainer') || k.startsWith('__reactFiber'));
      const start = fk ? rootEl[fk]?.current || rootEl[fk] : null;
      if (!start) {
        cachedReduxStore = null;
        cachedReduxRootEl = null;
        cachedReduxPath = null;
        return null;
      }
      if (cachedReduxStore && cachedReduxRootEl === rootEl && cachedReduxPath) {
        const liveProvider = resolveCachedFiberByPath(start, cachedReduxPath);
        const liveStore = liveProvider?.memoizedProps?.value?.store;
        if (liveStore && typeof liveStore.getState === 'function' && typeof liveStore.dispatch === 'function') {
          try {
            liveStore.getState();
            cachedReduxStore = liveStore;
            return liveStore;
          } catch {
            cachedReduxStore = null;
            cachedReduxRootEl = null;
            cachedReduxPath = null;
          }
        }
      }
      const queue = [{ fiber: start, path: [] }];
      let visited = 0;
      while (queue.length && visited < 15000) {
        const { fiber: f, path } = queue.shift();
        visited += 1;
        const val = f?.memoizedProps?.value;
        if (val && typeof val === 'object' && val.store && typeof val.store.getState === 'function' && typeof val.store.dispatch === 'function') {
          cachedReduxStore = val.store;
          cachedReduxRootEl = rootEl;
          cachedReduxPath = path;
          return val.store;
        }
        if (f?.child) queue.push({ fiber: f.child, path: path.concat('child') });
        if (f?.sibling) queue.push({ fiber: f.sibling, path: path.concat('sibling') });
      }
    } catch {}
    cachedReduxStore = null;
    cachedReduxRootEl = null;
    cachedReduxPath = null;
    return null;
  };

  const OWN_NODE_SEL =
    '[data-hakiaura-own="1"], .hakiaura-ps-backdrop, .hakiaura-ps-drawer, .hakiaura-effort-popover, .hakiaura-prism-hud, .hakiaura-prism-popover, .hakiaura-settings-backdrop, .hakiaura-settings-drawer, .hakiaura-settings-trigger, .hakiaura-mascot, .hakiaura-mascot-menu, .hakiaura-smooth-caret, .hakiaura-model-display, .hakiaura-home-stage, .hakiaura-home-star-canvas, .hakiaura-home-hakimi-canvas, .hakiaura-home-particles-canvas, .hakiaura-ocean-canvas, .hakiaura-ocean-emblem-canvas, .hakiaura-home-hero, .hakiaura-home-stats, .hakiaura-aura-tuner, .hakiaura-toolbar-pin-group, .hakiaura-toolbar-pin-btn, .hakiaura-menu-pin-btn, .hakiaura-conv-backdrop, .hakiaura-composer-halftone, .hakiaura-msg-avatar, .hakiaura-msg-avatar-rail, .hakiaura-user-code-view, .hakiaura-ctx-menu, .hakiaura-file-mention-hover-btn, .hakiaura-outline-panel, .hakiaura-reading-pill, .hakiaura-dock-glide, [data-hakiaura-footer-proxy], [data-hakiaura-peek-resizer]';

  const isOwnNode = (target) => {
    if (!target) return false;
    const el = target.nodeType === 1 ? target : target.parentElement;
    if (!el || typeof el.closest !== 'function') return false;
    return Boolean(el.closest(OWN_NODE_SEL));
  };

  const isInsideEditor = (target) => {
    if (!target) return false;
    const el = target.nodeType === 1 ? target : target.parentElement;
    if (!el) return false;
    const cached = editorAncestorCache.get(el);
    if (cached !== undefined) return cached;
    let cur = el;
    let hit = false;
    for (let depth = 0; cur && depth < 9; depth += 1) {
      if (
        cur.getAttribute?.('data-lexical-editor') === 'true' ||
        cur.getAttribute?.('contenteditable') === 'true'
      ) {
        hit = true;
        break;
      }
      if (cur.tagName === 'BODY' || cur.tagName === 'HTML') break;
      cur = cur.parentElement;
    }
    editorAncestorCache.set(el, hit);
    return hit;
  };

  const mutationHasControl = (m) => {
    const lists = [m.addedNodes, m.removedNodes];
    for (let li = 0; li < lists.length; li += 1) {
      const nodes = lists[li];
      if (!nodes || nodes.length === 0) continue;
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        if (!n || n.nodeType !== 1) continue;
        if (n.tagName === 'BUTTON' || n.getAttribute?.('role') === 'button') return true;
        if (n.querySelector?.('button, [role="button"]')) return true;
      }
    }
    return false;
  };

  const getThemeState = () => {
    const raw = globalThis.__hakiauraThemeState;
    if (raw && typeof raw === 'object') return raw;
    return {
      activeId: document.documentElement?.getAttribute('data-hakiaura-theme') || 'moss-forest',
      activeScheme: document.documentElement?.getAttribute('data-hakiaura-scheme') || 'dark',
      userThemesDir: '',
      themes: [],
    };
  };

  const getTheme = () => {
    const st = getThemeState();
    return st.themes.find((t) => t.id === st.activeId) || {
      id: st.activeId || 'moss-forest',
      name: st.activeId || 'moss-forest',
      label: st.activeId || 'moss-forest',
      scheme: st.activeScheme || 'dark',
      preview: [],
    };
  };

  const listThemes = () => {
    const st = getThemeState();
    return Array.isArray(st.themes) ? st.themes.slice() : [];
  };

  const sendBridge = (payload) => {
    try {
      if (typeof globalThis.__hakiauraBridge === 'function') {
        globalThis.__hakiauraBridge(JSON.stringify(payload));
        return true;
      }
    } catch (err) {
      console.warn('[hakiaura] bridge send failed:', err);
    }
    return false;
  };

  const setTheme = (themeId) => {
    const id = String(themeId || '').trim().toLowerCase();
    if (!id) return false;
    return sendBridge({ action: 'setTheme', themeId: id });
  };

  const setModelColorMode = (mode) => {
    const m = String(mode || '').trim().toLowerCase();
    if (m !== 'harmonized' && m !== 'vivid') return false;
    return sendBridge({ action: 'setModelColorMode', mode: m });
  };

  const reloadThemes = () => sendBridge({ action: 'reloadThemes' });

  const getLocalConfig = () => localConfigState;

  const onLocalConfigUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    localConfigListeners.push(cb);
    return () => {
      const idx = localConfigListeners.indexOf(cb);
      if (idx >= 0) localConfigListeners.splice(idx, 1);
    };
  };

  const receiveLocalConfig = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    localConfigState = payload;
    for (let i = 0; i < localConfigListeners.length; i += 1) {
      try {
        localConfigListeners[i](payload);
      } catch (err) {
        console.warn('[hakiaura] local config listener error:', err);
      }
    }
  };

  const requestLocalConfig = () => sendBridge({ action: 'getLocalConfig' });

  const getSystemFonts = () => systemFontsState;

  const onSystemFontsUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    systemFontsListeners.push(cb);
    return () => {
      const idx = systemFontsListeners.indexOf(cb);
      if (idx >= 0) systemFontsListeners.splice(idx, 1);
    };
  };

  const receiveSystemFonts = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    const incomingSource = payload.source === 'local-api' ? 'local-api' : 'sidecar';
    // Guard against a stale unforced Sidecar response overwriting a richer local-api catalog
    if (
      systemFontsState?.ok &&
      systemFontsState.source === 'local-api' &&
      Array.isArray(systemFontsState.catalog) &&
      systemFontsState.catalog.length > 0 &&
      incomingSource !== 'local-api' &&
      !payload.force
    ) {
      return;
    }
    const nextState = { ...payload };
    if (payload.source !== undefined) nextState.source = incomingSource;
    else if (!nextState.source && Array.isArray(payload.fonts)) nextState.source = 'sidecar';
    if (Array.isArray(payload.catalog)) nextState.catalog = payload.catalog;
    if (typeof payload.updatedAt === 'number' && Number.isFinite(payload.updatedAt)) {
      nextState.updatedAt = payload.updatedAt;
    } else if (payload.ok && !nextState.updatedAt) {
      nextState.updatedAt = Date.now();
    }
    systemFontsState = nextState;
    for (let i = 0; i < systemFontsListeners.length; i += 1) {
      try {
        systemFontsListeners[i](nextState);
      } catch (err) {
        console.warn('[hakiaura] system fonts listener error:', err);
      }
    }
  };

  const requestSystemFonts = (force = false) =>
    sendBridge({ action: 'getSystemFonts', force: Boolean(force) });

  const exportLocalConfig = () => sendBridge({ action: 'exportLocalConfig' });

  const importLocalConfig = (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    return sendBridge({ action: 'importLocalConfig', data });
  };

  const clearLocalOverrides = (scope = 'all') => {
    const normalized = String(scope || 'all').trim().toLowerCase();
    if (normalized !== 'all' && normalized !== 'typography' && normalized !== 'avatars') return false;
    return sendBridge({ action: 'clearLocalOverrides', scope: normalized });
  };

  const getUpdateCheck = () => updateCheckState;

  const onUpdateCheckUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    updateCheckListeners.push(cb);
    return () => {
      const idx = updateCheckListeners.indexOf(cb);
      if (idx >= 0) updateCheckListeners.splice(idx, 1);
    };
  };

  const receiveUpdateCheck = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    updateCheckState = payload;
    for (let i = 0; i < updateCheckListeners.length; i += 1) {
      try {
        updateCheckListeners[i](payload);
      } catch (err) {
        console.warn('[hakiaura] update check listener error:', err);
      }
    }
  };

  const requestUpdateCheck = () => sendBridge({ action: 'checkForUpdates' });

  const GIT_RPC_TIMEOUT_MS = 8000;
  const gitPending = new Map();
  let gitReqSeq = 0;

  const makeGitRequestId = () => {
    gitReqSeq += 1;
    return `git-${Date.now()}-${gitReqSeq}`;
  };

  const settleGitRequest = (requestId, payload) => {
    const entry = gitPending.get(requestId);
    if (!entry) return false;
    gitPending.delete(requestId);
    clearTimeout(entry.timer);
    try {
      entry.resolve(payload);
    } catch {}
    return true;
  };

  const sendGitRequest = (payload, fallback) => {
    if (destroyed) {
      return Promise.resolve({ ...fallback, ok: false, error: 'destroyed' });
    }
    const requestId = makeGitRequestId();
    return new Promise((resolvePromise) => {
      const timer = setTimeout(() => {
        settleGitRequest(requestId, { ...fallback, ok: false, error: 'timeout' });
      }, GIT_RPC_TIMEOUT_MS);
      gitPending.set(requestId, { resolve: resolvePromise, timer });
      const sent = sendBridge({ ...payload, requestId });
      if (!sent) {
        settleGitRequest(requestId, { ...fallback, ok: false, error: 'bridge-unavailable' });
      }
    });
  };

  const receiveGitResponse = (payload) => {
    if (!payload || typeof payload !== 'object') return false;
    const requestId = String(payload.requestId || '');
    if (!requestId) return false;
    return settleGitRequest(requestId, payload);
  };

  const requestGitContext = (workspacePath, opts = {}) =>
    sendGitRequest(
      {
        action: 'getGitContext',
        workspacePath: typeof workspacePath === 'string' ? workspacePath : '',
        force: Boolean(opts?.force),
      },
      { isGit: false },
    );

  const listGitBranches = (workspacePath) =>
    sendGitRequest(
      {
        action: 'listGitBranches',
        workspacePath: typeof workspacePath === 'string' ? workspacePath : '',
      },
      { branches: [] },
    );

  const switchGitBranch = (workspacePath, branch) =>
    sendGitRequest(
      {
        action: 'switchGitBranch',
        workspacePath: typeof workspacePath === 'string' ? workspacePath : '',
        branch: typeof branch === 'string' ? branch : '',
      },
      {},
    );

  const setTypographyOverride = (override) => {
    if (!override || typeof override !== 'object' || Array.isArray(override)) return false;
    return sendBridge({ action: 'setTypographyOverride', override });
  };

  const setAvatarSlot = (slot, mode, path = '') => {
    const action = String(mode || '').trim();
    if (!slot || (action !== 'reset' && action !== 'hide' && action !== 'path')) return false;
    return sendBridge({ action: 'setAvatarSlot', slot: String(slot), mode: action, path: String(path || '') });
  };

  const uploadAvatar = (slot, file) => {
    if (!slot || !file || typeof file.fileName !== 'string' || typeof file.dataBase64 !== 'string') return false;
    return sendBridge({
      action: 'uploadAvatar',
      slot: String(slot),
      fileName: file.fileName,
      dataBase64: file.dataBase64,
    });
  };

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const resolveActiveCascadeId = () => {
    if (document.querySelector('.agy-home')) return '';
    try {
      const pathname = String(location.pathname || '');
      const urlMatch = pathname.match(/\/(?:conversation|conversations|c)\/([a-zA-Z0-9_-]{8,})/i);
      if (urlMatch && urlMatch[1]) return urlMatch[1].trim();
    } catch {}
    const views = document.querySelectorAll('[data-testid="conversation-view"]');
    if (views.length === 1) {
      const cid = String(views[0].getAttribute('data-cascade-id') || '').trim();
      if (cid) return cid;
    }
    // Prefer cached Redux store over DOM getBoundingClientRect() to avoid a
    // forced layout read on every sync tick.
    let reduxId = '';
    try {
      const store = findHostReduxStore();
      const st = store?.getState?.();
      const candidates = [
        st?.conversation?.activeCascadeId,
        st?.cascade?.activeCascadeId,
        st?.multiConvoLayout?.focusedPaneId,
      ];
      for (let i = 0; i < candidates.length; i += 1) {
        const raw = String(candidates[i] || '').trim();
        if (raw && UUID_RE.test(raw)) {
          reduxId = raw;
          break;
        }
      }
    } catch {}
    if (reduxId) return reduxId;
    if (views.length > 1) {
      try {
        for (let i = 0; i < views.length; i += 1) {
          const el = views[i];
          const r = el.getBoundingClientRect?.();
          if (r && r.width > 0 && r.height > 0) {
            const cid = String(el.getAttribute('data-cascade-id') || '').trim();
            if (cid) return cid;
          }
        }
      } catch {}
    }
    const fromDom = document.querySelector('[data-cascade-id]')?.getAttribute('data-cascade-id');
    return fromDom ? String(fromDom).trim() : '';
  };

  // ── File mention insertion (native @file / @directory chip) ──────────────
  const normalizeFileUri = (raw) => {
    const uri = String(raw || '').trim();
    if (!uri || uri.length > 4096) return '';
    if (!/^file:\/\//i.test(uri)) return '';
    if (/[\u0000-\u001f]/.test(uri)) return '';
    return uri;
  };

  const fileUriToFullPath = (raw) => {
    const uri = normalizeFileUri(raw);
    if (!uri) return '';
    try {
      const url = new URL(uri);
      const pathname = decodeURIComponent(url.pathname || '');
      if (url.host && /^[a-zA-Z]:$/.test(url.host)) {
        return `${url.host[0].toUpperCase()}:${pathname.replace(/\//g, '\\')}`;
      }
      if (url.host) {
        return `\\\\${url.host}${pathname.replace(/\//g, '\\')}`;
      }
      if (/^\/[a-zA-Z]:/.test(pathname)) {
        return `${pathname[1].toUpperCase()}${pathname.slice(2).replace(/\//g, '\\')}`;
      }
      return pathname;
    } catch {
      return '';
    }
  };

  const buildMentionText = (fileUri, mention) => {
    const explicit = String(mention || '').trim();
    if (explicit) return explicit.startsWith('@') ? explicit : `@${explicit}`;
    const clean = fileUri.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const seg = clean.split('/').pop() || '';
    let name = seg;
    try {
      name = decodeURIComponent(seg);
    } catch {}
    if (!name) return '';
    if (/\s/.test(name)) return `@"${name.replace(/"/g, '\\"')}"`;
    return `@${name}`;
  };

  const insertIntoEditor = (editor, text) => {
    if (!editor || !text) return;
    try {
      api.allowEditorFocus?.(500);
      editor.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      editor.dispatchEvent(pasteEvent);
    } catch {
      try {
        api.allowEditorFocus?.(500);
        editor.focus();
        document.execCommand?.('insertText', false, text);
      } catch {}
    }
  };

  const findComposerEditor = () => {
    try {
      const active = document.activeElement;
      const activeEd = active?.closest?.('[data-lexical-editor="true"], [contenteditable="true"]');
      if (activeEd && activeEd.closest?.('[data-testid="agent-input-box"], .surface-composer-card')) {
        return activeEd;
      }
    } catch {}
    return queryHost('editor');
  };

  const findComposerDropTarget = (editor) => {
    try {
      const cid = resolveActiveCascadeId();
      const ed = editor || findComposerEditor();
      const edPane = ed?.closest?.('[data-chat-drop-id]');
      const edPaneDrop = edPane?.querySelector?.('[data-chat-mention-drop-target]');
      if (edPaneDrop) return edPaneDrop;
      const edCard = ed?.closest?.('[data-chat-mention-drop-target]');
      if (edCard) return edCard;
      if (cid) {
        const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(cid) : cid.replace(/"/g, '\\"');
        const byCid = document.querySelector(`[data-chat-drop-id="${esc}"] [data-chat-mention-drop-target]`);
        if (byCid) return byCid;
      }
      const globalDrop = document.querySelector('[data-chat-mention-drop-target]');
      if (globalDrop) return globalDrop;
      if (cid) {
        const esc = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(cid) : cid.replace(/"/g, '\\"');
        const byCidPane = document.querySelector(`[data-chat-drop-id="${esc}"]`);
        if (byCidPane) return byCidPane;
      }
      if (ed) return ed;
      return queryHost('composer');
    } catch {
      return null;
    }
  };

  const insertFileMention = (fileUri, options = {}) => {
    if (destroyed) return { ok: false, mode: 'destroyed' };
    const uri = normalizeFileUri(fileUri);
    if (!uri) return { ok: false, mode: 'invalid' };
    const kind = options.kind === 'directory' ? 'directory' : 'file';
    const mention = buildMentionText(uri, options.mention);
    const editor = findComposerEditor();
    let mode = '';

    // 1) Preferred: synthetic native drop carrying AGY's ContextScopeItem payload.
    //    Handles both file and directory chips through the host's own drop pipeline.
    try {
      if (typeof DataTransfer === 'function' && typeof DragEvent === 'function') {
        const dt = new DataTransfer();
        const payload = [{ scopeItem: { [kind]: { absoluteUri: uri } } }];
        dt.setData('application/context-scope-item-cider', JSON.stringify(payload));
        dt.setData('text/uri-list', uri);
        dt.setData('text/plain', uri);
        const target = findComposerDropTarget(editor);
        if (target) {
          target.dispatchEvent(
            new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }),
          );
          const dropEv = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true });
          target.dispatchEvent(dropEv);
          if (dropEv.defaultPrevented) mode = 'drop';
        }
      }
    } catch {}

    // 2) File-only fallback: Redux layout/setPendingChatDrop (native chip via Composer effect).
    if (!mode && kind === 'file') {
      try {
        const store = findHostReduxStore();
        if (store && typeof store.dispatch === 'function') {
          const cid =
            resolveActiveCascadeId() || (document.querySelector('.agy-home') ? 'new-conversation' : '');
          if (cid) {
            store.dispatch({
              type: 'layout/setPendingChatDrop',
              payload: { cascadeId: cid, payload: { type: 'file', absoluteUri: uri } },
            });
            mode = 'mention';
          }
        }
      } catch {}
    }

    // 3) Final fallback: plain-text @mention paste.
    if (!mode && editor && mention) {
      insertIntoEditor(editor, `${mention} `);
      mode = 'text';
    }

    if (mode && options.focus !== false && editor) {
      try {
        api.allowEditorFocus?.(600);
        editor.focus();
      } catch {}
    }
    return { ok: Boolean(mode), mode };
  };

  const quoteToComposer = (rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean) return false;
    const quoted =
      clean
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n') + '\n\n';
    const editor = queryHost('editor');
    if (!editor) return false;
    api.allowEditorFocus?.(600);
    insertIntoEditor(editor, quoted);
    return true;
  };

  const askBtwWithQuote = (rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean) return false;
    let dispatched = false;
    try {
      const store = findHostReduxStore();
      if (store && typeof store.dispatch === 'function') {
        store.dispatch({ type: 'sidePanelV2/setContent', payload: { kind: 'sideQuestionView' } });
        store.dispatch({ type: 'sidePanel/setSidePanelOpen', payload: true });
        store.dispatch({
          type: 'sideQuestion/enqueueDraftSideQuestionQuote',
          payload: { text: clean },
        });
        dispatched = true;
      }
    } catch {}
    if (dispatched) return true;
    const editor = queryHost('editor');
    if (!editor) return false;
    api.allowEditorFocus?.(600);
    insertIntoEditor(editor, `/btw ${clean}\n`);
    return true;
  };

  const requestUsageStats = (force = false, prismBaseUrl = '') =>
    sendBridge({
      action: 'getUsageStats',
      force: Boolean(force),
      prismBaseUrl: typeof prismBaseUrl === 'string' ? prismBaseUrl.trim() : '',
    });

  const requestHomeAssets = () => sendBridge({ action: 'getHomeAssets' });

  const onHomeAssetsUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    homeAssetsListeners.push(cb);
    return () => {
      const idx = homeAssetsListeners.indexOf(cb);
      if (idx >= 0) homeAssetsListeners.splice(idx, 1);
    };
  };

  const receiveHomeAssets = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    for (let i = 0; i < homeAssetsListeners.length; i += 1) {
      try { homeAssetsListeners[i](payload); } catch (err) { console.warn('[hakiaura] home assets listener error:', err); }
    }
  };

  const requestHomeOceanAtlas = () => sendBridge({ action: 'getHomeOceanAtlas' });

  const onHomeOceanAtlasUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    homeOceanAtlasListeners.push(cb);
    return () => {
      const idx = homeOceanAtlasListeners.indexOf(cb);
      if (idx >= 0) homeOceanAtlasListeners.splice(idx, 1);
    };
  };

  const receiveHomeOceanAtlas = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    for (let i = 0; i < homeOceanAtlasListeners.length; i += 1) {
      try { homeOceanAtlasListeners[i](payload); } catch (err) { console.warn('[hakiaura] home ocean atlas listener error:', err); }
    }
  };

  const requestMascotSkin = (skinId) => {
    const id = String(skinId || '').trim();
    if (!id) return false;
    return sendBridge({ action: 'getMascotSkin', skinId: id });
  };

  const onMascotSkinUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    mascotSkinListeners.push(cb);
    return () => {
      const idx = mascotSkinListeners.indexOf(cb);
      if (idx >= 0) mascotSkinListeners.splice(idx, 1);
    };
  };

  const receiveMascotSkin = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    for (let i = 0; i < mascotSkinListeners.length; i += 1) {
      try { mascotSkinListeners[i](payload); } catch (err) { console.warn('[hakiaura] mascot skin listener error:', err); }
    }
  };

  const getUsageStats = () => usageStatsState;

  const onUsageStatsUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    usageStatsListeners.push(cb);
    return () => {
      const idx = usageStatsListeners.indexOf(cb);
      if (idx >= 0) usageStatsListeners.splice(idx, 1);
    };
  };

  const receiveUsageStats = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    usageStatsState = payload;
    for (let i = 0; i < usageStatsListeners.length; i += 1) {
      try {
        usageStatsListeners[i](payload);
      } catch (err) {
        console.warn('[hakiaura] usage stats listener error:', err);
      }
    }
  };

  const reportPresence = () => {
    if (destroyed) return;
    const cascadeId = resolveActiveCascadeId();
    const sig = `${isSleeping ? 1 : 0}|${cascadeId}`;
    if (sig === lastPresenceSig) return;
    if (sendBridge({ action: 'presence', sleeping: isSleeping, cascadeId })) {
      lastPresenceSig = sig;
    }
  };

  const getLsState = () => lsState;

  const onLsUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    lsListeners.push(cb);
    return () => {
      const idx = lsListeners.indexOf(cb);
      if (idx >= 0) lsListeners.splice(idx, 1);
    };
  };

  const onLsEvent = (cb) => {
    if (typeof cb !== 'function') return () => {};
    lsEventListeners.push(cb);
    return () => {
      const idx = lsEventListeners.indexOf(cb);
      if (idx >= 0) lsEventListeners.splice(idx, 1);
    };
  };

  const receiveLsSnapshot = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    const events = Array.isArray(payload.events) ? payload.events : [];
    lsState = payload;
    for (let i = 0; i < lsListeners.length; i += 1) {
      try {
        lsListeners[i](payload);
      } catch (err) {
        console.warn('[hakiaura] ls listener error:', err);
      }
    }
    if (events.length > 0) {
      for (let e = 0; e < events.length; e += 1) {
        const ev = events[e];
        for (let i = 0; i < lsEventListeners.length; i += 1) {
          try {
            lsEventListeners[i](ev, payload);
          } catch (err) {
            console.warn('[hakiaura] ls event listener error:', err);
          }
        }
      }
    }
  };

  const requestQuotaSummary = (force = false) =>
    sendBridge({ action: 'getQuotaSummary', force: Boolean(force) });

  const getQuotaSummary = () => quotaSummaryState;

  const onQuotaSummaryUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    quotaSummaryListeners.push(cb);
    return () => {
      const idx = quotaSummaryListeners.indexOf(cb);
      if (idx >= 0) quotaSummaryListeners.splice(idx, 1);
    };
  };

  const receiveQuotaSummary = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    quotaSummaryState = payload;
    for (let i = 0; i < quotaSummaryListeners.length; i += 1) {
      try {
        quotaSummaryListeners[i](payload);
      } catch (err) {
        console.warn('[hakiaura] quota summary listener error:', err);
      }
    }
  };

  const requestPrismHud = (opts = {}) => {
    if (!opts || typeof opts !== 'object') return false;
    const baseUrl = typeof opts.baseUrl === 'string' ? opts.baseUrl.trim() : '';
    if (!baseUrl) return false;
    return sendBridge({
      action: 'getPrismHud',
      baseUrl,
      conversationId: typeof opts.conversationId === 'string' ? opts.conversationId.trim() : '',
      force: Boolean(opts.force),
      includeTotals: opts.includeTotals !== false,
      includeQuota: opts.includeQuota !== false,
    });
  };

  const getPrismHud = () => prismHudState;

  const onPrismHudUpdate = (cb) => {
    if (typeof cb !== 'function') return () => {};
    prismHudListeners.push(cb);
    return () => {
      const idx = prismHudListeners.indexOf(cb);
      if (idx >= 0) prismHudListeners.splice(idx, 1);
    };
  };

  const receivePrismHud = (payload) => {
    if (destroyed || !payload || typeof payload !== 'object') return;
    prismHudState = payload;
    for (let i = 0; i < prismHudListeners.length; i += 1) {
      try {
        prismHudListeners[i](payload);
      } catch (err) {
        console.warn('[hakiaura] prism hud listener error:', err);
      }
    }
  };

  const onQuotaEvent = (cb) => {
    if (typeof cb !== 'function') return () => {};
    quotaEventListeners.push(cb);
    return () => {
      const idx = quotaEventListeners.indexOf(cb);
      if (idx >= 0) quotaEventListeners.splice(idx, 1);
    };
  };

  const emitQuotaEvent = (ev) => {
    if (destroyed || !ev || typeof ev !== 'object') return;
    for (let i = 0; i < quotaEventListeners.length; i += 1) {
      try {
        quotaEventListeners[i](ev);
      } catch (err) {
        console.warn('[hakiaura] quota event listener error:', err);
      }
    }
  };

  const onThemeChange = (cb) => {
    if (typeof cb !== 'function') return () => {};
    themeListeners.push(cb);
    return () => {
      const idx = themeListeners.indexOf(cb);
      if (idx >= 0) themeListeners.splice(idx, 1);
    };
  };

  const notifyThemeUpdated = (manifest) => {
    if (destroyed) return;
    if (manifest && typeof manifest === 'object') {
      globalThis.__hakiauraThemeState = manifest;
    }
    const state = getThemeState();
    for (let i = 0; i < themeListeners.length; i += 1) {
      try {
        themeListeners[i](state);
      } catch (err) {
        console.warn('[hakiaura] theme listener error:', err);
      }
    }
    scheduleSync();
  };

  const getEffectiveSyncGapMs = () => (winBlurred ? SYNC_BLUR_MS : syncMinGapMs);

  const runSync = () => {
    if (destroyed) return;
    if (document.hidden) {
      syncPendingWhileSleep = true;
      return;
    }
    cachedToolbarEl = undefined;
    const now = Date.now();
    const gap = now - lastSyncAt;
    lastSyncAt = now;
    if (!isSleeping && gap < SYNC_BURST_RESET_MS) {
      syncBurstCount += 1;
      if (syncBurstCount >= SYNC_BURST_THRESHOLD && syncMinGapMs < SYNC_BACKOFF_MS) {
        syncMinGapMs = SYNC_BACKOFF_MS;
      }
    } else {
      syncBurstCount = 0;
      syncMinGapMs = SYNC_BASE_MS;
    }
    reportPresence();
    for (let i = 0; i < syncSubscribers.length; i += 1) {
      try {
        syncSubscribers[i]();
      } catch (err) {
        console.warn('[hakiaura] sync subscriber error:', err);
      }
    }
  };

  const scheduleSync = () => {
    if (destroyed) return;
    if (document.hidden) {
      syncPendingWhileSleep = true;
      return;
    }
    const minGap = getEffectiveSyncGapMs();
    const elapsed = Date.now() - lastSyncAt;
    if (elapsed >= minGap) {
      if (syncRaf) return;
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0;
        runSync();
      });
      return;
    }
    if (syncTimer !== null) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      if (destroyed || syncRaf) return;
      if (document.hidden) {
        syncPendingWhileSleep = true;
        return;
      }
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0;
        runSync();
      });
    }, Math.max(16, minGap - elapsed));
  };

  const registerCleanup = (fn) => {
    if (destroyed || typeof fn !== 'function') return;
    cleanups.push(fn);
  };

  const subscribeSync = (fn) => {
    if (destroyed || typeof fn !== 'function') return () => {};
    if (!syncSubscribers.includes(fn)) syncSubscribers.push(fn);
    return () => {
      const idx = syncSubscribers.indexOf(fn);
      if (idx >= 0) syncSubscribers.splice(idx, 1);
    };
  };

  const registerSettingsController = (ctrl) => {
    settingsController = ctrl || null;
  };

  const openSettings = (tab) => settingsController?.open?.(tab);
  const closeSettings = () => settingsController?.close?.();
  const toggleSettings = (tab) => settingsController?.toggle?.(tab);

  // Host route changes mount/unmount large React trees over several waves.
  // Decorative DOM created in the middle of those waves amplifies full-document
  // style recalcs, so first-time mounts wait for a short quiet period (with a
  // bounded fallback so continuous streaming still mounts promptly).
  const shouldDeferMount = (key) => {
    if (destroyed) return false;
    const now = performance.now();
    if (now - lastBodyMutationAt >= MOUNT_QUIET_MS) {
      mountDeferState.delete(key);
      return false;
    }
    const since = mountDeferState.get(key);
    if (since === undefined) {
      mountDeferState.set(key, now);
    } else if (now - since >= MOUNT_MAX_DEFER_MS) {
      mountDeferState.delete(key);
      return false;
    }
    if (deferredSyncTimer === null) {
      deferredSyncTimer = setTimeout(() => {
        deferredSyncTimer = null;
        if (!destroyed && !document.hidden) scheduleSync();
      }, 90);
    }
    return true;
  };

  const isOwnMutation = (m) => {
    if (m.target && isOwnNode(m.target)) return true;
    if (m.type !== 'childList') return false;
    const added = m.addedNodes;
    const removed = m.removedNodes;
    const total = (added?.length || 0) + (removed?.length || 0);
    if (total === 0) return false;
    if (added) {
      for (let i = 0; i < added.length; i += 1) {
        if (!isOwnNode(added[i])) return false;
      }
    }
    if (removed) {
      for (let i = 0; i < removed.length; i += 1) {
        if (!isOwnNode(removed[i])) return false;
      }
    }
    return true;
  };

  const start = () => {
    if (destroyed || started) return;
    started = true;
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
    const target = document.body || document.documentElement;
    if (target && typeof MutationObserver === 'function') {
      bodyObserver = new MutationObserver((mutations) => {
        if (destroyed) return;
        for (let i = 0; i < mutations.length; i += 1) {
          const m = mutations[i];
          if (isOwnMutation(m)) continue;
          if (m.target && isInsideEditor(m.target) && !mutationHasControl(m)) continue;
          lastBodyMutationAt = performance.now();
          scheduleSync();
          break;
        }
      });
      bodyObserver.observe(target, { childList: true, subtree: true });
    }
    if (document.hidden) syncPendingWhileSleep = true;
    else runSync();
  };

  const api = {
    get destroyed() {
      return destroyed;
    },
    HOST_SELECTORS,
    queryHost,
    queryHostAll,
    getPref,
    setPref,
    onPrefChange,
    measure,
    mutate,
    observeResize,
    observeIntersection,
    isWindowSleeping: () => isSleeping,
    isWindowFocused: () => !winBlurred,
    getLastMutationAt: () => lastBodyMutationAt,
    shouldDeferMount,
    onSleepChange,
    registerCleanup,
    subscribeSync,
    scheduleSync,
    start,
    getModelFiberProps,
    getActiveTitlebarToolbar,
    findHostReduxStore,
    resolveActiveCascadeId,
    insertIntoEditor,
    insertFileMention,
    fileUriToFullPath,
    quoteToComposer,
    askBtwWithQuote,
    getLsState,
    onLsUpdate,
    onLsEvent,
    receiveLsSnapshot,
    requestUsageStats,
    getUsageStats,
    onUsageStatsUpdate,
    receiveUsageStats,
    requestHomeAssets,
    onHomeAssetsUpdate,
    receiveHomeAssets,
    requestHomeOceanAtlas,
    onHomeOceanAtlasUpdate,
    receiveHomeOceanAtlas,
    requestMascotSkin,
    onMascotSkinUpdate,
    receiveMascotSkin,
    requestQuotaSummary,
    getQuotaSummary,
    onQuotaSummaryUpdate,
    receiveQuotaSummary,
    requestPrismHud,
    getPrismHud,
    onPrismHudUpdate,
    receivePrismHud,
    onQuotaEvent,
    emitQuotaEvent,
    isOwnNode,
    isInsideEditor,
    getThemeState,
    getTheme,
    listThemes,
    setTheme,
    setModelColorMode,
    reloadThemes,
    getLocalConfig,
    onLocalConfigUpdate,
    receiveLocalConfig,
    requestLocalConfig,
    getSystemFonts,
    onSystemFontsUpdate,
    receiveSystemFonts,
    requestSystemFonts,
    exportLocalConfig,
    importLocalConfig,
    clearLocalOverrides,
    getUpdateCheck,
    onUpdateCheckUpdate,
    receiveUpdateCheck,
    requestUpdateCheck,
    requestGitContext,
    listGitBranches,
    switchGitBranch,
    receiveGitResponse,
    setTypographyOverride,
    setAvatarSlot,
    uploadAvatar,
    onThemeChange,
    notifyThemeUpdated,
    registerSettingsController,
    openSettings,
    closeSettings,
    toggleSettings,
    mascot: null,
  };

  globalThis.__hakiaura = api;

  globalThis.__hakiauraCleanup = () => {
    if (destroyed) return;
    destroyed = true;
    if (syncRaf) {
      cancelAnimationFrame(syncRaf);
      syncRaf = 0;
    }
    if (fastDomRaf) {
      cancelAnimationFrame(fastDomRaf);
      fastDomRaf = 0;
    }
    measureQueue.length = 0;
    mutateQueue.length = 0;
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    syncPendingWhileSleep = false;
    syncBurstCount = 0;
    syncMinGapMs = SYNC_BASE_MS;
    if (deferredSyncTimer !== null) {
      clearTimeout(deferredSyncTimer);
      deferredSyncTimer = null;
    }
    mountDeferState.clear();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('focus', onWindowFocus);
    try { bodyObserver?.disconnect(); } catch {}
    bodyObserver = null;
    try { sharedRO?.disconnect(); } catch {}
    sharedRO = null;
    for (const pool of ioPools.values()) {
      try { pool.io.disconnect(); } catch {}
    }
    ioPools.clear();
    for (let i = cleanups.length - 1; i >= 0; i -= 1) {
      try {
        cleanups[i]();
      } catch (err) {
        console.warn('[hakiaura] cleanup error:', err);
      }
    }
    cleanups.length = 0;
    syncSubscribers.length = 0;
    themeListeners.length = 0;
    sleepListeners.length = 0;
    lsListeners.length = 0;
    lsEventListeners.length = 0;
    quotaEventListeners.length = 0;
    usageStatsListeners.length = 0;
    quotaSummaryListeners.length = 0;
    prismHudListeners.length = 0;
    localConfigListeners.length = 0;
    systemFontsListeners.length = 0;
    updateCheckListeners.length = 0;
    for (const [reqId, entry] of Array.from(gitPending.entries())) {
      gitPending.delete(reqId);
      clearTimeout(entry.timer);
      try {
        entry.resolve({ ok: false, error: 'destroyed' });
      } catch {}
    }
    homeAssetsListeners.length = 0;
    homeOceanAtlasListeners.length = 0;
    mascotSkinListeners.length = 0;
    lsState = null;
    usageStatsState = null;
    quotaSummaryState = null;
    prismHudState = null;
    localConfigState = null;
    systemFontsState = null;
    updateCheckState = null;
    lastPresenceSig = '';
    lastBodyMutationAt = 0;
    prefListeners.clear();
    settingsController = null;
    cachedReduxStore = null;
    cachedReduxRootEl = null;
    cachedReduxPath = null;
    document.documentElement?.removeAttribute?.(ROOT_ATTR);
    document.documentElement?.removeAttribute?.(SLEEP_ATTR);
    document.documentElement?.removeAttribute?.(INK_TEXT_ATTR);
    document.documentElement?.removeAttribute?.(DOT_GRID_ATTR);
    delete globalThis.__hakiaura;
    delete globalThis.__hakiauraPeriodicCore;
    delete globalThis.__hakiauraMascotSkins;
    delete globalThis.__hakiauraHomeHakimiAssets;
    delete globalThis.__hakiauraHomeStage;
    delete globalThis.__hakiauraPluginIcons;
    delete globalThis.__hakiauraToolbarSvgs;
    delete globalThis.__hakiauraAvatars;
    delete globalThis.__hakiauraLocalConfig;
    delete globalThis.__hakiauraLocaleBundles;
    delete globalThis.__hakiauraThemeState;
    delete globalThis.__hakiauraCleanup;
    delete globalThis.__hakiauraRuntimeHash;
  };
})();
