(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const VIEW_SEL = '[data-testid="conversation-view"]';
  const VIEWPORT_SEL = '[data-testid="autoscroll-viewport"]';
  const USER_FRAME_SEL = '.agy-user-bubble-frame';
  const USER_BUBBLE_SEL = '[data-testid="user-message-bubble"]';
  const AGENT_RESP_SEL = '[data-testid="agent-response"]';
  const MODEL_TRIGGER_SEL = '[data-testid="model-selector-trigger"]';

  const BACKDROP_CLASS = 'hakiaura-conv-backdrop';
  const AVATAR_CLASS = 'hakiaura-msg-avatar';
  const RAIL_CLASS = 'hakiaura-msg-avatar-rail';

  const INLINE_ENTER_GUTTER = 58;
  const OUTER_RETURN_GUTTER = 70;

  const triggerObservers = new Map();
  const resizeObservers = new Map();
  const viewStates = new WeakMap();
  const navScrollCleanups = new Map();
  const navClickCleanups = new Map();
  let navRafId = null;
  let navLockedIdx = -1;
  let navLockUntil = 0;
  let lastAppliedNav = null;
  let lastAppliedNavIdx = -1;
  let lastAppliedNavCount = -1;
  let lastNavScroller = null;
  const QUIET_WINDOW_MS = 140;
  const MAX_DEFER_MS = 1500;
  let deferTimer = null;

  const scheduleDeferredResync = () => {
    if (deferTimer !== null) return;
    deferTimer = setTimeout(() => {
      deferTimer = null;
      if (!Hakiaura.destroyed) Hakiaura.scheduleSync();
    }, 90);
  };

  const getViewState = (view) => {
    let st = viewStates.get(view);
    if (!st) {
      st = {
        backdrop: null,
        viewportEl: null,
        dockEl: null,
        lastDockH: 0,
        measured: false,
        measuredWithSample: false,
        visible: null,
        lastTone: null,
        lastAssetsSig: null,
        settled: new WeakSet(), // non-latest agent responses already fully synced
        userDone: new WeakSet(), // user frames already synced
        path: '',
        ready: false,
        pendingSince: null,
      };
      viewStates.set(view, st);
    }
    return st;
  };

  const USER_PLACEHOLDER_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 2.4L14.45 9.55L21.6 12L14.45 14.45L12 21.6L9.55 14.45L2.4 12L9.55 9.55L12 2.4Z" fill="currentColor" opacity="0.92"/>
  </svg>`;

  const HAKIMI_PLACEHOLDER_SVG = `<svg width="20" height="20" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <path d="M15 27L18.5 11L30 21.5H34L45.5 11L49 27C51.6 33.5 50.6 45 43.2 51C37.4 55.4 26.6 55.4 20.8 51C13.4 45 12.4 33.5 15 27Z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M21 17.5L26 22.5M43 17.5L38 22.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.62"/>
    <circle cx="25.5" cy="36.5" r="3.4" fill="#ef6ca8"/>
    <circle cx="38.5" cy="36.5" r="3.4" fill="#ebc975"/>
    <path d="M29 44.5C30.8 46.2 33.2 46.2 35 44.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity="0.88"/>
    <path d="M48 16L49.2 19.3L52.5 20.5L49.2 21.7L48 25L46.8 21.7L43.5 20.5L46.8 19.3L48 16Z" fill="var(--hakiaura-gold, #ebc975)"/>
  </svg>`;

  const DEFAULT_PERSONA_BY_TONE = {
    default: 'hakimi',
    neon: 'hakimi',
    carbon: 'hakimi',
    helium: 'hakimi',
    hydrogen: 'hakimi',
    argon: 'hakimi',
    gemini: 'hakimi',
    opus: 'claude',
    sonnet: 'claude',
    haiku: 'claude',
    claude: 'claude',
    deepseek: 'deepseek',
  };

  const escapeRegExp = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const getAvatarMeta = () => {
    const snap = Hakiaura.getLocalConfig?.() || globalThis.__hakiauraLocalConfig || null;
    const raw = snap?.avatarMeta;
    const personaByTone = {
      ...DEFAULT_PERSONA_BY_TONE,
      ...(raw?.personaByTone && typeof raw.personaByTone === 'object' ? raw.personaByTone : {}),
    };
    const dynamicTones = Array.isArray(raw?.dynamicTones) ? raw.dynamicTones : [];
    const labels = raw?.labels && typeof raw.labels === 'object' ? raw.labels : {};
    return { personaByTone, dynamicTones, labels };
  };

  const resolvePersonaForTone = (tone, meta) => {
    const normalized = String(tone || 'default').trim().toLowerCase();
    if (!normalized || normalized === 'default') return 'hakimi';
    const mapped = meta?.personaByTone?.[normalized] || DEFAULT_PERSONA_BY_TONE[normalized];
    return mapped || normalized;
  };

  const classifyTone = (text, meta) => {
    const lower = String(text || '').toLowerCase();
    if (/\bneon\b/.test(lower)) return 'neon';
    if (/\bcarbon\b/.test(lower)) return 'carbon';
    if (/\bhelium\b/.test(lower)) return 'helium';
    if (/\bhydrogen\b/.test(lower)) return 'hydrogen';
    if (/\bargon\b/.test(lower)) return 'argon';
    if (/\bopus\b/.test(lower)) return 'opus';
    if (/\bsonnet\b/.test(lower)) return 'sonnet';
    if (/\bhaiku\b/.test(lower)) return 'haiku';
    if (/\bclaude\b/.test(lower)) return 'claude';
    if (/\bgemini\b/.test(lower)) return 'gemini';
    if (/(?:^|[^a-z])deepseek(?=$|[^a-z])/.test(lower)) return 'deepseek';
    const dynamicTones = meta?.dynamicTones;
    if (Array.isArray(dynamicTones) && dynamicTones.length > 0) {
      for (let i = 0; i < dynamicTones.length; i += 1) {
        const candidate = String(dynamicTones[i] || '').trim().toLowerCase();
        if (!candidate) continue;
        const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(candidate)}(?=$|[^a-z0-9])`);
        if (re.test(lower)) return candidate;
      }
    }
    return 'default';
  };

  const resolveModelTriggerForView = (view) => {
    if (!view) return null;
    const local = view.querySelector(MODEL_TRIGGER_SEL);
    if (local) return local;
    return document.querySelector(MODEL_TRIGGER_SEL);
  };

  const resolveToneFromTrigger = (trigger, meta) => {
    if (!trigger) return 'default';
    const styledTone = trigger.getAttribute('data-hakiaura-model-tone');
    if (styledTone && styledTone.trim() && styledTone.trim() !== 'default') {
      return styledTone.trim().toLowerCase();
    }
    const label = trigger.getAttribute('data-model-label') || trigger.textContent || '';
    return classifyTone(label, meta);
  };

  const ensureTriggerObserved = (trigger) => {
    if (!trigger || triggerObservers.has(trigger) || typeof MutationObserver !== 'function') return;
    const obs = new MutationObserver(() => {
      if (Hakiaura.destroyed) return;
      Hakiaura.scheduleSync();
    });
    obs.observe(trigger, {
      attributes: true,
      attributeFilter: ['data-hakiaura-model-tone', 'data-model-label'],
    });
    triggerObservers.set(trigger, obs);
  };

  const ensureBackdrop = (view, st) => {
    if (st.backdrop && st.backdrop.isConnected && st.backdrop.parentElement === view) return st.backdrop;
    let backdrop = view.querySelector(`:scope > .${BACKDROP_CLASS}`);
    if (backdrop) {
      st.backdrop = backdrop;
      return backdrop;
    }

    backdrop = document.createElement('div');
    backdrop.className = BACKDROP_CLASS;
    backdrop.setAttribute('aria-hidden', 'true');

    const glow = document.createElement('div');
    glow.className = 'hakiaura-conv-backdrop-glow';
    const grid = document.createElement('div');
    grid.className = 'hakiaura-conv-backdrop-grid';
    const vignette = document.createElement('div');
    vignette.className = 'hakiaura-conv-backdrop-vignette';

    backdrop.append(glow, grid, vignette);
    view.appendChild(backdrop);
    st.backdrop = backdrop;
    return backdrop;
  };

  const measureViewLayout = (view, st) => {
    if (!view || !view.isConnected) return false;
    const viewport = view.querySelector(VIEWPORT_SEL);
    const vpRect = (viewport || view).getBoundingClientRect();
    if (!vpRect || vpRect.width <= 0) {
      if (st) st.visible = false;
      return false;
    }
    if (st) st.visible = vpRect.height > 0;

    const sampleTurn =
      view.querySelector(AGENT_RESP_SEL) ||
      view.querySelector('[data-testid="user-message"]');
    const sampleWidth = sampleTurn ? sampleTurn.getBoundingClientRect().width : 0;
    const hasRealSample = sampleWidth > 0;
    const colWidth = hasRealSample ? sampleWidth : Math.min(vpRect.width - 32, 960);
    const gutter = (vpRect.width - colWidth) / 2;

    const current = view.getAttribute('data-hakiaura-avatar-layout') || 'outer';
    let next = current;
    if (current === 'inline') {
      if (gutter >= OUTER_RETURN_GUTTER) next = 'outer';
    } else if (gutter < INLINE_ENTER_GUTTER) {
      next = 'inline';
    }
    if (next !== current) {
      view.setAttribute('data-hakiaura-avatar-layout', next);
    } else if (!view.hasAttribute('data-hakiaura-avatar-layout')) {
      view.setAttribute('data-hakiaura-avatar-layout', next);
    }
    if (st) {
      st.measured = true;
      st.measuredWithSample = hasRealSample;
    }
    return true;
  };

  const resolveComposerDock = (view) => {
    if (!view) return null;
    for (let i = 0; i < view.children.length; i += 1) {
      const ch = view.children[i];
      if (ch.querySelector && ch.querySelector('[data-testid="agent-input-box"], .surface-composer-card, .agy-takeover-frame')) {
        return ch;
      }
    }
    return null;
  };

  const syncComposerDockHeight = (view, st, dock) => {
    if (!view || !dock || !dock.isConnected) return;
    Hakiaura.measure(() => {
      if (Hakiaura.destroyed || !view.isConnected || !dock.isConnected) return;
      const h = Math.ceil(dock.getBoundingClientRect().height);
      if (h > 0 && h !== st.lastDockH) {
        st.lastDockH = h;
        Hakiaura.mutate(() => {
          if (!Hakiaura.destroyed && view.isConnected) {
            view.style.setProperty('--hakiaura-composer-dock-h', `${h}px`);
          }
        });
      }
    });
  };

  const ensureViewportObserved = (view, st) => {
    const viewport = view.querySelector(VIEWPORT_SEL) || view;
    const dock = resolveComposerDock(view);
    if (!viewport || typeof Hakiaura.observeResize !== 'function') return;
    if (
      resizeObservers.has(view) &&
      st.viewportEl === viewport &&
      viewport.isConnected &&
      st.dockEl === dock &&
      (!dock || dock.isConnected)
    ) {
      return;
    }
    const prevUnsubs = resizeObservers.get(view);
    if (prevUnsubs) {
      for (let i = 0; i < prevUnsubs.length; i += 1) {
        try { prevUnsubs[i](); } catch {}
      }
      resizeObservers.delete(view);
    }
    const unsubs = [];
    unsubs.push(Hakiaura.observeResize(viewport, (entry) => {
      if (Hakiaura.destroyed) return;
      const rect = entry.contentRect;
      if (rect) st.visible = rect.width > 0 && rect.height > 0;
      Hakiaura.measure(() => {
        if (!Hakiaura.destroyed && view.isConnected) measureViewLayout(view, st);
      });
    }));
    if (dock) {
      unsubs.push(Hakiaura.observeResize(dock, () => {
        if (!Hakiaura.destroyed) syncComposerDockHeight(view, st, dock);
      }));
      syncComposerDockHeight(view, st, dock);
    }
    resizeObservers.set(view, unsubs);
    st.viewportEl = viewport;
    st.dockEl = dock;
  };

  const getAvatarAssets = () => {
    const raw = globalThis.__hakiauraAvatars;
    if (!raw || typeof raw !== 'object') return {};
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  };

  const computeAssetsSig = (assets) => {
    const keys = Object.keys(assets).sort();
    let sig = '';
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const v = assets[k];
      sig += `${k}:${v.length}:${v.slice(0, 24)}:${v.slice(-16)}|`;
    }
    return sig;
  };

  const resolveAgentAvatarSrc = (assets, tone, isThinking, isError, meta) => {
    const normalizedTone = String(tone || 'default').trim().toLowerCase();
    const persona = resolvePersonaForTone(normalizedTone, meta);
    const isHakimi = persona === 'hakimi';
    const hasTone = normalizedTone && normalizedTone !== 'default';
    const personaDefault =
      assets[persona] ||
      (persona === 'claude' ? (assets.sonnet || assets.opus || assets.haiku || '') : '');
    const modelBase = (hasTone && assets[normalizedTone]) || personaDefault || '';

    if (isError) {
      if (hasTone && assets[`${normalizedTone}-error`]) return assets[`${normalizedTone}-error`];
      if (persona && assets[`${persona}-error`]) return assets[`${persona}-error`];
      if (isHakimi && assets.error) return assets.error;
      if (modelBase) return modelBase;
      if (assets.error) return assets.error;
      return assets.hakimi || assets.happy || '';
    }

    if (isThinking) {
      if (hasTone && assets[`${normalizedTone}-thinking`]) return assets[`${normalizedTone}-thinking`];
      if (persona && assets[`${persona}-thinking`]) return assets[`${persona}-thinking`];
      if (isHakimi && assets.thinking) return assets.thinking;
      if (modelBase) return modelBase;
      if (assets.thinking) return assets.thinking;
      return assets.hakimi || assets.happy || '';
    }

    if (isHakimi && !hasTone && assets.happy) return assets.happy;
    if (modelBase) return modelBase;
    return assets.happy || assets.hakimi || assets.thinking || '';
  };

  const ERROR_MARKER_SEL = '[data-testid="error-banner"], [data-testid="quota-exhausted-banner"], [role="alert"].text-error';

  const hasErrorMarker = (root) => Boolean(root && root.querySelector(ERROR_MARKER_SEL));

  const renderAvatarContent = (avatarEl, kind, src) => {
    const sig = src ? `img:${src.length}:${src.slice(0, 32)}:${src.slice(-24)}` : `placeholder:${kind}`;
    if (avatarEl.dataset.hakiauraAvatarSig === sig) return;

    let inner = avatarEl.querySelector(':scope > .hakiaura-msg-avatar-inner');
    if (!inner) {
      inner = document.createElement('div');
      inner.className = 'hakiaura-msg-avatar-inner';
      avatarEl.appendChild(inner);
    }

    if (src) {
      const altLabel = kind === 'user'
        ? 'User avatar'
        : `${kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : 'Agent'} avatar`;
      const existingImg = inner.querySelector(':scope > img');
      if (existingImg) {
        existingImg.src = src;
        existingImg.alt = altLabel;
      } else {
        const img = document.createElement('img');
        img.src = src;
        img.alt = altLabel;
        img.draggable = false;
        img.decoding = 'async';
        inner.replaceChildren(img);
      }
    } else {
      const holder = document.createElement('span');
      holder.className = 'hakiaura-msg-avatar-placeholder';
      holder.innerHTML = kind === 'user' ? USER_PLACEHOLDER_SVG : HAKIMI_PLACEHOLDER_SVG;
      inner.replaceChildren(holder);
    }

    avatarEl.dataset.hakiauraAvatarSig = sig;
  };

  const hasVisibleAgentContent = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.querySelector('[data-testid="thinking-collapsible-trigger"], [data-testid="tool-group-collapsible"], pre, table, blockquote, p, ul, ol, h1, h2, h3, h4')) {
      return true;
    }
    const text = (el.textContent || '').replace(/\s+/g, '');
    return text.length > 0;
  };

  const isViewRunning = (view, st) => {
    if (!view) return false;
    if (view.querySelector('[data-testid="input-cancel-button"]')) return true;
    const sidebarSpinner = document.querySelector(
      '[data-testid="conversation-row-sidebar"][data-selected="true"] [data-testid="status-loading-spinner"]',
    );
    if (!sidebarSpinner) return false;
    return st && st.visible !== null ? st.visible : view.offsetParent !== null;
  };

  const syncLayoutTags = (view) => {
    if (!view || !view.isConnected) return;
    const viewport = view.querySelector(VIEWPORT_SEL);
    if (viewport) {
      if (view.getAttribute('data-hakiaura-has-viewport') !== '1') {
        view.setAttribute('data-hakiaura-has-viewport', '1');
      }
      const vpWrap = viewport.parentElement;
      if (vpWrap && vpWrap !== view && vpWrap.getAttribute('data-hakiaura-viewport-wrap') !== '1') {
        vpWrap.setAttribute('data-hakiaura-viewport-wrap', '1');
      }
    } else if (view.hasAttribute('data-hakiaura-has-viewport')) {
      view.removeAttribute('data-hakiaura-has-viewport');
    }
    const dock = resolveComposerDock(view);
    if (dock && dock.getAttribute('data-hakiaura-composer-dock') !== '1') {
      dock.setAttribute('data-hakiaura-composer-dock', '1');
    }
  };

  const getDeduplicatedUserTurns = (view) => {
    if (!view || !view.isConnected) return [];
    const nodes = Array.from(
      view.querySelectorAll('[data-testid="user-message"], [data-testid="user-message-bubble"]'),
    );
    const filtered = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (!n.isConnected) continue;
      if (filtered.some((prev) => prev.contains(n) || n.contains(prev))) continue;
      filtered.push(n);
    }
    return filtered;
  };

  const applyNavActiveIndex = (nav, navTurns, activeIdx) => {
    const count = navTurns.length;
    const density = count >= 35 ? 'dense' : (count >= 18 ? 'compact' : '');
    if (density) {
      if (nav.getAttribute('data-hakiaura-nav-density') !== density) {
        nav.setAttribute('data-hakiaura-nav-density', density);
      }
    } else if (nav.hasAttribute('data-hakiaura-nav-density')) {
      nav.removeAttribute('data-hakiaura-nav-density');
    }

    if (lastAppliedNav === nav && lastAppliedNavIdx === activeIdx && lastAppliedNavCount === count) {
      return;
    }
    lastAppliedNav = nav;
    lastAppliedNavIdx = activeIdx;
    lastAppliedNavCount = count;

    for (let i = 0; i < count; i += 1) {
      const btn = navTurns[i];
      const isActive = i === activeIdx;
      const isNear = !isActive && activeIdx >= 0 && Math.abs(i - activeIdx) === 1;
      if (isActive) {
        if (btn.getAttribute('data-hakiaura-nav-active') !== '1') {
          btn.setAttribute('data-hakiaura-nav-active', '1');
        }
      } else if (btn.hasAttribute('data-hakiaura-nav-active')) {
        btn.removeAttribute('data-hakiaura-nav-active');
      }
      if (isNear) {
        if (btn.getAttribute('data-hakiaura-nav-near') !== '1') {
          btn.setAttribute('data-hakiaura-nav-near', '1');
        }
      } else if (btn.hasAttribute('data-hakiaura-nav-near')) {
        btn.removeAttribute('data-hakiaura-nav-near');
      }
    }
  };

  const isViewVisible = (v, state) => {
    if (!v || !v.isConnected) return false;
    if (state && typeof state.width === 'number' && state.width > 0) return true;
    const rect = v.getBoundingClientRect?.();
    return Boolean(rect && rect.width > 0 && rect.height > 0);
  };

  const resolveActiveConversationView = (nav) => {
    const direct = nav?.closest?.(VIEW_SEL);
    if (direct && direct.isConnected) return direct;
    const views = document.querySelectorAll(VIEW_SEL);
    for (let i = 0; i < views.length; i += 1) {
      const v = views[i];
      if (!v.isConnected) continue;
      if (isViewVisible(v, viewStates.get(v))) return v;
    }
    return views[0] || null;
  };

  const updateNavigatorActiveTurn = () => {
    if (Hakiaura.destroyed) return;
    const nav = document.querySelector('[data-testid="conversation-navigator"]');
    if (!nav || !nav.isConnected) return;
    const navTurns = nav.querySelectorAll('[data-testid="conversation-navigator-turn"]');
    const navCount = navTurns.length;
    if (navCount === 0) return;

    if (navLockedIdx >= 0 && navLockedIdx < navCount && performance.now() < navLockUntil) {
      applyNavActiveIndex(nav, navTurns, navLockedIdx);
      return;
    }

    const view = resolveActiveConversationView(nav);
    if (!view || !view.isConnected) return;

    const userTurns = getDeduplicatedUserTurns(view);
    if (userTurns.length === 0) {
      let nativeIdx = -1;
      for (let i = 0; i < navCount; i += 1) {
        if (
          navTurns[i].getAttribute('aria-current') === 'true' ||
          navTurns[i].getAttribute('data-active') === 'true'
        ) {
          nativeIdx = i;
          break;
        }
      }
      applyNavActiveIndex(nav, navTurns, nativeIdx >= 0 ? nativeIdx : navCount - 1);
      return;
    }

    const viewport = view.querySelector(VIEWPORT_SEL) || view;
    const vpRect = viewport.getBoundingClientRect();
    const anchorY = vpRect.height > 0 ? (vpRect.top + vpRect.height * 0.36) : (window.innerHeight * 0.36);

    // Sticky-section algorithm: keep turn i active across the full height of its answer
    // until the reading anchor line crosses turn i+1's prompt.
    let activeTurnIdx = 0;
    const scroller =
      (lastNavScroller && lastNavScroller.isConnected && view.contains(lastNavScroller) && lastNavScroller.scrollHeight > lastNavScroller.clientHeight + 4)
        ? lastNavScroller
        : (viewport.scrollHeight > viewport.clientHeight + 4
            ? viewport
            : (view.querySelector('.overflow-y-auto') || viewport));
    const nearBottom =
      scroller.scrollHeight > scroller.clientHeight + 8 &&
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 28;

    if (nearBottom) {
      activeTurnIdx = userTurns.length - 1;
    } else {
      for (let i = 0; i < userTurns.length; i += 1) {
        const r = userTurns[i].getBoundingClientRect();
        if (r.top <= anchorY) {
          activeTurnIdx = i;
        } else {
          break;
        }
      }
    }

    // Align to the tail if older history turns above are collapsed/unloaded
    let mappedIdx = activeTurnIdx;
    if (navCount > userTurns.length) {
      mappedIdx = activeTurnIdx + (navCount - userTurns.length);
    }
    mappedIdx = Math.max(0, Math.min(navCount - 1, mappedIdx));
    applyNavActiveIndex(nav, navTurns, mappedIdx);
  };

  const scheduleNavigatorUpdate = () => {
    if (Hakiaura.destroyed || navRafId !== null) return;
    navRafId = requestAnimationFrame(() => {
      navRafId = null;
      updateNavigatorActiveTurn();
    });
  };

  const bindNavigatorInteractions = (nav) => {
    if (!nav || !nav.isConnected) return;
    if (!navClickCleanups.has(nav)) {
      const onNavClick = (ev) => {
        const btn = ev.target?.closest?.('[data-testid="conversation-navigator-turn"]');
        if (!btn || !nav.contains(btn)) return;
        const navTurns = nav.querySelectorAll('[data-testid="conversation-navigator-turn"]');
        const idx = Array.prototype.indexOf.call(navTurns, btn);
        if (idx >= 0) {
          navLockedIdx = idx;
          navLockUntil = performance.now() + 520;
          applyNavActiveIndex(nav, navTurns, idx);
        }
      };
      nav.addEventListener('click', onNavClick, true);
      navClickCleanups.set(nav, () => nav.removeEventListener('click', onNavClick, true));
    }

    const view = resolveActiveConversationView(nav);
    if (view && view.isConnected && !navScrollCleanups.has(view)) {
      const onScroll = (ev) => {
        const tgt = ev.target;
        if (tgt && tgt.nodeType === 1 && tgt.scrollHeight > tgt.clientHeight + 4) {
          lastNavScroller = tgt;
        }
        scheduleNavigatorUpdate();
      };
      const onWheel = () => {
        if (navLockUntil > 0) {
          navLockUntil = 0;
          navLockedIdx = -1;
        }
      };
      view.addEventListener('scroll', onScroll, { passive: true, capture: true });
      view.addEventListener('wheel', onWheel, { passive: true });
      navScrollCleanups.set(view, () => {
        view.removeEventListener('scroll', onScroll, { capture: true });
        view.removeEventListener('wheel', onWheel);
      });
    }
  };

  const syncNavigatorHostTag = () => {
    const nav = document.querySelector('[data-testid="conversation-navigator"]');
    const host = nav?.parentElement;
    if (host && host !== document.body && host.getAttribute('data-hakiaura-conv-nav-host') !== '1') {
      host.setAttribute('data-hakiaura-conv-nav-host', '1');
    }
    if (nav) {
      bindNavigatorInteractions(nav);
      scheduleNavigatorUpdate();
    }
  };

  const syncConversationView = (view, assets, assetsSig, avatarMeta, currentPath) => {
    if (!view || !view.isConnected) return;
    // Apply lightweight structural tags immediately before quiet-window defer
    // so the floating composer dock never flashes unpositioned on conv switch.
    syncLayoutTags(view);
    const st = getViewState(view);

    if (st.path !== currentPath) {
      st.path = currentPath;
      st.ready = false;
      st.pendingSince = null;
      st.settled = new WeakSet();
      st.userDone = new WeakSet();
    }
    if (!st.ready) {
      const now = performance.now();
      if (st.pendingSince === null) st.pendingSince = now;
      const lastMutationAt = Hakiaura.getLastMutationAt ? Hakiaura.getLastMutationAt() : 0;
      const quiet = now - lastMutationAt >= QUIET_WINDOW_MS;
      if (!quiet && now - st.pendingSince < MAX_DEFER_MS) {
        scheduleDeferredResync();
        return;
      }
      st.ready = true;
      st.pendingSince = null;
    }

    ensureBackdrop(view, st);
    ensureViewportObserved(view, st);
    const agentResponses = view.querySelectorAll(AGENT_RESP_SEL);
    const userFrames = view.querySelectorAll(USER_FRAME_SEL);
    if (!st.measured || (!st.measuredWithSample && (agentResponses.length > 0 || userFrames.length > 0))) {
      measureViewLayout(view, st);
    }

    if (st.lastAssetsSig !== null && st.lastAssetsSig !== assetsSig) {
      st.settled = new WeakSet();
      st.userDone = new WeakSet();
    }
    st.lastAssetsSig = assetsSig;

    // 1. Sync Model-Linked Aura Tone (backdrop + agent avatar border + thinking halo)
    const trigger = resolveModelTriggerForView(view);
    if (trigger) ensureTriggerObserved(trigger);
    const tone = resolveToneFromTrigger(trigger, avatarMeta);
    const persona = resolvePersonaForTone(tone, avatarMeta);
    if (st.lastTone !== null && st.lastTone !== tone) {
      // Model tone changed: every avatar needs a fresh src/state pass.
      st.settled = new WeakSet();
    }
    st.lastTone = tone;
    if (view.getAttribute('data-hakiaura-aura-tone') !== tone) {
      view.setAttribute('data-hakiaura-aura-tone', tone);
    }

    // 2. Sync Running / Thinking state
    const running = isViewRunning(view, st);
    if (running) {
      if (view.getAttribute('data-hakiaura-conv-thinking') !== '1') {
        view.setAttribute('data-hakiaura-conv-thinking', '1');
      }
    } else if (view.hasAttribute('data-hakiaura-conv-thinking')) {
      view.removeAttribute('data-hakiaura-conv-thinking');
    }

    // 3. Sync User Bubble Outer Top-Right Avatars
    for (let i = 0; i < userFrames.length; i += 1) {
      const frame = userFrames[i];
      if (st.userDone.has(frame) && frame.querySelector(`:scope > .${AVATAR_CLASS}.is-user`)) continue;
      const bubble = frame.querySelector(`:scope > ${USER_BUBBLE_SEL}`);
      const existing = frame.querySelector(`:scope > .${AVATAR_CLASS}.is-user`);
      const hasContent = Boolean(bubble && bubble.childNodes.length > 0 && (bubble.textContent || '').trim().length + bubble.querySelectorAll('img, svg').length > 0);
      if (!hasContent) {
        if (existing) existing.remove();
        continue;
      }
      let avatar = existing;
      if (!avatar) {
        avatar = document.createElement('div');
        avatar.className = `${AVATAR_CLASS} is-user`;
        avatar.setAttribute('aria-hidden', 'true');
        frame.appendChild(avatar);
      }
      renderAvatarContent(avatar, 'user', assets.user);
      st.userDone.add(frame);
    }

    // 4. Sync Agent Response Outer Top-Left Avatars (1 per turn, sticky follow, model + state linked)
    const viewHasError = !running && hasErrorMarker(view);
    const activeResponses = [];
    for (let i = 0; i < agentResponses.length; i += 1) {
      const resp = agentResponses[i];
      const isLastAndRunning = running && i === agentResponses.length - 1;
      const isLatest = i === agentResponses.length - 1;
      if (!isLatest && st.settled.has(resp) && resp.querySelector(`:scope > .${RAIL_CLASS}`)) {
        activeResponses.push(resp);
        continue;
      }
      const existingRail = resp.querySelector(`:scope > .${RAIL_CLASS}`);
      if (!hasVisibleAgentContent(resp) && !isLastAndRunning) {
        if (existingRail) existingRail.remove();
        resp.removeAttribute('data-hakiaura-has-avatar');
        resp.removeAttribute('data-hakiaura-agent-thinking');
        resp.removeAttribute('data-hakiaura-agent-error');
        continue;
      }
      activeResponses.push(resp);
      let rail = existingRail;
      let avatar = rail?.querySelector(`:scope > .${AVATAR_CLASS}.is-agent`) || null;
      if (!rail) {
        rail = document.createElement('div');
        rail.className = RAIL_CLASS;
        rail.setAttribute('aria-hidden', 'true');
        avatar = document.createElement('div');
        avatar.className = `${AVATAR_CLASS} is-agent`;
        rail.appendChild(avatar);
        resp.appendChild(rail);
      } else if (!avatar) {
        avatar = document.createElement('div');
        avatar.className = `${AVATAR_CLASS} is-agent`;
        rail.appendChild(avatar);
      }
      if (resp.getAttribute('data-hakiaura-has-avatar') !== '1') {
        resp.setAttribute('data-hakiaura-has-avatar', '1');
      }
    }

    const latestActive = activeResponses.length > 0 ? activeResponses[activeResponses.length - 1] : null;
    for (let i = 0; i < activeResponses.length; i += 1) {
      const resp = activeResponses[i];
      const isLatest = resp === latestActive;
      if (!isLatest && st.settled.has(resp)) continue;
      const isThinking = running && isLatest;
      const isError = isLatest ? (hasErrorMarker(resp) || viewHasError) : hasErrorMarker(resp);

      if (isThinking) {
        if (resp.getAttribute('data-hakiaura-agent-thinking') !== '1') {
          resp.setAttribute('data-hakiaura-agent-thinking', '1');
        }
      } else if (resp.hasAttribute('data-hakiaura-agent-thinking')) {
        resp.removeAttribute('data-hakiaura-agent-thinking');
      }

      if (isError) {
        if (resp.getAttribute('data-hakiaura-agent-error') !== '1') {
          resp.setAttribute('data-hakiaura-agent-error', '1');
        }
      } else if (resp.hasAttribute('data-hakiaura-agent-error')) {
        resp.removeAttribute('data-hakiaura-agent-error');
      }

      const avatar = resp.querySelector(`:scope > .${RAIL_CLASS} > .${AVATAR_CLASS}.is-agent`);
      if (avatar) {
        const src = resolveAgentAvatarSrc(assets, tone, isThinking, isError, avatarMeta);
        renderAvatarContent(avatar, persona, src);
      }
      if (!isLatest) st.settled.add(resp);
    }
  };

  const syncAll = () => {
    if (Hakiaura.destroyed) return;

    for (const [trigger, obs] of triggerObservers.entries()) {
      if (!trigger.isConnected) {
        try { obs.disconnect(); } catch {}
        triggerObservers.delete(trigger);
      }
    }
    for (const [view, unsubs] of resizeObservers.entries()) {
      if (!view.isConnected) {
        for (let i = 0; i < unsubs.length; i += 1) {
          try { unsubs[i](); } catch {}
        }
        resizeObservers.delete(view);
      }
    }
    for (const [view, unsub] of navScrollCleanups.entries()) {
      if (!view.isConnected) {
        try { unsub(); } catch {}
        navScrollCleanups.delete(view);
      }
    }
    for (const [nav, unsub] of navClickCleanups.entries()) {
      if (!nav.isConnected) {
        try { unsub(); } catch {}
        navClickCleanups.delete(nav);
      }
    }

    syncNavigatorHostTag();
    const assets = getAvatarAssets();
    const avatarMeta = getAvatarMeta();
    const assetsSig = `${computeAssetsSig(assets)}#${avatarMeta.dynamicTones.join(',')}`;
    const currentPath = String(location.pathname || '');
    const views = document.querySelectorAll(VIEW_SEL);
    for (let i = 0; i < views.length; i += 1) {
      syncConversationView(views[i], assets, assetsSig, avatarMeta, currentPath);
    }
  };

  Hakiaura.subscribeSync(syncAll);

  Hakiaura.registerCleanup(() => {
    if (deferTimer !== null) {
      clearTimeout(deferTimer);
      deferTimer = null;
    }
    if (navRafId !== null) {
      cancelAnimationFrame(navRafId);
      navRafId = null;
    }
    for (const unsub of navScrollCleanups.values()) {
      try { unsub(); } catch {}
    }
    navScrollCleanups.clear();
    for (const unsub of navClickCleanups.values()) {
      try { unsub(); } catch {}
    }
    navClickCleanups.clear();
    lastAppliedNav = null;
    lastAppliedNavIdx = -1;
    lastAppliedNavCount = -1;
    lastNavScroller = null;
    navLockedIdx = -1;
    navLockUntil = 0;
    for (const obs of triggerObservers.values()) {
      try { obs.disconnect(); } catch {}
    }
    triggerObservers.clear();

    for (const unsubs of resizeObservers.values()) {
      for (let i = 0; i < unsubs.length; i += 1) {
        try { unsubs[i](); } catch {}
      }
    }
    resizeObservers.clear();

    document.querySelectorAll(`.${BACKDROP_CLASS}, .${RAIL_CLASS}, .${AVATAR_CLASS}`).forEach((el) => {
      try { el.remove(); } catch {}
    });
    document.querySelectorAll(VIEW_SEL).forEach((view) => {
      view.removeAttribute('data-hakiaura-aura-tone');
      view.removeAttribute('data-hakiaura-conv-thinking');
      view.removeAttribute('data-hakiaura-avatar-layout');
      view.removeAttribute('data-hakiaura-has-viewport');
      view.style.removeProperty('--hakiaura-composer-dock-h');
    });
    document.querySelectorAll('[data-hakiaura-viewport-wrap]').forEach((el) => el.removeAttribute('data-hakiaura-viewport-wrap'));
    document.querySelectorAll('[data-hakiaura-composer-dock]').forEach((el) => el.removeAttribute('data-hakiaura-composer-dock'));
    document.querySelectorAll('[data-hakiaura-conv-nav-host]').forEach((el) => el.removeAttribute('data-hakiaura-conv-nav-host'));
    document.querySelectorAll('[data-hakiaura-nav-density]').forEach((el) => el.removeAttribute('data-hakiaura-nav-density'));
    document.querySelectorAll('[data-hakiaura-nav-active], [data-hakiaura-nav-near]').forEach((el) => {
      el.removeAttribute('data-hakiaura-nav-active');
      el.removeAttribute('data-hakiaura-nav-near');
    });
    document.querySelectorAll(AGENT_RESP_SEL).forEach((resp) => {
      resp.removeAttribute('data-hakiaura-has-avatar');
      resp.removeAttribute('data-hakiaura-agent-thinking');
      resp.removeAttribute('data-hakiaura-agent-error');
    });
  });

  syncAll();
})();
