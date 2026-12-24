/*
 * Hakiaura Dedicated Settings Entry & Modal Panel
 * - Mounts a crisp 4-point star trigger in both the titlebar toolbar and sidebar footer dock
 * - Shortcut: Ctrl+Shift+H (Cmd+Shift+H on macOS), Esc to close
 * - Manages themes, language, mascot, reading/input preferences, performance and local config paths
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
  const TAB_STORAGE_KEY = 'hakiaura:settings-tab';

  const TABS = [
    { id: 'appearance', labelKey: 'settings.tab.appearance' },
    { id: 'identity', labelKey: 'settings.tab.identity' },
    { id: 'reading', labelKey: 'settings.tab.reading' },
    { id: 'atmosphere', labelKey: 'settings.tab.atmosphere' },
    { id: 'performance', labelKey: 'settings.tab.performance' },
    { id: 'about', labelKey: 'settings.tab.about' },
  ];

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
  let contentEl = null;
  let subtitleEl = null;
  const navButtons = new Map();
  const pageScrollTops = new Map();

  const loadSavedTab = () => {
    try {
      const saved = localStorage.getItem(TAB_STORAGE_KEY);
      if (saved && TABS.some((tab) => tab.id === saved)) return saved;
    } catch {}
    return 'appearance';
  };
  let activeTab = loadSavedTab();

  const saveTabPreference = (tabId) => {
    try {
      localStorage.setItem(TAB_STORAGE_KEY, tabId);
    } catch {}
  };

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
    contentEl = null;
    subtitleEl = null;
    navButtons.clear();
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

  const createTextEl = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const setRowCopy = (container, titleText, descText) => {
    container.replaceChildren();
    container.append(
      createTextEl('div', 'hakiaura-settings-row-title', titleText),
      createTextEl('div', 'hakiaura-settings-row-desc', descText),
    );
  };

  const createRow = (titleText, descText, controlEl) => {
    const row = createTextEl('div', 'hakiaura-settings-row');
    const txt = createTextEl('div', 'hakiaura-settings-row-text');
    setRowCopy(txt, titleText, descText);
    row.append(txt, controlEl);
    return row;
  };

  const createSection = (parent, titleText) => {
    const sec = createTextEl('section', 'hakiaura-settings-section');
    const head = createTextEl('div', 'hakiaura-settings-section-head');
    head.appendChild(createTextEl('div', 'hakiaura-settings-section-title', titleText));
    sec.appendChild(head);
    const card = createTextEl('div', 'hakiaura-settings-card');
    sec.appendChild(card);
    parent.appendChild(sec);
    return { sec, head, card };
  };

  const createSegmented = (options, currentId, onSelect) => {
    const seg = createTextEl('div', 'hakiaura-settings-seg');
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hakiaura-settings-seg-btn${currentId === opt.id ? ' is-active' : ''}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (currentId === opt.id) return;
        onSelect(opt.id);
      });
      seg.appendChild(btn);
    }
    return seg;
  };

  const appendPrefSwitchRow = (card, prefKey, defaultVal, titleText, descText) => {
    const curVal = Boolean(Hakiaura.getPref(prefKey, defaultVal));
    const sw = createSwitch(curVal, titleText, (nextVal) => {
      Hakiaura.setPref(prefKey, nextVal);
      renderActiveTab();
    });
    card.appendChild(createRow(titleText, descText, sw));
  };

  // ---------------------------------------------------------------------------
  // Tab: Appearance (language, themes, model colors, interface)
  // ---------------------------------------------------------------------------

  const renderLanguageSection = (page) => {
    if (!I18n) return;
    const { card } = createSection(page, t('settings.language.section'));
    const txt = createTextEl('div', 'hakiaura-settings-row-text');
    setRowCopy(txt, t('settings.language.title'), t('settings.language.desc'));
    const prefLocale = I18n.getPrefLocale();
    const options = [
      { id: 'auto', label: t('settings.language.auto') },
      ...I18n.getLocales().map((loc) => ({ id: loc.id, label: loc.label })),
    ];
    const seg = createSegmented(options, prefLocale, (nextId) => {
      I18n.setLocale(nextId);
      renderDrawerContent();
    });
    const row = createTextEl('div', 'hakiaura-settings-row');
    row.append(txt, seg);
    card.appendChild(row);
  };

  const renderThemesSection = (page) => {
    const themeState = Hakiaura.getThemeState();
    const allThemes = Array.isArray(themeState.themes) ? themeState.themes : [];
    const filteredThemes = allThemes.filter((theme) => schemeFilter === 'all' || theme.scheme === schemeFilter);
    const { head, card: themeSec } = createSection(page, t('settings.section.themes'));

    const filterGroup = createTextEl('div', 'hakiaura-settings-filter-group');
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
        renderActiveTab();
      });
      filterGroup.appendChild(fbtn);
    }
    head.appendChild(filterGroup);

    const grid = createTextEl('div', 'hakiaura-theme-grid');
    for (const theme of filteredThemes) {
      const isActive = theme.id === themeState.activeId;
      const previewColors = Array.isArray(theme.preview) && theme.preview.length >= 4
        ? theme.preview
        : ['#131a14', '#57b885', '#ebc975', '#dcead7'];

      const themeCard = document.createElement('button');
      themeCard.type = 'button';
      themeCard.className = `hakiaura-theme-card${isActive ? ' is-active' : ''}`;
      themeCard.setAttribute('data-theme-id', theme.id);

      const preview = createTextEl('div', 'hakiaura-theme-preview');
      preview.style.setProperty('--preview-bg', previewColors[0]);
      preview.style.setProperty('--preview-accent', previewColors[1]);
      preview.style.setProperty('--preview-gold', previewColors[2]);
      preview.style.setProperty('--preview-fg', previewColors[3]);

      const rail = createTextEl('div', 'hakiaura-theme-preview-rail');
      const r1 = createTextEl('span', 'hakiaura-theme-preview-bar is-accent');
      const r2 = createTextEl('span', 'hakiaura-theme-preview-bar');
      const r3 = createTextEl('span', 'hakiaura-theme-preview-bar is-short');
      rail.append(r1, r2, r3);

      const main = createTextEl('div', 'hakiaura-theme-preview-main');
      const bubble = createTextEl('span', 'hakiaura-theme-preview-bubble');
      const lines = createTextEl('div', 'hakiaura-theme-preview-lines');
      const l1 = createTextEl('span', 'hakiaura-theme-preview-line');
      const l2 = createTextEl('span', 'hakiaura-theme-preview-line is-mid');
      lines.append(l1, l2);
      main.append(bubble, lines);

      const dots = createTextEl('div', 'hakiaura-theme-preview-dots');
      for (const hex of previewColors) {
        const dot = createTextEl('span', 'hakiaura-theme-dot');
        dot.style.background = hex;
        dots.appendChild(dot);
      }
      preview.append(rail, main, dots);

      const meta = createTextEl('div', 'hakiaura-theme-meta');
      const headRow = createTextEl('div', 'hakiaura-theme-head');
      const localizedName = localizeThemeLabel(theme);
      const nameEl = createTextEl('div', 'hakiaura-theme-name', localizedName);
      if (theme.name && theme.name !== localizedName) {
        const sub = createTextEl('span', 'hakiaura-theme-subname', theme.name);
        nameEl.appendChild(sub);
      }

      const badges = createTextEl('div', 'hakiaura-theme-badges');
      badges.appendChild(createTextEl('span', 'hakiaura-theme-pill', t(theme.scheme === 'light' ? 'settings.pill.light' : 'settings.pill.dark')));
      if (theme.source === 'user') {
        badges.appendChild(createTextEl('span', 'hakiaura-theme-pill', t('settings.pill.custom')));
      }
      if (isActive) {
        badges.appendChild(createTextEl('span', 'hakiaura-theme-pill is-active', t('settings.pill.active')));
      }

      headRow.append(nameEl, badges);
      meta.appendChild(headRow);
      const localizedDesc = localizeThemeDesc(theme);
      if (localizedDesc) {
        meta.appendChild(createTextEl('p', 'hakiaura-theme-desc', localizedDesc));
      }
      themeCard.append(preview, meta);
      themeCard.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (theme.id !== themeState.activeId) {
          const sent = Hakiaura.setTheme(theme.id);
          if (!sent && subtitleEl?.isConnected) {
            subtitleEl.textContent = t('settings.restartBridgeTheme');
          }
        }
      });
      grid.appendChild(themeCard);
    }
    themeSec.appendChild(grid);

    // Model color mode selector (powered by presets/_models.jsonc)
    const curModelMode = themeState.modelColorMode === 'vivid' ? 'vivid' : 'harmonized';
    const modeSeg = createSegmented(
      [
        { id: 'harmonized', label: t('settings.modelMode.harmonized') },
        { id: 'vivid', label: t('settings.modelMode.vivid') },
      ],
      curModelMode,
      (nextMode) => {
        const sent = Hakiaura.setModelColorMode(nextMode);
        if (!sent && subtitleEl?.isConnected) {
          subtitleEl.textContent = t('settings.restartBridgeSwitch');
        }
      },
    );
    themeSec.appendChild(createRow(t('settings.modelMode.title'), t('settings.modelMode.desc'), modeSeg));
  };

  const renderInterfaceSection = (page) => {
    const { card } = createSection(page, t('settings.section.interface'));
    const rowPeek = createTextEl('div', 'hakiaura-settings-row');
    const rowPeekTxt = createTextEl('div', 'hakiaura-settings-row-text');
    setRowCopy(rowPeekTxt, t('settings.resetPeek.title'), t('settings.resetPeek.desc'));
    const resetPeekBtn = createTextEl('button', 'hakiaura-settings-action-btn', t('settings.resetPeek.button'));
    resetPeekBtn.type = 'button';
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
    card.appendChild(rowPeek);
  };

  const renderAppearanceTab = (page) => {
    renderLanguageSection(page);
    renderThemesSection(page);
    renderInterfaceSection(page);
  };

  // ---------------------------------------------------------------------------
  // Tab: Identity (avatars + mascot)
  // ---------------------------------------------------------------------------

  const renderMascotSection = (page) => {
    const mascotApi = Hakiaura.mascot;
    const mascotState = mascotApi?.getState?.();
    if (!mascotApi || !mascotState) return;
    const mascotSkins = mascotApi?.listSkins?.() || [];
    const { card } = createSection(page, t('settings.mascot.section'));

    card.appendChild(createRow(
      t('settings.mascot.show.title'),
      t('settings.mascot.show.desc'),
      createSwitch(!mascotState.hidden, t('settings.mascot.show.title'), (nextVisible) => {
        mascotApi.setHidden(!nextVisible);
        renderActiveTab();
      }),
    ));

    if (mascotSkins.length > 0) {
      const seg = createSegmented(
        mascotSkins.map((s) => ({ id: s.id, label: s.label })),
        mascotState.skin,
        (nextSkin) => {
          mascotApi.setSkin(nextSkin);
          renderActiveTab();
        },
      );
      card.appendChild(createRow(t('settings.mascot.skin.title'), t('settings.mascot.skin.desc'), seg));
    }

    card.appendChild(createRow(
      t('settings.mascot.quiet.title'),
      t('settings.mascot.quiet.desc'),
      createSwitch(Boolean(mascotState.quietMode), t('settings.mascot.quiet.title'), (nextQuiet) => {
        mascotApi.setQuiet(nextQuiet);
        renderActiveTab();
      }),
    ));
  };

  const renderIdentityTab = (page) => {
    renderMascotSection(page);
  };

  // ---------------------------------------------------------------------------
  // Tab: Reading & Input
  // ---------------------------------------------------------------------------

  const renderReadingTab = (page) => {
    const readingCard = createSection(page, t('settings.section.reading')).card;
    appendPrefSwitchRow(readingCard, 'inkTextRender', true, t('settings.pref.inkTextRender.title'), t('settings.pref.inkTextRender.desc'));
    appendPrefSwitchRow(readingCard, 'streamInk', true, t('settings.pref.streamInk.title'), t('settings.pref.streamInk.desc'));
    appendPrefSwitchRow(readingCard, 'readingLock', true, t('settings.pref.readingLock.title'), t('settings.pref.readingLock.desc'));
    appendPrefSwitchRow(readingCard, 'codeBlockFold', true, t('settings.pref.codeBlockFold.title'), t('settings.pref.codeBlockFold.desc'));
    appendPrefSwitchRow(readingCard, 'singleTildeGuard', true, t('settings.pref.singleTildeGuard.title'), t('settings.pref.singleTildeGuard.desc'));

    const toolsCard = createSection(page, t('settings.section.tools')).card;
    appendPrefSwitchRow(toolsCard, 'composerDrafts', true, t('settings.pref.composerDrafts.title'), t('settings.pref.composerDrafts.desc'));
    appendPrefSwitchRow(toolsCard, 'contextMenu', true, t('settings.pref.contextMenu.title'), t('settings.pref.contextMenu.desc'));
    appendPrefSwitchRow(toolsCard, 'outlineNav', true, t('settings.pref.outlineNav.title'), t('settings.pref.outlineNav.desc'));
  };

  // ---------------------------------------------------------------------------
  // Tab: Atmosphere & Home
  // ---------------------------------------------------------------------------

  const renderAtmosphereTab = (page) => {
    const card = createSection(page, t('settings.section.atmosphere')).card;
    appendPrefSwitchRow(card, 'composerHalftone', true, t('settings.pref.composerHalftone.title'), t('settings.pref.composerHalftone.desc'));
    appendPrefSwitchRow(card, 'homeStatsCard', true, t('settings.pref.homeStatsCard.title'), t('settings.pref.homeStatsCard.desc'));
  };

  // ---------------------------------------------------------------------------
  // Tab: Performance & Compatibility
  // ---------------------------------------------------------------------------

  const renderPerformanceTab = (page) => {
    const card = createSection(page, t('settings.section.perf')).card;
    appendPrefSwitchRow(card, 'perfTailwindReindex', true, t('settings.pref.perfTailwindReindex.title'), t('settings.pref.perfTailwindReindex.desc'));
    appendPrefSwitchRow(card, 'perfOffscreenFreeze', true, t('settings.pref.perfOffscreenFreeze.title'), t('settings.pref.perfOffscreenFreeze.desc'));
    appendPrefSwitchRow(card, 'middleAutoscroll', true, t('settings.pref.middleAutoscroll.title'), t('settings.pref.middleAutoscroll.desc'));
    appendPrefSwitchRow(card, 'sidebarFlip', true, t('settings.pref.sidebarFlip.title'), t('settings.pref.sidebarFlip.desc'));
    appendPrefSwitchRow(card, 'iframeThemeBridge', true, t('settings.pref.iframeThemeBridge.title'), t('settings.pref.iframeThemeBridge.desc'));
    appendPrefSwitchRow(card, 'strictFocusGuard', true, t('settings.pref.strictFocusGuard.title'), t('settings.pref.strictFocusGuard.desc'));
  };

  // ---------------------------------------------------------------------------
  // Tab: About & Config Paths
  // ---------------------------------------------------------------------------

  const renderAboutTab = (page) => {
    const themeState = Hakiaura.getThemeState();
    const userDir = themeState.userThemesDir || '~/.gemini/config/hakiaura/themes';
    const { card } = createSection(page, t('settings.section.about'));

    const localConfigPath = joinPluginPath('.config');
    card.appendChild(createRow(
      t('settings.about.localConfig.title'),
      t('settings.about.localConfig.desc', { dir: localConfigPath }),
      createTextEl('code', 'hakiaura-settings-code', localConfigPath),
    ));
    card.appendChild(createRow(
      t('settings.about.userThemes.title'),
      t('settings.about.userThemes.desc'),
      createTextEl('code', 'hakiaura-settings-code', userDir),
    ));
    card.appendChild(createRow(
      t('settings.about.shortcut.title'),
      t('settings.about.shortcut.desc'),
      createTextEl('span', 'hakiaura-settings-kbd', 'Ctrl+Shift+H'),
    ));
  };

  const joinPluginPath = (subPath) => {
    const root = Hakiaura.getThemeState()?.pluginRoot;
    return root ? `${root}/${subPath}` : subPath;
  };

  const TAB_RENDERERS = {
    appearance: renderAppearanceTab,
    identity: renderIdentityTab,
    reading: renderReadingTab,
    atmosphere: renderAtmosphereTab,
    performance: renderPerformanceTab,
    about: renderAboutTab,
  };

  const renderActiveTab = () => {
    if (!contentEl) return;
    pageScrollTops.set(activeTab, contentEl.scrollTop);
    contentEl.replaceChildren();
    const renderer = TAB_RENDERERS[activeTab] || TAB_RENDERERS.appearance;
    renderer(contentEl);
    contentEl.scrollTop = pageScrollTops.get(activeTab) || 0;
  };

  const setActiveTab = (tabId) => {
    if (!TABS.some((tab) => tab.id === tabId) || tabId === activeTab) return;
    if (contentEl) pageScrollTops.set(activeTab, contentEl.scrollTop);
    activeTab = tabId;
    saveTabPreference(activeTab);
    for (const [id, btn] of navButtons.entries()) {
      const isActive = id === activeTab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
    renderActiveTab();
  };

  const renderDrawerContent = () => {
    if (!drawerEl || !isOpen) return;
    const themeState = Hakiaura.getThemeState();
    const activeTheme = Hakiaura.getTheme();

    drawerEl.replaceChildren();
    navButtons.clear();
    contentEl = null;
    subtitleEl = null;

    // Header
    const header = createTextEl('div', 'hakiaura-settings-header');
    const brand = createTextEl('div', 'hakiaura-settings-brand');
    const brandIcon = createTextEl('span', 'hakiaura-settings-brand-icon');
    brandIcon.innerHTML = STAR_SVG;
    const titleWrap = createTextEl('div', 'hakiaura-settings-title-wrap');
    titleWrap.append(createTextEl('div', 'hakiaura-settings-title', t('settings.title')));
    subtitleEl = createTextEl('div', 'hakiaura-settings-subtitle', t('settings.subtitle', {
      theme: localizeThemeLabel(activeTheme),
      scheme: t(activeTheme.scheme === 'light' ? 'settings.scheme.light' : 'settings.scheme.dark'),
    }));
    titleWrap.appendChild(subtitleEl);
    brand.append(brandIcon, titleWrap);

    const headerActions = createTextEl('div', 'hakiaura-settings-header-actions');
    const reloadBtn = createTextEl('button', 'hakiaura-settings-icon-btn');
    reloadBtn.type = 'button';
    reloadBtn.title = t('settings.reloadThemes');
    reloadBtn.setAttribute('aria-label', t('settings.reloadThemes'));
    reloadBtn.innerHTML = REFRESH_SVG;
    reloadBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      Hakiaura.reloadThemes();
    });
    const closeBtn = createTextEl('button', 'hakiaura-settings-icon-btn', '×');
    closeBtn.type = 'button';
    closeBtn.title = t('settings.closeTitle');
    closeBtn.setAttribute('aria-label', t('settings.closeAria'));
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeSettings();
    });
    headerActions.append(reloadBtn, closeBtn);
    header.append(brand, headerActions);

    // Main two-pane area
    const main = createTextEl('div', 'hakiaura-settings-main');
    const nav = createTextEl('div', 'hakiaura-settings-nav');
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-orientation', 'vertical');
    for (const tab of TABS) {
      const btn = createTextEl('button', `hakiaura-settings-nav-btn${tab.id === activeTab ? ' is-active' : ''}`);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', tab.id === activeTab ? 'true' : 'false');
      btn.setAttribute('data-settings-tab', tab.id);
      btn.textContent = t(tab.labelKey);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setActiveTab(tab.id);
      });
      nav.appendChild(btn);
      navButtons.set(tab.id, btn);
    }

    contentEl = createTextEl('div', 'hakiaura-settings-body');
    contentEl.setAttribute('role', 'tabpanel');
    main.append(nav, contentEl);

    // Footer
    const footer = createTextEl('div', 'hakiaura-settings-footer');
    const pathSpan = createTextEl('span', 'hakiaura-settings-path');
    const userDir = themeState.userThemesDir || '~/.gemini/config/hakiaura/themes';
    pathSpan.textContent = t('settings.footer.themeDir', { dir: userDir });
    pathSpan.title = t('settings.footer.themeDirTip', { dir: userDir });
    footer.append(pathSpan, createTextEl('span', '', t('settings.footer.shortcut')));

    drawerEl.append(header, main, footer);
    pageScrollTops.set(activeTab, pageScrollTops.get(activeTab) || 0);
    renderActiveTab();
  };

  const openSettings = (tabId) => {
    if (Hakiaura.destroyed) return;
    if (tabId && TABS.some((tab) => tab.id === tabId)) {
      activeTab = tabId;
      saveTabPreference(activeTab);
    }
    if (isOpen) {
      renderDrawerContent();
      return;
    }
    isOpen = true;

    backdropEl = createTextEl('div', BACKDROP_CLASS);
    backdropEl.addEventListener('click', closeSettings);

    drawerEl = createTextEl('div', DRAWER_CLASS);
    drawerEl.setAttribute('role', 'dialog');
    drawerEl.setAttribute('aria-modal', 'true');
    drawerEl.setAttribute('aria-label', t('settings.trigger.aria'));
    drawerEl.addEventListener('click', (ev) => ev.stopPropagation());

    document.body.append(backdropEl, drawerEl);
    renderDrawerContent();
    updateTriggerActiveState();
  };

  const toggleSettings = (tabId) => {
    if (isOpen) closeSettings();
    else openSettings(tabId);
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
