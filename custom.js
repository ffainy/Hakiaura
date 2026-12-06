(() => {
  const EDGE_FAST_X = 18;
  const EDGE_TRIGGER_X = 36;
  const EDGE_CANCEL_X = 44;
  const TITLEBAR_SAFE_Y = 30;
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
  const SETTLE_POLL_MS = 40;

  const PEEK_ATTR = 'data-agy-sidebar-peek';
  const PEEK_INSTANT_ATTR = 'data-agy-sidebar-peek-instant';
  const OCCLUDER_ATTR = 'data-browser-occluder';

  let destroyed = false;
  let wasCollapsed = false;
  let peekReady = false;
  let peekState = 'closed';
  let requireReenter = false;
  let pointerButtons = 0;
  let lastPointerX = -1;
  let lastPointerY = -1;

  let openTimer = null;
  let openDelayMode = null;
  let borderOpenTimer = null;
  let closeTimer = null;
  let lockRetryTimer = null;
  let settleTimer = null;
  let settleDeadline = 0;
  let observer = null;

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
  };

  const setPeekState = (next) => {
    if (destroyed) return;
    peekState = next;
    document.documentElement.setAttribute(PEEK_ATTR, next);
    const inner = getInner();
    if (inner) {
      if (next === 'open') {
        inner.setAttribute(OCCLUDER_ATTR, 'true');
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
    if (pointerButtons !== 0) return true;
    const inner = getInner();
    if (isInsideInteractiveInput(inner)) return true;
    if (hasOpenNonTitlebarMenu(inner)) return true;
    return false;
  };

  const isPointerInKeepAliveZone = (x, y) => {
    if (x < 0 || y < 0) return false;
    const inner = getInner();
    const rect = inner?.getBoundingClientRect();
    const sidebarRight = rect && rect.width > 40 ? rect.right : 256;

    // Top-left cluster keep-alive (toggle-sidebar, search, new conversation)
    if (y >= TITLEBAR_SAFE_Y && y <= 72 && x <= Math.max(180, sidebarRight)) {
      return true;
    }

    if (y < TITLEBAR_SAFE_Y) return false;
    return x <= sidebarRight + EXIT_CUSHION_PX;
  };

  const openPeek = () => {
    clearOpenTimer();
    clearCloseTimer();
    if (destroyed || !peekReady || !isSidebarCollapsed()) return;
    setPeekState('open');
  };

  const closePeek = () => {
    clearOpenTimer();
    clearCloseTimer();
    if (destroyed || !peekReady) return;
    setPeekState('closed');
  };

  const scheduleOpen = (fast) => {
    if (destroyed || !peekReady || peekState === 'open' || requireReenter || pointerButtons !== 0) return;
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
      if (destroyed || !peekReady || !isSidebarCollapsed() || pointerButtons !== 0) return;
      if (lastPointerX >= 0 && lastPointerX <= EDGE_CANCEL_X && lastPointerY >= TITLEBAR_SAFE_Y) {
        openPeek();
      }
    }, delay);
  };

  const scheduleLockRetry = () => {
    if (lockRetryTimer !== null || destroyed) return;
    lockRetryTimer = setTimeout(() => {
      lockRetryTimer = null;
      if (destroyed || !peekReady || peekState !== 'open') return;
      if (isPointerInKeepAliveZone(lastPointerX, lastPointerY)) return;
      if (isInteractionLocked()) {
        scheduleLockRetry();
      } else {
        closePeek();
      }
    }, LOCK_RETRY_MS);
  };

  const scheduleClose = (delayMs) => {
    if (destroyed || !peekReady || peekState !== 'open') return;
    clearCloseTimer();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      if (destroyed || !peekReady || peekState !== 'open') return;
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
    if (destroyed || !isSidebarCollapsed()) return;
    peekReady = true;
    requireReenter = lastPointerX >= 0 && lastPointerX <= EDGE_TRIGGER_X + 6;
    document.documentElement.setAttribute(PEEK_INSTANT_ATTR, 'true');
    setPeekState('closed');
    void getInner()?.offsetWidth;
    document.documentElement.removeAttribute(PEEK_INSTANT_ATTR);
  };

  const waitForCollapseSettle = () => {
    clearSettleTimer();
    settleDeadline = Date.now() + SETTLE_FALLBACK_MS;

    const tick = () => {
      if (destroyed || !isSidebarCollapsed()) {
        clearSettleTimer();
        return;
      }
      const split = getSplit();
      const pane0 = getPane0();
      const isClosing = split?.getAttribute('data-split-transition') === 'closing';
      const paneWidth = pane0 ? pane0.getBoundingClientRect().width : 0;

      if ((!isClosing && paneWidth <= 2) || Date.now() >= settleDeadline) {
        activatePeekReady();
        return;
      }
      settleTimer = setTimeout(tick, SETTLE_POLL_MS);
    };

    tick();
  };

  const deactivatePeek = () => {
    clearOpenTimer();
    clearCloseTimer();
    clearSettleTimer();
    peekReady = false;
    peekState = 'closed';
    requireReenter = false;
    document.documentElement.removeAttribute(PEEK_INSTANT_ATTR);
    document.documentElement.removeAttribute(PEEK_ATTR);
    const inner = getInner();
    if (inner) inner.removeAttribute(OCCLUDER_ATTR);
  };

  const syncCollapsedState = () => {
    if (destroyed) return;
    const collapsed = isSidebarCollapsed();
    if (collapsed === wasCollapsed) return;
    wasCollapsed = collapsed;
    if (collapsed) {
      waitForCollapseSettle();
    } else {
      deactivatePeek();
    }
  };

  const onMouseMove = (e) => {
    if (destroyed) return;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    if (typeof e.buttons === 'number') pointerButtons = e.buttons;

    syncCollapsedState();
    if (!peekReady || !isSidebarCollapsed()) return;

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

    // peekState === 'open'
    if (isPointerInKeepAliveZone(e.clientX, e.clientY)) {
      clearCloseTimer();
      return;
    }

    const inner = getInner();
    const rect = inner?.getBoundingClientRect();
    const sidebarRight = rect && rect.width > 40 ? rect.right : 256;
    const isFastLeave = e.clientY >= TITLEBAR_SAFE_Y && e.clientX > sidebarRight + FAST_EXIT_OFFSET_PX;
    scheduleClose(isFastLeave ? CLOSE_DELAY_FAST_MS : CLOSE_DELAY_NORMAL_MS);
  };

  const onMouseDown = (e) => {
    if (typeof e.buttons === 'number') pointerButtons = e.buttons;
  };

  const onMouseUp = (e) => {
    if (typeof e.buttons === 'number') pointerButtons = e.buttons;
    if (destroyed || !peekReady || peekState !== 'open') return;
    if (!isPointerInKeepAliveZone(lastPointerX, lastPointerY) && !isInteractionLocked()) {
      scheduleClose(CLOSE_DELAY_NORMAL_MS);
    }
  };

  const onMouseLeave = (e) => {
    if (destroyed) return;
    const isLeftBorderExit =
      peekReady &&
      peekState === 'closed' &&
      !requireReenter &&
      pointerButtons === 0 &&
      document.hasFocus() &&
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
          destroyed ||
          !peekReady ||
          peekState !== 'closed' ||
          pointerButtons !== 0 ||
          !document.hasFocus() ||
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
    if (destroyed) return;
    clearOpenTimer();
  };

  const onWindowBlur = () => {
    if (destroyed) return;
    clearOpenTimer();
    pointerButtons = 0;
    if (peekReady && peekState === 'open') {
      scheduleClose(CLOSE_DELAY_BLUR_MS);
    }
  };

  const onKeyDown = (e) => {
    if (destroyed || e.key !== 'Escape') return;
    if (!peekReady || peekState !== 'open') return;
    const inner = getInner();
    if (isInsideInteractiveInput(inner) || hasOpenNonTitlebarMenu(inner)) return;
    closePeek();
  };

  // Initialize state cleanly for already-collapsed windows on reload/re-inject
  wasCollapsed = isSidebarCollapsed();
  if (wasCollapsed) {
    const pane0 = getPane0();
    const paneWidth = pane0 ? pane0.getBoundingClientRect().width : 0;
    const isClosing = getSplit()?.getAttribute('data-split-transition') === 'closing';
    if (!isClosing && paneWidth <= 2) {
      activatePeekReady();
    } else {
      waitForCollapseSettle();
    }
  } else {
    deactivatePeek();
  }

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

  globalThis.__agyUiTweaksCleanup = () => {
    if (destroyed) return;
    destroyed = true;
    clearOpenTimer();
    clearCloseTimer();
    clearSettleTimer();
    try { observer?.disconnect(); } catch {}
    observer = null;
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    document.removeEventListener('mouseup', onMouseUp, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.documentElement.removeEventListener('mouseleave', onMouseLeave);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', onWindowResize);
    document.documentElement.removeAttribute(PEEK_INSTANT_ATTR);
    document.documentElement.removeAttribute(PEEK_ATTR);
    const inner = getInner();
    if (inner) inner.removeAttribute(OCCLUDER_ATTR);
    delete globalThis.__agyUiTweaksCleanup;
    delete globalThis.__agyUiTweaksRuntimeHash;
  };
})();
