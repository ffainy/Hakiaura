/*
 * Hakiaura Star-Triggered Home Usage Stats Card
 * - Hidden by default: clicking the Hero 4-point star cross-fades quotes out and reveals
 *   a frosted-glass stats card in-place above the composer without shifting composer geometry.
 * - Tabs: 概览 (6 KPIs + 24-week heatmap + book analogy) / 模型 (model breakdown) / 模型配额 (live 5h/weekly quota).
 * - Strictly lazy: zero background scanning while closed; requests incremental rollup on open.
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);

  const PREF_KEY = 'homeStatsCard';
  const CARD_CLASS = 'hakiaura-home-stats';

  // Witty, concise single-line token quips (default #0: Hakimi dried fish; click or switch tabs to randomize)
  const formatQuipNum = (n) => {
    if (n >= 100) return Math.round(n).toLocaleString('en-US');
    if (n >= 10) return Number(n.toFixed(1)).toLocaleString('en-US');
    return String(Math.max(0.1, Number(n.toFixed(1))));
  };

  const TOKEN_QUIPS = [
    // 0 (Default): 哈基米啃小鱼干
    (r) => {
      const fish = Math.max(1, Math.round(r.totalTokens / 100_000));
      const freeFish = Math.round(r.cacheReadTokens / 100_000);
      return freeFish > 0
        ? t('stats.quip.0.free', { fish: fish.toLocaleString('en-US'), freeFish: freeFish.toLocaleString('en-US') })
        : t('stats.quip.0.normal', { fish: fish.toLocaleString('en-US') });
    },
    // 1: 干废机械键盘
    (r) => {
      const kbs = (r.totalTokens * 2.5) / 50_000_000;
      return kbs >= 0.5
        ? t('stats.quip.1.broken', { kbs: formatQuipNum(kbs) })
        : t('stats.quip.1.worn', { pct: Math.max(1, Math.round(kbs * 100)) });
    },
    // 2: 缓存摸鱼复读
    (r) => {
      const pct = r.cacheHitRate != null ? Math.round(r.cacheHitRate) : 0;
      return r.cacheReadTokens > 0
        ? t('stats.quip.2.cached', { tokens: formatTokens(r.cacheReadTokens), pct })
        : t('stats.quip.2.none');
    },
    // 3: A4 纸楼高
    (r) => {
      const sheets = r.totalTokens / 1200; // double-sided ~1200 tokens/sheet
      const meters = sheets * 0.0001;
      const floors = meters / 3;
      return floors >= 1
        ? t('stats.quip.3.tall', { floors: formatQuipNum(floors) })
        : t('stats.quip.3.short', { cm: Math.max(1, Math.round(meters * 100)) });
    },
    // 4: 不眠不休朗读
    (r) => {
      const mins = r.totalTokens / 220;
      const years = mins / 525_600;
      if (years >= 1) {
        const endYear = new Date().getFullYear() + Math.round(years);
        return t('stats.quip.4.years', { year: endYear });
      }
      const days = Math.max(1, Math.round(mins / 1440));
      return t('stats.quip.4.days', { days: days.toLocaleString('en-US') });
    },
    // 5: 冰美式续命
    (r) => {
      const cups = Math.max(1, Math.round(r.totalTokens / 500_000));
      return t('stats.quip.5', { cups: cups.toLocaleString('en-US') });
    },
    // 6: 哈基米猫耳发电
    (r) => {
      const days = Math.max(1, Math.round(r.totalTokens / 2_400_000));
      return t('stats.quip.6', { days: days.toLocaleString('en-US') });
    },
    // 7: 输出成书
    (r) => {
      const books = r.outputTokens / 300_000;
      return books >= 1
        ? t('stats.quip.7.books', { tokens: formatTokens(r.outputTokens), books: formatQuipNum(books) })
        : t('stats.quip.7.one', { tokens: formatTokens(r.outputTokens) });
    },
    // 8: 话密指数
    (r) => {
      const perMsg = r.messages > 0 ? Math.round(r.totalTokens / r.messages) : 0;
      return t('stats.quip.8', { tokens: formatTokens(perMsg) });
    },
    // 9: 排成直线里程
    (r) => {
      const km = (r.totalTokens * 0.0025) / 1000;
      return km >= 1
        ? t('stats.quip.9.km', { km: formatQuipNum(km) })
        : t('stats.quip.9.meters', { meters: Math.max(1, Math.round(km * 1000)) });
    },
    // 10: 赛博加班
    (r) => {
      const hrs = Math.max(1, Math.round(r.totalTokens / 1_440_000));
      return t('stats.quip.10', { hours: hrs.toLocaleString('en-US') });
    },
    // 11: 苔藓星尘
    (r) => {
      const days = Math.max(1, r.activeDays || 1);
      return t('stats.quip.11', { tokens: formatTokens(r.totalTokens), days });
    },
  ];

  let quipIdx = 0;
  let quipAnimTimer = null;
  let quipFadePending = false;

  const STAR_RETURN_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3c.65 5.35 3.65 8.35 9 9-5.35.65-8.35 3.65-9 9-.65-5.35-3.65-8.35-9-9 5.35-.65 8.35-3.65 9-9Z"/>' +
    '</svg>';

  const REFRESH_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 12a9 9 0 1 1-2.64-6.36"/>' +
    '<path d="M21 3v6h-6"/>' +
    '</svg>';

  let enabled = Hakiaura.getPref(PREF_KEY, true);
  let isOpen = false;
  let activeTab = 'overview'; // 'overview' | 'models' | 'quota'
  let activeRange = 'all'; // 'all' | '30d' | '7d'
  let loading = false;
  let bridgeStale = false;
  let loadTimeoutId = null;
  let report = Hakiaura.getUsageStats?.() || null;

  let heroEl = null;
  let cardEl = null;
  let hoverReadoutEl = null;
  let defaultLegendEl = null;

  const formatInt = (n) => {
    const num = Math.round(Number(n) || 0);
    return num.toLocaleString('en-US');
  };

  const formatTokens = (n) => {
    const num = Number(n) || 0;
    if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
    if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
    return String(Math.round(num));
  };

  const toneForQuotaPct = (pct) => {
    if (pct >= 60) return 'high';
    if (pct >= 35) return 'mid';
    if (pct >= 15) return 'warn';
    return 'low';
  };

  const formatTokenQuip = (r) => {
    if (!r || !r.totalTokens || r.totalTokens <= 0) {
      return t('stats.quip.empty');
    }
    const fn = TOKEN_QUIPS[quipIdx] || TOKEN_QUIPS[0];
    return fn(r);
  };

  const pickRandomNextQuip = () => {
    if (TOKEN_QUIPS.length <= 1) return;
    let next = Math.floor(Math.random() * TOKEN_QUIPS.length);
    if (next === quipIdx) {
      next = (quipIdx + 1 + Math.floor(Math.random() * (TOKEN_QUIPS.length - 1))) % TOKEN_QUIPS.length;
    }
    quipIdx = next;
  };

  // Continuous smooth OKLCH color interpolation across 100% -> 80% -> 60% -> 40% -> 20% -> 0%
  // Brand-locked high-quota anchors (Gemini emerald vs Claude caramel) stay independent of theme accent
  const computeSmoothQuotaColors = (pct, poolKey) => {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const isClaude = poolKey === 'claude';
    const highStart = isClaude ? 'var(--hakiaura-quota-claude-bar-a)' : 'var(--hakiaura-quota-gemini-bar-a)';
    const highEnd = isClaude ? 'var(--hakiaura-quota-claude-bar-b)' : 'var(--hakiaura-quota-gemini-bar-b)';
    const stop60 = isClaude
      ? 'color-mix(in oklch, var(--hakiaura-quota-claude-bar-a) 55%, var(--hakiaura-warning))'
      : 'var(--hakiaura-gold)';
    const stop40 = isClaude
      ? 'color-mix(in oklch, var(--hakiaura-warning) 52%, var(--hakiaura-danger))'
      : 'var(--hakiaura-warning)';
    const stop20 = 'var(--hakiaura-danger)';
    const stop0 = 'color-mix(in oklch, var(--hakiaura-danger) 82%, var(--foreground))';

    const mix = (cA, cB, t) => {
      const pctB = Math.round(Math.max(0, Math.min(1, t)) * 100);
      if (pctB <= 0) return cA;
      if (pctB >= 100) return cB;
      return `color-mix(in oklch, ${cA} ${100 - pctB}%, ${cB} ${pctB}%)`;
    };

    let startColor;
    let endColor;
    if (p >= 80) {
      startColor = highStart;
      endColor = highEnd;
    } else if (p >= 60) {
      const t = (80 - p) / 20;
      startColor = mix(highStart, stop60, t * 0.78);
      endColor = mix(highEnd, stop60, t);
    } else if (p >= 40) {
      const t = (60 - p) / 20;
      startColor = mix(stop60, stop40, t * 0.82);
      endColor = mix(stop60, stop40, t);
    } else if (p >= 20) {
      const t = (40 - p) / 20;
      startColor = mix(stop40, stop20, t * 0.72);
      endColor = mix(stop40, stop20, t);
    } else {
      const t = (20 - p) / 20;
      startColor = stop20;
      endColor = mix(stop20, stop0, t * 0.45);
    }

    return { startColor, endColor };
  };

  const updateStarAria = () => {
    if (!heroEl) return;
    heroEl.setAttribute('data-stats-enabled', enabled ? '1' : '0');
    heroEl.setAttribute('data-stats-open', isOpen ? '1' : '0');
    const starBtn = heroEl.querySelector('[data-hakiaura-stats-trigger="1"]');
    if (starBtn) {
      starBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      starBtn.tabIndex = enabled && !isOpen ? 0 : -1;
    }
  };

  const adjustCardViewportFit = () => {
    if (!cardEl || !heroEl || !isOpen) return;
    Hakiaura.measure(() => {
      if (!cardEl || !heroEl || !isOpen) return;
      const heroRect = heroEl.getBoundingClientRect();
      const naturalH = cardEl.scrollHeight || cardEl.offsetHeight || 360;
      const topMargin = 56;
      const bottomMargin = 24;
      const availAbove = heroRect.bottom - topMargin;
      const maxViewportH = Math.max(240, window.innerHeight - topMargin - bottomMargin);

      // Keep natural full height (zero scrollbar) whenever it fits the viewport;
      // only shift down slightly if the top edge would touch the titlebar on short windows.
      let bottomPx = -4;
      let constrained = false;
      if (naturalH > maxViewportH) {
        constrained = true;
        bottomPx = -Math.max(4, Math.round(maxViewportH - availAbove));
      } else if (naturalH > availAbove) {
        bottomPx = -Math.round(naturalH - availAbove + 4);
      }

      Hakiaura.mutate(() => {
        if (!cardEl) return;
        cardEl.style.setProperty('--hakiaura-stats-bottom', `${bottomPx}px`);
        if (constrained) {
          cardEl.setAttribute('data-constrained', '1');
          cardEl.style.setProperty('--hakiaura-stats-max-h', `${Math.round(maxViewportH)}px`);
        } else {
          cardEl.removeAttribute('data-constrained');
          cardEl.style.removeProperty('--hakiaura-stats-max-h');
        }
      });
    });
  };

  const buildKpiCard = (label, value, sub = '', tone = '') => {
    const cell = document.createElement('div');
    cell.className = 'hakiaura-stats-kpi';

    const lbl = document.createElement('div');
    lbl.className = 'hakiaura-stats-kpi-label';
    lbl.textContent = label;

    const valRow = document.createElement('div');
    valRow.className = 'hakiaura-stats-kpi-value';
    if (tone) {
      cell.setAttribute('data-hakiaura-model-tone', tone);
      const dot = document.createElement('span');
      dot.className = 'hakiaura-stats-model-dot';
      dot.setAttribute('aria-hidden', 'true');
      valRow.appendChild(dot);
    }
    const valSpan = document.createElement('span');
    valSpan.className = 'hakiaura-stats-kpi-value-text';
    valSpan.textContent = value;
    valSpan.title = value;
    valRow.appendChild(valSpan);

    cell.append(lbl, valRow);

    if (sub) {
      const subEl = document.createElement('div');
      subEl.className = 'hakiaura-stats-kpi-sub';
      subEl.textContent = sub;
      cell.appendChild(subEl);
    }
    return cell;
  };

  const renderOverviewTab = (bodyEl) => {
    const r = report?.ranges?.[activeRange] || null;
    if (!r) {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-stats-empty';
      empty.textContent = bridgeStale
        ? t('stats.empty.bridgeStale')
        : loading
          ? t('stats.empty.loading')
          : t('stats.empty.none');
      bodyEl.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'hakiaura-stats-kpi-grid';

    const sessionSub = r.subagentSessions > 0
      ? t('stats.kpi.sessionsSub.mixed', { main: formatInt(r.mainSessions), sub: formatInt(r.subagentSessions) })
      : t('stats.kpi.sessionsSub.allMain');
    const tokenSub = r.totalTokens > 0
      ? t('stats.kpi.tokensSub', { mainPct: r.mainPct, subPct: r.subagentPct })
      : t('stats.kpi.tokensSub.none');
    const cacheVal = r.cacheHitRate != null ? `${r.cacheHitRate.toFixed(1)}%` : '—';
    const cacheSub = r.cacheReadTokens > 0 ? t('stats.kpi.cacheSub', { tokens: formatTokens(r.cacheReadTokens) }) : '';
    const daysSub = activeRange === '7d' ? t('stats.kpi.daysSub.7d') : activeRange === '30d' ? t('stats.kpi.daysSub.30d') : t('stats.kpi.daysSub.all');
    const topName = r.topModel?.name || '—';
    const topTone = r.topModel?.tone || '';
    const topSub = r.models?.[0]?.sharePct ? t('stats.kpi.topSub', { pct: r.models[0].sharePct }) : '';

    grid.append(
      buildKpiCard(t('stats.kpi.sessions'), formatInt(r.sessions), sessionSub),
      buildKpiCard(t('stats.kpi.messages'), formatInt(r.messages)),
      buildKpiCard(t('stats.kpi.tokens'), formatTokens(r.totalTokens), tokenSub),
      buildKpiCard(t('stats.kpi.activeDays'), formatInt(r.activeDays), daysSub),
      buildKpiCard(t('stats.kpi.cacheHit'), cacheVal, cacheSub),
      buildKpiCard(t('stats.kpi.topModel'), topName, topSub, topTone),
    );
    bodyEl.appendChild(grid);

    // 24-week GitHub-style Activity Heatmap
    const heatmap = report?.heatmap;
    if (heatmap && Array.isArray(heatmap.cells) && heatmap.cells.length > 0) {
      const heatWrap = document.createElement('div');
      heatWrap.className = 'hakiaura-stats-heatmap';
      heatWrap.style.setProperty('--hakiaura-heat-weeks', String(heatmap.weeks || 24));

      const frag = document.createDocumentFragment();
      for (let i = 0; i < heatmap.cells.length; i += 1) {
        const c = heatmap.cells[i];
        const cell = document.createElement('span');
        cell.className = 'hakiaura-stats-heat-cell';
        cell.setAttribute('data-level', String(c.level || 0));
        if (c.future) cell.setAttribute('data-future', '1');
        const tip = c.future
          ? c.date
          : c.total > 0
            ? t('stats.heatmap.tip', { date: c.date, tokens: formatTokens(c.total), sessions: c.sessions })
            : t('stats.heatmap.tipEmpty', { date: c.date });
        cell.title = tip;
        if (!c.future) {
          cell.addEventListener('pointerenter', () => {
            if (hoverReadoutEl && defaultLegendEl) {
              hoverReadoutEl.textContent = tip;
              hoverReadoutEl.hidden = false;
              defaultLegendEl.hidden = true;
            }
          });
        }
        frag.appendChild(cell);
      }
      heatWrap.addEventListener('pointerleave', () => {
        if (hoverReadoutEl && defaultLegendEl) {
          hoverReadoutEl.hidden = true;
          defaultLegendEl.hidden = false;
        }
      });
      heatWrap.appendChild(frag);
      bodyEl.appendChild(heatWrap);
    }

    // Footer: Book analogy + Legend / Hover readout
    const foot = document.createElement('div');
    foot.className = 'hakiaura-stats-footer';

    const analogy = document.createElement('button');
    analogy.type = 'button';
    analogy.className = `hakiaura-stats-analogy${quipFadePending ? ' is-entering' : ''}`;
    quipFadePending = false;
    const textSpan = document.createElement('span');
    textSpan.className = 'hakiaura-stats-analogy-text';
    textSpan.textContent = formatTokenQuip(r);
    analogy.appendChild(textSpan);
    analogy.title = t('stats.analogy.title');
    analogy.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (quipAnimTimer !== null) {
        clearTimeout(quipAnimTimer);
        quipAnimTimer = null;
      }
      analogy.classList.remove('is-entering');
      analogy.classList.add('is-leaving');
      quipAnimTimer = setTimeout(() => {
        quipAnimTimer = null;
        pickRandomNextQuip();
        textSpan.textContent = formatTokenQuip(r);
        analogy.classList.remove('is-leaving');
        void analogy.offsetWidth;
        analogy.classList.add('is-entering');
      }, 135);
    });

    const rightMeta = document.createElement('div');
    rightMeta.className = 'hakiaura-stats-footer-right';

    const readout = document.createElement('span');
    readout.className = 'hakiaura-stats-hover-readout';
    readout.hidden = true;
    hoverReadoutEl = readout;

    const legend = document.createElement('div');
    legend.className = 'hakiaura-stats-legend';
    if (report?.pendingBackfill > 0) {
      const bf = document.createElement('span');
      bf.className = 'hakiaura-stats-backfill';
      bf.textContent = t('stats.backfill');
      legend.appendChild(bf);
    }
    const less = document.createElement('span');
    less.textContent = t('stats.legend.less');
    legend.appendChild(less);
    for (let lv = 0; lv <= 4; lv += 1) {
      const sw = document.createElement('span');
      sw.className = 'hakiaura-stats-heat-cell is-legend';
      sw.setAttribute('data-level', String(lv));
      legend.appendChild(sw);
    }
    const more = document.createElement('span');
    more.textContent = t('stats.legend.more');
    legend.appendChild(more);
    defaultLegendEl = legend;

    rightMeta.append(readout, legend);
    foot.append(analogy, rightMeta);
    bodyEl.appendChild(foot);
  };

  const renderModelsTab = (bodyEl) => {
    const r = report?.ranges?.[activeRange] || null;
    const models = r?.models || [];
    if (models.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-stats-empty';
      empty.textContent = loading ? t('stats.models.emptyLoading') : t('stats.models.empty');
      bodyEl.appendChild(empty);
      return;
    }

    const list = document.createElement('div');
    list.className = 'hakiaura-stats-model-list';
    const maxTok = models[0]?.total || 1;

    for (let i = 0; i < models.length; i += 1) {
      const m = models[i];
      const item = document.createElement('div');
      item.className = 'hakiaura-stats-model-item';
      item.setAttribute('data-hakiaura-model-tone', m.tone || 'default');

      const topRow = document.createElement('div');
      topRow.className = 'hakiaura-stats-model-top';

      const nameWrap = document.createElement('div');
      nameWrap.className = 'hakiaura-stats-model-name';
      const dot = document.createElement('span');
      dot.className = 'hakiaura-stats-model-dot';
      dot.setAttribute('aria-hidden', 'true');
      const nameText = document.createElement('span');
      nameText.textContent = m.name;
      nameWrap.append(dot, nameText);

      const valWrap = document.createElement('div');
      valWrap.className = 'hakiaura-stats-model-vals';
      const tokSpan = document.createElement('span');
      tokSpan.className = 'hakiaura-stats-model-tok';
      tokSpan.textContent = formatTokens(m.total);
      const pctSpan = document.createElement('span');
      pctSpan.className = 'hakiaura-stats-model-pct';
      pctSpan.textContent = `${m.sharePct}%`;
      valWrap.append(tokSpan, pctSpan);

      topRow.append(nameWrap, valWrap);

      const barTrack = document.createElement('div');
      barTrack.className = 'hakiaura-stats-bar-track';
      const barFill = document.createElement('div');
      barFill.className = 'hakiaura-stats-bar-fill is-model';
      const widthPct = Math.max(2, Math.round((m.total / maxTok) * 100));
      barFill.style.width = `${widthPct}%`;
      barTrack.appendChild(barFill);

      const subRow = document.createElement('div');
      subRow.className = 'hakiaura-stats-model-sub';
      const parts = [t('stats.models.calls', { count: formatInt(m.calls) })];
      if (m.cacheHitRate != null) parts.push(t('stats.models.cacheHit', { pct: m.cacheHitRate.toFixed(1) }));
      parts.push(t('stats.models.input', { tokens: formatTokens(m.input) }));
      parts.push(t('stats.models.output', { tokens: formatTokens(m.output) }));
      subRow.textContent = parts.join(' · ');

      item.append(topRow, barTrack, subRow);
      list.appendChild(item);
    }

    bodyEl.appendChild(list);

    const foot = document.createElement('div');
    foot.className = 'hakiaura-stats-footer';
    const note = document.createElement('span');
    note.className = 'hakiaura-stats-analogy';
    note.textContent = t('stats.models.note', { count: models.length, tokens: formatTokens(r.totalTokens) });
    foot.appendChild(note);
    bodyEl.appendChild(foot);
  };

  const buildQuotaBarRow = (windowLabel, pct, resetText, poolKey) => {
    const row = document.createElement('div');
    row.className = 'hakiaura-stats-quota-row';
    const { startColor, endColor } = computeSmoothQuotaColors(pct, poolKey);
    row.style.setProperty('--quota-bar-start', startColor);
    row.style.setProperty('--quota-bar-end', endColor);

    const meta = document.createElement('div');
    meta.className = 'hakiaura-stats-quota-meta';
    const left = document.createElement('span');
    left.className = 'hakiaura-stats-quota-win';
    left.textContent = windowLabel;
    const right = document.createElement('span');
    right.className = 'hakiaura-stats-quota-pct';
    right.textContent = resetText
      ? `${pct}% · ${resetText}`
      : pct >= 100
        ? t('stats.quota.full')
        : t('stats.quota.remaining', { pct });
    meta.append(left, right);

    const track = document.createElement('div');
    track.className = 'hakiaura-stats-bar-track';
    const fill = document.createElement('div');
    fill.className = 'hakiaura-stats-bar-fill is-quota';
    fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    track.appendChild(fill);

    row.append(meta, track);
    return row;
  };

  const renderQuotaTab = (bodyEl) => {
    const snap = Hakiaura.readQuotaSnapshot?.() || null;
    const groups = snap?.groups || [];
    if (groups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'hakiaura-stats-empty';
      empty.textContent = t('stats.quota.loading');
      bodyEl.appendChild(empty);
      return;
    }

    const list = document.createElement('div');
    list.className = `hakiaura-stats-quota-list${groups.length >= 2 ? ' is-multi' : ''}`;

    for (let i = 0; i < groups.length; i += 1) {
      const g = groups[i];
      const item = document.createElement('div');
      item.className = 'hakiaura-stats-quota-card';
      if (g.tone) item.setAttribute('data-hakiaura-model-tone', g.tone);
      if (g.poolKey) item.setAttribute('data-quota-pool', g.poolKey);

      const head = document.createElement('div');
      head.className = 'hakiaura-stats-quota-head';
      const dot = document.createElement('span');
      dot.className = 'hakiaura-stats-model-dot';
      const title = document.createElement('span');
      title.className = 'hakiaura-stats-quota-name';
      title.textContent = g.name;
      head.append(dot, title);
      item.appendChild(head);

      if (g.modelsText) {
        const sub = document.createElement('div');
        sub.className = 'hakiaura-stats-quota-models';
        sub.textContent = g.modelsText;
        sub.title = g.modelsText;
        item.appendChild(sub);
      }

      if (g.pct5h !== null) {
        item.appendChild(buildQuotaBarRow(t('stats.quota.window5h'), g.pct5h, g.reset5hText, g.poolKey));
      }
      if (g.pctWeek !== null) {
        item.appendChild(buildQuotaBarRow(t('stats.quota.windowWeek'), g.pctWeek, g.resetWeekText, g.poolKey));
      }
      list.appendChild(item);
    }

    bodyEl.appendChild(list);

    const foot = document.createElement('div');
    foot.className = 'hakiaura-stats-footer';
    const note = document.createElement('span');
    note.className = 'hakiaura-stats-analogy';
    note.textContent = t('stats.quota.note');
    foot.appendChild(note);
    bodyEl.appendChild(foot);
  };

  const renderCard = () => {
    if (!cardEl) return;
    hoverReadoutEl = null;
    defaultLegendEl = null;

    const frag = document.createDocumentFragment();

    // Header
    const head = document.createElement('div');
    head.className = 'hakiaura-stats-header';

    const tabs = document.createElement('div');
    tabs.className = 'hakiaura-stats-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [key, label] of [
      ['overview', t('stats.tab.overview')],
      ['models', t('stats.tab.models')],
      ['quota', t('stats.tab.quota')],
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hakiaura-stats-tab${activeTab === key ? ' is-active' : ''}`;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', activeTab === key ? 'true' : 'false');
      btn.textContent = label;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (activeTab !== key) {
          activeTab = key;
          if (key === 'overview') {
            pickRandomNextQuip();
            quipFadePending = true;
          }
          if (key === 'quota') Hakiaura.requestQuotaSummary?.(false);
          renderCard();
          adjustCardViewportFit();
        }
      });
      tabs.appendChild(btn);
    }

    const controls = document.createElement('div');
    controls.className = 'hakiaura-stats-controls';

    if (activeTab !== 'quota') {
      const ranges = document.createElement('div');
      ranges.className = 'hakiaura-stats-ranges';
      for (const [rKey, rLabel] of [
        ['all', t('stats.range.all')],
        ['30d', t('stats.range.30d')],
        ['7d', t('stats.range.7d')],
      ]) {
        const rbtn = document.createElement('button');
        rbtn.type = 'button';
        rbtn.className = `hakiaura-stats-range${activeRange === rKey ? ' is-active' : ''}`;
        rbtn.textContent = rLabel;
        rbtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (activeRange !== rKey) {
            activeRange = rKey;
            if (activeTab === 'overview') {
              pickRandomNextQuip();
              quipFadePending = true;
            }
            renderCard();
          }
        });
        ranges.appendChild(rbtn);
      }
      controls.appendChild(ranges);
    }

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = `hakiaura-stats-icon-btn${loading ? ' is-spinning' : ''}`;
    refreshBtn.title = t(activeTab === 'quota' ? 'stats.refresh.quota' : 'stats.refresh.usage');
    refreshBtn.setAttribute('aria-label', t('stats.refresh.aria'));
    refreshBtn.innerHTML = REFRESH_SVG;
    refreshBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeTab === 'quota') {
        Hakiaura.requestQuotaSummary?.(true);
        renderCard();
      } else {
        requestData(true);
      }
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hakiaura-stats-icon-btn is-return';
    closeBtn.title = t('stats.close.title');
    closeBtn.setAttribute('aria-label', t('stats.close.aria'));
    closeBtn.innerHTML = STAR_RETURN_SVG;
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeCard();
    });

    controls.append(refreshBtn, closeBtn);
    head.append(tabs, controls);
    frag.appendChild(head);

    // Body
    const body = document.createElement('div');
    body.className = 'hakiaura-stats-body';
    if (activeTab === 'overview') {
      renderOverviewTab(body);
    } else if (activeTab === 'models') {
      renderModelsTab(body);
    } else {
      renderQuotaTab(body);
    }
    frag.appendChild(body);

    cardEl.replaceChildren(frag);
  };

  const requestData = (force = false) => {
    if (loadTimeoutId !== null) {
      clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
    bridgeStale = false;
    const sent = Hakiaura.requestUsageStats?.(force);
    if (sent) {
      loading = true;
      loadTimeoutId = setTimeout(() => {
        loadTimeoutId = null;
        if (loading && !report && !Hakiaura.destroyed) {
          loading = false;
          bridgeStale = true;
          if (isOpen && cardEl) renderCard();
        }
      }, 3500);
      if (isOpen) renderCard();
    } else {
      bridgeStale = true;
      if (isOpen) renderCard();
    }
  };

  const ensureMounted = () => {
    const homeRoot = document.querySelector('.agy-home');
    const hero = homeRoot?.querySelector('.hakiaura-home-hero') || null;
    if (!homeRoot || !hero || !hero.isConnected) {
      unmountCard();
      return false;
    }

    if (heroEl !== hero) {
      unmountCard();
      heroEl = hero;
    }

    if (!cardEl || !cardEl.isConnected || cardEl.parentElement !== heroEl) {
      cardEl?.remove();
      const el = document.createElement('section');
      el.className = CARD_CLASS;
      el.setAttribute('data-hakiaura-own', '1');
      el.setAttribute('data-open', isOpen ? '1' : '0');
      el.setAttribute('aria-label', t('stats.card.aria'));
      el.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      el.addEventListener('click', (ev) => ev.stopPropagation());
      heroEl.appendChild(el);
      cardEl = el;
    }

    updateStarAria();
    return true;
  };

  const unmountCard = () => {
    if (heroEl) {
      heroEl.removeAttribute('data-stats-open');
      heroEl.removeAttribute('data-stats-enabled');
      const starBtn = heroEl.querySelector('[data-hakiaura-stats-trigger="1"]');
      starBtn?.setAttribute('aria-expanded', 'false');
    }
    cardEl?.remove();
    cardEl = null;
    heroEl = null;
    hoverReadoutEl = null;
    defaultLegendEl = null;
    isOpen = false;
  };

  const openCard = () => {
    if (!enabled || Hakiaura.destroyed) return;
    if (!ensureMounted()) return;
    if (isOpen) return;
    isOpen = true;
    quipIdx = 0; // Always greet with Hakimi dried fish on open
    quipFadePending = false;
    cardEl.setAttribute('data-open', '1');
    document.querySelector('.agy-home')?.removeAttribute('data-hakiaura-star-hover');
    updateStarAria();
    renderCard();
    adjustCardViewportFit();
    requestData(false);
    if (activeTab === 'quota') {
      Hakiaura.requestQuotaSummary?.(false);
    }
  };

  const closeCard = () => {
    if (!isOpen) return;
    isOpen = false;
    cardEl?.setAttribute('data-open', '0');
    updateStarAria();
  };

  const toggleCard = () => {
    if (!enabled) return;
    if (isOpen) closeCard();
    else openCard();
  };

  const onOutsidePointerDown = (ev) => {
    if (!isOpen || !cardEl) return;
    const t = ev.target;
    if (t && cardEl.contains(t)) return;
    if (t && t.closest?.('[data-hakiaura-stats-trigger="1"]')) return;
    closeCard();
  };

  const onKeyDown = (ev) => {
    if (!isOpen) return;
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      closeCard();
    }
  };

  const onWindowResize = () => {
    if (isOpen) adjustCardViewportFit();
  };

  const syncHomeStats = () => {
    if (Hakiaura.destroyed) return;
    if (!ensureMounted()) return;
    if (!enabled && isOpen) {
      closeCard();
    }
  };

  const unsubStats = Hakiaura.onUsageStatsUpdate((payload) => {
    if (loadTimeoutId !== null) {
      clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
    report = payload;
    loading = false;
    bridgeStale = false;
    if (isOpen && cardEl) {
      renderCard();
      adjustCardViewportFit();
    }
  });

  const unsubQuotaSummary = Hakiaura.onQuotaSummaryUpdate
    ? Hakiaura.onQuotaSummaryUpdate(() => {
        if (isOpen && activeTab === 'quota' && cardEl) {
          renderCard();
          adjustCardViewportFit();
        }
      })
    : () => {};

  const unsubPref = Hakiaura.onPrefChange(PREF_KEY, (v) => {
    enabled = Boolean(v);
    if (!enabled) closeCard();
    updateStarAria();
  });

  const unsubTheme = Hakiaura.onThemeChange(() => {
    if (isOpen && cardEl) renderCard();
  });
  const unsubLocale = I18n?.onLocaleChange?.(() => {
    if (cardEl) cardEl.setAttribute('aria-label', t('stats.card.aria'));
    if (isOpen && cardEl) {
      renderCard();
      adjustCardViewportFit();
    }
  }) || null;

  document.addEventListener('pointerdown', onOutsidePointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('resize', onWindowResize, { passive: true });

  Hakiaura.homeStats = {
    open: openCard,
    close: closeCard,
    toggle: toggleCard,
    isOpen: () => isOpen,
    refresh: () => requestData(true),
  };

  Hakiaura.subscribeSync(syncHomeStats);
  Hakiaura.registerCleanup(() => {
    if (loadTimeoutId !== null) {
      clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
    if (quipAnimTimer !== null) {
      clearTimeout(quipAnimTimer);
      quipAnimTimer = null;
    }
    unsubStats();
    unsubQuotaSummary();
    unsubPref();
    unsubTheme();
    unsubLocale?.();
    document.removeEventListener('pointerdown', onOutsidePointerDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onWindowResize);
    unmountCard();
    delete Hakiaura.homeStats;
  });
})();
