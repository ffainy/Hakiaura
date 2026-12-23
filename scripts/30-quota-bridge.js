/*
 * Hakiaura Headless Passive Quota Bridge
 * - Reads host Redux quota cache passively (zero polling, zero DOM injected into composer).
 * - Feeds Hakiaura.latestQuotaPct / latestQuotaMood / quota events for the Hakimi mascot
 *   and exposes Hakiaura.readQuotaSnapshot() for the Home Stats Card's "模型配额" tab.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const MIN_UPDATE_INTERVAL_MS = 2000;

  let lastEvalAt = 0;
  let lastActiveLabel = '';
  let lastQuota = null;
  let prevQuotaTrack = null;

  const normalizeName = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\b(low|med(?:ium)?|high|max|xhigh|extra\s*high|default)\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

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

  const formatResetText = (resetTime) => {
    const ms = parseResetMs(resetTime);
    if (ms == null) return '';
    const mins = Math.max(1, Math.round(ms / 60000));
    if (mins < 60) return t('quota.resetMinutes', { mins });
    const totalHours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (totalHours < 24) {
      return remMins > 0
        ? t('quota.resetHoursMinutes', { hours: totalHours, mins: remMins })
        : t('quota.resetHours', { hours: totalHours });
    }
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return remHours > 0
      ? t('quota.resetDaysHours', { days, hours: remHours })
      : t('quota.resetDays', { days });
  };

  const extractPct = (bucket) => {
    if (!bucket || typeof bucket !== 'object') return null;
    if (bucket.remaining?.case === 'remainingFraction') {
      const val = Number(bucket.remaining.value);
      if (!Number.isFinite(val)) return null;
      return Math.round(Math.max(0, Math.min(100, val * 100)));
    }
    const rawFrac = bucket.remainingFraction ?? bucket.remaining_fraction;
    if (rawFrac !== undefined && rawFrac !== null && rawFrac !== '') {
      const val = Number(rawFrac);
      if (Number.isFinite(val)) {
        return Math.round(Math.max(0, Math.min(100, val * 100)));
      }
    }
    if (typeof bucket.remainingPct === 'number' && Number.isFinite(bucket.remainingPct)) {
      return Math.round(Math.max(0, Math.min(100, bucket.remainingPct)));
    }
    return null;
  };

  const quotaMoodForPct = (pct) => {
    if (pct == null) return 'ok';
    if (pct <= 0) return 'empty';
    if (pct <= 10) return 'critical';
    if (pct <= 25) return 'low';
    return 'ok';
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
      if (/\b(gemini|orchestrator|neon|carbon|hydrogen|helium)\b/.test(activeNorm)) {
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

  const readActiveModelLabel = () => {
    const btn = document.querySelector('[data-testid="model-selector-trigger"]');
    if (!btn) return '';
    const fp = Hakiaura.getModelFiberProps?.(btn);
    return String(fp?.selectedModel?.label || btn.getAttribute?.('data-model-label') || '').trim();
  };

  const extractIncludedModels = (desc) => {
    const raw = String(desc || '').trim();
    if (!raw) return '';
    const m = raw.match(/models?\s+within\s+this\s+group:\s*(.+)$/i);
    if (!m || !m[1]) return '';
    return m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' · ');
  };

  const formatPoolDisplayName = (rawName, modelsText) => {
    const raw = String(rawName || 'Model Pool').trim();
    const lower = raw.toLowerCase();
    const mLower = String(modelsText || '').toLowerCase();
    if (/\bgemini\b/.test(lower)) return 'Gemini';
    if (/\bclaude\b/.test(lower) && !/\bgpt\b/.test(mLower)) return 'Claude';
    if (/\bargon\b/.test(lower)) return 'Argon';
    return raw;
  };

  const classifyPoolKey = (name, modelsText) => {
    const lower = `${name || ''} ${modelsText || ''}`.toLowerCase();
    if (/\bclaude\b/.test(lower)) return 'claude';
    if (/\bargon\b/.test(lower)) return 'argon';
    if (/\bgemini\b/.test(lower)) return 'gemini';
    return 'default';
  };

  const classifyPoolTone = (poolKey) => {
    if (poolKey === 'claude') return 'opus';
    if (poolKey === 'argon') return 'argon';
    if (poolKey === 'gemini') return 'neon';
    return 'default';
  };

  const parseQuotaGroup = (g) => {
    const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
    const b5h =
      buckets.find((b) => !b?.disabled && (b?.window === '5h' || /5h/i.test(String(b?.bucketId || b?.id || '')))) ||
      buckets.find((b) => !b?.disabled && !/weekly|week|7d/i.test(String(b?.window || b?.bucketId || ''))) ||
      null;
    const bWeek =
      buckets.find(
        (b) => !b?.disabled && /^(weekly|week|7d)$/i.test(String(b?.window || '')) || /weekly|week|7d/i.test(String(b?.bucketId || b?.id || '')),
      ) || null;
    const pct5h = extractPct(b5h);
    const pctWeek = bWeek && bWeek !== b5h ? extractPct(bWeek) : null;
    if (pct5h === null && pctWeek === null) return null;

    const modelsText = extractIncludedModels(g?.description);
    const rawName = String(g?.displayName || g?.name || 'Model Pool');
    const name = formatPoolDisplayName(rawName, modelsText);
    const poolKey = classifyPoolKey(rawName, modelsText);
    const reset5hMs = parseResetMs(b5h?.resetTime ?? b5h?.reset_time);
    const resetWeekMs = bWeek && bWeek !== b5h ? parseResetMs(bWeek?.resetTime ?? bWeek?.reset_time) : null;
    const limitingPct =
      pct5h !== null && pctWeek !== null ? Math.min(pct5h, pctWeek) : (pct5h ?? pctWeek ?? 100);
    const limitingResetMs =
      pctWeek !== null && (pct5h === null || pctWeek < pct5h) ? resetWeekMs : reset5hMs;

    return {
      name,
      poolKey,
      tone: classifyPoolTone(poolKey),
      modelsText,
      pct5h,
      pctWeek,
      reset5hText: formatResetText(b5h?.resetTime ?? b5h?.reset_time),
      resetWeekText: bWeek && bWeek !== b5h ? formatResetText(bWeek?.resetTime ?? bWeek?.reset_time) : '',
      reset5hMs,
      resetWeekMs,
      limitingPct,
      limitingResetMs,
    };
  };

  const buildSnapshotFromGroups = (rawGroups, syncedAt, activeNorm) => {
    if (!Array.isArray(rawGroups) || rawGroups.length === 0) return null;
    const parsedGroups = rawGroups.map(parseQuotaGroup).filter(Boolean);
    if (parsedGroups.length === 0) return null;
    const targetRaw = matchQuotaGroup(rawGroups, activeNorm);
    const activeGroup = (targetRaw && parseQuotaGroup(targetRaw)) || parsedGroups[0];
    return {
      syncedAt: syncedAt || Date.now(),
      activeGroup,
      groups: parsedGroups,
    };
  };

  const readQuotaSnapshot = (activeLabelOverride) => {
    const store = Hakiaura.findHostReduxStore?.();
    if (!store) return null;
    let st = null;
    try {
      st = store.getState();
    } catch {
      return null;
    }
    if (!st || typeof st !== 'object') return null;

    const activeLabel = activeLabelOverride ?? readActiveModelLabel();
    const activeNorm = normalizeName(activeLabel);

    let reduxSnap = null;
    const queries = st.modelQuotaApi?.queries;
    if (queries && typeof queries === 'object') {
      let bestRaw = null;
      let bestTs = -1;
      for (const [key, entry] of Object.entries(queries)) {
        if (!entry || typeof entry !== 'object') continue;
        if (entry.endpointName !== 'getModelQuota' && key !== 'all' && !key.startsWith('getModelQuota(')) continue;
        const groups = entry.data?.response?.groups || entry.data?.groups;
        if (!Array.isArray(groups) || groups.length === 0) continue;
        const ts = Number(entry.fulfilledTimeStamp || entry.startedTimeStamp || 0);
        if (!bestRaw || ts >= bestTs) {
          bestRaw = groups;
          bestTs = ts;
        }
      }
      if (bestRaw) {
        reduxSnap = buildSnapshotFromGroups(bestRaw, bestTs, activeNorm);
      }
    }

    const sidecarQuota = Hakiaura.getQuotaSummary?.();
    const sidecarSnap = sidecarQuota?.groups?.length
      ? buildSnapshotFromGroups(sidecarQuota.groups, sidecarQuota.fetchedAt, activeNorm)
      : null;

    if (reduxSnap && sidecarSnap) {
      if (sidecarSnap.groups.length > reduxSnap.groups.length) return sidecarSnap;
      return sidecarSnap.syncedAt > reduxSnap.syncedAt ? sidecarSnap : reduxSnap;
    }
    if (reduxSnap) return reduxSnap;
    if (sidecarSnap) return sidecarSnap;

    const userStatus = st.userStatus?.userStatus || st.userStatus;
    const configs = userStatus?.cascadeModelConfigData?.clientModelConfigs;
    if (Array.isArray(configs) && configs.length > 0) {
      const hit =
        configs.find((m) => m && !m.disabled && activeNorm && normalizeName(m.label) === activeNorm) ||
        configs.find((m) => m && !m.disabled && typeof m.quotaInfo?.remainingFraction === 'number');
      if (hit && typeof hit.quotaInfo?.remainingFraction === 'number') {
        const pct = Math.round(Math.max(0, Math.min(100, Number(hit.quotaInfo.remainingFraction) * 100)));
        const group = {
          name: String(hit.label || 'Model'),
          pct5h: pct,
          pctWeek: null,
          reset5hText: formatResetText(hit.quotaInfo.resetTime),
          resetWeekText: '',
          reset5hMs: parseResetMs(hit.quotaInfo.resetTime),
          resetWeekMs: null,
          limitingPct: pct,
          limitingResetMs: parseResetMs(hit.quotaInfo.resetTime),
        };
        return {
          syncedAt: Date.now(),
          activeGroup: group,
          groups: [group],
        };
      }
    }

    return null;
  };

  const syncPassiveQuota = () => {
    if (Hakiaura.destroyed) return;
    // Remove any leftover legacy mini-hud pills from previous versions
    document.querySelectorAll('.hakiaura-mini-hud').forEach((el) => el.remove());

    const activeLabel = readActiveModelLabel();
    const now = Date.now();
    if (activeLabel !== lastActiveLabel || now - lastEvalAt >= MIN_UPDATE_INTERVAL_MS || lastQuota === null) {
      lastActiveLabel = activeLabel;
      lastEvalAt = now;
      const snap = readQuotaSnapshot(activeLabel);
      if (snap) lastQuota = snap;
    }

    const active = lastQuota?.activeGroup;
    if (!active) return;

    const minPct = active.limitingPct;
    const nextMood = quotaMoodForPct(minPct);
    Hakiaura.latestQuotaPct = minPct;
    Hakiaura.latestQuotaMood = nextMood;

    const groupKey = active.name || 'default';
    const resetSoon =
      active.limitingResetMs != null &&
      active.limitingResetMs <= 20 * 60 * 1000 &&
      minPct <= 50;

    if (prevQuotaTrack && prevQuotaTrack.groupKey === groupKey) {
      if (minPct - prevQuotaTrack.pct >= 12) {
        Hakiaura.emitQuotaEvent?.({ type: 'quota_refilled', pct: minPct, prevPct: prevQuotaTrack.pct });
      }
      if (resetSoon && !prevQuotaTrack.resetSoon) {
        Hakiaura.emitQuotaEvent?.({ type: 'reset_soon', pct: minPct, resetInMs: active.limitingResetMs });
      }
      if (nextMood !== prevQuotaTrack.mood) {
        Hakiaura.emitQuotaEvent?.({ type: 'quota_mood_changed', mood: nextMood, pct: minPct });
      }
    }
    prevQuotaTrack = { groupKey, pct: minPct, mood: nextMood, resetSoon };
  };

  const unsubQuotaSummary = Hakiaura.onQuotaSummaryUpdate
    ? Hakiaura.onQuotaSummaryUpdate(() => {
        const fresh = readQuotaSnapshot();
        if (fresh) {
          lastQuota = fresh;
          syncPassiveQuota();
        }
      })
    : () => {};

  Hakiaura.readQuotaSnapshot = () => {
    const fresh = readQuotaSnapshot();
    if (fresh) lastQuota = fresh;
    return lastQuota;
  };

  Hakiaura.subscribeSync(syncPassiveQuota);
  Hakiaura.registerCleanup(() => {
    unsubQuotaSummary();
    delete Hakiaura.readQuotaSnapshot;
    document.querySelectorAll('.hakiaura-mini-hud').forEach((el) => el.remove());
  });
})();
