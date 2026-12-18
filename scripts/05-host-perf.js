(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const OFFSCREEN_ATTR = 'data-hakiaura-offscreen';
  const DECODED_ATTR = 'data-hakiaura-async-img';
  const REINDEX_PREF = 'perfTailwindReindex';
  const FREEZE_PREF = 'perfOffscreenFreeze';

  // ── 1. Tailwind `&:is(:where(.group...) *)` Dynamic Re-indexing ───────────
  // Rewrites Blink-unindexable `&:is(:where(.group...) *)` rules into
  // `:where(.group...) &` while preserving specificity (0 for :where) and cascade order.
  const processedSheets = new WeakSet();
  const SIMPLE_GROUP_RE = /^:where\(\s*([.a-zA-Z0-9_\\/:[\]="\-]+)\s*\)\s+\*$/;

  const rewriteGroupIsSelector = (selectorText) => {
    if (!selectorText || !selectorText.includes(':is(:where(') || !selectorText.includes(' *)')) {
      return null;
    }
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
    const match = inner.match(SIMPLE_GROUP_RE);
    if (!match) return null;
    const groupCompound = match[1];
    if (!groupCompound.startsWith('.group')) return null;
    return `:where(${groupCompound}) &`;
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
  const observedTurns = new Map();
  let offscreenEnabled = Hakiaura.getPref(FREEZE_PREF, true);

  const isActiveTurn = (el) => Boolean(
    el.querySelector?.('[data-testid="input-cancel-button"], [data-testid="thinking-collapsible-trigger"] .shimmer-active'),
  );

  const unobserveAllTurns = () => {
    for (const [el, unsub] of observedTurns.entries()) {
      try { unsub(); } catch {}
      if (el.isConnected) el.removeAttribute(OFFSCREEN_ATTR);
    }
    observedTurns.clear();
  };

  const syncOffscreenTurns = () => {
    if (Hakiaura.destroyed) return;
    if (!offscreenEnabled) {
      if (observedTurns.size > 0) unobserveAllTurns();
      return;
    }

    const turns = Array.from(
      document.querySelectorAll('[data-testid="agent-response"], [data-testid="user-message"]'),
    );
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
      if (exemptSet.has(turn) || isActiveTurn(turn)) {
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
