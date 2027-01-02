(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const SETTINGS_HOST_ATTR = 'data-hakiaura-settings-host';
  const SETTINGS_FULL_ATTR = 'data-hakiaura-settings-fullpage';
  const FIELD_SHELL_ATTR = 'data-hakiaura-field-shell';
  const FIELD_INNER_ATTR = 'data-hakiaura-field-inner';
  const BC_THINKING_ATTR = 'data-hakiaura-bc-thinking';
  const ACTIVE_TURN_SEL = '[data-testid="input-cancel-button"], [data-testid="thinking-collapsible-trigger"] .shimmer-active';
  const COMPOSITE_INPUT_SEL =
    ':is([data-hakiaura-settings-host="1"], .settings-modal-container, [data-testid="settings-main-scroller"], [role="dialog"]:not(.agy-overlay), [data-base-ui-portal]) ' +
    'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]):not([data-testid="fastpick-input"]):not([data-testid="settings-search-input"]):not(.hakiaura-own-input)';

  // ── 1. Settings Dialog & Full-Page Detector ───────────────────────────────
  const isSettingsDialog = (dlg) => {
    if (!dlg || Hakiaura.isOwnNode(dlg)) return false;
    if (dlg.classList?.contains('agy-overlay') || dlg.hasAttribute?.('data-hover-card-popup')) return false;
    if (dlg.classList?.contains('settings-modal-container')) return true;
    if (dlg.querySelector?.('[data-testid="settings-sidebar"], [data-testid="settings-main-scroller"], [data-testid^="settings-nav-item-"]')) {
      return true;
    }
    if (dlg.querySelector?.('.agy-card.divide-y, div.divide-y.rounded-xl')) {
      return true;
    }
    return false;
  };

  const syncSettingsHosts = () => {
    if (Hakiaura.destroyed) return;
    const dialogs = document.querySelectorAll('[role="dialog"], .settings-modal-container');
    for (let i = 0; i < dialogs.length; i += 1) {
      const dlg = dialogs[i];
      if (!isSettingsDialog(dlg)) continue;
      if (dlg.getAttribute(SETTINGS_HOST_ATTR) !== '1') {
        dlg.setAttribute(SETTINGS_HOST_ATTR, '1');
      }
      if (dlg.className && String(dlg.className).includes('rounded-none')) {
        if (dlg.getAttribute(SETTINGS_FULL_ATTR) !== '1') {
          dlg.setAttribute(SETTINGS_FULL_ATTR, '1');
        }
      }
    }

    const scrollers = document.querySelectorAll('[data-testid="settings-main-scroller"]');
    for (let i = 0; i < scrollers.length; i += 1) {
      const sc = scrollers[i];
      const host = sc.closest('[role="dialog"], .settings-modal-container') || sc.parentElement;
      if (host && !Hakiaura.isOwnNode(host) && host.getAttribute(SETTINGS_HOST_ATTR) !== '1') {
        host.setAttribute(SETTINGS_HOST_ATTR, '1');
        host.setAttribute(SETTINGS_FULL_ATTR, '1');
      }
    }
  };

  // ── 1b. Composite Input Shell Detector (non-.agy-field bordered wrappers) ──
  const checkedInputs = new WeakSet();
  const syncCompositeFields = () => {
    if (Hakiaura.destroyed) return;
    if (!document.querySelector('[data-hakiaura-settings-host="1"], .settings-modal-container, [data-testid="settings-main-scroller"], [role="dialog"]:not(.agy-overlay), [data-base-ui-portal]')) {
      return;
    }
    const inputs = document.querySelectorAll(COMPOSITE_INPUT_SEL);
    for (let i = 0; i < inputs.length; i += 1) {
      const input = inputs[i];
      if (!input || Hakiaura.isOwnNode(input) || checkedInputs.has(input)) continue;
      checkedInputs.add(input);
      if (input.getAttribute(FIELD_INNER_ATTR) === '1' && input.closest(`[${FIELD_SHELL_ATTR}="1"]`)) {
        continue;
      }
      const inputRect = input.getBoundingClientRect();
      if (inputRect.width <= 0 || inputRect.height <= 0) continue;

      let cur = input.parentElement;
      for (let depth = 0; depth < 3 && cur && cur !== document.body; depth += 1, cur = cur.parentElement) {
        if (Hakiaura.isOwnNode(cur)) break;
        if (cur.matches('.agy-card, .bg-card, .divide-y, [role="dialog"], form, [data-testid="settings-main-scroller"]')) {
          break;
        }
        let isShell = cur.classList.contains('agy-field');
        if (!isShell) {
          if (cur.querySelectorAll('input:not([type="hidden"])').length !== 1) continue;
          const curRect = cur.getBoundingClientRect();
          if (curRect.height <= 0 || curRect.height > 48 || (curRect.height - inputRect.height) > 24) continue;
          if (curRect.width <= 0 || (curRect.width - inputRect.width) > 96) continue;
          const cs = getComputedStyle(cur);
          const hasBorder = parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderBottomWidth) > 0;
          const hasRing = Boolean(cs.boxShadow && cs.boxShadow !== 'none' && /0px\s+0px\s+0px\s+[12]px|inset/i.test(cs.boxShadow));
          isShell = hasBorder || hasRing;
        }
        if (isShell) {
          cur.setAttribute(FIELD_SHELL_ATTR, '1');
          input.setAttribute(FIELD_INNER_ATTR, '1');
          break;
        }
      }
    }
  };

  // ── 2. Windows Title Bar Overlay (WCO) Theme Color Sync ───────────────────
  let lastOverlaySig = '';
  const syncTitleBarOverlay = () => {
    if (Hakiaura.destroyed) return;
    try {
      const native = window.electronNative;
      if (!native || typeof native.setTitleBarOverlay !== 'function') return;
      if (native.customWindowControls || document.querySelector('[data-testid="custom-window-controls"]')) return;
      const cs = getComputedStyle(document.documentElement);
      const bg = (cs.getPropertyValue('--hakiaura-canvas') || '').trim();
      const fg = (cs.getPropertyValue('--hakiaura-fg') || '').trim();
      if (!bg || !fg) return;
      const sig = `${bg}|${fg}`;
      if (sig === lastOverlaySig) return;
      lastOverlaySig = sig;
      native.setTitleBarOverlay({ color: bg, symbolColor: fg });
    } catch {}
  };

  // ── 3. Titlebar Breadcrumb Thinking State Sync (Aurora Stream Pill) ───────
  const isNavPaneRunning = (nav, globalFallback) => {
    let cur = nav?.parentElement;
    for (let depth = 0; depth < 7 && cur && cur !== document.body; depth += 1, cur = cur.parentElement) {
      if (cur.querySelector?.('.surface-composer-card, [data-testid="model-selector-trigger"], [data-testid="send-button"]')) {
        return Boolean(cur.querySelector(ACTIVE_TURN_SEL));
      }
    }
    return globalFallback;
  };

  const syncTitlebarBreadcrumbs = () => {
    if (Hakiaura.destroyed) return;
    const segs = document.querySelectorAll('[data-testid="breadcrumb-segment"]');
    if (!segs.length) return;
    const navs = new Set();
    for (let i = 0; i < segs.length; i += 1) {
      const nav = segs[i].closest('nav');
      if (nav && !Hakiaura.isOwnNode(nav)) navs.add(nav);
    }
    if (!navs.size) return;
    const globalRunning = Boolean(
      Hakiaura.queryHost?.('cancelButton') || document.querySelector(ACTIVE_TURN_SEL),
    );
    for (const nav of navs) {
      const running = isNavPaneRunning(nav, globalRunning);
      const hasAttr = nav.getAttribute(BC_THINKING_ATTR) === '1';
      if (running && !hasAttr) {
        nav.setAttribute(BC_THINKING_ATTR, '1');
      } else if (!running && hasAttr) {
        nav.removeAttribute(BC_THINKING_ATTR);
      }
    }
  };

  const unsubTheme = Hakiaura.onThemeChange(() => {
    Hakiaura.measure(syncTitleBarOverlay);
  });

  Hakiaura.measure(syncTitleBarOverlay);
  syncTitlebarBreadcrumbs();

  Hakiaura.subscribeSync(() => {
    syncSettingsHosts();
    syncCompositeFields();
    syncTitlebarBreadcrumbs();
  });

  Hakiaura.registerCleanup(() => {
    unsubTheme();
    document.querySelectorAll(`[${SETTINGS_HOST_ATTR}]`).forEach((el) => el.removeAttribute(SETTINGS_HOST_ATTR));
    document.querySelectorAll(`[${SETTINGS_FULL_ATTR}]`).forEach((el) => el.removeAttribute(SETTINGS_FULL_ATTR));
    document.querySelectorAll(`[${FIELD_SHELL_ATTR}]`).forEach((el) => el.removeAttribute(FIELD_SHELL_ATTR));
    document.querySelectorAll(`[${FIELD_INNER_ATTR}]`).forEach((el) => el.removeAttribute(FIELD_INNER_ATTR));
    document.querySelectorAll(`[${BC_THINKING_ATTR}]`).forEach((el) => el.removeAttribute(BC_THINKING_ATTR));
  });
})();
