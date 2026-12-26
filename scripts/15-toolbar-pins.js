(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PINNED_STORAGE_KEY = 'hakiaura:toolbar-pinned-plugins';
  const LEGACY_PINNED_STORAGE_KEY = 'agy-ui-tweaks:toolbar-pinned-plugins';
  const ICONS_STORAGE_KEY = 'hakiaura:toolbar-plugin-icons';
  const LEGACY_ICONS_STORAGE_KEY = 'agy-ui-tweaks:toolbar-plugin-icons';
  const DEFAULT_PINNED_PLUGINS = ['agy-git-tree/git_tree'];
  const MAX_PINNED = 12;
  const HOST_DISCOVERY_TTL_MS = 5000;
  const MAX_ICON_SRC_LEN = 96 * 1024;
  const SIDECAR_ID_RE = /^[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)?$/;
  const SAFE_DATA_IMAGE_RE = /^data:image\/(?:svg\+xml|png|webp|jpeg|jpg|gif|x-icon|vnd\.microsoft\.icon)[;,]/i;

  const PIN_GROUP_CLASS = 'hakiaura-toolbar-pin-group';
  const PIN_BTN_CLASS = 'hakiaura-toolbar-pin-btn';
  const PIN_ICON_CLASS = 'hakiaura-toolbar-pin-icon';
  const MENU_PIN_BTN_CLASS = 'hakiaura-menu-pin-btn';
  const MENU_HAS_PIN_ATTR = 'data-hakiaura-has-pin';

  const FALLBACK_PLUGIN_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3v3.5"/><path d="M12 17.5V21"/><path d="M5.6 5.6l2.5 2.5"/><path d="M15.9 15.9l2.5 2.5"/>' +
    '<circle cx="12" cy="12" r="3.6"/>' +
    '</svg>';

  const ALLOWED_SVG_TAGS = new Set([
    'svg',
    'g',
    'path',
    'circle',
    'rect',
    'line',
    'polyline',
    'polygon',
    'ellipse',
    'defs',
    'clippath',
    'title',
  ]);

  const PIN_SVG_OUTLINE =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 17v5"/>' +
    '<path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>' +
    '</svg>';

  const PIN_SVG_FILLED =
    '<svg viewBox="0 0 24 24" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 17v5"/>' +
    '<path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>' +
    '</svg>';

  const pluginMeta = new Map();
  const cachedIconMap = new Map();

  let pinnedPlugins = [];
  let toolbarPinGroupEl = null;
  let attrObserver = null;
  let activeRefreshRaf = 0;
  let pendingTimers = new Set();

  let hostDiscoveryCache = {
    at: 0,
    map: new Map(),
    disabledIds: new Set(),
    discovered: false,
    sawExtensibility: false,
    resolveSidecarLink: null,
    extensibility: null,
  };

  function scheduleTrackedTimeout(fn, delayMs) {
    if (Hakiaura.destroyed) return null;
    const id = setTimeout(() => {
      pendingTimers.delete(id);
      if (!Hakiaura.destroyed) fn();
    }, delayMs);
    pendingTimers.add(id);
    return id;
  }

  function clearTrackedTimers() {
    for (const id of pendingTimers) clearTimeout(id);
    pendingTimers.clear();
  }

  function normalizeSidecarId(raw) {
    if (typeof raw !== 'string') return '';
    const s = raw.trim();
    if (!s || s.length > 120 || !SIDECAR_ID_RE.test(s)) return '';
    if (s.split('/').some((seg) => !seg || seg === '.' || seg === '..')) return '';
    return s;
  }

  function isSafeIconSrc(raw) {
    if (typeof raw !== 'string') return false;
    const s = raw.trim();
    if (!s || s.length > MAX_ICON_SRC_LEN) return false;
    return SAFE_DATA_IMAGE_RE.test(s) || /^https?:\/\//i.test(s);
  }

  function sanitizePinnedList(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const id = normalizeSidecarId(item);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
      if (out.length >= MAX_PINNED) break;
    }
    return out;
  }

  function loadPinnedPlugins() {
    try {
      const raw = Hakiaura.migrateStorage(PINNED_STORAGE_KEY, LEGACY_PINNED_STORAGE_KEY);
      if (raw === null) {
        const initial = sanitizePinnedList(DEFAULT_PINNED_PLUGINS);
        try {
          localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(initial));
        } catch {}
        return initial;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return sanitizePinnedList(DEFAULT_PINNED_PLUGINS);
      }
      return sanitizePinnedList(parsed);
    } catch {
      return sanitizePinnedList(DEFAULT_PINNED_PLUGINS);
    }
  }

  function savePinnedPlugins(list) {
    const clean = sanitizePinnedList(list);
    pinnedPlugins = clean;
    try {
      localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(clean));
    } catch {}
    return clean;
  }

  function loadCachedIcons() {
    try {
      const raw = Hakiaura.migrateStorage(ICONS_STORAGE_KEY, LEGACY_ICONS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      for (const [k, v] of Object.entries(parsed)) {
        const id = normalizeSidecarId(k);
        if (id && isSafeIconSrc(v)) {
          cachedIconMap.set(id, v.trim());
        }
      }
    } catch {}
  }

  function persistCachedIcons() {
    try {
      const pinnedSet = new Set(pinnedPlugins);
      const out = {};
      for (const id of pinnedSet) {
        const src = cachedIconMap.get(id);
        if (src && isSafeIconSrc(src)) out[id] = src;
      }
      localStorage.setItem(ICONS_STORAGE_KEY, JSON.stringify(out));
    } catch {}
  }

  function rememberPluginIcon(sidecarId, src) {
    const id = normalizeSidecarId(sidecarId);
    if (!id || !isSafeIconSrc(src)) return;
    const clean = src.trim();
    if (cachedIconMap.get(id) !== clean) {
      cachedIconMap.set(id, clean);
      if (pinnedPlugins.includes(id)) {
        persistCachedIcons();
      }
    }
  }

  function getPreloadedPluginIcon(sidecarId, meta) {
    const preloaded = globalThis.__hakiauraPluginIcons;
    if (!preloaded || typeof preloaded !== 'object') return '';
    const candidates = [
      meta?.pluginName ? String(meta.pluginName).trim().toLowerCase() : '',
      sidecarId.split('/')[0]?.trim().toLowerCase() || '',
      sidecarId.toLowerCase(),
    ];
    for (const key of candidates) {
      if (!key) continue;
      const val = preloaded[key];
      if (isSafeIconSrc(val)) return val.trim();
    }
    return '';
  }

  function getPreloadedToolbarSvg(sidecarId, meta) {
    const preloaded = globalThis.__hakiauraToolbarSvgs;
    if (!preloaded || typeof preloaded !== 'object') return '';
    const candidates = [
      meta?.pluginName ? String(meta.pluginName).trim().toLowerCase() : '',
      sidecarId.split('/')[0]?.trim().toLowerCase() || '',
      sidecarId.toLowerCase(),
    ];
    for (const key of candidates) {
      if (!key) continue;
      const val = preloaded[key];
      if (typeof val === 'string' && val.trim() && val.length <= 16 * 1024) {
        return val.trim();
      }
    }
    return '';
  }

  function parseSafeInlineSvg(rawSvg) {
    if (typeof rawSvg !== 'string' || !rawSvg.trim() || typeof DOMParser !== 'function') return null;
    try {
      const doc = new DOMParser().parseFromString(rawSvg, 'image/svg+xml');
      const root = doc.documentElement;
      if (!root || root.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
        return null;
      }
      const sanitizeNode = (el) => {
        const tag = el.tagName.toLowerCase();
        if (!ALLOWED_SVG_TAGS.has(tag)) return false;
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const val = String(attr.value || '');
          if (
            name.startsWith('on') ||
            name === 'style' ||
            name === 'href' ||
            name === 'xlink:href' ||
            /javascript:|data:|expression\s*\(|url\s*\(/i.test(val)
          ) {
            el.removeAttribute(attr.name);
          }
        }
        for (const child of Array.from(el.children)) {
          if (!sanitizeNode(child)) child.remove();
        }
        return true;
      };
      if (!sanitizeNode(root)) return null;
      root.removeAttribute('width');
      root.removeAttribute('height');
      root.setAttribute('aria-hidden', 'true');
      return document.importNode(root, true);
    } catch {
      return null;
    }
  }

  function resolvePluginIconSrc(sidecarId, meta, skipCached = false) {
    if (!skipCached) {
      const cached = cachedIconMap.get(sidecarId);
      if (cached && isSafeIconSrc(cached)) return cached;
    }
    return getPreloadedPluginIcon(sidecarId, meta);
  }

  function formatFallbackTitle(sidecarId) {
    const seg = sidecarId.includes('/') ? sidecarId.split('/')[1] : sidecarId;
    return seg
      .replace(/[_-]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .trim() || sidecarId;
  }

  function parseHostSidecarMeta(id, scCfg, fallbackTitle, extra = null) {
    const cfgObj = scCfg && typeof scCfg === 'object' ? scCfg : {};
    const views = Array.isArray(cfgObj.uiConfig?.views) ? cfgObj.uiConfig.views : [];
    const view = views.find((v) => v && v.entrypoint === 1) || views[0] || null;
    const rawPath = typeof view?.path === 'string' && view.path.trim() ? view.path.trim() : '/';
    const viewPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    const title = String(
      view?.title || cfgObj.uiConfig?.displayName || cfgObj.displayName || fallbackTitle || formatFallbackTitle(id),
    ).trim();
    const meta = {
      sidecarId: id,
      pluginName: String(extra?.pluginName || id.split('/')[0] || ''),
      title: title || formatFallbackTitle(id),
      viewPath,
      targetPath: `${id}${viewPath}`,
    };
    if (extra && typeof extra.isBundled === 'boolean') {
      meta.isBundled = extra.isBundled;
    }
    return meta;
  }

  function isLikelyHostPluginsContext(val) {
    if (!val || typeof val !== 'object' || !Array.isArray(val.plugins)) return false;
    return (
      typeof val.reloadPlugins === 'function' ||
      typeof val.togglePlugin === 'function' ||
      typeof val.setPluginEnabled === 'function' ||
      typeof val.installPlugin === 'function' ||
      typeof val.uninstallPlugin === 'function' ||
      typeof val.isLoading === 'boolean' ||
      typeof val.pluginsLoading === 'boolean'
    );
  }

  function probeBuiltinSidecarViaBridge(resolveSidecarLink, id) {
    if (typeof resolveSidecarLink !== 'function' || !id) return null;
    for (const target of [`${id}/`, id]) {
      try {
        const res = resolveSidecarLink(target);
        const resolvedId = normalizeSidecarId(res?.icon?.props?.sidecarId);
        if (res && resolvedId === id) {
          const title = String(res.title || formatFallbackTitle(id)).trim();
          return {
            sidecarId: id,
            pluginName: id.split('/')[0] || '',
            title,
            viewPath: '/',
            targetPath: `${id}/`,
            isBundled: true,
          };
        }
      } catch {}
    }
    return null;
  }

  function discoverHostSidecarPlugins(force = false) {
    const now = Date.now();
    if (!force && hostDiscoveryCache.at && now - hostDiscoveryCache.at < HOST_DISCOVERY_TTL_MS) {
      return hostDiscoveryCache;
    }
    const found = new Map();
    const disabledIds = new Set();
    let discovered = false;
    let sawExtensibility = false;
    let resolveSidecarLinkFn = null;
    let extensibilityObj = null;

    try {
      const rootEl = document.getElementById('root') || document.body?.firstElementChild;
      if (rootEl) {
        const fk = Object.keys(rootEl).find((k) => k.startsWith('__reactContainer') || k.startsWith('__reactFiber'));
        const start = fk ? rootEl[fk]?.current || rootEl[fk] : null;
        if (start) {
          const queue = [start];
          let head = 0;
          let visited = 0;
          let sawPluginsCtx = false;
          let sawLikelyEmptyHostContext = false;
          const extEntries = [];
          const pluginEntries = [];
          const pluginsKnownIds = new Set();

          while (head < queue.length && visited < 6000) {
            const f = queue[head++];
            visited += 1;
            const val = f?.memoizedProps?.value;
            if (val && typeof val === 'object') {
              // 1. AGY 2.37+ extensibility provider (includes bundled & installed sidecars)
              if (!sawExtensibility && typeof val.get === 'function' && Array.isArray(val.featureNames)) {
                try {
                  const ext = val.get('extensibility');
                  if (ext && typeof ext === 'object') {
                    extensibilityObj = ext;
                  }
                  const prov = ext && ext.provider;
                  const states = prov && typeof prov.getState === 'function' ? prov.getState() : null;
                  if (Array.isArray(states) && states.length > 0) {
                    sawExtensibility = true;
                    for (const sc of states) {
                      const id = normalizeSidecarId(sc?.sidecarId);
                      if (!id) continue;
                      const scCfg = sc?.config || {};
                      const isEnabled = !scCfg.disabled && scCfg.hasWebUi !== false && sc?.userConfig?.enabled !== false;
                      const isBundled = typeof sc?.isBundled === 'boolean' ? sc.isBundled : undefined;
                      const meta = parseHostSidecarMeta(id, scCfg, id.split('/')[0], {
                        pluginName: id.split('/')[0] || '',
                        isBundled,
                      });
                      extEntries.push({ id, isEnabled, isBundled, meta });
                    }
                  }
                } catch {}
              }

              // 2. Installed user plugins context (tracks live enable/disable/uninstall)
              if (!sawPluginsCtx && Array.isArray(val.plugins)) {
                let matchedSidecars = false;
                const localEnabled = [];
                const localKnown = [];
                const localDisabled = [];
                for (const p of val.plugins) {
                  if (!p || typeof p !== 'object' || !Array.isArray(p.sidecars)) continue;
                  matchedSidecars = true;
                  const pluginDisabled = Boolean(p.disabled || p.forceDisabled);
                  for (const sc of p.sidecars) {
                    const id = normalizeSidecarId(sc?.sidecarId);
                    if (!id) continue;
                    localKnown.push(id);
                    const scCfg = sc?.config || {};
                    if (pluginDisabled || scCfg.disabled || scCfg.hasWebUi === false) {
                      localDisabled.push(id);
                      continue;
                    }
                    const meta = parseHostSidecarMeta(id, scCfg, p.displayName || p.name, {
                      pluginName: String(p.name || ''),
                    });
                    localEnabled.push({ id, meta });
                  }
                }
                if (matchedSidecars) {
                  sawPluginsCtx = true;
                  for (const id of localKnown) pluginsKnownIds.add(id);
                  for (const id of localDisabled) disabledIds.add(id);
                  for (const item of localEnabled) pluginEntries.push(item);
                } else if (isLikelyHostPluginsContext(val)) {
                  if (
                    val.plugins.length === 0 ||
                    val.plugins.every((p) => p && typeof p === 'object' && (typeof p.name === 'string' || typeof p.id === 'string'))
                  ) {
                    sawLikelyEmptyHostContext = true;
                  }
                }
              }

              // 3. Fallback resolveSidecarLink
              if (!resolveSidecarLinkFn && typeof val.resolveSidecarLink === 'function') {
                resolveSidecarLinkFn = val.resolveSidecarLink;
              }

              if (sawExtensibility && sawPluginsCtx) {
                break;
              }
            }
            if (f?.child) queue.push(f.child);
            if (f?.sibling) queue.push(f.sibling);
          }

          if (!sawPluginsCtx && sawLikelyEmptyHostContext) {
            sawPluginsCtx = true;
          }
          discovered = sawExtensibility || sawPluginsCtx;

          for (const { id, meta } of pluginEntries) {
            if (disabledIds.has(id)) continue;
            found.set(id, meta);
            const prev = pluginMeta.get(id) || {};
            pluginMeta.set(id, { ...prev, ...meta });
          }
          for (const { id, isEnabled, isBundled, meta } of extEntries) {
            if (!isEnabled) {
              disabledIds.add(id);
              found.delete(id);
              continue;
            }
            if (disabledIds.has(id)) continue;
            if (isBundled === false && sawPluginsCtx && !pluginsKnownIds.has(id)) continue;
            if (!found.has(id)) {
              found.set(id, meta);
              const prev = pluginMeta.get(id) || {};
              pluginMeta.set(id, { ...prev, ...meta });
            }
          }
        }
      }
    } catch {}

    hostDiscoveryCache = {
      at: now,
      map: found,
      disabledIds,
      discovered,
      sawExtensibility,
      resolveSidecarLink: resolveSidecarLinkFn,
      extensibility: extensibilityObj,
    };
    return hostDiscoveryCache;
  }

  function isPluginVisibleInHost(sidecarId, hostInfo = null) {
    const id = normalizeSidecarId(sidecarId);
    if (!id) return false;
    const info = hostInfo || discoverHostSidecarPlugins();
    if (!info.discovered) return true;
    if (info.map.has(id)) return true;
    if (info.disabledIds && info.disabledIds.has(id)) return false;
    if (!info.sawExtensibility && info.resolveSidecarLink) {
      const meta = probeBuiltinSidecarViaBridge(info.resolveSidecarLink, id);
      if (meta) {
        info.map.set(id, meta);
        const prev = pluginMeta.get(id) || {};
        pluginMeta.set(id, { ...prev, ...meta });
        return true;
      }
    }
    return false;
  }

  function getActiveConversationId() {
    try {
      const pathname = String(window.location?.pathname || '');
      const m = pathname.match(/\/(?:conversation|conversations|c)\/([a-zA-Z0-9_-]+)/i);
      if (m && m[1]) return m[1].trim();
    } catch {}
    const views = Array.from(document.querySelectorAll('[data-testid="conversation-view"]'));
    for (const el of views) {
      const r = el.getBoundingClientRect?.();
      if (r && r.width > 0 && r.height > 0) {
        const cid = String(el.getAttribute?.('data-cascade-id') || '').trim();
        if (cid) return cid;
      }
    }
    return '';
  }

  function findSidecarLinkBridge() {
    const activeCid = getActiveConversationId();
    let fallback = null;
    try {
      const searchFiber = (start, limit) => {
        if (!start) return null;
        const queue = [start];
        let visited = 0;
        while (queue.length && visited < limit) {
          const f = queue.shift();
          visited += 1;
          const v = f?.memoizedProps?.value;
          if (v && typeof v.onSidecarLinkClick === 'function' && typeof v.resolveSidecarLink === 'function') {
            const bridgeCid = String(v.cascadeId || '').trim();
            if (activeCid && bridgeCid === activeCid) {
              return v;
            }
            if (!fallback) fallback = v;
            if (!activeCid) return v;
          }
          if (f?.child) queue.push(f.child);
          if (f?.sibling) queue.push(f.sibling);
        }
        return null;
      };

      const convoViews = Array.from(document.querySelectorAll('[data-testid="conversation-view"]'));
      const activeView =
        convoViews.find((el) => {
          const cid = String(el.getAttribute?.('data-cascade-id') || '').trim();
          return activeCid && cid === activeCid;
        }) ||
        convoViews.find((el) => {
          const r = el.getBoundingClientRect?.();
          return r && r.width > 0 && r.height > 0;
        }) ||
        null;

      if (activeView) {
        const cfk = Object.keys(activeView).find((k) => k.startsWith('__reactFiber'));
        if (cfk && activeView[cfk]) {
          const hit = searchFiber(activeView[cfk], 4000);
          if (hit) return hit;
        }
      }

      const rootEl = document.getElementById('root') || document.body?.firstElementChild;
      if (rootEl) {
        const fk = Object.keys(rootEl).find((k) => k.startsWith('__reactContainer') || k.startsWith('__reactFiber'));
        const start = fk ? rootEl[fk]?.current || rootEl[fk] : null;
        if (start) {
          const hit = searchFiber(start, 6000);
          if (hit) return hit;
        }
      }
    } catch {}
    return fallback;
  }

  function findActiveTitlebarToolbar() {
    if (typeof Hakiaura.getActiveTitlebarToolbar === 'function') {
      return Hakiaura.getActiveTitlebarToolbar();
    }
    const split = document.querySelector('[data-testid="aux-pane-split"]');
    const root = split?.firstElementChild || document;
    const list = Array.from(root.querySelectorAll('[data-testid="pane-titlebar-toolbar"]'));
    for (const tb of list) {
      const r = tb.getBoundingClientRect?.();
      if (!r || (r.width > 0 && r.height > 0)) return tb;
    }
    return list[0] || null;
  }

  function findSidecarTabInStrip(strip, sidecarId) {
    if (!strip || !sidecarId) return null;
    const prefix = `sidecar__${sidecarId}__`;
    const exactId = `${prefix}/`;
    const buttons = strip.querySelectorAll('button');
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      if (btn.getAttribute('data-testid') === 'side-panel-new-tab-button') continue;
      const attrTabId = btn.getAttribute('data-tab-id') || '';
      if (btn.getAttribute('aria-label') && !attrTabId) continue;
      if (attrTabId === exactId || attrTabId.startsWith(prefix)) {
        return btn;
      }
      try {
        const fk = Object.keys(btn).find((k) => k.startsWith('__reactFiber'));
        let f = fk ? btn[fk] : null;
        for (let d = 0; d < 6 && f; d += 1, f = f.return) {
          const tab = f?.memoizedProps?.tab;
          if (
            tab &&
            (tab.id === exactId ||
              (typeof tab.id === 'string' && tab.id.startsWith(prefix)) ||
              normalizeSidecarId(tab.content?.sidecarView?.sidecarId) === sidecarId)
          ) {
            return btn;
          }
        }
      } catch {}
    }
    return null;
  }

  function isSidecarActive(sidecarId) {
    const id = normalizeSidecarId(sidecarId);
    if (!id) return false;
    const auxPane = document.querySelector('[data-aux-pane-open]');
    const strip = document.querySelector('[data-side-panel-strip]');
    const isAuxOpen = auxPane ? auxPane.getAttribute('data-aux-pane-open') === 'true' : Boolean(strip);
    if (!isAuxOpen) return false;
    const activeTabId = strip?.getAttribute('data-active-tab-id') || '';
    const prefix = `sidecar__${id}__`;
    if (activeTabId && (activeTabId === `${prefix}/` || activeTabId.startsWith(prefix))) {
      return true;
    }
    if (strip) {
      const tabBtn = findSidecarTabInStrip(strip, id);
      if (tabBtn) {
        if (
          tabBtn.getAttribute('aria-selected') === 'true' ||
          tabBtn.getAttribute('data-active') === 'true' ||
          tabBtn.getAttribute('data-state') === 'active'
        ) {
          return true;
        }
        const tabContainer = tabBtn.closest?.('.agy-aux-tab');
        if (tabContainer && tabContainer.classList.contains('bg-secondary')) {
          return true;
        }
      }
    }
    return false;
  }

  function refreshActiveStatesOnly() {
    if (Hakiaura.destroyed || !toolbarPinGroupEl || !toolbarPinGroupEl.isConnected) return;
    const buttons = toolbarPinGroupEl.querySelectorAll(`.${PIN_BTN_CLASS}`);
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      const id = btn.getAttribute('data-hakiaura-pin-sidecar') || '';
      if (!id) continue;
      const active = isSidecarActive(id);
      const nextPressed = active ? 'true' : 'false';
      if (btn.classList.contains('is-active') !== active) {
        btn.classList.toggle('is-active', active);
      }
      if (btn.getAttribute('aria-pressed') !== nextPressed) {
        btn.setAttribute('aria-pressed', nextPressed);
      }
    }
  }

  function scheduleActiveStateRefresh() {
    if (Hakiaura.destroyed || activeRefreshRaf) return;
    activeRefreshRaf = requestAnimationFrame(() => {
      activeRefreshRaf = 0;
      refreshActiveStatesOnly();
    });
  }

  function findCurrentPanelScope() {
    try {
      const strip = document.querySelector('[data-side-panel-strip]');
      if (strip) {
        const fk = Object.keys(strip).find((k) => k.startsWith('__reactFiber'));
        let f = fk ? strip[fk] : null;
        for (let i = 0; i < 8 && f; i += 1, f = f.return) {
          const scope = f?.memoizedProps?.panelScope;
          if (scope && typeof scope === 'object' && typeof scope.kind === 'string') {
            return scope;
          }
        }
      }
    } catch {}
    const cid = getActiveConversationId();
    return cid ? { kind: 'cascadeId', cascadeId: cid } : null;
  }

  function openSidecarViaRedux(sidecarId, meta) {
    const store = Hakiaura.findHostReduxStore?.();
    if (!store || typeof store.dispatch !== 'function') return false;
    const panelScope = findCurrentPanelScope();
    if (!panelScope) return false;

    const hostInfo = discoverHostSidecarPlugins();
    const ext = hostInfo.extensibility;
    const viewPath = meta?.viewPath || '/';
    const title = meta?.title || formatFallbackTitle(sidecarId);
    let resolvedUrl = '';
    let liveSidecar = null;

    try {
      const cascadeId = panelScope.kind === 'cascadeId' ? panelScope.cascadeId : undefined;
      const prov = (cascadeId && ext?.getSidecarsProvider?.(cascadeId)) || ext?.provider;
      const states = prov && typeof prov.getState === 'function' ? prov.getState() : null;
      if (Array.isArray(states)) {
        liveSidecar = states.find((sc) => normalizeSidecarId(sc?.sidecarId) === sidecarId) || null;
      }
      if (liveSidecar?.baseUrl && typeof ext?.resolveSidecarUrl === 'function') {
        resolvedUrl = String(ext.resolveSidecarUrl(liveSidecar.baseUrl, viewPath) || '');
      }
    } catch {}

    const tabId = `sidecar__${sidecarId}__${viewPath}`;
    const content = {
      type: 'sidecarView',
      sidecarView: {
        sidecarId,
        path: viewPath,
        url: resolvedUrl,
        title,
      },
    };

    try {
      store.dispatch({
        type: 'sidePanelV2/setContent',
        payload: { panelScope, content, tabId },
      });
      store.dispatch({
        type: 'sidePanel/setSidePanelOpen',
        payload: { panelScope, isOpen: true },
      });
      // Auto-start lazy/stopped sidecar if host exposes ensureSidecarStarted
      if (
        !resolvedUrl &&
        typeof ext?.ensureSidecarStarted === 'function' &&
        panelScope.kind === 'cascadeId' &&
        panelScope.cascadeId
      ) {
        Promise.resolve(ext.ensureSidecarStarted(sidecarId, panelScope.cascadeId)).catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  function togglePinnedSidecar(sidecarId) {
    const id = normalizeSidecarId(sidecarId);
    if (!id) return false;

    const auxPane = document.querySelector('[data-aux-pane-open]');
    const strip = document.querySelector('[data-side-panel-strip]');
    const isAuxOpen = auxPane ? auxPane.getAttribute('data-aux-pane-open') === 'true' : Boolean(strip);

    // 1. Open and currently active -> collapse aux pane
    if (isAuxOpen && isSidecarActive(id)) {
      const toggleBtn = document.querySelector('[data-testid="toggle-aux-sidebar"]');
      if (toggleBtn && typeof toggleBtn.click === 'function') {
        toggleBtn.click();
        scheduleActiveStateRefresh();
        scheduleTrackedTimeout(refreshActiveStatesOnly, 80);
        return true;
      }
      const store = Hakiaura.findHostReduxStore?.();
      const panelScope = findCurrentPanelScope();
      if (store && panelScope) {
        try {
          store.dispatch({
            type: 'sidePanel/setSidePanelOpen',
            payload: { panelScope, isOpen: false },
          });
          scheduleActiveStateRefresh();
          scheduleTrackedTimeout(refreshActiveStatesOnly, 80);
          return true;
        } catch {}
      }
      return false;
    }

    // 2. Existing tab in strip -> expand if collapsed, then click tab
    const existingTab = findSidecarTabInStrip(strip, id);
    if (existingTab) {
      if (!isAuxOpen) {
        const toggleBtn = document.querySelector('[data-testid="toggle-aux-sidebar"]');
        if (toggleBtn && typeof toggleBtn.click === 'function') {
          toggleBtn.click();
        }
      }
      if (existingTab.isConnected) {
        existingTab.click();
      } else {
        scheduleTrackedTimeout(() => {
          const nextStrip = document.querySelector('[data-side-panel-strip]');
          const nextTab = findSidecarTabInStrip(nextStrip, id);
          nextTab?.click();
          refreshActiveStatesOnly();
        }, 32);
      }
      scheduleActiveStateRefresh();
      scheduleTrackedTimeout(refreshActiveStatesOnly, 80);
      return true;
    }

    // 3. Not open yet -> prefer React Sidecar Link Bridge, fallback to Redux sidePanelV2
    const meta = pluginMeta.get(id) || discoverHostSidecarPlugins().map.get(id) || null;
    const bridge = findSidecarLinkBridge();
    if (bridge) {
      const primaryTarget = meta?.targetPath || `${id}/`;
      const fallbackTarget = id;
      let targetToOpen = primaryTarget;
      let resolved = null;
      try {
        resolved = bridge.resolveSidecarLink(primaryTarget);
        if (!resolved && fallbackTarget !== primaryTarget) {
          resolved = bridge.resolveSidecarLink(fallbackTarget);
          if (resolved) targetToOpen = fallbackTarget;
        }
      } catch {}
      if (resolved) {
        try {
          bridge.onSidecarLinkClick(targetToOpen);
          scheduleActiveStateRefresh();
          scheduleTrackedTimeout(refreshActiveStatesOnly, 80);
          return true;
        } catch {}
      }
    }

    if (openSidecarViaRedux(id, meta)) {
      scheduleActiveStateRefresh();
      scheduleTrackedTimeout(refreshActiveStatesOnly, 80);
      return true;
    }
    return false;
  }

  function renderToolbarBtnIcon(btn, sidecarId, meta) {
    const toolbarSvgMarkup = getPreloadedToolbarSvg(sidecarId, meta);
    if (toolbarSvgMarkup) {
      const nextKey = `__svg__:${toolbarSvgMarkup}`;
      if (btn.dataset.hakiauraIconKey === nextKey && btn.firstElementChild) return;
      const svgEl = parseSafeInlineSvg(toolbarSvgMarkup);
      if (svgEl) {
        btn.dataset.hakiauraIconKey = nextKey;
        btn.replaceChildren(svgEl);
        return;
      }
    }

    const iconSrc = resolvePluginIconSrc(sidecarId, meta);
    const nextKey = iconSrc || '__fallback__';
    if (btn.dataset.hakiauraIconKey === nextKey && btn.firstElementChild) return;
    btn.dataset.hakiauraIconKey = nextKey;

    if (iconSrc) {
      const img = document.createElement('img');
      img.className = PIN_ICON_CLASS;
      img.alt = '';
      img.draggable = false;
      img.src = iconSrc;
      img.addEventListener(
        'error',
        () => {
          if (Hakiaura.destroyed || !btn.isConnected) return;
          const fallbackSrc = resolvePluginIconSrc(sidecarId, meta, true);
          if (fallbackSrc && fallbackSrc !== iconSrc) {
            btn.dataset.hakiauraIconKey = fallbackSrc;
            img.src = fallbackSrc;
          } else {
            btn.dataset.hakiauraIconKey = '__fallback__';
            btn.innerHTML = FALLBACK_PLUGIN_SVG;
          }
        },
        { once: true },
      );
      btn.replaceChildren(img);
    } else {
      btn.innerHTML = FALLBACK_PLUGIN_SVG;
    }
  }

  function createToolbarPinButton(sidecarId) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = PIN_BTN_CLASS;
    btn.setAttribute('data-testid', PIN_BTN_CLASS);
    btn.setAttribute('data-hakiaura-pin-sidecar', sidecarId);
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      togglePinnedSidecar(sidecarId);
    });
    return btn;
  }

  function syncToolbarPins() {
    if (Hakiaura.destroyed) return;
    const hostInfo = discoverHostSidecarPlugins();
    const visibleIds = pinnedPlugins.filter((id) => isPluginVisibleInHost(id, hostInfo));
    const toolbar = findActiveTitlebarToolbar();

    if (!toolbar || visibleIds.length === 0) {
      if (toolbarPinGroupEl && toolbarPinGroupEl.isConnected) {
        toolbarPinGroupEl.remove();
      }
      return;
    }
    if (!toolbarPinGroupEl?.isConnected && Hakiaura.shouldDeferMount?.('toolbarPins')) return;

    if (!toolbarPinGroupEl) {
      toolbarPinGroupEl = document.createElement('div');
      toolbarPinGroupEl.className = PIN_GROUP_CLASS;
      toolbarPinGroupEl.setAttribute('data-testid', PIN_GROUP_CLASS);
    }

    // Insert before the last native child (typically the "..." more menu button)
    const nativeChildren = Array.from(toolbar.children).filter(
      (ch) => ch !== toolbarPinGroupEl && !ch.classList?.contains('hakiaura-settings-trigger'),
    );
    const refNode = nativeChildren.length > 0 ? nativeChildren[nativeChildren.length - 1] : null;
    if (toolbarPinGroupEl.parentElement !== toolbar || toolbarPinGroupEl.nextElementSibling !== refNode) {
      if (refNode) {
        toolbar.insertBefore(toolbarPinGroupEl, refNode);
      } else {
        toolbar.appendChild(toolbarPinGroupEl);
      }
    }

    const existingMap = new Map();
    for (const child of Array.from(toolbarPinGroupEl.children)) {
      const id = child.getAttribute?.('data-hakiaura-pin-sidecar');
      if (id) existingMap.set(id, child);
    }

    const wantedSet = new Set(visibleIds);
    for (const [id, el] of existingMap.entries()) {
      if (!wantedSet.has(id)) {
        el.remove();
        existingMap.delete(id);
      }
    }

    for (let i = 0; i < visibleIds.length; i += 1) {
      const id = visibleIds[i];
      const meta = hostInfo.map.get(id) || pluginMeta.get(id) || null;
      const label = meta?.title || formatFallbackTitle(id);
      const active = isSidecarActive(id);
      const nextPressed = active ? 'true' : 'false';

      let btn = existingMap.get(id);
      if (!btn) {
        btn = createToolbarPinButton(id);
      }

      if (btn.getAttribute('title') !== label) {
        btn.setAttribute('title', label);
      }
      if (btn.getAttribute('aria-label') !== label) {
        btn.setAttribute('aria-label', label);
      }
      if (btn.classList.contains('is-active') !== active) {
        btn.classList.toggle('is-active', active);
      }
      if (btn.getAttribute('aria-pressed') !== nextPressed) {
        btn.setAttribute('aria-pressed', nextPressed);
      }
      renderToolbarBtnIcon(btn, id, meta);

      const currentAtIndex = toolbarPinGroupEl.children[i] || null;
      if (currentAtIndex !== btn) {
        toolbarPinGroupEl.insertBefore(btn, currentAtIndex);
      }
    }
  }

  function extractSidecarIdFromReactChildren(node, depth = 5) {
    if (!node || depth <= 0) return '';
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        const hit = extractSidecarIdFromReactChildren(node[i], depth - 1);
        if (hit) return hit;
      }
      return '';
    }
    if (typeof node === 'object') {
      const props = node.props;
      if (props && typeof props === 'object') {
        if (typeof props.sidecarId === 'string') {
          const id = normalizeSidecarId(props.sidecarId);
          if (id) return id;
        }
        if (props.sidecar && typeof props.sidecar.sidecarId === 'string') {
          const id = normalizeSidecarId(props.sidecar.sidecarId);
          if (id) return id;
        }
        if (props.children) {
          return extractSidecarIdFromReactChildren(props.children, depth - 1);
        }
      }
    }
    return '';
  }

  function extractSidecarIdFromMenuItem(itemEl) {
    if (!itemEl) return '';
    const nativeAttrId = normalizeSidecarId(itemEl.getAttribute?.('data-sidecar-id') || '');
    if (nativeAttrId) return nativeAttrId;
    try {
      const fk = Object.keys(itemEl).find((k) => k.startsWith('__reactFiber'));
      let f = fk ? itemEl[fk] : null;
      for (let i = 0; i < 8 && f; i += 1, f = f.return) {
        const p = f.memoizedProps;
        if (!p || typeof p !== 'object') continue;
        if (typeof p.sidecarId === 'string') {
          const id = normalizeSidecarId(p.sidecarId);
          if (id) return id;
        }
        if (p.sidecar && typeof p.sidecar.sidecarId === 'string') {
          const id = normalizeSidecarId(p.sidecar.sidecarId);
          if (id) return id;
        }
        const fromChild = extractSidecarIdFromReactChildren(p.children, 5);
        if (fromChild) return fromChild;
      }
    } catch {}
    return '';
  }

  function readMenuItemCleanLabel(itemEl) {
    if (!itemEl) return '';
    const parts = [];
    const kids = Array.from(itemEl.childNodes || []);
    for (let i = 0; i < kids.length; i += 1) {
      const node = kids[i];
      if (node.nodeType === 1 && node.classList?.contains?.(MENU_PIN_BTN_CLASS)) continue;
      const t = String(node.textContent || '').replace(/\s+/g, ' ').trim();
      if (t) parts.push(t);
    }
    return parts.join(' ').trim();
  }

  function readMenuItemIconSrc(itemEl) {
    if (!itemEl) return '';
    const imgs = itemEl.querySelectorAll('img');
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      if (img.closest?.(`.${MENU_PIN_BTN_CLASS}`)) continue;
      const src = img.getAttribute('src') || img.currentSrc || '';
      if (isSafeIconSrc(src)) return src.trim();
    }
    return '';
  }

  function togglePin(sidecarId, metaHint = null) {
    const id = normalizeSidecarId(sidecarId);
    if (!id) return false;

    if (metaHint && typeof metaHint === 'object') {
      const prev = pluginMeta.get(id) || {};
      if (metaHint.title) {
        pluginMeta.set(id, { ...prev, sidecarId: id, title: String(metaHint.title).trim() });
      }
      if (metaHint.iconSrc) {
        rememberPluginIcon(id, metaHint.iconSrc);
      }
    }

    const idx = pinnedPlugins.indexOf(id);
    let nextList;
    let nextPinned;
    if (idx >= 0) {
      nextList = pinnedPlugins.filter((x) => x !== id);
      nextPinned = false;
    } else {
      nextList = pinnedPlugins.length >= MAX_PINNED
        ? [...pinnedPlugins.slice(0, MAX_PINNED - 1), id]
        : [...pinnedPlugins, id];
      nextPinned = true;
    }
    savePinnedPlugins(nextList);
    persistCachedIcons();
    syncMenuPinButtons();
    syncToolbarPins();
    return nextPinned;
  }

  function updateMenuPinBtnVisual(btn, sidecarId, pinned) {
    const nextPinnedStr = pinned ? '1' : '0';
    const nextPressed = pinned ? 'true' : 'false';
    const label = pinned ? t('toolbarPins.unpin') : t('toolbarPins.pin');

    if (btn.getAttribute('data-hakiaura-pin-sidecar') !== sidecarId) {
      btn.setAttribute('data-hakiaura-pin-sidecar', sidecarId);
    }
    if (btn.classList.contains('is-pinned') !== pinned) {
      btn.classList.toggle('is-pinned', pinned);
    }
    if (btn.getAttribute('aria-pressed') !== nextPressed) {
      btn.setAttribute('aria-pressed', nextPressed);
    }
    if (btn.getAttribute('title') !== label) {
      btn.setAttribute('title', label);
    }
    if (btn.getAttribute('aria-label') !== label) {
      btn.setAttribute('aria-label', label);
    }
    if (btn.dataset.hakiauraPinIconState !== nextPinnedStr) {
      btn.dataset.hakiauraPinIconState = nextPinnedStr;
      btn.innerHTML = pinned ? PIN_SVG_FILLED : PIN_SVG_OUTLINE;
    }
  }

  function createMenuPinButton(itemEl, sidecarId) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = MENU_PIN_BTN_CLASS;
    btn.setAttribute('data-testid', MENU_PIN_BTN_CLASS);
    btn.setAttribute('data-hakiaura-pin-sidecar', sidecarId);

    const stopOnly = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
    };
    btn.addEventListener('pointerdown', stopOnly);
    btn.addEventListener('pointerup', stopOnly);
    btn.addEventListener('mousedown', stopOnly);
    btn.addEventListener('mouseup', stopOnly);
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      const liveId = btn.getAttribute('data-hakiaura-pin-sidecar') || sidecarId;
      const title = readMenuItemCleanLabel(itemEl);
      const iconSrc = readMenuItemIconSrc(itemEl);
      togglePin(liveId, { title, iconSrc });
    });
    return btn;
  }

  function syncMenuPinButtons() {
    if (Hakiaura.destroyed) return;
    const menus = document.querySelectorAll('[role="menu"]');
    if (!menus.length) return;

    const pinnedSet = new Set(pinnedPlugins);
    for (let m = 0; m < menus.length; m += 1) {
      const items = menus[m].querySelectorAll('[role="menuitem"]');
      for (let i = 0; i < items.length; i += 1) {
        const itemEl = items[i];
        const sidecarId = extractSidecarIdFromMenuItem(itemEl);
        let pinBtn = itemEl.querySelector(`:scope > .${MENU_PIN_BTN_CLASS}`);

        if (!sidecarId) {
          if (pinBtn) pinBtn.remove();
          if (itemEl.hasAttribute(MENU_HAS_PIN_ATTR)) {
            itemEl.removeAttribute(MENU_HAS_PIN_ATTR);
          }
          continue;
        }

        // opportunistically capture icon & title for fallback cache
        const iconSrc = readMenuItemIconSrc(itemEl);
        if (iconSrc) rememberPluginIcon(sidecarId, iconSrc);
        const cleanLabel = readMenuItemCleanLabel(itemEl);
        if (cleanLabel) {
          const prev = pluginMeta.get(sidecarId) || {};
          if (!prev.title) {
            pluginMeta.set(sidecarId, { ...prev, sidecarId, title: cleanLabel });
          }
        }

        if (itemEl.getAttribute(MENU_HAS_PIN_ATTR) !== '1') {
          itemEl.setAttribute(MENU_HAS_PIN_ATTR, '1');
        }
        if (!pinBtn) {
          pinBtn = createMenuPinButton(itemEl, sidecarId);
          itemEl.appendChild(pinBtn);
        } else if (itemEl.lastElementChild !== pinBtn) {
          itemEl.appendChild(pinBtn);
        }
        updateMenuPinBtnVisual(pinBtn, sidecarId, pinnedSet.has(sidecarId));
      }
    }
  }

  function syncAll() {
    if (Hakiaura.destroyed) return;
    syncMenuPinButtons();
    syncToolbarPins();
  }

  function onStorageChange(ev) {
    if (Hakiaura.destroyed || !ev) return;
    if (ev.key === PINNED_STORAGE_KEY) {
      pinnedPlugins = loadPinnedPlugins();
      syncAll();
    } else if (ev.key === ICONS_STORAGE_KEY) {
      loadCachedIcons();
      syncToolbarPins();
    }
  }

  function onRouteChange() {
    if (Hakiaura.destroyed) return;
    if (window.location.pathname.startsWith('/customizations')) {
      hostDiscoveryCache.at = 0;
    }
    Hakiaura.scheduleSync();
  }

  function getSidecarRuntimeInfo(sidecarId, force = false) {
    const id = normalizeSidecarId(sidecarId);
    if (!id) return { installed: false, enabled: false, running: false, baseUrl: '', meta: null };
    const hostInfo = discoverHostSidecarPlugins(force);
    const meta = hostInfo.map.get(id) || pluginMeta.get(id) || null;
    const disabled = hostInfo.disabledIds.has(id);
    let baseUrl = '';
    let running = false;
    let foundLive = false;
    try {
      const ext = hostInfo.extensibility;
      const cid = getActiveConversationId();
      const prov = (cid && ext?.getSidecarsProvider?.(cid)) || ext?.provider;
      const states = prov && typeof prov.getState === 'function' ? prov.getState() : null;
      if (Array.isArray(states)) {
        const live = states.find((sc) => normalizeSidecarId(sc?.sidecarId) === id) || null;
        if (live) {
          foundLive = true;
          if (typeof live.baseUrl === 'string' && live.baseUrl.trim()) {
            baseUrl = live.baseUrl.trim();
          }
          running = Number(live.status) === 1 && Boolean(baseUrl);
        }
      }
    } catch {}
    const enabled = Boolean(!disabled && (hostInfo.map.has(id) || foundLive));
    return {
      installed: Boolean(meta || foundLive || disabled),
      enabled,
      running,
      baseUrl,
      meta,
    };
  }

  function openSidecarPlugin(sidecarId) {
    const id = normalizeSidecarId(sidecarId);
    if (!id) return false;
    const auxPane = document.querySelector('[data-aux-pane-open]');
    const strip = document.querySelector('[data-side-panel-strip]');
    const isAuxOpen = auxPane ? auxPane.getAttribute('data-aux-pane-open') === 'true' : Boolean(strip);
    if (isAuxOpen && isSidecarActive(id)) {
      return true;
    }
    return togglePinnedSidecar(id);
  }

  Hakiaura.getSidecarRuntimeInfo = getSidecarRuntimeInfo;
  Hakiaura.openSidecarPlugin = openSidecarPlugin;

  pinnedPlugins = loadPinnedPlugins();
  loadCachedIcons();

  Hakiaura.subscribeSync(syncAll);

  const observeTarget = document.body || document.documentElement;
  if (observeTarget && typeof MutationObserver === 'function') {
    attrObserver = new MutationObserver(() => {
      scheduleActiveStateRefresh();
    });
    attrObserver.observe(observeTarget, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-aux-pane-open', 'data-active-tab-id'],
    });
  }

  window.addEventListener('storage', onStorageChange);
  window.addEventListener('popstate', onRouteChange);
  const unsubLocale = I18n?.onLocaleChange?.(() => syncAll()) || null;

  Hakiaura.registerCleanup(() => {
    delete Hakiaura.getSidecarRuntimeInfo;
    delete Hakiaura.openSidecarPlugin;
    unsubLocale?.();
    clearTrackedTimers();
    if (activeRefreshRaf) {
      cancelAnimationFrame(activeRefreshRaf);
      activeRefreshRaf = 0;
    }
    try { attrObserver?.disconnect(); } catch {}
    attrObserver = null;
    window.removeEventListener('storage', onStorageChange);
    window.removeEventListener('popstate', onRouteChange);

    if (toolbarPinGroupEl) {
      try { toolbarPinGroupEl.remove(); } catch {}
      toolbarPinGroupEl = null;
    }
    document.querySelectorAll(`.${PIN_GROUP_CLASS}, .${MENU_PIN_BTN_CLASS}`).forEach((el) => {
      try { el.remove(); } catch {}
    });
    document.querySelectorAll(`[${MENU_HAS_PIN_ATTR}]`).forEach((el) => {
      try { el.removeAttribute(MENU_HAS_PIN_ATTR); } catch {}
    });
  });
})();
