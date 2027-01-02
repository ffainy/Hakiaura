/*
 * Hakiaura Sidebar Monitor
 * - Feature A (`sidebarRunningGroup`, default false): Active conversations panel pinned above the virtualized list
 * - Feature B (`sidebarRunningGlow`, default false): Ambient status glow via `data-hakiaura-monitor-state`
 * - Feature C (`windowUnreadBadge`, default true): Unread done + background approval count in document.title
 * - Feature D (`sidebarDatePrefix`, default false): Zero-mutation right-side MM-DD date replacement for sessions older than 24h via `data-hakiaura-date-replace`
 *
 * Strictly read-only with respect to host Redux state, virtualized list internals,
 * top navigation plugins, and `data-hakiaura-row-thinking` (owned by 10-sidebar-peek.js).
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = globalThis.__hakiauraI18n || Hakiaura.i18n;
  const t = (key, vars) => (I18n && typeof I18n.t === 'function' ? I18n.t(key, vars) : key);

  const PREF_KEYS = Object.freeze({
    runningGroup: 'sidebarRunningGroup',
    runningGlow: 'sidebarRunningGlow',
    windowBadge: 'windowUnreadBadge',
    datePrefix: 'sidebarDatePrefix',
  });

  const DEBOUNCE_MS = 80;
  const MONITOR_CLASS = 'hakiaura-sidebar-monitor';
  const MONITOR_STATE_ATTR = 'data-hakiaura-monitor-state';
  const DATE_PREFIX_ATTR = 'data-hakiaura-date-prefix';
  const DATE_REPLACE_ATTR = 'data-hakiaura-date-replace';
  const RELATIVE_OLD_RE = /^\d+\s*(?:d|w|mo|y|天|周|个月|年)$/i;
  const BADGE_PREFIX_RE = /^\(\d+\)\s+/;

  const STATE_PRIORITY = Object.freeze({
    approval: 0,
    running: 1,
    unread: 2,
  });

  const STATUS_LABEL_KEYS = Object.freeze({
    running: 'sidebarMonitor.status.running',
    approval: 'sidebarMonitor.status.approval',
    unread: 'sidebarMonitor.status.unread',
  });

  const prefs = {
    runningGroup: Boolean(Hakiaura.getPref(PREF_KEYS.runningGroup, false)),
    runningGlow: Boolean(Hakiaura.getPref(PREF_KEYS.runningGlow, false)),
    windowBadge: Boolean(Hakiaura.getPref(PREF_KEYS.windowBadge, true)),
    datePrefix: Boolean(Hakiaura.getPref(PREF_KEYS.datePrefix, false)),
  };

  let disposed = false;
  let syncTimer = null;
  let boundStore = null;
  let unsubRedux = null;

  const prevRunningIds = new Set();
  const unreadDoneIds = new Set();

  let monitorEl = null;
  let lastRenderSig = '';

  let titleObserver = null;
  let observedTitleEl = null;
  let headObserver = null;
  let writingTitle = false;
  let baseTitle = '';
  let lastAppliedTitle = '';
  let lastBadgeCount = 0;
  let hasModifiedTitle = false;

  let lastSnapshot = {
    prefs: { ...prefs },
    activeId: '',
    winFocused: true,
    summariesLoaded: false,
    badgeCount: 0,
    counts: { approval: 0, running: 0, unread: 0, total: 0 },
    items: [],
  };

  const stripBadgePrefix = (raw) => String(raw || '').replace(BADGE_PREFIX_RE, '');

  const initBaseTitle = () => {
    const current = typeof document.title === 'string' ? document.title : '';
    baseTitle = stripBadgePrefix(current);
    lastAppliedTitle = current;
  };
  initBaseTitle();

  const extractTimestampMs = (raw) => {
    if (raw === null || raw === undefined || raw === false || raw === '') return 0;
    if (typeof raw === 'number') {
      return Number.isFinite(raw) && raw > 0 ? raw : 0;
    }
    if (typeof raw === 'bigint') {
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return 0;
      const parsed = Date.parse(trimmed);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    if (typeof raw === 'object') {
      const rawSec = raw.seconds;
      if (rawSec !== undefined && rawSec !== null && rawSec !== '') {
        const sec = Number(rawSec);
        if (!Number.isFinite(sec)) return 0;
        const rawNanos = raw.nanos;
        const nanos = rawNanos !== undefined && rawNanos !== null ? Number(rawNanos) : 0;
        const ms = sec * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0);
        return Number.isFinite(ms) && ms > 0 ? ms : 0;
      }
      if (typeof raw.toMillis === 'function') {
        try {
          const ms = Number(raw.toMillis());
          return Number.isFinite(ms) && ms > 0 ? ms : 0;
        } catch {
          return 0;
        }
      }
    }
    return 0;
  };

  const formatMmDd = (ms) => {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${mm}-${dd}`;
  };

  const toPendingWorkingSet = (raw) => {
    const out = new Set();
    if (!raw) return out;
    if (raw instanceof Set) {
      for (const id of raw) {
        if (typeof id === 'string' && id) out.add(id);
      }
      return out;
    }
    if (Array.isArray(raw)) {
      for (let i = 0; i < raw.length; i += 1) {
        const id = raw[i];
        if (typeof id === 'string' && id) out.add(id);
      }
      return out;
    }
    if (typeof raw === 'object') {
      const keys = Object.keys(raw);
      for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (key && raw[key]) out.add(key);
      }
    }
    return out;
  };

  const collectDomRunningIds = () => {
    const out = new Set();
    const spinners = document.querySelectorAll(
      '[data-testid="conversation-row-sidebar"] [data-testid="status-loading-spinner"]'
    );
    for (let i = 0; i < spinners.length; i += 1) {
      const row = spinners[i].closest?.('[data-testid="conversation-row-sidebar"]');
      const id = row?.getAttribute?.('data-cascade-id');
      if (id) out.add(id);
    }
    return out;
  };

  const isWindowFocused = () => {
    if (document.hidden) return false;
    return typeof document.hasFocus === 'function' ? Boolean(document.hasFocus()) : true;
  };

  const getStore = () => {
    let store = null;
    try {
      store = Hakiaura.findHostReduxStore?.() || null;
    } catch {
      store = null;
    }
    if (store !== boundStore) {
      try {
        unsubRedux?.();
      } catch {}
      unsubRedux = null;
      boundStore = store;
      if (store && typeof store.subscribe === 'function') {
        try {
          unsubRedux = store.subscribe(() => {
            scheduleSync();
          });
        } catch {
          unsubRedux = null;
        }
      }
    }
    return boundStore;
  };

  const readTitleFallbackFromDom = (id) => {
    if (!id) return '';
    try {
      const esc = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(id)
        : id.replace(/["\\]/g, '\\$&');
      const row = document.querySelector(`[data-testid="conversation-row-sidebar"][data-cascade-id="${esc}"]`);
      const text = row?.querySelector?.('span.truncate')?.textContent;
      return typeof text === 'string' ? text.trim() : '';
    } catch {
      return '';
    }
  };

  const cssEscapeId = (id) => (
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(id)
      : String(id).replace(/["\\]/g, '\\$&')
  );

  const navigateToConversation = (id) => {
    if (!id) return;
    try {
      const row = document.querySelector(
        `[data-testid="conversation-row-sidebar"][data-cascade-id="${cssEscapeId(id)}"]`
      );
      if (row && typeof row.click === 'function') {
        row.click();
        return;
      }
    } catch {}
    try {
      const target = `/c/${encodeURIComponent(id)}${window.location.search || ''}`;
      if (`${window.location.pathname}${window.location.search || ''}` !== target) {
        window.history.pushState({}, '', target);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    } catch {}
  };

  const applyTitleBadge = (count) => {
    lastBadgeCount = count;
    const desired = prefs.windowBadge && count > 0 ? `(${count}) ${baseTitle}` : baseTitle;
    if (document.title !== desired) {
      writingTitle = true;
      try {
        document.title = desired;
        lastAppliedTitle = desired;
        if (prefs.windowBadge && count > 0) hasModifiedTitle = true;
      } catch {
        // ignore title write errors
      } finally {
        writingTitle = false;
      }
    } else {
      lastAppliedTitle = desired;
    }
  };

  const handleHostTitleChange = () => {
    if (disposed || writingTitle) return;
    const raw = typeof document.title === 'string' ? document.title : '';
    if (raw === lastAppliedTitle) return;
    baseTitle = stripBadgePrefix(raw);
    if (prefs.windowBadge && lastBadgeCount > 0) {
      applyTitleBadge(lastBadgeCount);
    } else {
      lastAppliedTitle = raw;
    }
  };

  const attachTitleObserver = () => {
    if (disposed || typeof MutationObserver !== 'function') return;
    const titleEl = document.querySelector('head > title') || document.querySelector('title');
    if (titleEl && titleEl !== observedTitleEl) {
      try {
        titleObserver?.disconnect();
      } catch {}
      observedTitleEl = titleEl;
      titleObserver = new MutationObserver(() => {
        handleHostTitleChange();
      });
      try {
        titleObserver.observe(titleEl, {
          childList: true,
          characterData: true,
          subtree: true,
        });
      } catch {}
    }
    if (!titleEl && document.head && !headObserver) {
      headObserver = new MutationObserver(() => {
        if (disposed) return;
        const found = document.querySelector('head > title') || document.querySelector('title');
        if (found) {
          attachTitleObserver();
          handleHostTitleChange();
          try {
            headObserver?.disconnect();
          } catch {}
          headObserver = null;
        }
      });
      try {
        headObserver.observe(document.head, { childList: true });
      } catch {}
    }
  };

  const findMountPoint = () => {
    const list = document.querySelector('[data-testid="conversation-list-sidebar"]');
    if (!list || !list.parentElement) return null;
    let child = list;
    let node = list.parentElement;
    let firstFlexCol = null;
    while (node && node !== document.body && node !== document.documentElement) {
      const containsTopNav = typeof node.querySelector === 'function'
        && Boolean(node.querySelector('[data-testid="sidebar-navigation-items"]'));
      if (containsTopNav) break;
      const cls = node.classList;
      if (cls && cls.contains('flex-col')) {
        const isScroller = cls.contains('overflow-y-auto') || cls.contains('overflow-auto');
        if (!isScroller) {
          return { container: node, before: child };
        }
        if (!firstFlexCol) firstFlexCol = { container: node, before: child };
      }
      child = node;
      node = node.parentElement;
    }
    return firstFlexCol;
  };

  const ensureMonitorEl = () => {
    if (!monitorEl) {
      monitorEl = document.createElement('section');
      monitorEl.className = MONITOR_CLASS;
      monitorEl.setAttribute('data-hakiaura-own', '1');
      monitorEl.hidden = true;
    }
    monitorEl.setAttribute('aria-label', t('sidebarMonitor.groupTitle'));
    return monitorEl;
  };

  const hideMonitor = () => {
    if (!monitorEl) return;
    if (!monitorEl.hidden) monitorEl.hidden = true;
    if (monitorEl.childNodes.length > 0) monitorEl.replaceChildren();
    lastRenderSig = '';
  };

  const renderMonitorGroup = (items, activeId) => {
    if (!prefs.runningGroup || items.length === 0) {
      hideMonitor();
      return;
    }
    const mount = findMountPoint();
    if (!mount) {
      hideMonitor();
      return;
    }
    const el = ensureMonitorEl();
    if (el.parentElement !== mount.container || el.nextSibling !== mount.before) {
      try {
        mount.container.insertBefore(el, mount.before);
      } catch {
        hideMonitor();
        return;
      }
    }

    const localeId = I18n?.getLocale?.() || '';
    const unreadCount = unreadDoneIds.size;
    let sig = `${localeId}|${unreadCount > 0 ? 1 : 0}|${activeId}`;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      sig += `\n${it.id}|${it.state}|${it.title}`;
    }

    if (sig === lastRenderSig && !el.hidden) return;
    lastRenderSig = sig;
    el.hidden = false;

    const header = document.createElement('div');
    header.className = 'hakiaura-sidebar-monitor-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'hakiaura-sidebar-monitor-header-left';

    const heading = document.createElement('span');
    heading.className = 'hakiaura-sidebar-monitor-heading';
    heading.textContent = t('sidebarMonitor.groupTitle');

    const countPill = document.createElement('span');
    countPill.className = 'hakiaura-sidebar-monitor-count';
    countPill.textContent = String(items.length);

    titleWrap.append(heading, countPill);
    header.appendChild(titleWrap);

    if (unreadCount > 0) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'hakiaura-sidebar-monitor-clear';
      clearBtn.textContent = t('sidebarMonitor.clearUnread');
      clearBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        markAllRead();
      });
      header.appendChild(clearBtn);
    }

    const listEl = document.createElement('div');
    listEl.className = 'hakiaura-sidebar-monitor-list';
    listEl.setAttribute('role', 'list');

    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      const rowBtn = document.createElement('button');
      rowBtn.type = 'button';
      rowBtn.className = 'hakiaura-sidebar-monitor-row';
      rowBtn.setAttribute('role', 'listitem');
      rowBtn.setAttribute('data-state', it.state);
      rowBtn.setAttribute('data-cascade-id', it.id);
      if (it.id === activeId) rowBtn.classList.add('is-active');

      const dot = document.createElement('span');
      dot.className = 'hakiaura-sidebar-monitor-dot';
      dot.setAttribute('aria-hidden', 'true');

      const title = document.createElement('span');
      title.className = 'hakiaura-sidebar-monitor-title';
      title.textContent = it.title;
      title.title = it.title;

      const badge = document.createElement('span');
      badge.className = 'hakiaura-sidebar-monitor-badge';
      badge.textContent = t(STATUS_LABEL_KEYS[it.state] || STATUS_LABEL_KEYS.running);

      rowBtn.append(dot, title, badge);
      rowBtn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (unreadDoneIds.delete(it.id)) {
          lastRenderSig = '';
          sync();
        }
        navigateToConversation(it.id);
      });
      listEl.appendChild(rowBtn);
    }

    el.replaceChildren(header, listEl);
  };

  const applyRowGlow = (stateById) => {
    if (!prefs.runningGlow) {
      const existing = document.querySelectorAll(`[${MONITOR_STATE_ATTR}]`);
      for (let i = 0; i < existing.length; i += 1) {
        existing[i].removeAttribute(MONITOR_STATE_ATTR);
      }
      return;
    }
    const rows = document.querySelectorAll('[data-testid="conversation-row-sidebar"]');
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const id = row.getAttribute('data-cascade-id');
      const state = id ? stateById.get(id) : '';
      if (state) {
        if (row.getAttribute(MONITOR_STATE_ATTR) !== state) {
          row.setAttribute(MONITOR_STATE_ATTR, state);
        }
      } else if (row.hasAttribute(MONITOR_STATE_ATTR)) {
        row.removeAttribute(MONITOR_STATE_ATTR);
      }
    }
  };

  const applyDatePrefixes = (datePrefixById) => {
    const legacy = document.querySelectorAll(`[${DATE_PREFIX_ATTR}]`);
    for (let i = 0; i < legacy.length; i += 1) {
      legacy[i].removeAttribute(DATE_PREFIX_ATTR);
    }
    if (!prefs.datePrefix) {
      const existing = document.querySelectorAll(`[${DATE_REPLACE_ATTR}]`);
      for (let i = 0; i < existing.length; i += 1) {
        existing[i].removeAttribute(DATE_REPLACE_ATTR);
      }
      return;
    }
    const rows = document.querySelectorAll('[data-testid="conversation-row-sidebar"]');
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const timeEl = row.querySelector('.agy-row-status span[data-screenshot-volatile]');
      if (!timeEl) continue;
      const id = row.getAttribute('data-cascade-id');
      const dateStr = id ? datePrefixById.get(id) : '';
      const isOld = RELATIVE_OLD_RE.test((timeEl.textContent || '').trim());
      if (isOld && dateStr) {
        if (timeEl.getAttribute(DATE_REPLACE_ATTR) !== dateStr) {
          timeEl.setAttribute(DATE_REPLACE_ATTR, dateStr);
        }
      } else if (timeEl.hasAttribute(DATE_REPLACE_ATTR)) {
        timeEl.removeAttribute(DATE_REPLACE_ATTR);
      }
    }
  };

  const sync = () => {
    if (disposed || Hakiaura.destroyed) return lastSnapshot;
    attachTitleObserver();

    const store = getStore();
    let state = null;
    try {
      state = store?.getState?.() || null;
    } catch {
      state = null;
    }

    const rawSummaries = state?.trajectorySummaries?.summaries;
    const summariesLoaded = Boolean(rawSummaries && typeof rawSummaries === 'object');
    const pendingWorking = toPendingWorkingSet(state?.trajectorySummaries?.pendingWorking);
    const activeId = (
      state?.conversation?.convoState?.cascadeId
      || Hakiaura.resolveActiveCascadeId?.()
      || ''
    );
    const winFocused = isWindowFocused();
    const domRunningIds = collectDomRunningIds();

    const stateById = new Map();
    const datePrefixById = new Map();
    const metaById = new Map();
    const currentRunningIds = new Set();
    const currentApprovalIds = new Set();
    const nextPrevRunningIds = new Set();

    const untitledLabel = t('sidebarMonitor.untitled');

    if (summariesLoaded) {
      const ids = Object.keys(rawSummaries);
      for (let i = 0; i < ids.length; i += 1) {
        const id = ids[i];
        const item = rawSummaries[id];
        if (!item || typeof item !== 'object') continue;

        const createdMs = extractTimestampMs(item.createdTime);
        const lastModifiedMs = extractTimestampMs(item.lastModifiedTime) || createdMs;
        const datePrefix = formatMmDd(createdMs || lastModifiedMs);
        if (datePrefix) datePrefixById.set(id, datePrefix);

        const waitingSteps = Array.isArray(item.waitingSteps) ? item.waitingSteps : [];
        const isApproval = (
          waitingSteps.length > 0
          || item.status === 3
          || item.status === 'CASCADE_RUN_STATUS_WAITING_FOR_USER'
        );

        // Skip hidden internal subagent trajectories unless awaiting approval
        if (item.parentCascadeId && !isApproval) continue;

        const isRunning = (
          item.status === 2
          || item.status === 'CASCADE_RUN_STATUS_RUNNING'
          || pendingWorking.has(id)
          || domRunningIds.has(id)
        );

        if (isApproval) currentApprovalIds.add(id);
        if (isRunning) currentRunningIds.add(id);
        if (isRunning || (prevRunningIds.has(id) && isApproval)) {
          nextPrevRunningIds.add(id);
        }

        const rawTitle = typeof item.summary === 'string' ? item.summary.trim() : '';
        metaById.set(id, {
          id,
          title: rawTitle || untitledLabel,
          createdMs,
          lastModifiedMs,
          datePrefix,
        });
      }
    }

    // Merge DOM spinner detections for conversations not yet present in Redux summaries
    for (const id of domRunningIds) {
      if (!currentRunningIds.has(id)) currentRunningIds.add(id);
      if (!nextPrevRunningIds.has(id)) nextPrevRunningIds.add(id);
      if (!metaById.has(id)) {
        const domTitle = readTitleFallbackFromDom(id);
        metaById.set(id, {
          id,
          title: domTitle || untitledLabel,
          createdMs: 0,
          lastModifiedMs: Date.now(),
          datePrefix: datePrefixById.get(id) || '',
        });
      }
    }

    // Detect running -> idle transitions for unread tracking
    for (const id of prevRunningIds) {
      if (currentRunningIds.has(id) || currentApprovalIds.has(id)) continue;
      if (summariesLoaded && !Object.prototype.hasOwnProperty.call(rawSummaries, id)) {
        unreadDoneIds.delete(id);
        continue;
      }
      if (id !== activeId || !winFocused) {
        unreadDoneIds.add(id);
      }
    }

    // Clear unread for anything currently running/waiting, deleted, or actively viewed in a focused window
    for (const id of Array.from(unreadDoneIds)) {
      if (currentRunningIds.has(id) || currentApprovalIds.has(id)) {
        unreadDoneIds.delete(id);
      } else if (summariesLoaded && !Object.prototype.hasOwnProperty.call(rawSummaries, id)) {
        unreadDoneIds.delete(id);
      }
    }
    if (activeId && winFocused) {
      unreadDoneIds.delete(activeId);
    }

    // Update previous running tracker in place
    prevRunningIds.clear();
    for (const id of nextPrevRunningIds) prevRunningIds.add(id);

    // Resolve final priority state per ID: approval > running > unread
    for (const id of unreadDoneIds) stateById.set(id, 'unread');
    for (const id of currentRunningIds) stateById.set(id, 'running');
    for (const id of currentApprovalIds) stateById.set(id, 'approval');

    const items = [];
    let approvalCount = 0;
    let runningCount = 0;
    let unreadCount = 0;

    for (const [id, st] of stateById.entries()) {
      if (st === 'approval') approvalCount += 1;
      else if (st === 'running') runningCount += 1;
      else if (st === 'unread') unreadCount += 1;

      const meta = metaById.get(id);
      const title = meta?.title || readTitleFallbackFromDom(id) || untitledLabel;
      items.push({
        id,
        title,
        state: st,
        createdMs: meta?.createdMs || 0,
        lastModifiedMs: meta?.lastModifiedMs || 0,
        datePrefix: meta?.datePrefix || datePrefixById.get(id) || '',
        isActive: id === activeId,
      });
    }

    items.sort((a, b) => {
      const pa = STATE_PRIORITY[a.state] ?? 9;
      const pb = STATE_PRIORITY[b.state] ?? 9;
      if (pa !== pb) return pa - pb;
      if (b.lastModifiedMs !== a.lastModifiedMs) return b.lastModifiedMs - a.lastModifiedMs;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    // Badge count = distinct unreadDoneIds + distinct approval IDs not actively viewed in focused window
    const badgeIds = new Set(unreadDoneIds);
    for (const id of currentApprovalIds) {
      if (id === activeId && winFocused) continue;
      badgeIds.add(id);
    }
    const badgeCount = badgeIds.size;

    renderMonitorGroup(items, activeId);
    applyRowGlow(stateById);
    applyDatePrefixes(datePrefixById);
    applyTitleBadge(badgeCount);

    lastSnapshot = {
      prefs: { ...prefs },
      activeId,
      winFocused,
      summariesLoaded,
      badgeCount,
      counts: {
        approval: approvalCount,
        running: runningCount,
        unread: unreadCount,
        total: items.length,
      },
      items,
    };
    return lastSnapshot;
  };

  const scheduleSync = () => {
    if (disposed || Hakiaura.destroyed || syncTimer !== null) return;
    syncTimer = setTimeout(() => {
      syncTimer = null;
      sync();
    }, DEBOUNCE_MS);
  };

  const markAllRead = () => {
    if (unreadDoneIds.size === 0) return;
    unreadDoneIds.clear();
    lastRenderSig = '';
    sync();
  };

  const getSnapshot = () => ({
    prefs: { ...lastSnapshot.prefs },
    activeId: lastSnapshot.activeId,
    winFocused: lastSnapshot.winFocused,
    summariesLoaded: lastSnapshot.summariesLoaded,
    badgeCount: lastSnapshot.badgeCount,
    counts: { ...lastSnapshot.counts },
    items: lastSnapshot.items.map((it) => ({ ...it })),
  });

  const onWindowFocus = () => {
    scheduleSync();
  };

  const onWindowBlur = () => {
    scheduleSync();
  };

  const onVisibilityChange = () => {
    scheduleSync();
  };

  const unsubPrefs = [
    Hakiaura.onPrefChange(PREF_KEYS.runningGroup, (val) => {
      prefs.runningGroup = Boolean(val);
      lastRenderSig = '';
      sync();
    }),
    Hakiaura.onPrefChange(PREF_KEYS.runningGlow, (val) => {
      prefs.runningGlow = Boolean(val);
      sync();
    }),
    Hakiaura.onPrefChange(PREF_KEYS.windowBadge, (val) => {
      prefs.windowBadge = Boolean(val);
      sync();
    }),
    Hakiaura.onPrefChange(PREF_KEYS.datePrefix, (val) => {
      prefs.datePrefix = Boolean(val);
      sync();
    }),
  ];

  const unsubSync = Hakiaura.subscribeSync(() => {
    if (!boundStore) getStore();
    scheduleSync();
  });

  const unsubLocale = I18n?.onLocaleChange?.(() => {
    lastRenderSig = '';
    if (monitorEl) monitorEl.setAttribute('aria-label', t('sidebarMonitor.groupTitle'));
    sync();
  }) || null;

  window.addEventListener('focus', onWindowFocus);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibilityChange);

  Hakiaura.sidebarMonitor = {
    getSnapshot,
    formatMmDd,
    extractTimestampMs,
    markAllRead,
    sync,
  };

  sync();

  Hakiaura.registerCleanup(() => {
    disposed = true;
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    try { unsubRedux?.(); } catch {}
    unsubRedux = null;
    boundStore = null;
    try { unsubSync?.(); } catch {}
    try { unsubLocale?.(); } catch {}
    for (let i = 0; i < unsubPrefs.length; i += 1) {
      try { unsubPrefs[i]?.(); } catch {}
    }
    unsubPrefs.length = 0;
    window.removeEventListener('focus', onWindowFocus);
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    try { titleObserver?.disconnect(); } catch {}
    titleObserver = null;
    observedTitleEl = null;
    try { headObserver?.disconnect(); } catch {}
    headObserver = null;

    if (monitorEl) {
      try { monitorEl.remove(); } catch {}
      monitorEl = null;
    }
    lastRenderSig = '';

    const stateRows = document.querySelectorAll(`[${MONITOR_STATE_ATTR}]`);
    for (let i = 0; i < stateRows.length; i += 1) {
      stateRows[i].removeAttribute(MONITOR_STATE_ATTR);
    }
    const dateEls = document.querySelectorAll(`[${DATE_PREFIX_ATTR}]`);
    for (let i = 0; i < dateEls.length; i += 1) {
      dateEls[i].removeAttribute(DATE_PREFIX_ATTR);
    }
    const dateReplaceEls = document.querySelectorAll(`[${DATE_REPLACE_ATTR}]`);
    for (let i = 0; i < dateReplaceEls.length; i += 1) {
      dateReplaceEls[i].removeAttribute(DATE_REPLACE_ATTR);
    }

    if (hasModifiedTitle && typeof baseTitle === 'string' && document.title !== baseTitle) {
      writingTitle = true;
      try {
        document.title = baseTitle;
      } catch {}
      writingTitle = false;
    }

    prevRunningIds.clear();
    unreadDoneIds.clear();

    try {
      delete Hakiaura.sidebarMonitor;
    } catch {}
  });
})();
