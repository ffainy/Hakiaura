(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const HUD_CLASS = 'hakiaura-mini-hud';
  const MIN_UPDATE_INTERVAL_MS = 2000;
  let lastEvalAt = 0;
  let lastActiveLabel = '';
  let lastQuota = null;

  const normalizeName = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\b(low|med(?:ium)?|high|max|xhigh|extra\s*high|default)\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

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

  const getActiveLabel = (modelBtn) => {
    const fp = Hakiaura.getModelFiberProps(modelBtn);
    return String(fp?.selectedModel?.label || modelBtn?.getAttribute?.('data-model-label') || '').trim();
  };

  const matchQuotaGroup = (groups, activeNorm) => {
    if (!Array.isArray(groups) || groups.length === 0) return null;
    if (activeNorm) {
      if (/\b(claude|opus|sonnet|haiku|gpt|openai)\b/.test(activeNorm)) {
        const hit = groups.find((g) => /\b(claude|gpt)\b/.test(normalizeName(g.displayName || g.name)));
        if (hit) return hit;
      }
      if (/\b(gemini|orchestrator|neon|carbon|hydrogen|argon)\b/.test(activeNorm)) {
        const hit = groups.find((g) => /\bgemini\b/.test(normalizeName(g.displayName || g.name)));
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

    // 1. Prefer RTK Query `modelQuotaApi.queries`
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
          return {
            pct5h,
            pctWeek,
            tooltip: parts.join(' · '),
          };
        }
      }
    }

    // 2. Fallback: passive `userStatus.cascadeModelConfigData.clientModelConfigs`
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
          pct5h: pct,
          pctWeek: null,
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
    return parent ? { parent, slot, modelBtn } : null;
  };

  const buildSegment = (winKey, labelText, pct) => {
    const seg = document.createElement('span');
    seg.className = 'hakiaura-mini-hud-seg';
    seg.setAttribute('data-window', winKey);
    seg.setAttribute('data-tone', toneForPct(pct));

    const dot = document.createElement('span');
    dot.className = 'hakiaura-mini-hud-dot';
    dot.setAttribute('aria-hidden', 'true');
    seg.appendChild(dot);

    const lbl = document.createElement('span');
    lbl.className = 'hakiaura-mini-hud-lbl';
    lbl.textContent = labelText;
    seg.appendChild(lbl);

    const val = document.createElement('span');
    val.className = 'hakiaura-mini-hud-val';
    val.textContent = `${pct}%`;
    seg.appendChild(val);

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
      if (quota) {
        lastQuota = quota;
      }
    }

    if (lastQuota === null) {
      document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.remove());
      return;
    }

    // Remove stray pills from other containers
    document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => {
      if (el.parentElement !== target.parent) el.remove();
    });

    let pill = target.parent.querySelector(`.${HUD_CLASS}`);
    if (!pill) {
      pill = document.createElement('span');
      pill.className = HUD_CLASS;
      if (target.slot.nextSibling) target.parent.insertBefore(pill, target.slot.nextSibling);
      else target.parent.appendChild(pill);
    }

    const sig = `${lastQuota.pct5h}|${lastQuota.pctWeek}|${lastQuota.tooltip}`;
    if (pill.getAttribute('data-hakiaura-hud-sig') === sig) return;

    const minPct = lastQuota.pctWeek !== null ? Math.min(lastQuota.pct5h, lastQuota.pctWeek) : lastQuota.pct5h;
    Hakiaura.latestQuotaPct = minPct;
    const outerTone = toneForPct(minPct);

    pill.setAttribute('data-tone', outerTone);
    pill.setAttribute('title', lastQuota.tooltip);
    pill.setAttribute('data-hakiaura-hud-sig', sig);

    const frag = document.createDocumentFragment();
    frag.appendChild(buildSegment('5h', '5h', lastQuota.pct5h));
    if (lastQuota.pctWeek !== null) {
      const sep = document.createElement('span');
      sep.className = 'hakiaura-mini-hud-sep';
      sep.setAttribute('aria-hidden', 'true');
      frag.appendChild(sep);
      frag.appendChild(buildSegment('week', 'W', lastQuota.pctWeek));
    }
    pill.replaceChildren(frag);
  };

  Hakiaura.subscribeSync(syncMiniHud);
  Hakiaura.registerCleanup(() => {
    document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.remove());
  });
})();
