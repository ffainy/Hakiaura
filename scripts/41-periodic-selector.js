(() => {
  const Hakiaura = globalThis.__hakiaura;
  const Core = globalThis.__hakiauraPeriodicCore;
  if (!Hakiaura || !Core) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
  const trOr = (key, fallback) => {
    const val = I18n ? I18n.t(key) : key;
    return val === key ? fallback : val;
  };
  const effortLabel = (variant) => {
    const raw = variant?.effortDisplay || variant?.label || '';
    const keyId = variant?.effortLabelKey || variant?.effortId || '';
    if (!keyId) return raw;
    return trOr(`periodic.effort.${keyId}`, raw);
  };

  const GROUP_ICONS = Object.freeze({
    gemini:
      '<svg class="hakiaura-ps-sec-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<path d="M8 1.6L9.75 6.25L14.4 8L9.75 9.75L8 14.4L6.25 9.75L1.6 8L6.25 6.25L8 1.6Z" fill="currentColor"/>' +
      '</svg>',
    orchestrator:
      '<svg class="hakiaura-ps-sec-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<ellipse cx="8" cy="8" rx="6.2" ry="2.6" stroke="currentColor" stroke-width="1.25" transform="rotate(-30 8 8)" opacity="0.9"/>' +
      '<ellipse cx="8" cy="8" rx="6.2" ry="2.6" stroke="currentColor" stroke-width="1.25" transform="rotate(30 8 8)" opacity="0.55"/>' +
      '<circle cx="8" cy="8" r="2" fill="currentColor"/>' +
      '</svg>',
    claude:
      '<svg class="hakiaura-ps-sec-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<path d="M8 2V14M2.8 5L13.2 11M13.2 5L2.8 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
      '<circle cx="8" cy="8" r="1.6" fill="currentColor"/>' +
      '</svg>',
    external:
      '<svg class="hakiaura-ps-sec-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
      '<rect x="4.6" y="4.6" width="6.8" height="6.8" rx="1.4" transform="rotate(45 8 8)" stroke="currentColor" stroke-width="1.35"/>' +
      '<circle cx="8" cy="8" r="1.5" fill="currentColor"/>' +
      '</svg>',
  });

  const ORCH_WM_SVG =
    '<svg class="hakiaura-ps-card-wm-svg" viewBox="0 0 40 40" fill="none" aria-hidden="true">' +
    '<ellipse cx="20" cy="20" rx="16" ry="6.8" stroke="currentColor" stroke-width="1.4" transform="rotate(-28 20 20)"/>' +
    '<ellipse cx="20" cy="20" rx="16" ry="6.8" stroke="currentColor" stroke-width="1.4" transform="rotate(28 20 20)" opacity="0.6"/>' +
    '<circle cx="20" cy="20" r="3.2" fill="currentColor"/>' +
    '</svg>';

  const buildCardWatermarkHtml = (fam) => {
    if (fam.elementSymbol) {
      return `<span class="hakiaura-ps-card-wm is-element" aria-hidden="true">${esc(fam.elementSymbol)}</span>`;
    }
    if (fam.category === 'orchestrator') {
      return `<span class="hakiaura-ps-card-wm is-orch" aria-hidden="true">${ORCH_WM_SVG}</span>`;
    }
    const toneGlyphs = { opus: 'Op', sonnet: 'So', haiku: 'Ha', deepseek: 'DS', gemini: 'Ge' };
    const glyph = toneGlyphs[fam.modelTone] || String(fam.displayName || fam.baseName || '').replace(/[^a-z0-9]/gi, '').slice(0, 2);
    return glyph ? `<span class="hakiaura-ps-card-wm" aria-hidden="true">${esc(glyph)}</span>` : '';
  };

  const isPeakEffortVariant = (item, idx, total) =>
    total >= 4 &&
    idx === total - 1 &&
    (item.effortId === 'xhigh' || item.effortId === 'max' || item.effortId === 'ultra');

  let backdropEl = null;
  let drawerEl = null;
  let activeTab = 'periodic';
  let activeModelBtn = null;
  let hoveredTile = null;
  let spotRafId = 0;
  let spotCleanup = null;
  let lastAtomKey = '';
  let lastPreviewKey = '';

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const cleanupSpotlight = () => {
    if (spotRafId) {
      cancelAnimationFrame(spotRafId);
      spotRafId = 0;
    }
    if (typeof spotCleanup === 'function') {
      try {
        spotCleanup();
      } catch {}
      spotCleanup = null;
    }
  };

  const closeDrawer = (immediate) => {
    const isImmediate = immediate === true;
    cleanupSpotlight();
    lastAtomKey = '';
    lastPreviewKey = '';
    const closingBackdrop = backdropEl;
    const closingDrawer = drawerEl;
    backdropEl = null;
    drawerEl = null;
    activeModelBtn = null;
    hoveredTile = null;

    if (closingBackdrop) {
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closingBackdrop, { immediate: isImmediate, timeoutMs: 240 });
      } else {
        closingBackdrop.remove();
      }
    }
    if (closingDrawer) {
      const clearPsAttr = () => {
        if (!drawerEl) document.documentElement?.removeAttribute?.('data-hakiaura-ps-open');
      };
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closingDrawer, {
          immediate: isImmediate,
          timeoutMs: 240,
          onDone: clearPsAttr,
        });
      } else {
        closingDrawer.remove();
        clearPsAttr();
      }
    } else if (isImmediate) {
      document.documentElement?.removeAttribute?.('data-hakiaura-ps-open');
    }
  };

  const rememberFamilyEffort = (famId, effortId) => Hakiaura.models?.rememberFamilyEffort?.(famId, effortId);
  const getPreferredEffortForFamily = (fam, fallbackEffortId) =>
    (fam?.id && Hakiaura.models?.getPreferredEffortForFamily?.(fam.id)) || fallbackEffortId;

  const selectOptionAndClose = (option, famId = '') => {
    const fp = Hakiaura.getModelFiberProps(activeModelBtn, true);
    if (!fp || typeof fp.setSelectedModel !== 'function' || !option) return;
    const parsed = Core.parseOptionEffort(option.label || option.modelId || '');
    if (famId && parsed?.effortId) rememberFamilyEffort(famId, parsed.effortId);
    try {
      fp.setSelectedModel(option);
    } catch (err) {
      console.warn('[hakiaura] setSelectedModel failed:', err);
    }
    closeDrawer();
    Hakiaura.scheduleSync();
  };

  const selectOrchestratorPlannerAndClose = (orchOption, plannerOption, famId = '') => {
    const fp = Hakiaura.getModelFiberProps(activeModelBtn, true);
    if (!fp || !orchOption || !plannerOption) return;
    const parsed = Core.parseOptionEffort(plannerOption.label || plannerOption.modelId || '');
    if (famId && parsed?.effortId) rememberFamilyEffort(famId, parsed.effortId);
    if (typeof fp.orchestratorPick?.select === 'function' && plannerOption.value !== undefined) {
      try {
        fp.orchestratorPick.select(plannerOption.value);
      } catch (err) {
        console.warn('[hakiaura] orchestratorPick.select failed:', err);
      }
    }
    if (typeof fp.setSelectedModel === 'function') {
      try {
        fp.setSelectedModel(orchOption);
      } catch (err) {
        console.warn('[hakiaura] setSelectedModel failed:', err);
      }
    }
    closeDrawer();
    Hakiaura.scheduleSync();
  };

  const buildBohrSvg = (sym, shells) => {
    const list = Array.isArray(shells) && shells.length ? shells.slice(0, 4) : [2, 8];
    const radiiMap = {
      1: [34],
      2: [24, 43],
      3: [19, 33, 47],
      4: [16, 27, 38, 49],
    };
    const radii = radiiMap[list.length] || radiiMap[3];
    const durs = [10, 17, 25, 34];

    let ringsHtml = '';
    list.forEach((count, i) => {
      const r = radii[i];
      const dir = i % 2 === 0 ? 'normal' : 'reverse';
      const n = Math.max(1, Math.min(18, Number(count) || 1));
      const dotR = n > 8 ? 1.9 : n > 6 ? 2.2 : 2.7;
      let electrons = '';
      for (let k = 0; k < n; k += 1) {
        const ang = (Math.PI * 2 * k) / n - Math.PI / 2;
        const cx = (60 + r * Math.cos(ang)).toFixed(2);
        const cy = (60 + r * Math.sin(ang)).toFixed(2);
        electrons += `<circle class="hakiaura-ps-electron" cx="${cx}" cy="${cy}" r="${dotR}" />`;
      }
      ringsHtml +=
        `<circle class="hakiaura-ps-orbit-ring" cx="60" cy="60" r="${r}" />` +
        `<g class="hakiaura-ps-orbit-group" style="--orbit-dur:${durs[i]}s;animation-direction:${dir}">${electrons}</g>`;
    });

    return (
      `<svg class="hakiaura-ps-atom-svg" viewBox="0 0 120 120" aria-hidden="true">` +
      ringsHtml +
      `<circle class="hakiaura-ps-nucleus-halo" cx="60" cy="60" r="14" />` +
      `<circle class="hakiaura-ps-nucleus-core" cx="60" cy="60" r="9.5" />` +
      `<text class="hakiaura-ps-nucleus-label" x="60" y="60.6">${esc(sym)}</text>` +
      `</svg>`
    );
  };

  const buildEffortBarsHtml = (idx, total) => {
    const maxBars = total >= 5 ? 5 : 4;
    const count = Math.min(maxBars, Math.max(1, total <= maxBars ? idx + 1 : Math.ceil(((idx + 1) / total) * maxBars)));
    const step = maxBars >= 5 ? 1.5 : 2;
    let out = '<span class="hakiaura-ps-effort-bars" aria-hidden="true">';
    for (let b = 0; b < count; b += 1) {
      out += `<i style="height:${(4 + b * step).toFixed(1)}px"></i>`;
    }
    return out + '</span>';
  };

  const syncSaddleAndControl = (tile, litCount, currentEffortId) => {
    if (!drawerEl) return;
    const saddleEl = drawerEl.querySelector('.hakiaura-ps-saddle');
    const previewEl = drawerEl.querySelector('.hakiaura-ps-preview');

    if (!tile || !tile.isLaunched) {
      if (lastPreviewKey === '__empty__') return;
      lastPreviewKey = '__empty__';
      drawerEl.setAttribute('data-active-theme', 'neon');
      if (saddleEl) {
        const wm = saddleEl.querySelector('.hakiaura-ps-saddle-watermark');
        const meta = saddleEl.querySelector('.hakiaura-ps-eyebrow-text');
        const titleEl = saddleEl.querySelector('.hakiaura-ps-board-title');
        const specsEl = saddleEl.querySelector('.hakiaura-ps-saddle-specs');
        const atomEl = saddleEl.querySelector('.hakiaura-ps-atom-box');
        if (wm) wm.textContent = 'Ge';
        if (meta) meta.textContent = t('periodic.tableOfModels');
        if (titleEl) titleEl.textContent = 'Gemini';
        if (specsEl) specsEl.innerHTML = `<span class="hakiaura-ps-spec-tag">${esc(t('periodic.elementsLit', { count: litCount }))}</span>`;
        if (atomEl && lastAtomKey !== 'default') {
          atomEl.innerHTML = buildBohrSvg('Ne', [2, 8]);
          lastAtomKey = 'default';
        }
      }
      if (previewEl) {
        previewEl.innerHTML =
          '<div class="hakiaura-ps-ctrl-desc">' +
          `  <div class="hakiaura-ps-ctrl-meta"><b>${esc(t('periodic.selectElement'))}</b><span>${esc(t('periodic.hoverOrClick'))}</span></div>` +
          `  <p class="hakiaura-ps-preview-desc">${esc(t('periodic.defaultDesc'))}</p>` +
          '</div>';
      }
      return;
    }

    const previewKey = `${tile.symbol}:${tile.isSelected ? 1 : 0}:${tile.isPreviewOnly ? 1 : 0}:${currentEffortId}`;
    if (lastPreviewKey === previewKey) return;
    lastPreviewKey = previewKey;

    const fam = tile.family;
    const spec = tile.spec;
    const themeName = tile.theme || 'neon';
    const title = fam?.baseName || spec?.title || tile.name;
    const slug = fam?.modelIdBase || spec?.slug || '';
    const rawDesc = spec ? (spec.desc || fam?.tagDescription || '') : (fam?.tagDescription || '');
    const desc = (spec ? trOr(`periodic.spec.${tile.symbol}.desc`, rawDesc) : rawDesc) || t('periodic.availableModel');
    const shells = Array.isArray(tile.shells) && tile.shells.length ? tile.shells : [2, 8];
    const numStr = tile.num !== '' ? String(tile.num).padStart(2, '0') : '--';
    const rawSeries = tile.series || '';
    const seriesLabel = (spec && rawSeries)
      ? trOr(`periodic.spec.${tile.symbol}.series`, rawSeries)
      : (rawSeries || t('periodic.element'));
    const metaParts = [t('periodic.atomicNo', { num: numStr }), seriesLabel];
    if (tile.mass) metaParts.push(tile.mass);

    drawerEl.setAttribute('data-active-theme', themeName);

    drawerEl.querySelectorAll('.hakiaura-ps-tile.is-launched').forEach((btn) => {
      const isCur = btn.getAttribute('data-sym') === tile.symbol;
      btn.classList.toggle('is-previewing', isCur && !btn.classList.contains('is-selected'));
    });

    if (saddleEl) {
      const wm = saddleEl.querySelector('.hakiaura-ps-saddle-watermark');
      const meta = saddleEl.querySelector('.hakiaura-ps-eyebrow-text');
      const titleEl = saddleEl.querySelector('.hakiaura-ps-board-title');
      const specsEl = saddleEl.querySelector('.hakiaura-ps-saddle-specs');
      const atomEl = saddleEl.querySelector('.hakiaura-ps-atom-box');

      if (wm) wm.textContent = tile.symbol;
      if (meta) meta.textContent = metaParts.join(' · ');
      if (titleEl) titleEl.textContent = title;

      if (specsEl) {
        const specTags = [];
        if (spec?.context) specTags.push(`<span class="hakiaura-ps-spec-tag">${esc(spec.context)}</span>`);
        specTags.push(`<span class="hakiaura-ps-spec-tag">e⁻ ${esc(shells.join(' · '))}</span>`);
        if (tile.isNew) specTags.push(`<span class="hakiaura-ps-spec-badge is-new">${esc(t('periodic.badgeNew'))}</span>`);
        else if (tile.isPreviewOnly) specTags.push(`<span class="hakiaura-ps-spec-badge is-locked">${esc(t('periodic.badgeUnavailable'))}</span>`);
        specsEl.innerHTML = specTags.join('');
      }

      const atomKey = `${tile.symbol}:${shells.join(',')}`;
      if (atomEl && lastAtomKey !== atomKey) {
        atomEl.innerHTML = buildBohrSvg(tile.symbol, shells);
        lastAtomKey = atomKey;
      }
    }

    if (previewEl) {
      const variants = Array.isArray(fam?.variants) ? fam.variants : [];
      const activeVariant = fam?.selectedOption
        ? variants.find((v) => Core.isSameOption(v.option, fam.selectedOption))
        : Core.pickPreferredVariant(fam, getPreferredEffortForFamily(fam, currentEffortId));

      const stateLabel = tile.isSelected
        ? t('periodic.stateEquipped')
        : tile.isPreviewOnly
          ? t('periodic.stateUnavailable')
          : t('periodic.statePreviewing');

      const effortHtml =
        variants.length > 1
          ? `<div class="hakiaura-ps-effort-rack"><span class="hakiaura-ps-effort-lbl">${esc(t('periodic.effort'))}</span>${variants
              .map((v, idx) => {
                const isAct = activeVariant && v === activeVariant;
                const lbl = effortLabel(v);
                return (
                  `<button type="button" class="hakiaura-ps-effort-btn${isAct ? ' is-active' : ''}" data-effort-idx="${idx}">` +
                  buildEffortBarsHtml(idx, variants.length) +
                  `<span>${esc(lbl)}</span>` +
                  `</button>`
                );
              })
              .join('')}</div>`
          : '';

      previewEl.innerHTML =
        `<div class="hakiaura-ps-ctrl-desc">` +
        `  <div class="hakiaura-ps-ctrl-meta">` +
        `    <b class="hakiaura-ps-ctrl-state${tile.isSelected ? ' is-equipped' : ''}">${stateLabel}</b>` +
        (slug ? `<span class="hakiaura-ps-preview-slug">${esc(slug)}</span>` : '') +
        `    <span class="hakiaura-ps-ctrl-sep">·</span>` +
        `    <span class="hakiaura-ps-ctrl-shell">${esc(t('periodic.shells', { shells: shells.join(', ') }))}</span>` +
        `  </div>` +
        `  <p class="hakiaura-ps-preview-desc">${esc(desc)}</p>` +
        `</div>` +
        effortHtml;

      previewEl.querySelectorAll('.hakiaura-ps-effort-btn').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const idx = Number(btn.getAttribute('data-effort-idx'));
          const v = variants[idx];
          if (v?.option) selectOptionAndClose(v.option, fam?.id || '');
        });
      });
    }
  };

  const attachSpotlight = (stageEl, gridEl) => {
    cleanupSpotlight();
    if (!stageEl || !gridEl) return;

    let stageRect = null;
    let dormantCache = null;
    let lastX = -400;
    let lastY = -400;
    const radius = 148;

    const rebuildCache = () => {
      stageRect = stageEl.getBoundingClientRect();
      const tiles = gridEl.querySelectorAll('.hakiaura-ps-tile.is-dormant:not(.is-faded-row)');
      dormantCache = Array.from(tiles).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          el,
          cx: r.left + r.width * 0.5 - stageRect.left,
          cy: r.top + r.height * 0.5 - stageRect.top,
          lit: false,
        };
      });
    };

    const tick = () => {
      spotRafId = 0;
      if (!stageEl.isConnected) return;
      if (!stageRect || !dormantCache) rebuildCache();
      const x = lastX - stageRect.left;
      const y = lastY - stageRect.top;
      stageEl.style.setProperty('--ps-mx', `${x.toFixed(1)}px`);
      stageEl.style.setProperty('--ps-my', `${y.toFixed(1)}px`);
      stageEl.style.setProperty('--ps-spot-o', '1');

      for (let i = 0; i < dormantCache.length; i += 1) {
        const item = dormantCache[i];
        const dist = Math.hypot(item.cx - x, item.cy - y);
        if (dist < radius) {
          const near = Math.pow(1 - dist / radius, 1.5);
          if (!item.lit) {
            item.el.classList.add('is-near');
            item.lit = true;
          }
          item.el.style.setProperty('--ps-near', near.toFixed(3));
        } else if (item.lit) {
          item.el.classList.remove('is-near');
          item.el.style.removeProperty('--ps-near');
          item.lit = false;
        }
      }
    };

    const onMove = (ev) => {
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (!spotRafId) spotRafId = requestAnimationFrame(tick);
    };

    const onLeave = () => {
      if (spotRafId) {
        cancelAnimationFrame(spotRafId);
        spotRafId = 0;
      }
      stageEl.style.setProperty('--ps-spot-o', '0');
      if (dormantCache) {
        for (let i = 0; i < dormantCache.length; i += 1) {
          if (dormantCache[i].lit) {
            dormantCache[i].el.classList.remove('is-near');
            dormantCache[i].el.style.removeProperty('--ps-near');
            dormantCache[i].lit = false;
          }
        }
      }
    };

    const onResize = () => {
      stageRect = null;
      dormantCache = null;
    };

    stageEl.addEventListener('pointermove', onMove, { passive: true });
    stageEl.addEventListener('pointerleave', onLeave, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    spotCleanup = () => {
      stageEl.removeEventListener('pointermove', onMove);
      stageEl.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('resize', onResize);
    };
  };

  const renderDrawer = () => {
    if (!drawerEl || !activeModelBtn) return;
    cleanupSpotlight();
    lastAtomKey = '';
    lastPreviewKey = '';

    const fp = Hakiaura.getModelFiberProps(activeModelBtn, true);
    if (!fp || !Array.isArray(fp.modelOptions)) {
      closeDrawer();
      return;
    }

    const grouped = Core.groupModelOptions(fp.modelOptions, fp.selectedModel, fp);
    const selectedFamily = grouped.families.find((f) => f.isSelected && f.selectedEffortId);
    const currentParsed = Core.parseOptionEffort(fp.selectedModel?.label || fp.selectedModel?.modelId || '');
    const currentEffortId = selectedFamily?.selectedEffortId || currentParsed.effortId || 'high';
    const defaultTile =
      hoveredTile ||
      grouped.tiles.find((t) => t.isSelected) ||
      grouped.tiles.find((t) => t.isAvailableInHost && t.symbol === 'Ne') ||
      grouped.tiles.find((t) => t.isAvailableInHost) ||
      null;

    const tabs = [
      { id: 'periodic', label: t('periodic.tab.periodic') },
      { id: 'all', label: t('periodic.tab.all', { count: grouped.families.length }) },
      { id: 'claude', label: t('periodic.tab.claude') },
      { id: 'orchestrator', label: t('periodic.tab.orchestrator') },
    ];

    let contentHtml = '';
    const litElements = grouped.tiles.filter((t) => t.isAvailableInHost);

    if (activeTab === 'periodic') {
      const tilesHtml = grouped.tiles
        .map((t, idx) => {
          const classes = ['hakiaura-ps-tile'];
          if (t.faded) classes.push('is-faded-row');
          if (t.isRange) classes.push('is-range-placeholder');
          if (t.isLaunched) {
            classes.push('is-launched');
            if (t.theme) classes.push(`hakiaura-ps-theme-${t.theme}`);
          } else {
            classes.push('is-dormant');
          }
          if (t.isPreviewOnly) classes.push('is-preview-only');
          if (t.isSelected) classes.push('is-selected');

          const pip = t.isAvailableInHost ? '<span class="hakiaura-ps-pip" aria-hidden="true"></span>' : '';
          const numHtml = t.num !== '' ? `<span class="hakiaura-ps-num">${esc(t.num)}</span>` : '';
          return (
            `<button type="button" class="${classes.join(' ')}" style="grid-row:${t.row};grid-column:${t.col}" data-tile-idx="${idx}" data-sym="${esc(t.symbol)}" title="${esc(t.family?.baseName || t.spec?.title || t.name)}">` +
            numHtml +
            `<span class="hakiaura-ps-sym">${esc(t.symbol)}</span>` +
            pip +
            `</button>`
          );
        })
        .join('');

      const extraHtml =
        grouped.otherFamilies.length > 0
          ? `<div class="hakiaura-ps-other-dock">` +
            `  <div class="hakiaura-ps-dock-head">` +
            `    <span>${esc(t('periodic.otherModels'))}</span>` +
            `    <span>${esc(t('periodic.altClickHint'))}</span>` +
            `  </div>` +
            `  <div class="hakiaura-ps-dock-grid${grouped.otherFamilies.length >= 5 ? ' is-balanced-rows' : ''}">${grouped.otherFamilies
              .map((fam) => {
                const v = Core.pickPreferredVariant(fam, getPreferredEffortForFamily(fam, currentEffortId));
                const dockTitle = fam.displayName || fam.baseName;
                return (
                  `<button type="button" class="hakiaura-ps-dock-card${fam.isSelected ? ' is-selected' : ''}" data-fam-id="${esc(fam.id)}" data-hakiaura-model-tone="${esc(fam.modelTone || 'neon')}">` +
                  `  <span class="hakiaura-ps-fam-dot" aria-hidden="true"></span>` +
                  `  <span class="hakiaura-ps-dock-meta">` +
                  `    <b title="${esc(fam.baseName)}">${esc(dockTitle)}${fam.isSelected ? ` · ${esc(t('periodic.active'))}` : ''}</b>` +
                  `    <span title="${esc(v?.label || fam.modelIdBase)}">${esc(v?.label || fam.modelIdBase)}</span>` +
                  `  </span>` +
                  `</button>`
                );
              })
              .join('')}</div>` +
            `</div>`
          : '';

      contentHtml =
        `<div class="hakiaura-ps-stage"><div class="hakiaura-ps-grid">` +
        `  <div class="hakiaura-ps-saddle">` +
        `    <div class="hakiaura-ps-saddle-watermark" aria-hidden="true"></div>` +
        `    <div class="hakiaura-ps-saddle-info">` +
        `      <div class="hakiaura-ps-eyebrow"><span class="hakiaura-ps-eyebrow-dot" aria-hidden="true"></span><span class="hakiaura-ps-eyebrow-text"></span></div>` +
        `      <h3 class="hakiaura-ps-board-title"></h3>` +
        `      <div class="hakiaura-ps-saddle-specs"></div>` +
        `      <div class="hakiaura-ps-legend">${esc(t('periodic.legend', { count: litElements.length }))}</div>` +
        `    </div>` +
        `    <div class="hakiaura-ps-atom-box" aria-hidden="true"></div>` +
        `  </div>` +
        tilesHtml +
        `</div></div>` +
        `<div class="hakiaura-ps-preview"></div>` +
        extraHtml;
    } else {
      const renderFamilyCard = (fam) => {
        const v = Core.pickPreferredVariant(fam, getPreferredEffortForFamily(fam, currentEffortId));
        const isOrch = fam.category === 'orchestrator';
        const titleText = isOrch && fam.plannerName ? fam.plannerName : (fam.displayName || fam.baseName);
        const subText = v?.label || fam.modelIdBase;
        const orchChip = isOrch
          ? `<span class="hakiaura-ps-orch-chip">${esc(t('modelBadge.orchestrator'))}</span>`
          : '';
        const activePill = fam.isSelected
          ? `<span class="hakiaura-ps-active-pill"><i aria-hidden="true"></i>${esc(t('periodic.active'))}</span>`
          : '';
        const effs =
          fam.variants.length > 1
            ? `<div class="hakiaura-ps-effort-row" data-tier-count="${fam.variants.length}">${fam.variants
                .map((item, idx) => {
                  const isAct = fam.selectedOption && Core.isSameOption(item.option, fam.selectedOption);
                  const isPeak = isPeakEffortVariant(item, idx, fam.variants.length);
                  return (
                    `<span class="hakiaura-ps-effort-btn${isAct ? ' is-active' : ''}" data-list-fam="${esc(fam.id)}" data-list-var="${idx}"${isPeak ? ' data-is-peak="1"' : ''}>` +
                    buildEffortBarsHtml(idx, fam.variants.length) +
                    `<span>${esc(effortLabel(item))}</span>` +
                    `</span>`
                  );
                })
                .join('')}</div>`
            : '';
        return (
          `<div class="hakiaura-ps-list-card${fam.isSelected ? ' is-selected' : ''}${isOrch ? ' is-orchestrator' : ''}" data-fam-id="${esc(fam.id)}" data-hakiaura-model-tone="${esc(fam.modelTone || 'neon')}">` +
          `  <span class="hakiaura-ps-card-rail" aria-hidden="true"></span>` +
          buildCardWatermarkHtml(fam) +
          `  <div class="hakiaura-ps-list-head">` +
          `    <span class="hakiaura-ps-fam-dot" aria-hidden="true"></span>` +
          orchChip +
          `    <span class="hakiaura-ps-list-title" title="${esc(fam.baseName)}">${esc(titleText)}</span>` +
          activePill +
          `  </div>` +
          `  <span class="hakiaura-ps-list-sub" title="${esc(subText)}">${esc(subText)}</span>` +
          effs +
          `</div>`
        );
      };

      if (activeTab === 'all') {
        const sections = [
          { id: 'gemini', label: t('periodic.group.gemini'), items: grouped.families.filter((f) => f.category === 'gemini4' || f.category === 'gemini') },
          { id: 'orchestrator', label: t('periodic.group.orchestrator'), items: grouped.families.filter((f) => f.category === 'orchestrator') },
          { id: 'claude', label: t('periodic.group.claude'), items: grouped.families.filter((f) => f.category === 'claude') },
          { id: 'external', label: t('periodic.group.external'), items: grouped.families.filter((f) => f.category !== 'gemini4' && f.category !== 'gemini' && f.category !== 'orchestrator' && f.category !== 'claude') },
        ].filter((sec) => sec.items.length > 0);

        contentHtml =
          sections.length > 0
            ? `<div class="hakiaura-ps-sections">${sections
                .map(
                  (sec) =>
                    `<section class="hakiaura-ps-section" data-group="${esc(sec.id)}">` +
                    `  <div class="hakiaura-ps-section-head">` +
                    `    <span class="hakiaura-ps-section-tag">${GROUP_ICONS[sec.id] || ''}<span>${esc(sec.label)}</span></span>` +
                    `    <span class="hakiaura-ps-section-count">${sec.items.length}</span>` +
                    `    <span class="hakiaura-ps-section-rule" aria-hidden="true"></span>` +
                    `  </div>` +
                    `  <div class="hakiaura-ps-list">${sec.items.map(renderFamilyCard).join('')}</div>` +
                    `</section>`,
                )
                .join('')}</div>`
            : `<div class="hakiaura-ps-preview"><div class="hakiaura-ps-preview-title">${esc(t('periodic.noModels'))}</div></div>`;
      } else {
        const filtered = grouped.families.filter((fam) => fam.category === activeTab);
        contentHtml =
          filtered.length > 0
            ? `<div class="hakiaura-ps-list">${filtered.map(renderFamilyCard).join('')}</div>`
            : `<div class="hakiaura-ps-preview"><div class="hakiaura-ps-preview-title">${esc(t('periodic.noModels'))}</div></div>`;
      }
    }

    drawerEl.innerHTML =
      `<div class="hakiaura-ps-header">` +
      `  <div class="hakiaura-ps-head-left">` +
      `    <div class="hakiaura-ps-title"><span class="hakiaura-ps-status-dot" aria-hidden="true"></span>${esc(t('periodic.selectModel'))}</div>` +
      `    <div class="hakiaura-ps-tabs">${tabs
        .map((tab) => `<button type="button" class="hakiaura-ps-chip${activeTab === tab.id ? ' is-active' : ''}" data-tab-id="${tab.id}">${esc(tab.label)}</button>`)
        .join('')}</div>` +
      `  </div>` +
      `  <div class="hakiaura-ps-head-right">` +
      `    <span class="hakiaura-ps-hint">${esc(t('periodic.escToClose'))}</span>` +
      `    <button type="button" class="hakiaura-ps-close" aria-label="${esc(t('periodic.close'))}">&times;</button>` +
      `  </div>` +
      `</div>` +
      `<div class="hakiaura-ps-body">${contentHtml}</div>`;

    drawerEl.querySelector('.hakiaura-ps-close')?.addEventListener('click', closeDrawer);

    drawerEl.querySelectorAll('.hakiaura-ps-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-tab-id') || 'periodic';
        renderDrawer();
      });
    });

    if (activeTab === 'periodic') {
      syncSaddleAndControl(defaultTile, litElements.length, currentEffortId);

      const stageEl = drawerEl.querySelector('.hakiaura-ps-stage');
      const gridEl = drawerEl.querySelector('.hakiaura-ps-grid');
      attachSpotlight(stageEl, gridEl);

      drawerEl.querySelectorAll('.hakiaura-ps-tile.is-launched').forEach((btn) => {
        const idx = Number(btn.getAttribute('data-tile-idx'));
        const tile = grouped.tiles[idx];
        if (!tile) return;
        btn.addEventListener('mouseenter', () => {
          hoveredTile = tile;
          syncSaddleAndControl(tile, litElements.length, currentEffortId);
        });
        btn.addEventListener('focus', () => {
          hoveredTile = tile;
          syncSaddleAndControl(tile, litElements.length, currentEffortId);
        });
        btn.addEventListener('click', () => {
          if (!tile.family || tile.isPreviewOnly) return;
          const variant = Core.pickPreferredVariant(tile.family, getPreferredEffortForFamily(tile.family, currentEffortId));
          if (variant?.option) selectOptionAndClose(variant.option, tile.family.id);
        });
      });
    } else {
      drawerEl.setAttribute('data-active-theme', defaultTile?.theme || 'neon');
    }

    drawerEl.querySelectorAll('[data-fam-id]').forEach((card) => {
      const fid = card.getAttribute('data-fam-id');
      const fam = grouped.families.find((f) => f.id === fid);
      if (!fam) return;
      const pickAndClose = (variant) => {
        if (!variant?.option) return;
        if (fam.isOrchestratorPlanner && fam.orchestratorOption) {
          selectOrchestratorPlannerAndClose(fam.orchestratorOption, variant.option, fam.id);
        } else {
          selectOptionAndClose(variant.option, fam.id);
        }
      };
      card.querySelectorAll('[data-list-var]').forEach((effBtn) => {
        effBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const vIdx = Number(effBtn.getAttribute('data-list-var'));
          pickAndClose(fam.variants[vIdx]);
        });
      });
      card.addEventListener('click', () => {
        const variant = Core.pickPreferredVariant(fam, getPreferredEffortForFamily(fam, currentEffortId));
        pickAndClose(variant);
      });
    });
  };

  const openDrawer = (modelBtn) => {
    closeDrawer(true);
    activeModelBtn = modelBtn;
    activeTab = 'periodic';
    hoveredTile = null;

    backdropEl = document.createElement('div');
    backdropEl.className = 'hakiaura-ps-backdrop';
    backdropEl.addEventListener('click', closeDrawer);

    drawerEl = document.createElement('div');
    drawerEl.className = 'hakiaura-ps-drawer';
    drawerEl.setAttribute('role', 'dialog');
    drawerEl.setAttribute('aria-modal', 'true');
    drawerEl.setAttribute('aria-label', t('periodic.selectModel'));
    drawerEl.setAttribute('data-active-theme', 'neon');

    document.body.appendChild(backdropEl);
    document.body.appendChild(drawerEl);
    document.documentElement?.setAttribute?.('data-hakiaura-ps-open', '1');
    renderDrawer();
  };

  const findInterceptedModelTrigger = (ev) => {
    if (Hakiaura.destroyed) return null;
    if (ev.altKey || ev.shiftKey || ev.ctrlKey || ev.metaKey) return null;
    if (typeof ev.button === 'number' && ev.button !== 0) return null;
    const modelBtn = ev.target?.closest?.('[data-testid="model-selector-trigger"]');
    if (!modelBtn) return null;
    if (modelBtn.disabled || modelBtn.getAttribute('aria-disabled') === 'true') return null;
    const fp = Hakiaura.getModelFiberProps(modelBtn);
    if (!fp || !Array.isArray(fp.modelOptions) || fp.modelOptions.length === 0) return null;
    return modelBtn;
  };

  const suppressEvent = (ev) => {
    ev.stopPropagation();
    if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
    ev.preventDefault();
  };

  const onCapturePointerDown = (ev) => {
    if (findInterceptedModelTrigger(ev)) suppressEvent(ev);
  };

  const onCaptureMouseDown = (ev) => {
    if (findInterceptedModelTrigger(ev)) suppressEvent(ev);
  };

  const onCaptureClick = (ev) => {
    const modelBtn = findInterceptedModelTrigger(ev);
    if (!modelBtn) return;
    suppressEvent(ev);

    if (drawerEl && activeModelBtn === modelBtn) {
      closeDrawer();
      return;
    }
    openDrawer(modelBtn);
  };

  const onKeyDown = (ev) => {
    if (Hakiaura.destroyed) return;
    if (ev.key === 'Escape' && drawerEl) {
      ev.stopPropagation();
      closeDrawer();
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && !ev.altKey && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey) {
      const modelBtn = document.activeElement?.closest?.('[data-testid="model-selector-trigger"]');
      if (!modelBtn || modelBtn.disabled || modelBtn.getAttribute('aria-disabled') === 'true') return;
      const fp = Hakiaura.getModelFiberProps(modelBtn);
      if (!fp || !Array.isArray(fp.modelOptions) || fp.modelOptions.length === 0) return;
      suppressEvent(ev);
      if (drawerEl && activeModelBtn === modelBtn) closeDrawer();
      else openDrawer(modelBtn);
    }
  };

  document.addEventListener('pointerdown', onCapturePointerDown, true);
  document.addEventListener('mousedown', onCaptureMouseDown, true);
  document.addEventListener('click', onCaptureClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  const unsubLocale = I18n?.onLocaleChange?.(() => {
    if (!drawerEl || !activeModelBtn) return;
    const btn = activeModelBtn;
    const tab = activeTab;
    const hovered = hoveredTile;
    closeDrawer();
    if (btn.isConnected) {
      openDrawer(btn);
      activeTab = tab;
      hoveredTile = hovered;
      renderDrawer();
    }
  }) || null;

  Hakiaura.registerCleanup(() => {
    unsubLocale?.();
    document.removeEventListener('pointerdown', onCapturePointerDown, true);
    document.removeEventListener('mousedown', onCaptureMouseDown, true);
    document.removeEventListener('click', onCaptureClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    closeDrawer(true);
  });
})();
