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

  const COLLAPSE_SVG =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/>' +
    '</svg>';

  const SEARCH_SVG =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="11" cy="11" r="7.5"/><path d="m20 20-3.8-3.8"/>' +
    '</svg>';

  const CLEAR_SVG =
    '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>' +
    '</svg>';

  const JUMP_SVG =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>' +
    '</svg>';

  const TURN_NOISE_SEL =
    '.sr-only, [data-testid="user-message-actions"], .hakiaura-msg-avatar, .hakiaura-uc-lang, .hakiaura-user-codeblock-copy, button, svg';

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

  const extractTurnText = (el) => {
    if (!el) return '';
    const contentEl = el.querySelector?.('[data-testid="user-message-content"]');
    const sourceEl = contentEl || el;
    let raw = '';
    if (contentEl && !contentEl.querySelector?.('.sr-only, button')) {
      raw = String(contentEl.textContent || '');
    } else {
      const clone = sourceEl.cloneNode(true);
      clone.querySelectorAll?.(TURN_NOISE_SEL).forEach((n) => n.remove());
      raw = String(clone.textContent || '');
    }
    return raw
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^You said\s+/i, '')
      .trim();
  };

  const findCurrentTurnIndex = (turns) => {
    if (!turns || turns.length === 0) return -1;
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
    return bestIdx;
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
    const bestIdx = findCurrentTurnIndex(turns);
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

  const appendHighlightedText = (container, text, query) => {
    const snippet = text.slice(0, 120);
    if (!query) {
      container.textContent = snippet;
      return;
    }
    const lower = snippet.toLowerCase();
    const qLower = query.toLowerCase();
    const hitIdx = lower.indexOf(qLower);
    if (hitIdx < 0) {
      container.textContent = snippet;
      return;
    }
    if (hitIdx > 0) {
      container.appendChild(document.createTextNode(snippet.slice(0, hitIdx)));
    }
    const mark = document.createElement('mark');
    mark.className = 'hakiaura-outline-mark';
    mark.textContent = snippet.slice(hitIdx, hitIdx + query.length);
    container.appendChild(mark);
    if (hitIdx + query.length < snippet.length) {
      container.appendChild(document.createTextNode(snippet.slice(hitIdx + query.length)));
    }
  };

  const closePanel = (immediate) => {
    const isImmediate = immediate === true;
    isOpen = false;
    window.removeEventListener('resize', closePanel);
    if (panelEl) {
      const closing = panelEl;
      panelEl = null;
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closing, { immediate: isImmediate, timeoutMs: 240 });
      } else {
        closing.remove();
      }
    }
    if (triggerBtn) triggerBtn.classList.remove('is-active');
  };

  const openPanel = () => {
    if (!enabled || Hakiaura.destroyed) return;
    closePanel(true);
    const turns = getUserTurns();
    const currentTurnIdx = findCurrentTurnIndex(turns);

    const panel = document.createElement('div');
    panel.className = PANEL_CLASS;
    panel.setAttribute('data-hakiaura-own', '1');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', t('outline.aria'));

    // Header
    const head = document.createElement('div');
    head.className = 'hakiaura-outline-head';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'hakiaura-outline-title-group';
    const title = document.createElement('span');
    title.className = 'hakiaura-outline-title';
    title.textContent = t('outline.title');
    const countBadge = document.createElement('span');
    countBadge.className = 'hakiaura-outline-count';
    countBadge.textContent = String(turns.length);
    titleGroup.append(title, countBadge);

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'hakiaura-outline-action';
    collapseBtn.title = t('outline.collapseStepsTitle');
    collapseBtn.innerHTML = `${COLLAPSE_SVG}<span></span>`;
    collapseBtn.lastElementChild.textContent = t('outline.collapseSteps');
    collapseBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      collapseHistorySteps();
      closePanel();
    });

    head.append(titleGroup, collapseBtn);

    // Unified search field (icon + clean input + clear button, no double focus ring)
    const searchRow = document.createElement('div');
    searchRow.className = 'hakiaura-outline-search-row';
    const searchWrap = document.createElement('div');
    searchWrap.className = 'hakiaura-outline-search-wrap';

    const searchIcon = document.createElement('span');
    searchIcon.className = 'hakiaura-outline-search-icon';
    searchIcon.innerHTML = SEARCH_SVG;

    const search = document.createElement('input');
    search.type = 'text';
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.className = 'hakiaura-outline-search hakiaura-own-input';
    search.setAttribute('data-hakiaura-field-inner', '1');
    search.placeholder = t('outline.searchPlaceholder');
    search.setAttribute('aria-label', t('outline.searchPlaceholder'));

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'hakiaura-outline-clear';
    clearBtn.setAttribute('aria-label', t('outline.clearSearch'));
    clearBtn.title = t('outline.clearSearch');
    clearBtn.innerHTML = CLEAR_SVG;
    clearBtn.hidden = true;

    searchWrap.append(searchIcon, search, clearBtn);
    searchRow.appendChild(searchWrap);

    // List
    const list = document.createElement('div');
    list.className = 'hakiaura-outline-list';
    list.setAttribute('role', 'listbox');

    const items = turns.map((el, idx) => {
      const clean = extractTurnText(el);
      return {
        el,
        idx: idx + 1,
        isCurrent: idx === currentTurnIdx,
        text: clean || t('outline.untitledTurn', { num: idx + 1 }),
      };
    });

    let renderedItems = [];
    let focusedIdx = -1;

    const syncFocusedRow = (scrollIntoView = false) => {
      const rows = list.children;
      for (let i = 0; i < rows.length; i += 1) {
        const active = i === focusedIdx;
        rows[i].classList.toggle('is-focused', active);
        rows[i].setAttribute('aria-selected', active ? 'true' : 'false');
        if (active && scrollIntoView) {
          rows[i].scrollIntoView({ block: 'nearest' });
        }
      }
    };

    const renderList = (query = '') => {
      const q = query.trim();
      const qLower = q.toLowerCase();
      clearBtn.hidden = q.length === 0;
      const filtered = qLower
        ? items.filter((it) => it.text.toLowerCase().includes(qLower) || String(it.idx) === qLower)
        : items;

      countBadge.textContent = qLower ? `${filtered.length}/${items.length}` : String(items.length);
      renderedItems = filtered;

      if (filtered.length === 0) {
        focusedIdx = -1;
        const empty = document.createElement('div');
        empty.className = 'hakiaura-outline-empty';
        empty.textContent = t(items.length === 0 ? 'outline.emptyNoTurns' : 'outline.emptyNoMatch');
        list.replaceChildren(empty);
        return;
      }

      if (qLower) {
        focusedIdx = 0;
      } else {
        const curPos = filtered.findIndex((it) => it.isCurrent);
        focusedIdx = curPos >= 0 ? curPos : 0;
      }

      const frag = document.createDocumentFragment();
      for (let i = 0; i < filtered.length; i += 1) {
        const it = filtered[i];
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'hakiaura-outline-item';
        row.setAttribute('role', 'option');
        if (it.isCurrent) row.classList.add('is-current');
        if (i === focusedIdx) {
          row.classList.add('is-focused');
          row.setAttribute('aria-selected', 'true');
        } else {
          row.setAttribute('aria-selected', 'false');
        }
        if (it.text.length > 36) {
          row.title = it.text.slice(0, 260);
        }

        const num = document.createElement('span');
        num.className = 'hakiaura-outline-num';
        num.textContent = String(it.idx);

        const txt = document.createElement('span');
        txt.className = 'hakiaura-outline-txt';
        appendHighlightedText(txt, it.text, q);

        const jumpIcon = document.createElement('span');
        jumpIcon.className = 'hakiaura-outline-jump';
        jumpIcon.innerHTML = JUMP_SVG;

        row.append(num, txt, jumpIcon);
        row.addEventListener('mouseenter', () => {
          if (focusedIdx !== i) {
            focusedIdx = i;
            syncFocusedRow(false);
          }
        });
        row.addEventListener('click', (ev) => {
          ev.stopPropagation();
          closePanel();
          jumpToTurn(it.el);
        });
        frag.appendChild(row);
      }
      list.replaceChildren(frag);
    };

    clearBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      search.value = '';
      renderList('');
      search.focus();
    });

    search.addEventListener('input', () => renderList(search.value));
    search.addEventListener('keydown', (ev) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (ev.key === 'ArrowDown') {
        if (renderedItems.length === 0) return;
        ev.preventDefault();
        focusedIdx = (focusedIdx + 1) % renderedItems.length;
        syncFocusedRow(true);
      } else if (ev.key === 'ArrowUp') {
        if (renderedItems.length === 0) return;
        ev.preventDefault();
        focusedIdx = (focusedIdx - 1 + renderedItems.length) % renderedItems.length;
        syncFocusedRow(true);
      } else if (ev.key === 'Enter') {
        const target = renderedItems[focusedIdx];
        if (!target) return;
        ev.preventDefault();
        closePanel();
        jumpToTurn(target.el);
      }
    });

    renderList('');

    // Footer shortcut hints
    const foot = document.createElement('div');
    foot.className = 'hakiaura-outline-foot';

    const makeHint = (keyText, labelText) => {
      const span = document.createElement('span');
      span.className = 'hakiaura-outline-hint';
      const kbd = document.createElement('kbd');
      kbd.className = 'hakiaura-outline-kbd';
      kbd.textContent = keyText;
      const lbl = document.createElement('span');
      lbl.textContent = labelText;
      span.append(kbd, lbl);
      return span;
    };

    const footLeft = document.createElement('div');
    footLeft.className = 'hakiaura-outline-foot-group';
    footLeft.append(
      makeHint('↑↓', t('outline.hintNavigate')),
      makeHint('↵', t('outline.hintJump')),
    );
    const footRight = document.createElement('div');
    footRight.className = 'hakiaura-outline-foot-group';
    footRight.append(makeHint('Alt+↑↓', t('outline.hintQuickTurn')));
    foot.append(footLeft, footRight);

    panel.append(head, searchRow, list, foot);
    document.body.appendChild(panel);
    panelEl = panel;
    isOpen = true;
    window.addEventListener('resize', closePanel, { passive: true });
    if (triggerBtn) triggerBtn.classList.add('is-active');

    // Anchor near trigger button if visible & clamp within viewport
    const trRect = triggerBtn?.getBoundingClientRect?.();
    if (trRect && trRect.width > 0) {
      const pRect = panel.getBoundingClientRect();
      const top = Math.round(trRect.bottom + 8);
      const left = Math.max(12, Math.min(window.innerWidth - pRect.width - 12, trRect.right - pRect.width));
      const maxH = Math.max(200, Math.min(440, window.innerHeight - top - 16));
      panel.style.top = `${top}px`;
      panel.style.left = `${Math.round(left)}px`;
      panel.style.maxHeight = `${maxH}px`;
    }

    if (focusedIdx >= 0 && list.children[focusedIdx]) {
      list.children[focusedIdx].scrollIntoView({ block: 'nearest' });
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
    document.querySelectorAll('.hakiaura-turn-pulse').forEach((el) => {
      el.classList.remove('hakiaura-turn-pulse');
    });
    closePanel(true);
    triggerBtn?.remove();
    triggerBtn = null;
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousedown', onOutsideClick, true);
  });
})();
