(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_KEY = 'streamInk';
  const STYLE_ID = 'hakiaura-stream-ink-style';
  const BUCKET_NAMES = [
    'hakiaura-ink-0',
    'hakiaura-ink-1',
    'hakiaura-ink-2',
    'hakiaura-ink-3',
    'hakiaura-ink-4',
  ];
  const BUCKET_ALPHAS = [0.24, 0.46, 0.68, 0.85, 0.94];
  const STEP_MS = 60;
  const MAX_ACTIVE_RANGES = 48;

  const hasApi = () =>
    typeof CSS !== 'undefined' &&
    CSS.highlights &&
    typeof Highlight === 'function' &&
    typeof Range === 'function';

  const reducedMql =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  let isMotionReduced = Boolean(reducedMql?.matches);
  const onReducedMotionChange = (ev) => {
    isMotionReduced = Boolean(ev.matches);
    if (isMotionReduced) {
      stopStreamObserver();
      clearHighlights();
      removeHighlightStyle();
    }
  };
  try { reducedMql?.addEventListener?.('change', onReducedMotionChange); } catch {}
  const motionReduced = () => isMotionReduced;

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let active = false;
  let streamObserver = null;
  let observedRoot = null;
  let tickTimer = null;
  let flushRaf = 0;
  let buckets = BUCKET_NAMES.map(() => []);
  const textLens = new WeakMap();

  // Global ::highlight() rules make Blink evaluate highlight pseudo styles on
  // every style recalculation across the whole document. Keep them out of the
  // always-on CSS bundle and inject them only while stream ink is on screen.
  const ensureHighlightStyle = () => {
    if (Hakiaura.destroyed) return;
    let style = document.getElementById(STYLE_ID);
    if (style) return style;
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.setAttribute('data-hakiaura-own', '1');
    style.textContent = BUCKET_NAMES.map(
      (name, i) => `::highlight(${name}) { color: rgba(var(--hakiaura-fg-rgb), ${BUCKET_ALPHAS[i]}); }`,
    ).join('\n');
    (document.head || document.documentElement).appendChild(style);
    return style;
  };

  const removeHighlightStyle = () => {
    const style = document.getElementById(STYLE_ID);
    if (style) style.remove();
  };

  const clearHighlights = () => {
    buckets = BUCKET_NAMES.map(() => []);
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (flushRaf) {
      cancelAnimationFrame(flushRaf);
      flushRaf = 0;
    }
    removeHighlightStyle();
    if (!hasApi()) return;
    for (let i = 0; i < BUCKET_NAMES.length; i += 1) {
      try {
        CSS.highlights.delete(BUCKET_NAMES[i]);
      } catch {}
    }
  };

  const flushHighlightsToCss = () => {
    if (flushRaf) {
      cancelAnimationFrame(flushRaf);
      flushRaf = 0;
    }
    if (!hasApi()) return;
    let total = 0;
    for (let i = 0; i < buckets.length; i += 1) total += buckets[i].length;
    if (total > 0) ensureHighlightStyle();
    for (let i = 0; i < BUCKET_NAMES.length; i += 1) {
      const list = buckets[i];
      if (list.length === 0) {
        try { CSS.highlights.delete(BUCKET_NAMES[i]); } catch {}
      } else {
        try {
          CSS.highlights.set(BUCKET_NAMES[i], new Highlight(...list));
        } catch {}
      }
    }
    if (total === 0) {
      if (tickTimer !== null) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
      removeHighlightStyle();
    }
  };

  // A streaming response fires many characterData mutation batches per frame.
  // Rebuilding all five CSS.highlights registrations for each batch is wasted
  // work: coalesce mutation-driven flushes into one per animation frame.
  const scheduleFlush = () => {
    if (flushRaf) return;
    flushRaf = requestAnimationFrame(() => {
      flushRaf = 0;
      if (Hakiaura.destroyed || !enabled || Hakiaura.isWindowSleeping()) return;
      flushHighlightsToCss();
    });
  };

  const advanceBuckets = () => {
    if (Hakiaura.destroyed || !enabled || Hakiaura.isWindowSleeping()) {
      clearHighlights();
      return;
    }
    // Shift: bucket 4 drops off (fully opaque), 3 -> 4, ..., 0 -> 1, fresh [] at 0
    for (let i = BUCKET_NAMES.length - 1; i >= 1; i -= 1) {
      buckets[i] = buckets[i - 1].filter((r) => r.startContainer?.isConnected);
    }
    buckets[0] = [];
    flushHighlightsToCss();
  };

  const ensureTicker = () => {
    if (tickTimer !== null) return;
    tickTimer = setInterval(advanceBuckets, STEP_MS);
  };

  const countActiveRanges = () => {
    let n = 0;
    for (let i = 0; i < buckets.length; i += 1) n += buckets[i].length;
    return n;
  };

  const isEligibleTextNode = (node) => {
    if (!node || node.nodeType !== 3 || !node.isConnected) return false;
    const parent = node.parentElement;
    if (!parent || Hakiaura.isOwnNode(parent)) return false;
    if (parent.closest('pre, code, button, style, script, textarea, input, [contenteditable="true"]')) {
      return false;
    }
    return Boolean(parent.closest('[data-testid="agent-response"]'));
  };

  const pushTextDelta = (textNode) => {
    if (!isEligibleTextNode(textNode)) return;
    const len = textNode.nodeValue ? textNode.nodeValue.length : 0;
    if (len <= 0) return;
    const prev = textLens.get(textNode);
    textLens.set(textNode, len);
    const start = typeof prev === 'number' ? prev : 0;
    if (len <= start) return;
    if (countActiveRanges() >= MAX_ACTIVE_RANGES) {
      // Drop oldest from the tail bucket to stay within budget
      for (let i = buckets.length - 1; i >= 0; i -= 1) {
        if (buckets[i].length > 0) {
          buckets[i].shift();
          break;
        }
      }
    }
    try {
      const range = document.createRange();
      range.setStart(textNode, start);
      range.setEnd(textNode, len);
      buckets[0].push(range);
      ensureTicker();
      scheduleFlush();
    } catch {}
  };

  const seedExistingTextLengths = (root) => {
    if (!root) return;
    const responses = root.querySelectorAll('[data-testid="agent-response"]');
    if (responses.length === 0) return;
    const target = responses[responses.length - 1];
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
    let cur;
    while ((cur = walker.nextNode())) {
      textLens.set(cur, cur.nodeValue ? cur.nodeValue.length : 0);
    }
  };

  const stopStreamObserver = () => {
    if (streamObserver) {
      try { streamObserver.disconnect(); } catch {}
      streamObserver = null;
    }
    observedRoot = null;
    active = false;
  };

  const startStreamObserver = (root) => {
    if (!root || (active && observedRoot === root)) return;
    stopStreamObserver();
    seedExistingTextLengths(root);
    observedRoot = root;
    active = true;
    streamObserver = new MutationObserver((mutations) => {
      if (Hakiaura.destroyed || !enabled || motionReduced() || Hakiaura.isWindowSleeping()) return;
      for (let i = 0; i < mutations.length; i += 1) {
        const m = mutations[i];
        if (m.type === 'characterData') {
          pushTextDelta(m.target);
        } else if (m.type === 'childList' && m.addedNodes.length > 0) {
          for (let j = 0; j < m.addedNodes.length; j += 1) {
            const added = m.addedNodes[j];
            if (added.nodeType === 3) {
              pushTextDelta(added);
            } else if (added.nodeType === 1 && !Hakiaura.isOwnNode(added)) {
              const walker = document.createTreeWalker(added, NodeFilter.SHOW_TEXT);
              let cur;
              while ((cur = walker.nextNode())) {
                pushTextDelta(cur);
              }
            }
          }
        }
      }
    });
    streamObserver.observe(root, { childList: true, characterData: true, subtree: true });
  };

  const syncStreamInk = () => {
    if (Hakiaura.destroyed) return;
    if (!enabled || !hasApi() || motionReduced() || Hakiaura.isWindowSleeping()) {
      stopStreamObserver();
      clearHighlights();
      return;
    }
    const isRunning = Boolean(Hakiaura.queryHost('cancelButton'));
    if (!isRunning) {
      stopStreamObserver();
      return;
    }
    const root =
      Hakiaura.queryHost('conversationScroll') ||
      document.querySelector('[data-main-content-body]') ||
      document.body;
    if (root) startStreamObserver(root);
  };

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (val) => {
    enabled = Boolean(val);
    syncStreamInk();
  });

  const unsubSleep = Hakiaura.onSleepChange((sleeping) => {
    if (sleeping) {
      stopStreamObserver();
      clearHighlights();
    } else {
      syncStreamInk();
    }
  });

  Hakiaura.subscribeSync(syncStreamInk);
  Hakiaura.registerCleanup(() => {
    try { reducedMql?.removeEventListener?.('change', onReducedMotionChange); } catch {}
    unsubPref();
    unsubSleep();
    stopStreamObserver();
    clearHighlights();
  });
})();
