(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_READING_LOCK = 'readingLock';
  const PREF_CODE_FOLD = 'codeBlockFold';
  const PREF_TILDE_GUARD = 'singleTildeGuard';

  const LOCK_DISTANCE_PX = 96;
  const UNLOCK_DISTANCE_PX = 48;
  const ENTRY_ANCHOR_GRACE_MS = 1200;
  const CODE_FOLD_MIN_LINES = 48;

  const PILL_CLASS = 'hakiaura-reading-pill';
  const CODE_BAR_CLASS = 'hakiaura-code-fold-bar';
  const CODE_COLLAPSED_ATTR = 'data-hakiaura-code-collapsed';
  const CODE_BOUND_ATTR = 'data-hakiaura-code-bound';
  const TILDE_FIXED_ATTR = 'data-hakiaura-tilde-fix';
  const QUEUED_EDIT_ATTR = 'data-hakiaura-queued-edit';

  let readingLockEnabled = Hakiaura.getPref(PREF_READING_LOCK, true);
  let codeFoldEnabled = Hakiaura.getPref(PREF_CODE_FOLD, true);
  let tildeGuardEnabled = Hakiaura.getPref(PREF_TILDE_GUARD, true);

  // ── 1. Anti-Frustration Reading Scroll-Lock + "New Output" Pill ───────────
  let activeScroller = null;
  let readingLocked = false;
  let lockedScrollTop = 0;
  let lastUserScrollIntentAt = 0;
  let navEnteredAt = Date.now();
  let lastConvSig = '';
  let readingPill = null;

  const getScrollGap = (el) => {
    if (!el) return 0;
    return Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
  };

  const ensureReadingPill = () => {
    if (readingPill && readingPill.isConnected) return readingPill;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = PILL_CLASS;
    btn.setAttribute('data-hakiaura-own', '1');
    btn.setAttribute('aria-label', t('readingFlow.scrollAria'));
    const dot = document.createElement('span');
    dot.className = 'hakiaura-reading-pill-dot';
    const label = document.createElement('span');
    label.className = 'hakiaura-reading-pill-label';
    label.textContent = t('readingFlow.newOutput');
    btn.append(dot, label);
    btn.addEventListener('click', () => {
      readingLocked = false;
      updateReadingPillVisibility(false);
      if (activeScroller && activeScroller.isConnected) {
        activeScroller.scrollTo({ top: activeScroller.scrollHeight, behavior: 'smooth' });
      }
    });
    document.body.appendChild(btn);
    readingPill = btn;
    return btn;
  };

  const updateReadingPillVisibility = (show) => {
    if (!show) {
      if (readingPill) readingPill.removeAttribute('data-visible');
      return;
    }
    const pill = ensureReadingPill();
    const composer = Hakiaura.queryHost('composer');
    Hakiaura.measure(() => {
      if (!pill.isConnected) return;
      const rect = composer?.getBoundingClientRect?.();
      Hakiaura.mutate(() => {
        if (!pill.isConnected) return;
        if (rect && rect.width > 0) {
          pill.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
          pill.style.bottom = `${Math.max(16, Math.round(window.innerHeight - rect.top + 10))}px`;
        }
        pill.setAttribute('data-visible', '1');
      });
    });
  };

  const onUserScrollIntent = (ev) => {
    if (!readingLockEnabled || !activeScroller) return;
    if (ev.type === 'wheel' && ev.deltaY < 0) {
      lastUserScrollIntentAt = Date.now();
    } else if (ev.type === 'pointerdown') {
      lastUserScrollIntentAt = Date.now();
    } else if (ev.type === 'keydown' && (ev.key === 'PageUp' || ev.key === 'ArrowUp' || ev.key === 'Home')) {
      lastUserScrollIntentAt = Date.now();
    }
  };

  const onScrollerScroll = () => {
    if (!readingLockEnabled || !activeScroller || !activeScroller.isConnected) return;
    const isRunning = Boolean(Hakiaura.queryHost('cancelButton'));
    if (!isRunning) {
      if (readingLocked) {
        readingLocked = false;
        updateReadingPillVisibility(false);
      }
      return;
    }
    const now = Date.now();
    if (now - navEnteredAt < ENTRY_ANCHOR_GRACE_MS) return;

    const gap = getScrollGap(activeScroller);
    const recentUserIntent = now - lastUserScrollIntentAt < 450;

    if (!readingLocked) {
      if (recentUserIntent && gap > LOCK_DISTANCE_PX) {
        readingLocked = true;
        lockedScrollTop = activeScroller.scrollTop;
        updateReadingPillVisibility(true);
      }
    } else {
      if (recentUserIntent) {
        if (gap <= UNLOCK_DISTANCE_PX) {
          readingLocked = false;
          updateReadingPillVisibility(false);
        } else {
          lockedScrollTop = activeScroller.scrollTop;
        }
      } else if (gap <= UNLOCK_DISTANCE_PX && activeScroller.scrollTop > lockedScrollTop + 40) {
        // Host tried to force-snap back to bottom while user is reading above
        activeScroller.scrollTop = lockedScrollTop;
        updateReadingPillVisibility(true);
      }
    }
  };

  const detachScroller = () => {
    if (!activeScroller) return;
    activeScroller.removeEventListener('wheel', onUserScrollIntent);
    activeScroller.removeEventListener('pointerdown', onUserScrollIntent);
    activeScroller.removeEventListener('scroll', onScrollerScroll);
    activeScroller = null;
    readingLocked = false;
    updateReadingPillVisibility(false);
  };

  const syncReadingLock = () => {
    if (!readingLockEnabled) {
      detachScroller();
      return;
    }
    const convSig = `${location.pathname}|${location.hash}`;
    if (convSig !== lastConvSig) {
      lastConvSig = convSig;
      navEnteredAt = Date.now();
      readingLocked = false;
      updateReadingPillVisibility(false);
    }
    const scroller = Hakiaura.queryHost('conversationScroll');
    if (scroller !== activeScroller) {
      detachScroller();
      if (scroller) {
        activeScroller = scroller;
        activeScroller.addEventListener('wheel', onUserScrollIntent, { passive: true });
        activeScroller.addEventListener('pointerdown', onUserScrollIntent, { passive: true });
        activeScroller.addEventListener('scroll', onScrollerScroll, { passive: true });
      }
    }
    if (readingLocked && !Hakiaura.queryHost('cancelButton')) {
      readingLocked = false;
      updateReadingPillVisibility(false);
    }
  };

  // ── 2. Queued Message Recall-to-Edit ──────────────────────────────────────
  const insertTextIntoComposer = (text) => {
    const editor = Hakiaura.queryHost('editor');
    if (!editor || !text) return false;
    try {
      Hakiaura.allowEditorFocus?.();
      editor.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const pasteEvent = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      });
      editor.dispatchEvent(pasteEvent);
      // Lexical processes paste asynchronously and calls preventDefault() synchronously.
      // Only fall back to execCommand when the synthetic paste was not consumed.
      if (!pasteEvent.defaultPrevented && !String(editor.textContent || '').trim()) {
        document.execCommand?.('insertText', false, text);
      }
      return true;
    } catch {
      try {
        Hakiaura.allowEditorFocus?.();
        editor.focus();
        return Boolean(document.execCommand?.('insertText', false, text));
      } catch {
        return false;
      }
    }
  };

  const syncQueuedRecall = () => {
    const card = document.querySelector('[data-testid="queued-messages-card"]');
    if (!card) return;
    const rows = card.querySelectorAll('li, [role="listitem"], :scope > div > div');
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (!row || row.hasAttribute(QUEUED_EDIT_ATTR) || Hakiaura.isOwnNode(row)) continue;
      const cancelBtn = row.querySelector('button[aria-label*="cancel" i], button[aria-label*="remove" i], button[aria-label*="delete" i], button[title*="取消"], button[title*="删除"], button:last-of-type');
      if (!cancelBtn || row.querySelector('.hakiaura-queued-recall-btn')) continue;
      const textCandidate = String(row.textContent || '').trim();
      if (!textCandidate || textCandidate.length < 2) continue;

      row.setAttribute(QUEUED_EDIT_ATTR, '1');
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'hakiaura-queued-recall-btn';
      editBtn.setAttribute('data-hakiaura-own', '1');
      editBtn.title = t('readingFlow.recallQueued');
      editBtn.setAttribute('aria-label', t('readingFlow.recallQueued'));
      editBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>';
      editBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        // Extract text excluding button labels
        const clone = row.cloneNode(true);
        clone.querySelectorAll('button').forEach((b) => b.remove());
        const rawText = String(clone.textContent || '').trim();
        if (rawText) insertTextIntoComposer(rawText);
        cancelBtn.click();
      });
      cancelBtn.parentElement?.insertBefore(editBtn, cancelBtn);
    }
  };

  const countLines = (str) => {
    if (!str) return 1;
    let count = 1;
    let idx = str.indexOf('\n');
    while (idx !== -1) {
      count += 1;
      idx = str.indexOf('\n', idx + 1);
    }
    return count;
  };

  // ── 3. Long Code Block Collapse + Sticky Header + Anti-Jump Compensation ──
  const syncCodeBlockFolding = () => {
    if (!codeFoldEnabled) return;
    const isRunning = Boolean(Hakiaura.queryHost('cancelButton'));
    const responses = Array.from(document.querySelectorAll('[data-testid="agent-response"]'));
    const streamingLast = isRunning && responses.length > 0 ? responses[responses.length - 1] : null;

    for (let r = 0; r < responses.length; r += 1) {
      const resp = responses[r];
      if (resp === streamingLast) continue;
      const pres = resp.querySelectorAll(`pre:not([${CODE_BOUND_ATTR}])`);
      for (let i = 0; i < pres.length; i += 1) {
        const pre = pres[i];
        if (Hakiaura.isOwnNode(pre)) continue;
        const lineCount = countLines(pre.textContent || '');
        pre.setAttribute(CODE_BOUND_ATTR, '1');
        if (lineCount < CODE_FOLD_MIN_LINES) continue;

        const container = pre.closest('.rounded-md, .rounded-lg, .rounded-xl') || pre.parentElement;
        if (!container || container.querySelector(`.${CODE_BAR_CLASS}`)) continue;

        const bar = document.createElement('div');
        bar.className = CODE_BAR_CLASS;
        bar.setAttribute('data-hakiaura-own', '1');

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'hakiaura-code-fold-btn';
        toggleBtn.setAttribute('data-hakiaura-code-lines', String(lineCount));
        const setLabel = (collapsed) => {
          toggleBtn.textContent = t(collapsed ? 'readingFlow.expandCode' : 'readingFlow.collapseCode', { lines: lineCount });
        };
        setLabel(false);

        toggleBtn.addEventListener('click', () => {
          const isCollapsed = pre.getAttribute(CODE_COLLAPSED_ATTR) === '1';
          if (isCollapsed) {
            pre.removeAttribute(CODE_COLLAPSED_ATTR);
            setLabel(false);
            return;
          }
          const scroller = Hakiaura.queryHost('conversationScroll');
          Hakiaura.measure(() => {
            const cardTop = container.getBoundingClientRect().top;
            const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0;
            const offsetAbove = scroller && cardTop < scrollerTop ? scrollerTop - cardTop : 0;
            Hakiaura.mutate(() => {
              pre.setAttribute(CODE_COLLAPSED_ATTR, '1');
              setLabel(true);
              if (scroller && offsetAbove > 24) {
                scroller.scrollTop = Math.max(0, scroller.scrollTop - offsetAbove + 12);
              }
            });
          });
        });

        bar.appendChild(toggleBtn);
        pre.parentElement?.insertBefore(bar, pre);
      }
    }
  };

  // ── 4. Single-Tilde (~) Mis-strikethrough Guard ───────────────────────────
  const SINGLE_TILDE_PATTERNS = [
    /^\/[\w.\-/]+/,
    /^\d+(?:\.\d+)?\s*(?:ms|s|m|h|d|px|rem|em|%|KB|MB|GB|TB|Hz|kHz|MHz|GHz|fps|k|K|M|B)?\b/,
    /\s[~～\-–—至到]\s*\d/,
    /^\s+/,
    /\s+$/,
  ];

  const isAccidentalTildeDel = (del) => {
    if (!del || del.hasAttribute(TILDE_FIXED_ATTR)) return false;
    if (del.closest('pre, code, [contenteditable="true"]')) return false;
    const text = del.textContent || '';
    if (!text || text.length > 180) return false;
    for (let i = 0; i < SINGLE_TILDE_PATTERNS.length; i += 1) {
      if (SINGLE_TILDE_PATTERNS[i].test(text)) return true;
    }
    const nextText = del.nextSibling?.nodeType === 3 ? del.nextSibling.nodeValue || '' : '';
    if (/^\d/.test(nextText)) return true;
    return false;
  };

  const syncSingleTildeGuard = () => {
    if (!tildeGuardEnabled) return;
    const dels = document.querySelectorAll(
      `[data-testid="agent-response"] del:not([${TILDE_FIXED_ATTR}]), [data-testid="user-message"] del:not([${TILDE_FIXED_ATTR}])`,
    );
    for (let i = 0; i < dels.length; i += 1) {
      const del = dels[i];
      if (isAccidentalTildeDel(del)) {
        del.setAttribute(TILDE_FIXED_ATTR, '1');
      }
    }
  };

  document.addEventListener('keydown', onUserScrollIntent, { passive: true });

  const unsubLock = Hakiaura.onPrefChange(PREF_READING_LOCK, (v) => {
    readingLockEnabled = Boolean(v);
    syncReadingLock();
  });
  const unsubFold = Hakiaura.onPrefChange(PREF_CODE_FOLD, (v) => {
    codeFoldEnabled = Boolean(v);
    if (!codeFoldEnabled) {
      document.querySelectorAll(`.${CODE_BAR_CLASS}`).forEach((el) => el.remove());
      document.querySelectorAll(`[${CODE_COLLAPSED_ATTR}]`).forEach((el) => el.removeAttribute(CODE_COLLAPSED_ATTR));
      document.querySelectorAll(`[${CODE_BOUND_ATTR}]`).forEach((el) => el.removeAttribute(CODE_BOUND_ATTR));
    } else {
      syncCodeBlockFolding();
    }
  });
  const unsubTilde = Hakiaura.onPrefChange(PREF_TILDE_GUARD, (v) => {
    tildeGuardEnabled = Boolean(v);
    if (!tildeGuardEnabled) {
      document.querySelectorAll(`[${TILDE_FIXED_ATTR}]`).forEach((el) => el.removeAttribute(TILDE_FIXED_ATTR));
    } else {
      syncSingleTildeGuard();
    }
  });

  const refreshReadingFlowLocale = () => {
    if (readingPill) {
      readingPill.setAttribute('aria-label', t('readingFlow.scrollAria'));
      const lbl = readingPill.querySelector('.hakiaura-reading-pill-label');
      if (lbl) lbl.textContent = t('readingFlow.newOutput');
    }
    document.querySelectorAll('.hakiaura-queued-recall-btn').forEach((btn) => {
      btn.title = t('readingFlow.recallQueued');
      btn.setAttribute('aria-label', t('readingFlow.recallQueued'));
    });
    document.querySelectorAll('.hakiaura-code-fold-btn').forEach((btn) => {
      const lines = btn.getAttribute('data-hakiaura-code-lines');
      if (!lines) return;
      const bar = btn.closest(`.${CODE_BAR_CLASS}`);
      const pre = bar?.nextElementSibling;
      const collapsed = pre?.getAttribute(CODE_COLLAPSED_ATTR) === '1';
      btn.textContent = t(collapsed ? 'readingFlow.expandCode' : 'readingFlow.collapseCode', { lines });
    });
  };
  const unsubLocale = I18n?.onLocaleChange?.(refreshReadingFlowLocale) || null;

  Hakiaura.subscribeSync(() => {
    syncReadingLock();
    syncQueuedRecall();
    syncCodeBlockFolding();
    syncSingleTildeGuard();
  });

  Hakiaura.registerCleanup(() => {
    unsubLock();
    unsubFold();
    unsubTilde();
    unsubLocale?.();
    document.removeEventListener('keydown', onUserScrollIntent);
    detachScroller();
    if (readingPill) {
      readingPill.remove();
      readingPill = null;
    }
    document.querySelectorAll(`.${CODE_BAR_CLASS}`).forEach((el) => el.remove());
    document.querySelectorAll('.hakiaura-queued-recall-btn').forEach((el) => el.remove());
    document.querySelectorAll(`[${CODE_COLLAPSED_ATTR}]`).forEach((el) => el.removeAttribute(CODE_COLLAPSED_ATTR));
    document.querySelectorAll(`[${CODE_BOUND_ATTR}]`).forEach((el) => el.removeAttribute(CODE_BOUND_ATTR));
    document.querySelectorAll(`[${TILDE_FIXED_ATTR}]`).forEach((el) => el.removeAttribute(TILDE_FIXED_ATTR));
    document.querySelectorAll(`[${QUEUED_EDIT_ATTR}]`).forEach((el) => el.removeAttribute(QUEUED_EDIT_ATTR));
  });
})();
