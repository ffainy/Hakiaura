(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const OFFSCREEN_ATTR = 'data-hakiaura-offscreen';
  const DECODED_ATTR = 'data-hakiaura-async-img';
  const REINDEX_PREF = 'perfTailwindReindex';
  const FREEZE_PREF = 'perfOffscreenFreeze';

  // ── 1. Tailwind `&:is(:where(.group...) *)` / `peer ... ~ *` Re-indexing ──
  // Rewrites Blink-unindexable `&:is(:where(.group...) ... *)` and
  // `&:is(:where(.peer...) ... ~ *)` rules into `:where(...) &` / `~ &`
  // while preserving specificity (0 for :where) and cascade order.
  const processedSheets = new WeakSet();

  const rewriteGroupIsSelector = (selectorText) => {
    if (!selectorText || !selectorText.includes(':is(:where(')) return null;
    if (!selectorText.includes(' *)') && !selectorText.includes(' ~ *)')) return null;
    // Only touch simple single-selector nested rules without top-level commas
    if (selectorText.includes(',')) return null;
    const prefix = '&:is(';
    if (!selectorText.startsWith(prefix) || !selectorText.endsWith(')')) return null;

    // Verify balanced parens inside &:is(...)
    let depth = 0;
    for (let i = prefix.length - 1; i < selectorText.length; i += 1) {
      const ch = selectorText[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0 && i !== selectorText.length - 1) return null;
      }
    }
    if (depth !== 0) return null;

    const inner = selectorText.slice(prefix.length, -1).trim();
    if (!inner.startsWith(':where(.group') && !inner.startsWith(':where(.peer')) return null;

    if (inner.endsWith(' ~ *')) {
      const head = inner.slice(0, -4).trim();
      if (!head) return null;
      return `${head} ~ &`;
    }
    if (inner.endsWith(' *')) {
      const head = inner.slice(0, -2).trim();
      if (!head) return null;
      return `${head} &`;
    }
    return null;
  };

  const walkRuleList = (rules) => {
    if (!rules || !rules.length) return 0;
    let rewritten = 0;
    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i];
      if (!rule) continue;
      if (typeof rule.selectorText === 'string') {
        const next = rewriteGroupIsSelector(rule.selectorText.trim());
        if (next) {
          try {
            rule.selectorText = next;
            rewritten += 1;
          } catch {}
        }
      }
      if (rule.cssRules && rule.cssRules.length > 0) {
        rewritten += walkRuleList(rule.cssRules);
      }
    }
    return rewritten;
  };

  const reindexHostStylesheets = () => {
    if (Hakiaura.destroyed || !Hakiaura.getPref(REINDEX_PREF, true)) return;
    const sheets = document.styleSheets;
    if (!sheets) return;
    for (let i = 0; i < sheets.length; i += 1) {
      const sheet = sheets[i];
      if (!sheet || processedSheets.has(sheet)) continue;
      const ownerId = sheet.ownerNode?.id || '';
      if (ownerId.startsWith('hakiaura-')) {
        processedSheets.add(sheet);
        continue;
      }
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        processedSheets.add(sheet);
        continue;
      }
      processedSheets.add(sheet);
      if (rules && rules.length > 0) {
        walkRuleList(rules);
      }
    }
  };

  // ── 2. Offscreen Historical Turn Animation Freeze ─────────────────────────
  const TURN_SEL = '[data-testid="agent-response"], [data-testid="user-message"]';
  const ACTIVE_MARKER_SEL = '[data-testid="input-cancel-button"], [data-testid="thinking-collapsible-trigger"] .shimmer-active';
  const observedTurns = new Map();
  let offscreenEnabled = Hakiaura.getPref(FREEZE_PREF, true);
  let lastTurns = [];
  let lastActiveTurns = new Set();
  let lastTurnsValid = false;

  const isActiveTurn = (el) => Boolean(el.querySelector?.(ACTIVE_MARKER_SEL));

  const collectActiveTurns = () => {
    const active = new Set();
    const markers = document.querySelectorAll(ACTIVE_MARKER_SEL);
    for (let i = 0; i < markers.length; i += 1) {
      const turn = markers[i].closest?.(TURN_SEL);
      if (turn) active.add(turn);
    }
    return active;
  };

  const unobserveAllTurns = () => {
    for (const [el, unsub] of observedTurns.entries()) {
      try { unsub(); } catch {}
      if (el.isConnected) el.removeAttribute(OFFSCREEN_ATTR);
    }
    observedTurns.clear();
    lastTurns = [];
    lastActiveTurns = new Set();
    lastTurnsValid = false;
  };

  const sameTurns = (a, b) => {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  };

  const sameSet = (a, b) => {
    if (a.size !== b.size) return false;
    for (const item of a) {
      if (!b.has(item)) return false;
    }
    return true;
  };

  const syncOffscreenTurns = () => {
    if (Hakiaura.destroyed) return;
    if (!offscreenEnabled) {
      if (observedTurns.size > 0 || lastTurnsValid) unobserveAllTurns();
      return;
    }

    const turns = Array.from(document.querySelectorAll(TURN_SEL));
    const activeTurns = collectActiveTurns();
    // Skip the reconcile pass only when both the turn list and the active-turn
    // set (which can toggle on non-tail turns in multi-pane layouts) are unchanged.
    if (lastTurnsValid && sameTurns(lastTurns, turns) && sameSet(lastActiveTurns, activeTurns)) return;
    const liveSet = new Set(turns);
    const exemptStart = Math.max(0, turns.length - 2);
    const exemptSet = new Set(turns.slice(exemptStart));

    for (const [el, unsub] of observedTurns.entries()) {
      if (!liveSet.has(el) || !el.isConnected) {
        try { unsub(); } catch {}
        observedTurns.delete(el);
      }
    }

    for (let i = 0; i < turns.length; i += 1) {
      const turn = turns[i];
      if (Hakiaura.isOwnNode(turn)) continue;
      if (exemptSet.has(turn) || activeTurns.has(turn)) {
        if (turn.hasAttribute(OFFSCREEN_ATTR)) turn.removeAttribute(OFFSCREEN_ATTR);
        if (observedTurns.has(turn)) {
          try { observedTurns.get(turn)(); } catch {}
          observedTurns.delete(turn);
        }
        continue;
      }
      if (!observedTurns.has(turn)) {
        const unsub = Hakiaura.observeIntersection(
          turn,
          (entry) => {
            if (!offscreenEnabled || Hakiaura.destroyed) return;
            if (entry.isIntersecting || isActiveTurn(turn)) {
              if (turn.hasAttribute(OFFSCREEN_ATTR)) turn.removeAttribute(OFFSCREEN_ATTR);
            } else if (turn.getAttribute(OFFSCREEN_ATTR) !== '1') {
              turn.setAttribute(OFFSCREEN_ATTR, '1');
            }
          },
          { rootMargin: '240px 0px', threshold: 0 },
        );
        observedTurns.set(turn, unsub);
      }
    }
    lastTurns = turns;
    lastActiveTurns = activeTurns;
    lastTurnsValid = true;
  };

  // ── 3. Async Decoding for Static Host Conversation Images ─────────────────
  const syncHostImages = () => {
    if (Hakiaura.destroyed) return;
    const imgs = document.querySelectorAll(
      `[data-testid="agent-response"] img:not([${DECODED_ATTR}]), [data-testid="user-message"] img:not([${DECODED_ATTR}])`,
    );
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      if (Hakiaura.isOwnNode(img)) continue;
      img.setAttribute(DECODED_ATTR, '1');
      const src = String(img.getAttribute('src') || '');
      if (/\.gif(?:[?#]|$)/i.test(src) || /^data:image\/gif/i.test(src)) continue;
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if ((w > 0 && w < 48) && (h > 0 && h < 48)) continue;
      if (img.decoding !== 'async') img.decoding = 'async';
    }
  };

  const unsubFreezePref = Hakiaura.onPrefChange(FREEZE_PREF, (val) => {
    offscreenEnabled = Boolean(val);
    syncOffscreenTurns();
  });

  const unsubReindexPref = Hakiaura.onPrefChange(REINDEX_PREF, (val) => {
    if (val) reindexHostStylesheets();
  });

  Hakiaura.subscribeSync(() => {
    reindexHostStylesheets();
    syncOffscreenTurns();
    syncHostImages();
  });

  Hakiaura.registerCleanup(() => {
    unsubFreezePref();
    unsubReindexPref();
    unobserveAllTurns();
    document.querySelectorAll(`[${OFFSCREEN_ATTR}]`).forEach((el) => el.removeAttribute(OFFSCREEN_ATTR));
    document.querySelectorAll(`[${DECODED_ATTR}]`).forEach((el) => el.removeAttribute(DECODED_ATTR));
  });
})();
