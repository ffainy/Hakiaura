(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const SETTINGS_HOST_ATTR = 'data-hakiaura-settings-host';
  const SETTINGS_FULL_ATTR = 'data-hakiaura-settings-fullpage';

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

  const unsubTheme = Hakiaura.onThemeChange(() => {
    Hakiaura.measure(syncTitleBarOverlay);
  });

  Hakiaura.subscribeSync(() => {
    syncSettingsHosts();
    syncTitleBarOverlay();
  });

  Hakiaura.registerCleanup(() => {
    unsubTheme();
    document.querySelectorAll(`[${SETTINGS_HOST_ATTR}]`).forEach((el) => el.removeAttribute(SETTINGS_HOST_ATTR));
    document.querySelectorAll(`[${SETTINGS_FULL_ATTR}]`).forEach((el) => el.removeAttribute(SETTINGS_FULL_ATTR));
  });
})();
