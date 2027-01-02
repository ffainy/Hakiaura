/*
 * Hakiaura Composer Git Branch Bar & Quick Branch Switcher Popover
 * - Default-off (`composerGitBar`). Reads repo context via Hakiaura's git sidecar
 *   bridge (zero tight polling, zero git subprocesses when idle or hidden).
 * - Anchors on the LEFT side of the composer top rim with dynamic X-collision
 *   avoidance against `.hakiaura-mascot` and `.hakiaura-mascot-clones`.
 * - Clicking the pill opens a frosted-glass local branch switcher popover with
 *   case-insensitive filtering, worktree-occupied guards, and optional Git Tree link.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'composerGitBar';
  const BAR_CLASS = 'hakiaura-git-bar';
  const POPOVER_CLASS = 'hakiaura-git-popover';
  const GIT_TREE_SIDECAR_ID = 'agy-git-tree/git_tree';
  const PASSIVE_REFRESH_MS = 15000;
  const BAR_LEFT_OFFSET_PX = 14;
  const MASCOT_CLEARANCE_PX = 12;
  const BAR_MIN_WIDTH_PX = 80;

  const OP_LABEL_KEYS = Object.freeze({
    merging: 'gitBar.op.merging',
    rebasing: 'gitBar.op.rebasing',
    'cherry-picking': 'gitBar.op.cherryPicking',
    reverting: 'gitBar.op.reverting',
  });

  const ICON_GIT_BRANCH =
    '<svg class="hakiaura-git-pill-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="4.5" cy="3.5" r="1.75"/>' +
    '<circle cx="4.5" cy="12.5" r="1.75"/>' +
    '<circle cx="11.5" cy="5.5" r="1.75"/>' +
    '<path d="M4.5 5.25v5.5"/>' +
    '<path d="M11.5 7.25c0 2.75-2.5 3.5-7 3.5"/>' +
    '</svg>';

  const ICON_CHECK =
    '<svg class="hakiaura-git-branch-check" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3.2 8.4 6.5 11.7 12.8 4.8"/>' +
    '</svg>';

  const ICON_EXTERNAL =
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M6 3.5 10.5 8 6 12.5"/>' +
    '</svg>';

  let enabled = Boolean(Hakiaura.getPref(PREF_KEY, false));
  let workspacePath = '';
  let context = null;
  let contextLoading = false;
  let contextSeq = 0;
  let passiveTimer = null;

  let barEl = null;
  let pillBtn = null;
  let anchorCard = null;
  let cardResizeUnsub = null;
  let mascotResizeUnsubs = [];
  let observedMascotEls = [];

  let popoverEl = null;
  let popoverOpen = false;
  let branchesLoading = false;
  let branchList = [];
  let branchFilter = '';
  let branchError = '';
  let branchSwitching = false;
  let branchSeq = 0;
  let searchInputEl = null;
  let listEl = null;
  let errorEl = null;
  let footBtnEl = null;

  const parseFileUri = (raw) => {
    const input = String(raw || '').trim();
    if (!input) return '';
    let path = input;
    if (/^file:\/\//i.test(path)) {
      path = path.replace(/^file:\/\//i, '');
      // Strip optional localhost authority prefix before absolute path
      if (/^localhost\//i.test(path)) {
        path = path.slice('localhost'.length);
      }
    }
    try {
      path = decodeURIComponent(path);
    } catch {}
    // On Windows strip leading slash before drive letter (/g:/... -> g:/...)
    if (/^\/[a-zA-Z]:/.test(path)) {
      path = path.slice(1);
    }
    return path.trim();
  };

  const resolveWorkspacePath = () => {
    try {
      const cid = Hakiaura.resolveActiveCascadeId?.() || '';
      if (!cid) return '';
      const store = Hakiaura.findHostReduxStore?.();
      const st = store?.getState?.();
      if (!st || typeof st !== 'object') return '';

      const primary = st.trajectorySummaries?.summaries?.[cid]?.workspaces?.[0]?.workspaceFolderAbsoluteUri;
      if (primary) return parseFileUri(primary);

      const fallbackNew = st.newConvoWorkspace?.workspaceUrisByCascadeId?.[cid]?.[0];
      if (fallbackNew) return parseFileUri(fallbackNew);

      const vcsMap = st.vcsWorkspaceState?.byWorkspaceUri;
      if (vcsMap && typeof vcsMap === 'object') {
        const prefix = `${cid}\0file://`;
        const keys = Object.keys(vcsMap);
        for (let i = 0; i < keys.length; i += 1) {
          const k = keys[i];
          if (k.startsWith(prefix)) {
            return parseFileUri(k.slice(cid.length + 1));
          }
        }
      }
    } catch {}
    return '';
  };

  const clearPassiveTimer = () => {
    if (passiveTimer !== null) {
      clearInterval(passiveTimer);
      passiveTimer = null;
    }
  };

  const canPassivePoll = () =>
    Boolean(
      enabled &&
        !Hakiaura.destroyed &&
        !document.hidden &&
        !Hakiaura.isWindowSleeping?.() &&
        workspacePath,
    );

  const syncPassiveTimer = () => {
    if (!canPassivePoll()) {
      clearPassiveTimer();
      return;
    }
    if (passiveTimer !== null) return;
    passiveTimer = setInterval(() => {
      if (!canPassivePoll()) {
        clearPassiveTimer();
        return;
      }
      refresh({ force: false });
    }, PASSIVE_REFRESH_MS);
  };

  const findAnchorCard = () => {
    const composer = document.querySelector('[data-testid="agent-input-box"]');
    const card =
      composer?.querySelector?.('.surface-composer-card') ||
      document.querySelector('.surface-composer-card') ||
      composer;
    if (!card) return null;
    if (card.closest?.('.agy-floating-composer-pill')) return null;
    return card;
  };

  const disconnectResizeObservers = () => {
    if (cardResizeUnsub) {
      cardResizeUnsub();
      cardResizeUnsub = null;
    }
    for (let i = 0; i < mascotResizeUnsubs.length; i += 1) {
      mascotResizeUnsubs[i]();
    }
    mascotResizeUnsubs = [];
    observedMascotEls = [];
  };

  const removeBar = () => {
    disconnectResizeObservers();
    anchorCard = null;
    if (barEl) {
      barEl.remove();
      barEl = null;
      pillBtn = null;
    }
  };

  const getBranchLabel = (ctx) => {
    if (!ctx) return '';
    if (ctx.detached) {
      const head = String(ctx.headShort || '').trim();
      return head ? `${t('gitBar.detached')} ${head}` : t('gitBar.detached');
    }
    return String(ctx.branch || ctx.headShort || '').trim();
  };

  const renderPill = () => {
    if (!barEl || !pillBtn) return;
    const valid = Boolean(enabled && workspacePath && context?.ok && context?.isGit);
    if (!valid) {
      barEl.hidden = true;
      if (popoverOpen) closePopover();
      return;
    }

    const label = getBranchLabel(context);
    if (!label) {
      barEl.hidden = true;
      if (popoverOpen) closePopover();
      return;
    }

    pillBtn.setAttribute('aria-label', t('gitBar.ariaLabel'));
    pillBtn.setAttribute('aria-expanded', popoverOpen ? 'true' : 'false');
    pillBtn.title = label;

    pillBtn.innerHTML = ICON_GIT_BRANCH;

    const branchSpan = document.createElement('span');
    branchSpan.className = 'hakiaura-git-pill-branch';
    branchSpan.textContent = label;
    pillBtn.appendChild(branchSpan);

    if (context.isWorktree) {
      const wtTag = document.createElement('span');
      wtTag.className = 'hakiaura-git-pill-tag';
      wtTag.textContent = t('gitBar.worktreeBadge');
      if (context.worktreeName) wtTag.title = String(context.worktreeName);
      pillBtn.appendChild(wtTag);
    }

    const opKey = context.operation && OP_LABEL_KEYS[context.operation];
    if (opKey) {
      const opTag = document.createElement('span');
      opTag.className = 'hakiaura-git-pill-op';
      opTag.setAttribute('data-op', String(context.operation));
      opTag.textContent = t(opKey);
      pillBtn.appendChild(opTag);
    }

    barEl.removeAttribute('hidden');
    scheduleCollisionLayout();
  };

  const isObstacleVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    return true;
  };

  const collectMascotObstacles = (card) => {
    const scope =
      card.closest?.('[data-testid="agent-input-box"], .surface-composer') ||
      card.parentElement ||
      card;
    const nodes = scope.querySelectorAll('.hakiaura-mascot, .hakiaura-mascot-clones');
    const list = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (!isObstacleVisible(node)) continue;
      if (node.classList.contains('hakiaura-mascot-clones')) {
        const children = node.children;
        for (let j = 0; j < children.length; j += 1) {
          if (isObstacleVisible(children[j])) list.push(children[j]);
        }
      } else {
        const stage = node.querySelector?.('.hakiaura-mascot-stage');
        list.push(stage && isObstacleVisible(stage) ? stage : node);
      }
    }
    return list;
  };

  const scheduleCollisionLayout = () => {
    if (!barEl || !anchorCard || !anchorCard.isConnected) return;
    Hakiaura.measure(() => {
      if (!barEl || !anchorCard || !anchorCard.isConnected || barEl.hidden) return;
      const cardRect = anchorCard.getBoundingClientRect();
      if (cardRect.width <= 0) return;

      const obstacles = collectMascotObstacles(anchorCard);
      const barLeft = cardRect.left + BAR_LEFT_OFFSET_PX;
      let obstacleLeft = Infinity;

      for (let i = 0; i < obstacles.length; i += 1) {
        const r = obstacles[i].getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        // Consider obstacles that horizontally overlap the composer card
        if (r.right <= cardRect.left || r.left >= cardRect.right) continue;
        // Consider obstacles near or sitting on the top rim band
        if (r.bottom < cardRect.top - 44 || r.top > cardRect.top + 20) continue;
        if (r.left < obstacleLeft) obstacleLeft = r.left;
      }

      const available = Number.isFinite(obstacleLeft)
        ? Math.floor(obstacleLeft - MASCOT_CLEARANCE_PX - barLeft)
        : Math.floor(cardRect.width - BAR_LEFT_OFFSET_PX * 2);

      Hakiaura.mutate(() => {
        if (!barEl || !barEl.isConnected) return;
        if (available < BAR_MIN_WIDTH_PX) {
          barEl.setAttribute('data-crowded', '1');
          barEl.style.maxWidth = '';
          if (popoverOpen) closePopover();
        } else {
          barEl.removeAttribute('data-crowded');
          barEl.style.maxWidth = `${available}px`;
        }
      });
    });
  };

  const bindMascotObservers = (card) => {
    if (typeof Hakiaura.observeResize !== 'function') return;
    const scope =
      card.closest?.('[data-testid="agent-input-box"], .surface-composer') ||
      card.parentElement ||
      card;
    const nodes = Array.from(scope.querySelectorAll('.hakiaura-mascot, .hakiaura-mascot-clones'));
    if (
      nodes.length === observedMascotEls.length &&
      nodes.every((n, idx) => n === observedMascotEls[idx])
    ) {
      return;
    }
    for (let i = 0; i < mascotResizeUnsubs.length; i += 1) {
      mascotResizeUnsubs[i]();
    }
    mascotResizeUnsubs = [];
    observedMascotEls = nodes;
    for (let i = 0; i < nodes.length; i += 1) {
      mascotResizeUnsubs.push(Hakiaura.observeResize(nodes[i], scheduleCollisionLayout));
    }
  };

  const ensureBarMounted = () => {
    if (!enabled) {
      removeBar();
      return null;
    }
    const card = findAnchorCard();
    if (!card) {
      removeBar();
      return null;
    }
    if (barEl && anchorCard === card && barEl.isConnected && barEl.parentElement === card) {
      return barEl;
    }
    removeBar();
    anchorCard = card;

    const bar = document.createElement('div');
    bar.className = BAR_CLASS;
    bar.setAttribute('data-hakiaura-own', '1');
    bar.hidden = true;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hakiaura-git-pill';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', t('gitBar.ariaLabel'));
    btn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      togglePopover();
    });

    bar.appendChild(btn);
    card.appendChild(bar);
    barEl = bar;
    pillBtn = btn;

    if (typeof Hakiaura.observeResize === 'function') {
      cardResizeUnsub = Hakiaura.observeResize(card, () => {
        scheduleCollisionLayout();
        if (popoverOpen) positionPopover();
      });
    }
    bindMascotObservers(card);
    renderPill();
    return bar;
  };

  const positionPopover = () => {
    if (!popoverEl || !pillBtn || !pillBtn.isConnected) return;
    Hakiaura.measure(() => {
      if (!popoverEl || !pillBtn || !pillBtn.isConnected) return;
      const pillRect = pillBtn.getBoundingClientRect();
      const popRect = popoverEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 12;
      const gap = 8;

      const popWidth = popRect.width > 0 ? popRect.width : 280;
      const popHeight = popRect.height > 0 ? popRect.height : 260;

      let left = pillRect.left;
      if (left + popWidth > vw - margin) left = vw - margin - popWidth;
      if (left < margin) left = margin;

      const spaceAbove = pillRect.top - margin - gap;
      const placeBelow = spaceAbove < Math.min(popHeight, 180) && vh - pillRect.bottom > pillRect.top;

      Hakiaura.mutate(() => {
        if (!popoverEl || !popoverEl.isConnected) return;
        popoverEl.style.left = `${Math.round(left)}px`;
        if (placeBelow) {
          popoverEl.setAttribute('data-placement', 'bottom');
          popoverEl.style.top = `${Math.round(pillRect.bottom + gap)}px`;
          popoverEl.style.bottom = 'auto';
        } else {
          popoverEl.setAttribute('data-placement', 'top');
          popoverEl.style.bottom = `${Math.round(vh - pillRect.top + gap)}px`;
          popoverEl.style.top = 'auto';
        }
      });
    });
  };

  const renderPopoverContent = () => {
    if (!popoverEl || !listEl || !errorEl || !searchInputEl) return;

    searchInputEl.placeholder = t('gitBar.searchPlaceholder');
    popoverEl.setAttribute('aria-label', t('gitBar.ariaLabel'));

    if (branchError) {
      errorEl.textContent = branchError;
      errorEl.hidden = false;
    } else {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }

    listEl.innerHTML = '';

    if (branchesLoading) {
      const loadingDiv = document.createElement('div');
      loadingDiv.className = 'hakiaura-git-popover-status';
      loadingDiv.textContent = t('gitBar.loading');
      listEl.appendChild(loadingDiv);
    } else {
      const q = branchFilter.trim().toLowerCase();
      const filtered = q
        ? branchList.filter((b) => String(b?.name || '').toLowerCase().includes(q))
        : branchList;

      if (!filtered.length) {
        const emptyDiv = document.createElement('div');
        emptyDiv.className = 'hakiaura-git-popover-status';
        emptyDiv.textContent = t('gitBar.empty');
        listEl.appendChild(emptyDiv);
      } else {
        for (let i = 0; i < filtered.length; i += 1) {
          const branch = filtered[i];
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'hakiaura-git-branch-item';

          const isCurrent = Boolean(branch.current);
          const isOccupied = Boolean(branch.occupiedByOtherWorktree && !isCurrent);

          if (isCurrent) {
            item.classList.add('is-current');
            item.setAttribute('aria-current', 'true');
          }
          if (isOccupied) {
            item.disabled = true;
            item.setAttribute('aria-disabled', 'true');
            item.title = t('gitBar.occupiedTip');
          } else if (branchSwitching) {
            item.disabled = true;
          }

          const nameSpan = document.createElement('span');
          nameSpan.className = 'hakiaura-git-branch-name';
          nameSpan.textContent = String(branch.name || '');
          item.appendChild(nameSpan);

          if (isOccupied) {
            const wtBadge = document.createElement('span');
            wtBadge.className = 'hakiaura-git-pill-tag';
            wtBadge.textContent = t('gitBar.worktreeBadge');
            item.appendChild(wtBadge);
          } else if (isCurrent) {
            const checkWrap = document.createElement('span');
            checkWrap.className = 'hakiaura-git-branch-check-wrap';
            checkWrap.innerHTML = ICON_CHECK;
            item.appendChild(checkWrap);
          }

          if (!isOccupied) {
            item.addEventListener('click', () => {
              if (isCurrent) {
                closePopover();
                return;
              }
              handleSwitchBranch(String(branch.name || ''));
            });
          }

          listEl.appendChild(item);
        }
      }
    }

    if (footBtnEl) {
      const hasGitTree = typeof Hakiaura.openSidecarPlugin === 'function';
      footBtnEl.parentElement.hidden = !hasGitTree;
      footBtnEl.querySelector('.hakiaura-git-foot-label').textContent = t('gitBar.openGitTree');
    }

    positionPopover();
  };

  const handleSwitchBranch = async (branchName) => {
    if (!branchName || !workspacePath || branchSwitching) return;
    if (typeof Hakiaura.switchGitBranch !== 'function') {
      branchError = t('gitBar.switchFailed', { error: 'API unavailable' });
      renderPopoverContent();
      return;
    }

    branchSwitching = true;
    branchError = '';
    renderPopoverContent();

    const targetWorkspace = workspacePath;
    try {
      const res = await Hakiaura.switchGitBranch(targetWorkspace, branchName);
      if (Hakiaura.destroyed || workspacePath !== targetWorkspace) return;
      if (res && res.ok) {
        if (res.context && typeof res.context === 'object') {
          context = res.context;
          renderPill();
        }
        branchSwitching = false;
        closePopover();
        refresh({ force: true });
      } else {
        branchSwitching = false;
        branchError = t('gitBar.switchFailed', { error: res?.error || 'unknown error' });
        renderPopoverContent();
      }
    } catch (err) {
      if (Hakiaura.destroyed || workspacePath !== targetWorkspace) return;
      branchSwitching = false;
      branchError = t('gitBar.switchFailed', { error: err?.message || String(err) });
      renderPopoverContent();
    }
  };

  const loadBranches = async () => {
    if (!workspacePath || typeof Hakiaura.listGitBranches !== 'function') {
      branchesLoading = false;
      branchList = [];
      branchError = '';
      renderPopoverContent();
      return;
    }

    const seq = ++branchSeq;
    const reqWorkspace = workspacePath;
    branchesLoading = true;
    branchError = '';
    renderPopoverContent();

    try {
      const res = await Hakiaura.listGitBranches(reqWorkspace);
      if (Hakiaura.destroyed || seq !== branchSeq || workspacePath !== reqWorkspace || !popoverOpen) {
        return;
      }
      branchesLoading = false;
      if (res && res.ok) {
        branchList = Array.isArray(res.branches) ? res.branches : [];
        branchError = '';
      } else {
        branchList = [];
        branchError = res?.error ? t('gitBar.switchFailed', { error: res.error }) : '';
      }
      renderPopoverContent();
    } catch (err) {
      if (Hakiaura.destroyed || seq !== branchSeq || workspacePath !== reqWorkspace || !popoverOpen) {
        return;
      }
      branchesLoading = false;
      branchList = [];
      branchError = t('gitBar.switchFailed', { error: err?.message || String(err) });
      renderPopoverContent();
    }
  };

  const ensurePopoverElement = () => {
    if (popoverEl && popoverEl.isConnected) return popoverEl;

    const pop = document.createElement('div');
    pop.className = POPOVER_CLASS;
    pop.setAttribute('data-hakiaura-own', '1');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', t('gitBar.ariaLabel'));

    const searchWrap = document.createElement('div');
    searchWrap.className = 'hakiaura-git-popover-search-wrap';
    const search = document.createElement('input');
    search.type = 'text';
    search.className = 'hakiaura-git-popover-search';
    search.placeholder = t('gitBar.searchPlaceholder');
    search.setAttribute('autocomplete', 'off');
    search.setAttribute('spellcheck', 'false');
    search.addEventListener('input', () => {
      branchFilter = search.value || '';
      renderPopoverContent();
    });
    search.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        closePopover();
        pillBtn?.focus?.();
      }
    });
    searchWrap.appendChild(search);

    const errBanner = document.createElement('div');
    errBanner.className = 'hakiaura-git-popover-error';
    errBanner.setAttribute('role', 'alert');
    errBanner.hidden = true;

    const list = document.createElement('div');
    list.className = 'hakiaura-git-popover-list';

    const foot = document.createElement('div');
    foot.className = 'hakiaura-git-popover-foot';
    const footBtn = document.createElement('button');
    footBtn.type = 'button';
    footBtn.className = 'hakiaura-git-foot-btn';
    const footLabel = document.createElement('span');
    footLabel.className = 'hakiaura-git-foot-label';
    footLabel.textContent = t('gitBar.openGitTree');
    const footIcon = document.createElement('span');
    footIcon.className = 'hakiaura-git-foot-icon';
    footIcon.innerHTML = ICON_EXTERNAL;
    footBtn.append(footLabel, footIcon);
    footBtn.addEventListener('click', () => {
      closePopover();
      Hakiaura.openSidecarPlugin?.(GIT_TREE_SIDECAR_ID);
    });
    foot.appendChild(footBtn);

    pop.append(searchWrap, errBanner, list, foot);
    document.body.appendChild(pop);

    popoverEl = pop;
    searchInputEl = search;
    errorEl = errBanner;
    listEl = list;
    footBtnEl = footBtn;
    return pop;
  };

  const openPopover = () => {
    if (!enabled || !workspacePath || !context?.ok || !context?.isGit || !pillBtn) return;
    if (popoverEl) closePopover(true);
    popoverOpen = true;
    branchFilter = '';
    branchError = '';
    branchSwitching = false;
    const pop = ensurePopoverElement();
    if (searchInputEl) searchInputEl.value = '';
    pillBtn.setAttribute('aria-expanded', 'true');
    pop.setAttribute('data-open', '1');
    loadBranches();
    requestAnimationFrame(() => {
      if (popoverOpen && searchInputEl?.isConnected) {
        try {
          searchInputEl.focus({ preventScroll: true });
        } catch {}
      }
    });
  };

  const closePopover = (immediate) => {
    const isImmediate = immediate === true;
    popoverOpen = false;
    branchSeq += 1;
    branchSwitching = false;
    if (pillBtn) pillBtn.setAttribute('aria-expanded', 'false');
    if (popoverEl) {
      const closing = popoverEl;
      popoverEl = null;
      searchInputEl = null;
      errorEl = null;
      listEl = null;
      footBtnEl = null;
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closing, { immediate: isImmediate, timeoutMs: 200 });
      } else {
        closing.remove();
      }
    }
  };

  const togglePopover = () => {
    if (popoverOpen) closePopover();
    else openPopover();
  };

  const refresh = async (opts = {}) => {
    if (!enabled || Hakiaura.destroyed) return null;
    const nextWs = resolveWorkspacePath();
    if (nextWs !== workspacePath) {
      workspacePath = nextWs;
      context = null;
      if (popoverOpen) closePopover();
      renderPill();
      syncPassiveTimer();
    }
    if (!workspacePath || typeof Hakiaura.requestGitContext !== 'function') {
      contextLoading = false;
      context = null;
      renderPill();
      syncPassiveTimer();
      return null;
    }

    const seq = ++contextSeq;
    const reqWorkspace = workspacePath;
    contextLoading = true;

    try {
      const res = await Hakiaura.requestGitContext(reqWorkspace, { force: Boolean(opts.force) });
      if (Hakiaura.destroyed || !enabled || seq !== contextSeq || workspacePath !== reqWorkspace) {
        return null;
      }
      contextLoading = false;
      context = res && typeof res === 'object' ? res : null;
      ensureBarMounted();
      renderPill();
      syncPassiveTimer();
      return context;
    } catch {
      if (Hakiaura.destroyed || !enabled || seq !== contextSeq || workspacePath !== reqWorkspace) {
        return null;
      }
      contextLoading = false;
      context = null;
      renderPill();
      syncPassiveTimer();
      return null;
    }
  };

  const syncAll = () => {
    if (!enabled || Hakiaura.destroyed) return;
    ensureBarMounted();
    const nextWs = resolveWorkspacePath();
    if (nextWs !== workspacePath) {
      workspacePath = nextWs;
      context = null;
      if (popoverOpen) closePopover();
      renderPill();
      syncPassiveTimer();
      if (workspacePath) refresh({ force: true });
    } else if (barEl && !barEl.hidden) {
      if (anchorCard) bindMascotObservers(anchorCard);
      scheduleCollisionLayout();
    }
  };

  const onPointerDown = (ev) => {
    if (!popoverOpen) return;
    const target = ev.target;
    if (popoverEl?.contains(target) || pillBtn?.contains(target)) return;
    closePopover();
  };

  const onKeyDown = (ev) => {
    if (!popoverOpen) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closePopover();
      pillBtn?.focus?.();
    }
  };

  const onWindowFocus = () => {
    if (!enabled || Hakiaura.destroyed || document.hidden) return;
    syncPassiveTimer();
    if (workspacePath) refresh({ force: false });
  };

  const onWindowResize = () => {
    if (!enabled || Hakiaura.destroyed) return;
    scheduleCollisionLayout();
    if (popoverOpen) positionPopover();
  };

  const onVisibilityChange = () => {
    syncPassiveTimer();
  };

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('focus', onWindowFocus);
  window.addEventListener('resize', onWindowResize);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const unsubSleep = Hakiaura.onSleepChange?.(() => syncPassiveTimer()) || null;
  const unsubSync = Hakiaura.subscribeSync(syncAll);
  const unsubLocale =
    I18n?.onLocaleChange?.(() => {
      renderPill();
      if (popoverOpen) renderPopoverContent();
    }) || null;

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (val) => {
    enabled = Boolean(val);
    if (!enabled) {
      clearPassiveTimer();
      closePopover();
      removeBar();
      context = null;
      workspacePath = '';
    } else {
      syncAll();
      refresh({ force: true });
    }
  });

  const getState = () => ({
    enabled,
    workspacePath,
    context: context ? { ...context } : null,
    loading: contextLoading,
    popoverOpen,
  });

  Hakiaura.composerGitBar = {
    getState,
    refresh,
    parseFileUri,
  };

  if (enabled) {
    syncAll();
  }

  Hakiaura.registerCleanup(() => {
    clearPassiveTimer();
    closePopover(true);
    removeBar();
    unsubPref();
    unsubSync();
    unsubSleep?.();
    unsubLocale?.();
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('focus', onWindowFocus);
    window.removeEventListener('resize', onWindowResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    delete Hakiaura.composerGitBar;
  });
})();
