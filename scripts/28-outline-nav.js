(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'outlineNav';
  const TRIGGER_CLASS = 'hakiaura-outline-trigger';
  const PANEL_CLASS = 'hakiaura-outline-panel';
  const PULSE_CLASS = 'hakiaura-turn-pulse';

  const OUTLINE_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>' +
    '<circle cx="4" cy="6" r="1.2" fill="currentColor"/><circle cx="4" cy="12" r="1.2" fill="currentColor"/><circle cx="4" cy="18" r="1.2" fill="currentColor"/>' +
    '</svg>';

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let triggerBtn = null;
  let panelEl = null;
  let isOpen = false;
  let pulseTimer = null;

  const getUserTurns = () => {
    const nodes = Array.from(
      document.querySelectorAll('[data-testid="conversation-view"] [data-testid="user-message"], [data-testid="conversation-view"] [data-testid="user-message-bubble"]'),
    );
    // Deduplicate nested bubble inside user-message
    const filtered = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (!n.isConnected) continue;
      if (filtered.some((prev) => prev.contains(n) || n.contains(prev))) continue;
      filtered.push(n);
    }
    return filtered;
  };

  const pulseElement = (el) => {
    if (!el || !el.isConnected) return;
    document.querySelectorAll(`.${PULSE_CLASS}`).forEach((n) => n.classList.remove(PULSE_CLASS));
    el.classList.add(PULSE_CLASS);
    if (pulseTimer !== null) clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => {
      pulseTimer = null;
      el.classList.remove(PULSE_CLASS);
    }, 760);
  };

  const jumpToTurn = (el) => {
    if (!el || !el.isConnected) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    pulseElement(el);
  };

  const jumpRelativeTurn = (dir) => {
    const turns = getUserTurns();
    if (turns.length === 0) return;
    const midY = window.innerHeight * 0.42;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < turns.length; i += 1) {
      const r = turns[i].getBoundingClientRect();
      const dist = Math.abs(r.top - midY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const nextIdx = Math.max(0, Math.min(turns.length - 1, bestIdx + dir));
    jumpToTurn(turns[nextIdx]);
  };

  const collapseHistorySteps = () => {
    const triggers = document.querySelectorAll(
      '[data-testid="thinking-collapsible-trigger"][aria-expanded="true"], [data-testid="tool-group-collapsible"][aria-expanded="true"]',
    );
    for (let i = 0; i < triggers.length; i += 1) {
      try {
        triggers[i].click();
      } catch {}
    }
  };

  const closePanel = () => {
    isOpen = false;
    if (panelEl) {
      panelEl.remove();
      panelEl = null;
    }
    if (triggerBtn) triggerBtn.classList.remove('is-active');
  };

  const openPanel = () => {
    if (!enabled || Hakiaura.destroyed) return;
    closePanel();
    const turns = getUserTurns();

    const panel = document.createElement('div');
    panel.className = PANEL_CLASS;
    panel.setAttribute('data-hakiaura-own', '1');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', t('outline.aria'));

    const head = document.createElement('div');
    head.className = 'hakiaura-outline-head';
    const title = document.createElement('span');
    title.className = 'hakiaura-outline-title';
    title.textContent = t('outline.title', { count: turns.length });

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'hakiaura-outline-action';
    collapseBtn.textContent = t('outline.collapseSteps');
    collapseBtn.title = t('outline.collapseStepsTitle');
    collapseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      collapseHistorySteps();
      closePanel();
    });

    head.append(title, collapseBtn);

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'hakiaura-outline-search hakiaura-own-input';
    search.placeholder = t('outline.searchPlaceholder');

    const list = document.createElement('div');
    list.className = 'hakiaura-outline-list';

    const items = turns.map((el, idx) => {
      const raw = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      return { el, idx: idx + 1, text: raw || t('outline.untitledTurn', { num: idx + 1 }) };
    });

    const renderList = (query = '') => {
      const q = query.trim().toLowerCase();
      const filtered = q ? items.filter((it) => it.text.toLowerCase().includes(q)) : items;
      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'hakiaura-outline-empty';
        empty.textContent = t(items.length === 0 ? 'outline.emptyNoTurns' : 'outline.emptyNoMatch');
        list.replaceChildren(empty);
        return;
      }
      const frag = document.createDocumentFragment();
      for (let i = 0; i < filtered.length; i += 1) {
        const it = filtered[i];
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'hakiaura-outline-item';
        const num = document.createElement('span');
        num.className = 'hakiaura-outline-num';
        num.textContent = String(it.idx);
        const txt = document.createElement('span');
        txt.className = 'hakiaura-outline-txt';
        txt.textContent = it.text.slice(0, 96);
        row.append(num, txt);
        row.addEventListener('click', (ev) => {
          ev.stopPropagation();
          closePanel();
          jumpToTurn(it.el);
        });
        frag.appendChild(row);
      }
      list.replaceChildren(frag);
    };

    search.addEventListener('input', () => renderList(search.value));
    renderList('');

    panel.append(head, search, list);
    document.body.appendChild(panel);
    panelEl = panel;
    isOpen = true;
    if (triggerBtn) triggerBtn.classList.add('is-active');

    // Anchor near trigger button if visible
    const trRect = triggerBtn?.getBoundingClientRect?.();
    if (trRect && trRect.width > 0) {
      const pRect = panel.getBoundingClientRect();
      const left = Math.max(12, Math.min(window.innerWidth - pRect.width - 12, trRect.right - pRect.width));
      panel.style.top = `${Math.round(trRect.bottom + 8)}px`;
      panel.style.left = `${Math.round(left)}px`;
    }
    search.focus();
  };

  const togglePanel = () => {
    if (isOpen) closePanel();
    else openPanel();
  };

  const syncOutlineTrigger = () => {
    if (Hakiaura.destroyed) return;
    const inConv = Boolean(document.querySelector('[data-testid="conversation-view"]'));
    if (!enabled || !inConv) {
      closePanel();
      if (triggerBtn?.isConnected) triggerBtn.remove();
      return;
    }
    if (!triggerBtn?.isConnected && Hakiaura.shouldDeferMount?.('outlineTrigger')) return;
    const toolbar = typeof Hakiaura.getActiveTitlebarToolbar === 'function'
      ? Hakiaura.getActiveTitlebarToolbar()
      : Array.from(document.querySelectorAll('[data-testid="pane-titlebar-toolbar"]')).find((tb) => {
          if (!tb.isConnected) return false;
          const r = tb.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }) || null;
    if (!toolbar) {
      if (triggerBtn?.isConnected) triggerBtn.remove();
      return;
    }
    if (!triggerBtn) {
      triggerBtn = document.createElement('button');
      triggerBtn.type = 'button';
      triggerBtn.className = TRIGGER_CLASS;
      triggerBtn.setAttribute('data-hakiaura-own', '1');
      triggerBtn.innerHTML = OUTLINE_SVG;
      triggerBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        togglePanel();
      });
    }
    triggerBtn.setAttribute('aria-label', t('outline.aria'));
    triggerBtn.title = t('outline.triggerTitle');
    const settingsBtn = toolbar.querySelector('.hakiaura-settings-trigger');
    const pinGroup = toolbar.querySelector(':scope > .hakiaura-toolbar-pin-group');
    const refNode = settingsBtn || pinGroup || toolbar.lastElementChild || null;
    if (triggerBtn.parentElement !== toolbar || (refNode && triggerBtn.nextElementSibling !== refNode)) {
      if (refNode && refNode !== triggerBtn) toolbar.insertBefore(triggerBtn, refNode);
      else if (triggerBtn.parentElement !== toolbar) toolbar.appendChild(triggerBtn);
    }
  };

  const onKeyDown = (ev) => {
    if (!enabled || Hakiaura.destroyed) return;
    if (ev.key === 'Escape' && isOpen) {
      ev.preventDefault();
      closePanel();
      return;
    }
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
      if (ev.key === 'ArrowUp') {
        if (document.querySelector('[data-testid="conversation-view"]')) {
          ev.preventDefault();
          jumpRelativeTurn(-1);
        }
      } else if (ev.key === 'ArrowDown') {
        if (document.querySelector('[data-testid="conversation-view"]')) {
          ev.preventDefault();
          jumpRelativeTurn(1);
        }
      } else if (ev.key === 'o' || ev.key === 'O') {
        if (document.querySelector('[data-testid="conversation-view"]')) {
          ev.preventDefault();
          togglePanel();
        }
      }
    }
  };

  const onOutsideClick = (ev) => {
    if (!isOpen || !panelEl) return;
    if (panelEl.contains(ev.target) || triggerBtn?.contains(ev.target)) return;
    closePanel();
  };

  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mousedown', onOutsideClick, true);

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
    syncOutlineTrigger();
  });
  const unsubLocale = I18n?.onLocaleChange?.(() => {
    const wasOpen = isOpen;
    closePanel();
    syncOutlineTrigger();
    if (wasOpen) openPanel();
  }) || null;

  Hakiaura.subscribeSync(syncOutlineTrigger);
  Hakiaura.registerCleanup(() => {
    unsubPref();
    unsubLocale?.();
    if (pulseTimer !== null) clearTimeout(pulseTimer);
    closePanel();
    triggerBtn?.remove();
    triggerBtn = null;
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousedown', onOutsideClick, true);
  });
})();
