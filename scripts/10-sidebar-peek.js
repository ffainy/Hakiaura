(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const EDGE_FAST_X = 18;
  const EDGE_TRIGGER_X = 36;
  const EDGE_CANCEL_X = 44;
  const TITLEBAR_SAFE_Y = 46;
  const EXIT_CUSHION_PX = 24;
  const FAST_EXIT_OFFSET_PX = 120;

  const OPEN_DELAY_FAST_MS = 45;
  const OPEN_DELAY_MS = 95;
  const BORDER_LEAVE_OPEN_DELAY_MS = 55;
  const BORDER_LEAVE_AUTO_CLOSE_MS = 750;
  const CLOSE_DELAY_NORMAL_MS = 240;
  const CLOSE_DELAY_FAST_MS = 130;
  const CLOSE_DELAY_LEAVE_WIN_MS = 280;
  const CLOSE_DELAY_BLUR_MS = 150;
  const LOCK_RETRY_MS = 350;

  const SETTLE_FALLBACK_MS = 540;

  const PEEK_ATTR = 'data-hakiaura-sidebar-peek';
  const PEEK_INSTANT_ATTR = 'data-hakiaura-sidebar-peek-instant';
  const PEEK_RESIZING_ATTR = 'data-hakiaura-sidebar-peek-resizing';
  const PEEK_RESIZER_ATTR = 'data-hakiaura-peek-resizer';
  const PEEK_WIDTH_VAR = '--hakiaura-sidebar-peek-width-override';
  const PEEK_WIDTH_STORAGE_KEY = 'hakiaura:peek-width';
  const PEEK_DEFAULT_WIDTH = 320;
  const PEEK_MIN_WIDTH = 240;
  const PEEK_MAX_WIDTH = 520;
  const OCCLUDER_ATTR = 'data-browser-occluder';
  const FOOTER_PROXY_ATTR = 'data-hakiaura-footer-proxy';
  const FOOTER_ACTIVE_ATTR = 'data-hakiaura-active';
  const NAV_EMPTY_ATTR = 'data-hakiaura-nav-empty';

  const FOOTER_PROXIES = [
    {
      key: 'automations',
      selector: '[data-testid="automations-button"]',
      fallbackLabelKey: 'sidebarPeek.automations',
    },
    {
      key: 'plugins',
      selector: '[data-testid="plugins-button"]',
      fallbackLabelKey: 'sidebarPeek.plugins',
      isRouteActive: () => window.location.pathname.startsWith('/customizations'),
    },
  ];

  let wasCollapsed = false;
  let peekReady = false;
  let peekState = 'closed';
  let requireReenter = false;
  let isResizingPeek = false;
  let cachedSidebarRight = 0;
  let pointerButtons = 0;
  let lastPointerX = -1;
  let lastPointerY = -1;

  let openTimer = null;
  let openDelayMode = null;
  let borderOpenTimer = null;
  let closeTimer = null;
  let lockRetryTimer = null;
  let settleTimer = null;
  let settleTransitionEl = null;
  let settleTransitionHandler = null;
  let observer = null;
  let footerObserver = null;
  let footerObservedRoot = null;
  let footerAttrObserver = null;
  let footerObservedNav = null;
  let footerObservedDock = null;
  let footerSyncRaf = null;
  let footerRetryTimer = null;

  const getSplit = () => document.querySelector('[data-testid="sidebar-split"]');
  const getPane0 = () => getSplit()?.firstElementChild || null;
  const getInner = () => getPane0()?.firstElementChild || null;
  const isSidebarCollapsed = () => Boolean(document.querySelector('[data-sidebar-closed="true"]'));

  const clearOpenTimer = () => {
    if (openTimer !== null) {
      clearTimeout(openTimer);
      openTimer = null;
    }
    if (borderOpenTimer !== null) {
      clearTimeout(borderOpenTimer);
      borderOpenTimer = null;
    }
    openDelayMode = null;
  };

  const clearCloseTimer = () => {
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (lockRetryTimer !== null) {
      clearTimeout(lockRetryTimer);
      lockRetryTimer = null;
    }
  };

  const clearSettleTimer = () => {
    if (settleTimer !== null) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
    if (settleTransitionEl && settleTransitionHandler) {
      settleTransitionEl.removeEventListener('transitionend', settleTransitionHandler);
    }
    settleTransitionEl = null;
    settleTransitionHandler = null;
  };

  const getButtonLabelText = (el, fallback) => {
    if (!el) return fallback;
    const text = (
      el.querySelector('span.truncate')?.textContent ||
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      fallback
    ).replace(/\s+/g, ' ').trim();
    return text || fallback;
  };

  const isNativeNavActive = (el, item) => {
    if (item?.isRouteActive?.()) return true;
    if (!el) return false;
    if (el.getAttribute('aria-current') === 'page') return true;
    const cls = typeof el.className === 'string' ? el.className : '';
    return /\bbg-sidebar-secondary\b/.test(cls);
  };

  const isHiddenTopNavChild = (el) => {
    if (!el || el.nodeType !== 1) return true;
    const tid = el.getAttribute('data-testid');
    if (tid === 'new-conversation-button' || tid === 'automations-button' || tid === 'plugins-button') {
      return true;
    }
    if (el.querySelector(':scope > [data-testid="plugins-button"]')) {
      return !el.querySelector('[data-testid="plugins-nav-collapse-button"]');
    }
    return false;
  };

  const syncSidebarFooterDock = () => {
    if (Hakiaura.destroyed) return;
    const navItems = document.querySelector('[data-testid="sidebar-navigation-items"]');
    const navWrapper = navItems?.parentElement;
    if (navWrapper) {
      if (navWrapper.getAttribute('data-hakiaura-nav-wrap') !== '1') {
        navWrapper.setAttribute('data-hakiaura-nav-wrap', '1');
      }
      const children = navItems.children;
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (child && child.nodeType === 1 && child.querySelector(':scope > [data-testid="plugins-button"]')) {
          const val = child.querySelector('[data-testid="plugins-nav-collapse-button"]') ? '1' : '0';
          if (child.getAttribute('data-hakiaura-plugins-section') !== val) {
            child.setAttribute('data-hakiaura-plugins-section', val);
          }
        }
      }
      const hasVisibleExtra = Array.from(children).some((child) => !isHiddenTopNavChild(child));
      if (!hasVisibleExtra) {
        if (navWrapper.getAttribute(NAV_EMPTY_ATTR) !== '1') {
          navWrapper.setAttribute(NAV_EMPTY_ATTR, '1');
        }
      } else if (navWrapper.hasAttribute(NAV_EMPTY_ATTR)) {
        navWrapper.removeAttribute(NAV_EMPTY_ATTR);
      }
    }

    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    const footer = settingsBtn?.parentElement;
    if (!settingsBtn || !footer) return;
    if (footer.getAttribute('data-hakiaura-footer-dock') !== '1') {
      footer.setAttribute('data-hakiaura-footer-dock', '1');
    }

    if (!('hakiauraOrigTitle' in settingsBtn.dataset)) {
      settingsBtn.dataset.hakiauraOrigTitle = settingsBtn.getAttribute('title') ?? '__NONE__';
    }
    if (!('hakiauraOrigAriaLabel' in settingsBtn.dataset)) {
      settingsBtn.dataset.hakiauraOrigAriaLabel = settingsBtn.getAttribute('aria-label') ?? '__NONE__';
    }
    const settingsLabel = getButtonLabelText(settingsBtn, t('sidebarPeek.settings'));
    if (!settingsBtn.getAttribute('title')) {
      settingsBtn.setAttribute('title', settingsLabel);
    }
    if (!settingsBtn.getAttribute('aria-label')) {
      settingsBtn.setAttribute('aria-label', settingsLabel);
    }
    if (isNativeNavActive(settingsBtn)) {
      settingsBtn.setAttribute(FOOTER_ACTIVE_ATTR, 'true');
    } else {
      settingsBtn.removeAttribute(FOOTER_ACTIVE_ATTR);
    }

    for (const item of FOOTER_PROXIES) {
      const targetEl = document.querySelector(item.selector);
      let proxyBtn = footer.querySelector(`button[${FOOTER_PROXY_ATTR}="${item.key}"]`);
      if (!proxyBtn) {
        proxyBtn = document.createElement('button');
        proxyBtn.type = 'button';
        proxyBtn.setAttribute(FOOTER_PROXY_ATTR, item.key);
        proxyBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const nativeTarget = document.querySelector(item.selector);
          nativeTarget?.click();
        });
        footer.appendChild(proxyBtn);
      } else if (proxyBtn.parentElement !== footer) {
        footer.appendChild(proxyBtn);
      }

      if (!proxyBtn.querySelector('svg') && targetEl) {
        const svg = targetEl.querySelector('svg');
        if (svg) {
          proxyBtn.replaceChildren(svg.cloneNode(true));
        }
      }

      const label = getButtonLabelText(targetEl, t(item.fallbackLabelKey));
      if (proxyBtn.getAttribute('title') !== label) {
        proxyBtn.setAttribute('title', label);
      }
      if (proxyBtn.getAttribute('aria-label') !== label) {
        proxyBtn.setAttribute('aria-label', label);
      }

      if (isNativeNavActive(targetEl, item)) {
        proxyBtn.setAttribute(FOOTER_ACTIVE_ATTR, 'true');
      } else {
        proxyBtn.removeAttribute(FOOTER_ACTIVE_ATTR);
      }
    }

    ensureFooterDockGlide(footer);
    attachFooterAttrObserver(navWrapper, footer);
  };

  const attachFooterAttrObserver = (navWrapper, footer) => {
    if (Hakiaura.destroyed || typeof MutationObserver !== 'function') return;
    if (footerObservedNav === navWrapper && footerObservedDock === footer && footerAttrObserver) return;
    try { footerAttrObserver?.disconnect(); } catch {}
    footerObservedNav = navWrapper || null;
    footerObservedDock = footer || null;
    if (!navWrapper && !footer) {
      footerAttrObserver = null;
      return;
    }
    footerAttrObserver = new MutationObserver(() => {
      scheduleFooterSync();
    });
    const opts = {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'aria-current', 'data-active', 'data-selected'],
    };
    if (navWrapper) footerAttrObserver.observe(navWrapper, opts);
    if (footer) footerAttrObserver.observe(footer, opts);
  };

  let dockGlideFooter = null;
  let dockGlideOverHandler = null;
  let dockGlideLeaveHandler = null;

  const ensureFooterDockGlide = (footer) => {
    if (!footer) return;
    let glideEl = footer.querySelector(':scope > .hakiaura-dock-glide');
    if (!glideEl) {
      glideEl = document.createElement('span');
      glideEl.className = 'hakiaura-dock-glide';
      glideEl.setAttribute('data-hakiaura-own', '1');
      glideEl.setAttribute('aria-hidden', 'true');
      footer.appendChild(glideEl);
    }
    if (dockGlideFooter === footer) return;
    if (dockGlideFooter && dockGlideOverHandler && dockGlideLeaveHandler) {
      dockGlideFooter.removeEventListener('pointerover', dockGlideOverHandler);
      dockGlideFooter.removeEventListener('pointerleave', dockGlideLeaveHandler);
      dockGlideFooter.removeEventListener('pointercancel', dockGlideLeaveHandler);
    }
    dockGlideFooter = footer;
    dockGlideOverHandler = (ev) => {
      const btn = ev.target?.closest?.('[data-testid="settings-button"], button[data-hakiaura-footer-proxy]');
      if (!btn || !footer.contains(btn)) return;
      const pill = footer.querySelector(':scope > .hakiaura-dock-glide');
      if (!pill) return;
      pill.style.width = `${btn.offsetWidth}px`;
      pill.style.height = `${btn.offsetHeight}px`;
      pill.style.setProperty('--hakiaura-dock-gx', `${btn.offsetLeft}px`);
      pill.style.setProperty('--hakiaura-dock-gy', `${btn.offsetTop}px`);
      pill.classList.add('is-visible');
    };
    dockGlideLeaveHandler = () => {
      const pill = footer.querySelector(':scope > .hakiaura-dock-glide');
      if (pill) pill.classList.remove('is-visible');
    };
    footer.addEventListener('pointerover', dockGlideOverHandler);
    footer.addEventListener('pointerleave', dockGlideLeaveHandler);
    footer.addEventListener('pointercancel', dockGlideLeaveHandler);
  };

  const scheduleFooterSync = () => {
    if (Hakiaura.destroyed || footerSyncRaf !== null) return;
    footerSyncRaf = requestAnimationFrame(() => {
      footerSyncRaf = null;
      syncSidebarFooterDock();
    });
  };

  const attachFooterObserver = () => {
    if (Hakiaura.destroyed) return;
    const pane0 = getPane0();
    if (!pane0) {
      if (footerRetryTimer === null) {
        footerRetryTimer = setTimeout(() => {
          footerRetryTimer = null;
          attachFooterObserver();
        }, 250);
      }
      return;
    }
    if (footerObservedRoot === pane0 && footerObserver) return;
    try { footerObserver?.disconnect(); } catch {}
    footerObservedRoot = pane0;
    footerObserver = new MutationObserver(() => {
      if (!footerObservedDock?.isConnected || !footerObservedNav?.isConnected) {
        scheduleFooterSync();
      }
    });
    footerObserver.observe(pane0, {
      childList: true,
      subtree: true,
    });
    syncSidebarFooterDock();
    ensurePeekResizer();
  };

  const cleanupSidebarFooterDock = () => {
    if (footerSyncRaf !== null) {
      cancelAnimationFrame(footerSyncRaf);
      footerSyncRaf = null;
    }
    if (footerRetryTimer !== null) {
      clearTimeout(footerRetryTimer);
      footerRetryTimer = null;
    }
    try { footerObserver?.disconnect(); } catch {}
    footerObserver = null;
    footerObservedRoot = null;
    try { footerAttrObserver?.disconnect(); } catch {}
    footerAttrObserver = null;
    footerObservedNav = null;
    footerObservedDock = null;

    if (dockGlideFooter && dockGlideOverHandler && dockGlideLeaveHandler) {
      dockGlideFooter.removeEventListener('pointerover', dockGlideOverHandler);
      dockGlideFooter.removeEventListener('pointerleave', dockGlideLeaveHandler);
      dockGlideFooter.removeEventListener('pointercancel', dockGlideLeaveHandler);
    }
    dockGlideFooter = null;
    dockGlideOverHandler = null;
    dockGlideLeaveHandler = null;
    document.querySelectorAll('.hakiaura-dock-glide').forEach((el) => el.remove());

    document.querySelectorAll(`button[${FOOTER_PROXY_ATTR}]`).forEach((btn) => btn.remove());
    document.querySelectorAll(`[${NAV_EMPTY_ATTR}]`).forEach((el) => el.removeAttribute(NAV_EMPTY_ATTR));
    document.querySelectorAll('[data-hakiaura-nav-wrap]').forEach((el) => el.removeAttribute('data-hakiaura-nav-wrap'));
    document.querySelectorAll('[data-hakiaura-footer-dock]').forEach((el) => el.removeAttribute('data-hakiaura-footer-dock'));
    document.querySelectorAll('[data-hakiaura-plugins-section]').forEach((el) => el.removeAttribute('data-hakiaura-plugins-section'));
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    if (settingsBtn) {
      settingsBtn.removeAttribute(FOOTER_ACTIVE_ATTR);
      if ('hakiauraOrigTitle' in settingsBtn.dataset) {
        const origTitle = settingsBtn.dataset.hakiauraOrigTitle;
        if (origTitle === '__NONE__') settingsBtn.removeAttribute('title');
        else settingsBtn.setAttribute('title', origTitle);
        delete settingsBtn.dataset.hakiauraOrigTitle;
      }
      if ('hakiauraOrigAriaLabel' in settingsBtn.dataset) {
        const origAria = settingsBtn.dataset.hakiauraOrigAriaLabel;
        if (origAria === '__NONE__') settingsBtn.removeAttribute('aria-label');
        else settingsBtn.setAttribute('aria-label', origAria);
        delete settingsBtn.dataset.hakiauraOrigAriaLabel;
      }
    }
  };

  const clampPeekWidth = (w) => {
    const maxAllowed = Math.max(PEEK_MIN_WIDTH, Math.min(PEEK_MAX_WIDTH, window.innerWidth - 120));
    return Math.round(Math.max(PEEK_MIN_WIDTH, Math.min(maxAllowed, w)));
  };

  const applyStoredPeekWidth = () => {
    try {
      const raw = localStorage.getItem(PEEK_WIDTH_STORAGE_KEY);
      if (raw === null) return;
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 100) {
        document.documentElement.style.setProperty(PEEK_WIDTH_VAR, `${clampPeekWidth(num)}px`);
      }
    } catch {}
  };

  const savePeekWidth = (w) => {
    const clamped = clampPeekWidth(w);
    const pane0 = getPane0();
    const paneLeft = pane0 ? pane0.getBoundingClientRect().left : 0;
    cachedSidebarRight = paneLeft + clamped;
    document.documentElement.style.setProperty(PEEK_WIDTH_VAR, `${clamped}px`);
    try {
      localStorage.setItem(PEEK_WIDTH_STORAGE_KEY, String(clamped));
    } catch {}
  };

  const resetPeekWidth = () => {
    document.documentElement.style.removeProperty(PEEK_WIDTH_VAR);
    try {
      localStorage.removeItem(PEEK_WIDTH_STORAGE_KEY);
    } catch {}
    refreshCachedSidebarRight();
  };

  const stopPeekResize = () => {
    if (!isResizingPeek) return;
    isResizingPeek = false;
    document.documentElement.removeAttribute(PEEK_RESIZING_ATTR);
  };

  const ensurePeekResizer = () => {
    if (Hakiaura.destroyed) return;
    const inner = getInner();
    if (!inner) return;
    let resizer = inner.querySelector(`[${PEEK_RESIZER_ATTR}]`);
    if (!resizer) {
      resizer = document.createElement('div');
      resizer.setAttribute(PEEK_RESIZER_ATTR, 'true');
      resizer.setAttribute('title', t('sidebarPeek.resizerTitle'));
      resizer.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || Hakiaura.destroyed || !peekReady || peekState !== 'open') return;
        e.preventDefault();
        e.stopPropagation();
        isResizingPeek = true;
        document.documentElement.setAttribute(PEEK_RESIZING_ATTR, 'true');
        clearCloseTimer();
      });
      resizer.addEventListener('dblclick', (e) => {
        if (Hakiaura.destroyed || !peekReady || peekState !== 'open') return;
        e.preventDefault();
        e.stopPropagation();
        resetPeekWidth();
      });
      inner.appendChild(resizer);
    } else if (resizer.parentElement !== inner) {
      inner.appendChild(resizer);
    }
    const nextTitle = t('sidebarPeek.resizerTitle');
    if (resizer.getAttribute('title') !== nextTitle) resizer.setAttribute('title', nextTitle);
  };

  const refreshCachedSidebarRight = () => {
    const pane0 = getPane0();
    const inner = getInner();
    const paneLeft = pane0 ? pane0.getBoundingClientRect().left : 0;
    const width = inner ? (inner.offsetWidth || inner.getBoundingClientRect().width) : 0;
    if (width > 40) {
      cachedSidebarRight = paneLeft + width;
      return cachedSidebarRight;
    }
    const cssWidth = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--hakiaura-sidebar-peek-width')
    );
    cachedSidebarRight = paneLeft + (Number.isFinite(cssWidth) && cssWidth > 40 ? cssWidth : PEEK_DEFAULT_WIDTH);
    return cachedSidebarRight;
  };

  const getSidebarRight = () => (
    cachedSidebarRight > 40 ? cachedSidebarRight : refreshCachedSidebarRight()
  );

  const setPeekState = (next) => {
    if (Hakiaura.destroyed) return;
    peekState = next;
    document.documentElement.setAttribute(PEEK_ATTR, next);
    const inner = getInner();
    if (inner) {
      ensurePeekResizer();
      if (next === 'open') {
        inner.setAttribute(OCCLUDER_ATTR, 'true');
        refreshCachedSidebarRight();
      } else {
        inner.removeAttribute(OCCLUDER_ATTR);
      }
    }
  };

  const isInsideInteractiveInput = (inner) => {
    const active = document.activeElement;
    if (!active || !inner || !inner.contains(active)) return false;
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
    return active.isContentEditable || active.getAttribute('contenteditable') === 'true';
  };

  const hasOpenNonTitlebarMenu = (inner) => {
    const titleMenuBar = document.querySelector('[data-testid="title-menu-bar"]');
    const popups = document.querySelectorAll('[role="menu"], [data-radix-popper-content-wrapper], [role="listbox"]');
    for (let i = 0; i < popups.length; i += 1) {
      const el = popups[i];
      if (!el || !el.isConnected) continue;
      if (titleMenuBar && titleMenuBar.contains(el)) continue;
      if (
        el.closest?.('[data-testid^="app-logo-menu"]') ||
        el.querySelector?.('[data-testid^="app-logo-menu"]')
      ) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 4 || rect.height <= 4) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0) continue;
      return true;
    }
    if (inner && inner.querySelector('[aria-haspopup="menu"][aria-expanded="true"], [aria-haspopup="listbox"][aria-expanded="true"]')) {
      return true;
    }
    return false;
  };

  const isInteractionLocked = () => {
    if (isResizingPeek) return true;
    if (pointerButtons !== 0) return true;
    const inner = getInner();
    if (isInsideInteractiveInput(inner)) return true;
    if (hasOpenNonTitlebarMenu(inner)) return true;
    return false;
  };

  const isPointerInKeepAliveZone = (x, y) => {
    if (x < 0 || y < 0) return false;
    const sidebarRight = getSidebarRight();
    if (y >= TITLEBAR_SAFE_Y && y <= 72 && x <= Math.max(180, sidebarRight)) return true;
    if (y < TITLEBAR_SAFE_Y) return false;
    return x <= sidebarRight + EXIT_CUSHION_PX;
  };

  const openPeek = () => {
    clearOpenTimer();
    clearCloseTimer();
    if (Hakiaura.destroyed || !peekReady || !isSidebarCollapsed()) return;
    setPeekState('open');
  };

  const closePeek = () => {
    clearOpenTimer();
    clearCloseTimer();
    if (Hakiaura.destroyed || !peekReady) return;
    setPeekState('closed');
  };

  const scheduleOpen = (fast) => {
    if (Hakiaura.destroyed || !peekReady || peekState === 'open' || requireReenter || pointerButtons !== 0) return;
    const mode = fast ? 'fast' : 'normal';
    if (openTimer !== null) {
      if (openDelayMode === mode || openDelayMode === 'fast') return;
      clearOpenTimer();
    }
    openDelayMode = mode;
    const delay = fast ? OPEN_DELAY_FAST_MS : OPEN_DELAY_MS;
    openTimer = setTimeout(() => {
      openTimer = null;
      openDelayMode = null;
      if (Hakiaura.destroyed || !peekReady || !isSidebarCollapsed() || pointerButtons !== 0) return;
      if (lastPointerX >= 0 && lastPointerX <= EDGE_CANCEL_X && lastPointerY >= TITLEBAR_SAFE_Y) {
        openPeek();
      }
    }, delay);
  };

  const scheduleLockRetry = () => {
    if (lockRetryTimer !== null || Hakiaura.destroyed) return;
    lockRetryTimer = setTimeout(() => {
      lockRetryTimer = null;
      if (Hakiaura.destroyed || !peekReady || peekState !== 'open') return;
      if (isPointerInKeepAliveZone(lastPointerX, lastPointerY)) return;
      if (isInteractionLocked()) scheduleLockRetry();
      else closePeek();
    }, LOCK_RETRY_MS);
  };

  const scheduleClose = (delayMs) => {
    if (Hakiaura.destroyed || !peekReady || peekState !== 'open') return;
    clearCloseTimer();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (Hakiaura.destroyed || !peekReady || peekState !== 'open') return;
      if (isPointerInKeepAliveZone(lastPointerX, lastPointerY)) return;
      if (isInteractionLocked()) {
        scheduleLockRetry();
        return;
      }
      closePeek();
    }, delayMs);
  };

  const activatePeekReady = () => {
    clearSettleTimer();
    if (Hakiaura.destroyed || !isSidebarCollapsed()) return;
    peekReady = true;
    requireReenter = lastPointerX >= 0 && lastPointerX <= EDGE_TRIGGER_X + 6;
    applyStoredPeekWidth();
    ensurePeekResizer();
    document.documentElement.setAttribute(PEEK_INSTANT_ATTR, 'true');
    setPeekState('closed');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!Hakiaura.destroyed) {
          document.documentElement.removeAttribute(PEEK_INSTANT_ATTR);
        }
      });
    });
  };

  const waitForCollapseSettle = () => {
    clearSettleTimer();
    if (Hakiaura.destroyed || !isSidebarCollapsed()) return;
    const split = getSplit();
    const isClosing = split?.getAttribute('data-split-transition') === 'closing';
    if (!isClosing) {
      activatePeekReady();
      return;
    }
    const pane0 = getPane0();
    if (pane0) {
      settleTransitionEl = pane0;
      settleTransitionHandler = (ev) => {
        if (ev.target !== pane0) return;
        if (Hakiaura.destroyed || !isSidebarCollapsed()) {
          clearSettleTimer();
          return;
        }
        activatePeekReady();
      };
      pane0.addEventListener('transitionend', settleTransitionHandler);
    }
    settleTimer = setTimeout(() => {
      settleTimer = null;
      if (!Hakiaura.destroyed && isSidebarCollapsed()) {
        activatePeekReady();
      }
    }, SETTLE_FALLBACK_MS);
  };

  const deactivatePeek = () => {
    clearOpenTimer();
    clearCloseTimer();
    clearSettleTimer();
    stopPeekResize();
    peekReady = false;
    peekState = 'closed';
    requireReenter = false;
    document.documentElement.removeAttribute(PEEK_INSTANT_ATTR);
    document.documentElement.removeAttribute(PEEK_ATTR);
    const inner = getInner();
    if (inner) inner.removeAttribute(OCCLUDER_ATTR);
  };

  const syncCollapsedState = () => {
    if (Hakiaura.destroyed) return;
    attachFooterObserver();
    const collapsed = isSidebarCollapsed();
    if (collapsed === wasCollapsed) {
      if (collapsed && !peekReady && settleTimer !== null) {
        const isClosing = getSplit()?.getAttribute('data-split-transition') === 'closing';
        if (!isClosing) activatePeekReady();
      }
      return;
    }
    wasCollapsed = collapsed;
    if (collapsed) waitForCollapseSettle();
    else deactivatePeek();
  };

  const onMouseMove = (e) => {
    if (Hakiaura.destroyed) return;
    if (!isResizingPeek && (!peekReady || !wasCollapsed)) return;

    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    if (typeof e.buttons === 'number') pointerButtons = e.buttons;

    if (isResizingPeek) {
      savePeekWidth(e.clientX);
      return;
    }

    if (requireReenter && e.clientX > EDGE_TRIGGER_X + 12) {
      requireReenter = false;
    }

    if (peekState === 'closed') {
      if (borderOpenTimer !== null) {
        clearTimeout(borderOpenTimer);
        borderOpenTimer = null;
      }
      if (e.clientY >= TITLEBAR_SAFE_Y && e.clientX <= EDGE_TRIGGER_X) {
        scheduleOpen(e.clientX <= EDGE_FAST_X);
      } else if (e.clientX > EDGE_CANCEL_X || e.clientY < TITLEBAR_SAFE_Y) {
        clearOpenTimer();
      }
      return;
    }

    if (isPointerInKeepAliveZone(e.clientX, e.clientY)) {
      clearCloseTimer();
      return;
    }

    const sidebarRight = getSidebarRight();
    const isFastLeave = e.clientY >= TITLEBAR_SAFE_Y && e.clientX > sidebarRight + FAST_EXIT_OFFSET_PX;
    scheduleClose(isFastLeave ? CLOSE_DELAY_FAST_MS : CLOSE_DELAY_NORMAL_MS);
  };

  const onMouseDown = (e) => {
    if (typeof e.buttons === 'number') pointerButtons = e.buttons;
  };

  const onMouseUp = (e) => {
    if (typeof e.buttons === 'number') pointerButtons = e.buttons;
    if (isResizingPeek) {
      stopPeekResize();
      clearCloseTimer();
      return;
    }
    if (Hakiaura.destroyed || !peekReady || peekState !== 'open') return;
    if (!isPointerInKeepAliveZone(lastPointerX, lastPointerY) && !isInteractionLocked()) {
      scheduleClose(CLOSE_DELAY_NORMAL_MS);
    }
  };

  const onMouseLeave = (e) => {
    if (Hakiaura.destroyed) return;
    const isLeftBorderExit =
      peekReady &&
      peekState === 'closed' &&
      !requireReenter &&
      pointerButtons === 0 &&
      !document.hidden &&
      isSidebarCollapsed() &&
      e.clientY >= TITLEBAR_SAFE_Y &&
      e.clientX <= 16 &&
      e.clientX >= -10;

    if (isLeftBorderExit) {
      clearOpenTimer();
      lastPointerX = -1;
      lastPointerY = -1;
      borderOpenTimer = setTimeout(() => {
        borderOpenTimer = null;
        if (
          Hakiaura.destroyed ||
          !peekReady ||
          peekState !== 'closed' ||
          pointerButtons !== 0 ||
          document.hidden ||
          !isSidebarCollapsed()
        ) {
          return;
        }
        openPeek();
        scheduleClose(BORDER_LEAVE_AUTO_CLOSE_MS);
      }, BORDER_LEAVE_OPEN_DELAY_MS);
      return;
    }

    clearOpenTimer();
    lastPointerX = -1;
    lastPointerY = -1;
    if (peekReady && peekState === 'open') {
      scheduleClose(CLOSE_DELAY_LEAVE_WIN_MS);
    }
  };

  const onWindowResize = () => {
    if (Hakiaura.destroyed) return;
    clearOpenTimer();
    if (peekReady && peekState === 'open') {
      refreshCachedSidebarRight();
    }
  };

  const onWindowBlur = () => {
    if (Hakiaura.destroyed) return;
    clearOpenTimer();
    stopPeekResize();
    pointerButtons = 0;
    if (peekReady && peekState === 'open') {
      scheduleClose(CLOSE_DELAY_BLUR_MS);
    }
  };

  const onKeyDown = (e) => {
    if (Hakiaura.destroyed || e.key !== 'Escape') return;
    if (!peekReady || peekState !== 'open') return;
    const inner = getInner();
    if (isInsideInteractiveInput(inner) || hasOpenNonTitlebarMenu(inner)) return;
    closePeek();
  };

  applyStoredPeekWidth();
  ensurePeekResizer();
  wasCollapsed = isSidebarCollapsed();
  if (wasCollapsed) {
    const pane0 = getPane0();
    const paneWidth = pane0 ? pane0.getBoundingClientRect().width : 0;
    const isClosing = getSplit()?.getAttribute('data-split-transition') === 'closing';
    if (!isClosing && paneWidth <= 2) activatePeekReady();
    else waitForCollapseSettle();
  } else {
    deactivatePeek();
  }

  const prevThinkingRows = new Set();
  const prevThinkingGroups = new Set();

  const syncSidebarThinkingRows = () => {
    if (Hakiaura.destroyed) return;
    const nextRows = new Set();
    const nextGroups = new Set();
    const spinners = document.querySelectorAll('[data-testid="conversation-list-sidebar"] [data-testid="status-loading-spinner"]');
    for (let i = 0; i < spinners.length; i += 1) {
      const sp = spinners[i];
      const row = sp.closest('[data-testid="conversation-row-sidebar"]');
      if (row) nextRows.add(row);
      const grp = sp.closest('div.pl-5');
      if (grp) nextGroups.add(grp);
    }
    for (const row of prevThinkingRows) {
      if (!nextRows.has(row)) {
        if (row.isConnected) row.removeAttribute('data-hakiaura-row-thinking');
        prevThinkingRows.delete(row);
      }
    }
    for (const row of nextRows) {
      if (!prevThinkingRows.has(row)) {
        row.setAttribute('data-hakiaura-row-thinking', '1');
        prevThinkingRows.add(row);
      } else if (row.getAttribute('data-hakiaura-row-thinking') !== '1') {
        row.setAttribute('data-hakiaura-row-thinking', '1');
      }
    }
    for (const grp of prevThinkingGroups) {
      if (!nextGroups.has(grp)) {
        if (grp.isConnected) grp.removeAttribute('data-hakiaura-group-thinking');
        prevThinkingGroups.delete(grp);
      }
    }
    for (const grp of nextGroups) {
      if (!prevThinkingGroups.has(grp)) {
        grp.setAttribute('data-hakiaura-group-thinking', '1');
        prevThinkingGroups.add(grp);
      } else if (grp.getAttribute('data-hakiaura-group-thinking') !== '1') {
        grp.setAttribute('data-hakiaura-group-thinking', '1');
      }
    }
  };

  syncSidebarFooterDock();
  syncSidebarThinkingRows();
  attachFooterObserver();
  Hakiaura.subscribeSync(syncSidebarThinkingRows);

  observer = new MutationObserver(() => {
    syncCollapsedState();
  });
  observer.observe(document.documentElement, {
    subtree: true,
    attributes: true,
    attributeFilter: ['data-sidebar-closed', 'data-split-transition'],
  });

  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('mouseup', onMouseUp, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.documentElement.addEventListener('mouseleave', onMouseLeave);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onWindowResize);
  window.addEventListener('popstate', scheduleFooterSync);
  const unsubLocale = I18n?.onLocaleChange?.(() => {
    ensurePeekResizer();
    scheduleFooterSync();
  }) || null;

  Hakiaura.registerCleanup(() => {
    unsubLocale?.();
    clearOpenTimer();
    clearCloseTimer();
    clearSettleTimer();
    stopPeekResize();
    cleanupSidebarFooterDock();
    for (const row of prevThinkingRows) {
      if (row.isConnected) row.removeAttribute('data-hakiaura-row-thinking');
    }
    prevThinkingRows.clear();
    for (const grp of prevThinkingGroups) {
      if (grp.isConnected) grp.removeAttribute('data-hakiaura-group-thinking');
    }
    prevThinkingGroups.clear();
    document.querySelectorAll('[data-hakiaura-row-thinking]').forEach((el) => el.removeAttribute('data-hakiaura-row-thinking'));
    document.querySelectorAll('[data-hakiaura-group-thinking]').forEach((el) => el.removeAttribute('data-hakiaura-group-thinking'));
    try { observer?.disconnect(); } catch {}
    observer = null;
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    document.removeEventListener('mouseup', onMouseUp, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.documentElement.removeEventListener('mouseleave', onMouseLeave);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', onWindowResize);
    window.removeEventListener('popstate', scheduleFooterSync);
    document.querySelectorAll(`[${PEEK_RESIZER_ATTR}]`).forEach((el) => el.remove());
    document.documentElement.style.removeProperty(PEEK_WIDTH_VAR);
    document.documentElement.removeAttribute(PEEK_RESIZING_ATTR);
    document.documentElement.removeAttribute(PEEK_INSTANT_ATTR);
    document.documentElement.removeAttribute(PEEK_ATTR);
    const inner = getInner();
    if (inner) inner.removeAttribute(OCCLUDER_ATTR);
  });
})();
