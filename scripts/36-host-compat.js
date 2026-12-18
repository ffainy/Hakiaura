(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_MIDDLE_SCROLL = 'middleAutoscroll';
  const PREF_SIDEBAR_FLIP = 'sidebarFlip';
  const PREF_STRICT_FOCUS = 'strictFocusGuard';
  const PREF_IFRAME_BRIDGE = 'iframeThemeBridge';

  let middleScrollEnabled = Hakiaura.getPref(PREF_MIDDLE_SCROLL, true);
  let sidebarFlipEnabled = Hakiaura.getPref(PREF_SIDEBAR_FLIP, true);
  let strictFocusEnabled = Hakiaura.getPref(PREF_STRICT_FOCUS, false);
  let iframeBridgeEnabled = Hakiaura.getPref(PREF_IFRAME_BRIDGE, true);

  const motionReduced = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── 1. Windows Middle-Click Smooth Autoscroll ─────────────────────────────
  let scrollHost = null;
  let scrollOriginX = 0;
  let scrollOriginY = 0;
  let scrollCurX = 0;
  let scrollCurY = 0;
  let scrollRaf = 0;
  let scrollDot = null;

  const findScrollableAncestor = (el) => {
    let cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      const canY = /(auto|scroll)/.test(cs.overflowY) && cur.scrollHeight > cur.clientHeight + 4;
      const canX = /(auto|scroll)/.test(cs.overflowX) && cur.scrollWidth > cur.clientWidth + 4;
      if (canY || canX) return { el: cur, canX, canY };
      cur = cur.parentElement;
    }
    return null;
  };

  const stopMiddleScroll = () => {
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
    scrollHost = null;
    if (scrollDot) {
      scrollDot.remove();
      scrollDot = null;
    }
  };

  const tickMiddleScroll = () => {
    scrollRaf = 0;
    if (!scrollHost || !scrollHost.el.isConnected) {
      stopMiddleScroll();
      return;
    }
    const dx = scrollCurX - scrollOriginX;
    const dy = scrollCurY - scrollOriginY;
    const dead = 12;
    if (scrollHost.canY && Math.abs(dy) > dead) {
      const mag = (Math.abs(dy) - dead) * 0.22;
      scrollHost.el.scrollTop += Math.sign(dy) * Math.min(48, mag);
    }
    if (scrollHost.canX && Math.abs(dx) > dead) {
      const mag = (Math.abs(dx) - dead) * 0.22;
      scrollHost.el.scrollLeft += Math.sign(dx) * Math.min(48, mag);
    }
    scrollRaf = requestAnimationFrame(tickMiddleScroll);
  };

  const onMiddleMouseDown = (ev) => {
    if (!middleScrollEnabled || Hakiaura.destroyed) return;
    if (scrollHost) {
      stopMiddleScroll();
      if (ev.button === 1) {
        ev.preventDefault();
        ev.stopPropagation();
      }
      return;
    }
    if (ev.button !== 1) return;
    if (ev.target?.closest?.('a, button, input, textarea, [contenteditable="true"], iframe, webview')) return;
    const hit = findScrollableAncestor(ev.target);
    if (!hit) return;
    ev.preventDefault();
    scrollHost = hit;
    scrollOriginX = ev.clientX;
    scrollOriginY = ev.clientY;
    scrollCurX = ev.clientX;
    scrollCurY = ev.clientY;

    const dot = document.createElement('div');
    dot.className = 'hakiaura-autoscroll-dot';
    dot.setAttribute('data-hakiaura-own', '1');
    dot.style.left = `${ev.clientX}px`;
    dot.style.top = `${ev.clientY}px`;
    document.body.appendChild(dot);
    scrollDot = dot;
    scrollRaf = requestAnimationFrame(tickMiddleScroll);
  };

  const onMiddleMouseMove = (ev) => {
    if (!scrollHost) return;
    scrollCurX = ev.clientX;
    scrollCurY = ev.clientY;
  };

  const onMiddleKeyDown = (ev) => {
    if (scrollHost && ev.key === 'Escape') stopMiddleScroll();
  };

  // ── 2. Sidebar Ctrl+B FLIP Compositor Glide ───────────────────────────────
  const onSidebarToggleKey = (ev) => {
    if (!sidebarFlipEnabled || motionReduced() || Hakiaura.destroyed) return;
    if (!((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && (ev.key === 'b' || ev.key === 'B'))) {
      return;
    }
    const main = document.querySelector('[data-main-content-body]') || document.querySelector('[data-testid="sidebar-split"] > div:last-child');
    if (!main || typeof main.animate !== 'function') return;
    const beforeLeft = main.getBoundingClientRect().left;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!main.isConnected) return;
        const afterLeft = main.getBoundingClientRect().left;
        const dx = beforeLeft - afterLeft;
        if (Math.abs(dx) < 8 || Math.abs(dx) > 640) return;
        main.animate(
          [{ transform: `translate3d(${Math.round(dx)}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
          { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      });
    });
  };

  // ── 3. Programmatic Focus-Steal Guard (Opt-in) ────────────────────────────
  let lastLegitFocusIntentAt = 0;
  const origFocus = HTMLElement.prototype.focus;
  let focusPatched = false;

  const markLegitFocus = (ev) => {
    if (ev.type === 'pointerdown') {
      if (ev.target?.closest?.('[data-testid="agent-input-box"], .surface-composer-card')) {
        lastLegitFocusIntentAt = Date.now();
      }
    } else if (ev.type === 'keydown') {
      const isNavKey =
        ev.key === 'Tab' ||
        ev.key === '/' ||
        ((ev.ctrlKey || ev.metaKey) && /^[lki]$/i.test(ev.key));
      if (isNavKey) lastLegitFocusIntentAt = Date.now();
    }
  };

  const applyFocusPatch = () => {
    if (strictFocusEnabled && !focusPatched) {
      focusPatched = true;
      HTMLElement.prototype.focus = function hakiauraGuardedFocus(...args) {
        if (strictFocusEnabled && !Hakiaura.destroyed) {
          const isEditor =
            this?.getAttribute?.('contenteditable') === 'true' &&
            Boolean(this.closest?.('[data-testid="agent-input-box"]'));
          if (isEditor) {
            const selText = String(window.getSelection?.()?.toString() || '').trim();
            const recentIntent = Date.now() - lastLegitFocusIntentAt < 450;
            if (selText.length > 0 && !recentIntent) {
              return;
            }
          }
        }
        return origFocus.apply(this, args);
      };
    } else if (!strictFocusEnabled && focusPatched) {
      focusPatched = false;
      HTMLElement.prototype.focus = origFocus;
    }
  };

  // ── 4. plugin://* Aux Pane Iframe Theme Variable Sync Bridge ──────────────
  const SYNC_VAR_NAMES = [
    '--background',
    '--foreground',
    '--card',
    '--card-foreground',
    '--popover',
    '--popover-foreground',
    '--primary',
    '--primary-foreground',
    '--secondary',
    '--secondary-foreground',
    '--muted',
    '--muted-foreground',
    '--border',
    '--ring',
    '--hakiaura-canvas',
    '--hakiaura-sidebar-bg',
    '--hakiaura-surface',
    '--hakiaura-surface-raised',
    '--hakiaura-fg',
    '--hakiaura-accent',
    '--hakiaura-accent-bright',
    '--hakiaura-gold',
    '--hakiaura-border-subtle',
    '--hakiaura-border-strong',
  ];

  const boundIframes = new WeakSet();

  const buildThemeVarPayload = () => {
    const cs = getComputedStyle(document.documentElement);
    const vars = {};
    for (let i = 0; i < SYNC_VAR_NAMES.length; i += 1) {
      const name = SYNC_VAR_NAMES[i];
      const val = cs.getPropertyValue(name).trim();
      if (val) vars[name] = val;
    }
    const state = Hakiaura.getThemeState();
    return {
      type: 'hakiaura-theme-vars',
      themeId: state.activeId,
      scheme: state.activeScheme,
      vars,
    };
  };

  const pushThemeToIframe = (iframe, payload) => {
    if (!iframe || !iframe.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(payload, '*');
    } catch {}
  };

  const syncPluginIframes = () => {
    if (!iframeBridgeEnabled || Hakiaura.destroyed) return;
    const iframes = document.querySelectorAll('iframe[src^="plugin://"]');
    if (iframes.length === 0) return;
    const payload = buildThemeVarPayload();
    for (let i = 0; i < iframes.length; i += 1) {
      const iframe = iframes[i];
      pushThemeToIframe(iframe, payload);
      if (!boundIframes.has(iframe)) {
        boundIframes.add(iframe);
        iframe.addEventListener('load', () => {
          if (iframeBridgeEnabled && !Hakiaura.destroyed) {
            pushThemeToIframe(iframe, buildThemeVarPayload());
          }
        });
      }
    }
  };

  document.addEventListener('mousedown', onMiddleMouseDown, true);
  document.addEventListener('mousemove', onMiddleMouseMove, { passive: true });
  document.addEventListener('keydown', onMiddleKeyDown, true);
  document.addEventListener('keydown', onSidebarToggleKey, true);
  document.addEventListener('pointerdown', markLegitFocus, { passive: true, capture: true });
  document.addEventListener('keydown', markLegitFocus, { passive: true, capture: true });
  window.addEventListener('blur', stopMiddleScroll);

  applyFocusPatch();

  const unsubMid = Hakiaura.onPrefChange(PREF_MIDDLE_SCROLL, (v) => {
    middleScrollEnabled = Boolean(v);
    if (!middleScrollEnabled) stopMiddleScroll();
  });
  const unsubFlip = Hakiaura.onPrefChange(PREF_SIDEBAR_FLIP, (v) => {
    sidebarFlipEnabled = Boolean(v);
  });
  const unsubFocus = Hakiaura.onPrefChange(PREF_STRICT_FOCUS, (v) => {
    strictFocusEnabled = Boolean(v);
    applyFocusPatch();
  });
  const unsubBridge = Hakiaura.onPrefChange(PREF_IFRAME_BRIDGE, (v) => {
    iframeBridgeEnabled = Boolean(v);
    if (iframeBridgeEnabled) syncPluginIframes();
  });
  const unsubTheme = Hakiaura.onThemeChange(syncPluginIframes);

  Hakiaura.subscribeSync(syncPluginIframes);

  Hakiaura.registerCleanup(() => {
    unsubMid();
    unsubFlip();
    unsubFocus();
    unsubBridge();
    unsubTheme();
    stopMiddleScroll();
    if (focusPatched) {
      focusPatched = false;
      HTMLElement.prototype.focus = origFocus;
    }
    document.removeEventListener('mousedown', onMiddleMouseDown, true);
    document.removeEventListener('mousemove', onMiddleMouseMove);
    document.removeEventListener('keydown', onMiddleKeyDown, true);
    document.removeEventListener('keydown', onSidebarToggleKey, true);
    document.removeEventListener('pointerdown', markLegitFocus, true);
    document.removeEventListener('keydown', markLegitFocus, true);
    window.removeEventListener('blur', stopMiddleScroll);
  });
})();
