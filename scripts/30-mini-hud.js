(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const HUD_CLASS = 'hakiaura-mini-hud';
  const PREF_TELEMETRY = 'composerTelemetry';
  const MIN_UPDATE_INTERVAL_MS = 2000;
  const TRAJ_ACTIVE_MS = 2800;
  const TRAJ_IDLE_MS = 6500;
  const LS_CACHE_MS = 15000;

  let telemetryEnabled = Hakiaura.getPref(PREF_TELEMETRY, true);
  let lastEvalAt = 0;
  let lastActiveLabel = '';
  let lastQuota = null;
  let prevQuotaTrack = null; // { groupKey, pct, mood, resetSoon }

  // On-demand LS Fiber probe cache (zero background daemon!)
  let cachedLsClientRef = null;
  let cachedLsAt = 0;
  let lastTrajAt = 0;
  let lastTrajCid = '';
  let trajInFlight = false;
  let lastTrajMetrics = null; // { ctxPct, usedTokens, maxTokens, cachePct, ttftSec, tps, routedModel, mismatch }

  // Hysteresis ResizeObserver for progressive compacting
  let observedFooter = null;
  let unsubFooterResize = null;
  let currentTier = 0; // 0: full, 1: medium, 2: compact

  const normalizeName = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\b(low|med(?:ium)?|high|max|xhigh|extra\s*high|default)\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const formatCompactTokens = (n) => {
    const num = Number(n || 0);
    if (!Number.isFinite(num) || num <= 0) return '0';
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
    if (num >= 1000) return `${Math.round(num / 1000)}k`;
    return String(Math.round(num));
  };

  const formatResetHint = (resetTime) => {
    if (!resetTime) return '';
    try {
      const ts = typeof resetTime === 'string' ? Date.parse(resetTime) : Number(resetTime?.seconds || 0) * 1000;
      if (!Number.isFinite(ts) || ts <= Date.now()) return '';
      const mins = Math.max(1, Math.round((ts - Date.now()) / 60000));
      if (mins < 60) return `resets in ${mins}m`;
      const totalHours = Math.floor(mins / 60);
      const remMins = mins % 60;
      if (totalHours < 24) {
        return remMins > 0 ? `resets in ${totalHours}h ${remMins}m` : `resets in ${totalHours}h`;
      }
      const days = Math.floor(totalHours / 24);
      const remHours = totalHours % 24;
      return remHours > 0 ? `resets in ${days}d ${remHours}h` : `resets in ${days}d`;
    } catch {
      return '';
    }
  };

  const extractPct = (bucket) => {
    if (!bucket || typeof bucket !== 'object') return null;
    if (bucket.remaining?.case === 'remainingFraction') {
      const val = Number(bucket.remaining.value);
      if (!Number.isFinite(val)) return null;
      return Math.round(Math.max(0, Math.min(100, val * 100)));
    }
    if (typeof bucket.remainingPct === 'number' && Number.isFinite(bucket.remainingPct)) {
      return Math.round(Math.max(0, Math.min(100, bucket.remainingPct)));
    }
    return null;
  };

  const toneForPct = (pct) => {
    if (pct >= 60) return 'high';
    if (pct >= 35) return 'mid';
    if (pct >= 15) return 'warn';
    return 'low';
  };

  const toneForCtxPct = (pct) => {
    if (pct >= 85) return 'low';
    if (pct >= 70) return 'warn';
    if (pct >= 50) return 'mid';
    return 'high';
  };

  const getActiveLabel = (modelBtn) => {
    const fp = Hakiaura.getModelFiberProps(modelBtn);
    return String(fp?.selectedModel?.label || modelBtn?.getAttribute?.('data-model-label') || '').trim();
  };

  const parseResetMs = (resetTime) => {
    if (!resetTime) return null;
    try {
      const ts = typeof resetTime === 'string' ? Date.parse(resetTime) : Number(resetTime?.seconds || 0) * 1000;
      if (!Number.isFinite(ts) || ts <= Date.now()) return null;
      return Math.max(0, ts - Date.now());
    } catch {
      return null;
    }
  };

  const quotaMoodForPct = (pct) => {
    if (pct == null) return 'ok';
    if (pct <= 0) return 'empty';
    if (pct <= 10) return 'critical';
    if (pct <= 25) return 'low';
    return 'ok';
  };

  const resolveActiveCascadeId = () => Hakiaura.resolveActiveCascadeId?.() || '';

  // Discover host LS client via React Fiber Context (WeakRef + 15s cache, zero daemon needed)
  const findHostLsClient = () => {
    const now = Date.now();
    const cached = cachedLsClientRef?.deref?.();
    if (cached && now - cachedLsAt < LS_CACHE_MS) return cached;
    try {
      const rootEl = document.getElementById('root') || document.body?.firstElementChild;
      if (!rootEl) return null;
      const fk = Object.keys(rootEl).find((k) => k.startsWith('__reactContainer') || k.startsWith('__reactFiber'));
      const start = fk ? rootEl[fk]?.current || rootEl[fk] : null;
      if (!start) return null;

      const queue = [start];
      let visited = 0;
      while (queue.length && visited < 8000) {
        const f = queue.shift();
        visited += 1;
        const val = f?.memoizedProps?.value;
        if (val && typeof val === 'object') {
          const candidates = [val, val.client, val.lsClient, val.languageServerClient];
          for (let i = 0; i < candidates.length; i += 1) {
            const c = candidates[i];
            if (c && typeof c.getCascadeTrajectory === 'function') {
              cachedLsClientRef = typeof WeakRef === 'function' ? new WeakRef(c) : { deref: () => c };
              cachedLsAt = now;
              return c;
            }
          }
        }
        if (f?.child) queue.push(f.child);
        if (f?.sibling) queue.push(f.sibling);
      }
    } catch {}
    cachedLsAt = now;
    return null;
  };

  const detectModelMismatch = (routedModel, activeLabel) => {
    if (!routedModel || !activeLabel) return false;
    const normSelected = normalizeName(activeLabel);
    const normRouted = normalizeName(routedModel);
    const families = ['neon', 'carbon', 'hydrogen', 'argon', 'opus', 'sonnet', 'haiku', 'gemini', 'gpt'];
    const selFam = families.find((f) => normSelected.includes(f));
    const rtdFam = families.find((f) => normRouted.includes(f));
    return Boolean(selFam && rtdFam && selFam !== rtdFam);
  };

  const parseDurationSec = (val) => {
    if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? val : 0;
    const n = Number.parseFloat(String(val ?? ''));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const parseTrajectoryMetrics = (resp, activeLabel) => {
    const traj = resp?.trajectory || resp;
    const metas = Array.isArray(traj?.generatorMetadata) ? traj.generatorMetadata : [];
    if (metas.length === 0) return null;

    let latestUsage = null;
    let latestCtxWin = null;
    let totalPrompt = 0;
    let totalCacheRead = 0;
    let routedModel = '';
    const recentTtfts = [];
    let recentStream = 0;
    let recentOut = 0;
    const recentStart = Math.max(0, metas.length - 6);

    for (let i = 0; i < metas.length; i += 1) {
      const m = metas[i];
      const chat = m?.chatModel || m;
      const usage = chat?.usage || m?.usage;
      const ctxWin = chat?.chatStartMetadata?.contextWindowMetadata || null;
      if (ctxWin?.maxContextTokens) latestCtxWin = ctxWin;
      if (usage) {
        latestUsage = usage;
        const inp = Number(usage.inputTokens || usage.promptTokens || 0);
        const cache = Number(usage.cacheReadTokens || usage.cachedInputTokens || 0);
        const tot = inp + cache;
        if (tot > 0) {
          totalPrompt += tot;
          totalCacheRead += cache;
        }
      }
      if (chat?.modelDisplayName || chat?.model || m?.model) {
        routedModel = String(chat?.modelDisplayName || chat?.model || m?.model);
      }
      if (i >= recentStart) {
        const ttft = parseDurationSec(chat?.timeToFirstToken ?? chat?.timeToFirstTokenSeconds ?? m?.timeToFirstTokenSeconds);
        const stream = parseDurationSec(chat?.streamingDuration ?? chat?.durationSeconds ?? m?.durationSeconds);
        const outTok = Number(usage?.outputTokens || usage?.completionTokens || 0);
        if (ttft > 0) recentTtfts.push(ttft);
        if (outTok > 0 && stream >= 0.4) {
          recentStream += stream;
          recentOut += outTok;
        }
      }
    }

    const usedTokens = Number(
      latestCtxWin?.estimatedTokensUsed ||
        latestUsage?.contextTokens ||
        latestUsage?.totalTokens ||
        (Number(latestUsage?.inputTokens || 0) + Number(latestUsage?.cacheReadTokens || 0)) ||
        0,
    );
    const maxTokens = Number(latestCtxWin?.maxContextTokens || latestUsage?.maxContextTokens || traj?.maxContextTokens || 0);
    const ctxPct =
      maxTokens > 0 && usedTokens > 0
        ? Math.min(100, Math.max(1, Math.round((usedTokens / maxTokens) * 100)))
        : null;
    const cachePct = totalPrompt > 500 ? Math.min(100, Math.round((totalCacheRead / totalPrompt) * 100)) : null;

    let medianTtft = null;
    if (recentTtfts.length > 0) {
      recentTtfts.sort((a, b) => a - b);
      const mid = recentTtfts.length >> 1;
      const raw = recentTtfts.length % 2 ? recentTtfts[mid] : (recentTtfts[mid - 1] + recentTtfts[mid]) / 2;
      medianTtft = Number(raw.toFixed(1));
    }
    const avgTps = recentStream > 0 ? Math.round(recentOut / recentStream) : null;
    const mismatch = detectModelMismatch(routedModel, activeLabel);

    if (ctxPct === null && cachePct === null && !avgTps && !mismatch) return null;
    return {
      ctxPct,
      usedTokens,
      maxTokens,
      contextEstimated: false,
      cachePct,
      ttftSec: medianTtft,
      tps: avgTps,
      routedModel,
      mismatch,
    };
  };

  const resolveMetricsFromSidecarLs = (activeLabel) => {
    const ls = Hakiaura.getLsState?.();
    const s = ls?.connected ? ls.stats : null;
    if (!s) return null;
    const cid = resolveActiveCascadeId();
    if (cid && s.cascadeId && s.cascadeId !== cid) return null;
    const routed = s.model || s.routedModel || '';
    const mismatch = detectModelMismatch(routed, activeLabel);
    if (s.ctxPct == null && s.cachePct == null && !s.tps && !mismatch) return null;
    return {
      ctxPct: s.ctxPct ?? null,
      usedTokens: s.usedTokens || 0,
      maxTokens: s.maxTokens || 0,
      contextEstimated: Boolean(s.contextEstimated),
      cachePct: s.cachePct ?? null,
      ttftSec: s.ttftSec ?? null,
      tps: s.tps ?? null,
      routedModel: routed,
      mismatch,
    };
  };

  const maybeProbeTrajectory = (activeLabel) => {
    if (!telemetryEnabled || Hakiaura.destroyed) return;
    // Prefer sidecar incremental LS stats (pure memory read, includes post-compaction estimation & median TTFT)
    const fromLs = resolveMetricsFromSidecarLs(activeLabel);
    if (fromLs) {
      lastTrajMetrics = fromLs;
      return;
    }
    if (trajInFlight || Hakiaura.isWindowSleeping()) return;
    const cid = resolveActiveCascadeId();
    if (!cid) {
      lastTrajCid = '';
      lastTrajMetrics = null;
      return;
    }
    const now = Date.now();
    const isRunning = Boolean(Hakiaura.queryHost('cancelButton'));
    const minWait = isRunning ? TRAJ_ACTIVE_MS : TRAJ_IDLE_MS;
    if (cid === lastTrajCid && now - lastTrajAt < minWait) return;

    const client = findHostLsClient();
    if (!client) return;

    trajInFlight = true;
    lastTrajCid = cid;
    lastTrajAt = now;
    Promise.resolve()
      .then(() => client.getCascadeTrajectory({ cascadeId: cid }))
      .then((resp) => {
        if (Hakiaura.destroyed || cid !== lastTrajCid) return;
        const parsed = parseTrajectoryMetrics(resp, activeLabel);
        if (parsed) {
          lastTrajMetrics = parsed;
          Hakiaura.scheduleSync();
        }
      })
      .catch(() => {})
      .finally(() => {
        trajInFlight = false;
      });
  };

  const matchQuotaGroup = (groups, activeNorm) => {
    if (!Array.isArray(groups) || groups.length === 0) return null;
    if (activeNorm) {
      if (/\b(claude|opus|sonnet|haiku|gpt|openai|anthropic)\b/.test(activeNorm)) {
        const hit = groups.find((g) => /\b(claude|gpt|third)\b/.test(normalizeName(g.displayName || g.name)));
        if (hit) return hit;
      }
      if (/\bargon\b/.test(activeNorm)) {
        const hit = groups.find((g) => /\bargon\b/.test(normalizeName(g.displayName || g.name)));
        if (hit) return hit;
      }
      if (/\b(gemini|orchestrator|neon|carbon|hydrogen)\b/.test(activeNorm)) {
        const hit = groups.find((g) => {
          const n = normalizeName(g.displayName || g.name);
          return /\bgemini\b/.test(n) && !/\bargon\b/.test(n);
        });
        if (hit) return hit;
      }
      const subHit = groups.find((g) => {
        const gName = normalizeName(g.displayName || g.name);
        return gName && (activeNorm.includes(gName) || gName.includes(activeNorm.split(' ')[0]));
      });
      if (subHit) return subHit;
    }
    return groups[0];
  };

  const readPassiveQuota = (modelBtn, activeLabelOverride) => {
    const store = Hakiaura.findHostReduxStore();
    if (!store) return null;
    let st = null;
    try {
      st = store.getState();
    } catch {
      return null;
    }
    if (!st || typeof st !== 'object') return null;

    const activeLabel = activeLabelOverride ?? getActiveLabel(modelBtn);
    const activeNorm = normalizeName(activeLabel);

    const queries = st.modelQuotaApi?.queries;
    if (queries && typeof queries === 'object') {
      let bestEntry = null;
      let bestTs = -1;
      for (const [key, entry] of Object.entries(queries)) {
        if (!entry || typeof entry !== 'object') continue;
        if (entry.endpointName !== 'getModelQuota' && key !== 'all' && !key.startsWith('getModelQuota(')) continue;
        const groups = entry.data?.response?.groups || entry.data?.groups;
        if (!Array.isArray(groups) || groups.length === 0) continue;
        const ts = Number(entry.fulfilledTimeStamp || entry.startedTimeStamp || 0);
        if (!bestEntry || ts >= bestTs) {
          bestEntry = groups;
          bestTs = ts;
        }
      }
      if (bestEntry) {
        const targetGroup = matchQuotaGroup(bestEntry, activeNorm);
        const buckets = Array.isArray(targetGroup?.buckets) ? targetGroup.buckets : [];
        const b5h =
          buckets.find((b) => b.window === '5h' && !b.disabled) ||
          buckets.find((b) => !b.disabled) ||
          buckets[0] ||
          null;
        const bWeek =
          buckets.find((b) => /^(weekly|week|7d)$/i.test(String(b.window || '')) && !b.disabled) || null;

        const pct5h = extractPct(b5h);
        const pctWeek = bWeek && bWeek !== b5h ? extractPct(bWeek) : null;

        if (pct5h !== null) {
          const gTitle = String(targetGroup.displayName || targetGroup.name || 'Quota');
          const parts = [gTitle];
          const reset5h = formatResetHint(b5h?.resetTime);
          parts.push(reset5h ? `5h: ${pct5h}% left (${reset5h})` : `5h: ${pct5h}% left`);
          if (pctWeek !== null) {
            const resetWeek = formatResetHint(bWeek?.resetTime);
            parts.push(resetWeek ? `Weekly: ${pctWeek}% left (${resetWeek})` : `Weekly: ${pctWeek}% left`);
          }
          const reset5hMs = parseResetMs(b5h?.resetTime);
          const resetWeekMs = bWeek && bWeek !== b5h ? parseResetMs(bWeek?.resetTime) : null;
          const limitingResetMs =
            pctWeek !== null && pctWeek < pct5h ? resetWeekMs : reset5hMs;
          return {
            groupKey: gTitle,
            pct5h,
            pctWeek,
            reset5h,
            limitingResetMs,
            groups: bestEntry,
            tooltip: parts.join(' · '),
          };
        }
      }
    }

    const userStatus = st.userStatus?.userStatus || st.userStatus;
    const configs = userStatus?.cascadeModelConfigData?.clientModelConfigs;
    if (Array.isArray(configs) && configs.length > 0) {
      const hit =
        configs.find((m) => m && !m.disabled && activeNorm && normalizeName(m.label) === activeNorm) ||
        configs.find((m) => m && !m.disabled && typeof m.quotaInfo?.remainingFraction === 'number');
      if (hit && typeof hit.quotaInfo?.remainingFraction === 'number') {
        const pct = Math.round(Math.max(0, Math.min(100, Number(hit.quotaInfo.remainingFraction) * 100)));
        const reset = formatResetHint(hit.quotaInfo.resetTime);
        const title = hit.label || 'Model';
        return {
          groupKey: title,
          pct5h: pct,
          pctWeek: null,
          reset5h: reset,
          limitingResetMs: parseResetMs(hit.quotaInfo.resetTime),
          groups: null,
          tooltip: reset ? `${title} · 5h: ${pct}% left (${reset})` : `${title} · 5h: ${pct}% left`,
        };
      }
    }

    return null;
  };

  const resolveComposerSlot = () => {
    const cards = Array.from(document.querySelectorAll('.surface-composer-card')).filter((c) => {
      if (!c.isConnected) return false;
      if (c.closest('.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]')) {
        return false;
      }
      return true;
    });
    const card =
      cards.find((c) => c.closest('[data-testid="conversation-view"]')) ||
      cards[0] ||
      null;
    if (!card) return null;
    const modelBtn = card.querySelector('[data-testid="model-selector-trigger"]');
    if (!modelBtn) return null;
    const wrap = modelBtn.closest('.no-focus-agent-input');
    const parent = wrap?.parentElement || modelBtn.parentElement;
    const slot = wrap || modelBtn;
    const footer = card.querySelector('.agy-composer-footer, [data-testid="input-box-bottom-toolbar"]') || card;
    return parent ? { parent, slot, modelBtn, footer } : null;
  };

  // Hysteresis width tier calculator (12px deadband prevents jitter near breakpoints)
  const computeNextTier = (width, prev) => {
    if (prev === 0) {
      if (width < 384) return 2;
      if (width < 514) return 1;
      return 0;
    }
    if (prev === 1) {
      if (width >= 526) return 0;
      if (width < 384) return 2;
      return 1;
    }
    if (width >= 526) return 0;
    if (width >= 396) return 1;
    return 2;
  };

  const bindFooterResize = (footer, pill) => {
    if (observedFooter === footer) {
      if (pill) pill.setAttribute('data-tier', String(currentTier));
      return;
    }
    if (unsubFooterResize) {
      unsubFooterResize();
      unsubFooterResize = null;
    }
    observedFooter = footer;
    if (!footer) return;
    const applyWidth = (w) => {
      const next = computeNextTier(w, currentTier);
      if (next !== currentTier) {
        currentTier = next;
        document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.setAttribute('data-tier', String(currentTier)));
      }
    };
    applyWidth(footer.getBoundingClientRect().width || 600);
    if (pill) pill.setAttribute('data-tier', String(currentTier));
    unsubFooterResize = Hakiaura.observeResize(footer, (entry) => {
      applyWidth(entry.contentRect?.width || footer.getBoundingClientRect().width || 600);
    });
  };

  const buildSep = (extraClass = '') => {
    const sep = document.createElement('span');
    sep.className = extraClass ? `hakiaura-mini-hud-sep ${extraClass}` : 'hakiaura-mini-hud-sep';
    sep.setAttribute('aria-hidden', 'true');
    return sep;
  };

  const buildSegment = (winKey, labelText, valText, tone, extraClass = '') => {
    const seg = document.createElement('span');
    seg.className = extraClass ? `hakiaura-mini-hud-seg ${extraClass}` : 'hakiaura-mini-hud-seg';
    seg.setAttribute('data-window', winKey);
    seg.setAttribute('data-tone', tone);

    const dot = document.createElement('span');
    dot.className = 'hakiaura-mini-hud-dot';
    dot.setAttribute('aria-hidden', 'true');
    seg.appendChild(dot);

    if (labelText) {
      const lbl = document.createElement('span');
      lbl.className = 'hakiaura-mini-hud-lbl';
      lbl.textContent = labelText;
      seg.appendChild(lbl);
    }

    const val = document.createElement('span');
    val.className = 'hakiaura-mini-hud-val';
    val.textContent = valText;
    seg.appendChild(val);

    return seg;
  };

  const buildContextRingSeg = (ctxPct, estimated = false) => {
    const seg = document.createElement('span');
    seg.className = 'hakiaura-mini-hud-seg hakiaura-hud-ctx';
    seg.setAttribute('data-tone', toneForCtxPct(ctxPct));

    const r = 4.6;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - ctxPct / 100);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('viewBox', '0 0 14 14');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('hakiaura-hud-ring');
    svg.innerHTML = `<circle cx="7" cy="7" r="${r}" fill="none" stroke="currentColor" stroke-opacity="0.2" stroke-width="1.8"/><circle cx="7" cy="7" r="${r}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 7 7)"/>`;

    const val = document.createElement('span');
    val.className = 'hakiaura-mini-hud-val';
    val.textContent = estimated ? `~${ctxPct}%` : `${ctxPct}%`;
    seg.append(svg, val);
    return seg;
  };

  const syncMiniHud = () => {
    if (Hakiaura.destroyed) return;
    const target = resolveComposerSlot();
    if (!target) {
      document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.remove());
      return;
    }

    const activeLabel = getActiveLabel(target.modelBtn);
    const now = Date.now();
    if (activeLabel !== lastActiveLabel || now - lastEvalAt >= MIN_UPDATE_INTERVAL_MS || lastQuota === null) {
      lastActiveLabel = activeLabel;
      lastEvalAt = now;
      const quota = readPassiveQuota(target.modelBtn, activeLabel);
      if (quota) lastQuota = quota;
    }

    if (telemetryEnabled) {
      maybeProbeTrajectory(activeLabel);
    }

    if (lastQuota === null && !lastTrajMetrics) {
      document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.remove());
      return;
    }

    document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => {
      if (el.parentElement !== target.parent) el.remove();
    });

    let pill = target.parent.querySelector(`.${HUD_CLASS}`);
    if (!pill) {
      pill = document.createElement('span');
      pill.className = HUD_CLASS;
      pill.setAttribute('data-hakiaura-own', '1');
      if (target.slot.nextSibling) target.parent.insertBefore(pill, target.slot.nextSibling);
      else target.parent.appendChild(pill);
    }

    bindFooterResize(target.footer, pill);

    const m = telemetryEnabled ? lastTrajMetrics : null;
    const tooltipParts = [];
    if (m?.ctxPct != null) {
      const estTag = m.contextEstimated ? ' est. post-compact' : '';
      tooltipParts.push(`Context: ${m.contextEstimated ? '~' : ''}${m.ctxPct}% (${formatCompactTokens(m.usedTokens)} / ${formatCompactTokens(m.maxTokens)}${estTag})`);
    }
    if (m?.cachePct != null) tooltipParts.push(`Cache: ${m.cachePct}%`);
    if (m?.ttftSec != null || m?.tps != null) {
      const sp = [m.ttftSec ? `TTFT ${m.ttftSec}s` : '', m.tps ? `${m.tps} tok/s` : ''].filter(Boolean).join(' · ');
      if (sp) tooltipParts.push(sp);
    }
    if (m?.mismatch) tooltipParts.push(`Routed: ${m.routedModel}`);
    if (lastQuota?.tooltip) tooltipParts.push(lastQuota.tooltip);
    const fullTooltip = tooltipParts.join(' | ');

    const sig = `${lastQuota?.pct5h}|${lastQuota?.pctWeek}|${m?.ctxPct}|${m?.contextEstimated ? 1 : 0}|${m?.cachePct}|${m?.tps}|${m?.ttftSec}|${m?.mismatch}|${fullTooltip}`;
    if (pill.getAttribute('data-hakiaura-hud-sig') === sig) return;

    const minPct = lastQuota
      ? lastQuota.pctWeek !== null
        ? Math.min(lastQuota.pct5h, lastQuota.pctWeek)
        : lastQuota.pct5h
      : 100;
    const nextMood = lastQuota ? quotaMoodForPct(minPct) : 'ok';
    Hakiaura.latestQuotaPct = minPct;
    Hakiaura.latestQuotaMood = nextMood;

    if (lastQuota) {
      const groupKey = lastQuota.groupKey || 'default';
      const resetSoon =
        lastQuota.limitingResetMs != null &&
        lastQuota.limitingResetMs <= 20 * 60 * 1000 &&
        minPct <= 50;
      if (prevQuotaTrack && prevQuotaTrack.groupKey === groupKey) {
        if (minPct - prevQuotaTrack.pct >= 12) {
          Hakiaura.emitQuotaEvent?.({ type: 'quota_refilled', pct: minPct, prevPct: prevQuotaTrack.pct });
        }
        if (resetSoon && !prevQuotaTrack.resetSoon) {
          Hakiaura.emitQuotaEvent?.({ type: 'reset_soon', pct: minPct, resetInMs: lastQuota.limitingResetMs });
        }
        if (nextMood !== prevQuotaTrack.mood) {
          Hakiaura.emitQuotaEvent?.({ type: 'quota_mood_changed', mood: nextMood, pct: minPct });
        }
      }
      prevQuotaTrack = { groupKey, pct: minPct, mood: nextMood, resetSoon };
    }
    const outerTone =
      m?.ctxPct != null && m.ctxPct >= 85
        ? 'low'
        : m?.ctxPct != null && m.ctxPct >= 70 && minPct >= 35
          ? 'warn'
          : toneForPct(minPct);

    pill.setAttribute('data-tone', outerTone);
    pill.setAttribute('title', fullTooltip);
    pill.setAttribute('data-hakiaura-hud-sig', sig);

    const frag = document.createDocumentFragment();
    let hasPrev = false;

    if (m?.ctxPct != null) {
      frag.appendChild(buildContextRingSeg(m.ctxPct, Boolean(m.contextEstimated)));
      hasPrev = true;
    }

    if (lastQuota) {
      if (hasPrev) frag.appendChild(buildSep());
      frag.appendChild(buildSegment('5h', '5h', `${lastQuota.pct5h}%`, toneForPct(lastQuota.pct5h)));
      hasPrev = true;
      if (lastQuota.pctWeek !== null) {
        frag.appendChild(buildSep('hakiaura-hud-tier-1'));
        frag.appendChild(buildSegment('week', 'W', `${lastQuota.pctWeek}%`, toneForPct(lastQuota.pctWeek), 'hakiaura-hud-tier-1'));
      }
    }

    if (m?.cachePct != null) {
      if (hasPrev) frag.appendChild(buildSep('hakiaura-hud-tier-0'));
      frag.appendChild(
        buildSegment('cache', 'C', `${m.cachePct}%`, m.cachePct >= 50 ? 'high' : 'mid', 'hakiaura-hud-tier-0'),
      );
      hasPrev = true;
    }

    if (m?.tps != null) {
      if (hasPrev) frag.appendChild(buildSep('hakiaura-hud-tier-0'));
      const speedText = m.ttftSec ? `${m.ttftSec}s·${m.tps}t/s` : `${m.tps}t/s`;
      frag.appendChild(buildSegment('speed', '', speedText, 'high', 'hakiaura-hud-tier-0 hakiaura-hud-speed'));
      hasPrev = true;
    }

    if (m?.mismatch) {
      if (hasPrev) frag.appendChild(buildSep());
      const badge = document.createElement('span');
      badge.className = 'hakiaura-hud-mismatch';
      badge.textContent = '⚡';
      badge.title = `实际路由模型：${m.routedModel}`;
      frag.appendChild(badge);
    }

    pill.replaceChildren(frag);
  };

  Hakiaura.getTelemetrySnapshot = () => ({
    quota: lastQuota,
    trajectory: lastTrajMetrics,
    activeLabel: lastActiveLabel,
  });

  const unsubPref = Hakiaura.onPrefChange(PREF_TELEMETRY, (v) => {
    telemetryEnabled = Boolean(v);
    syncMiniHud();
  });

  const unsubLsUpdate = Hakiaura.onLsUpdate ? Hakiaura.onLsUpdate(() => syncMiniHud()) : () => {};

  Hakiaura.subscribeSync(syncMiniHud);
  Hakiaura.registerCleanup(() => {
    unsubPref();
    unsubLsUpdate();
    if (unsubFooterResize) {
      unsubFooterResize();
      unsubFooterResize = null;
    }
    observedFooter = null;
    delete Hakiaura.getTelemetrySnapshot;
    document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.remove());
  });
})();
