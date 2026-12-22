(() => {
  const Hakiaura = globalThis.__hakiaura;
  const Core = globalThis.__hakiauraPeriodicCore;
  if (!Hakiaura || !Core) return;

  let backdropEl = null;
  let drawerEl = null;
  let activeTab = 'periodic';
  let activeModelBtn = null;
  let hoveredTile = null;

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const closeDrawer = () => {
    if (backdropEl) {
      backdropEl.remove();
      backdropEl = null;
    }
    if (drawerEl) {
      drawerEl.remove();
      drawerEl = null;
    }
    activeModelBtn = null;
    hoveredTile = null;
  };

  const EFFORT_MEM_KEY = 'hakiaura-effort-memory-v1';

  const readEffortMemory = () => {
    try {
      const raw = localStorage.getItem(EFFORT_MEM_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const rememberFamilyEffort = (famId, effortId) => {
    if (!famId || !effortId) return;
    try {
      const mem = readEffortMemory();
      mem[famId] = effortId;
      localStorage.setItem(EFFORT_MEM_KEY, JSON.stringify(mem));
    } catch {}
  };

  const getPreferredEffortForFamily = (fam, fallbackEffortId) => {
    if (!fam?.id) return fallbackEffortId;
    const mem = readEffortMemory();
    return mem[fam.id] || fallbackEffortId;
  };

  const selectOptionAndClose = (option, famId = '') => {
    const fp = Hakiaura.getModelFiberProps(activeModelBtn);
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

  const renderPreview = (previewEl, tile, currentEffortId) => {
    if (!previewEl) return;
    if (!tile || !tile.isLaunched) {
      previewEl.innerHTML =
        '<div class="hakiaura-ps-preview-row"><div class="hakiaura-ps-preview-details">' +
        '<div class="hakiaura-ps-preview-title">Hover or click a lit element</div>' +
        '<p class="hakiaura-ps-preview-desc">Click an element to switch models with your current effort level, or pick a specific effort below.</p>' +
        '</div></div>';
      return;
    }
    const fam = tile.family;
    const spec = tile.spec;
    const title = fam?.baseName || spec?.title || tile.name;
    const slug = fam?.modelIdBase || spec?.slug || '';
    const desc = fam?.tagDescription || spec?.desc || 'Available model in Antigravity';
    const themeCls = tile.theme ? `hakiaura-ps-theme-${tile.theme}` : '';
    const badgeHtml = tile.isNew
      ? '<span class="hakiaura-ps-badge is-new">New</span>'
      : tile.isPreviewOnly
        ? '<span class="hakiaura-ps-badge is-locked">Unavailable</span>'
        : '';

    const variants = Array.isArray(fam?.variants) ? fam.variants : [];
    const activeVariant = fam?.selectedOption
      ? variants.find((v) => Core.isSameOption(v.option, fam.selectedOption))
      : Core.pickPreferredVariant(fam, getPreferredEffortForFamily(fam, currentEffortId));

    const effortHtml =
      variants.length > 1
        ? `<div class="hakiaura-ps-effort-row"><span class="hakiaura-ps-effort-lbl">Effort:</span>${variants
            .map((v) => {
              const isAct = activeVariant && v === activeVariant;
              const lbl = v.effortDisplay || v.label;
              return `<button type="button" class="hakiaura-ps-effort-btn${isAct ? ' is-active' : ''}" data-effort-idx="${variants.indexOf(v)}">${esc(lbl)}</button>`;
            })
            .join('')}</div>`
        : '';

    previewEl.innerHTML =
      `<div class="hakiaura-ps-preview-row">` +
      `  <div class="hakiaura-ps-swatch is-launched ${themeCls}">` +
      `    <span class="hakiaura-ps-num">${esc(tile.num)}</span>` +
      `    <span class="hakiaura-ps-sym">${esc(tile.symbol)}</span>` +
      `  </div>` +
      `  <div class="hakiaura-ps-preview-details">` +
      `    <div class="hakiaura-ps-preview-head">` +
      `      <span class="hakiaura-ps-preview-title">${esc(title)}</span>` +
      (slug ? `<span class="hakiaura-ps-preview-slug">${esc(slug)}</span>` : '') +
      badgeHtml +
      `    </div>` +
      `    <p class="hakiaura-ps-preview-desc">${esc(desc)}</p>` +
      `  </div>` +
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
  };

  const renderDrawer = () => {
    if (!drawerEl || !activeModelBtn) return;
    const fp = Hakiaura.getModelFiberProps(activeModelBtn);
    if (!fp || !Array.isArray(fp.modelOptions)) {
      closeDrawer();
      return;
    }

    const currentParsed = Core.parseOptionEffort(fp.selectedModel?.label || fp.selectedModel?.modelId || '');
    const currentEffortId = currentParsed.effortId || 'high';
    const grouped = Core.groupModelOptions(fp.modelOptions, fp.selectedModel);
    const defaultTile =
      hoveredTile ||
      grouped.tiles.find((t) => t.isSelected) ||
      grouped.tiles.find((t) => t.isAvailableInHost && t.symbol === 'Ne') ||
      grouped.tiles.find((t) => t.isAvailableInHost) ||
      null;

    const tabs = [
      { id: 'periodic', label: 'Periodic Table' },
      { id: 'all', label: `All Models (${grouped.families.length})` },
      { id: 'claude', label: 'Claude' },
      { id: 'orchestrator', label: 'Orchestrator' },
    ];

    let contentHtml = '';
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
          if (defaultTile && defaultTile.symbol === t.symbol && !t.isSelected) classes.push('is-pinned');

          const pip = t.isAvailableInHost ? '<span class="hakiaura-ps-pip" aria-hidden="true"></span>' : '';
          const numHtml = t.num !== '' ? `<span class="hakiaura-ps-num">${esc(t.num)}</span>` : '';
          return (
            `<button type="button" class="${classes.join(' ')}" style="grid-row:${t.row};grid-column:${t.col}" data-tile-idx="${idx}" title="${esc(t.family?.baseName || t.spec?.title || t.name)}">` +
            numHtml +
            `<span class="hakiaura-ps-sym">${esc(t.symbol)}</span>` +
            pip +
            `</button>`
          );
        })
        .join('');

      const extraHtml =
        grouped.otherFamilies.length > 0
          ? `<div class="hakiaura-ps-other-title">Other Available Models</div><div class="hakiaura-ps-list">${grouped.otherFamilies
              .map((fam) => {
                const v = Core.pickPreferredVariant(fam, currentEffortId);
                return (
                  `<button type="button" class="hakiaura-ps-list-card${fam.isSelected ? ' is-selected' : ''}" data-fam-id="${esc(fam.id)}">` +
                  `<div class="hakiaura-ps-preview-head"><span class="hakiaura-ps-preview-title">${esc(fam.baseName)}</span>${fam.isSelected ? '<span class="hakiaura-ps-badge is-new">Active</span>' : ''}</div>` +
                  `<span class="hakiaura-ps-preview-slug">${esc(v?.label || fam.modelIdBase)}</span>` +
                  `</button>`
                );
              })
              .join('')}</div>`
          : '';

      const litElements = grouped.tiles.filter((t) => t.isAvailableInHost);
      const boardTitle = litElements.some((t) => /^gemini\s+4\b/i.test(t.family?.baseName || '')) ? 'Gemini 4' : 'Gemini';

      contentHtml =
        `<div class="hakiaura-ps-stage"><div class="hakiaura-ps-grid">` +
        `  <div class="hakiaura-ps-saddle">` +
        `    <div class="hakiaura-ps-eyebrow">PERIODIC TABLE OF MODELS</div>` +
        `    <h3 class="hakiaura-ps-board-title">${esc(boardTitle)}</h3>` +
        `    <div class="hakiaura-ps-legend">${litElements.length} elements lit · Alt+Click for native menu</div>` +
        `  </div>` +
        tilesHtml +
        `</div></div>` +
        `<div class="hakiaura-ps-preview"></div>` +
        extraHtml;
    } else {
      const filtered = grouped.families.filter((fam) => {
        if (activeTab === 'all') return true;
        return fam.category === activeTab;
      });
      contentHtml =
        filtered.length > 0
          ? `<div class="hakiaura-ps-list">${filtered
              .map((fam) => {
                const v = Core.pickPreferredVariant(fam, currentEffortId);
                const effs = fam.variants.length > 1
                  ? `<div class="hakiaura-ps-effort-row">${fam.variants
                      .map((item, idx) => `<span class="hakiaura-ps-effort-btn${fam.selectedOption && Core.isSameOption(item.option, fam.selectedOption) ? ' is-active' : ''}" data-list-fam="${esc(fam.id)}" data-list-var="${idx}">${esc(item.effortDisplay || item.label)}</span>`)
                      .join('')}</div>`
                  : '';
                return (
                  `<div class="hakiaura-ps-list-card${fam.isSelected ? ' is-selected' : ''}" data-fam-id="${esc(fam.id)}">` +
                  `<div class="hakiaura-ps-preview-head"><span class="hakiaura-ps-preview-title">${esc(fam.baseName)}</span>${fam.isSelected ? '<span class="hakiaura-ps-badge is-new">Active</span>' : ''}</div>` +
                  `<span class="hakiaura-ps-preview-slug">${esc(v?.label || fam.modelIdBase)}</span>` +
                  effs +
                  `</div>`
                );
              })
              .join('')}</div>`
          : '<div class="hakiaura-ps-preview"><div class="hakiaura-ps-preview-title">No models in this category</div></div>';
    }

    drawerEl.innerHTML =
      `<div class="hakiaura-ps-header">` +
      `  <div class="hakiaura-ps-title">Select Model <span class="hakiaura-ps-hint">Esc to close</span></div>` +
      `  <button type="button" class="hakiaura-ps-close" aria-label="Close">&times;</button>` +
      `</div>` +
      `<div class="hakiaura-ps-body">` +
      `  <div class="hakiaura-ps-tabs">${tabs
        .map((tab) => `<button type="button" class="hakiaura-ps-chip${activeTab === tab.id ? ' is-active' : ''}" data-tab-id="${tab.id}">${esc(tab.label)}</button>`)
        .join('')}</div>` +
      contentHtml +
      `</div>`;

    drawerEl.querySelector('.hakiaura-ps-close')?.addEventListener('click', closeDrawer);

    drawerEl.querySelectorAll('.hakiaura-ps-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-tab-id') || 'periodic';
        renderDrawer();
      });
    });

    if (activeTab === 'periodic') {
      const previewEl = drawerEl.querySelector('.hakiaura-ps-preview');
      renderPreview(previewEl, defaultTile, currentEffortId);

      drawerEl.querySelectorAll('.hakiaura-ps-tile.is-launched').forEach((btn) => {
        const idx = Number(btn.getAttribute('data-tile-idx'));
        const tile = grouped.tiles[idx];
        if (!tile) return;
        btn.addEventListener('mouseenter', () => {
          hoveredTile = tile;
          renderPreview(previewEl, tile, currentEffortId);
        });
        btn.addEventListener('focus', () => {
          hoveredTile = tile;
          renderPreview(previewEl, tile, currentEffortId);
        });
        btn.addEventListener('click', () => {
          if (!tile.family || tile.isPreviewOnly) return;
          const variant = Core.pickPreferredVariant(tile.family, getPreferredEffortForFamily(tile.family, currentEffortId));
          if (variant?.option) selectOptionAndClose(variant.option, tile.family.id);
        });
      });
    }

    drawerEl.querySelectorAll('[data-fam-id]').forEach((card) => {
      const fid = card.getAttribute('data-fam-id');
      const fam = grouped.families.find((f) => f.id === fid);
      if (!fam) return;
      card.querySelectorAll('[data-list-var]').forEach((effBtn) => {
        effBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const vIdx = Number(effBtn.getAttribute('data-list-var'));
          const variant = fam.variants[vIdx];
          if (variant?.option) selectOptionAndClose(variant.option, fam.id);
        });
      });
      card.addEventListener('click', () => {
        const variant = Core.pickPreferredVariant(fam, getPreferredEffortForFamily(fam, currentEffortId));
        if (variant?.option) selectOptionAndClose(variant.option, fam.id);
      });
    });
  };

  const openDrawer = (modelBtn) => {
    closeDrawer();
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
    drawerEl.setAttribute('aria-label', 'Select Model');

    document.body.appendChild(backdropEl);
    document.body.appendChild(drawerEl);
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

  Hakiaura.registerCleanup(() => {
    document.removeEventListener('pointerdown', onCapturePointerDown, true);
    document.removeEventListener('mousedown', onCaptureMouseDown, true);
    document.removeEventListener('click', onCaptureClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    closeDrawer();
  });
})();
