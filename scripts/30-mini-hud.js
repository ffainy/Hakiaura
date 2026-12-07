(() => {
  const AgyTweaks = globalThis.__agyUiTweaks;
  if (!AgyTweaks) return;

  const HUD_CLASS = 'agy-mini-hud';
  const MIN_UPDATE_INTERVAL_MS = 2000;
  let lastEvalAt = 0;
  let lastQuotaPct = null;
  let lastQuotaTooltip = '';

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
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return m > 0 ? `resets in ${h}h ${m}m` : `resets in ${h}h`;
    } catch {
      return '';
    }
  };

  const readPassiveQuota = (modelBtn) => {
    const store = AgyTweaks.findHostReduxStore();
    if (!store) return null;
    let st = null;
    try {
      st = store.getState();
    } catch {
      return null;
    }
    if (!st || typeof st !== 'object') return null;

    const fp = AgyTweaks.getModelFiberProps(modelBtn);
    const activeLabel = String(fp?.selectedModel?.label || modelBtn?.getAttribute?.('data-model-label') || modelBtn?.textContent || '').trim();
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
        let matchedGroup = null;
        if (activeNorm) {
          matchedGroup = bestEntry.find((g) => {
            const gName = normalizeName(g.displayName || g.name);
            return gName && (activeNorm.includes(gName) || gName.includes(activeNorm.split(' ')[0]));
          });
        }
        const targetGroup = matchedGroup || bestEntry[0];
        const buckets = Array.isArray(targetGroup?.buckets) ? targetGroup.buckets : [];
        const b5h = buckets.find((b) => b.window === '5h' && !b.disabled) || buckets.find((b) => !b.disabled) || buckets[0];
        if (b5h) {
          let pct = null;
          if (b5h.remaining?.case === 'remainingFraction') {
            pct = Math.round(Math.max(0, Math.min(100, Number(b5h.remaining.value || 0) * 100)));
          } else if (typeof b5h.remainingPct === 'number') {
            pct = Math.round(Math.max(0, Math.min(100, b5h.remainingPct)));
          }
          if (pct !== null) {
            const gTitle = String(targetGroup.displayName || targetGroup.name || 'Quota');
            const reset = formatResetHint(b5h.resetTime);
            return {
              pct,
              tooltip: reset ? `${gTitle} ${pct}% left (${reset})` : `${gTitle} ${pct}% left`,
            };
          }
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
          pct,
          tooltip: reset ? `${title} ${pct}% left (${reset})` : `${title} ${pct}% left`,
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

  const syncMiniHud = () => {
    if (AgyTweaks.destroyed) return;
    const target = resolveComposerSlot();
    if (!target) {
      document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.remove());
      return;
    }

    const now = Date.now();
    if (now - lastEvalAt >= MIN_UPDATE_INTERVAL_MS || lastQuotaPct === null) {
      lastEvalAt = now;
      const quota = readPassiveQuota(target.modelBtn);
      if (quota) {
        lastQuotaPct = quota.pct;
        lastQuotaTooltip = quota.tooltip;
      }
    }

    if (lastQuotaPct === null) {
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
      pill.innerHTML = '<span class="agy-mini-hud-dot" aria-hidden="true"></span><span class="agy-mini-hud-val"></span>';
      if (target.slot.nextSibling) target.parent.insertBefore(pill, target.slot.nextSibling);
      else target.parent.appendChild(pill);
    }

    const tone = lastQuotaPct <= 15 ? 'low' : lastQuotaPct <= 35 ? 'warn' : 'ok';
    if (pill.getAttribute('data-tone') !== tone) pill.setAttribute('data-tone', tone);
    if (pill.getAttribute('title') !== lastQuotaTooltip) pill.setAttribute('title', lastQuotaTooltip);
    const valEl = pill.querySelector('.agy-mini-hud-val');
    const text = `${lastQuotaPct}%`;
    if (valEl && valEl.textContent !== text) valEl.textContent = text;
  };

  AgyTweaks.subscribeSync(syncMiniHud);
  AgyTweaks.registerCleanup(() => {
    document.querySelectorAll(`.${HUD_CLASS}`).forEach((el) => el.remove());
  });
})();
