(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'fileMentionLink';
  const TREE_ROOT_SEL = '[data-testid="tab-file-tree-sidebar"]';
  const TREE_ROW_SEL = `${TREE_ROOT_SEL} [role="treeitem"]`;
  const FILE_TAB_SEL = 'button[data-tab-id^="file__"]';
  const VIEWER_REGION_SEL = '[role="region"][aria-label="File Viewer"]';
  const VIEWER_HEADER_SEL = '[aria-label="File Viewer header"]';
  const VIEWER_ROOT_SEL = '.file-viewer-root';
  const REFRESH_BTN_SEL = '[data-testid="file-view-refresh"]';
  const HOVER_BTN_CLASS = 'hakiaura-file-mention-hover-btn';
  const BTN_SIZE = 22;

  const GIT_TREE_IFRAME_SEL = 'iframe[src^="plugin://agy-git-tree--git_tree-"]';
  const GIT_TREE_ORIGIN_PREFIX = 'plugin://agy-git-tree--git_tree-';
  const LINK_ICON =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let hoverBtn = null;
  let hoverCtx = null;
  let hoveredRowEl = null;
  let hideTimer = null;
  let hoverRaf = 0;
  let lastHoverMove = null;
  let scrollRaf = 0;
  let pendingShift = null;

  const isValidFileUri = (uri) => typeof uri === 'string' && /^file:\/\//i.test(uri) && uri.length <= 4096;

  const readFiberEntry = (row) => {
    try {
      const fk = Object.keys(row).find((k) => k.startsWith('__reactFiber$'));
      if (!fk) return null;
      let cur = row[fk];
      for (let d = 0; cur && d < 60; d += 1, cur = cur.return) {
        const entry = cur.memoizedProps?.entry;
        if (entry && typeof entry.uri === 'string' && entry.uri) {
          return { uri: entry.uri, fileType: entry.fileType };
        }
      }
    } catch {}
    return null;
  };

  const resolveTreeRowTarget = (row) => {
    const entry = readFiberEntry(row);
    if (!entry || !isValidFileUri(entry.uri)) return null;
    return {
      kind: entry.fileType === 2 ? 'directory' : 'file',
      fileUri: entry.uri,
      anchorEl: row,
      source: 'tree',
    };
  };

  const resolveCurrentViewerFileUri = () => {
    try {
      const activeTab = document.querySelector(`${FILE_TAB_SEL}[aria-current="page"]`);
      if (activeTab) {
        const tabId = String(activeTab.getAttribute('data-tab-id') || '');
        if (tabId.startsWith('file__')) {
          const uri = tabId.slice('file__'.length);
          if (isValidFileUri(uri)) return uri;
        }
      }
    } catch {}
    try {
      const store = Hakiaura.findHostReduxStore?.();
      const st = store?.getState?.();
      const cid = Hakiaura.resolveActiveCascadeId?.() || '';
      const panes = st?.sidePanelV2?.conversationPanes || {};
      const candidates = [];
      if (cid && panes[cid]) candidates.push(panes[cid]);
      for (const pane of Object.values(panes)) {
        if (pane && pane !== panes[cid]) candidates.push(pane);
      }
      for (const pane of candidates) {
        const activeId = String(pane?.activeTabId || '');
        if (activeId.startsWith('file__')) {
          const uri = activeId.slice('file__'.length);
          if (isValidFileUri(uri)) return uri;
        }
        const tabs = Array.isArray(pane?.tabs) ? pane.tabs : [];
        for (const tab of tabs) {
          const fileUri = tab?.content?.type === 'fileView' ? tab.content.fileView?.fileUri : '';
          if (isValidFileUri(fileUri) && tab?.id === activeId) return fileUri;
        }
      }
    } catch {}
    return '';
  };

  const resolveTargetFromNode = (node) => {
    if (!enabled || Hakiaura.destroyed || !node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || typeof el.closest !== 'function') return null;
    if (el.closest('iframe, webview, [data-has-browser-hole="true"]')) return null;
    if (el.closest(`.${HOVER_BTN_CLASS}, .hakiaura-ctx-menu, .hakiaura-settings-drawer, .hakiaura-ps-drawer`)) {
      return null;
    }

    // 1) Native Files file tree rows.
    const treeRoot = el.closest(TREE_ROOT_SEL);
    if (treeRoot) {
      const row = el.closest(TREE_ROW_SEL);
      if (!row || !treeRoot.contains(row)) return null;
      return resolveTreeRowTarget(row);
    }

    // 2) Native fileView preview tab buttons.
    const tabBtn = el.closest(FILE_TAB_SEL);
    if (tabBtn) {
      const tabId = String(tabBtn.getAttribute('data-tab-id') || '');
      if (tabId.startsWith('file__')) {
        const uri = tabId.slice('file__'.length);
        if (isValidFileUri(uri)) {
          return { kind: 'file', fileUri: uri, anchorEl: tabBtn, source: 'tab' };
        }
      }
    }

    // 3) Native file preview header / viewer content.
    const viewerRoot = el.closest(VIEWER_ROOT_SEL);
    const region = el.closest(VIEWER_REGION_SEL);
    if (viewerRoot || region) {
      const uri = resolveCurrentViewerFileUri();
      if (!uri) return null;
      const header = region?.querySelector?.(VIEWER_HEADER_SEL) || el.closest(VIEWER_HEADER_SEL) || null;
      return {
        kind: 'file',
        fileUri: uri,
        anchorEl: header || viewerRoot || region,
        regionEl: region || null,
        source: 'viewer',
      };
    }

    return null;
  };

  const insertTarget = (target) => {
    if (!target || !isValidFileUri(target.fileUri)) return { ok: false, mode: 'invalid' };
    return Hakiaura.insertFileMention(target.fileUri, {
      kind: target.kind,
      mention: target.mention,
      focus: true,
    });
  };

  // ── Shift + left click on native tree rows / file tabs ───────────────────
  const isShiftLeft = (ev) =>
    ev.button === 0 && ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey;

  const onDocMouseDown = (ev) => {
    if (!enabled || Hakiaura.destroyed) return;
    if (!isShiftLeft(ev)) return;
    const target = resolveTargetFromNode(ev.target);
    if (!target || (target.source !== 'tree' && target.source !== 'tab')) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    pendingShift = { fileUri: target.fileUri, kind: target.kind, at: Date.now() };
  };

  const onDocClick = (ev) => {
    if (!enabled || Hakiaura.destroyed) return;
    if (!isShiftLeft(ev)) return;
    const target = resolveTargetFromNode(ev.target);
    if (!target || (target.source !== 'tree' && target.source !== 'tab')) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    const matched = pendingShift && Date.now() - pendingShift.at < 1000 && pendingShift.fileUri === target.fileUri;
    pendingShift = null;
    if (matched) insertTarget(target);
  };

  // ── Hover quick-link button (non-invasive floating overlay) ──────────────
  const applyHoverLabels = () => {
    if (!hoverBtn) return;
    const label = t('fileMention.linkToComposer');
    hoverBtn.title = label;
    hoverBtn.setAttribute('aria-label', label);
  };

  const setHoveredRow = (rowEl) => {
    if (hoveredRowEl === rowEl) return;
    if (hoveredRowEl) {
      try {
        hoveredRowEl.removeAttribute('data-hakiaura-file-hover');
      } catch {}
    }
    hoveredRowEl = rowEl || null;
    if (hoveredRowEl) {
      try {
        hoveredRowEl.setAttribute('data-hakiaura-file-hover', '1');
      } catch {}
    }
  };

  const hideHoverBtn = () => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (hoverRaf) {
      cancelAnimationFrame(hoverRaf);
      hoverRaf = 0;
    }
    lastHoverMove = null;
    hoverCtx = null;
    setHoveredRow(null);
    if (hoverBtn) hoverBtn.setAttribute('data-visible', '0');
  };

  const scheduleHideHoverBtn = (delay = 100) => {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      hideTimer = null;
      hideHoverBtn();
    }, delay);
  };

  const ensureHoverBtn = () => {
    if (hoverBtn && hoverBtn.isConnected) return hoverBtn;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = HOVER_BTN_CLASS;
    btn.setAttribute('data-hakiaura-own', '1');
    btn.setAttribute('data-visible', '0');
    btn.tabIndex = -1;
    btn.innerHTML = LINK_ICON;
    btn.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
    });
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const ctx = hoverCtx;
      if (ctx) insertTarget(ctx);
    });
    btn.addEventListener('mouseenter', () => {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
    });
    btn.addEventListener('mouseleave', () => scheduleHideHoverBtn(100));
    document.body.appendChild(btn);
    hoverBtn = btn;
    applyHoverLabels();
    return btn;
  };

  const computeHoverButtonPos = (ctx) => {
    if (!ctx || !ctx.anchorEl || !ctx.anchorEl.isConnected) return null;
    const rect = ctx.anchorEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    if (
      rect.bottom <= 0 ||
      rect.top >= window.innerHeight ||
      rect.right <= 0 ||
      rect.left >= window.innerWidth
    ) {
      return null;
    }
    let left;
    let top;
    if (ctx.source === 'tree') {
      left = rect.right - BTN_SIZE - 4;
      top = rect.top + (rect.height - BTN_SIZE) / 2;
      if (left < rect.left + 4) left = rect.left + 4;
    } else {
      const refBtn = ctx.anchorEl.querySelector?.(REFRESH_BTN_SEL) || null;
      let actionsEl = refBtn?.parentElement || null;
      if (!actionsEl) {
        const kids = ctx.anchorEl.children;
        if (kids && kids.length > 1) actionsEl = kids[kids.length - 1];
      }
      const actionsRect = actionsEl?.getBoundingClientRect?.() || null;
      const vRect = actionsRect && actionsRect.width > 0 ? actionsRect : rect;
      if (actionsRect && actionsRect.width > 0) {
        left = actionsRect.left - BTN_SIZE - 6;
      } else {
        left = rect.right - BTN_SIZE - 6;
      }
      top = vRect.top + (vRect.height - BTN_SIZE) / 2;
      if (left < rect.left + 4) left = rect.left + 4;
    }
    left = Math.max(4, Math.min(window.innerWidth - BTN_SIZE - 4, left));
    top = Math.max(4, Math.min(window.innerHeight - BTN_SIZE - 4, top));
    return { left: Math.round(left), top: Math.round(top) };
  };

  const positionHoverBtn = (ctx) => {
    if (!hoverBtn || !ctx) {
      hideHoverBtn();
      return;
    }
    const pos = computeHoverButtonPos(ctx);
    if (!pos) {
      hideHoverBtn();
      return;
    }
    const leftPx = `${pos.left}px`;
    const topPx = `${pos.top}px`;
    if (hoverBtn.style.left !== leftPx) hoverBtn.style.left = leftPx;
    if (hoverBtn.style.top !== topPx) hoverBtn.style.top = topPx;
    if (hoverBtn.getAttribute('data-visible') !== '1') hoverBtn.setAttribute('data-visible', '1');
  };

  const showHoverFor = (ctx) => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    ensureHoverBtn();
    hoverCtx = ctx;
    setHoveredRow(ctx.source === 'tree' ? ctx.anchorEl : null);
    positionHoverBtn(ctx);
  };

  const processHoverMove = () => {
    hoverRaf = 0;
    const mv = lastHoverMove;
    lastHoverMove = null;
    if (!mv || !enabled || Hakiaura.destroyed) return;
    const el = mv.target;
    if (!el || !el.isConnected) {
      if (hoverCtx) scheduleHideHoverBtn(90);
      return;
    }
    if (el.closest(`.${HOVER_BTN_CLASS}`)) {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      return;
    }
    const target = resolveTargetFromNode(el);
    if (!target) {
      if (hoverCtx) scheduleHideHoverBtn(90);
      return;
    }
    let anchorEl = null;
    if (target.source === 'tree') {
      anchorEl = target.anchorEl;
    } else if (target.source === 'viewer') {
      anchorEl = el.closest(VIEWER_HEADER_SEL);
    }
    if (!anchorEl) {
      if (hoverCtx) scheduleHideHoverBtn(90);
      return;
    }
    const sameCtx =
      hoverCtx &&
      hoverCtx.anchorEl === anchorEl &&
      hoverCtx.fileUri === target.fileUri &&
      hoverCtx.source === target.source;
    // Don't let the button pop up directly under the pointer when entering
    // straight over the reserved action slot; move onto the row first.
    if (!sameCtx && mv.x > 0 && mv.y > 0) {
      const pos = computeHoverButtonPos({
        fileUri: target.fileUri,
        kind: target.kind,
        source: target.source,
        anchorEl,
      });
      if (pos) {
        const pad = 2;
        const insideSlot =
          mv.x >= pos.left - pad &&
          mv.x <= pos.left + BTN_SIZE + pad &&
          mv.y >= pos.top - pad &&
          mv.y <= pos.top + BTN_SIZE + pad;
        if (insideSlot) {
          if (hoverCtx) hideHoverBtn();
          return;
        }
      }
    }
    showHoverFor({
      fileUri: target.fileUri,
      kind: target.kind,
      source: target.source,
      anchorEl,
    });
  };

  const onHoverMouseMove = (ev) => {
    if (!enabled || Hakiaura.destroyed) return;
    const raw = ev.target;
    const el = raw?.nodeType === 1 ? raw : raw?.parentElement;
    if (!el || typeof el.closest !== 'function') return;
    if (
      !hoverCtx &&
      !el.closest(TREE_ROOT_SEL) &&
      !el.closest(VIEWER_REGION_SEL) &&
      !el.closest(FILE_TAB_SEL) &&
      !el.closest(`.${HOVER_BTN_CLASS}`)
    ) {
      return;
    }
    lastHoverMove = { x: ev.clientX, y: ev.clientY, target: el };
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(processHoverMove);
  };

  const onHoverMouseOut = (ev) => {
    if (!hoverCtx) return;
    const next = ev.relatedTarget;
    const nextEl = next?.nodeType === 1 ? next : next?.parentElement || null;
    if (nextEl && (hoverCtx.anchorEl?.contains?.(nextEl) || hoverBtn?.contains?.(nextEl))) {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      return;
    }
    scheduleHideHoverBtn(100);
  };

  const onViewportChange = () => {
    if (!hoverCtx || scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      if (hoverCtx) positionHoverBtn(hoverCtx);
    });
  };

  const onContextMenuAny = () => hideHoverBtn();

  // ── agy-git-tree sidecar bridge ──────────────────────────────────────────
  const getGitTreeIframes = () =>
    Array.from(document.querySelectorAll(GIT_TREE_IFRAME_SEL)).filter(Boolean);

  const GIT_TREE_BRIDGE_TYPES = new Set([
    'hakiaura:insert-file-mention',
    'hakiaura:quote-to-composer',
    'hakiaura:ask-btw',
  ]);
  const BRIDGE_QUERY_TYPE = 'hakiaura:bridge-query';
  const BRIDGE_FEATURES = [
    'insert-file-mention',
    'quote-to-composer',
    'ask-btw',
  ];
  const MAX_BRIDGE_TEXT_LEN = 32 * 1024;

  const isBridgeAvailable = () => Boolean(enabled) && !Hakiaura.destroyed;

  const postBridgeStatusToWindow = (targetWindow, requestId = '', targetOrigin = '*') => {
    if (!targetWindow || typeof targetWindow.postMessage !== 'function') return;
    try {
      targetWindow.postMessage(
        {
          type: 'hakiaura:bridge-status',
          ...(requestId ? { requestId } : {}),
          enabled: isBridgeAvailable(),
          features: BRIDGE_FEATURES,
        },
        targetOrigin,
      );
    } catch {}
  };

  const broadcastBridgeStatus = (forceEnabled = null) => {
    const iframes = getGitTreeIframes();
    for (const iframe of iframes) {
      const targetWindow = iframe?.contentWindow;
      if (!targetWindow) continue;
      try {
        targetWindow.postMessage(
          {
            type: 'hakiaura:bridge-status',
            enabled: forceEnabled === null ? isBridgeAvailable() : Boolean(forceEnabled),
            features: BRIDGE_FEATURES,
          },
          '*',
        );
      } catch {}
    }
  };

  const onSidecarMessage = (ev) => {
    if (!ev || !ev.data || typeof ev.data !== 'object') return;
    const msgType = ev.data.type;
    if (!GIT_TREE_BRIDGE_TYPES.has(msgType) && msgType !== BRIDGE_QUERY_TYPE) return;
    const iframes = getGitTreeIframes();
    const matched = iframes.find((f) => f.contentWindow === ev.source) || null;
    const origin = String(ev.origin || '');
    const originOk = origin.startsWith(GIT_TREE_ORIGIN_PREFIX);
    if (!matched && !(originOk && iframes.length > 0)) return;
    if (matched && origin && origin !== 'null' && !originOk) return;

    const requestId = typeof ev.data.requestId === 'string' ? ev.data.requestId.slice(0, 128) : '';
    const targetWindow =
      matched?.contentWindow ||
      (ev.source && typeof ev.source.postMessage === 'function' ? ev.source : null);

    if (msgType === BRIDGE_QUERY_TYPE) {
      const targetOrigin = origin && origin !== 'null' ? origin : '*';
      postBridgeStatusToWindow(targetWindow, requestId, targetOrigin);
      return;
    }

    const reply = (ok) => {
      if (!targetWindow) return;
      try {
        targetWindow.postMessage(
          { type: `${msgType}-ack`, requestId, ok: Boolean(ok) },
          origin && origin !== 'null' ? origin : '*',
        );
      } catch {}
    };

    if (msgType === 'hakiaura:insert-file-mention') {
      const fileUri = typeof ev.data.fileUri === 'string' ? ev.data.fileUri.trim() : '';
      if (!isValidFileUri(fileUri)) return;
      const mention = typeof ev.data.mention === 'string' ? ev.data.mention.slice(0, 1024) : '';
      const kind = ev.data.kind === 'directory' ? 'directory' : 'file';
      if (!enabled || Hakiaura.destroyed) {
        reply(false);
        return;
      }
      const res = Hakiaura.insertFileMention(fileUri, { mention, kind, focus: true });
      reply(Boolean(res?.ok));
      return;
    }

    const text = typeof ev.data.text === 'string' ? ev.data.text.trim() : '';
    if (!text || text.length > MAX_BRIDGE_TEXT_LEN) {
      reply(false);
      return;
    }
    if (!enabled || Hakiaura.destroyed) {
      reply(false);
      return;
    }
    let ok = false;
    try {
      ok =
        msgType === 'hakiaura:quote-to-composer'
          ? Boolean(Hakiaura.quoteToComposer?.(text))
          : Boolean(Hakiaura.askBtwWithQuote?.(text));
    } catch {}
    reply(ok);
  };

  // ── Wiring & cleanup ─────────────────────────────────────────────────────
  document.addEventListener('mousedown', onDocMouseDown, true);
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('mousemove', onHoverMouseMove, { capture: true, passive: true });
  document.addEventListener('mouseout', onHoverMouseOut, true);
  document.addEventListener('scroll', onViewportChange, true);
  document.addEventListener('contextmenu', onContextMenuAny, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('message', onSidecarMessage);

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
    if (!enabled) {
      pendingShift = null;
      hideHoverBtn();
    }
    broadcastBridgeStatus();
  });
  const unsubLocale = I18n?.onLocaleChange?.(() => applyHoverLabels()) || null;

  Hakiaura.fileMentionLink = {
    isEnabled: () => Boolean(enabled) && !Hakiaura.destroyed,
    resolveTargetFromNode,
    insertTarget,
    hideHoverButton: hideHoverBtn,
    broadcastStatus: () => broadcastBridgeStatus(),
  };

  broadcastBridgeStatus();

  Hakiaura.registerCleanup(() => {
    broadcastBridgeStatus(false);
    unsubPref();
    unsubLocale?.();
    if (hoverRaf) {
      cancelAnimationFrame(hoverRaf);
      hoverRaf = 0;
    }
    lastHoverMove = null;
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
    document.removeEventListener('mousedown', onDocMouseDown, true);
    document.removeEventListener('click', onDocClick, true);
    document.removeEventListener('mousemove', onHoverMouseMove, true);
    document.removeEventListener('mouseout', onHoverMouseOut, true);
    document.removeEventListener('scroll', onViewportChange, true);
    document.removeEventListener('contextmenu', onContextMenuAny, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('message', onSidecarMessage);
    hideHoverBtn();
    if (hoverBtn) {
      hoverBtn.remove();
      hoverBtn = null;
    }
    pendingShift = null;
    if (Hakiaura.fileMentionLink) delete Hakiaura.fileMentionLink;
  });
})();
