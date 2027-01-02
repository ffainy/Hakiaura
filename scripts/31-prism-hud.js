/*
 * Hakiaura × Hakiprism Composer Telemetry HUD & Popover
 * - Strictly conditional: mounts ONLY when Hakiprism sidecar (`hakiprism/prism`) is
 *   installed & enabled AND the `prismHud` preference is on (auto-enabled on detection).
 * - Zero duplicate computation: consumes single-source telemetry from Hakiprism via the
 *   Hakiaura Node sidecar bridge (ETag-cached, zero background polling while idle/hidden).
 * - Replaces the duplicate native context ring inside the composer footer while active,
 *   adapts smoothly across wide / compact / minimal footer widths, and opens a 3-tab
 *   frosted-glass inspector with direct jumps to Hakiprism Session & Global Overview.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'prismHud';
  const PRISM_SIDECAR_ID = 'hakiprism/prism';
  const HUD_CLASS = 'hakiaura-prism-hud';
  const POPOVER_CLASS = 'hakiaura-prism-popover';
  const FOOTER_ACTIVE_ATTR = 'data-hakiaura-prism-hud';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 6; // r = 6 -> ~37.70

  const REFRESH_RUNNING_MS = 3500;
  const LS_THROTTLE_MS = 3200;

  let prefEnabled = Boolean(Hakiaura.getPref(PREF_KEY, true));
  let prismInfo = { installed: false, enabled: false, running: false, baseUrl: '', meta: null };
  let snapshot = Hakiaura.getPrismHud?.() || null;
  let activeCid = '';
  let lastFetchAt = 0;
  let lastFetchedCid = '';
  let loading = false;

  let popoverEl = null;
  let popoverAnchorEl = null;
  let popoverTab = 'context'; // 'speed' | 'tokens' | 'context' | 'quota'
  let ctxBarMode = 'window'; // 'window' | 'relative'
  let popoverOpen = false;
  let expandedSecondaryPools = new Set();
  let runningTimer = null;
  let navRetryTimer = null;

  const mountedFooters = new Map(); // footer -> { el, resizeUnsub }

  const HOST_GROUP_LABEL_KEY = {
    systemPrompt: 'prismHud.ctx.group.systemPrompt',
    tools: 'prismHud.ctx.group.tools',
    mcpTools: 'prismHud.ctx.group.mcpTools',
    rules: 'prismHud.ctx.group.rules',
    skills: 'prismHud.ctx.group.skills',
    plugins: 'prismHud.ctx.group.plugins',
    subagents: 'prismHud.ctx.group.subagents',
    chatMessages: 'prismHud.ctx.group.chatMessages',
    other: 'prismHud.ctx.group.other',
  };
  const HOST_FIXED_IDS = new Set(['systemPrompt', 'tools', 'mcpTools', 'rules', 'skills', 'plugins']);

  const BAND_LABEL_KEY = {
    system: 'prismHud.ctx.band.system',
    tools: 'prismHud.ctx.band.tools',
    injected: 'prismHud.ctx.band.injected',
    user: 'prismHud.ctx.band.user',
    assistant: 'prismHud.ctx.band.assistant',
    toolIo: 'prismHud.ctx.band.toolIo',
  };
  const BAND_FIXED_IDS = new Set(['system', 'tools']);

  const ICON_SPEED =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M1.5 8.5h2.6l1.7-4.3 2.5 7.6 1.9-4.5 1.3 1.2h3"/>' +
    '</svg>';

  const ICON_TOKENS =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<ellipse cx="8" cy="3.5" rx="5.2" ry="2"/>' +
    '<path d="M2.8 3.5v4.5c0 1.1 2.33 2 5.2 2s5.2-.9 5.2-2V3.5"/>' +
    '<path d="M2.8 8v4.5c0 1.1 2.33 2 5.2 2s5.2-.9 5.2-2V8"/>' +
    '</svg>';

  const ICON_REFRESH =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/>' +
    '<path d="M13.5 2.5v3.2h-3.2"/>' +
    '</svg>';

  const ICON_ARROW_RIGHT =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M6 3.5 10.5 8 6 12.5"/>' +
    '</svg>';

  const ICON_PRISM =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' +
    '<polygon points="8,2.2 13.5,13 2.5,13"/>' +
    '<path d="M8 2.2v10.8" opacity="0.45"/>' +
    '</svg>';

  const ICON_CLOCK =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="8" cy="8" r="5.8"/>' +
    '<path d="M8 4.8V8l2.2 1.4"/>' +
    '</svg>';

  const ICON_CALENDAR =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="2.2" y="3.2" width="11.6" height="10.4" rx="1.8"/>' +
    '<path d="M5.2 2v2.4M10.8 2v2.4M2.2 6.8h11.6"/>' +
    '</svg>';

  const ICON_QUOTA =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3.2 11.4a5.6 5.6 0 1 1 9.6 0"/>' +
    '<path d="M8 8.4 10.6 5.8"/>' +
    '<circle cx="8" cy="8.6" r="1.1" fill="currentColor" stroke="none"/>' +
    '</svg>';

  const formatCompactTokens = (n) => {
    const val = Number(n);
    if (!Number.isFinite(val) || val < 0) return '—';
    if (val >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}B`;
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
    return String(Math.round(val));
  };

  const formatSignedCompactTokens = (n) => {
    const val = Number(n);
    if (!Number.isFinite(val)) return '—';
    if (val === 0) return '0';
    const prefix = val > 0 ? '+' : '-';
    return `${prefix}${formatCompactTokens(Math.abs(val))}`;
  };

  const formatExactTokens = (n) => {
    const val = Number(n);
    if (!Number.isFinite(val) || val < 0) return '—';
    return Math.round(val).toLocaleString('en-US');
  };

  const formatTps = (n) => {
    const val = Number(n);
    if (!Number.isFinite(val) || val <= 0) return '—';
    return val.toFixed(1);
  };

  const formatPct = (n, decimals = 1) => {
    const val = Number(n);
    if (!Number.isFinite(val)) return '—';
    return `${val.toFixed(decimals)}%`;
  };

  const formatDurationMs = (ms) => {
    const val = Number(ms);
    if (!Number.isFinite(val) || val <= 0) return '—';
    const sec = val / 1000;
    if (sec < 60) return t('prismHud.dur.sec', { sec: sec < 10 ? sec.toFixed(2) : sec.toFixed(1) });
    const totalSec = Math.round(sec);
    const mins = Math.floor(totalSec / 60);
    const remSec = totalSec % 60;
    if (mins < 60) {
      return remSec > 0
        ? t('prismHud.dur.minSec', { min: mins, sec: remSec })
        : t('prismHud.dur.min', { min: mins });
    }
    const hrs = Math.floor(mins / 60);
    const remMin = mins % 60;
    return t('prismHud.dur.hourMin', { hour: hrs, min: remMin });
  };

  const formatResetCountdown = (ms) => {
    const val = Number(ms);
    if (!Number.isFinite(val) || val <= 0) return '';
    const totalMins = Math.max(1, Math.round(val / 60_000));
    if (totalMins < 60) return `${totalMins}m`;
    const totalHrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (totalHrs < 24) return mins > 0 ? `${totalHrs}h ${mins}m` : `${totalHrs}h`;
    const days = Math.floor(totalHrs / 24);
    const hrs = totalHrs % 24;
    if (mins > 0 && days < 7) return `${days}d ${hrs}h ${mins}m`;
    return hrs > 0 ? `${days}d ${hrs}h` : `${days}d`;
  };

  const buildRingSvg = (pct, tone) => {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    const offset = RING_CIRCUMFERENCE * (1 - clamped / 100);
    const fillCircle =
      clamped > 0
        ? `<circle class="hakiaura-ph-ring-fill" cx="8" cy="8" r="6" fill="none" stroke-width="2" stroke-linecap="round" ` +
          `stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 8 8)"/>`
        : '';
    return (
      `<svg class="hakiaura-ph-ring" data-tone="${tone}" viewBox="0 0 16 16" aria-hidden="true">` +
      '<circle class="hakiaura-ph-ring-track" cx="8" cy="8" r="6" fill="none" stroke-width="2"/>' +
      fillCircle +
      '</svg>'
    );
  };

  const classifyContextTone = (pct) => {
    const val = Number(pct) || 0;
    if (val >= 80) return 'critical';
    if (val >= 60) return 'warn';
    return 'normal';
  };

  const classifyQuotaTone = (health, remainingPct) => {
    if (health === 'depleted' || health === 'critical') return 'critical';
    if (health === 'tight') return 'warn';
    if (health === 'healthy') return 'normal';
    const val = Number(remainingPct);
    if (!Number.isFinite(val)) return 'normal';
    if (val <= 15) return 'critical';
    if (val <= 35) return 'warn';
    return 'normal';
  };

  const getActiveModelHint = () => {
    if (activeCid && snapshot?.found && snapshot?.conversationId === activeCid && snapshot?.context?.model) {
      return String(snapshot.context.model);
    }
    const btn = document.querySelector('[data-testid="model-selector-trigger"]');
    return String(btn?.getAttribute?.('data-model-label') || btn?.textContent || '').trim();
  };

  const resolveActivePoolFamily = () => {
    const lower = getActiveModelHint().toLowerCase();
    if (/\b(claude|opus|sonnet|haiku|gpt|openai|anthropic)\b/.test(lower)) return '3p';
    if (/\bargon\b/.test(lower)) return 'gemini-argon';
    return 'gemini';
  };

  const isHudActive = () =>
    Boolean(prefEnabled && prismInfo.enabled && prismInfo.running && prismInfo.baseUrl);

  const shouldPollNow = () => {
    if (Hakiaura.destroyed || !isHudActive()) return false;
    if (document.hidden || Hakiaura.isWindowSleeping?.()) return false;
    return true;
  };

  const requestRefresh = ({ force = false, includeTotals = true, includeQuota = true } = {}) => {
    if (!isHudActive()) return false;
    const cid = Hakiaura.resolveActiveCascadeId?.() || '';
    const now = Date.now();
    if (!force && cid === lastFetchedCid && now - lastFetchAt < 1800) return false;
    lastFetchAt = now;
    lastFetchedCid = cid;
    loading = true;
    const sent = Hakiaura.requestPrismHud?.({
      baseUrl: prismInfo.baseUrl,
      conversationId: cid,
      force,
      includeTotals,
      includeQuota,
    });
    if (!sent) loading = false;
    return Boolean(sent);
  };

  const scheduleRunningPoll = () => {
    if (runningTimer !== null) {
      clearTimeout(runningTimer);
      runningTimer = null;
    }
    if (!shouldPollNow()) return;
    const isRunning = snapshot?.status === 'running' || Hakiaura.getLsState?.()?.focused?.status === 'running';
    if (!popoverOpen && !isRunning) return;
    runningTimer = setTimeout(() => {
      runningTimer = null;
      if (!shouldPollNow()) return;
      requestRefresh({
        force: false,
        includeTotals: popoverOpen && popoverTab === 'tokens',
        includeQuota: popoverOpen && popoverTab === 'quota',
      });
    }, REFRESH_RUNNING_MS);
  };

  const updateFooterDensity = (footer, hudEl) => {
    if (!footer || !hudEl || !footer.isConnected) return;
    const width = footer.getBoundingClientRect().width;
    if (width <= 0) return;
    let density = 'full';
    if (width < 560) density = 'minimal';
    else if (width < 760) density = 'compact';
    if (hudEl.getAttribute('data-hud-density') !== density) {
      hudEl.setAttribute('data-hud-density', density);
    }
  };

  const renderHudBar = (hudEl) => {
    if (!hudEl || !hudEl.isConnected) return;
    const hasSession = Boolean(activeCid && snapshot?.found && snapshot?.conversationId === activeCid);
    hudEl.setAttribute('data-has-session', hasSession ? '1' : '0');

    const speedBtn = hudEl.querySelector('[data-ph-seg="speed"]');
    const tokensBtn = hudEl.querySelector('[data-ph-seg="tokens"]');
    const ctxBtn = hudEl.querySelector('[data-ph-seg="context"]');
    const quotaBtn = hudEl.querySelector('[data-ph-seg="quota"]');

    if (speedBtn) {
      const tps = hasSession ? (snapshot?.speed?.latestTps ?? snapshot?.speed?.avgTps ?? null) : null;
      const valEl = speedBtn.querySelector('.hakiaura-ph-val');
      const unitEl = speedBtn.querySelector('.hakiaura-ph-unit');
      if (valEl) valEl.textContent = formatTps(tps);
      if (unitEl) unitEl.textContent = 'tok/s';
      speedBtn.classList.toggle('is-active', popoverOpen && popoverTab === 'speed');
      speedBtn.title = t('prismHud.tip.speed');
    }

    if (tokensBtn) {
      const sess = hasSession ? snapshot?.tokens?.session : null;
      const valEl = tokensBtn.querySelector('.hakiaura-ph-val');
      const subEl = tokensBtn.querySelector('.hakiaura-ph-sub');
      if (valEl) valEl.textContent = sess ? `${formatCompactTokens(sess.totalTokens)} tok` : '—';
      if (subEl) {
        subEl.textContent =
          sess && sess.cacheHitRate !== null && sess.cacheHitRate !== undefined
            ? `${Number(sess.cacheHitRate).toFixed(1)}%`
            : '';
        subEl.hidden = !subEl.textContent;
      }
      tokensBtn.classList.toggle('is-active', popoverOpen && popoverTab === 'tokens');
      tokensBtn.title = t('prismHud.tip.tokens');
    }

    if (ctxBtn) {
      const ctxPct = hasSession ? Math.round(Number(snapshot?.context?.pressurePct || 0)) : 0;
      const tone = classifyContextTone(ctxPct);
      const ringHost = ctxBtn.querySelector('.hakiaura-ph-ring-host');
      const lblEl = ctxBtn.querySelector('.hakiaura-ph-ctx-label');
      const valEl = ctxBtn.querySelector('.hakiaura-ph-val');
      if (ringHost) {
        const key = `ctx|${ctxPct}|${tone}`;
        if (ringHost.dataset.ringKey !== key) {
          ringHost.dataset.ringKey = key;
          ringHost.innerHTML = buildRingSvg(ctxPct, tone);
        }
      }
      if (lblEl) lblEl.textContent = t('prismHud.bar.context');
      if (valEl) valEl.textContent = hasSession ? `${ctxPct}%` : '—';
      ctxBtn.classList.toggle('is-active', popoverOpen && popoverTab === 'context');
      ctxBtn.title = t('prismHud.tip.context');
    }

    if (quotaBtn) {
      const activeFam = resolveActivePoolFamily();
      const groups = Array.isArray(snapshot?.quota?.groups) ? snapshot.quota.groups : [];
      const grp = groups.find((g) => g.family === activeFam) || groups[0] || null;
      const w5h = grp?.windows?.['5h'];
      const wWeek = grp?.windows?.weekly;
      const has5h = Boolean(w5h?.available && Number.isFinite(Number(w5h.remainingPct)));
      const hasWeek = Boolean(wWeek?.available && Number.isFinite(Number(wWeek.remainingPct)));
      const rawQuotaPct = has5h ? Number(w5h.remainingPct) : hasWeek ? Number(wWeek.remainingPct) : null;
      const qPct = rawQuotaPct !== null ? Math.round(rawQuotaPct) : null;
      const tone = qPct !== null ? classifyQuotaTone(grp?.health, qPct) : 'normal';

      const iconEl = quotaBtn.querySelector('.hakiaura-ph-icon');
      const lblEl = quotaBtn.querySelector('.hakiaura-ph-quota-label');
      const valEl = quotaBtn.querySelector('.hakiaura-ph-val');
      if (iconEl) iconEl.setAttribute('data-tone', tone);
      if (lblEl) {
        if (!hasSession) lblEl.textContent = t('prismHud.bar.quota');
        else if (has5h) lblEl.textContent = t('prismHud.bar.quota5h');
        else if (hasWeek) lblEl.textContent = t('prismHud.quota.weekShort');
        else lblEl.textContent = t('prismHud.bar.quota');
      }
      if (valEl) valEl.textContent = qPct !== null ? `${qPct}%` : '—';
      quotaBtn.classList.toggle('is-active', popoverOpen && popoverTab === 'quota');
      quotaBtn.title = t('prismHud.tip.quota');
    }
  };

  const renderAllHudBars = () => {
    for (const [footer, rec] of mountedFooters.entries()) {
      if (!footer.isConnected || !rec.el.isConnected) continue;
      renderHudBar(rec.el);
    }
  };

  // ── Navigation to Hakiprism Session Side Panel & Global Full-Page View ────
  const sendNavigateToPrismIframe = (view, conversationId = '', tab = '') => {
    if (navRetryTimer !== null) {
      clearTimeout(navRetryTimer);
      navRetryTimer = null;
    }
    let attempts = 0;
    const trySend = () => {
      attempts += 1;
      const iframes = document.querySelectorAll('iframe');
      let delivered = false;
      for (let i = 0; i < iframes.length; i += 1) {
        const frame = iframes[i];
        const src = String(frame.getAttribute('src') || '').toLowerCase();
        const title = String(frame.getAttribute('title') || '').toLowerCase();
        if (!src.includes('hakiprism') && !src.includes('prism') && !title.includes('hakiprism')) continue;
        try {
          frame.contentWindow?.postMessage(
            {
              type: 'hakiaura-prism-navigate',
              view,
              conversationId: conversationId || '',
              tab: tab || '',
            },
            '*',
          );
          delivered = true;
        } catch {}
      }
      if (!delivered && attempts < 12 && !Hakiaura.destroyed) {
        navRetryTimer = setTimeout(trySend, 140);
      } else {
        navRetryTimer = null;
      }
    };
    navRetryTimer = setTimeout(trySend, 90);
  };

  const openPrismSessionView = (tab = '') => {
    const cid = Hakiaura.resolveActiveCascadeId?.() || snapshot?.conversationId || '';
    closePopover();
    Hakiaura.openSidecarPlugin?.(PRISM_SIDECAR_ID);
    sendNavigateToPrismIframe('session', cid, tab);
  };

  const openPrismGlobalView = () => {
    closePopover();
    // Prefer native AGY full-page MCP App link in the sidebar
    const directLink =
      document.querySelector('[data-testid="plugin-sidebar-mcp-app-item"][href*="prism_open"]') ||
      document.querySelector('a[href*="Hakiprism_prism"][href*="prism_open"]') ||
      document.querySelector('a[href*="prism_open"]');
    if (directLink && typeof directLink.click === 'function') {
      directLink.click();
      return;
    }
    // Fallback: open Hakiprism side panel and switch it to OverviewDashboard
    Hakiaura.openSidecarPlugin?.(PRISM_SIDECAR_ID);
    sendNavigateToPrismIframe('overview', '');
  };

  // ── Sparkline SVG Builder ──────────────────────────────────────────────────
  const buildSparklineSvg = (points) => {
    const w = 148;
    const h = 44;
    const padX = 4;
    const padY = 5;
    if (!Array.isArray(points) || points.length === 0) {
      return (
        `<svg class="hakiaura-ph-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true">` +
        `<line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" class="hakiaura-ph-spark-base"/>` +
        '</svg>'
      );
    }
    const vals = points.map((p) => Number(p.tps) || 0);
    const maxV = Math.max(...vals, 1);
    const minV = Math.min(...vals, maxV);
    const span = Math.max(maxV - minV, maxV * 0.25, 1);
    const coords = vals.map((v, idx) => {
      const x =
        vals.length === 1
          ? w - padX
          : padX + (idx / (vals.length - 1)) * (w - padX * 2);
      const norm = (v - Math.max(0, minV - span * 0.12)) / (span * 1.18);
      const y = h - padY - Math.max(0, Math.min(1, norm)) * (h - padY * 2);
      return [Number(x.toFixed(1)), Number(y.toFixed(1))];
    });

    const linePath = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
    const firstX = coords[0][0];
    const last = coords[coords.length - 1];
    const areaPath =
      coords.length >= 2
        ? `${linePath} L${last[0]} ${h - padY} L${firstX} ${h - padY} Z`
        : '';

    return (
      `<svg class="hakiaura-ph-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true">` +
      `<line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" class="hakiaura-ph-spark-base"/>` +
      (areaPath ? `<path d="${areaPath}" class="hakiaura-ph-spark-area"/>` : '') +
      (coords.length >= 2 ? `<path d="${linePath}" class="hakiaura-ph-spark-line"/>` : '') +
      `<circle cx="${last[0]}" cy="${last[1]}" r="3" class="hakiaura-ph-spark-dot"/>` +
      '</svg>'
    );
  };

  // ── Popover Tab Renderers ──────────────────────────────────────────────────
  const buildSpeedTabContent = (body) => {
    const spd = activeCid && snapshot?.found && snapshot?.conversationId === activeCid ? snapshot.speed : null;
    if (!spd) {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-ph-empty';
      empty.textContent = loading ? t('prismHud.loading') : t('prismHud.speed.empty');
      body.appendChild(empty);
      return;
    }

    const hero = document.createElement('div');
    hero.className = 'hakiaura-ph-speed-hero';

    const numWrap = document.createElement('div');
    numWrap.className = 'hakiaura-ph-big-num';
    const bigVal = document.createElement('span');
    bigVal.className = 'hakiaura-ph-big-val';
    bigVal.textContent = formatTps(spd.latestTps ?? spd.avgTps);
    const bigUnit = document.createElement('span');
    bigUnit.className = 'hakiaura-ph-big-unit';
    bigUnit.textContent = 'tok/s';
    numWrap.append(bigVal, bigUnit);

    const sparkWrap = document.createElement('div');
    sparkWrap.className = 'hakiaura-ph-spark-wrap';
    sparkWrap.innerHTML = buildSparklineSvg(spd.sparkline);

    hero.append(numWrap, sparkWrap);
    body.appendChild(hero);

    const grid = document.createElement('div');
    grid.className = 'hakiaura-ph-metric-grid';
    const addMetric = (label, value, unit = '') => {
      const cell = document.createElement('div');
      cell.className = 'hakiaura-ph-metric';
      const l = document.createElement('div');
      l.className = 'hakiaura-ph-metric-label';
      l.textContent = label;
      const v = document.createElement('div');
      v.className = 'hakiaura-ph-metric-val';
      const vMain = document.createElement('span');
      vMain.textContent = value;
      v.appendChild(vMain);
      if (unit) {
        const u = document.createElement('span');
        u.className = 'hakiaura-ph-metric-unit';
        u.textContent = unit;
        v.appendChild(u);
      }
      cell.append(l, v);
      grid.appendChild(cell);
    };

    const ttftSec = spd.medianTtftMs > 0 ? (spd.medianTtftMs / 1000).toFixed(2) : '—';
    addMetric(t('prismHud.speed.avg'), formatTps(spd.avgTps), 'tok/s');
    addMetric(t('prismHud.speed.ttft'), ttftSec, spd.medianTtftMs > 0 ? 's' : '');
    addMetric(t('prismHud.speed.peak'), formatTps(spd.peakTps), 'tok/s');
    body.appendChild(grid);

    const meta = document.createElement('div');
    meta.className = 'hakiaura-ph-meta-rows';

    const row1 = document.createElement('div');
    row1.className = 'hakiaura-ph-meta-row';
    const durSpan = document.createElement('span');
    durSpan.textContent = `${formatDurationMs(spd.activeMs)} / ${formatDurationMs(spd.streamingTotalMs)}`;
    const outSpan = document.createElement('span');
    outSpan.textContent =
      spd.exactOutputSplit && spd.responseOutputTokens > 0
        ? `${formatExactTokens(spd.responseOutputTokens)} / ${formatExactTokens(spd.outputTokens)} toks`
        : `${formatExactTokens(spd.outputTokens)} toks`;
    row1.append(durSpan, outSpan);

    const row2 = document.createElement('div');
    row2.className = 'hakiaura-ph-meta-row is-muted';
    const basisSpan = document.createElement('span');
    basisSpan.textContent =
      spd.rateBasis === 'response' ? t('prismHud.speed.basisResponse') : t('prismHud.speed.basisAll');
    const sampleSpan = document.createElement('span');
    sampleSpan.textContent = t('prismHud.speed.samples', {
      turns: spd.turns || 0,
      steps: spd.steps || 0,
      samples: spd.measuredCount || 0,
    });
    row2.append(basisSpan, sampleSpan);

    meta.append(row1, row2);
    body.appendChild(meta);
  };

  const buildTokensTabContent = (body) => {
    const sess = activeCid && snapshot?.found && snapshot?.conversationId === activeCid ? snapshot.tokens?.session : null;
    if (sess) {
      const hero = document.createElement('div');
      hero.className = 'hakiaura-ph-token-hero';

      const numWrap = document.createElement('div');
      numWrap.className = 'hakiaura-ph-big-num';
      const bigVal = document.createElement('span');
      bigVal.className = 'hakiaura-ph-big-val';
      bigVal.textContent = formatExactTokens(sess.totalTokens);
      const bigUnit = document.createElement('span');
      bigUnit.className = 'hakiaura-ph-big-unit';
      bigUnit.textContent = 'toks';
      numWrap.append(bigVal, bigUnit);

      hero.appendChild(numWrap);
      if (sess.cacheHitRate !== null && sess.cacheHitRate !== undefined) {
        const badge = document.createElement('span');
        badge.className = 'hakiaura-ph-pill is-accent';
        badge.textContent = formatPct(sess.cacheHitRate, 1);
        badge.title = t('prismHud.tokens.cacheRateTip');
        hero.appendChild(badge);
      }
      body.appendChild(hero);

      // 3-segment stacked bar: cacheRead / uncachedInput (+cacheWrite) / output
      const uncachedIn = (sess.inputTokens || 0) + (sess.cacheWriteTokens || 0);
      const total = Math.max(1, (sess.cacheReadTokens || 0) + uncachedIn + (sess.outputTokens || 0));
      const bar = document.createElement('div');
      bar.className = 'hakiaura-ph-seg-bar';
      const addSeg = (cls, val) => {
        if (val <= 0) return;
        const seg = document.createElement('span');
        seg.className = `hakiaura-ph-seg ${cls}`;
        seg.style.width = `${Math.max(1.2, (val / total) * 100).toFixed(2)}%`;
        bar.appendChild(seg);
      };
      addSeg('is-cache', sess.cacheReadTokens || 0);
      addSeg('is-input', uncachedIn);
      addSeg('is-output', sess.outputTokens || 0);
      body.appendChild(bar);

      const grid = document.createElement('div');
      grid.className = 'hakiaura-ph-metric-grid';
      const addMetric = (label, value, dotCls) => {
        const cell = document.createElement('div');
        cell.className = 'hakiaura-ph-metric';
        const l = document.createElement('div');
        l.className = 'hakiaura-ph-metric-label';
        const dot = document.createElement('i');
        dot.className = `hakiaura-ph-dot ${dotCls}`;
        l.append(dot, document.createTextNode(label));
        const v = document.createElement('div');
        v.className = 'hakiaura-ph-metric-val';
        const vMain = document.createElement('span');
        vMain.textContent = formatCompactTokens(value);
        const u = document.createElement('span');
        u.className = 'hakiaura-ph-metric-unit';
        u.textContent = 'toks';
        v.append(vMain, u);
        cell.append(l, v);
        grid.appendChild(cell);
      };
      addMetric(t('prismHud.tokens.cacheRead'), sess.cacheReadTokens || 0, 'is-cache');
      addMetric(t('prismHud.tokens.uncachedIn'), uncachedIn, 'is-input');
      addMetric(t('prismHud.tokens.output'), sess.outputTokens || 0, 'is-output');
      body.appendChild(grid);
    } else {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-ph-empty is-compact';
      empty.textContent = loading ? t('prismHud.loading') : t('prismHud.tokens.noSession');
      body.appendChild(empty);
    }

    // Period quick totals: Today / This Month
    const period = document.createElement('div');
    period.className = 'hakiaura-ph-period-row';
    const addPeriod = (label, val) => {
      const cell = document.createElement('div');
      cell.className = 'hakiaura-ph-metric';
      const l = document.createElement('div');
      l.className = 'hakiaura-ph-metric-label';
      l.textContent = label;
      const v = document.createElement('div');
      v.className = 'hakiaura-ph-metric-val';
      const vMain = document.createElement('span');
      vMain.textContent = val !== null && val !== undefined ? formatCompactTokens(val) : '—';
      const u = document.createElement('span');
      u.className = 'hakiaura-ph-metric-unit';
      u.textContent = val !== null && val !== undefined ? 'toks' : '';
      v.append(vMain, u);
      cell.append(l, v);
      period.appendChild(cell);
    };
    addPeriod(t('prismHud.tokens.today'), snapshot?.tokens?.todayTokens);
    addPeriod(t('prismHud.tokens.month'), snapshot?.tokens?.monthTokens);
    body.appendChild(period);
  };

  const formatPoolName = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return 'Model Pool';
    if (/^gemini\s+models?$/i.test(s)) return 'Gemini';
    if (/^claude\s+and\s+gpt\s+models?$/i.test(s)) return 'Claude / GPT';
    return s.replace(/\s+models?$/i, '').trim() || s;
  };

  const buildQuotaWindowRow = (label, iconSvg, win, poolFamily) => {
    const wrap = document.createElement('div');
    wrap.className = 'hakiaura-ph-qwin';

    const head = document.createElement('div');
    head.className = 'hakiaura-ph-qwin-head';
    const left = document.createElement('span');
    left.className = 'hakiaura-ph-qwin-title';
    left.innerHTML = iconSvg;
    left.appendChild(document.createTextNode(label));

    const right = document.createElement('span');
    right.className = 'hakiaura-ph-qwin-right';
    const resetText = formatResetCountdown(win.resetInMs);
    if (resetText) {
      const resetEl = document.createElement('span');
      resetEl.className = 'hakiaura-ph-qwin-reset';
      resetEl.textContent = resetText;
      right.appendChild(resetEl);
    }
    const pctEl = document.createElement('span');
    pctEl.className = 'hakiaura-ph-qwin-pct';
    pctEl.textContent = formatPct(win.remainingPct, 1);
    right.appendChild(pctEl);
    head.append(left, right);
    wrap.appendChild(head);

    // Dual-layer bar: solid projected-safe segment + striped projected-burn segment
    const track = document.createElement('div');
    track.className = 'hakiaura-ph-qbar-track';
    track.setAttribute('data-pool', poolFamily || 'gemini');

    const rem = Math.max(0, Math.min(100, Number(win.remainingPct) || 0));
    const projRem =
      win.projectedRemainingPct !== null && win.projectedRemainingPct !== undefined
        ? Math.max(0, Math.min(rem, Number(win.projectedRemainingPct)))
        : rem;
    const burnSpan = Math.max(0, rem - projRem);

    if (projRem > 0) {
      const solid = document.createElement('span');
      solid.className = 'hakiaura-ph-qbar-solid';
      solid.style.width = `${projRem.toFixed(2)}%`;
      track.appendChild(solid);
    }
    if (burnSpan > 0.3) {
      const stripe = document.createElement('span');
      stripe.className = 'hakiaura-ph-qbar-proj';
      stripe.style.left = `${projRem.toFixed(2)}%`;
      stripe.style.width = `${burnSpan.toFixed(2)}%`;
      track.appendChild(stripe);
    }
    wrap.appendChild(track);

    // Projected reset & cycle usage sublines
    if (win.projectedRemainingPct !== null && win.projectedRemainingPct !== undefined) {
      const projLine = document.createElement('div');
      projLine.className = 'hakiaura-ph-qwin-sub';
      projLine.textContent = win.depletesBeforeReset
        ? t('prismHud.quota.depletesBeforeReset')
        : t('prismHud.quota.projectedAtReset', { pct: Number(win.projectedRemainingPct).toFixed(1) });
      if (win.depletesBeforeReset) projLine.classList.add('is-warn');
      wrap.appendChild(projLine);
    }

    if ((win.observedTokens || 0) > 0 || (win.estimatedFullTokens || 0) > 0) {
      const cycleLine = document.createElement('div');
      cycleLine.className = 'hakiaura-ph-qwin-cycle';
      const lbl = document.createElement('span');
      lbl.textContent = t('prismHud.quota.cycleUsage');
      const val = document.createElement('span');
      val.className = 'hakiaura-ph-mono';
      if (win.calibrated && win.estimatedFullTokens > 0) {
        val.textContent =
          (win.observedTokens || 0) > 0
            ? t('prismHud.quota.cycleWithFull', {
                used: formatCompactTokens(win.observedTokens),
                full: formatCompactTokens(win.estimatedFullTokens),
              })
            : t('prismHud.quota.capOnly', {
                full: formatCompactTokens(win.estimatedFullTokens),
              });
      } else {
        val.textContent = `${formatCompactTokens(win.observedTokens)} toks`;
      }
      cycleLine.append(lbl, val);
      wrap.appendChild(cycleLine);
    }

    return wrap;
  };

  const resolveContextSegments = (ctx) => {
    if (ctx.source === 'host' && Array.isArray(ctx.hostGroups) && ctx.hostGroups.length > 0) {
      const items = ctx.hostGroups
        .filter((g) => Number(g?.tokens) > 0)
        .map((g) => {
          const id = String(g.id || 'other');
          const key = HOST_GROUP_LABEL_KEY[id];
          return {
            key: id,
            label: key ? t(key) : String(g.name || id),
            tokens: Number(g.tokens) || 0,
            isFixed: HOST_FIXED_IDS.has(id),
            exact: true,
          };
        });
      return { exact: true, items };
    }
    const bands = ctx.bands && typeof ctx.bands === 'object' ? ctx.bands : null;
    if (bands) {
      const order = ['system', 'tools', 'injected', 'user', 'assistant', 'toolIo'];
      const items = order
        .map((k) => ({
          key: k,
          label: t(BAND_LABEL_KEY[k]),
          tokens: Number(bands[k]) || 0,
          isFixed: BAND_FIXED_IDS.has(k),
          exact: false,
        }))
        .filter((item) => item.tokens > 0);
      return { exact: false, items };
    }
    return { exact: false, items: [] };
  };

  const buildContextTabContent = (body) => {
    const ctx = activeCid && snapshot?.found && snapshot?.conversationId === activeCid ? snapshot.context : null;
    if (!ctx) {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-ph-empty';
      empty.textContent = loading ? t('prismHud.loading') : t('prismHud.ctx.noSession');
      body.appendChild(empty);
      return;
    }

    const { exact, items: rawSegments } = resolveContextSegments(ctx);
    const usedTokens = Number(ctx.usedTokens) || 0;
    const maxTokens = Number(ctx.maxTokens) > 0 ? Number(ctx.maxTokens) : 0;
    const segTotal = rawSegments.reduce((sum, s) => sum + s.tokens, 0) || usedTokens;
    const barBase =
      ctxBarMode === 'window' && maxTokens > 0
        ? Math.max(maxTokens, segTotal, 1)
        : Math.max(segTotal, 1);

    // 1. Header Gauge + Multi-Segment Context Prism Bar
    const ctxBox = document.createElement('div');
    ctxBox.className = 'hakiaura-ph-ctx-box';

    const top = document.createElement('div');
    top.className = 'hakiaura-ph-ctx-top';

    const pctWrap = document.createElement('div');
    pctWrap.className = 'hakiaura-ph-big-num is-sm';
    const pctVal = document.createElement('span');
    pctVal.className = 'hakiaura-ph-big-val';
    const hasPct = ctx.pressurePct !== null && ctx.pressurePct !== undefined && Number.isFinite(Number(ctx.pressurePct));
    pctVal.textContent = hasPct
      ? `${ctx.postCompaction ? '≈' : ''}${Math.round(Number(ctx.pressurePct))}%`
      : formatCompactTokens(usedTokens);
    const pctUnit = document.createElement('span');
    pctUnit.className = 'hakiaura-ph-big-unit';
    pctUnit.textContent = hasPct ? t('prismHud.ctx.used') : 'toks';
    pctWrap.append(pctVal, pctUnit);
    if (ctx.postCompaction) {
      const compactPill = document.createElement('span');
      compactPill.className = 'hakiaura-ph-pill is-compact-tag';
      compactPill.textContent = t('prismHud.ctx.compacted');
      pctWrap.appendChild(compactPill);
    }

    const tokRatio = document.createElement('div');
    tokRatio.className = 'hakiaura-ph-ctx-ratio hakiaura-ph-mono';
    if (maxTokens > 0) {
      tokRatio.textContent = `${formatCompactTokens(usedTokens)} / ${formatCompactTokens(maxTokens)} toks`;
    } else if (ctx.modelReferenceLabel) {
      tokRatio.textContent = `${formatCompactTokens(usedTokens)} · ${t('prismHud.ctx.refCap', { label: ctx.modelReferenceLabel })}`;
    } else {
      tokRatio.textContent = `${formatCompactTokens(usedTokens)} toks`;
    }
    top.append(pctWrap, tokRatio);

    const subbar = document.createElement('div');
    subbar.className = 'hakiaura-ph-ctx-subbar';

    const modelWrap = document.createElement('div');
    modelWrap.className = 'hakiaura-ph-ctx-model';
    if (ctx.model) {
      const dot = document.createElement('i');
      dot.className = 'hakiaura-ph-model-dot';
      if (ctx.modelColor) dot.style.background = ctx.modelColor;
      const mText = document.createElement('span');
      mText.className = 'hakiaura-ph-ctx-model-name';
      mText.textContent = ctx.model;
      mText.title = ctx.model;
      modelWrap.append(dot, mText);
      if ((ctx.modelSwitches || 0) > 0) {
        const sw = document.createElement('span');
        sw.className = 'hakiaura-ph-ctx-switches';
        sw.textContent = t('prismHud.ctx.modelSwitches', { count: ctx.modelSwitches });
        modelWrap.appendChild(sw);
      }
    }
    subbar.appendChild(modelWrap);

    if (rawSegments.length > 0 && maxTokens > 0) {
      const modeToggle = document.createElement('div');
      modeToggle.className = 'hakiaura-ph-seg-toggle';
      for (const [modeId, lblKey] of [
        ['window', 'prismHud.ctx.modeWindow'],
        ['relative', 'prismHud.ctx.modeRelative'],
      ]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'hakiaura-ph-seg-toggle-btn';
        b.classList.toggle('is-active', ctxBarMode === modeId);
        b.textContent = t(lblKey);
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (ctxBarMode !== modeId) {
            ctxBarMode = modeId;
            renderPopover();
          }
        });
        modeToggle.appendChild(b);
      }
      subbar.appendChild(modeToggle);
    }

    const track = document.createElement('div');
    track.className = rawSegments.length > 0 ? 'hakiaura-ph-prism-track' : 'hakiaura-ph-ctx-track';
    if (rawSegments.length > 0) {
      const fillWrap = document.createElement('div');
      fillWrap.className = 'hakiaura-ph-prism-fill';
      for (const seg of rawSegments) {
        const segEl = document.createElement('span');
        segEl.className = 'hakiaura-ph-prism-seg';
        segEl.setAttribute('data-seg', seg.key);
        const wPct = (seg.tokens / barBase) * 100;
        const sharePct = segTotal > 0 ? ((seg.tokens / segTotal) * 100).toFixed(1) : '0.0';
        segEl.style.width = `${Math.max(0.8, wPct).toFixed(2)}%`;
        segEl.title = `${seg.label}: ${seg.exact ? '' : '≈'}${formatCompactTokens(seg.tokens)} toks (${sharePct}%)`;
        fillWrap.appendChild(segEl);
      }
      track.appendChild(fillWrap);
      if (ctxBarMode === 'window' && maxTokens > 0) {
        const m70 = document.createElement('span');
        m70.className = 'hakiaura-ph-prism-mark';
        m70.style.left = '70%';
        m70.title = t('prismHud.ctx.cautionMark');
        const m85 = document.createElement('span');
        m85.className = 'hakiaura-ph-prism-mark is-danger';
        m85.style.left = '85%';
        m85.title = t('prismHud.ctx.compactionMark');
        track.append(m70, m85);
      }
    } else {
      const fill = document.createElement('span');
      fill.className = 'hakiaura-ph-ctx-fill';
      fill.setAttribute('data-tone', classifyContextTone(ctx.pressurePct));
      fill.style.width = `${Math.max(1, Math.min(100, Number(ctx.pressurePct || 0))).toFixed(1)}%`;
      track.appendChild(fill);
    }

    ctxBox.append(top, subbar, track);
    body.appendChild(ctxBox);

    // 2. Fixed vs Dynamic Summary + Raw Group Breakdown Grid
    if (rawSegments.length > 0) {
      let fixedTok = 0;
      let dynamicTok = 0;
      for (const seg of rawSegments) {
        if (seg.isFixed) fixedTok += seg.tokens;
        else dynamicTok += seg.tokens;
      }
      const totalSplit = Math.max(1, fixedTok + dynamicTok);
      const fixedPct = Math.round((fixedTok / totalSplit) * 100);
      const dynamicPct = Math.max(0, 100 - fixedPct);
      const approxPrefix = exact ? '' : '≈';

      const splitRow = document.createElement('div');
      splitRow.className = 'hakiaura-ph-ctx-split';

      const splitVals = document.createElement('div');
      splitVals.className = 'hakiaura-ph-ctx-split-vals';

      const mkSplitPart = (label, tok, pct, cls) => {
        const part = document.createElement('span');
        part.className = `hakiaura-ph-ctx-split-part ${cls}`;
        const l = document.createElement('span');
        l.className = 'hakiaura-ph-ctx-split-lbl';
        l.textContent = label;
        const v = document.createElement('strong');
        v.className = 'hakiaura-ph-mono';
        v.textContent = `${approxPrefix}${formatCompactTokens(tok)}`;
        const p = document.createElement('span');
        p.className = 'hakiaura-ph-ctx-split-pct hakiaura-ph-mono';
        p.textContent = `(${pct}%)`;
        part.append(l, v, p);
        return part;
      };

      const sepDot = document.createElement('span');
      sepDot.className = 'hakiaura-ph-ctx-split-dot';
      sepDot.textContent = '·';

      splitVals.append(
        mkSplitPart(t('prismHud.ctx.fixedBase'), fixedTok, fixedPct, 'is-fixed'),
        sepDot,
        mkSplitPart(t('prismHud.ctx.dynamicFlow'), dynamicTok, dynamicPct, 'is-dynamic'),
      );

      const srcBadge = document.createElement('span');
      srcBadge.className = `hakiaura-ph-src-tag ${exact ? 'is-exact' : 'is-est'}`;
      srcBadge.textContent = exact ? t('prismHud.ctx.sourceHost') : t('prismHud.ctx.sourceEst');

      splitRow.append(splitVals, srcBadge);
      body.appendChild(splitRow);

      const sortedSegs = [...rawSegments].sort((a, b) => b.tokens - a.tokens);
      const breakdownGrid = document.createElement('div');
      breakdownGrid.className = 'hakiaura-ph-ctx-grid';
      for (const seg of sortedSegs) {
        const shareNum = segTotal > 0 ? (seg.tokens / segTotal) * 100 : 0;
        const shareLabel = shareNum >= 10 ? `${Math.round(shareNum)}%` : `${shareNum.toFixed(1)}%`;

        const item = document.createElement('div');
        item.className = 'hakiaura-ph-ctx-item';
        item.title = `${seg.label}: ${approxPrefix}${formatExactTokens(seg.tokens)} toks (${shareNum.toFixed(1)}%)`;

        const rowTop = document.createElement('div');
        rowTop.className = 'hakiaura-ph-ctx-item-top';

        const left = document.createElement('span');
        left.className = 'hakiaura-ph-ctx-item-name';
        const dot = document.createElement('i');
        dot.className = 'hakiaura-ph-seg-dot';
        dot.setAttribute('data-seg', seg.key);
        const nameText = document.createElement('span');
        nameText.textContent = seg.label;
        left.append(dot, nameText);

        const right = document.createElement('span');
        right.className = 'hakiaura-ph-ctx-item-val hakiaura-ph-mono';
        const tokSpan = document.createElement('strong');
        tokSpan.textContent = `${approxPrefix}${formatCompactTokens(seg.tokens)}`;
        const pctSpan = document.createElement('span');
        pctSpan.className = 'hakiaura-ph-ctx-item-pct';
        pctSpan.textContent = shareLabel;
        right.append(tokSpan, pctSpan);

        rowTop.append(left, right);

        const miniBar = document.createElement('div');
        miniBar.className = 'hakiaura-ph-ctx-item-bar';
        const miniFill = document.createElement('span');
        miniFill.setAttribute('data-seg', seg.key);
        miniFill.style.width = `${Math.max(2, Math.min(100, shareNum)).toFixed(1)}%`;
        miniBar.appendChild(miniFill);

        item.append(rowTop, miniBar);
        breakdownGrid.appendChild(item);
      }
      body.appendChild(breakdownGrid);
    }

    // 3. Growth Pulse 3-Column Metrics
    const pulseGrid = document.createElement('div');
    pulseGrid.className = 'hakiaura-ph-metric-grid';
    const addPulseMetric = (label, value, unit = '', valCls = '') => {
      const cell = document.createElement('div');
      cell.className = 'hakiaura-ph-metric';
      const l = document.createElement('div');
      l.className = 'hakiaura-ph-metric-label';
      l.textContent = label;
      const v = document.createElement('div');
      v.className = `hakiaura-ph-metric-val${valCls ? ` ${valCls}` : ''}`;
      const vMain = document.createElement('span');
      vMain.textContent = value;
      v.appendChild(vMain);
      if (unit) {
        const u = document.createElement('span');
        u.className = 'hakiaura-ph-metric-unit';
        u.textContent = unit;
        v.appendChild(u);
      }
      cell.append(l, v);
      pulseGrid.appendChild(cell);
    };

    const peakVal = ctx.peakTokens !== null && ctx.peakTokens !== undefined ? ctx.peakTokens : usedTokens;
    addPulseMetric(t('prismHud.ctx.peak'), formatCompactTokens(peakVal), 'toks');

    const deltaVal = ctx.latestDeltaTokens;
    const deltaCls = typeof deltaVal === 'number' && deltaVal < 0 ? 'is-drop' : '';
    addPulseMetric(t('prismHud.ctx.lastDelta'), formatSignedCompactTokens(deltaVal), '', deltaCls);

    const turnsVal =
      typeof ctx.turns === 'number' || typeof ctx.plannerCalls === 'number'
        ? t('prismHud.ctx.turnsCallsVal', {
            turns: ctx.turns || 0,
            calls: ctx.plannerCalls || 0,
          })
        : '—';
    addPulseMetric(t('prismHud.ctx.turnsCalls'), turnsVal);
    body.appendChild(pulseGrid);

    // 4. Direct Jump Portals to Hakiprism Session Sub-Tabs
    const jumps = [];
    const fixedPromptTok =
      typeof ctx.fixedPromptTokens === 'number' && ctx.fixedPromptTokens > 0
        ? ctx.fixedPromptTokens
        : 0;
    if (fixedPromptTok > 0) {
      jumps.push({
        tab: 'audit',
        label: t('prismHud.ctx.jumpAudit', { tokens: formatCompactTokens(fixedPromptTok) }),
      });
    } else if (rawSegments.some((s) => s.isFixed && s.tokens > 0)) {
      jumps.push({ tab: 'audit', label: t('prismHud.ctx.jumpAuditPlain') });
    }
    if ((ctx.fileReads || 0) + (ctx.fileWrites || 0) > 0) {
      jumps.push({
        tab: 'files',
        label: t('prismHud.ctx.jumpFiles', {
          reads: ctx.fileReads || 0,
          writes: ctx.fileWrites || 0,
        }),
      });
    }
    if ((ctx.commandCount || 0) > 0) {
      jumps.push({
        tab: 'commands',
        label: t('prismHud.ctx.jumpCmds', { count: ctx.commandCount }),
      });
    }
    if (ctx.hasFamily || (ctx.subagentCount || 0) > 0) {
      jumps.push({
        tab: 'fleet',
        label: t('prismHud.ctx.jumpFleet', { count: ctx.subagentCount || 0 }),
      });
    }
    if (jumps.length === 0) {
      jumps.push({ tab: 'browser', label: t('prismHud.ctx.jumpBrowser') });
    }

    const jumpRow = document.createElement('div');
    jumpRow.className = 'hakiaura-ph-ctx-jumps';
    for (const j of jumps) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hakiaura-ph-jump-pill';
      btn.title = t('prismHud.ctx.jumpTip');
      const lbl = document.createElement('span');
      lbl.textContent = j.label;
      const arr = document.createElement('span');
      arr.className = 'hakiaura-ph-jump-arrow';
      arr.innerHTML = ICON_ARROW_RIGHT;
      btn.append(lbl, arr);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openPrismSessionView(j.tab);
      });
      jumpRow.appendChild(btn);
    }
    body.appendChild(jumpRow);
  };

  const buildQuotaTabContent = (body) => {
    const groups = Array.isArray(snapshot?.quota?.groups) ? snapshot.quota.groups : [];
    if (groups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-ph-empty';
      empty.textContent = loading ? t('prismHud.loading') : t('prismHud.quota.unavailable');
      body.appendChild(empty);
      return;
    }

    const activeFam = resolveActivePoolFamily();
    const sorted = [...groups].sort((a, b) => {
      const aMatch = a.family === activeFam ? 0 : 1;
      const bMatch = b.family === activeFam ? 0 : 1;
      return aMatch - bMatch;
    });

    const quotaWrap = document.createElement('div');
    quotaWrap.className = 'hakiaura-ph-quota-list';

    sorted.forEach((grp, idx) => {
      const isSecondary = idx > 0;
      const isExpanded = !isSecondary || expandedSecondaryPools.has(grp.id);
      const w5h = grp.windows?.['5h'];
      const wWeek = grp.windows?.weekly;

      if (!isExpanded) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'hakiaura-ph-quota-mini';
        const left = document.createElement('span');
        left.className = 'hakiaura-ph-quota-mini-name';
        const dot = document.createElement('i');
        dot.className = 'hakiaura-ph-pool-dot';
        dot.setAttribute('data-pool', grp.family || 'default');
        left.append(dot, document.createTextNode(formatPoolName(grp.name)));

        const right = document.createElement('span');
        right.className = 'hakiaura-ph-quota-mini-vals hakiaura-ph-mono';
        const parts = [];
        if (w5h?.available) parts.push(`5h ${formatPct(w5h.remainingPct, 1)}`);
        if (wWeek?.available) parts.push(`${t('prismHud.quota.weekShort')} ${formatPct(wWeek.remainingPct, 1)}`);
        right.textContent = parts.join(' · ') || '—';

        pill.append(left, right);
        pill.addEventListener('click', (ev) => {
          ev.stopPropagation();
          expandedSecondaryPools.add(grp.id);
          renderPopover();
        });
        quotaWrap.appendChild(pill);
        return;
      }

      const card = document.createElement('div');
      card.className = `hakiaura-ph-quota-group${isSecondary ? ' is-secondary' : ''}`;

      const gHead = document.createElement('div');
      gHead.className = 'hakiaura-ph-quota-ghead';
      const nameWrap = document.createElement(isSecondary ? 'button' : 'span');
      if (isSecondary) {
        nameWrap.type = 'button';
        nameWrap.className = 'hakiaura-ph-quota-gname is-collapsible';
        nameWrap.addEventListener('click', (ev) => {
          ev.stopPropagation();
          expandedSecondaryPools.delete(grp.id);
          renderPopover();
        });
      } else {
        nameWrap.className = 'hakiaura-ph-quota-gname';
      }
      const dot = document.createElement('i');
      dot.className = 'hakiaura-ph-pool-dot';
      dot.setAttribute('data-pool', grp.family || 'default');
      nameWrap.append(dot, document.createTextNode(formatPoolName(grp.name)));
      gHead.appendChild(nameWrap);

      if (grp.health && grp.health !== 'unknown') {
        const healthPill = document.createElement('span');
        healthPill.className = `hakiaura-ph-pill is-health-${grp.health}`;
        const hDot = document.createElement('i');
        hDot.className = 'hakiaura-ph-health-dot';
        healthPill.append(hDot, document.createTextNode(t(`prismHud.quota.health.${grp.health}`)));
        gHead.appendChild(healthPill);
      }
      card.appendChild(gHead);

      if (w5h?.available) {
        card.appendChild(buildQuotaWindowRow(t('prismHud.quota.window5h'), ICON_CLOCK, w5h, grp.family));
      }
      if (wWeek?.available) {
        card.appendChild(buildQuotaWindowRow(t('prismHud.quota.windowWeek'), ICON_CALENDAR, wWeek, grp.family));
      }
      quotaWrap.appendChild(card);
    });

    body.appendChild(quotaWrap);
  };

  const positionPopover = () => {
    if (!popoverEl || !popoverOpen) return;
    const anchor = popoverAnchorEl && popoverAnchorEl.isConnected
      ? popoverAnchorEl
      : document.querySelector(`.${HUD_CLASS}`);
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popW = popoverEl.offsetWidth || 380;
    const pad = 12;

    let left = rect.right - popW;
    if (left < pad) left = pad;
    if (left + popW > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - pad - popW);
    }

    const cardRect = anchor.closest?.('.surface-composer-card')?.getBoundingClientRect?.() || null;
    const anchorTop = cardRect ? Math.min(rect.top, cardRect.top) : rect.top;
    const availAbove = anchorTop - 56;
    const popH = popoverEl.offsetHeight || 300;

    popoverEl.style.left = `${Math.round(left)}px`;
    if (availAbove >= 220 || availAbove >= popH) {
      const bottomPx = Math.round(window.innerHeight - anchorTop + 10);
      popoverEl.style.top = 'auto';
      popoverEl.style.bottom = `${Math.max(pad, bottomPx)}px`;
      popoverEl.style.maxHeight = `${Math.max(220, Math.round(availAbove - 10))}px`;
    } else {
      const topPx = Math.max(52, Math.round(rect.bottom + 10));
      popoverEl.style.bottom = 'auto';
      popoverEl.style.top = `${topPx}px`;
      popoverEl.style.maxHeight = `${Math.max(200, Math.round(window.innerHeight - topPx - pad))}px`;
    }
  };

  const ensurePopoverScaffold = () => {
    if (!popoverEl) return null;
    let head = popoverEl.querySelector(':scope > .hakiaura-ph-pop-head');
    let body = popoverEl.querySelector(':scope > .hakiaura-ph-pop-body');
    let foot = popoverEl.querySelector(':scope > .hakiaura-ph-pop-foot');
    if (head && body && foot) return { head, body, foot };

    const frag = document.createDocumentFragment();

    head = document.createElement('div');
    head.className = 'hakiaura-ph-pop-head';

    const tabs = document.createElement('div');
    tabs.className = 'hakiaura-ph-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [id, labelKey] of [
      ['speed', 'prismHud.tab.speed'],
      ['tokens', 'prismHud.tab.tokens'],
      ['context', 'prismHud.tab.context'],
      ['quota', 'prismHud.tab.quota'],
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hakiaura-ph-tab';
      btn.setAttribute('data-ph-tab', id);
      btn.setAttribute('role', 'tab');
      btn.textContent = t(labelKey);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (popoverTab !== id) {
          popoverTab = id;
          renderPopover();
          renderAllHudBars();
          if (id === 'quota' && !snapshot?.quota?.available) {
            requestRefresh({ force: false, includeTotals: false, includeQuota: true });
          }
        }
      });
      tabs.appendChild(btn);
    }

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'hakiaura-ph-icon-btn';
    refreshBtn.innerHTML = ICON_REFRESH;
    refreshBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      requestRefresh({ force: true, includeTotals: true, includeQuota: true });
      renderPopover();
    });

    head.append(tabs, refreshBtn);

    body = document.createElement('div');
    body.className = 'hakiaura-ph-pop-body';

    foot = document.createElement('div');
    foot.className = 'hakiaura-ph-pop-foot';

    const sessionBtn = document.createElement('button');
    sessionBtn.type = 'button';
    sessionBtn.className = 'hakiaura-ph-link-btn is-session';
    sessionBtn.innerHTML = ICON_PRISM;
    const sessionLabel = document.createElement('span');
    sessionLabel.className = 'hakiaura-ph-link-label';
    sessionBtn.appendChild(sessionLabel);
    sessionBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openPrismSessionView();
    });

    const globalBtn = document.createElement('button');
    globalBtn.type = 'button';
    globalBtn.className = 'hakiaura-ph-link-btn is-primary';
    const globalLabel = document.createElement('span');
    globalLabel.className = 'hakiaura-ph-link-label';
    const arrow = document.createElement('span');
    arrow.className = 'hakiaura-ph-link-arrow';
    arrow.innerHTML = ICON_ARROW_RIGHT;
    globalBtn.append(globalLabel, arrow);
    globalBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openPrismGlobalView();
    });

    foot.append(sessionBtn, globalBtn);
    frag.append(head, body, foot);
    popoverEl.replaceChildren(frag);
    return { head, body, foot };
  };

  const renderPopover = () => {
    if (!popoverEl || !popoverOpen) return;
    const parts = ensurePopoverScaffold();
    if (!parts) return;
    const { head, body, foot } = parts;

    // Update header tab active states & labels in-place (no DOM tear-down)
    head.querySelectorAll('.hakiaura-ph-tab').forEach((btn) => {
      const id = btn.getAttribute('data-ph-tab');
      const active = popoverTab === id;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      if (id === 'speed') btn.textContent = t('prismHud.tab.speed');
      else if (id === 'tokens') btn.textContent = t('prismHud.tab.tokens');
      else if (id === 'context') btn.textContent = t('prismHud.tab.context');
      else if (id === 'quota') btn.textContent = t('prismHud.tab.quota');
    });

    const refreshBtn = head.querySelector('.hakiaura-ph-icon-btn');
    if (refreshBtn) {
      refreshBtn.classList.toggle('is-spinning', loading);
      const rLabel = t('prismHud.refresh');
      refreshBtn.title = rLabel;
      refreshBtn.setAttribute('aria-label', rLabel);
    }

    // Replace only the middle body content
    const bodyFrag = document.createDocumentFragment();
    if (popoverTab === 'speed') buildSpeedTabContent(bodyFrag);
    else if (popoverTab === 'tokens') buildTokensTabContent(bodyFrag);
    else if (popoverTab === 'context') buildContextTabContent(bodyFrag);
    else buildQuotaTabContent(bodyFrag);
    body.replaceChildren(bodyFrag);

    // Update persistent footer buttons in-place so Global Stats > never flashes or shifts
    const sessionBtn = foot.querySelector('.hakiaura-ph-link-btn.is-session');
    if (sessionBtn) {
      sessionBtn.hidden = !activeCid;
      const lbl = sessionBtn.querySelector('.hakiaura-ph-link-label');
      if (lbl) lbl.textContent = t('prismHud.action.session');
    }
    const globalBtn = foot.querySelector('.hakiaura-ph-link-btn.is-primary');
    if (globalBtn) {
      const lbl = globalBtn.querySelector('.hakiaura-ph-link-label');
      if (lbl) lbl.textContent = t('prismHud.action.global');
    }
  };

  const openPopover = (tab, anchorEl) => {
    if (!isHudActive()) return;
    const effectiveTab = !activeCid && tab === 'context' ? 'quota' : tab;
    if (popoverOpen && popoverTab === effectiveTab && popoverAnchorEl === anchorEl) {
      closePopover();
      return;
    }
    popoverTab = effectiveTab;
    popoverAnchorEl = anchorEl;
    popoverOpen = true;
    expandedSecondaryPools.clear();

    if (!popoverEl || !popoverEl.isConnected) {
      popoverEl = document.createElement('section');
      popoverEl.className = POPOVER_CLASS;
      popoverEl.setAttribute('data-hakiaura-own', '1');
      popoverEl.setAttribute('role', 'dialog');
      popoverEl.setAttribute('aria-label', t('prismHud.popoverAria'));
      popoverEl.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      popoverEl.addEventListener('click', (ev) => ev.stopPropagation());
      document.body.appendChild(popoverEl);
    }

    renderPopover();
    renderAllHudBars();
    positionPopover();
    requestAnimationFrame(() => {
      popoverEl?.setAttribute('data-open', '1');
    });
    requestRefresh({ force: false, includeTotals: true, includeQuota: true });
    scheduleRunningPoll();
  };

  const closePopover = (immediate) => {
    const isImmediate = immediate === true;
    if (!popoverOpen) return;
    popoverOpen = false;
    popoverAnchorEl = null;
    if (popoverEl) {
      const closing = popoverEl;
      popoverEl = null;
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closing, {
          immediate: isImmediate,
          clearOpenAttr: 'data-open',
          timeoutMs: 240,
        });
      } else {
        closing.removeAttribute('data-open');
        closing.remove();
      }
    }
    renderAllHudBars();
    scheduleRunningPoll();
  };

  const onDocPointerDown = (ev) => {
    if (!popoverOpen) return;
    const target = ev.target;
    if (popoverEl && popoverEl.contains(target)) return;
    if (target instanceof Element && target.closest(`.${HUD_CLASS}`)) return;
    closePopover();
  };

  const onDocKeyDown = (ev) => {
    if (popoverOpen && ev.key === 'Escape') {
      ev.stopPropagation();
      closePopover();
    }
  };

  const onWindowResize = () => {
    if (popoverOpen) positionPopover();
  };

  // ── Footer HUD DOM Creation & Mounting ─────────────────────────────────────
  const createHudElement = () => {
    const hud = document.createElement('div');
    hud.className = HUD_CLASS;
    hud.setAttribute('data-hakiaura-own', '1');
    hud.setAttribute('data-hud-density', 'full');

    const mkSeg = (segKey, iconHtml, innerHtml) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hakiaura-ph-seg-btn is-${segKey}`;
      btn.setAttribute('data-ph-seg', segKey);
      btn.innerHTML = `${iconHtml}${innerHtml}`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openPopover(segKey, hud);
      });
      return btn;
    };

    const speedBtn = mkSeg(
      'speed',
      `<span class="hakiaura-ph-icon">${ICON_SPEED}</span>`,
      '<span class="hakiaura-ph-val">—</span><span class="hakiaura-ph-unit">tok/s</span>',
    );
    const sep1 = document.createElement('span');
    sep1.className = 'hakiaura-ph-sep';
    sep1.setAttribute('aria-hidden', 'true');

    const tokensBtn = mkSeg(
      'tokens',
      `<span class="hakiaura-ph-icon">${ICON_TOKENS}</span>`,
      '<span class="hakiaura-ph-val">—</span><span class="hakiaura-ph-sub" hidden></span>',
    );
    const sep2 = document.createElement('span');
    sep2.className = 'hakiaura-ph-sep';
    sep2.setAttribute('aria-hidden', 'true');

    const ctxBtn = mkSeg(
      'context',
      '<span class="hakiaura-ph-ring-host"></span>',
      '<span class="hakiaura-ph-ctx-label"></span><span class="hakiaura-ph-val">—</span>',
    );
    const sep3 = document.createElement('span');
    sep3.className = 'hakiaura-ph-sep is-quota-sep';
    sep3.setAttribute('aria-hidden', 'true');

    const quotaBtn = mkSeg(
      'quota',
      `<span class="hakiaura-ph-icon is-quota">${ICON_QUOTA}</span>`,
      '<span class="hakiaura-ph-quota-label"></span><span class="hakiaura-ph-val">—</span>',
    );

    hud.append(speedBtn, sep1, tokensBtn, sep2, ctxBtn, sep3, quotaBtn);
    return hud;
  };

  const findInsertAnchor = (footer) => {
    const auxHost = footer.querySelector('[data-hakiaura-aux-host="1"]');
    if (auxHost) {
      let direct = auxHost;
      while (direct && direct.parentElement && direct.parentElement !== footer) {
        direct = direct.parentElement;
      }
      if (direct && direct.parentElement === footer) {
        return { parent: footer, before: direct };
      }
    }
    const permBtn = footer.querySelector('[data-testid="permissions-selector-trigger"]');
    if (permBtn) {
      let direct = permBtn;
      while (direct && direct.parentElement && direct.parentElement !== footer) {
        direct = direct.parentElement;
      }
      if (direct && direct.parentElement === footer) {
        return { parent: footer, before: direct };
      }
    }
    const lastChild = footer.lastElementChild;
    return { parent: footer, before: lastChild || null };
  };

  const unmountAll = () => {
    closePopover(true);
    for (const [footer, rec] of mountedFooters.entries()) {
      try { rec.resizeUnsub?.(); } catch {}
      try { rec.el?.remove(); } catch {}
      try { footer.removeAttribute(FOOTER_ACTIVE_ATTR); } catch {}
    }
    mountedFooters.clear();
  };

  const syncAll = () => {
    if (Hakiaura.destroyed) return;

    const info = Hakiaura.getSidecarRuntimeInfo?.(PRISM_SIDECAR_ID, false);
    if (info) prismInfo = info;

    if (!isHudActive()) {
      if (mountedFooters.size > 0 || popoverOpen) {
        unmountAll();
        Hakiaura.scheduleSync?.();
      }
      return;
    }

    const nextCid = Hakiaura.resolveActiveCascadeId?.() || '';
    const cidChanged = nextCid !== activeCid;
    activeCid = nextCid;

    const footers = document.querySelectorAll('.agy-composer-footer');
    const seen = new Set();

    for (let i = 0; i < footers.length; i += 1) {
      const footer = footers[i];
      // Skip collapsed floating pill
      if (footer.closest('.agy-floating-composer-pill')) continue;
      seen.add(footer);

      let rec = mountedFooters.get(footer);
      if (!rec || !rec.el.isConnected) {
        const el = createHudElement();
        const { parent, before } = findInsertAnchor(footer);
        if (before && before.parentElement === parent) {
          parent.insertBefore(el, before);
        } else {
          parent.appendChild(el);
        }
        footer.setAttribute(FOOTER_ACTIVE_ATTR, '1');
        const resizeUnsub = Hakiaura.observeResize?.(footer, () => {
          if (!Hakiaura.destroyed) updateFooterDensity(footer, el);
        }) || null;
        rec = { el, resizeUnsub };
        mountedFooters.set(footer, rec);
        updateFooterDensity(footer, el);
      } else if (footer.getAttribute(FOOTER_ACTIVE_ATTR) !== '1') {
        footer.setAttribute(FOOTER_ACTIVE_ATTR, '1');
      }

      renderHudBar(rec.el);
    }

    for (const [footer, rec] of mountedFooters.entries()) {
      if (!footer.isConnected || !seen.has(footer)) {
        try { rec.resizeUnsub?.(); } catch {}
        try { rec.el?.remove(); } catch {}
        try { footer.removeAttribute(FOOTER_ACTIVE_ATTR); } catch {}
        mountedFooters.delete(footer);
      }
    }

    if (mountedFooters.size > 0 && (cidChanged || !snapshot)) {
      if (shouldPollNow()) {
        requestRefresh({ force: false, includeTotals: true, includeQuota: true });
      }
    }
  };

  // ── Event Subscriptions ────────────────────────────────────────────────────
  const unsubHud = Hakiaura.onPrismHudUpdate?.((payload) => {
    loading = false;
    if (payload && payload.ok) {
      const prev = snapshot;
      const merged = { ...payload };
      if (merged.tokens && prev?.tokens) {
        merged.tokens = {
          ...merged.tokens,
          todayTokens: merged.tokens.todayTokens ?? prev.tokens.todayTokens ?? null,
          monthTokens: merged.tokens.monthTokens ?? prev.tokens.monthTokens ?? null,
        };
      }
      if ((!merged.quota || !merged.quota.available) && prev?.quota?.available) {
        merged.quota = prev.quota;
      }
      snapshot = merged;
      renderAllHudBars();
      if (popoverOpen) {
        renderPopover();
      }
    } else if (popoverOpen) {
      renderPopover();
    }
    scheduleRunningPoll();
  }) || null;

  const unsubLs = Hakiaura.onLsUpdate?.(() => {
    if (!shouldPollNow() || mountedFooters.size === 0) return;
    const now = Date.now();
    if (now - lastFetchAt >= LS_THROTTLE_MS) {
      requestRefresh({
        force: false,
        includeTotals: popoverOpen,
        includeQuota: popoverOpen,
      });
    }
  }) || null;

  const unsubPref = Hakiaura.onPrefChange?.(PREF_KEY, (val) => {
    prefEnabled = Boolean(val);
    if (!prefEnabled) unmountAll();
    else syncAll();
  }) || null;

  const unsubSleep = Hakiaura.onSleepChange?.((sleeping) => {
    if (sleeping) {
      if (runningTimer !== null) {
        clearTimeout(runningTimer);
        runningTimer = null;
      }
    } else if (isHudActive() && mountedFooters.size > 0) {
      requestRefresh({ force: false, includeTotals: popoverOpen, includeQuota: true });
      scheduleRunningPoll();
    }
  }) || null;

  const unsubLocale = I18n?.onLocaleChange?.(() => {
    renderAllHudBars();
    if (popoverOpen) {
      renderPopover();
    }
  }) || null;

  document.addEventListener('pointerdown', onDocPointerDown, true);
  document.addEventListener('keydown', onDocKeyDown, true);
  window.addEventListener('resize', onWindowResize, { passive: true });

  Hakiaura.subscribeSync(syncAll);
  Hakiaura.registerCleanup(() => {
    if (runningTimer !== null) {
      clearTimeout(runningTimer);
      runningTimer = null;
    }
    if (navRetryTimer !== null) {
      clearTimeout(navRetryTimer);
      navRetryTimer = null;
    }
    document.removeEventListener('pointerdown', onDocPointerDown, true);
    document.removeEventListener('keydown', onDocKeyDown, true);
    window.removeEventListener('resize', onWindowResize);
    unsubHud?.();
    unsubLs?.();
    unsubPref?.();
    unsubSleep?.();
    unsubLocale?.();
    unmountAll();
  });

  syncAll();
})();
