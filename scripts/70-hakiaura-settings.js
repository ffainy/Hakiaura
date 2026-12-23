/*
 * Hakiaura Dedicated Settings Entry & Modal Panel
 * - Mounts a crisp 4-point star trigger in both the titlebar toolbar and sidebar footer dock
 * - Shortcut: Ctrl+Shift+H (Cmd+Shift+H on macOS), Esc to close
 * - Manages Theme selection (dark/light), Hakimi mascot options, and quick workspace resets
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;
  const I18n = Hakiaura.i18n;
  const t = (key, vars) => (I18n ? I18n.t(key, vars) : key);
  const trOr = (key, fallback) => {
    const val = I18n ? I18n.t(key) : key;
    return val === key ? fallback : val;
  };
  const localizeThemeLabel = (theme) =>
    theme ? trOr(`theme.${theme.id}.label`, theme.label || theme.name || theme.id) : '';
  const localizeThemeDesc = (theme) => {
    if (!theme) return '';
    return trOr(`theme.${theme.id}.description`, theme.description || '');
  };

  const TRIGGER_CLASS = 'hakiaura-settings-trigger';
  const FOOTER_BTN_ATTR = 'data-hakiaura-footer-proxy';
  const FOOTER_KEY = 'hakiaura-settings';
  const BACKDROP_CLASS = 'hakiaura-settings-backdrop';
  const DRAWER_CLASS = 'hakiaura-settings-drawer';

  const STAR_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3c.65 5.35 3.65 8.35 9 9-5.35.65-8.35 3.65-9 9-.65-5.35-3.65-8.35-9-9 5.35-.65 8.35-3.65 9-9Z"/>' +
    '</svg>';

  const REFRESH_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 12a9 9 0 1 1-2.64-6.36"/>' +
    '<path d="M21 3v6h-6"/>' +
    '</svg>';

  let isOpen = false;
  let schemeFilter = 'all'; // 'all' | 'dark' | 'light'
  let backdropEl = null;
  let drawerEl = null;
  let toolbarBtnEl = null;
  let footerBtnEl = null;

  const updateTriggerActiveState = () => {
    if (toolbarBtnEl) {
      toolbarBtnEl.classList.toggle('is-active', isOpen);
      toolbarBtnEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
    if (footerBtnEl) {
      if (isOpen) footerBtnEl.setAttribute('data-hakiaura-active', 'true');
      else footerBtnEl.removeAttribute('data-hakiaura-active');
    }
  };

  const closeSettings = () => {
    if (!isOpen) return;
    isOpen = false;
    backdropEl?.remove();
    drawerEl?.remove();
    backdropEl = null;
    drawerEl = null;
    updateTriggerActiveState();
  };

  const createSwitch = (checked, label, onToggle) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hakiaura-settings-switch';
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', checked ? 'true' : 'false');
    btn.setAttribute('aria-label', label);
    const thumb = document.createElement('span');
    thumb.className = 'hakiaura-settings-switch-thumb';
    btn.appendChild(thumb);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onToggle(!checked);
    });
    return btn;
  };

  const setRowCopy = (container, titleText, descText) => {
    container.replaceChildren();
    const titleEl = document.createElement('div');
    titleEl.className = 'hakiaura-settings-row-title';
    titleEl.textContent = titleText;
    const descEl = document.createElement('div');
    descEl.className = 'hakiaura-settings-row-desc';
    descEl.textContent = descText;
    container.append(titleEl, descEl);
  };

  const renderDrawerContent = () => {
    if (!drawerEl || !isOpen) return;
    const themeState = Hakiaura.getThemeState();
    const activeTheme = Hakiaura.getTheme();
    const allThemes = Array.isArray(themeState.themes) ? themeState.themes : [];
    const filteredThemes = allThemes.filter((t) => schemeFilter === 'all' || t.scheme === schemeFilter);
    const mascotApi = Hakiaura.mascot;
    const mascotState = mascotApi?.getState?.() || null;
    const mascotSkins = mascotApi?.listSkins?.() || [];

    drawerEl.replaceChildren();

    // Header
    const header = document.createElement('div');
    header.className = 'hakiaura-settings-header';

    const brand = document.createElement('div');
    brand.className = 'hakiaura-settings-brand';

    const brandIcon = document.createElement('span');
    brandIcon.className = 'hakiaura-settings-brand-icon';
    brandIcon.innerHTML = STAR_SVG;

    const titleWrap = document.createElement('div');
    titleWrap.className = 'hakiaura-settings-title-wrap';
    const title = document.createElement('div');
    title.className = 'hakiaura-settings-title';
    title.textContent = t('settings.title');
    const subtitle = document.createElement('div');
    subtitle.className = 'hakiaura-settings-subtitle';
    subtitle.textContent = t('settings.subtitle', {
      theme: localizeThemeLabel(activeTheme),
      scheme: t(activeTheme.scheme === 'light' ? 'settings.scheme.light' : 'settings.scheme.dark'),
    });
    titleWrap.append(title, subtitle);
    brand.append(brandIcon, titleWrap);

    const headerActions = document.createElement('div');
    headerActions.className = 'hakiaura-settings-header-actions';

    const reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'hakiaura-settings-icon-btn';
    reloadBtn.title = t('settings.reloadThemes');
    reloadBtn.setAttribute('aria-label', t('settings.reloadThemes'));
    reloadBtn.innerHTML = REFRESH_SVG;
    reloadBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      Hakiaura.reloadThemes();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hakiaura-settings-icon-btn';
    closeBtn.title = t('settings.closeTitle');
    closeBtn.setAttribute('aria-label', t('settings.closeAria'));
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeSettings();
    });

    headerActions.append(reloadBtn, closeBtn);
    header.append(brand, headerActions);

    // Body
    const body = document.createElement('div');
    body.className = 'hakiaura-settings-body';

    // Section 0: Language
    if (I18n) {
      const langSec = document.createElement('section');
      langSec.className = 'hakiaura-settings-section';
      const langHead = document.createElement('div');
      langHead.className = 'hakiaura-settings-section-head';
      const langHeadTitle = document.createElement('div');
      langHeadTitle.className = 'hakiaura-settings-section-title';
      langHeadTitle.textContent = t('settings.language.section');
      langHead.appendChild(langHeadTitle);
      langSec.appendChild(langHead);

      const langCard = document.createElement('div');
      langCard.className = 'hakiaura-settings-card';
      const langRow = document.createElement('div');
      langRow.className = 'hakiaura-settings-row';
      const langTxt = document.createElement('div');
      langTxt.className = 'hakiaura-settings-row-text';
      const langTitle = document.createElement('div');
      langTitle.className = 'hakiaura-settings-row-title';
      langTitle.textContent = t('settings.language.title');
      const langDesc = document.createElement('div');
      langDesc.className = 'hakiaura-settings-row-desc';
      langDesc.textContent = t('settings.language.desc');
      langTxt.append(langTitle, langDesc);

      const langSeg = document.createElement('div');
      langSeg.className = 'hakiaura-settings-seg';
      const prefLocale = I18n.getPrefLocale();
      const localeOptions = [
        { id: 'auto', label: t('settings.language.auto') },
        ...I18n.getLocales().map((loc) => ({ id: loc.id, label: loc.label })),
      ];
      for (const opt of localeOptions) {
        const lbtn = document.createElement('button');
        lbtn.type = 'button';
        lbtn.className = `hakiaura-settings-seg-btn${prefLocale === opt.id ? ' is-active' : ''}`;
        lbtn.textContent = opt.label;
        lbtn.setAttribute('data-locale-pref', opt.id);
        lbtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (I18n.getPrefLocale() === opt.id) return;
          I18n.setLocale(opt.id);
          renderDrawerContent();
        });
        langSeg.appendChild(lbtn);
      }
      langRow.append(langTxt, langSeg);
      langCard.appendChild(langRow);
      langSec.appendChild(langCard);
      body.appendChild(langSec);
    }

    // Section 1: Color Themes
    const themeSec = document.createElement('section');
    themeSec.className = 'hakiaura-settings-section';

    const themeHead = document.createElement('div');
    themeHead.className = 'hakiaura-settings-section-head';
    const themeTitle = document.createElement('div');
    themeTitle.className = 'hakiaura-settings-section-title';
    themeTitle.textContent = t('settings.section.themes');

    const filterGroup = document.createElement('div');
    filterGroup.className = 'hakiaura-settings-filter-group';
    for (const [key, text] of [
      ['all', t('settings.filter.all', { count: allThemes.length })],
      ['dark', t('settings.filter.dark')],
      ['light', t('settings.filter.light')],
    ]) {
      const fbtn = document.createElement('button');
      fbtn.type = 'button';
      fbtn.className = `hakiaura-settings-filter-btn${schemeFilter === key ? ' is-active' : ''}`;
      fbtn.textContent = text;
      fbtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        schemeFilter = key;
        renderDrawerContent();
      });
      filterGroup.appendChild(fbtn);
    }
    themeHead.append(themeTitle, filterGroup);
    themeSec.appendChild(themeHead);

    const grid = document.createElement('div');
    grid.className = 'hakiaura-theme-grid';

    for (const theme of filteredThemes) {
      const isActive = theme.id === themeState.activeId;
      const previewColors = Array.isArray(theme.preview) && theme.preview.length >= 4
        ? theme.preview
        : ['#131a14', '#57b885', '#ebc975', '#dcead7'];

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `hakiaura-theme-card${isActive ? ' is-active' : ''}`;
      card.setAttribute('data-theme-id', theme.id);

      const preview = document.createElement('div');
      preview.className = 'hakiaura-theme-preview';
      preview.style.setProperty('--preview-bg', previewColors[0]);
      preview.style.setProperty('--preview-accent', previewColors[1]);
      preview.style.setProperty('--preview-gold', previewColors[2]);
      preview.style.setProperty('--preview-fg', previewColors[3]);

      const rail = document.createElement('div');
      rail.className = 'hakiaura-theme-preview-rail';
      const r1 = document.createElement('span');
      r1.className = 'hakiaura-theme-preview-bar is-accent';
      const r2 = document.createElement('span');
      r2.className = 'hakiaura-theme-preview-bar';
      const r3 = document.createElement('span');
      r3.className = 'hakiaura-theme-preview-bar is-short';
      rail.append(r1, r2, r3);

      const main = document.createElement('div');
      main.className = 'hakiaura-theme-preview-main';
      const bubble = document.createElement('span');
      bubble.className = 'hakiaura-theme-preview-bubble';
      const lines = document.createElement('div');
      lines.className = 'hakiaura-theme-preview-lines';
      const l1 = document.createElement('span');
      l1.className = 'hakiaura-theme-preview-line';
      const l2 = document.createElement('span');
      l2.className = 'hakiaura-theme-preview-line is-mid';
      lines.append(l1, l2);
      main.append(bubble, lines);

      const dots = document.createElement('div');
      dots.className = 'hakiaura-theme-preview-dots';
      for (const hex of previewColors) {
        const dot = document.createElement('span');
        dot.className = 'hakiaura-theme-dot';
        dot.style.background = hex;
        dots.appendChild(dot);
      }

      preview.append(rail, main, dots);

      const meta = document.createElement('div');
      meta.className = 'hakiaura-theme-meta';

      const headRow = document.createElement('div');
      headRow.className = 'hakiaura-theme-head';

      const localizedName = localizeThemeLabel(theme);
      const nameEl = document.createElement('div');
      nameEl.className = 'hakiaura-theme-name';
      nameEl.textContent = localizedName;
      if (theme.name && theme.name !== localizedName) {
        const sub = document.createElement('span');
        sub.className = 'hakiaura-theme-subname';
        sub.textContent = theme.name;
        nameEl.appendChild(sub);
      }

      const badges = document.createElement('div');
      badges.className = 'hakiaura-theme-badges';
      const schemePill = document.createElement('span');
      schemePill.className = 'hakiaura-theme-pill';
      schemePill.textContent = t(theme.scheme === 'light' ? 'settings.pill.light' : 'settings.pill.dark');
      badges.appendChild(schemePill);
      if (theme.source === 'user') {
        const userPill = document.createElement('span');
        userPill.className = 'hakiaura-theme-pill';
        userPill.textContent = t('settings.pill.custom');
        badges.appendChild(userPill);
      }
      if (isActive) {
        const activePill = document.createElement('span');
        activePill.className = 'hakiaura-theme-pill is-active';
        activePill.textContent = t('settings.pill.active');
        badges.appendChild(activePill);
      }

      headRow.append(nameEl, badges);
      meta.appendChild(headRow);

      const localizedDesc = localizeThemeDesc(theme);
      if (localizedDesc) {
        const desc = document.createElement('p');
        desc.className = 'hakiaura-theme-desc';
        desc.textContent = localizedDesc;
        meta.appendChild(desc);
      }

      card.append(preview, meta);
      card.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (theme.id !== themeState.activeId) {
          const sent = Hakiaura.setTheme(theme.id);
          if (!sent && subtitle.isConnected) {
            subtitle.textContent = t('settings.restartBridgeTheme');
          }
        }
      });
      grid.appendChild(card);
    }

    themeSec.appendChild(grid);

    // Model color harmonization mode selector (powered by presets/_models.jsonc)
    const modelModeCard = document.createElement('div');
    modelModeCard.className = 'hakiaura-settings-card';
    const rowModelMode = document.createElement('div');
    rowModelMode.className = 'hakiaura-settings-row';
    const rowModelTxt = document.createElement('div');
    rowModelTxt.className = 'hakiaura-settings-row-text';
    setRowCopy(rowModelTxt, t('settings.modelMode.title'), t('settings.modelMode.desc'));
    const curModelMode = themeState.modelColorMode === 'vivid' ? 'vivid' : 'harmonized';
    const modeSeg = document.createElement('div');
    modeSeg.className = 'hakiaura-settings-seg';
    for (const [mKey, mLabel] of [
      ['harmonized', t('settings.modelMode.harmonized')],
      ['vivid', t('settings.modelMode.vivid')],
    ]) {
      const mBtn = document.createElement('button');
      mBtn.type = 'button';
      mBtn.className = `hakiaura-settings-seg-btn${curModelMode === mKey ? ' is-active' : ''}`;
      mBtn.textContent = mLabel;
      mBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (curModelMode !== mKey) {
          const sent = Hakiaura.setModelColorMode(mKey);
          if (!sent && subtitle.isConnected) {
            subtitle.textContent = t('settings.restartBridgeSwitch');
          }
        }
      });
      modeSeg.appendChild(mBtn);
    }
    rowModelMode.append(rowModelTxt, modeSeg);
    modelModeCard.appendChild(rowModelMode);
    themeSec.appendChild(modelModeCard);

    body.appendChild(themeSec);

    // Section 2: Hakimi Mascot
    if (mascotApi && mascotState) {
      const mascotSec = document.createElement('section');
      mascotSec.className = 'hakiaura-settings-section';

      const mHead = document.createElement('div');
      mHead.className = 'hakiaura-settings-section-head';
      const mTitle = document.createElement('div');
      mTitle.className = 'hakiaura-settings-section-title';
      mTitle.textContent = t('settings.mascot.section');
      mHead.appendChild(mTitle);
      mascotSec.appendChild(mHead);

      const mCard = document.createElement('div');
      mCard.className = 'hakiaura-settings-card';

      // Row: Show Mascot
      const rowShow = document.createElement('div');
      rowShow.className = 'hakiaura-settings-row';
      const rowShowTxt = document.createElement('div');
      rowShowTxt.className = 'hakiaura-settings-row-text';
      setRowCopy(rowShowTxt, t('settings.mascot.show.title'), t('settings.mascot.show.desc'));
      rowShow.append(
        rowShowTxt,
        createSwitch(!mascotState.hidden, t('settings.mascot.show.title'), (nextVisible) => {
          mascotApi.setHidden(!nextVisible);
          renderDrawerContent();
        }),
      );
      mCard.appendChild(rowShow);

      // Row: Mascot Skin
      if (mascotSkins.length > 0) {
        const rowSkin = document.createElement('div');
        rowSkin.className = 'hakiaura-settings-row';
        const rowSkinTxt = document.createElement('div');
        rowSkinTxt.className = 'hakiaura-settings-row-text';
        setRowCopy(rowSkinTxt, t('settings.mascot.skin.title'), t('settings.mascot.skin.desc'));
        const seg = document.createElement('div');
        seg.className = 'hakiaura-settings-seg';
        for (const s of mascotSkins) {
          const sbtn = document.createElement('button');
          sbtn.type = 'button';
          sbtn.className = `hakiaura-settings-seg-btn${s.id === mascotState.skin ? ' is-active' : ''}`;
          sbtn.textContent = s.label;
          sbtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            mascotApi.setSkin(s.id);
            renderDrawerContent();
          });
          seg.appendChild(sbtn);
        }
        rowSkin.append(rowSkinTxt, seg);
        mCard.appendChild(rowSkin);
      }

      // Row: Quiet Mode
      const rowQuiet = document.createElement('div');
      rowQuiet.className = 'hakiaura-settings-row';
      const rowQuietTxt = document.createElement('div');
      rowQuietTxt.className = 'hakiaura-settings-row-text';
      setRowCopy(rowQuietTxt, t('settings.mascot.quiet.title'), t('settings.mascot.quiet.desc'));
      rowQuiet.append(
        rowQuietTxt,
        createSwitch(Boolean(mascotState.quietMode), t('settings.mascot.quiet.title'), (nextQuiet) => {
          mascotApi.setQuiet(nextQuiet);
          renderDrawerContent();
        }),
      );
      mCard.appendChild(rowQuiet);

      mascotSec.appendChild(mCard);
      body.appendChild(mascotSec);
    }

    // Section 3: Experience & Enhancements (grouped by proximity: reading / atmosphere / tools)
    const appendPrefSwitchRow = (parentCard, prefKey, defaultVal, titleText, descText) => {
      const row = document.createElement('div');
      row.className = 'hakiaura-settings-row';
      const txt = document.createElement('div');
      txt.className = 'hakiaura-settings-row-text';
      const t = document.createElement('div');
      t.className = 'hakiaura-settings-row-title';
      t.textContent = titleText;
      const d = document.createElement('div');
      d.className = 'hakiaura-settings-row-desc';
      d.textContent = descText;
      txt.append(t, d);
      const curVal = Boolean(Hakiaura.getPref(prefKey, defaultVal));
      row.append(
        txt,
        createSwitch(curVal, titleText, (nextVal) => {
          Hakiaura.setPref(prefKey, nextVal);
          renderDrawerContent();
        }),
      );
      parentCard.appendChild(row);
    };

    const createSettingsSection = (titleText) => {
      const sec = document.createElement('section');
      sec.className = 'hakiaura-settings-section';
      const head = document.createElement('div');
      head.className = 'hakiaura-settings-section-head';
      const titleEl = document.createElement('div');
      titleEl.className = 'hakiaura-settings-section-title';
      titleEl.textContent = titleText;
      head.appendChild(titleEl);
      sec.appendChild(head);
      const card = document.createElement('div');
      card.className = 'hakiaura-settings-card';
      sec.appendChild(card);
      body.appendChild(sec);
      return card;
    };

    // Group 3a: Reading & Typography
    const readingCard = createSettingsSection(t('settings.section.reading'));
    appendPrefSwitchRow(readingCard, 'inkTextRender', true, t('settings.pref.inkTextRender.title'), t('settings.pref.inkTextRender.desc'));
    appendPrefSwitchRow(readingCard, 'streamInk', true, t('settings.pref.streamInk.title'), t('settings.pref.streamInk.desc'));
    appendPrefSwitchRow(readingCard, 'readingLock', true, t('settings.pref.readingLock.title'), t('settings.pref.readingLock.desc'));
    appendPrefSwitchRow(readingCard, 'codeBlockFold', true, t('settings.pref.codeBlockFold.title'), t('settings.pref.codeBlockFold.desc'));
    appendPrefSwitchRow(readingCard, 'singleTildeGuard', true, t('settings.pref.singleTildeGuard.title'), t('settings.pref.singleTildeGuard.desc'));

    // Group 3b: Atmosphere & Visual Effects
    const atmosphereCard = createSettingsSection(t('settings.section.atmosphere'));
    appendPrefSwitchRow(atmosphereCard, 'composerHalftone', true, t('settings.pref.composerHalftone.title'), t('settings.pref.composerHalftone.desc'));

    // Group 3c: Efficiency & Interaction Tools
    const toolsCard = createSettingsSection(t('settings.section.tools'));
    appendPrefSwitchRow(toolsCard, 'composerDrafts', true, t('settings.pref.composerDrafts.title'), t('settings.pref.composerDrafts.desc'));
    appendPrefSwitchRow(toolsCard, 'homeStatsCard', true, t('settings.pref.homeStatsCard.title'), t('settings.pref.homeStatsCard.desc'));
    appendPrefSwitchRow(toolsCard, 'contextMenu', true, t('settings.pref.contextMenu.title'), t('settings.pref.contextMenu.desc'));
    appendPrefSwitchRow(toolsCard, 'outlineNav', true, t('settings.pref.outlineNav.title'), t('settings.pref.outlineNav.desc'));

    // Section 4: Performance & Host Compatibility
    const perfSec = document.createElement('section');
    perfSec.className = 'hakiaura-settings-section';
    const perfHead = document.createElement('div');
    perfHead.className = 'hakiaura-settings-section-head';
    const perfTitle = document.createElement('div');
    perfTitle.className = 'hakiaura-settings-section-title';
    perfTitle.textContent = t('settings.section.perf');
    perfHead.appendChild(perfTitle);
    perfSec.appendChild(perfHead);

    const perfCard = document.createElement('div');
    perfCard.className = 'hakiaura-settings-card';
    appendPrefSwitchRow(perfCard, 'perfTailwindReindex', true, t('settings.pref.perfTailwindReindex.title'), t('settings.pref.perfTailwindReindex.desc'));
    appendPrefSwitchRow(perfCard, 'perfOffscreenFreeze', true, t('settings.pref.perfOffscreenFreeze.title'), t('settings.pref.perfOffscreenFreeze.desc'));
    appendPrefSwitchRow(perfCard, 'middleAutoscroll', true, t('settings.pref.middleAutoscroll.title'), t('settings.pref.middleAutoscroll.desc'));
    appendPrefSwitchRow(perfCard, 'sidebarFlip', true, t('settings.pref.sidebarFlip.title'), t('settings.pref.sidebarFlip.desc'));
    appendPrefSwitchRow(perfCard, 'iframeThemeBridge', true, t('settings.pref.iframeThemeBridge.title'), t('settings.pref.iframeThemeBridge.desc'));
    appendPrefSwitchRow(perfCard, 'strictFocusGuard', true, t('settings.pref.strictFocusGuard.title'), t('settings.pref.strictFocusGuard.desc'));
    perfSec.appendChild(perfCard);
    body.appendChild(perfSec);

    // Section 5: Workspace Quick Utilities
    const wsSec = document.createElement('section');
    wsSec.className = 'hakiaura-settings-section';
    const wsHead = document.createElement('div');
    wsHead.className = 'hakiaura-settings-section-head';
    const wsTitle = document.createElement('div');
    wsTitle.className = 'hakiaura-settings-section-title';
    wsTitle.textContent = t('settings.section.workspace');
    wsHead.appendChild(wsTitle);
    wsSec.appendChild(wsHead);

    const wsCard = document.createElement('div');
    wsCard.className = 'hakiaura-settings-card';

    const rowPeek = document.createElement('div');
    rowPeek.className = 'hakiaura-settings-row';
    const rowPeekTxt = document.createElement('div');
    rowPeekTxt.className = 'hakiaura-settings-row-text';
    setRowCopy(rowPeekTxt, t('settings.resetPeek.title'), t('settings.resetPeek.desc'));
    const resetPeekBtn = document.createElement('button');
    resetPeekBtn.type = 'button';
    resetPeekBtn.className = 'hakiaura-settings-action-btn';
    resetPeekBtn.textContent = t('settings.resetPeek.button');
    resetPeekBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      try {
        localStorage.removeItem('hakiaura:peek-width');
        document.documentElement.style.removeProperty('--hakiaura-sidebar-peek-width-override');
      } catch {}
      resetPeekBtn.textContent = t('settings.resetPeek.done');
      setTimeout(() => {
        if (resetPeekBtn.isConnected) resetPeekBtn.textContent = t('settings.resetPeek.button');
      }, 1200);
    });
    rowPeek.append(rowPeekTxt, resetPeekBtn);
    wsCard.appendChild(rowPeek);

    wsSec.appendChild(wsCard);
    body.appendChild(wsSec);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'hakiaura-settings-footer';
    const pathSpan = document.createElement('span');
    pathSpan.className = 'hakiaura-settings-path';
    const userDir = themeState.userThemesDir || '~/.gemini/config/hakiaura/themes';
    pathSpan.textContent = t('settings.footer.themeDir', { dir: userDir });
    pathSpan.title = t('settings.footer.themeDirTip', { dir: userDir });
    const shortcutHint = document.createElement('span');
    shortcutHint.textContent = t('settings.footer.shortcut');
    footer.append(pathSpan, shortcutHint);

    drawerEl.append(header, body, footer);
  };

  const openSettings = () => {
    if (Hakiaura.destroyed) return;
    if (isOpen) {
      renderDrawerContent();
      return;
    }
    isOpen = true;

    backdropEl = document.createElement('div');
    backdropEl.className = BACKDROP_CLASS;
    backdropEl.addEventListener('click', closeSettings);

    drawerEl = document.createElement('div');
    drawerEl.className = DRAWER_CLASS;
    drawerEl.setAttribute('role', 'dialog');
    drawerEl.setAttribute('aria-modal', 'true');
    drawerEl.setAttribute('aria-label', t('settings.trigger.aria'));
    drawerEl.addEventListener('click', (ev) => ev.stopPropagation());

    document.body.append(backdropEl, drawerEl);
    renderDrawerContent();
    updateTriggerActiveState();
  };

  const toggleSettings = () => {
    if (isOpen) closeSettings();
    else openSettings();
  };

  // Mount entry 1: Titlebar right toolbar (available on conversation pages even when sidebar is collapsed)
  const syncToolbarEntry = () => {
    const toolbars = Array.from(document.querySelectorAll('[data-testid="pane-titlebar-toolbar"]')).filter((tb) => {
      if (!tb.isConnected) return false;
      const r = tb.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const toolbar = toolbars[toolbars.length - 1] || null;
    if (!toolbar) {
      if (toolbarBtnEl?.isConnected) toolbarBtnEl.remove();
      return;
    }
    if (!toolbarBtnEl) {
      toolbarBtnEl = document.createElement('button');
      toolbarBtnEl.type = 'button';
      toolbarBtnEl.className = TRIGGER_CLASS;
      toolbarBtnEl.setAttribute('data-testid', TRIGGER_CLASS);
      toolbarBtnEl.innerHTML = STAR_SVG;
      toolbarBtnEl.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleSettings();
      });
    }
    toolbarBtnEl.setAttribute('aria-label', t('settings.trigger.aria'));
    toolbarBtnEl.title = t('settings.trigger.title');
    const pinGroup = toolbar.querySelector(':scope > .hakiaura-toolbar-pin-group');
    const refNode = pinGroup || toolbar.lastElementChild || null;
    if (toolbarBtnEl.parentElement !== toolbar || (refNode && toolbarBtnEl.nextElementSibling !== refNode)) {
      if (refNode && refNode !== toolbarBtnEl) {
        toolbar.insertBefore(toolbarBtnEl, refNode);
      } else if (toolbarBtnEl.parentElement !== toolbar) {
        toolbar.appendChild(toolbarBtnEl);
      }
    }
    updateTriggerActiveState();
  };

  // Mount entry 2: Sidebar footer icon dock (available across all pages including Home)
  const syncSidebarFooterEntry = () => {
    const settingsBtn = document.querySelector('[data-testid="settings-button"]');
    const footer = settingsBtn?.parentElement;
    if (!settingsBtn || !footer) {
      if (footerBtnEl?.isConnected) footerBtnEl.remove();
      return;
    }
    let existing = footer.querySelector(`button[${FOOTER_BTN_ATTR}="${FOOTER_KEY}"]`);
    if (!existing) {
      existing = document.createElement('button');
      existing.type = 'button';
      existing.setAttribute(FOOTER_BTN_ATTR, FOOTER_KEY);
      existing.innerHTML = STAR_SVG;
      existing.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleSettings();
      });
      footer.appendChild(existing);
    }
    existing.setAttribute('aria-label', t('settings.trigger.aria'));
    existing.title = t('settings.trigger.title');
    footerBtnEl = existing;
    updateTriggerActiveState();
  };

  const syncEntries = () => {
    if (Hakiaura.destroyed) return;
    syncToolbarEntry();
    syncSidebarFooterEntry();
  };

  const onKeyDown = (ev) => {
    if (Hakiaura.destroyed) return;
    if (ev.key === 'Escape' && isOpen) {
      ev.preventDefault();
      ev.stopPropagation();
      closeSettings();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && !ev.altKey && (ev.key === 'H' || ev.key === 'h')) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleSettings();
    }
  };

  Hakiaura.registerSettingsController({
    open: openSettings,
    close: closeSettings,
    toggle: toggleSettings,
    isOpen: () => isOpen,
  });

  const unsubscribeTheme = Hakiaura.onThemeChange(() => {
    if (isOpen) renderDrawerContent();
  });

  const unsubscribeLocale = I18n?.onLocaleChange?.(() => {
    if (isOpen) renderDrawerContent();
    syncEntries();
  }) || null;

  document.addEventListener('keydown', onKeyDown, true);
  Hakiaura.subscribeSync(syncEntries);
  Hakiaura.registerCleanup(() => {
    unsubscribeTheme();
    unsubscribeLocale?.();
    document.removeEventListener('keydown', onKeyDown, true);
    closeSettings();
    toolbarBtnEl?.remove();
    footerBtnEl?.remove();
    toolbarBtnEl = null;
    footerBtnEl = null;
    Hakiaura.registerSettingsController(null);
  });

  syncEntries();
})();
