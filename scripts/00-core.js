(() => {
  const ROOT_ATTR = 'data-hakiaura';
  const cleanups = [];
  const syncSubscribers = [];
  const themeListeners = [];

  let started = false;
  let destroyed = false;
  let syncRaf = 0;
  let syncTimer = null;
  let lastSyncAt = 0;
  let bodyObserver = null;

  let cachedReduxStore = null;
  let cachedReduxRootEl = null;
  let cachedReduxPath = null;
  let settingsController = null;

  document.documentElement.setAttribute(ROOT_ATTR, '1');

  const migrateStorage = (newKey, legacyKey) => {
    try {
      const existing = localStorage.getItem(newKey);
      if (existing !== null) return existing;
      if (legacyKey) {
        const legacy = localStorage.getItem(legacyKey);
        if (legacy !== null) {
          localStorage.setItem(newKey, legacy);
          return legacy;
        }
      }
    } catch {}
    return null;
  };

  const resolveCachedFiberByPath = (rootFiber, path) => {
    let cur = rootFiber;
    for (let i = 0; i < path.length && cur; i += 1) {
      cur = path[i] === 'child' ? cur.child : cur.sibling;
    }
    return cur || null;
  };

  const getModelFiberProps = (modelBtn) => {
    if (!modelBtn) return null;
    try {
      const fk = Object.keys(modelBtn).find((k) => k.startsWith('__reactFiber$'));
      for (let cur = fk && modelBtn[fk], d = 0; cur && d < 35; cur = cur.return, d += 1) {
        const mp = cur.memoizedProps;
        if (mp && Array.isArray(mp.modelOptions) && typeof mp.setSelectedModel === 'function') {
          return mp;
        }
        if (mp && mp.value && Array.isArray(mp.value.modelOptions) && typeof mp.value.setSelectedModel === 'function') {
          return mp.value;
        }
      }
    } catch {}
    return null;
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

  const isOwnNode = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(
      target.closest(
        '.hakiaura-ps-backdrop, .hakiaura-ps-drawer, .hakiaura-settings-backdrop, .hakiaura-settings-drawer, .hakiaura-settings-trigger, .hakiaura-mascot, .hakiaura-mascot-menu, .hakiaura-mini-hud, .hakiaura-smooth-caret, .hakiaura-model-display, .hakiaura-home-stage, .hakiaura-home-ripple-canvas, .hakiaura-home-hakimi-canvas, .hakiaura-home-hero, .hakiaura-toolbar-pin-group, .hakiaura-toolbar-pin-btn, .hakiaura-menu-pin-btn, .hakiaura-conv-backdrop, .hakiaura-msg-avatar, .hakiaura-msg-avatar-rail, [data-hakiaura-footer-proxy], [data-hakiaura-peek-resizer]',
      ),
    );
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

  const runSync = () => {
    if (destroyed) return;
    lastSyncAt = Date.now();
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
    const elapsed = Date.now() - lastSyncAt;
    if (elapsed >= 120) {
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
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0;
        runSync();
      });
    }, Math.max(16, 120 - elapsed));
  };

  const registerCleanup = (fn) => {
    if (typeof fn === 'function') cleanups.push(fn);
  };

  const subscribeSync = (fn) => {
    if (typeof fn === 'function') syncSubscribers.push(fn);
  };

  const registerSettingsController = (ctrl) => {
    settingsController = ctrl || null;
  };

  const openSettings = (tab) => settingsController?.open?.(tab);
  const closeSettings = () => settingsController?.close?.();
  const toggleSettings = (tab) => settingsController?.toggle?.(tab);

  const start = () => {
    if (destroyed || started) return;
    started = true;
    const target = document.body || document.documentElement;
    if (target && typeof MutationObserver === 'function') {
      bodyObserver = new MutationObserver((mutations) => {
        if (destroyed) return;
        for (let i = 0; i < mutations.length; i += 1) {
          const m = mutations[i];
          if (m.target && isOwnNode(m.target)) continue;
          scheduleSync();
          break;
        }
      });
      bodyObserver.observe(target, { childList: true, subtree: true });
    }
    runSync();
  };

  const api = {
    get destroyed() {
      return destroyed;
    },
    migrateStorage,
    registerCleanup,
    subscribeSync,
    scheduleSync,
    start,
    getModelFiberProps,
    findHostReduxStore,
    isOwnNode,
    getThemeState,
    getTheme,
    listThemes,
    setTheme,
    setModelColorMode,
    reloadThemes,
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
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    try { bodyObserver?.disconnect(); } catch {}
    bodyObserver = null;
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
    settingsController = null;
    cachedReduxStore = null;
    cachedReduxRootEl = null;
    cachedReduxPath = null;
    document.documentElement?.removeAttribute?.(ROOT_ATTR);
    delete globalThis.__hakiaura;
    delete globalThis.__hakiauraPeriodicCore;
    delete globalThis.__hakiauraMascotSkins;
    delete globalThis.__hakiauraHomeHakimiAssets;
    delete globalThis.__hakiauraHomeStage;
    delete globalThis.__hakiauraPluginIcons;
    delete globalThis.__hakiauraToolbarSvgs;
    delete globalThis.__hakiauraAvatars;
    delete globalThis.__hakiauraThemeState;
    delete globalThis.__hakiauraCleanup;
    delete globalThis.__hakiauraRuntimeHash;
  };
})();
