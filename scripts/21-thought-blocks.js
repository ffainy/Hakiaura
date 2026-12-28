/*
 * Hakiaura Thought Block Auto-Expand & Scroll Card Styling
 * Decoupled from 20-smooth-caret.js for single-responsibility clarity.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const THOUGHT_TRIGGER_SEL = 'button[data-testid="thinking-collapsible-trigger"]';
  const THOUGHT_SCROLL_ATTR = 'data-hakiaura-thought-scroll';
  const THOUGHT_CARD_ATTR = 'data-hakiaura-thought-card';
  const THOUGHT_EXPAND_COOLDOWN_MS = 280;
  const THOUGHT_EXPAND_BATCH = 2;
  const THOUGHT_STAGGER_MS = 120;

  const thoughtUserCollapsed = new WeakSet();
  const thoughtExpandState = new WeakMap();
  const thoughtProgrammaticClicks = new WeakSet();
  const nearViewportThoughts = new WeakSet();
  const observedThoughtBtns = new Map();
  let thoughtRetryTimer = null;

  const isThinkingInProgress = (triggerBtn) => {
    const raw = String(triggerBtn?.textContent || '').trim();
    if (/^(?:Thinking\b|思考中|正在思考)/i.test(raw)) return true;
    return Boolean(triggerBtn?.querySelector?.('.shimmer-active, .animate-pulse, .animate-shimmer'));
  };

  const findAncestorToolGroupScroll = (el) => {
    let cur = el?.parentElement;
    for (let i = 0; i < 10 && cur; i += 1) {
      const prev = cur.previousElementSibling;
      if (
        prev &&
        prev.tagName === 'BUTTON' &&
        prev.getAttribute('data-testid') === 'tool-group-collapsible' &&
        cur.classList?.contains('overflow-y-auto')
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  };

  const ensureThoughtObserved = (triggerBtn) => {
    if (!triggerBtn || observedThoughtBtns.has(triggerBtn) || nearViewportThoughts.has(triggerBtn)) return;
    if (typeof Hakiaura.observeIntersection !== 'function') {
      nearViewportThoughts.add(triggerBtn);
      return;
    }
    const unsub = Hakiaura.observeIntersection(
      triggerBtn,
      (entry) => {
        if (Hakiaura.destroyed || !triggerBtn.isConnected) return;
        if (entry.isIntersecting) {
          nearViewportThoughts.add(triggerBtn);
          const off = observedThoughtBtns.get(triggerBtn);
          if (off) {
            try { off(); } catch {}
            observedThoughtBtns.delete(triggerBtn);
          }
          if (thoughtRetryTimer === null) {
            thoughtRetryTimer = setTimeout(() => {
              thoughtRetryTimer = null;
              if (!Hakiaura.destroyed) syncThoughtBlocks();
            }, 30);
          }
        }
      },
      { rootMargin: '320px 0px', threshold: 0 },
    );
    observedThoughtBtns.set(triggerBtn, unsub);
  };

  const syncThoughtBlocks = () => {
    if (Hakiaura.destroyed) return;
    for (const [btn, unsub] of observedThoughtBtns.entries()) {
      if (!btn.isConnected) {
        try { unsub(); } catch {}
        observedThoughtBtns.delete(btn);
      }
    }
    const triggers = document.querySelectorAll(THOUGHT_TRIGGER_SEL);
    const activeToolGroups = new Set();
    const now = Date.now();
    let expandedThisPass = 0;
    let needRetryMs = 0;

    for (const triggerBtn of triggers) {
      if (!triggerBtn || !triggerBtn.isConnected || Hakiaura.isOwnNode(triggerBtn)) continue;
      const parentEl = triggerBtn.parentElement;
      const expanded = triggerBtn.getAttribute('aria-expanded') === 'true';
      const thinking = isThinkingInProgress(triggerBtn);

      if (parentEl) {
        if (expanded) {
          if (parentEl.getAttribute(THOUGHT_CARD_ATTR) !== '1') parentEl.setAttribute(THOUGHT_CARD_ATTR, '1');
        } else if (parentEl.hasAttribute(THOUGHT_CARD_ATTR)) {
          parentEl.removeAttribute(THOUGHT_CARD_ATTR);
        }

        const scrollWrap = parentEl.querySelector(':scope > .overflow-y-auto');
        if (scrollWrap) {
          if (expanded && !thinking) {
            if (scrollWrap.getAttribute(THOUGHT_SCROLL_ATTR) !== 'full') {
              scrollWrap.setAttribute(THOUGHT_SCROLL_ATTR, 'full');
            }
          } else if (scrollWrap.hasAttribute(THOUGHT_SCROLL_ATTR)) {
            scrollWrap.removeAttribute(THOUGHT_SCROLL_ATTR);
          }
        }
      }

      if (expanded && !thinking) {
        const tgScroll = findAncestorToolGroupScroll(parentEl);
        if (tgScroll) activeToolGroups.add(tgScroll);
      }

      const st = thoughtExpandState.get(triggerBtn) || { attempts: 0, lastAt: 0, wasThinking: false };
      if (thinking) st.wasThinking = true;

      if (expanded) {
        thoughtExpandState.set(triggerBtn, st);
        continue;
      }
      if (thoughtUserCollapsed.has(triggerBtn)) {
        st.wasThinking = false;
        thoughtExpandState.set(triggerBtn, st);
        continue;
      }
      if (!thinking && !nearViewportThoughts.has(triggerBtn)) {
        ensureThoughtObserved(triggerBtn);
        thoughtExpandState.set(triggerBtn, st);
        continue;
      }
      if (st.wasThinking && !thinking) {
        st.attempts = 0;
        st.wasThinking = false;
      }
      if (st.attempts >= 2) {
        thoughtExpandState.set(triggerBtn, st);
        continue;
      }
      const sinceLast = now - st.lastAt;
      if (st.lastAt > 0 && sinceLast < THOUGHT_EXPAND_COOLDOWN_MS) {
        const wait = THOUGHT_EXPAND_COOLDOWN_MS - sinceLast + 30;
        needRetryMs = needRetryMs ? Math.min(needRetryMs, wait) : wait;
        thoughtExpandState.set(triggerBtn, st);
        continue;
      }
      if (expandedThisPass >= THOUGHT_EXPAND_BATCH) {
        needRetryMs = needRetryMs ? Math.min(needRetryMs, THOUGHT_STAGGER_MS) : THOUGHT_STAGGER_MS;
        break;
      }
      st.attempts += 1;
      st.lastAt = now;
      thoughtExpandState.set(triggerBtn, st);
      thoughtProgrammaticClicks.add(triggerBtn);
      try {
        triggerBtn.click();
      } finally {
        setTimeout(() => thoughtProgrammaticClicks.delete(triggerBtn), 0);
      }
      expandedThisPass += 1;
    }

    for (const tgScroll of activeToolGroups) {
      if (tgScroll.getAttribute(THOUGHT_SCROLL_ATTR) !== 'full') {
        tgScroll.setAttribute(THOUGHT_SCROLL_ATTR, 'full');
      }
    }
    document.querySelectorAll(`[${THOUGHT_SCROLL_ATTR}="full"]`).forEach((el) => {
      const prev = el.previousElementSibling;
      if (prev?.tagName === 'BUTTON' && prev.getAttribute('data-testid') === 'tool-group-collapsible') {
        if (!activeToolGroups.has(el)) el.removeAttribute(THOUGHT_SCROLL_ATTR);
      }
    });

    if (needRetryMs > 0 && thoughtRetryTimer === null) {
      thoughtRetryTimer = setTimeout(() => {
        thoughtRetryTimer = null;
        if (!Hakiaura.destroyed) syncThoughtBlocks();
      }, needRetryMs);
    }
  };

  const onThoughtClick = (ev) => {
    if (Hakiaura.destroyed) return;
    const triggerBtn = ev.target?.closest?.(THOUGHT_TRIGGER_SEL);
    if (!triggerBtn || Hakiaura.isOwnNode(triggerBtn)) return;
    if (thoughtProgrammaticClicks.has(triggerBtn)) return;
    const wasExpanded = triggerBtn.getAttribute('aria-expanded') === 'true';
    if (wasExpanded) thoughtUserCollapsed.add(triggerBtn);
    else thoughtUserCollapsed.delete(triggerBtn);
  };

  document.addEventListener('selectionchange', onSelectionChange);
  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  document.addEventListener('input', onInput, true);

  document.addEventListener('click', onThoughtClick, true);
  Hakiaura.subscribeSync(syncThoughtBlocks);

  Hakiaura.registerCleanup(() => {
    for (const unsub of observedThoughtBtns.values()) { try { unsub(); } catch {} }
    observedThoughtBtns.clear();
    if (thoughtRetryTimer !== null) { clearTimeout(thoughtRetryTimer); thoughtRetryTimer = null; }
    document.removeEventListener('click', onThoughtClick, true);
    document.querySelectorAll(`[${THOUGHT_SCROLL_ATTR}]`).forEach((el) => el.removeAttribute(THOUGHT_SCROLL_ATTR));
    document.querySelectorAll(`[${THOUGHT_CARD_ATTR}]`).forEach((el) => el.removeAttribute(THOUGHT_CARD_ATTR));
  });
})();
