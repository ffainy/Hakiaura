(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

  const PREF_KEY = 'homeStatusStrip';
  const STRIP_CLASS = 'hakiaura-home-status';
  const CACHE_KEY = 'hakiaura-home-stats-v1';
  const CACHE_TTL_MS = 5 * 60 * 1000;

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let expanded = false;
  let stripEl = null;
  let popoverEl = null;
  let lastRenderSig = '';

  const extractPct = (bucket) => {
    if (!bucket || typeof bucket !== 'object') return null;
    if (bucket.remaining?.case === 'remainingFraction') {
      const val = Number(bucket.remaining.value);
      return Number.isFinite(val) ? Math.round(Math.max(0, Math.min(100, val * 100))) : null;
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

  const readHomeStats = () => {
    const now = Date.now();
    const out = {
      totalConvos: 0,
      recent7d: 0,
      workspaces: 0,
      groups: [],
    };

    try {
      const store = Hakiaura.findHostReduxStore();
      const st = store?.getState?.();
      if (st && typeof st === 'object') {
        const summariesObj = st.trajectorySummaries?.summaries || st.trajectorySummaries;
        const list = Array.isArray(summariesObj)
          ? summariesObj
          : summariesObj && typeof summariesObj === 'object'
            ? Object.values(summariesObj)
            : [];
        if (list.length > 0) {
          out.totalConvos = list.length;
          const weekAgo = now - 7 * 86400_000;
          const wsSet = new Set();
          for (let i = 0; i < list.length; i += 1) {
            const item = list[i];
            if (!item || typeof item !== 'object') continue;
            const rawTs = item.lastModifiedTime || item.updatedAt || item.createdTime;
            const ts = typeof rawTs === 'string'
              ? Date.parse(rawTs)
              : typeof rawTs === 'number'
                ? rawTs
                : Number(rawTs?.seconds || 0) * 1000;
            if (Number.isFinite(ts) && ts >= weekAgo) out.recent7d += 1;
            const ws = item.workspaces?.[0]?.workspaceFolderAbsoluteUri || item.workspaceUri || item.cwd;
            if (ws) wsSet.add(String(ws));
          }
          out.workspaces = wsSet.size;
        }

        const queries = st.modelQuotaApi?.queries;
        if (queries && typeof queries === 'object') {
          let bestGroups = null;
          let bestTs = -1;
          for (const [k, entry] of Object.entries(queries)) {
            if (!entry || typeof entry !== 'object') continue;
            if (entry.endpointName !== 'getModelQuota' && k !== 'all' && !k.startsWith('getModelQuota(')) continue;
            const groups = entry.data?.response?.groups || entry.data?.groups;
            if (!Array.isArray(groups) || groups.length === 0) continue;
            const ts = Number(entry.fulfilledTimeStamp || entry.startedTimeStamp || 0);
            if (!bestGroups || ts >= bestTs) {
              bestGroups = groups;
              bestTs = ts;
            }
          }
          if (bestGroups) {
            out.groups = bestGroups
              .map((g) => {
                const buckets = Array.isArray(g?.buckets) ? g.buckets : [];
                const b5h = buckets.find((b) => b.window === '5h' && !b.disabled) || buckets.find((b) => !b.disabled) || buckets[0];
                const bW = buckets.find((b) => /^(weekly|week|7d)$/i.test(String(b.window || '')) && !b.disabled);
                const pct5h = extractPct(b5h);
                const pctW = bW && bW !== b5h ? extractPct(bW) : null;
                return {
                  name: String(g?.displayName || g?.name || 'Model'),
                  pct5h,
                  pctW,
                };
              })
              .filter((g) => g.pct5h !== null);
          }
        }
      }
    } catch {}

    // Fallback/hydrate from light localStorage cache (TTL 5min)
    try {
      if (out.totalConvos > 0 || out.groups.length > 0) {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: now, data: out }));
      } else {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        if (cached && now - Number(cached.ts || 0) < CACHE_TTL_MS && cached.data) {
          return cached.data;
        }
      }
    } catch {}

    return out;
  };

  const makeItem = (label, value, dotTone = '') => {
    const item = document.createElement('span');
    item.className = 'hakiaura-home-status-item';
    if (dotTone) {
      const dot = document.createElement('span');
      dot.className = 'hakiaura-home-status-dot';
      dot.setAttribute('data-tone', dotTone);
      item.appendChild(dot);
    }
    const lbl = document.createElement('span');
    lbl.className = 'hakiaura-home-status-lbl';
    lbl.textContent = label;
    const val = document.createElement('span');
    val.className = 'hakiaura-home-status-val';
    val.textContent = value;
    item.append(lbl, val);
    return item;
  };

  const makeSep = () => {
    const sep = document.createElement('span');
    sep.className = 'hakiaura-home-status-sep';
    sep.setAttribute('aria-hidden', 'true');
    return sep;
  };

  const closePopover = () => {
    expanded = false;
    if (popoverEl) popoverEl.removeAttribute('data-open');
    if (stripEl) stripEl.setAttribute('aria-expanded', 'false');
  };

  const renderPopoverContent = (stats) => {
    if (!popoverEl) return;
    const frag = document.createDocumentFragment();
    const head = document.createElement('div');
    head.className = 'hakiaura-home-status-pop-head';
    head.textContent = '工作台实时概览';
    frag.appendChild(head);

    if (stats.groups.length > 0) {
      for (let i = 0; i < stats.groups.length; i += 1) {
        const g = stats.groups[i];
        const row = document.createElement('div');
        row.className = 'hakiaura-home-status-pop-row';
        const name = document.createElement('span');
        name.className = 'hakiaura-home-status-pop-name';
        name.textContent = g.name;
        const vals = document.createElement('span');
        vals.className = 'hakiaura-home-status-pop-vals';
        vals.textContent = g.pctW !== null ? `5h ${g.pct5h}% · 周 ${g.pctW}%` : `5h ${g.pct5h}%`;
        row.append(name, vals);
        frag.appendChild(row);
      }
    } else {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-home-status-pop-row';
      empty.textContent = '等待宿主同步配额与会话数据…';
      frag.appendChild(empty);
    }

    const foot = document.createElement('div');
    foot.className = 'hakiaura-home-status-pop-foot';
    const theme = Hakiaura.getTheme();
    foot.textContent = `当前主题：${theme.label || theme.id} · ${stats.workspaces || 1} 个工作区`;
    frag.appendChild(foot);

    popoverEl.replaceChildren(frag);
  };

  const unmountStrip = () => {
    if (stripEl) {
      stripEl.remove();
      stripEl = null;
    }
    popoverEl = null;
    expanded = false;
    lastRenderSig = '';
  };

  const syncHomeStatus = () => {
    if (Hakiaura.destroyed) return;
    const homeRoot = document.querySelector('.agy-home');
    if (!enabled || !homeRoot || !homeRoot.isConnected) {
      unmountStrip();
      return;
    }
    const heroAnchor = homeRoot.querySelector('.hakiaura-home-hero') || homeRoot.querySelector('h1')?.parentElement;
    if (!heroAnchor || !heroAnchor.parentElement) return;

    const stats = readHomeStats();
    const theme = Hakiaura.getTheme();
    const primaryGroup = stats.groups[0] || null;
    const sig = `${stats.totalConvos}|${stats.recent7d}|${stats.workspaces}|${primaryGroup?.pct5h}|${primaryGroup?.pctW}|${theme.id}|${stats.groups.length}`;

    if (!stripEl || !stripEl.isConnected) {
      const wrap = document.createElement('div');
      wrap.className = STRIP_CLASS;
      wrap.setAttribute('data-hakiaura-own', '1');

      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'hakiaura-home-status-pill';
      pill.setAttribute('aria-expanded', 'false');
      pill.title = '点击查看各模型池配额与工作区概览';
      pill.addEventListener('click', (ev) => {
        ev.stopPropagation();
        expanded = !expanded;
        pill.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        if (popoverEl) {
          if (expanded) {
            renderPopoverContent(readHomeStats());
            popoverEl.setAttribute('data-open', '1');
          } else {
            popoverEl.removeAttribute('data-open');
          }
        }
      });

      const pop = document.createElement('div');
      pop.className = 'hakiaura-home-status-popover';
      pop.setAttribute('data-hakiaura-own', '1');
      pop.addEventListener('click', (ev) => ev.stopPropagation());

      wrap.append(pill, pop);
      if (heroAnchor.nextSibling) {
        heroAnchor.parentElement.insertBefore(wrap, heroAnchor.nextSibling);
      } else {
        heroAnchor.parentElement.appendChild(wrap);
      }
      stripEl = wrap;
      popoverEl = pop;
      lastRenderSig = '';
    }

    if (sig === lastRenderSig) return;
    lastRenderSig = sig;

    const pill = stripEl.querySelector('.hakiaura-home-status-pill');
    if (!pill) return;
    const frag = document.createDocumentFragment();
    frag.appendChild(makeItem('会话', stats.totalConvos > 0 ? `${stats.totalConvos}` : '—'));
    frag.appendChild(makeSep());
    frag.appendChild(makeItem('近7日', stats.recent7d > 0 ? `${stats.recent7d}` : '—'));
    if (primaryGroup) {
      frag.appendChild(makeSep());
      frag.appendChild(makeItem('5h', `${primaryGroup.pct5h}%`, toneForPct(primaryGroup.pct5h)));
      if (primaryGroup.pctW !== null) {
        frag.appendChild(makeSep());
        frag.appendChild(makeItem('周', `${primaryGroup.pctW}%`, toneForPct(primaryGroup.pctW)));
      }
    } else {
      frag.appendChild(makeSep());
      frag.appendChild(makeItem('主题', theme.label || theme.id));
    }
    pill.replaceChildren(frag);
    if (expanded) renderPopoverContent(stats);
  };

  const onOutsideClick = (ev) => {
    if (!expanded || !stripEl) return;
    if (!stripEl.contains(ev.target)) closePopover();
  };

  document.addEventListener('click', onOutsideClick, true);
  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
    syncHomeStatus();
  });
  const unsubTheme = Hakiaura.onThemeChange(() => {
    lastRenderSig = '';
    syncHomeStatus();
  });

  Hakiaura.subscribeSync(syncHomeStatus);
  Hakiaura.registerCleanup(() => {
    unsubPref();
    unsubTheme();
    document.removeEventListener('click', onOutsideClick, true);
    unmountStrip();
  });
})();
