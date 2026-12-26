(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const CARET_CLASS = 'hakiaura-smooth-caret';
  const CARET_HOST_ATTR = 'data-hakiaura-caret-host';
  const CARET_EDITOR_ATTR = 'data-hakiaura-smooth-caret';
  const CARET_VISIBLE_ATTR = 'data-hakiaura-caret-visible';
  const CARET_TYPING_ATTR = 'data-hakiaura-caret-typing';

  const THOUGHT_TRIGGER_SEL = 'button[data-testid="thinking-collapsible-trigger"]';
  const THOUGHT_SCROLL_ATTR = 'data-hakiaura-thought-scroll';
  const THOUGHT_CARD_ATTR = 'data-hakiaura-thought-card';
  const THOUGHT_EXPAND_COOLDOWN_MS = 280;
  const THOUGHT_EXPAND_BATCH = 2;
  const THOUGHT_STAGGER_MS = 120;

  const caretPrevState = new WeakMap();
  const thoughtUserCollapsed = new WeakSet();
  const thoughtExpandState = new WeakMap();
  const thoughtProgrammaticClicks = new WeakSet();
  const nearViewportThoughts = new WeakSet();
  const observedThoughtBtns = new Map();

  let caretRaf = 0;
  let caretTypingTimer = null;
  let pendingCaretTyping = false;
  let thoughtRetryTimer = null;

  const DECORATOR_SEL = '[data-lexical-decorator], [contenteditable="false"]';
  const isBlockTag = (n) => /^(P|DIV|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|TABLE)$/.test(String(n?.nodeName || ''));
  const isZeroWidthText = (n) => Boolean(n && n.nodeType === 3 && String(n.textContent || '').replace(/[\u200b\ufeff]/g, '') === '');
  const isDecoratorChip = (n) => {
    if (!n || n.nodeType !== 1 || n.nodeName === 'BR') return false;
    if (n.hasAttribute?.('data-lexical-decorator')) return true;
    if (n.getAttribute?.('contenteditable') === 'false') return true;
    return !isBlockTag(n) && Boolean(n.querySelector?.(DECORATOR_SEL));
  };

  const parseCssPx = (val, fallback = 0) => {
    const n = parseFloat(val);
    return Number.isFinite(n) ? n : fallback;
  };

  const isPlainEmptyEditor = (ed) => {
    if (String(ed.textContent || '').replace(/[\u200b\ufeff]/g, '').length > 0) return false;
    if (ed.querySelector?.(DECORATOR_SEL)) return false;
    if (ed.querySelector?.('ul, ol, li, blockquote, pre, table, img, svg, hr')) return false;
    const blocks = ed.querySelectorAll?.('p, div, h1, h2, h3, h4, h5, h6');
    if (blocks && blocks.length > 1) return false;
    return true;
  };

  const isStartAlignedLtr = (cs) => {
    if (!cs) return true;
    if (cs.direction === 'rtl') return false;
    const align = cs.textAlign;
    return align !== 'center' && align !== 'right' && align !== 'end';
  };

  const measureEditorCaretBox = (ed) => {
    if (!ed) return null;
    const edRect = ed.getBoundingClientRect();
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(ed) : null;
    const padL = parseCssPx(cs?.paddingLeft, 0);
    const padR = parseCssPx(cs?.paddingRight, 0);
    const padT = parseCssPx(cs?.paddingTop, 0);
    const fontSize = parseCssPx(cs?.fontSize, 14) || 14;
    const lineH = parseCssPx(cs?.lineHeight, fontSize * 1.5) || fontSize * 1.5 || 22;
    const estGlyphH = Math.max(16, Math.min(24, Math.round(fontSize * 1.28)));
    const defaultH = Math.max(16, Math.min(28, lineH));
    const estEmptyTopOffset = padT + Math.max(0, Math.round((defaultH - estGlyphH) / 2));

    const checkScrollBounds = (box) => {
      if (!box || !box.collapsed) return box;
      if ((ed.scrollHeight || 0) > (ed.clientHeight || 0) + 2 && edRect.height > 0) {
        if (box.top < edRect.top - 4 || box.top + box.height > edRect.bottom + 6) {
          return { collapsed: false };
        }
      }
      if (edRect.width > 0 && Number.isFinite(box.left)) {
        const minLeft = edRect.left + padL - 2;
        const maxLeft = Math.max(edRect.left + padL, edRect.right - padR - 2);
        const left = Math.min(Math.max(box.left, minLeft), maxLeft);
        if (left !== box.left) return { ...box, left };
      }
      return box;
    };

    const anchorAfterChip = (chip) => {
      if (!chip || typeof chip.getBoundingClientRect !== 'function') return null;
      const crs = chip.getClientRects?.();
      const rect = crs && crs.length > 0 ? crs[crs.length - 1] : chip.getBoundingClientRect();
      if (!rect || !(rect.height > 0) || !(rect.right > 0 || rect.top > 0)) return null;
      const h = Math.min(estGlyphH, rect.height);
      return { collapsed: true, left: rect.right, top: rect.top + Math.max(0, (rect.height - h) / 2), height: h };
    };

    const findChipBefore = (node) => {
      let cur = node;
      for (let depth = 0; cur && cur !== ed && depth < 4; depth += 1) {
        let prev = cur.previousSibling;
        while (prev && isZeroWidthText(prev)) prev = prev.previousSibling;
        if (prev) return isDecoratorChip(prev) ? prev : null;
        const parent = cur.parentNode;
        if (!parent || parent === ed || isBlockTag(parent)) return null;
        cur = parent;
      }
      return null;
    };

    const measurePlainEmptyBox = () => {
      const firstBlock = ed.firstElementChild;
      if (firstBlock && isBlockTag(firstBlock) && typeof firstBlock.getBoundingClientRect === 'function') {
        const blockRect = firstBlock.getBoundingClientRect();
        const blockCs = typeof getComputedStyle === 'function' ? getComputedStyle(firstBlock) : null;
        if (blockRect && blockRect.width > 0 && isStartAlignedLtr(blockCs)) {
          const left = blockRect.left + parseCssPx(blockCs?.paddingLeft, 0);
          const br = firstBlock.querySelector?.('br');
          const brRect = br && typeof br.getBoundingClientRect === 'function' ? br.getBoundingClientRect() : null;
          if (brRect && brRect.height > 0 && brRect.height < 36 && (brRect.left > 0 || brRect.top > 0)) {
            return checkScrollBounds({ collapsed: true, left, top: brRect.top, height: brRect.height });
          }
          const h = Math.min(estGlyphH, blockRect.height || estGlyphH);
          const top = blockRect.top + Math.max(0, (blockRect.height - h) / 2);
          return checkScrollBounds({ collapsed: true, left, top, height: h });
        }
      }
      return checkScrollBounds({
        collapsed: true,
        left: edRect.left + padL,
        top: edRect.top + estEmptyTopOffset,
        height: estGlyphH,
      });
    };

    const sel = document.getSelection?.();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      return { collapsed: false };
    }

    // For a truly empty single-line LTR editor, anchor directly to the empty
    // block's content-box start instead of trusting stale caches or transient
    // collapsed-range / <br> horizontal rects.
    if (isPlainEmptyEditor(ed) && isStartAlignedLtr(cs)) {
      return measurePlainEmptyBox();
    }

    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (ed.contains?.(range.startContainer)) {
        const rects = range.getClientRects?.() || [];
        const r0 = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect?.();
        const sc = range.startContainer;
        const so = range.startOffset;
        const chipBeforeEl = sc && sc.nodeType === 1 && so > 0 && isDecoratorChip(sc.childNodes?.[so - 1])
          ? sc.childNodes[so - 1]
          : null;

        if (r0 && r0.height > 0 && (r0.left > 0 || r0.top > 0)) {
          if (chipBeforeEl) {
            const chipBox = anchorAfterChip(chipBeforeEl);
            if (chipBox && r0.left < chipBox.left - 2 && r0.top < chipBox.top + chipBox.height && r0.top + r0.height > chipBox.top) {
              return checkScrollBounds(chipBox);
            }
          }
          return checkScrollBounds({ collapsed: true, left: r0.left, top: r0.top, height: r0.height });
        }

        if (sc && sc.nodeType === 3) {
          const chip = findChipBefore(sc);
          const chipBox = chip ? anchorAfterChip(chip) : null;
          if (chipBox) return checkScrollBounds(chipBox);
        }
        if (sc?.nodeName === 'BR' && typeof sc.getBoundingClientRect === 'function') {
          const brRect = sc.getBoundingClientRect();
          if (brRect && brRect.height > 0 && (brRect.left > 0 || brRect.top > 0)) {
            return checkScrollBounds({ collapsed: true, left: brRect.left, top: brRect.top, height: brRect.height });
          }
        }
        if (sc && sc.nodeType === 1) {
          const childAt = sc.childNodes?.[so];
          if (childAt?.nodeName === 'BR' && typeof childAt.getBoundingClientRect === 'function') {
            const brRect = childAt.getBoundingClientRect();
            if (brRect && brRect.height > 0 && (brRect.left > 0 || brRect.top > 0)) {
              let lineLeft = brRect.left;
              if (so === 0 && sc.childNodes.length === 1 && sc !== ed && isBlockTag(sc)) {
                const scRect = sc.getBoundingClientRect?.();
                const scCs = typeof getComputedStyle === 'function' ? getComputedStyle(sc) : null;
                if (scRect && scRect.left > 0 && isStartAlignedLtr(scCs)) {
                  lineLeft = scRect.left + parseCssPx(scCs?.paddingLeft, 0);
                }
              }
              return checkScrollBounds({ collapsed: true, left: lineLeft, top: brRect.top, height: brRect.height });
            }
          }
          const childPrev = so > 0 ? sc.childNodes?.[so - 1] : null;
          if (childPrev?.nodeName === 'BR' && typeof childPrev.getBoundingClientRect === 'function') {
            const brRect = childPrev.getBoundingClientRect();
            if (brRect && brRect.height > 0 && (brRect.left > 0 || brRect.top > 0)) {
              const isManagedEmptyLine = Boolean(childPrev.hasAttribute?.('data-lexical-managed-linebreak')) || sc.childNodes.length === 1;
              const scRect = sc.getBoundingClientRect?.();
              const scCs = sc !== ed && typeof getComputedStyle === 'function' ? getComputedStyle(sc) : null;
              const lineLeft = scRect && scRect.left > 0
                ? scRect.left + parseCssPx(scCs?.paddingLeft, 0)
                : brRect.left;
              const lineTop = isManagedEmptyLine ? brRect.top : brRect.bottom;
              return checkScrollBounds({ collapsed: true, left: lineLeft, top: lineTop, height: brRect.height });
            }
          }
          if (chipBeforeEl) {
            const chipBox = anchorAfterChip(chipBeforeEl);
            if (chipBox) return checkScrollBounds(chipBox);
          }
          if (sc !== ed && typeof sc.getBoundingClientRect === 'function') {
            const scRect = sc.getBoundingClientRect();
            if (scRect && (scRect.left > 0 || scRect.top > 0)) {
              const scCs = typeof getComputedStyle === 'function' ? getComputedStyle(sc) : null;
              return checkScrollBounds({
                collapsed: true,
                left: scRect.left + parseCssPx(scCs?.paddingLeft, 0),
                top: scRect.top,
                height: Math.min(estGlyphH, scRect.height || estGlyphH),
              });
            }
          }
        }
      }
    }

    if (String(ed.textContent || '').replace(/[\u200b\ufeff]/g, '').length > 0 || ed.querySelector?.(DECORATOR_SEL)) {
      return { collapsed: false };
    }

    return measurePlainEmptyBox();
  };

  const snapDevicePx = (v) => {
    const dpr = window.devicePixelRatio || 1;
    return Math.round(v * dpr) / dpr;
  };

  const syncSmoothCaret = (isTypingEvent = false) => {
    if (Hakiaura.destroyed) return;
    const editors = document.querySelectorAll('[data-testid="agent-input-box"] [contenteditable="true"]');
    const activeEl = document.activeElement;
    const measurements = [];

    // Phase 1: Pure DOM reads (measure)
    for (const ed of editors) {
      const host = ed.parentElement;
      if (!host) continue;
      const isFocused = activeEl === ed || (activeEl && ed.contains?.(activeEl));
      if (!isFocused) {
        measurements.push({ ed, host, focused: false });
        continue;
      }
      const measured = measureEditorCaretBox(ed);
      if (!measured || !measured.collapsed) {
        measurements.push({ ed, host, focused: true, visible: false });
        continue;
      }
      const hostRect = host.getBoundingClientRect();
      const x = snapDevicePx(measured.left - hostRect.left - (host.clientLeft || 0) + (host.scrollLeft || 0));
      const y = snapDevicePx(measured.top - hostRect.top - (host.clientTop || 0) + (host.scrollTop || 0));
      const h = Math.max(15, snapDevicePx(measured.height || 18));
      const cleanText = (ed.textContent || '').replace(/\u200b/g, '');
      const isNowEmpty =
        cleanText.length === 0 &&
        ed.querySelectorAll('p, div').length <= 1 &&
        !ed.querySelector(DECORATOR_SEL);
      measurements.push({ ed, host, focused: true, visible: true, x, y, h, isNowEmpty });
    }

    // Phase 2: Pure DOM writes (mutate) — zero forced synchronous reflow
    for (let i = 0; i < measurements.length; i += 1) {
      const item = measurements[i];
      const { ed, host } = item;
      if (host.getAttribute(CARET_HOST_ATTR) !== '1') {
        host.setAttribute(CARET_HOST_ATTR, '1');
      }
      let caret = host.querySelector(`.${CARET_CLASS}`);
      if (!caret) {
        caret = document.createElement('div');
        caret.className = CARET_CLASS;
        caret.setAttribute('aria-hidden', 'true');
        host.appendChild(caret);
      }

      if (!item.focused || !item.visible) {
        caret.removeAttribute(CARET_VISIBLE_ATTR);
        ed.removeAttribute(CARET_EDITOR_ATTR);
        continue;
      }

      const { x, y, h, isNowEmpty } = item;
      const wasVisible = caret.getAttribute(CARET_VISIBLE_ATTR) === '1';
      const prev = caretPrevState.get(caret);
      const clearedToEmpty = Boolean(prev && prev.empty === false && isNowEmpty);

      if (!wasVisible || clearedToEmpty) {
        caret.style.transition = 'none';
        caret.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        caret.style.height = `${h}px`;
        const targetCaret = caret;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!Hakiaura.destroyed && targetCaret.isConnected) targetCaret.style.transition = '';
          });
        });
      } else if (!prev || prev.x !== x || prev.y !== y || prev.h !== h) {
        caret.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        caret.style.height = `${h}px`;
      }
      caretPrevState.set(caret, { x, y, h, empty: isNowEmpty });

      if (caret.getAttribute(CARET_VISIBLE_ATTR) !== '1') {
        caret.setAttribute(CARET_VISIBLE_ATTR, '1');
      }
      if (ed.getAttribute(CARET_EDITOR_ATTR) !== '1') {
        ed.setAttribute(CARET_EDITOR_ATTR, '1');
      }

      if (isTypingEvent) {
        if (caret.getAttribute(CARET_TYPING_ATTR) !== '1') {
          caret.setAttribute(CARET_TYPING_ATTR, '1');
        }
        if (caretTypingTimer) clearTimeout(caretTypingTimer);
        caretTypingTimer = setTimeout(() => {
          caretTypingTimer = null;
          if (caret.isConnected) caret.removeAttribute(CARET_TYPING_ATTR);
        }, 420);
      } else if (prev && (prev.x !== x || prev.y !== y) && typeof caret.getAnimations === 'function') {
        for (const anim of caret.getAnimations()) {
          if (anim && anim.animationName === 'hakiauraCaretBlink') anim.currentTime = 0;
        }
      }
    }
  };

  const queueSmoothCaret = (isTyping = false, immediate = false) => {
    if (Hakiaura.destroyed) return;
    if (isTyping) pendingCaretTyping = true;
    if (immediate) {
      const typingNow = pendingCaretTyping || isTyping;
      pendingCaretTyping = false;
      syncSmoothCaret(typingNow);
    }
    if (caretRaf) cancelAnimationFrame(caretRaf);
    caretRaf = requestAnimationFrame(() => {
      caretRaf = 0;
      const typingNow = pendingCaretTyping;
      pendingCaretTyping = false;
      syncSmoothCaret(typingNow);
    });
  };

  const isInComposerEditor = (target) => Boolean(target?.closest?.('[data-testid="agent-input-box"] [contenteditable="true"]'));

  const onSelectionChange = () => {
    const active = document.activeElement;
    if (isInComposerEditor(active)) queueSmoothCaret(false, false);
  };
  const onFocusIn = (ev) => {
    if (isInComposerEditor(ev.target)) queueSmoothCaret(false, true);
  };
  const onFocusOut = () => queueSmoothCaret(false, false);
  const onInput = (ev) => {
    if (isInComposerEditor(ev.target)) queueSmoothCaret(true, false);
  };
  const onKeyDown = (ev) => {
    if (isInComposerEditor(ev.target)) {
      const typing = ev.key && ev.key.length === 1 || ev.key === 'Backspace' || ev.key === 'Delete' || ev.key === 'Enter';
      queueSmoothCaret(Boolean(typing), false);
    }
  };
  const onPointerUp = (ev) => {
    if (isInComposerEditor(ev.target)) queueSmoothCaret(false, true);
  };
  const onScroll = (ev) => {
    if (!isInComposerEditor(document.activeElement)) return;
    if (ev.target && ev.target.closest?.('[data-testid="agent-input-box"]')) {
      queueSmoothCaret(false, false);
    }
  };

  // ── Thought Auto-Expand & Card Styling ────────────────────────────────────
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
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mouseup', onPointerUp, true);
  document.addEventListener('scroll', onScroll, true);
  document.addEventListener('click', onThoughtClick, true);

  Hakiaura.subscribeSync(() => {
    syncThoughtBlocks();
    const caretEl = document.querySelector(`.${CARET_CLASS}`);
    if (!caretEl && Hakiaura.shouldDeferMount?.('smoothCaret')) return;
    if (!isInComposerEditor(document.activeElement) && caretEl?.getAttribute(CARET_VISIBLE_ATTR) !== '1') {
      return;
    }
    syncSmoothCaret(false);
  });

  Hakiaura.registerCleanup(() => {
    for (const unsub of observedThoughtBtns.values()) {
      try { unsub(); } catch {}
    }
    observedThoughtBtns.clear();
    if (caretRaf) {
      cancelAnimationFrame(caretRaf);
      caretRaf = 0;
    }
    if (caretTypingTimer !== null) {
      clearTimeout(caretTypingTimer);
      caretTypingTimer = null;
    }
    if (thoughtRetryTimer !== null) {
      clearTimeout(thoughtRetryTimer);
      thoughtRetryTimer = null;
    }
    document.removeEventListener('selectionchange', onSelectionChange);
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mouseup', onPointerUp, true);
    document.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('click', onThoughtClick, true);

    document.querySelectorAll(`.${CARET_CLASS}`).forEach((el) => el.remove());
    document.querySelectorAll(`[${CARET_HOST_ATTR}]`).forEach((el) => el.removeAttribute(CARET_HOST_ATTR));
    document.querySelectorAll(`[${CARET_EDITOR_ATTR}]`).forEach((el) => el.removeAttribute(CARET_EDITOR_ATTR));
    document.querySelectorAll(`[${THOUGHT_SCROLL_ATTR}]`).forEach((el) => el.removeAttribute(THOUGHT_SCROLL_ATTR));
    document.querySelectorAll(`[${THOUGHT_CARD_ATTR}]`).forEach((el) => el.removeAttribute(THOUGHT_CARD_ATTR));
  });
})();
