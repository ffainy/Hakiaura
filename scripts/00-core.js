(() => {
  const ROOT_ATTR = 'data-agy-ui-tweaks';
  const cleanups = [];
  const syncSubscribers = [];

  let started = false;
  let destroyed = false;
  let syncRaf = 0;
  let syncTimer = null;
  let lastSyncAt = 0;
  let bodyObserver = null;

  let cachedReduxStore = null;
  let cachedReduxRootEl = null;
  let cachedReduxPath = null;

  document.documentElement.setAttribute(ROOT_ATTR, '1');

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
        '.agy-ps-backdrop, .agy-ps-drawer, .agy-mascot, .agy-mini-hud, .agy-smooth-caret, .agy-model-display, .agy-home-stage, .agy-home-ripple-canvas, .agy-home-hakimi-canvas, .agy-home-hero, .agy-toolbar-pin-group, .agy-toolbar-pin-btn, .agy-menu-pin-btn, .agy-conv-backdrop, .agy-msg-avatar, .agy-msg-avatar-rail, [data-agy-footer-proxy], [data-agy-peek-resizer]',
      ),
    );
  };

  const runSync = () => {
    if (destroyed) return;
    lastSyncAt = Date.now();
    for (let i = 0; i < syncSubscribers.length; i += 1) {
      try {
        syncSubscribers[i]();
      } catch (err) {
        console.warn('[agy-ui-tweaks] sync subscriber error:', err);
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
    registerCleanup,
    subscribeSync,
    scheduleSync,
    start,
    getModelFiberProps,
    findHostReduxStore,
    isOwnNode,
  };

  globalThis.__agyUiTweaks = api;

  globalThis.__agyUiTweaksCleanup = () => {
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
        console.warn('[agy-ui-tweaks] cleanup error:', err);
      }
    }
    cleanups.length = 0;
    syncSubscribers.length = 0;
    cachedReduxStore = null;
    cachedReduxRootEl = null;
    cachedReduxPath = null;
    document.documentElement?.removeAttribute?.(ROOT_ATTR);
    delete globalThis.__agyUiTweaks;
    delete globalThis.__agyUiTweaksPeriodicCore;
    delete globalThis.__agyUiTweaksMascotSkins;
    delete globalThis.__agyUiTweaksHomeHakimiAssets;
    delete globalThis.__agyUiTweaksHomeStage;
    delete globalThis.__agyUiTweaksPluginIcons;
    delete globalThis.__agyUiTweaksToolbarSvgs;
    delete globalThis.__agyUiTweaksAvatars;
    delete globalThis.__agyUiTweaksCleanup;
    delete globalThis.__agyUiTweaksRuntimeHash;
  };
})();
