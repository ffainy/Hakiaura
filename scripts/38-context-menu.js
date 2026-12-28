(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'contextMenu';
  const MENU_CLASS = 'hakiaura-ctx-menu';
  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let menuEl = null;

  const closeMenu = () => {
    if (menuEl) {
      menuEl.remove();
      menuEl = null;
    }
  };

  const copyText = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand?.('copy');
        ta.remove();
      } catch {}
    }
  };

  const insertIntoEditor = (editor, text) => {
    Hakiaura.insertIntoEditor?.(editor, text);
  };

  const quoteToComposer = (rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean) return;
    const quoted = clean
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n') + '\n\n';
    const editor = Hakiaura.queryHost('editor');
    if (editor) insertIntoEditor(editor, quoted);
  };

  const askBtwWithQuote = (rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean) return;
    let dispatched = false;
    try {
      const store = Hakiaura.findHostReduxStore();
      if (store && typeof store.dispatch === 'function') {
        store.dispatch({ type: 'sidePanelV2/setContent', payload: { kind: 'sideQuestionView' } });
        store.dispatch({ type: 'sidePanel/setSidePanelOpen', payload: true });
        store.dispatch({
          type: 'sideQuestion/enqueueDraftSideQuestionQuote',
          payload: { text: clean },
        });
        dispatched = true;
      }
    } catch {}
    if (!dispatched) {
      const editor = Hakiaura.queryHost('editor');
      if (editor) insertIntoEditor(editor, `/btw ${clean}\n`);
    }
  };

  const detectZone = (target) => {
    if (!target || typeof target.closest !== 'function') return null;
    if (target.closest('.hakiaura-mascot, .hakiaura-mascot-menu, .hakiaura-ctx-menu, .hakiaura-settings-drawer, .hakiaura-ps-drawer, .hakiaura-aura-tuner')) {
      return null;
    }
    if (target.closest('[data-testid="conversation-list-sidebar"], [data-testid="sidebar-split"] > div:first-child')) {
      return null; // Sidebar always passes through to native menu
    }
    if (target.closest('iframe, webview, [data-has-browser-hole="true"]')) {
      return null;
    }
    if (target.closest('[data-testid="agent-input-box"] [contenteditable="true"], [data-lexical-editor="true"]')) {
      return 'composer';
    }
    if (target.closest('[data-side-panel-body="true"], [data-testid="aux-pane-split"] > div:last-child')) {
      return 'aux';
    }
    if (target.closest('[data-testid="conversation-view"], [data-testid="agent-response"], [data-testid="user-message"]')) {
      return 'conversation';
    }
    return null;
  };

  const makeMenuBtn = (label, hint, onClick, disabled = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hakiaura-ctx-item';
    btn.disabled = disabled;
    const lbl = document.createElement('span');
    lbl.className = 'hakiaura-ctx-item-lbl';
    lbl.textContent = label;
    btn.appendChild(lbl);
    if (hint) {
      const kbd = document.createElement('span');
      kbd.className = 'hakiaura-ctx-item-hint';
      kbd.textContent = hint;
      btn.appendChild(kbd);
    }
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeMenu();
      onClick();
    });
    return btn;
  };

  const makeRailBtn = (title, svg, onClick, disabled = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hakiaura-ctx-rail-btn';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.disabled = disabled;
    btn.innerHTML = svg;
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeMenu();
      onClick();
    });
    return btn;
  };

  const makeSep = () => {
    const hr = document.createElement('div');
    hr.className = 'hakiaura-ctx-sep';
    return hr;
  };

  const ICONS = {
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    quote: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/></svg>',
    btw: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    bottom: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>',
  };

  const openMenuAt = (ev, zone, fileMention = null) => {
    closeMenu();
    const target = ev.target;
    const selText = String(window.getSelection?.()?.toString() || '').trim();
    const codeBlock = target?.closest?.('pre');
    const codeText = codeBlock ? String(codeBlock.textContent || '') : '';
    const linkEl = target?.closest?.('a[href]');
    const linkHref = linkEl?.getAttribute?.('href') || '';
    const msgBlock = target?.closest?.('[data-testid="agent-response"], [data-testid="user-message"]');
    const msgText = msgBlock ? String(msgBlock.innerText || msgBlock.textContent || '').trim() : '';

    const menu = document.createElement('div');
    menu.className = MENU_CLASS;
    menu.setAttribute('data-hakiaura-own', '1');
    menu.setAttribute('role', 'menu');
    menu.addEventListener('contextmenu', (e) => e.preventDefault());

    if (zone === 'composer') {
      const editor = target.closest('[contenteditable="true"]');
      menu.appendChild(makeMenuBtn(t('contextMenu.copy'), 'Ctrl+C', () => copyText(selText), !selText));
      menu.appendChild(
        makeMenuBtn(
          t('contextMenu.cut'),
          'Ctrl+X',
          () => {
            if (!selText) return;
            void copyText(selText);
            document.execCommand?.('delete');
          },
          !selText,
        ),
      );
      menu.appendChild(
        makeMenuBtn(t('contextMenu.paste'), 'Ctrl+V', async () => {
          try {
            const clip = await navigator.clipboard.readText();
            if (clip) insertIntoEditor(editor, clip);
          } catch {}
        }),
      );
      menu.appendChild(makeSep());
      menu.appendChild(
        makeMenuBtn(t('contextMenu.selectAll'), 'Ctrl+A', () => {
          if (!editor) return;
          Hakiaura.allowEditorFocus?.();
          editor.focus();
          const range = document.createRange();
          range.selectNodeContents(editor);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }),
      );
    } else {
      const canLinkFile = fileMention && !(fileMention.source === 'viewer' && selText);
      if (canLinkFile) {
        const linkLabel =
          fileMention.source === 'viewer'
            ? t('contextMenu.linkCurrentFileToComposer')
            : fileMention.kind === 'directory'
              ? t('contextMenu.linkDirectoryToComposer')
              : t('contextMenu.linkFileToComposer');
        const linkHint = fileMention.source === 'viewer' ? '' : 'Shift+Click';
        menu.appendChild(
          makeMenuBtn(linkLabel, linkHint, () => {
            Hakiaura.fileMentionLink?.insertTarget?.(fileMention);
          }),
        );
        menu.appendChild(makeSep());
      }

      const primaryText = selText || codeText || msgText;
      const rail = document.createElement('div');
      rail.className = 'hakiaura-ctx-rail';
      rail.append(
        makeRailBtn(t('contextMenu.copy'), ICONS.copy, () => copyText(primaryText), !primaryText),
        makeRailBtn(t('contextMenu.quoteToComposer'), ICONS.quote, () => quoteToComposer(selText || msgText), !primaryText),
        makeRailBtn(t('contextMenu.askBtw'), ICONS.btw, () => askBtwWithQuote(selText || codeText || msgText), !primaryText),
        makeRailBtn(t('contextMenu.scrollBottom'), ICONS.bottom, () => {
          const sc = Hakiaura.queryHost('conversationScroll');
          if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
        }),
      );
      menu.appendChild(rail);
      menu.appendChild(makeSep());

      if (selText) {
        menu.appendChild(makeMenuBtn(t('contextMenu.copySelection'), 'Ctrl+C', () => copyText(selText)));
        menu.appendChild(makeMenuBtn(t('contextMenu.quoteSelection'), '', () => quoteToComposer(selText)));
        menu.appendChild(makeMenuBtn(t('contextMenu.askBtwSelection'), '/btw', () => askBtwWithQuote(selText)));
      } else if (msgText) {
        menu.appendChild(makeMenuBtn(t('contextMenu.copyMessage'), '', () => copyText(msgText)));
        menu.appendChild(makeMenuBtn(t('contextMenu.quoteMessage'), '', () => quoteToComposer(msgText.slice(0, 600))));
      }

      if (codeText) {
        menu.appendChild(makeSep());
        menu.appendChild(makeMenuBtn(t('contextMenu.copyCodeBlock'), '', () => copyText(codeText)));
      }

      if (linkHref) {
        menu.appendChild(makeSep());
        menu.appendChild(makeMenuBtn(t('contextMenu.copyLink'), '', () => copyText(linkHref)));
        if (/^https?:\/\//i.test(linkHref)) {
          menu.appendChild(makeMenuBtn(t('contextMenu.openLink'), '', () => window.open(linkHref, '_blank', 'noopener')));
        }
      }

      menu.appendChild(makeSep());
      const hintRow = document.createElement('div');
      hintRow.className = 'hakiaura-ctx-foot';
      hintRow.textContent = t('contextMenu.shiftHint');
      menu.appendChild(hintRow);
    }

    document.body.appendChild(menu);
    menuEl = menu;

    // Position with viewport overflow clamping
    const rect = menu.getBoundingClientRect();
    const pad = 8;
    let left = ev.clientX;
    let top = ev.clientY;
    if (left + rect.width + pad > window.innerWidth) {
      left = Math.max(pad, ev.clientX - rect.width);
    }
    if (top + rect.height + pad > window.innerHeight) {
      top = Math.max(pad, ev.clientY - rect.height);
    }
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    menu.setAttribute('data-open', '1');
  };

  const onContextMenu = (ev) => {
    if (!enabled || Hakiaura.destroyed) return;
    if (ev.shiftKey) {
      closeMenu();
      return; // Native Electron menu escape hatch
    }
    const zone = detectZone(ev.target);
    const fileMention = Hakiaura.fileMentionLink?.resolveTargetFromNode?.(ev.target) || null;
    if (!zone && !fileMention) {
      closeMenu();
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    openMenuAt(ev, zone || 'aux', fileMention);
  };

  const onMouseDown = (ev) => {
    if (!menuEl) return;
    if (!menuEl.contains(ev.target)) closeMenu();
  };

  const onKeyDown = (ev) => {
    if (ev.key === 'Escape' && menuEl) {
      ev.preventDefault();
      closeMenu();
    }
  };

  const onWheel = (ev) => {
    if (menuEl && !menuEl.contains(ev.target)) closeMenu();
  };

  document.addEventListener('contextmenu', onContextMenu, true);
  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('blur', closeMenu);

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
    if (!enabled) closeMenu();
  });
  const unsubLocale = I18n?.onLocaleChange?.(() => closeMenu()) || null;

  Hakiaura.registerCleanup(() => {
    unsubPref();
    unsubLocale?.();
    closeMenu();
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('wheel', onWheel);
    window.removeEventListener('blur', closeMenu);
  });
})();
