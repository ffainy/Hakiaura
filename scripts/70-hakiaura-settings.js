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
    { id: 'appearance', labelKey: 'settings.tab.appearance', descKey: 'settings.tabDesc.appearance', icon: 'palette', group: 'visual' },
    { id: 'typography', labelKey: 'settings.tab.typography', descKey: 'settings.tabDesc.typography', icon: 'type', group: 'visual' },
    { id: 'atmosphere', labelKey: 'settings.tab.atmosphere', descKey: 'settings.tabDesc.atmosphere', icon: 'sparkles', group: 'visual' },
    { id: 'identity', labelKey: 'settings.tab.identity', descKey: 'settings.tabDesc.identity', icon: 'cat', group: 'experience' },
    { id: 'reading', labelKey: 'settings.tab.reading', descKey: 'settings.tabDesc.reading', icon: 'bookOpen', group: 'experience' },
    { id: 'performance', labelKey: 'settings.tab.performance', descKey: 'settings.tabDesc.performance', icon: 'zap', group: 'system' },
    { id: 'config', labelKey: 'settings.tab.config', descKey: 'settings.tabDesc.config', icon: 'folderCog', group: 'system' },
    { id: 'about', labelKey: 'settings.tab.about', descKey: 'settings.tabDesc.about', icon: 'info', group: 'system' },
  ];

  const NAV_GROUPS = [
    { id: 'visual', labelKey: 'settings.nav.groupVisual' },
    { id: 'experience', labelKey: 'settings.nav.groupExperience' },
    { id: 'system', labelKey: 'settings.nav.groupSystem' },
  ];

  // Unified Lucide-style stroke icons (24x24, round caps/joins, currentColor)
  const lucideSvg = (body, strokeWidth = 1.75) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const STAR_SVG = lucideSvg(
    '<path d="M12 3c.65 5.35 3.65 8.35 9 9-5.35.65-8.35 3.65-9 9-.65-5.35-3.65-8.35-9-9 5.35-.65 8.35-3.65 9-9Z"/>',
  );

  const ICONS = {
    star: STAR_SVG,
    refreshCw: lucideSvg('<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'),
    close: lucideSvg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', 1.85),
    search: lucideSvg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    chevronRight: lucideSvg('<path d="m9 18 6-6-6-6"/>', 2),
    unfoldVertical: lucideSvg('<path d="M12 22v-6"/><path d="M12 8V2"/><path d="M4 12H2"/><path d="M10 12H8"/><path d="M16 12h-2"/><path d="M22 12h-2"/><path d="m15 19-3 3-3-3"/><path d="m15 5-3-3-3 3"/>'),
    foldVertical: lucideSvg('<path d="M12 22v-6"/><path d="M12 8V2"/><path d="M4 12H2"/><path d="M10 12H8"/><path d="M16 12h-2"/><path d="M22 12h-2"/><path d="m15 19-3-3-3 3"/><path d="m15 5-3 3-3-3"/>'),
    rotateCcw: lucideSvg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
    download: lucideSvg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>'),
    upload: lucideSvg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>'),
    externalLink: lucideSvg('<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'),
    palette: lucideSvg(
      '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/>' +
      '<circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/>' +
      '<path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z"/>',
    ),
    type: lucideSvg('<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/>'),
    sparkles: lucideSvg('<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0Z"/><path d="M20 3v4"/><path d="M22 5h-4"/>'),
    cat: lucideSvg('<path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5Z"/><path d="M8 14v.5"/><path d="M16 14v.5"/><path d="M11.25 16.25h1.5L12 17l-.75-.75Z"/>'),
    bookOpen: lucideSvg('<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>'),
    zap: lucideSvg('<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>'),
    folderCog: lucideSvg('<circle cx="18" cy="18" r="3"/><path d="M10.3 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v3.3"/><path d="m21.7 19.4-.9-.3"/><path d="m15.2 16.9-.9-.3"/><path d="m16.6 21.7.3-.9"/><path d="m19.1 15.2.3-.9"/><path d="m19.6 21.7-.4-1"/><path d="m16.8 15.3-.4-1"/><path d="m14.3 19.6 1-.4"/><path d="m20.7 16.8 1-.4"/>'),
    info: lucideSvg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'),
    languages: lucideSvg('<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/>'),
    swatchBook: lucideSvg('<path d="M11 17a4 4 0 0 1-8 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2Z"/><path d="M16.7 13H19a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H7"/><path d="M7 17h.01"/><path d="m11 8 2.3-2.3a2.4 2.4 0 0 1 3.404.004L18.6 7.6a2.4 2.4 0 0 1 .026 3.434L9.9 19.8"/>'),
    panelLeft: lucideSvg('<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>'),
    layoutGrid: lucideSvg('<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>'),
    slidersHorizontal: lucideSvg('<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>'),
    circleUser: lucideSvg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662"/>'),
    wrench: lucideSvg('<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/>'),
    compass: lucideSvg('<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>'),
    wandSparkles: lucideSvg('<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/>'),
    aperture: lucideSvg('<circle cx="12" cy="12" r="10"/><path d="m14.31 8 5.74 9.94"/><path d="M9.69 8h11.48"/><path d="m7.38 12 5.74-9.94"/><path d="M9.69 16 3.95 6.06"/><path d="M14.31 16H2.83"/><path d="m16.62 12-5.74 9.94"/>'),
    gauge: lucideSvg('<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>'),
    folderOpen: lucideSvg('<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>'),
    hardDrive: lucideSvg('<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>'),
    layers: lucideSvg('<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>'),
    rocket: lucideSvg('<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2Z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>'),
    user: lucideSvg('<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
    github: lucideSvg('<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>'),
    tag: lucideSvg('<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>'),
    circleDot: lucideSvg('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
    scale: lucideSvg('<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>'),
    prism: lucideSvg('<path d="M12 3 2.5 19.5h19L12 3Z"/><path d="m12 3 3.5 16.5"/><path d="M7.5 11.5h9"/>'),
    brain: lucideSvg('<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/>'),
  };

  const createIconEl = (name, className = 'hakiaura-settings-inline-icon') => {
    const span = document.createElement('span');
    span.className = className;
    span.innerHTML = ICONS[name] || '';
    return span;
  };

  const createActionButton = (labelText, iconName = '', extraClass = '') => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hakiaura-settings-action-btn${extraClass ? ` ${extraClass}` : ''}`;
    if (iconName && ICONS[iconName]) {
      btn.appendChild(createIconEl(iconName, 'hakiaura-settings-btn-icon'));
    }
    btn.appendChild(createTextEl('span', 'hakiaura-settings-btn-label', labelText));
    return btn;
  };

  const createPluginLogoEl = (pluginKey, fallbackIconName, className) => {
    const wrap = createTextEl('span', className);
    const iconsMap = globalThis.__hakiauraPluginIcons;
    const dataUri = iconsMap && typeof iconsMap === 'object' ? iconsMap[String(pluginKey || '').toLowerCase()] : '';
    if (typeof dataUri === 'string' && dataUri.startsWith('data:image/')) {
      wrap.classList.add('has-real-logo');
      const img = document.createElement('img');
      img.src = dataUri;
      img.alt = '';
      img.draggable = false;
      wrap.appendChild(img);
    } else {
      wrap.innerHTML = ICONS[fallbackIconName] || STAR_SVG;
    }
    return wrap;
  };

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
  const disclosureOpenState = new Map();
  let avatarPendingSlot = '';
  let avatarNotice = null;
  let avatarNoticeTimer = null;
  let configNotice = null;
  let configNoticeTimer = null;
  let configImportPending = false;
  let typographyNotice = null;
  let typographyNoticeTimer = null;
  let typographyDraft = null;
  let activeFontPicker = null;
  let fontStatusEl = null;
  let refreshTypographyWeightsUi = null;
  let systemFontsRequested = false;
  let searchInput = null;
  let searchQuery = '';
  let searchDebounce = null;
  let pendingSearchHighlight = '';
  let lastSearchResults = [];
  let searchHighlightTimer = null;
  let updateCheckRequested = false;
  let auraLiveHintText = '';
  const FONT_FAMILY_GROUPS = [
    {
      id: 'core',
      labelKey: 'settings.fonts.fgroup.core',
      icon: 'layoutGrid',
      keys: ['ui', 'prose', 'heading', 'code', 'stats'],
    },
    {
      id: 'sidebar',
      labelKey: 'settings.fonts.fgroup.sidebar',
      icon: 'panelLeft',
      keys: ['sidebarSection', 'sidebarWorkspace', 'sidebarItem'],
    },
    {
      id: 'home',
      labelKey: 'settings.fonts.fgroup.home',
      icon: 'sparkles',
      keys: ['homeEyebrow', 'homeQuote', 'homeAuthor'],
    },
  ];
  const FONT_FAMILY_KEYS = FONT_FAMILY_GROUPS.flatMap((group) => group.keys);
  const FONT_PRESETS = [
    'Inter', 'Segoe UI', 'Segoe UI Variable Text', 'Microsoft YaHei UI',
    'PingFang SC', 'Noto Sans CJK SC', 'Georgia', 'Cambria',
    'Songti SC', 'Noto Serif CJK SC', 'SimSun',
    'Cascadia Mono', 'Cascadia Code', 'Consolas', 'SF Mono', 'Menlo',
    'JetBrains Mono', 'Fira Code',
  ];
  const FONT_ZONE_GROUPS = [
    {
      id: 'global',
      labelKey: 'settings.fonts.zgroup.global',
      zones: [
        { path: 'global.ui', labelKey: 'settings.fonts.zone.globalUi' },
        { path: 'global.code', labelKey: 'settings.fonts.zone.globalCode' },
      ],
    },
    {
      id: 'home',
      labelKey: 'settings.fonts.zgroup.home',
      zones: [
        { path: 'home.eyebrow', labelKey: 'settings.fonts.zone.homeEyebrow' },
        { path: 'home.quote', labelKey: 'settings.fonts.zone.homeQuote' },
        { path: 'home.author', labelKey: 'settings.fonts.zone.homeAuthor' },
      ],
    },
    {
      id: 'sidebar',
      labelKey: 'settings.fonts.zgroup.sidebar',
      zones: [
        { path: 'sidebar.sectionHeaders', labelKey: 'settings.fonts.zone.sidebarSectionHeaders' },
        { path: 'sidebar.workspaceHeaders', labelKey: 'settings.fonts.zone.sidebarWorkspaceHeaders' },
        { path: 'sidebar.conversationRows', labelKey: 'settings.fonts.zone.sidebarRows' },
        { path: 'sidebar.rowSubtext', labelKey: 'settings.fonts.zone.sidebarRowSubtext' },
        { path: 'sidebar.rowTime', labelKey: 'settings.fonts.zone.sidebarRowTime' },
        { path: 'sidebar.rowBadges', labelKey: 'settings.fonts.zone.sidebarRowBadges' },
        { path: 'sidebar.navButtons', labelKey: 'settings.fonts.zone.sidebarNavButtons' },
        { path: 'sidebar.navShortcuts', labelKey: 'settings.fonts.zone.sidebarNavShortcuts' },
        { path: 'sidebar.footer', labelKey: 'settings.fonts.zone.sidebarFooter' },
      ],
    },
    {
      id: 'titlebar',
      labelKey: 'settings.fonts.zgroup.titlebar',
      zones: [
        { path: 'titlebar.menu', labelKey: 'settings.fonts.zone.titlebarMenu' },
        { path: 'titlebar.breadcrumb', labelKey: 'settings.fonts.zone.titlebarBreadcrumb' },
        { path: 'titlebar.toolbar', labelKey: 'settings.fonts.zone.titlebarToolbar' },
      ],
    },
    {
      id: 'conversation',
      labelKey: 'settings.fonts.zgroup.conversation',
      zones: [
        { path: 'conversation.userBubble', labelKey: 'settings.fonts.zone.conversationUserBubble' },
        { path: 'conversation.userMeta', labelKey: 'settings.fonts.zone.conversationUserMeta' },
        { path: 'conversation.prose', labelKey: 'settings.fonts.zone.conversationProse' },
        { path: 'conversation.strong', labelKey: 'settings.fonts.zone.conversationStrong' },
        { path: 'conversation.blockquote', labelKey: 'settings.fonts.zone.conversationBlockquote' },
        { path: 'conversation.table', labelKey: 'settings.fonts.zone.conversationTable' },
        { path: 'conversation.headings', labelKey: 'settings.fonts.zone.conversationHeadings' },
        { path: 'conversation.h1', labelKey: 'settings.fonts.zone.conversationH1' },
        { path: 'conversation.h2', labelKey: 'settings.fonts.zone.conversationH2' },
        { path: 'conversation.h3', labelKey: 'settings.fonts.zone.conversationH3' },
        { path: 'conversation.h4', labelKey: 'settings.fonts.zone.conversationH4' },
        { path: 'conversation.inlineCode', labelKey: 'settings.fonts.zone.conversationInlineCode' },
        { path: 'conversation.codeBlock', labelKey: 'settings.fonts.zone.conversationCodeBlock' },
        { path: 'conversation.thinking', labelKey: 'settings.fonts.zone.conversationThinking' },
        { path: 'conversation.toolCalls', labelKey: 'settings.fonts.zone.conversationToolCalls' },
        { path: 'conversation.systemRow', labelKey: 'settings.fonts.zone.conversationSystemRow' },
      ],
    },
    {
      id: 'composer',
      labelKey: 'settings.fonts.zgroup.composer',
      zones: [
        { path: 'composer.contextBar', labelKey: 'settings.fonts.zone.composerContextBar' },
        { path: 'composer.input', labelKey: 'settings.fonts.zone.composerInput' },
        { path: 'composer.placeholder', labelKey: 'settings.fonts.zone.composerPlaceholder' },
        { path: 'composer.modelSelector', labelKey: 'settings.fonts.zone.composerModelSelector' },
        { path: 'composer.permissions', labelKey: 'settings.fonts.zone.composerPermissions' },
        { path: 'composer.statsMonitor', labelKey: 'settings.fonts.zone.composerStatsMonitor' },
        { path: 'composer.footerActions', labelKey: 'settings.fonts.zone.composerFooterActions' },
      ],
    },
    {
      id: 'rightPane',
      labelKey: 'settings.fonts.zgroup.rightPane',
      zones: [
        { path: 'rightPane.tabs', labelKey: 'settings.fonts.zone.rightPaneTabs' },
        { path: 'rightPane.preview', labelKey: 'settings.fonts.zone.rightPanePreview' },
        { path: 'rightPane.gitTreeToolbar', labelKey: 'settings.fonts.zone.rightPaneGitTreeToolbar' },
        { path: 'rightPane.gitTreeList', labelKey: 'settings.fonts.zone.gitTreeList' },
        { path: 'rightPane.gitTreePreview', labelKey: 'settings.fonts.zone.rightPaneGitTreePreview' },
        { path: 'rightPane.gitTreeDiff', labelKey: 'settings.fonts.zone.rightPaneGitTreeDiff' },
      ],
    },
    {
      id: 'overlays',
      labelKey: 'settings.fonts.zgroup.overlays',
      zones: [
        { path: 'overlays.menus', labelKey: 'settings.fonts.zone.overlayMenus' },
        { path: 'overlays.dialogs', labelKey: 'settings.fonts.zone.overlayDialogs' },
        { path: 'overlays.hoverCards', labelKey: 'settings.fonts.zone.overlayHoverCards' },
        { path: 'overlays.editor', labelKey: 'settings.fonts.zone.editor' },
        { path: 'overlays.terminal', labelKey: 'settings.fonts.zone.terminal' },
      ],
    },
  ];
  const FONT_ZONE_FIELDS = [
    { key: 'family', labelKey: 'settings.fonts.zone.family', kind: 'family' },
    { key: 'size', labelKey: 'settings.fonts.zone.size', kind: 'text', placeholder: '14px' },
    { key: 'weight', labelKey: 'settings.fonts.zone.weight', kind: 'weight' },
    { key: 'lineHeight', labelKey: 'settings.fonts.zone.lineHeight', kind: 'text', placeholder: '1.6' },
    { key: 'letterSpacing', labelKey: 'settings.fonts.zone.letterSpacing', kind: 'text', placeholder: '0em' },
  ];
  const STANDARD_FONT_WEIGHTS = ['100', '200', '300', '400', '500', '600', '700', '800', '900'];
  const AVATAR_SLOT_ORDER = [
    'user', 'hakimi', 'happy', 'thinking', 'error',
    'neon', 'carbon', 'helium', 'hydrogen', 'argon', 'gemini',
    'opus', 'sonnet', 'haiku', 'claude-thinking', 'claude-error',
    'deepseek', 'deepseek-thinking', 'deepseek-error',
  ];

  const clearTypographyNoticeTimer = () => {
    if (typographyNoticeTimer !== null) {
      clearTimeout(typographyNoticeTimer);
      typographyNoticeTimer = null;
    }
  };
  const setTypographyNotice = (text, isError = false) => {
    clearTypographyNoticeTimer();
    typographyNotice = text ? { text, isError } : null;
    if (isOpen) renderActiveTab();
    if (text) {
      typographyNoticeTimer = setTimeout(() => {
        typographyNoticeTimer = null;
        typographyNotice = null;
        if (isOpen && activeTab === 'typography') renderActiveTab();
      }, 4000);
    }
  };

  const deepCloneJson = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

  const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

  const mergeConfigObjects = (base, override) => {
    if (!isPlainObject(base) || !isPlainObject(override)) return override;
    const merged = { ...base };
    for (const [key, value] of Object.entries(override)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      if (isPlainObject(value) && isPlainObject(base[key])) merged[key] = mergeConfigObjects(base[key], value);
      else merged[key] = value;
    }
    return merged;
  };

  const pruneEmptyObjects = (value) => {
    if (!isPlainObject(value)) return value;
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const pruned = pruneEmptyObjects(child);
      if (isPlainObject(pruned) && Object.keys(pruned).length === 0) continue;
      out[key] = pruned;
    }
    return out;
  };

  const normalizeFontValue = (value) => {
    if (Array.isArray(value)) return value.map((v) => String(v ?? '').trim()).filter(Boolean).join(', ');
    if (typeof value === 'string') return value.trim();
    return '';
  };

  const parseFontInput = (text) => {
    const parts = String(text ?? '').split(',').map((part) => part.trim()).filter(Boolean);
    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0];
    return parts;
  };

  const normalizeZoneValue = (value) => {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  };

  const getByDotPath = (obj, dotPath) => {
    const parts = String(dotPath || '').split('.');
    let cur = obj;
    for (const part of parts) {
      if (!cur || typeof cur !== 'object') return undefined;
      cur = cur[part];
    }
    return cur;
  };

  const ensureObj = (parent, key) => {
    if (!isPlainObject(parent[key])) parent[key] = {};
    return parent[key];
  };

  const resolveEffectiveFamilySpec = (families, familyKey, visited = new Set()) => {
    if (!isPlainObject(families) || !familyKey || visited.has(familyKey)) return {};
    const raw = families[familyKey];
    if (typeof raw === 'string') return { latin: raw };
    if (!isPlainObject(raw)) return {};
    const parentKey = typeof raw.inherits === 'string' ? raw.inherits.trim() : '';
    if (!parentKey || parentKey === familyKey || !Object.prototype.hasOwnProperty.call(families, parentKey)) {
      return raw;
    }
    const nextVisited = new Set(visited);
    nextVisited.add(familyKey);
    const parent = resolveEffectiveFamilySpec(families, parentKey, nextVisited);
    const hasOwnLatin = Boolean(normalizeFontValue(raw.latin)) || (isPlainObject(raw.latinWeights) && Object.keys(raw.latinWeights).length > 0);
    const hasOwnCjk = Boolean(normalizeFontValue(raw.cjk)) || (isPlainObject(raw.cjkWeights) && Object.keys(raw.cjkWeights).length > 0);
    return {
      ...parent,
      ...raw,
      latin: hasOwnLatin ? raw.latin : parent.latin,
      latinWeights: hasOwnLatin ? raw.latinWeights : parent.latinWeights,
      cjk: hasOwnCjk ? raw.cjk : parent.cjk,
      cjkWeights: hasOwnCjk ? raw.cjkWeights : parent.cjkWeights,
      fallback: normalizeFontValue(raw.fallback) ? raw.fallback : parent.fallback,
    };
  };

  const isDisclosureOpen = (key, defaultOpen = false) => {
    if (key && disclosureOpenState.has(key)) return Boolean(disclosureOpenState.get(key));
    return Boolean(defaultOpen);
  };

  const bindDisclosureState = (detailsEl, key, defaultOpen = false, onToggle = null) => {
    if (!detailsEl) return;
    if (key) detailsEl.dataset.collapseKey = key;
    detailsEl.open = isDisclosureOpen(key, defaultOpen);
    detailsEl.addEventListener('toggle', () => {
      if (key) disclosureOpenState.set(key, detailsEl.open);
      if (typeof onToggle === 'function') onToggle(detailsEl.open);
    });
  };

  const formatDynamicAvatarSlotLabel = (slot) => {
    const snap = Hakiaura.getLocalConfig?.() || globalThis.__hakiauraLocalConfig || null;
    const labels = snap?.avatarMeta?.labels || {};
    const titleize = (raw) =>
      String(raw || '')
        .split(/[-_]+/)
        .filter(Boolean)
        .map((part) => (part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)))
        .join(' ');
    const stateMatch = String(slot || '').match(/^([a-z0-9][a-z0-9_-]*?)-(thinking|error)$/);
    if (stateMatch) {
      const base = stateMatch[1];
      const state = stateMatch[2];
      const baseKey = `settings.avatars.slot.${base}`;
      const baseTranslated = t(baseKey);
      const baseLabel = baseTranslated !== baseKey ? baseTranslated : (labels[base] || titleize(base));
      const stateLabel = t(`settings.avatars.slot.${state}`);
      return `${baseLabel} · ${stateLabel}`;
    }
    return labels[slot] || titleize(slot);
  };

  const slotLabel = (slot) => {
    const key = `settings.avatars.slot.${slot}`;
    const translated = t(key);
    return translated !== key ? translated : formatDynamicAvatarSlotLabel(slot);
  };
  const clearConfigNoticeTimer = () => {
    if (configNoticeTimer !== null) {
      clearTimeout(configNoticeTimer);
      configNoticeTimer = null;
    }
  };
  const setConfigNotice = (text, isError = false) => {
    clearConfigNoticeTimer();
    configNotice = text ? { text, isError } : null;
    if (isOpen) renderActiveTab();
    if (text) {
      configNoticeTimer = setTimeout(() => {
        configNoticeTimer = null;
        configNotice = null;
        if (isOpen && activeTab === 'config') renderActiveTab();
      }, 5000);
    }
  };

  const clearAvatarNoticeTimer = () => {
    if (avatarNoticeTimer !== null) {
      clearTimeout(avatarNoticeTimer);
      avatarNoticeTimer = null;
    }
  };
  const setAvatarNotice = (text, isError = false) => {
    clearAvatarNoticeTimer();
    avatarNotice = text ? { text, isError } : null;
    if (isOpen) renderActiveTab();
    if (text) {
      avatarNoticeTimer = setTimeout(() => {
        avatarNoticeTimer = null;
        avatarNotice = null;
        if (isOpen && activeTab === 'identity') renderActiveTab();
      }, 4000);
    }
  };

  const loadSavedTab = () => {
    try {
      const saved = localStorage.getItem(TAB_STORAGE_KEY);
      if (saved && TABS.some((tab) => tab.id === saved)) return saved;
    } catch {}
    return 'appearance';
  };
  let activeTab = loadSavedTab();
  let pendingTabTransition = false;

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

  const closeSettings = (immediate) => {
    const isImmediate = immediate === true;
    if (!isOpen) return;
    closeActiveFontPicker(isImmediate);
    if (searchDebounce !== null) {
      clearTimeout(searchDebounce);
      searchDebounce = null;
    }
    if (searchHighlightTimer !== null) {
      clearTimeout(searchHighlightTimer);
      searchHighlightTimer = null;
    }
    searchQuery = '';
    searchInput = null;
    pendingSearchHighlight = '';
    lastSearchResults = [];
    isOpen = false;
    const closingBackdrop = backdropEl;
    const closingDrawer = drawerEl;
    backdropEl = null;
    drawerEl = null;
    contentEl = null;
    subtitleEl = null;
    navButtons.clear();
    typographyDraft = null;
    if (closingBackdrop) {
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closingBackdrop, { immediate: isImmediate, timeoutMs: 240 });
      } else {
        closingBackdrop.remove();
      }
    }
    if (closingDrawer) {
      if (Hakiaura.overlay?.dismiss) {
        Hakiaura.overlay.dismiss(closingDrawer, { immediate: isImmediate, timeoutMs: 240 });
      } else {
        closingDrawer.remove();
      }
    }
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

  let syncPageCollapseToggle = () => {};

  const createSection = (parent, titleText, options = {}) => {
    const opts = isPlainObject(options) ? options : {};
    const collapseKey = opts.key ? `sec:${opts.key}` : '';
    const collapsible = opts.collapsible !== undefined ? Boolean(opts.collapsible) : Boolean(collapseKey);

    const buildTitleEl = () => {
      const titleWrap = createTextEl('div', 'hakiaura-settings-section-title');
      if (opts.icon && ICONS[opts.icon]) {
        titleWrap.classList.add('has-icon');
        titleWrap.appendChild(createIconEl(opts.icon, 'hakiaura-settings-section-icon'));
      }
      titleWrap.appendChild(createTextEl('span', 'hakiaura-settings-section-title-text', titleText));
      return titleWrap;
    };

    if (!collapsible) {
      const sec = createTextEl('section', 'hakiaura-settings-section');
      const head = createTextEl('div', 'hakiaura-settings-section-head');
      head.appendChild(buildTitleEl());
      const headActions = createTextEl('div', 'hakiaura-settings-section-head-actions');
      head.appendChild(headActions);
      sec.appendChild(head);
      const card = createTextEl('div', 'hakiaura-settings-card');
      sec.appendChild(card);
      parent.appendChild(sec);
      return { sec, head, headActions, card, metaEl: null };
    }

    const sec = document.createElement('details');
    sec.className = 'hakiaura-settings-section is-collapsible';
    if (opts.key) sec.setAttribute('data-section-key', opts.key);
    bindDisclosureState(sec, collapseKey, Boolean(opts.defaultOpen), () => {
      syncPageCollapseToggle();
    });

    const head = document.createElement('summary');
    head.className = 'hakiaura-settings-section-head';
    head.appendChild(buildTitleEl());

    const headRight = createTextEl('div', 'hakiaura-settings-section-head-right');
    const headActions = createTextEl('div', 'hakiaura-settings-section-head-actions');
    headActions.addEventListener('click', (ev) => {
      ev.stopPropagation();
    });
    headRight.appendChild(headActions);

    let metaEl = null;
    if (opts.summaryMeta !== undefined) {
      metaEl = createTextEl(
        'span',
        `hakiaura-settings-section-meta${opts.summaryActive ? ' is-active' : ''}`,
        opts.summaryMeta,
      );
      if (!opts.summaryMeta) metaEl.hidden = true;
      headRight.appendChild(metaEl);
    }

    const chevron = createIconEl('chevronRight', 'hakiaura-settings-section-chevron');
    headRight.appendChild(chevron);

    head.appendChild(headRight);
    sec.appendChild(head);

    const card = createTextEl('div', 'hakiaura-settings-card');
    sec.appendChild(card);
    parent.appendChild(sec);
    return { sec, head, headActions, card, metaEl };
  };

  const appendPageCollapseToggle = (page) => {
    const actionsSlot = page.querySelector(':scope > .hakiaura-settings-page-head .hakiaura-settings-page-actions');
    const sections = Array.from(page.querySelectorAll(':scope > details.hakiaura-settings-section.is-collapsible'));
    if (!actionsSlot || sections.length < 2) {
      syncPageCollapseToggle = () => {};
      return;
    }
    const toggleBtn = createActionButton('', 'unfoldVertical', 'hakiaura-settings-collapse-all-btn');
    const iconSpan = toggleBtn.querySelector('.hakiaura-settings-btn-icon');
    const labelSpan = toggleBtn.querySelector('.hakiaura-settings-btn-label');
    const updateLabel = () => {
      const liveSections = Array.from(page.querySelectorAll(':scope > details.hakiaura-settings-section.is-collapsible'));
      const allOpen = liveSections.length > 0 && liveSections.every((el) => el.open);
      if (labelSpan) labelSpan.textContent = t(allOpen ? 'settings.section.collapseAll' : 'settings.section.expandAll');
      if (iconSpan) iconSpan.innerHTML = ICONS[allOpen ? 'foldVertical' : 'unfoldVertical'] || '';
    };
    syncPageCollapseToggle = updateLabel;
    toggleBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const liveSections = Array.from(page.querySelectorAll(':scope > details.hakiaura-settings-section.is-collapsible'));
      const shouldOpen = !liveSections.every((el) => el.open);
      for (const el of liveSections) {
        el.open = shouldOpen;
        if (el.dataset.collapseKey) disclosureOpenState.set(el.dataset.collapseKey, shouldOpen);
      }
      updateLabel();
    });
    updateLabel();
    actionsSlot.insertBefore(toggleBtn, actionsSlot.firstChild || null);
  };

  const createSegmented = (options, currentId, onSelect, opts = {}) => {
    const seg = createTextEl('div', 'hakiaura-settings-seg');
    seg.setAttribute('role', 'group');
    if (opts?.compact) seg.classList.add('is-compact');
    else if (options.length >= 4) seg.classList.add('is-multi');
    for (const opt of options) {
      const btn = document.createElement('button');
      const isActive = currentId === opt.id;
      btn.type = 'button';
      btn.className = `hakiaura-settings-seg-btn${isActive ? ' is-active' : ''}`;
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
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
    const row = createRow(titleText, descText, sw);
    row.setAttribute('data-search-key', prefKey);
    card.appendChild(row);
  };

  const countEnabledPrefs = (keys) =>
    keys.reduce((acc, key) => acc + (Hakiaura.getPref(key, true) ? 1 : 0), 0);

  const appendPageResetBar = (page, onReset) => {
    const btn = createActionButton(t('settings.resetPage.button'), 'rotateCcw', 'hakiaura-settings-reset-page-btn');
    btn.title = t('settings.resetPage.title');
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onReset();
    });
    const actionsSlot = page.querySelector(':scope > .hakiaura-settings-page-head .hakiaura-settings-page-actions');
    if (actionsSlot) {
      actionsSlot.appendChild(btn);
      return;
    }
    const bar = createTextEl('div', 'hakiaura-settings-page-bar');
    bar.appendChild(btn);
    page.appendChild(bar);
  };

  const resetPrefKeys = (keys) => {
    for (const key of keys) Hakiaura.setPref(key, true);
  };

  const resetAppearancePage = () => {
    try {
      localStorage.removeItem('hakiaura:peek-width');
      document.documentElement.style.removeProperty('--hakiaura-sidebar-peek-width-override');
    } catch {}
    Hakiaura.setTheme?.('moss-forest');
    Hakiaura.setModelColorMode?.('harmonized');
    I18n?.setLocale?.('auto');
    renderActiveTab();
  };

  const resetTypographyPage = () => {
    typographyDraft = {};
    if (!Hakiaura.setTypographyOverride?.({})) {
      setTypographyNotice(t('settings.fonts.bridgeUnavailable'), true);
      return;
    }
    setTypographyNotice(t('settings.fonts.resetDone'), false);
  };

  const resetIdentityPage = () => {
    if (!Hakiaura.clearLocalOverrides?.('avatars')) {
      setAvatarNotice(t('settings.avatars.bridgeUnavailable'), true);
    }
    const mascotApi = Hakiaura.mascot;
    if (mascotApi) {
      mascotApi.setHidden?.(false);
      mascotApi.setQuiet?.(false);
      mascotApi.setSkin?.('hakimi-pixel');
      mascotApi.setScale?.(1);
    }
    renderActiveTab();
  };

  const READ_PAGE_PREFS = [
    'inkTextRender', 'streamInk', 'readingLock', 'codeBlockFold', 'singleTildeGuard', 'userBubbleCode',
    'composerDrafts', 'contextMenu', 'fileMentionLink', 'outlineNav', 'prismHud',
  ];
  const SIDEBAR_MONITOR_PREF_DEFAULTS = Object.freeze({
    sidebarRunningGroup: false,
    sidebarRunningGlow: false,
    windowUnreadBadge: true,
    sidebarDatePrefix: false,
  });
  const WORKFLOW_EXTRA_PREF_DEFAULTS = Object.freeze({
    composerGitBar: false,
    autoCollapseMcpCards: false,
    pasteLongTextAsFile: false,
  });
  const ATMOSPHERE_PAGE_PREFS = ['homeStage', 'dotGrid', 'composerHalftone', 'homeStatsCard'];
  const PERFORMANCE_PAGE_PREFS = [
    'perfTailwindReindex', 'perfOffscreenFreeze', 'middleAutoscroll',
    'sidebarFlip', 'iframeThemeBridge', 'strictFocusGuard',
  ];

  // ---------------------------------------------------------------------------
  // Tab: Appearance (language, themes, model colors, typography, interface)
  // ---------------------------------------------------------------------------

  const renderLanguageSection = (page) => {
    if (!I18n) return;
    const prefLocale = I18n.getPrefLocale();
    const options = [
      { id: 'auto', label: t('settings.language.auto') },
      ...I18n.getLocales().map((loc) => ({ id: loc.id, label: loc.label })),
    ];
    const currentOpt = options.find((opt) => opt.id === prefLocale) || options[0];
    const { card } = createSection(page, t('settings.language.section'), {
      key: 'appearance:language',
      icon: 'languages',
      summaryMeta: currentOpt?.label || '',
    });
    const txt = createTextEl('div', 'hakiaura-settings-row-text');
    setRowCopy(txt, t('settings.language.title'), t('settings.language.desc'));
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
    const activeTheme = allThemes.find((theme) => theme.id === themeState.activeId) || Hakiaura.getTheme?.() || null;
    const { headActions, card: themeSec } = createSection(page, t('settings.section.themes'), {
      key: 'appearance:themes',
      icon: 'swatchBook',
      summaryMeta: activeTheme ? localizeThemeLabel(activeTheme) : '',
    });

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
        ev.preventDefault();
        ev.stopPropagation();
        schemeFilter = key;
        renderActiveTab();
      });
      filterGroup.appendChild(fbtn);
    }
    headActions.appendChild(filterGroup);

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

  const closeActiveFontPicker = (immediate) => {
    if (activeFontPicker?.close) activeFontPicker.close(immediate === true);
  };

  const getSystemFontsState = () => Hakiaura.getSystemFonts?.() || null;

  const refreshFontStatus = () => {
    if (fontStatusEl) {
      const state = getSystemFontsState();
      if (state?.ok && Array.isArray(state.fonts)) {
        const key = state.source === 'local-api'
          ? 'settings.fonts.systemLoadedLocalApi'
          : 'settings.fonts.systemLoadedSidecar';
        fontStatusEl.textContent = t(key, { count: state.fonts.length });
        fontStatusEl.classList.remove('is-error');
        fontStatusEl.title = '';
      } else if (state && state.ok === false) {
        fontStatusEl.textContent = t('settings.fonts.systemError');
        fontStatusEl.classList.add('is-error');
        fontStatusEl.title = state.error || '';
      } else {
        fontStatusEl.textContent = systemFontsRequested
          ? t('settings.fonts.systemLoading')
          : t('settings.fonts.systemIdle');
        fontStatusEl.classList.remove('is-error');
        fontStatusEl.title = '';
      }
    }
    activeFontPicker?.refresh?.();
    if (typeof refreshTypographyWeightsUi === 'function') refreshTypographyWeightsUi();
  };

  const requestSystemFonts = (force = false) => {
    const localFonts = Hakiaura.localFonts;
    if (!localFonts?.query && !Hakiaura.requestSystemFonts) {
      if (fontStatusEl) {
        fontStatusEl.textContent = t('settings.fonts.systemError');
        fontStatusEl.classList.add('is-error');
      }
      return;
    }
    systemFontsRequested = true;
    if (fontStatusEl) {
      fontStatusEl.textContent = force
        ? t('settings.fonts.systemRefreshing')
        : t('settings.fonts.systemLoading');
      fontStatusEl.classList.remove('is-error');
    }
    if (localFonts?.query) {
      localFonts.query({ force: Boolean(force) }).then(
        (res) => {
          if (res?.ok) {
            systemFontsRequested = false;
            refreshFontStatus();
          } else if (res && res.fallback === 'sidecar' && res.sent === false) {
            systemFontsRequested = false;
            if (fontStatusEl) {
              fontStatusEl.textContent = t('settings.fonts.systemError');
              fontStatusEl.classList.add('is-error');
            }
          }
        },
        () => {
          systemFontsRequested = false;
          if (fontStatusEl) {
            fontStatusEl.textContent = t('settings.fonts.systemError');
            fontStatusEl.classList.add('is-error');
          }
        },
      );
      return;
    }
    const sent = Hakiaura.requestSystemFonts(Boolean(force));
    if (sent === false) {
      systemFontsRequested = false;
      if (fontStatusEl) {
        fontStatusEl.textContent = t('settings.fonts.systemError');
        fontStatusEl.classList.add('is-error');
      }
    }
  };

  const createFontPicker = ({ value, placeholder, onInput, onChange }) => {
    const wrap = createTextEl('div', 'hakiaura-font-picker');
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'hakiaura-settings-input hakiaura-font-picker-input';
    input.value = value || '';
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.placeholder = placeholder || t('settings.fonts.pickerPlaceholder');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'false');

    const toggle = createTextEl('button', 'hakiaura-font-picker-toggle', '▾');
    toggle.type = 'button';
    toggle.setAttribute('aria-label', t('settings.fonts.pickerToggle'));

    const menu = createTextEl('div', 'hakiaura-font-picker-menu');
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;

    wrap.append(input, toggle);

    let isOpen = false;
    let filtering = false;
    let filteredFonts = [];
    let instance = null;
    let scrollHost = null;
    let positionRaf = 0;
    let closeTimer = null;
    let closeEndHandler = null;

    const getAvailableFonts = () => {
      const localFonts = Hakiaura.localFonts;
      const state = getSystemFontsState();
      const installed = localFonts?.getCatalog
        ? localFonts.getCatalog()
        : (state?.ok && Array.isArray(state.fonts)
            ? state.fonts.map((name) => ({ family: String(name ?? '').trim(), weights: [], source: 'sidecar' }))
            : []);
      const presetItems = localFonts?.enrichWithAliases
        ? localFonts.enrichWithAliases(FONT_PRESETS.map((name) => ({ family: name, weights: [], source: 'sidecar' })))
        : FONT_PRESETS.map((name) => ({ family: name, weights: [], source: 'sidecar' }));
      const merged = [];
      const seen = new Set();
      for (const item of [...installed, ...presetItems]) {
        const family = String(item?.family ?? '').trim();
        if (!family) continue;
        const key = family.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push({
          family,
          cn: typeof item.cn === 'string' ? item.cn : '',
          tw: typeof item.tw === 'string' ? item.tw : '',
          weights: Array.isArray(item.weights) ? item.weights : [],
          source: item.source === 'local-api' ? 'local-api' : 'sidecar',
        });
      }
      return merged;
    };

    const positionMenu = () => {
      if (!isOpen) return;
      if (!wrap.isConnected) {
        close();
        return;
      }
      const rect = wrap.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        close();
        return;
      }
      if (scrollHost?.isConnected) {
        const hostRect = scrollHost.getBoundingClientRect();
        if (rect.bottom <= hostRect.top + 4 || rect.top >= hostRect.bottom - 4) {
          close();
          return;
        }
      }
      const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      const pad = 8;
      const gap = 4;
      const maxHeightCap = 256;
      const spaceBelow = vh - rect.bottom - pad - gap;
      const spaceAbove = rect.top - pad - gap;
      const openUp = spaceBelow < 140 && spaceAbove > spaceBelow;
      const available = Math.max(96, Math.floor(openUp ? spaceAbove : spaceBelow));
      const width = Math.max(160, Math.round(rect.width));
      const left = Math.min(Math.max(pad, Math.round(rect.left)), Math.max(pad, vw - width - pad));
      menu.style.left = `${left}px`;
      menu.style.width = `${width}px`;
      menu.style.maxHeight = `${Math.min(maxHeightCap, available)}px`;
      if (openUp) {
        menu.style.top = '';
        menu.style.bottom = `${Math.round(vh - rect.top + gap)}px`;
        menu.dataset.placement = 'top';
      } else {
        menu.style.bottom = '';
        menu.style.top = `${Math.round(rect.bottom + gap)}px`;
        menu.dataset.placement = 'bottom';
      }
    };

    const schedulePosition = () => {
      if (!isOpen || positionRaf) return;
      positionRaf = requestAnimationFrame(() => {
        positionRaf = 0;
        positionMenu();
      });
    };

    const clearPendingClose = () => {
      if (closeTimer !== null) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (closeEndHandler) {
        menu.removeEventListener('transitionend', closeEndHandler);
        closeEndHandler = null;
      }
    };

    const finishHideMenu = () => {
      clearPendingClose();
      menu.removeAttribute('data-open');
      menu.removeAttribute('data-hakiaura-closing');
      menu.style.pointerEvents = '';
      menu.hidden = true;
      menu.replaceChildren();
      menu.remove();
    };

    const close = (immediate) => {
      const isImmediate = immediate === true;
      if (!isOpen) return;
      isOpen = false;
      if (positionRaf) {
        cancelAnimationFrame(positionRaf);
        positionRaf = 0;
      }
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      window.removeEventListener('resize', schedulePosition);
      scrollHost?.removeEventListener('scroll', schedulePosition);
      scrollHost = null;
      wrap.classList.remove('is-open');
      input.setAttribute('aria-expanded', 'false');
      if (activeFontPicker === instance) activeFontPicker = null;
      const reducedMotion = Boolean(
        typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      );
      if (isImmediate || Hakiaura.destroyed || !menu.isConnected || reducedMotion) {
        finishHideMenu();
        return;
      }
      clearPendingClose();
      menu.removeAttribute('data-open');
      menu.setAttribute('data-hakiaura-closing', '1');
      menu.style.pointerEvents = 'none';
      closeEndHandler = (ev) => {
        if (ev.target !== menu) return;
        if (!isOpen) finishHideMenu();
      };
      menu.addEventListener('transitionend', closeEndHandler);
      closeTimer = setTimeout(() => {
        if (!isOpen) finishHideMenu();
      }, 200);
    };

    const onDocPointerDown = (ev) => {
      if (!wrap.contains?.(ev.target) && !menu.contains?.(ev.target)) close();
    };

    menu.addEventListener('click', (ev) => ev.stopPropagation());

    const choose = (name) => {
      input.value = name;
      filtering = false;
      close();
      if (typeof onInput === 'function') onInput(name);
      if (typeof onChange === 'function') onChange(name);
    };

    const renderList = () => {
      if (!isOpen) return;
      const query = filtering ? input.value.trim().toLowerCase() : '';
      const currentLower = input.value.trim().toLowerCase();
      const isZh = String(I18n?.getLocale?.() || '').toLowerCase().startsWith('zh');
      const allFonts = getAvailableFonts();
      filteredFonts = query
        ? allFonts.filter((item) =>
            item.family.toLowerCase().includes(query) ||
            (item.cn && item.cn.toLowerCase().includes(query)) ||
            (item.tw && item.tw.toLowerCase().includes(query)),
          )
        : allFonts;
      menu.replaceChildren();
      if (filteredFonts.length === 0) {
        menu.appendChild(createTextEl('div', 'hakiaura-font-picker-empty', t('settings.fonts.noMatches')));
        return;
      }
      for (const item of filteredFonts) {
        const name = item.family;
        const opt = document.createElement('button');
        opt.type = 'button';
        const isSelected = Boolean(currentLower) && name.toLowerCase() === currentLower;
        opt.className = `hakiaura-font-picker-option${isSelected ? ' is-selected' : ''}`;
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        opt.style.fontFamily = `"${String(name).replace(/"/g, '\\"')}", sans-serif`;

        const cjkAlias = item.cn || item.tw || '';
        const hasDistinctCjk = Boolean(cjkAlias && cjkAlias.toLowerCase() !== name.toLowerCase());
        const queryMatchesCjk = Boolean(
          query && (
            (item.cn && item.cn.toLowerCase().includes(query)) ||
            (item.tw && item.tw.toLowerCase().includes(query))
          ),
        );
        let mainLabel = name;
        let subLabel = '';
        if (isZh && hasDistinctCjk) {
          mainLabel = cjkAlias;
          subLabel = name;
        } else if (!isZh && hasDistinctCjk && queryMatchesCjk) {
          mainLabel = name;
          subLabel = cjkAlias;
        }

        const textWrap = createTextEl('span', 'hakiaura-font-picker-option-text');
        textWrap.appendChild(createTextEl('span', 'hakiaura-font-picker-option-main', mainLabel));
        if (subLabel) {
          textWrap.appendChild(createTextEl('span', 'hakiaura-font-picker-option-sub', subLabel));
        }
        opt.appendChild(textWrap);

        if (item.weights.length > 0) {
          const weightText = item.weights.length <= 3
            ? item.weights.join('·')
            : t('settings.fonts.weightsCount', { count: item.weights.length });
          opt.appendChild(createTextEl('span', 'hakiaura-font-picker-option-weights', weightText));
        }

        opt.addEventListener('pointerdown', (ev) => {
          ev.preventDefault();
        });
        opt.addEventListener('click', (ev) => {
          ev.stopPropagation();
          choose(name);
        });
        menu.appendChild(opt);
      }
    };

    const open = (shouldFilter) => {
      if (isOpen) {
        filtering = Boolean(shouldFilter);
        renderList();
        positionMenu();
        return;
      }
      if (!getSystemFontsState()) requestSystemFonts(false);
      closeActiveFontPicker();
      clearPendingClose();
      menu.removeAttribute('data-hakiaura-closing');
      menu.removeAttribute('data-open');
      menu.style.pointerEvents = '';
      isOpen = true;
      filtering = Boolean(shouldFilter);
      if (menu.parentElement !== document.body) document.body.appendChild(menu);
      menu.hidden = false;
      wrap.classList.add('is-open');
      input.setAttribute('aria-expanded', 'true');
      instance = { close, refresh: renderList, isOpen: () => isOpen };
      activeFontPicker = instance;
      scrollHost = wrap.closest?.('.hakiaura-settings-body') || contentEl || null;
      document.addEventListener('pointerdown', onDocPointerDown, true);
      window.addEventListener('resize', schedulePosition, { passive: true });
      scrollHost?.addEventListener('scroll', schedulePosition, { passive: true });
      renderList();
      positionMenu();
      requestAnimationFrame(() => {
        if (isOpen) menu.setAttribute('data-open', '1');
      });
    };

    input.addEventListener('focus', () => open(false));
    input.addEventListener('input', () => {
      if (typeof onInput === 'function') onInput(input.value);
      if (!isOpen) open(true);
      else {
        filtering = true;
        renderList();
      }
    });
    input.addEventListener('change', () => {
      if (typeof onChange === 'function') onChange(input.value);
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && isOpen) {
        ev.preventDefault();
        ev.stopPropagation();
        close();
        return;
      }
      if (ev.key === 'ArrowDown' && !isOpen) {
        ev.preventDefault();
        open(false);
        return;
      }
      if (ev.key === 'Enter' && isOpen) {
        ev.preventDefault();
        const wanted = input.value.trim().toLowerCase();
        const exact = filteredFonts.find((item) =>
          item.family.toLowerCase() === wanted ||
          (item.cn && item.cn.toLowerCase() === wanted) ||
          (item.tw && item.tw.toLowerCase() === wanted),
        );
        if (exact) choose(exact.family);
        else if (filteredFonts.length > 0) choose(filteredFonts[0].family);
        else close();
      }
    });
    toggle.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (isOpen) {
        close();
      } else {
        input.focus();
        open(true);
      }
    });

    return { el: wrap, input, close };
  };

  const renderTypographyTab = (page) => {
    appendPageResetBar(page, resetTypographyPage);
    const snapshot = Hakiaura.getLocalConfig?.() || null;
    if (!snapshot || !isPlainObject(snapshot.typographyBase)) {
      const { card } = createSection(page, t('settings.section.typography'), {
        collapsible: false,
        icon: 'type',
      });
      card.classList.add('hakiaura-settings-font-editor');
      card.appendChild(createTextEl('div', 'hakiaura-settings-font-hint', t('settings.fonts.unavailable')));
      return;
    }
    const base = snapshot.typographyBase;
    if (!isPlainObject(typographyDraft)) {
      typographyDraft = isPlainObject(snapshot.typographyOverride)
        ? deepCloneJson(snapshot.typographyOverride)
        : {};
    }

    const baseEnabled = base.enabled !== false;
    const isTypographyEnabledNow = () => (
      Object.prototype.hasOwnProperty.call(typographyDraft, 'enabled')
        ? Boolean(typographyDraft.enabled)
        : baseEnabled
    );

    const overviewCard = createTextEl('div', 'hakiaura-settings-card hakiaura-settings-font-editor hakiaura-settings-font-overview');

    const hintText = t('settings.fonts.hint', { file: snapshot.typographyFile || '.config/typography.json' });
    overviewCard.appendChild(createTextEl('div', 'hakiaura-settings-font-hint', hintText));

    const statusRow = createTextEl('div', 'hakiaura-settings-font-status');
    fontStatusEl = createTextEl('span', 'hakiaura-settings-font-status-text');
    const refreshFontsBtn = createActionButton(t('settings.fonts.refresh'), 'refreshCw', 'hakiaura-settings-font-refresh-btn');
    refreshFontsBtn.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      requestSystemFonts(true);
    });
    statusRow.append(fontStatusEl, refreshFontsBtn);
    overviewCard.appendChild(statusRow);
    refreshFontStatus();

    if (typographyNotice) {
      const notice = createTextEl(
        'div',
        `hakiaura-settings-font-notice${typographyNotice.isError ? ' is-error' : ''}`,
        typographyNotice.text,
      );
      notice.setAttribute('role', typographyNotice.isError ? 'alert' : 'status');
      overviewCard.appendChild(notice);
    }

    // Live preview
    const previewBox = createTextEl('div', 'hakiaura-settings-font-preview');
    previewBox.appendChild(createTextEl('div', 'hakiaura-settings-font-preview-label', t('settings.fonts.preview')));
    const previewHeading = createTextEl(
      'div',
      'hakiaura-settings-font-preview-heading',
      t('settings.fonts.preview.heading'),
    );
    const previewProse = createTextEl(
      'div',
      'hakiaura-settings-font-preview-prose',
      t('settings.fonts.preview.prose'),
    );
    const previewCode = createTextEl(
      'div',
      'hakiaura-settings-font-preview-code',
      t('settings.fonts.preview.code'),
    );
    previewBox.append(previewHeading, previewProse, previewCode);
    overviewCard.appendChild(previewBox);

    const inheritedPickerPlaceholders = [];
    const weightRefreshers = [];

    const resolveDefaultFamilyForZone = (zonePath) => {
      const p = String(zonePath || '');
      if (
        p === 'global.code' ||
        p === 'conversation.inlineCode' ||
        p === 'conversation.codeBlock' ||
        p === 'overlays.editor' ||
        p === 'overlays.terminal' ||
        p === 'rightPane.gitTreeDiff'
      ) {
        return 'code';
      }
      if (p === 'home.eyebrow') return 'homeEyebrow';
      if (p === 'home.quote') return 'homeQuote';
      if (p === 'home.author') return 'homeAuthor';
      if (p === 'sidebar.sectionHeaders') return 'sidebarSection';
      if (p === 'sidebar.workspaceHeaders') return 'sidebarWorkspace';
      if (
        p === 'sidebar.conversationRows' ||
        p === 'sidebar.rowSubtext' ||
        p === 'sidebar.rowTime' ||
        p === 'sidebar.rowBadges'
      ) {
        return 'sidebarItem';
      }
      if (p === 'composer.statsMonitor') return 'stats';
      if (p === 'conversation.headings' || /^conversation\.h[1-4]$/.test(p)) return 'heading';
      if (
        p === 'conversation.prose' ||
        p === 'conversation.strong' ||
        p === 'conversation.blockquote' ||
        p === 'conversation.table' ||
        p === 'conversation.userBubble'
      ) {
        return 'prose';
      }
      return 'ui';
    };

    const resolveInstalledWeightsForRole = (families, familyKey) => {
      const localFonts = Hakiaura.localFonts;
      if (!localFonts?.resolveInstalledWeights) return [];
      const spec = resolveEffectiveFamilySpec(families, familyKey);
      return localFonts.resolveInstalledWeights([
        normalizeFontValue(spec.cjk),
        normalizeFontValue(spec.latin),
      ]);
    };

    refreshTypographyWeightsUi = () => {
      for (let i = 0; i < weightRefreshers.length; i += 1) {
        weightRefreshers[i]();
      }
    };

    const updatePreview = () => {
      const merged = mergeConfigObjects(base, typographyDraft || {});
      const families = isPlainObject(merged.families) ? merged.families : {};
      const zones = isPlainObject(merged.zones) ? merged.zones : {};
      const resolveStack = (familyKey) => {
        const spec = resolveEffectiveFamilySpec(families, familyKey);
        if (!isPlainObject(spec)) return 'sans-serif';
        const parts = [];
        const cjk = normalizeFontValue(spec.cjk);
        const latin = normalizeFontValue(spec.latin);
        const fallback = normalizeFontValue(spec.fallback);
        if (cjk) parts.push(cjk);
        if (latin && latin !== cjk) parts.push(latin);
        if (fallback) parts.push(fallback);
        else if (parts.length === 0) parts.push('sans-serif');
        return parts.join(', ');
      };
      const applyPreviewStyle = (el, familyKey, zonePath, defaults) => {
        const zone = getByDotPath(zones, zonePath);
        const cfg = isPlainObject(zone) ? zone : {};
        let resolvedFamily = familyKey;
        if (typeof cfg.family === 'string' && isPlainObject(families[cfg.family])) resolvedFamily = cfg.family;
        el.style.fontFamily = resolveStack(resolvedFamily);
        el.style.fontSize = normalizeZoneValue(cfg.size) || defaults.size;
        el.style.lineHeight = normalizeZoneValue(cfg.lineHeight) || defaults.lineHeight;
        el.style.fontWeight = normalizeZoneValue(cfg.weight) || defaults.weight;
        el.style.letterSpacing = normalizeZoneValue(cfg.letterSpacing) || 'normal';
      };
      applyPreviewStyle(previewHeading, 'heading', 'conversation.headings', {
        size: '20px', lineHeight: '1.45', weight: '600',
      });
      applyPreviewStyle(previewProse, 'prose', 'conversation.prose', {
        size: '14px', lineHeight: '1.8', weight: '400',
      });
      applyPreviewStyle(previewCode, 'code', 'conversation.codeBlock', {
        size: '13px', lineHeight: '1.6', weight: '400',
      });
      page.querySelectorAll('.hakiaura-settings-font-family-sample').forEach((sampleEl) => {
        const key = sampleEl.getAttribute('data-family-key');
        if (key) sampleEl.style.fontFamily = resolveStack(key);
      });
      for (const item of inheritedPickerPlaceholders) {
        const parentSpec = resolveEffectiveFamilySpec(families, item.parentKey);
        const inheritedVal = normalizeFontValue(parentSpec[item.field]);
        const parentLabel = t(`settings.fonts.family.${item.parentKey}`);
        item.input.placeholder = inheritedVal
          ? t('settings.fonts.inheritsPlaceholder', { parent: parentLabel, value: inheritedVal })
          : t('settings.fonts.inheritsPlaceholderEmpty', { parent: parentLabel });
      }
      previewBox.classList.toggle('is-disabled', merged.enabled === false);
      if (typeof refreshTypographyWeightsUi === 'function') refreshTypographyWeightsUi();
    };

    const saveTypographyDraft = () => {
      const pruned = pruneEmptyObjects(deepCloneJson(typographyDraft || {}));
      if (!Hakiaura.setTypographyOverride?.(pruned)) {
        setTypographyNotice(t('settings.fonts.bridgeUnavailable'), true);
      }
    };

    const enabledNow = isTypographyEnabledNow();
    const enabledRow = createRow(
      t('settings.fonts.enabled.title'),
      t('settings.fonts.enabled.desc'),
      createSwitch(enabledNow, t('settings.fonts.enabled.title'), (nextEnabled) => {
        if (nextEnabled === baseEnabled) delete typographyDraft.enabled;
        else typographyDraft.enabled = nextEnabled;
        updatePreview();
        saveTypographyDraft();
        renderActiveTab();
      }),
    );
    overviewCard.appendChild(enabledRow);
    page.appendChild(overviewCard);

    // Collapsible domain sections for each Font Role Group (Core / Left Sidebar / Home Hero)
    const roleGroupMetaEls = new Map();
    const isFamilyCustomized = (familyKey) => {
      const overrideFam = typographyDraft?.families?.[familyKey];
      return isPlainObject(overrideFam) && Object.keys(overrideFam).length > 0;
    };
    const refreshRoleGroupCount = (roleGroup) => {
      const el = roleGroupMetaEls.get(roleGroup.id);
      if (!el) return;
      let customizedCount = 0;
      for (const key of roleGroup.keys) {
        if (isFamilyCustomized(key)) customizedCount += 1;
      }
      el.hidden = false;
      el.textContent = customizedCount > 0
        ? t('settings.fonts.fgroup.customized', { count: customizedCount, total: roleGroup.keys.length })
        : t('settings.fonts.fgroup.count', { count: roleGroup.keys.length });
      el.classList.toggle('is-active', customizedCount > 0);
    };

    for (const roleGroup of FONT_FAMILY_GROUPS) {
      const { card: roleCard, metaEl: roleMetaEl } = createSection(page, t(roleGroup.labelKey), {
        key: `typography:roles:${roleGroup.id}`,
        icon: roleGroup.icon,
        summaryMeta: '',
      });
      roleCard.classList.add('hakiaura-settings-font-editor');
      if (roleMetaEl) roleGroupMetaEls.set(roleGroup.id, roleMetaEl);

      const familiesWrap = createTextEl('div', 'hakiaura-settings-font-families');
      for (const familyKey of roleGroup.keys) {
        const baseFam = isPlainObject(base.families?.[familyKey]) ? base.families[familyKey] : {};
        const inheritsFrom = typeof baseFam.inherits === 'string' && baseFam.inherits.trim() ? baseFam.inherits.trim() : '';

        const famCard = createTextEl('div', 'hakiaura-settings-font-family-card');
        famCard.setAttribute('data-search-key', familyKey);

        const famHead = createTextEl('div', 'hakiaura-settings-font-family-head');
        famHead.appendChild(createTextEl('div', 'hakiaura-settings-font-family-title', t(`settings.fonts.family.${familyKey}`)));

        const famBadges = createTextEl('div', 'hakiaura-settings-font-family-badges');
        let statusBadge = null;
        if (inheritsFrom) {
          statusBadge = createTextEl('span', 'hakiaura-settings-font-inherit-badge', '');
          famBadges.appendChild(statusBadge);
        }
        const resetRoleBtn = createTextEl('button', 'hakiaura-settings-font-role-reset', t('settings.fonts.resetRole'));
        resetRoleBtn.type = 'button';
        famBadges.appendChild(resetRoleBtn);
        famHead.appendChild(famBadges);
        famCard.appendChild(famHead);

        const familySample = createTextEl('div', 'hakiaura-settings-font-family-sample', t('settings.fonts.sample'));
        familySample.setAttribute('data-family-key', familyKey);
        famCard.appendChild(familySample);

        const refreshFamilyCardState = () => {
          const customized = isFamilyCustomized(familyKey);
          famCard.classList.toggle('is-customized', customized);
          resetRoleBtn.hidden = !customized;
          if (statusBadge && inheritsFrom) {
            statusBadge.textContent = customized
              ? t('settings.fonts.customizedBadge')
              : t('settings.fonts.inheritsBadge', { parent: t(`settings.fonts.family.${inheritsFrom}`) });
            statusBadge.classList.toggle('is-active', customized);
          }
          refreshRoleGroupCount(roleGroup);
        };

        const fieldPickers = [];
        for (const [field, labelKey, weightKey] of [
          ['latin', 'settings.fonts.latin', 'latinWeights'],
          ['cjk', 'settings.fonts.cjk', 'cjkWeights'],
        ]) {
          const overrideFam = typographyDraft?.families?.[familyKey];
          const overrideHasField =
            isPlainObject(overrideFam) && Object.prototype.hasOwnProperty.call(overrideFam, field);
          const displayValue = normalizeFontValue(overrideHasField ? overrideFam[field] : baseFam[field]);

          const row = createTextEl('div', `hakiaura-settings-font-field${overrideHasField ? ' is-overridden' : ''}`);
          row.appendChild(createTextEl('span', 'hakiaura-settings-font-field-label', t(labelKey)));

          const handleChange = (rawText, commit) => {
            const nextVal = parseFontInput(rawText);
            const baseWeights = baseFam[weightKey];
            const hasBaseWeights = isPlainObject(baseWeights) && Object.keys(baseWeights).length > 0;
            const equalsBase = normalizeFontValue(nextVal) === normalizeFontValue(baseFam[field]);
            const draftFams = ensureObj(typographyDraft, 'families');
            const draftFam = ensureObj(draftFams, familyKey);
            if (equalsBase) {
              delete draftFam[field];
              if (hasBaseWeights && draftFam[weightKey] === null) delete draftFam[weightKey];
            } else {
              draftFam[field] = nextVal;
              if (hasBaseWeights) draftFam[weightKey] = null;
            }
            if (Object.keys(draftFam).length === 0) delete draftFams[familyKey];
            if (Object.keys(draftFams).length === 0) delete typographyDraft.families;
            const currentFam = typographyDraft?.families?.[familyKey];
            row.classList.toggle(
              'is-overridden',
              isPlainObject(currentFam) && Object.prototype.hasOwnProperty.call(currentFam, field),
            );
            refreshFamilyCardState();
            updatePreview();
            if (commit) saveTypographyDraft();
          };

          const picker = createFontPicker({
            value: displayValue,
            onInput: (rawText) => handleChange(rawText, false),
            onChange: (rawText) => handleChange(rawText, true),
          });
          if (inheritsFrom) {
            inheritedPickerPlaceholders.push({ input: picker.input, parentKey: inheritsFrom, field });
          }
          fieldPickers.push({ picker, row, field });
          row.appendChild(picker.el);
          famCard.appendChild(row);
        }

        const weightsHintEl = createTextEl('div', 'hakiaura-settings-font-weights-hint');
        weightsHintEl.hidden = true;
        famCard.appendChild(weightsHintEl);
        weightRefreshers.push(() => {
          const merged = mergeConfigObjects(base, typographyDraft || {});
          const families = isPlainObject(merged.families) ? merged.families : {};
          const weights = resolveInstalledWeightsForRole(families, familyKey);
          if (weights.length > 0) {
            weightsHintEl.textContent = t('settings.fonts.installedWeights', { weights: weights.join(' · ') });
            weightsHintEl.hidden = false;
          } else {
            weightsHintEl.textContent = '';
            weightsHintEl.hidden = true;
          }
        });

        const cleanupFamilyOverride = () => {
          const draftFams = typographyDraft.families;
          if (isPlainObject(draftFams) && isPlainObject(draftFams[familyKey]) && Object.keys(draftFams[familyKey]).length === 0) {
            delete draftFams[familyKey];
          }
          if (isPlainObject(typographyDraft.families) && Object.keys(typographyDraft.families).length === 0) {
            delete typographyDraft.families;
          }
        };

        const ensureDraftFamily = () => {
          const draftFams = ensureObj(typographyDraft, 'families');
          return ensureObj(draftFams, familyKey);
        };

        const getFamilyRawValue = (field) => {
          const overrideFam = typographyDraft?.families?.[familyKey];
          if (isPlainObject(overrideFam) && Object.prototype.hasOwnProperty.call(overrideFam, field)) {
            return overrideFam[field];
          }
          return baseFam[field];
        };

        const applyFamilyScalar = (field, rawValue, commit) => {
          const trimmed = String(rawValue ?? '').trim();
          const baseText = normalizeZoneValue(baseFam[field]);
          const draftFam = ensureDraftFamily();
          if (trimmed === '') {
            if (baseText === '') delete draftFam[field];
            else draftFam[field] = null;
          } else if (trimmed === baseText) {
            delete draftFam[field];
          } else {
            draftFam[field] = trimmed;
          }
          cleanupFamilyOverride();
          refreshFamilyCardState();
          updatePreview();
          if (commit) saveTypographyDraft();
        };

        const canonicalMap = (value) => {
          if (!isPlainObject(value)) return '';
          const sorted = {};
          for (const key of Object.keys(value).sort()) {
            const entry = value[key];
            sorted[key] = Array.isArray(entry) ? entry.map((item) => String(item ?? '').trim()).filter(Boolean) : String(entry ?? '').trim();
          }
          return JSON.stringify(sorted);
        };

        const applyFamilyWeightMap = (field, rawText, commit) => {
          if (!commit) return;
          const trimmed = String(rawText ?? '').trim();
          const draftFam = ensureDraftFamily();
          if (trimmed === '') {
            if (isPlainObject(baseFam[field]) && Object.keys(baseFam[field]).length > 0) draftFam[field] = null;
            else delete draftFam[field];
            cleanupFamilyOverride();
            refreshFamilyCardState();
            updatePreview();
            saveTypographyDraft();
            return;
          }
          let parsed;
          try {
            parsed = JSON.parse(trimmed);
          } catch {
            setTypographyNotice(t('settings.fonts.invalidJson'), true);
            return;
          }
          const validMap =
            isPlainObject(parsed) &&
            Object.values(parsed).every(
              (value) => typeof value === 'string' || Array.isArray(value),
            );
          if (!validMap) {
            setTypographyNotice(t('settings.fonts.invalidJson'), true);
            return;
          }
          if (canonicalMap(parsed) === canonicalMap(baseFam[field])) delete draftFam[field];
          else draftFam[field] = parsed;
          cleanupFamilyOverride();
          refreshFamilyCardState();
          updatePreview();
          saveTypographyDraft();
        };

        const advancedDetails = document.createElement('details');
        advancedDetails.className = 'hakiaura-settings-font-family-advanced';
        bindDisclosureState(advancedDetails, `fontRoleAdv:${familyKey}`, false);
        const advancedSummary = document.createElement('summary');
        advancedSummary.textContent = t('settings.fonts.advanced');
        advancedDetails.appendChild(advancedSummary);
        const advGrid = createTextEl('div', 'hakiaura-settings-font-advanced-grid');

        const advControls = [];
        for (const advDef of [
          { field: 'fallback', labelKey: 'settings.fonts.adv.fallback', placeholder: 'sans-serif' },
          { field: 'cjkScale', labelKey: 'settings.fonts.adv.cjkScale', placeholder: '95%' },
          { field: 'cjkAscent', labelKey: 'settings.fonts.adv.cjkAscent', placeholder: '92%' },
          { field: 'cjkDescent', labelKey: 'settings.fonts.adv.cjkDescent', placeholder: '22%' },
          { field: 'cjkLineGap', labelKey: 'settings.fonts.adv.cjkLineGap', placeholder: '0%' },
        ]) {
          const advField = createTextEl('label', 'hakiaura-settings-font-field');
          advField.appendChild(createTextEl('span', 'hakiaura-settings-font-field-label', t(advDef.labelKey)));
          const advInput = document.createElement('input');
          advInput.type = 'text';
          advInput.className = 'hakiaura-settings-input';
          const rawAdv = getFamilyRawValue(advDef.field);
          advInput.value = normalizeZoneValue(rawAdv);
          advInput.placeholder = advDef.placeholder;
          advInput.spellcheck = false;
          advInput.autocomplete = 'off';
          advField.appendChild(advInput);
          advInput.addEventListener('input', () => applyFamilyScalar(advDef.field, advInput.value, false));
          advInput.addEventListener('change', () => applyFamilyScalar(advDef.field, advInput.value, true));
          advControls.push({ input: advInput, field: advDef.field, isMap: false });
          advGrid.appendChild(advField);
        }

        for (const mapDef of [
          { field: 'latinWeights', labelKey: 'settings.fonts.adv.latinWeights' },
          { field: 'cjkWeights', labelKey: 'settings.fonts.adv.cjkWeights' },
        ]) {
          const mapField = createTextEl('label', 'hakiaura-settings-font-field hakiaura-settings-font-map-field');
          mapField.appendChild(createTextEl('span', 'hakiaura-settings-font-field-label', t(mapDef.labelKey)));
          const textarea = document.createElement('textarea');
          textarea.className = 'hakiaura-settings-textarea';
          textarea.rows = 3;
          textarea.spellcheck = false;
          const rawMap = getFamilyRawValue(mapDef.field);
          textarea.value = isPlainObject(rawMap) && Object.keys(rawMap).length > 0 ? JSON.stringify(rawMap, null, 2) : '';
          textarea.placeholder = '{ "400": ["Inter"] }';
          mapField.appendChild(textarea);
          textarea.addEventListener('change', () => applyFamilyWeightMap(mapDef.field, textarea.value, true));
          advControls.push({ input: textarea, field: mapDef.field, isMap: true });
          advGrid.appendChild(mapField);
        }

        resetRoleBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (isPlainObject(typographyDraft?.families)) {
            delete typographyDraft.families[familyKey];
            if (Object.keys(typographyDraft.families).length === 0) delete typographyDraft.families;
          }
          for (const item of fieldPickers) {
            item.picker.input.value = normalizeFontValue(baseFam[item.field]);
            item.row.classList.remove('is-overridden');
          }
          for (const item of advControls) {
            if (item.isMap) {
              const rawMap = baseFam[item.field];
              item.input.value = isPlainObject(rawMap) && Object.keys(rawMap).length > 0 ? JSON.stringify(rawMap, null, 2) : '';
            } else {
              item.input.value = normalizeZoneValue(baseFam[item.field]);
            }
          }
          refreshFamilyCardState();
          updatePreview();
          saveTypographyDraft();
        });

        advancedDetails.appendChild(advGrid);
        famCard.appendChild(advancedDetails);
        refreshFamilyCardState();
        familiesWrap.appendChild(famCard);
      }
      refreshRoleGroupCount(roleGroup);
      roleCard.appendChild(familiesWrap);
    }

    // Collapsible Regional Fine-Tuning section (8 region groups inside)
    const { card: zonesCard, metaEl: totalZonesCountEl } = createSection(page, t('settings.fonts.zone.title'), {
      key: 'typography:zones',
      icon: 'slidersHorizontal',
      summaryMeta: '',
    });
    zonesCard.classList.add('hakiaura-settings-font-editor', 'hakiaura-settings-font-zones-card');
    zonesCard.appendChild(
      createTextEl('div', 'hakiaura-settings-font-zone-intro', t('settings.fonts.zone.inheritHint')),
    );

    const groupCountEls = new Map();
    const countGroupOverrides = (group) => {
      let count = 0;
      for (const zoneDef of group.zones) {
        const overrideZone = getByDotPath(typographyDraft, `zones.${zoneDef.path}`);
        if (isPlainObject(overrideZone) && Object.keys(overrideZone).length > 0) count += 1;
      }
      return count;
    };
    const refreshTotalZonesCount = () => {
      if (!totalZonesCountEl) return;
      let total = 0;
      for (const group of FONT_ZONE_GROUPS) total += countGroupOverrides(group);
      totalZonesCountEl.hidden = false;
      totalZonesCountEl.textContent = total > 0
        ? t('settings.fonts.zone.groupOverrides', { count: total })
        : t('settings.fonts.zone.groupEmpty');
      totalZonesCountEl.classList.toggle('is-active', total > 0);
    };
    const refreshGroupCount = (group) => {
      const el = groupCountEls.get(group.id);
      if (!el) return;
      const count = countGroupOverrides(group);
      el.textContent = count > 0
        ? t('settings.fonts.zone.groupOverrides', { count })
        : t('settings.fonts.zone.groupEmpty');
      el.classList.toggle('is-active', count > 0);
      refreshTotalZonesCount();
    };

    for (const group of FONT_ZONE_GROUPS) {
      const groupEl = document.createElement('details');
      groupEl.className = 'hakiaura-settings-font-zone-group';
      groupEl.dataset.zoneGroup = group.id;
      bindDisclosureState(groupEl, `fontZoneGroup:${group.id}`, false);
      const groupSummary = document.createElement('summary');
      groupSummary.className = 'hakiaura-settings-font-zone-group-summary';
      const titleSpan = createTextEl('span', 'hakiaura-settings-font-zone-group-title');
      titleSpan.append(
        createIconEl('chevronRight', 'hakiaura-settings-font-zone-chevron'),
        createTextEl('span', '', t(group.labelKey)),
      );
      groupSummary.appendChild(titleSpan);
      const countEl = createTextEl('span', 'hakiaura-settings-font-zone-group-count', '');
      groupSummary.appendChild(countEl);
      groupCountEls.set(group.id, countEl);
      groupEl.appendChild(groupSummary);

      const groupBody = createTextEl('div', 'hakiaura-settings-font-zone-group-body');
      for (const zoneDef of group.zones) {
        const [groupKey, zoneName] = zoneDef.path.split('.');
        const baseZone = isPlainObject(getByDotPath(base.zones, zoneDef.path))
          ? getByDotPath(base.zones, zoneDef.path)
          : {};
        const zoneRow = document.createElement('details');
        zoneRow.className = 'hakiaura-settings-font-zone';
        zoneRow.setAttribute('data-search-key', zoneDef.path);
        bindDisclosureState(zoneRow, `fontZone:${zoneDef.path}`, false);
        const summary = document.createElement('summary');
        summary.className = 'hakiaura-settings-font-zone-summary';
        summary.appendChild(createTextEl('span', 'hakiaura-settings-font-zone-title', t(zoneDef.labelKey)));
        const zoneMeta = createTextEl('span', 'hakiaura-settings-font-zone-meta', '');
        summary.appendChild(zoneMeta);
        zoneRow.appendChild(summary);

        const fieldsRow = createTextEl('div', 'hakiaura-settings-font-zone-fields');
        const zoneActions = createTextEl('div', 'hakiaura-settings-font-zone-actions');
        const resetZoneBtn = createTextEl('button', 'hakiaura-settings-action-btn hakiaura-settings-font-zone-reset', t('settings.fonts.zone.resetRow'));
        resetZoneBtn.type = 'button';

        const getOverrideZone = () => {
          const raw = getByDotPath(typographyDraft, `zones.${zoneDef.path}`);
          return isPlainObject(raw) ? raw : {};
        };
        const refreshZoneMeta = () => {
          const overrideZone = getOverrideZone();
          const count = Object.keys(overrideZone).length;
          zoneRow.classList.toggle('is-overridden', count > 0);
          zoneMeta.textContent = count > 0
            ? t('settings.fonts.zone.overriddenCount', { count })
            : t('settings.fonts.zone.inherited');
          resetZoneBtn.disabled = count === 0;
          refreshGroupCount(group);
        };

        const zoneControls = [];
        let refreshZoneWeight = null;
        for (const fieldDef of FONT_ZONE_FIELDS) {
          const overrideZoneInit = getOverrideZone();
          const hasOverrideField = Object.prototype.hasOwnProperty.call(overrideZoneInit, fieldDef.key);
          const baseValue = baseZone[fieldDef.key];
          const displayValue = hasOverrideField ? overrideZoneInit[fieldDef.key] : baseValue;
          const fieldWrap = createTextEl(
            'label',
            `hakiaura-settings-font-zone-field${hasOverrideField ? ' is-overridden' : ''}`,
          );
          fieldWrap.appendChild(createTextEl('span', 'hakiaura-settings-font-field-label', t(fieldDef.labelKey)));

          let control;
          let weightWarnEl = null;
          if (fieldDef.kind === 'family') {
            control = document.createElement('select');
            control.className = 'hakiaura-settings-select';
            const optionValues = FONT_FAMILY_KEYS.slice();
            const current = normalizeZoneValue(displayValue);
            if (current && !optionValues.includes(current)) optionValues.push(current);
            const emptyOpt = document.createElement('option');
            emptyOpt.value = '';
            emptyOpt.textContent = t('settings.fonts.zone.none');
            control.appendChild(emptyOpt);
            for (const key of optionValues) {
              const opt = document.createElement('option');
              opt.value = key;
              opt.textContent = t(`settings.fonts.family.${key}`);
              control.appendChild(opt);
            }
            control.value = current;
          } else if (fieldDef.kind === 'weight') {
            control = document.createElement('select');
            control.className = 'hakiaura-settings-select';
            const optionValues = STANDARD_FONT_WEIGHTS.slice();
            const current = normalizeZoneValue(displayValue);
            if (current && !optionValues.includes(current)) optionValues.push(current);
            const emptyOpt = document.createElement('option');
            emptyOpt.value = '';
            emptyOpt.textContent = t('settings.fonts.zone.none');
            control.appendChild(emptyOpt);
            const weightOptEls = [];
            for (const w of optionValues) {
              const opt = document.createElement('option');
              opt.value = w;
              opt.textContent = w;
              control.appendChild(opt);
              weightOptEls.push({ opt, value: w, isStandard: STANDARD_FONT_WEIGHTS.includes(w) });
            }
            control.value = current;
            weightWarnEl = createTextEl('div', 'hakiaura-settings-font-weight-warn');
            weightWarnEl.hidden = true;
            refreshZoneWeight = () => {
              const merged = mergeConfigObjects(base, typographyDraft || {});
              const families = isPlainObject(merged.families) ? merged.families : {};
              const mergedZone = isPlainObject(getByDotPath(merged.zones, zoneDef.path))
                ? getByDotPath(merged.zones, zoneDef.path)
                : {};
              const explicitFam = typeof mergedZone.family === 'string' && isPlainObject(families[mergedZone.family])
                ? mergedZone.family
                : '';
              const roleKey = explicitFam || resolveDefaultFamilyForZone(zoneDef.path);
              const knownWeights = resolveInstalledWeightsForRole(families, roleKey);
              const knownSet = new Set(knownWeights.map(String));
              for (const item of weightOptEls) {
                if (item.isStandard && knownWeights.length > 0 && !knownSet.has(item.value)) {
                  item.opt.textContent = t('settings.fonts.weightSyntheticOption', { weight: item.value });
                } else {
                  item.opt.textContent = item.value;
                }
              }
              const activeWeightStr = String(control.value || normalizeZoneValue(baseValue) || '').trim();
              const activeWeightNum = Number(activeWeightStr);
              if (
                knownWeights.length > 0 &&
                activeWeightStr !== '' &&
                Number.isFinite(activeWeightNum) &&
                activeWeightNum >= 100 &&
                activeWeightNum <= 900 &&
                !knownSet.has(String(Math.round(activeWeightNum)))
              ) {
                weightWarnEl.textContent = t('settings.fonts.weightSyntheticWarn', { weight: activeWeightStr });
                weightWarnEl.hidden = false;
              } else {
                weightWarnEl.textContent = '';
                weightWarnEl.hidden = true;
              }
            };
            weightRefreshers.push(refreshZoneWeight);
          } else {
            control = document.createElement('input');
            control.type = 'text';
            control.className = 'hakiaura-settings-input';
            control.value = normalizeZoneValue(displayValue);
            control.placeholder = normalizeZoneValue(baseValue) || fieldDef.placeholder || '';
            control.spellcheck = false;
            control.autocomplete = 'off';
          }
          zoneControls.push({ control, baseValue });
          fieldWrap.appendChild(control);
          if (weightWarnEl) fieldWrap.appendChild(weightWarnEl);
          fieldsRow.appendChild(fieldWrap);

          const handleZoneChange = (commit) => {
            const draftZones = ensureObj(typographyDraft, 'zones');
            const draftGroup = ensureObj(draftZones, groupKey);
            const draftZone = ensureObj(draftGroup, zoneName);
            const nextText = String(control.value ?? '').trim();
            if (nextText === '') {
              if (normalizeZoneValue(baseValue) === '') delete draftZone[fieldDef.key];
              else draftZone[fieldDef.key] = null;
            } else if (nextText === normalizeZoneValue(baseValue)) {
              delete draftZone[fieldDef.key];
            } else {
              draftZone[fieldDef.key] = nextText;
            }
            if (Object.keys(draftZone).length === 0) delete draftGroup[zoneName];
            if (Object.keys(draftGroup).length === 0) delete draftZones[groupKey];
            if (Object.keys(draftZones).length === 0) delete typographyDraft.zones;
            fieldWrap.classList.toggle(
              'is-overridden',
              Object.prototype.hasOwnProperty.call(getOverrideZone(), fieldDef.key),
            );
            refreshZoneMeta();
            if (typeof refreshZoneWeight === 'function') refreshZoneWeight();
            updatePreview();
            if (commit) saveTypographyDraft();
          };
          control.addEventListener('input', () => handleZoneChange(false));
          control.addEventListener('change', () => handleZoneChange(true));
        }
        zoneRow.appendChild(fieldsRow);

        resetZoneBtn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (isPlainObject(typographyDraft?.zones?.[groupKey])) {
            delete typographyDraft.zones[groupKey][zoneName];
            if (Object.keys(typographyDraft.zones[groupKey]).length === 0) delete typographyDraft.zones[groupKey];
            if (Object.keys(typographyDraft.zones).length === 0) delete typographyDraft.zones;
          }
          for (const item of zoneControls) {
            item.control.value = normalizeZoneValue(item.baseValue);
          }
          for (const fieldWrap of fieldsRow.querySelectorAll('.hakiaura-settings-font-zone-field')) {
            fieldWrap.classList.remove('is-overridden');
          }
          refreshZoneMeta();
          updatePreview();
          saveTypographyDraft();
        });
        zoneActions.appendChild(resetZoneBtn);
        zoneRow.appendChild(zoneActions);
        refreshZoneMeta();
        groupBody.appendChild(zoneRow);
      }
      groupEl.appendChild(groupBody);
      zonesCard.appendChild(groupEl);
    }
    refreshTotalZonesCount();

    // Footer file hint & reset button
    const resetCard = createTextEl('div', 'hakiaura-settings-card hakiaura-settings-font-reset-card');
    const resetRow = createTextEl('div', 'hakiaura-settings-font-reset-row');
    const resetHint = createTextEl(
      'span',
      'hakiaura-settings-font-reset-hint',
      t('settings.fonts.file', { file: snapshot.typographyFile || '.config/typography.json' }),
    );
    const resetBtn = createActionButton(t('settings.fonts.reset'), 'rotateCcw');
    resetBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      resetTypographyPage();
    });
    resetRow.append(resetHint, resetBtn);
    resetCard.appendChild(resetRow);
    page.appendChild(resetCard);
    updatePreview();
  };

  const renderInterfaceSection = (page) => {
    const { card } = createSection(page, t('settings.section.interface'), {
      key: 'appearance:interface',
      icon: 'panelLeft',
      summaryMeta: t('settings.section.meta.itemsCount', { count: 1 }),
    });
    const rowPeek = createTextEl('div', 'hakiaura-settings-row');
    const rowPeekTxt = createTextEl('div', 'hakiaura-settings-row-text');
    setRowCopy(rowPeekTxt, t('settings.resetPeek.title'), t('settings.resetPeek.desc'));
    const resetPeekBtn = createActionButton(t('settings.resetPeek.button'), 'rotateCcw');
    const resetPeekLabel = resetPeekBtn.querySelector('.hakiaura-settings-btn-label');
    resetPeekBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      try {
        localStorage.removeItem('hakiaura:peek-width');
        document.documentElement.style.removeProperty('--hakiaura-sidebar-peek-width-override');
      } catch {}
      if (resetPeekLabel) resetPeekLabel.textContent = t('settings.resetPeek.done');
      setTimeout(() => {
        if (resetPeekBtn.isConnected && resetPeekLabel) resetPeekLabel.textContent = t('settings.resetPeek.button');
      }, 1200);
    });
    rowPeek.append(rowPeekTxt, resetPeekBtn);
    card.appendChild(rowPeek);
  };

  const renderAppearanceTab = (page) => {
    appendPageResetBar(page, resetAppearancePage);
    renderThemesSection(page);
    renderLanguageSection(page);
    renderInterfaceSection(page);
  };

  // ---------------------------------------------------------------------------
  // Tab: Identity (avatars + mascot)
  // ---------------------------------------------------------------------------

  const readFileAsBase64 = (file) =>
    new Promise((resolvePromise, rejectPromise) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        resolvePromise(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => rejectPromise(reader.error || new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });

  const renderAvatarsSection = (page) => {
    const snapshot = Hakiaura.getLocalConfig?.() || null;
    const overridePaths = snapshot?.avatarOverridePaths || {};
    const effectiveAvatars = globalThis.__hakiauraAvatars || {};
    const slots = Array.isArray(snapshot?.avatarSlots) && snapshot.avatarSlots.length > 0
      ? snapshot.avatarSlots
      : AVATAR_SLOT_ORDER;
    const overrideCount = slots.filter((s) => Object.prototype.hasOwnProperty.call(overridePaths, s)).length;
    const { card } = createSection(page, t('settings.avatars.section'), {
      key: 'identity:avatars',
      icon: 'circleUser',
      summaryMeta: overrideCount > 0
        ? t('settings.section.meta.customCount', { count: overrideCount })
        : t('settings.section.meta.slotsCount', { count: slots.length }),
      summaryActive: overrideCount > 0,
    });

    card.appendChild(createTextEl('div', 'hakiaura-settings-avatar-hint', t('settings.avatars.hint')));
    if (avatarNotice) {
      const notice = createTextEl(
        'div',
        `hakiaura-settings-avatar-notice${avatarNotice.isError ? ' is-error' : ''}`,
        avatarNotice.text,
      );
      notice.setAttribute('role', avatarNotice.isError ? 'alert' : 'status');
      card.appendChild(notice);
    }

    const grid = createTextEl('div', 'hakiaura-settings-avatar-grid');
    for (const slot of slots) {
      const hasOverride = Object.prototype.hasOwnProperty.call(overridePaths, slot);
      const isHidden = hasOverride && overridePaths[slot] === null;
      const src = isHidden ? '' : effectiveAvatars[slot] || '';
      const label = slotLabel(slot);

      const cardEl = createTextEl('div', 'hakiaura-settings-avatar-card');
      cardEl.setAttribute('data-avatar-slot', slot);

      const preview = createTextEl('div', 'hakiaura-settings-avatar-preview');
      if (src) {
        const img = document.createElement('img');
        img.src = src;
        img.alt = label;
        img.draggable = false;
        preview.appendChild(img);
      } else {
        preview.appendChild(createTextEl('span', 'hakiaura-settings-avatar-empty', isHidden ? t('settings.avatars.hidden') : '—'));
      }

      const meta = createTextEl('div', 'hakiaura-settings-avatar-meta');
      meta.append(
        createTextEl('div', 'hakiaura-settings-avatar-name', label),
        createTextEl(
          'div',
          'hakiaura-settings-avatar-source',
          isHidden
            ? t('settings.avatars.source.hidden')
            : hasOverride
              ? t('settings.avatars.source.local')
              : src
                ? t('settings.avatars.source.default')
                : t('settings.avatars.source.none'),
        ),
      );

      const actions = createTextEl('div', 'hakiaura-settings-avatar-actions');
      const fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.accept = 'image/webp,image/png,image/jpeg,image/gif,image/svg+xml,.webp,.png,.jpg,.jpeg,.gif,.svg';
      fileInput.hidden = true;

      const uploadBtn = createTextEl('button', 'hakiaura-settings-avatar-btn', t('settings.avatars.action.upload'));
      uploadBtn.type = 'button';
      uploadBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        fileInput.click();
      });

      const resetBtn = createTextEl('button', 'hakiaura-settings-avatar-btn', t('settings.avatars.action.reset'));
      resetBtn.type = 'button';
      resetBtn.disabled = !hasOverride;
      resetBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        avatarPendingSlot = slot;
        if (!Hakiaura.setAvatarSlot(slot, 'reset')) {
          avatarPendingSlot = '';
          setAvatarNotice(t('settings.avatars.bridgeUnavailable'), true);
        }
      });

      const hideBtn = createTextEl('button', 'hakiaura-settings-avatar-btn', t('settings.avatars.action.hide'));
      hideBtn.type = 'button';
      hideBtn.disabled = isHidden;
      hideBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        avatarPendingSlot = slot;
        if (!Hakiaura.setAvatarSlot(slot, 'hide')) {
          avatarPendingSlot = '';
          setAvatarNotice(t('settings.avatars.bridgeUnavailable'), true);
        }
      });

      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file) return;
        if (file.size > 1536 * 1024) {
          setAvatarNotice(t('settings.avatars.tooLarge'), true);
          return;
        }
        try {
          const dataBase64 = await readFileAsBase64(file);
          avatarPendingSlot = slot;
          if (!Hakiaura.uploadAvatar(slot, { fileName: file.name, dataBase64 })) {
            avatarPendingSlot = '';
            setAvatarNotice(t('settings.avatars.bridgeUnavailable'), true);
          }
        } catch (err) {
          avatarPendingSlot = '';
          setAvatarNotice(t('settings.avatars.updateFailed', { error: err?.message || String(err) }), true);
        }
      });

      actions.append(uploadBtn, resetBtn, hideBtn);
      cardEl.append(preview, meta, actions, fileInput);
      grid.appendChild(cardEl);
    }
    card.appendChild(grid);
  };

  const renderMascotSection = (page) => {
    const mascotApi = Hakiaura.mascot;
    const mascotState = mascotApi?.getState?.();
    if (!mascotApi || !mascotState) return;
    const mascotSkins = mascotApi?.listSkins?.() || [];
    const LEGACY_MASCOT_CHAR = { hakimi: 'gemini', xiaoyu: 'deepseek' };
    const resolveMascotMeta = (s) => {
      if (!s) return null;
      const m = String(s.id || '').match(/^([a-z0-9_-]+?)(-sit)?-pixel$/i);
      const rawChar = (s.character || (m ? m[1] : '') || '').toLowerCase();
      const character = LEGACY_MASCOT_CHAR[rawChar] || rawChar || null;
      const pose = (s.pose || (m ? (m[2] ? 'full' : 'half') : '') || '').toLowerCase() || null;
      return { character, pose };
    };
    let mascotSummary = '';
    if (mascotState.hidden) {
      mascotSummary = t('settings.section.meta.hidden');
    } else {
      const activeSkin = mascotSkins.find((s) => s.id === mascotState.skin);
      const activeMeta = resolveMascotMeta(activeSkin || { id: mascotState.skin });
      if (activeMeta?.character && activeMeta?.pose) {
        const charLabel = trOr(`mascot.character.${activeMeta.character}.label`, activeMeta.character);
        const poseLbl = trOr(`mascot.pose.${activeMeta.pose}.label`, activeMeta.pose);
        mascotSummary = `${charLabel} · ${poseLbl}`;
      } else {
        mascotSummary = activeSkin?.label || String(mascotState.skin || '');
      }
    }
    const { card } = createSection(page, t('settings.mascot.section'), {
      key: 'identity:mascot',
      icon: 'cat',
      summaryMeta: mascotSummary,
    });

    card.appendChild(createRow(
      t('settings.mascot.show.title'),
      t('settings.mascot.show.desc'),
      createSwitch(!mascotState.hidden, t('settings.mascot.show.title'), (nextVisible) => {
        mascotApi.setHidden(!nextVisible);
        renderActiveTab();
      }),
    ));

    if (mascotSkins.length > 0) {
      const charMap = new Map();
      let allStructured = true;
      for (const s of mascotSkins) {
        const meta = resolveMascotMeta(s);
        if (!meta?.character || !meta?.pose) {
          allStructured = false;
          break;
        }
        if (!charMap.has(meta.character)) charMap.set(meta.character, new Map());
        charMap.get(meta.character).set(meta.pose, s);
      }

      if (allStructured && charMap.size >= 2) {
        const activeSkinObj = mascotSkins.find((s) => s.id === mascotState.skin);
        const curMeta = resolveMascotMeta(activeSkinObj || { id: mascotState.skin });
        const curChar = curMeta?.character && charMap.has(curMeta.character)
          ? curMeta.character
          : [...charMap.keys()][0];
        const curPose = curMeta?.pose || 'half';

        const charOptions = [...charMap.keys()].map((cid) => ({
          id: cid,
          label: trOr(`mascot.character.${cid}.label`, cid),
        }));
        const charSeg = createSegmented(charOptions, curChar, (nextChar) => {
          const poses = charMap.get(nextChar);
          const target = poses?.get(curPose) || poses?.get('half') || [...(poses?.values() || [])][0];
          if (target) {
            mascotApi.setSkin(target.id);
            renderActiveTab();
          }
        });
        const charRow = createRow(
          t('settings.mascot.character.title'),
          t('settings.mascot.character.desc'),
          charSeg,
        );
        charRow.setAttribute('data-search-key', charOptions.map((o) => `${o.id} ${o.label}`).join(' '));
        card.appendChild(charRow);

        const curPoses = charMap.get(curChar);
        const poseOptions = curPoses
          ? [...curPoses.keys()].map((pid) => ({
            id: pid,
            label: trOr(`mascot.pose.${pid}.label`, pid),
          }))
          : [];
        if (poseOptions.length > 1) {
          const poseSeg = createSegmented(poseOptions, curPose, (nextPose) => {
            const target = curPoses?.get(nextPose);
            if (target) {
              mascotApi.setSkin(target.id);
              renderActiveTab();
            }
          });
          card.appendChild(createRow(
            t('settings.mascot.pose.title'),
            t('settings.mascot.pose.desc'),
            poseSeg,
          ));
        }
      } else {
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
    appendPageResetBar(page, resetIdentityPage);
    renderAvatarsSection(page);
    renderMascotSection(page);
  };

  // ---------------------------------------------------------------------------
  // Tab: Reading & Input
  // ---------------------------------------------------------------------------

  const renderReadingTab = (page) => {
    appendPageResetBar(page, () => {
      resetPrefKeys(READ_PAGE_PREFS);
      for (const [key, defaultVal] of Object.entries(SIDEBAR_MONITOR_PREF_DEFAULTS)) {
        Hakiaura.setPref(key, defaultVal);
      }
      for (const [key, defaultVal] of Object.entries(WORKFLOW_EXTRA_PREF_DEFAULTS)) {
        Hakiaura.setPref(key, defaultVal);
      }
      Hakiaura.setPref('pasteLongTextThreshold', 4000);
      renderActiveTab();
    });
    const readingKeys = ['inkTextRender', 'streamInk', 'readingLock', 'codeBlockFold', 'singleTildeGuard', 'userBubbleCode'];
    const readingCard = createSection(page, t('settings.section.reading'), {
      key: 'reading:reading',
      icon: 'bookOpen',
      summaryMeta: t('settings.section.meta.enabledCount', { on: countEnabledPrefs(readingKeys), total: readingKeys.length }),
    }).card;
    appendPrefSwitchRow(readingCard, 'inkTextRender', true, t('settings.pref.inkTextRender.title'), t('settings.pref.inkTextRender.desc'));
    appendPrefSwitchRow(readingCard, 'streamInk', true, t('settings.pref.streamInk.title'), t('settings.pref.streamInk.desc'));
    appendPrefSwitchRow(readingCard, 'readingLock', true, t('settings.pref.readingLock.title'), t('settings.pref.readingLock.desc'));
    appendPrefSwitchRow(readingCard, 'codeBlockFold', true, t('settings.pref.codeBlockFold.title'), t('settings.pref.codeBlockFold.desc'));
    appendPrefSwitchRow(readingCard, 'singleTildeGuard', true, t('settings.pref.singleTildeGuard.title'), t('settings.pref.singleTildeGuard.desc'));
    appendPrefSwitchRow(readingCard, 'userBubbleCode', true, t('settings.pref.userBubbleCode.title'), t('settings.pref.userBubbleCode.desc'));

    const toolsKeys = ['composerDrafts', 'contextMenu', 'fileMentionLink', 'outlineNav', 'prismHud'];
    const toolsCard = createSection(page, t('settings.section.tools'), {
      key: 'reading:tools',
      icon: 'wrench',
      summaryMeta: t('settings.section.meta.enabledCount', { on: countEnabledPrefs(toolsKeys), total: toolsKeys.length }),
    }).card;
    appendPrefSwitchRow(toolsCard, 'composerDrafts', true, t('settings.pref.composerDrafts.title'), t('settings.pref.composerDrafts.desc'));
    appendPrefSwitchRow(toolsCard, 'contextMenu', true, t('settings.pref.contextMenu.title'), t('settings.pref.contextMenu.desc'));
    appendPrefSwitchRow(toolsCard, 'fileMentionLink', true, t('settings.pref.fileMentionLink.title'), t('settings.pref.fileMentionLink.desc'));
    appendPrefSwitchRow(toolsCard, 'outlineNav', true, t('settings.pref.outlineNav.title'), t('settings.pref.outlineNav.desc'));
    const prismInfo = Hakiaura.getSidecarRuntimeInfo?.('hakiprism/prism', false);
    const prismDesc = prismInfo?.enabled
      ? t('settings.pref.prismHud.descActive')
      : t('settings.pref.prismHud.descMissing');
    appendPrefSwitchRow(toolsCard, 'prismHud', true, t('settings.pref.prismHud.title'), prismDesc);

    const monitorEntries = Object.entries(SIDEBAR_MONITOR_PREF_DEFAULTS);
    const countMonitorOn = monitorEntries.reduce(
      (acc, [key, defaultVal]) => acc + (Hakiaura.getPref(key, defaultVal) ? 1 : 0),
      0,
    );
    const monitorCard = createSection(page, t('settings.section.sidebarMonitor'), {
      key: 'reading:sidebarMonitor',
      icon: 'panelLeft',
      summaryMeta: t('settings.section.meta.enabledCount', { on: countMonitorOn, total: monitorEntries.length }),
    }).card;
    appendPrefSwitchRow(monitorCard, 'sidebarRunningGroup', SIDEBAR_MONITOR_PREF_DEFAULTS.sidebarRunningGroup, t('settings.pref.sidebarRunningGroup.title'), t('settings.pref.sidebarRunningGroup.desc'));
    appendPrefSwitchRow(monitorCard, 'sidebarRunningGlow', SIDEBAR_MONITOR_PREF_DEFAULTS.sidebarRunningGlow, t('settings.pref.sidebarRunningGlow.title'), t('settings.pref.sidebarRunningGlow.desc'));
    appendPrefSwitchRow(monitorCard, 'windowUnreadBadge', SIDEBAR_MONITOR_PREF_DEFAULTS.windowUnreadBadge, t('settings.pref.windowUnreadBadge.title'), t('settings.pref.windowUnreadBadge.desc'));
    appendPrefSwitchRow(monitorCard, 'sidebarDatePrefix', SIDEBAR_MONITOR_PREF_DEFAULTS.sidebarDatePrefix, t('settings.pref.sidebarDatePrefix.title'), t('settings.pref.sidebarDatePrefix.desc'));

    const extrasEntries = Object.entries(WORKFLOW_EXTRA_PREF_DEFAULTS);
    const countExtrasOn = extrasEntries.reduce(
      (acc, [key, defaultVal]) => acc + (Hakiaura.getPref(key, defaultVal) ? 1 : 0),
      0,
    );
    const extrasCard = createSection(page, t('settings.section.workflowExtras'), {
      key: 'reading:workflowExtras',
      icon: 'slidersHorizontal',
      summaryMeta: t('settings.section.meta.enabledCount', { on: countExtrasOn, total: extrasEntries.length }),
    }).card;
    appendPrefSwitchRow(extrasCard, 'composerGitBar', WORKFLOW_EXTRA_PREF_DEFAULTS.composerGitBar, t('settings.pref.composerGitBar.title'), t('settings.pref.composerGitBar.desc'));
    appendPrefSwitchRow(extrasCard, 'autoCollapseMcpCards', WORKFLOW_EXTRA_PREF_DEFAULTS.autoCollapseMcpCards, t('settings.pref.autoCollapseMcpCards.title'), t('settings.pref.autoCollapseMcpCards.desc'));
    appendPrefSwitchRow(extrasCard, 'pasteLongTextAsFile', WORKFLOW_EXTRA_PREF_DEFAULTS.pasteLongTextAsFile, t('settings.pref.pasteLongTextAsFile.title'), t('settings.pref.pasteLongTextAsFile.desc'));
    const curPasteThreshold = String(Hakiaura.getPref('pasteLongTextThreshold', 4000));
    const pasteThresholdSeg = createSegmented(
      [
        { id: '2000', label: '2000' },
        { id: '4000', label: '4000' },
        { id: '8000', label: '8000' },
      ],
      curPasteThreshold,
      (nextId) => {
        Hakiaura.setPref('pasteLongTextThreshold', Number(nextId) || 4000);
        renderActiveTab();
      },
      { compact: true },
    );
    const pasteThresholdRow = createRow(
      t('settings.pref.pasteLongTextThreshold.title'),
      t('settings.pref.pasteLongTextThreshold.desc'),
      pasteThresholdSeg,
    );
    pasteThresholdRow.setAttribute('data-search-key', 'pasteLongTextThreshold');
    extrasCard.appendChild(pasteThresholdRow);
  };

  // ---------------------------------------------------------------------------
  // Tab: Atmosphere & Home
  // ---------------------------------------------------------------------------

  const renderAtmosphereTab = (page) => {
    appendPageResetBar(page, () => {
      resetPrefKeys(ATMOSPHERE_PAGE_PREFS);
      Hakiaura.homeStages?.getActive?.()?.resetSettings?.();
      Hakiaura.homeAura?.resetAll?.();
      auraLiveHintText = '';
      renderActiveTab();
    });

    // Modular Home Stage selector: Default (Follow Theme) + all registered stages
    const stagesApi = Hakiaura.homeStages;
    const activeStage = stagesApi?.getActive?.() || null;
    if (stagesApi) {
      const stages = stagesApi.list();
      if (stages.length > 0) {
        const selectedMode = stagesApi.getSelectedMode?.() || stagesApi.AUTO_MODE || 'auto';
        const stageSummary = activeStage ? stagesApi.getLabel(activeStage) : t('settings.homeStage.mode.auto');
        const { card: stageCard } = createSection(page, t('settings.section.homeStage'), {
          key: 'atmosphere:homeStage',
          icon: 'compass',
          summaryMeta: selectedMode === (stagesApi.AUTO_MODE || 'auto')
            ? `${t('settings.homeStage.mode.auto')} · ${stageSummary}`
            : stageSummary,
        });
        const seg = createSegmented(
          [
            { id: stagesApi.AUTO_MODE || 'auto', label: t('settings.homeStage.mode.auto') },
            ...stages.map((st) => ({ id: st.id, label: stagesApi.getLabel(st) })),
          ],
          selectedMode,
          (nextMode) => {
            stagesApi.setMode(nextMode);
            auraLiveHintText = '';
            renderActiveTab();
          },
        );
        const stageDesc = selectedMode === (stagesApi.AUTO_MODE || 'auto')
          ? t('settings.homeStage.mode.autoDesc', {
              stage: activeStage ? stagesApi.getLabel(activeStage) : t('settings.homeStage.select.desc'),
            })
          : (activeStage
              ? (stagesApi.getDescription(activeStage) || t('settings.homeStage.select.desc'))
              : t('settings.homeStage.select.desc'));
        stageCard.appendChild(createRow(t('settings.homeStage.select.title'), stageDesc, seg));

        // Optional stage-specific settings hook (rendered directly inside the stage section)
        if (typeof activeStage?.renderSettings === 'function') {
          try {
            activeStage.renderSettings(stageCard, {
              createRow,
              createSegmented,
              createTextEl,
              rerender: renderActiveTab,
              closeSettings,
              t,
            });
          } catch (err) {
            console.warn('[hakiaura] stage renderSettings error:', err);
          }
        }
      }
    }

    const atmosphereKeys = ['dotGrid', 'composerHalftone', 'homeStatsCard'];
    const card = createSection(page, t('settings.section.atmosphere'), {
      key: 'atmosphere:atmosphere',
      icon: 'wandSparkles',
      summaryMeta: t('settings.section.meta.enabledCount', { on: countEnabledPrefs(atmosphereKeys), total: atmosphereKeys.length }),
    }).card;
    appendPrefSwitchRow(card, 'dotGrid', true, t('settings.pref.dotGrid.title'), t('settings.pref.dotGrid.desc'));
    appendPrefSwitchRow(card, 'composerHalftone', true, t('settings.pref.composerHalftone.title'), t('settings.pref.composerHalftone.desc'));
    appendPrefSwitchRow(card, 'homeStatsCard', true, t('settings.pref.homeStatsCard.title'), t('settings.pref.homeStatsCard.desc'));

    const auraApi = Hakiaura.homeAura;
    const supportsAura = activeStage ? Boolean(activeStage.capabilities?.auraTuner) : true;
    if (!auraApi || !supportsAura) return;

    const state = auraApi.getState();
    const customized = auraApi.isCustomized();
    const presetMetaKey = state.preset === 'soft'
      ? 'settings.aura.preset.soft'
      : state.preset === 'sharp'
        ? 'settings.aura.preset.sharp'
        : 'settings.aura.preset.restrained';
    const { card: auraCard } = createSection(page, t('settings.section.homeAura'), {
      key: 'atmosphere:homeAura',
      icon: 'aperture',
      summaryMeta: customized ? t('settings.aura.customized') : t(presetMetaKey),
      summaryActive: customized,
    });

    // Preset selector row (Soft / Restrained / Sharp)
    const presetRow = createTextEl('div', 'hakiaura-settings-row');
    const presetTxt = createTextEl('div', 'hakiaura-settings-row-text');
    const titleWrap = createTextEl('div', 'hakiaura-settings-row-title hakiaura-aura-title-wrap');
    titleWrap.appendChild(createTextEl('span', '', t('settings.aura.preset.title')));
    if (customized) {
      titleWrap.appendChild(createTextEl('span', 'hakiaura-theme-pill is-active hakiaura-aura-custom-badge', t('settings.aura.customized')));
    }
    presetTxt.append(titleWrap, createTextEl('div', 'hakiaura-settings-row-desc', t('settings.aura.preset.desc')));

    const presetControls = createTextEl('div', 'hakiaura-aura-preset-controls');
    if (customized) {
      const resetPresetBtn = createTextEl('button', 'hakiaura-settings-action-btn hakiaura-aura-reset-btn', t('settings.aura.advanced.resetPreset'));
      resetPresetBtn.type = 'button';
      resetPresetBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        auraApi.resetPreset();
        renderActiveTab();
      });
      presetControls.appendChild(resetPresetBtn);
    }
    const presetSeg = createSegmented(
      [
        { id: 'soft', label: t('settings.aura.preset.soft') },
        { id: 'restrained', label: t('settings.aura.preset.restrained') },
        { id: 'sharp', label: t('settings.aura.preset.sharp') },
      ],
      state.preset,
      (nextPreset) => {
        auraApi.setPreset(nextPreset);
        renderActiveTab();
      },
    );
    presetControls.appendChild(presetSeg);
    presetRow.append(presetTxt, presetControls);
    auraCard.appendChild(presetRow);

    // Direct live-tuning launch row (opens right-side tuner directly over Home Stage)
    const isOnHome = Boolean(document.querySelector('.agy-home'));
    const liveDesc = auraLiveHintText
      ? auraLiveHintText
      : t(isOnHome ? 'settings.aura.liveTune.descHome' : 'settings.aura.liveTune.descAway');
    const liveBtn = createTextEl('button', 'hakiaura-settings-action-btn', t('settings.aura.liveTune.button'));
    liveBtn.type = 'button';
    liveBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!document.querySelector('.agy-home')) {
        auraLiveHintText = t('settings.aura.liveTune.needHome');
        renderActiveTab();
        return;
      }
      auraLiveHintText = '';
      closeSettings();
      requestAnimationFrame(() => {
        Hakiaura.homeStats?.openTuner?.();
      });
    });
    const liveRow = createRow(t('settings.aura.liveTune.title'), liveDesc, liveBtn);
    if (auraLiveHintText) {
      liveRow.querySelector('.hakiaura-settings-row-desc')?.classList.add('hakiaura-settings-update-status', 'is-update');
    }
    auraCard.appendChild(liveRow);
  };

  // ---------------------------------------------------------------------------
  // Tab: Performance & Compatibility
  // ---------------------------------------------------------------------------

  const renderPerformanceTab = (page) => {
    appendPageResetBar(page, () => {
      resetPrefKeys(PERFORMANCE_PAGE_PREFS);
      if (typeof Hakiaura.motion?.setFps === 'function') Hakiaura.motion.setFps(0);
      else Hakiaura.setPref('perfMotionFps', 0);
      renderActiveTab();
    });
    const card = createSection(page, t('settings.section.perf'), {
      key: 'performance:perf',
      icon: 'gauge',
      defaultOpen: true,
      summaryMeta: t('settings.section.meta.enabledCount', {
        on: countEnabledPrefs(PERFORMANCE_PAGE_PREFS),
        total: PERFORMANCE_PAGE_PREFS.length,
      }),
    }).card;
    appendPrefSwitchRow(card, 'perfTailwindReindex', true, t('settings.pref.perfTailwindReindex.title'), t('settings.pref.perfTailwindReindex.desc'));
    appendPrefSwitchRow(card, 'perfOffscreenFreeze', true, t('settings.pref.perfOffscreenFreeze.title'), t('settings.pref.perfOffscreenFreeze.desc'));
    const curMotionFps = String(Hakiaura.motion?.getFps?.() ?? Hakiaura.getPref('perfMotionFps', 0) ?? 0);
    const motionFpsSeg = createSegmented(
      [
        { id: '0', label: t('settings.pref.perfMotionFps.native') },
        { id: '60', label: '60' },
        { id: '45', label: '45' },
        { id: '30', label: '30' },
        { id: '24', label: '24' },
        { id: '15', label: '15' },
      ],
      curMotionFps,
      (nextId) => {
        const nextFps = Number(nextId) || 0;
        if (typeof Hakiaura.motion?.setFps === 'function') Hakiaura.motion.setFps(nextFps);
        else Hakiaura.setPref('perfMotionFps', nextFps);
        renderActiveTab();
      },
      { compact: true },
    );
    card.appendChild(createRow(
      t('settings.pref.perfMotionFps.title'),
      t('settings.pref.perfMotionFps.desc'),
      motionFpsSeg,
    ));
    appendPrefSwitchRow(card, 'middleAutoscroll', true, t('settings.pref.middleAutoscroll.title'), t('settings.pref.middleAutoscroll.desc'));
    appendPrefSwitchRow(card, 'sidebarFlip', true, t('settings.pref.sidebarFlip.title'), t('settings.pref.sidebarFlip.desc'));
    appendPrefSwitchRow(card, 'iframeThemeBridge', true, t('settings.pref.iframeThemeBridge.title'), t('settings.pref.iframeThemeBridge.desc'));
    appendPrefSwitchRow(card, 'strictFocusGuard', true, t('settings.pref.strictFocusGuard.title'), t('settings.pref.strictFocusGuard.desc'));
  };

  // ---------------------------------------------------------------------------
  // Tab: Config & Backup (local paths, shortcuts, export/import)
  // ---------------------------------------------------------------------------

  const renderConfigTab = (page) => {
    const themeState = Hakiaura.getThemeState();
    const snapshot = Hakiaura.getLocalConfig?.() || null;
    const userDir = themeState.userThemesDir || '~/.gemini/config/hakiaura/themes';
    const configDir = snapshot?.configDir || '~/.gemini/config/hakiaura';

    const { card } = createSection(page, t('settings.section.about'), {
      key: 'config:paths',
      icon: 'folderOpen',
      summaryMeta: 'Ctrl+Shift+H',
    });

    card.appendChild(createRow(
      t('settings.about.localConfig.title'),
      t('settings.about.localConfig.desc', { dir: configDir }),
      createTextEl('code', 'hakiaura-settings-code', configDir),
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

    const { card: backupCard } = createSection(page, t('settings.section.backup'), {
      key: 'config:backup',
      icon: 'hardDrive',
      summaryMeta: t('settings.section.meta.backup'),
    });
    if (configNotice) {
      const notice = createTextEl(
        'div',
        `hakiaura-settings-config-notice${configNotice.isError ? ' is-error' : ''}`,
        configNotice.text,
      );
      notice.setAttribute('role', configNotice.isError ? 'alert' : 'status');
      backupCard.appendChild(notice);
    }
    backupCard.appendChild(createTextEl('div', 'hakiaura-settings-backup-hint', t('settings.config.hint')));

    const backupActions = createTextEl('div', 'hakiaura-settings-backup-actions');
    const exportBtn = createActionButton(t('settings.config.export'), 'download');
    exportBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!Hakiaura.exportLocalConfig?.()) {
        setConfigNotice(t('settings.config.bridgeUnavailable'), true);
      }
    });

    const importBtn = createActionButton(t('settings.config.import'), 'upload');
    const importInput = document.createElement('input');
    importInput.type = 'file';
    importInput.accept = '.json,application/json';
    importInput.hidden = true;
    importBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      importInput.click();
    });
    importInput.addEventListener('change', async () => {
      const file = importInput.files && importInput.files[0];
      importInput.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error(t('settings.config.invalidFile'));
        }
        configImportPending = true;
        if (!Hakiaura.importLocalConfig?.(parsed)) {
          configImportPending = false;
          setConfigNotice(t('settings.config.bridgeUnavailable'), true);
        }
      } catch (err) {
        configImportPending = false;
        setConfigNotice(t('settings.config.importFailed', { error: err?.message || String(err) }), true);
      }
    });

    backupActions.append(exportBtn, importBtn, importInput);
    backupCard.appendChild(backupActions);
  };

  // ---------------------------------------------------------------------------
  // Tab: About Hakiaura (brand hero, author & links, Haki ecosystem, updates)
  // ---------------------------------------------------------------------------

  const createExternalLinkPill = (labelText, href, iconName = '') => {
    const a = document.createElement('a');
    a.className = 'hakiaura-about-link-pill';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (iconName && ICONS[iconName]) {
      a.appendChild(createIconEl(iconName, 'hakiaura-settings-btn-icon'));
    }
    a.appendChild(createTextEl('span', 'hakiaura-about-link-label', labelText));
    a.appendChild(createIconEl('externalLink', 'hakiaura-about-link-ext'));
    return a;
  };

  const renderAboutTab = (page) => {
    const snapshot = Hakiaura.getLocalConfig?.() || null;
    const updateState = Hakiaura.getUpdateCheck?.() || null;
    const meta = isPlainObject(snapshot?.pluginMeta) ? snapshot.pluginMeta : {};
    const currentVersion = meta.version || snapshot?.version || updateState?.currentVersion || '';
    const authorName = meta.authorName || 'farfaraway';
    const authorUrl = meta.authorUrl || 'https://github.com/ffainy';
    const repoUrl = (meta.repository || meta.homepage || 'https://github.com/ffainy/Hakiaura').replace(/\/+$/, '');
    const license = meta.license || 'MIT';

    // 1. Brand Hero Showcase Card
    const heroCard = createTextEl('section', 'hakiaura-about-hero');
    const heroTop = createTextEl('div', 'hakiaura-about-hero-top');
    const heroLogo = createPluginLogoEl('hakiaura', 'star', 'hakiaura-about-hero-logo');
    const heroInfo = createTextEl('div', 'hakiaura-about-hero-info');
    const heroTitleRow = createTextEl('div', 'hakiaura-about-hero-title-row');
    heroTitleRow.appendChild(createTextEl('h3', 'hakiaura-about-hero-name', meta.displayName || 'Hakiaura'));
    if (currentVersion) {
      heroTitleRow.appendChild(createTextEl('span', 'hakiaura-about-badge is-accent', `v${currentVersion}`));
    }
    const licenseBadge = createTextEl('span', 'hakiaura-about-badge');
    licenseBadge.append(createIconEl('scale', 'hakiaura-about-badge-icon'), createTextEl('span', '', `${license} License`));
    heroTitleRow.appendChild(licenseBadge);

    heroInfo.append(
      heroTitleRow,
      createTextEl('p', 'hakiaura-about-hero-tagline', t('settings.about.heroTagline')),
    );
    heroTop.append(heroLogo, heroInfo);

    const linksBar = createTextEl('div', 'hakiaura-about-links');
    linksBar.append(
      createExternalLinkPill(t('settings.about.link.author', { author: authorName }), authorUrl, 'user'),
      createExternalLinkPill(t('settings.about.link.repo'), repoUrl, 'github'),
      createExternalLinkPill(t('settings.about.link.releases'), `${repoUrl}/releases`, 'tag'),
      createExternalLinkPill(t('settings.about.link.issues'), `${repoUrl}/issues`, 'circleDot'),
    );
    heroCard.append(heroTop, linksBar);
    page.appendChild(heroCard);

    // 2. Haki Ecosystem & Integrations (Hakiprism + Hakimem)
    const { card: ecoCard } = createSection(page, t('settings.about.ecosystem.section'), {
      collapsible: false,
      icon: 'layers',
    });
    ecoCard.appendChild(createTextEl('div', 'hakiaura-about-eco-intro', t('settings.about.ecosystem.intro')));

    const ecoStatus = isPlainObject(snapshot?.ecosystem) ? snapshot.ecosystem : {};
    const prismRuntime = Hakiaura.getSidecarRuntimeInfo?.('hakiprism/prism', false) || null;
    const prismMeta = ecoStatus.hakiprism || {};
    const prismConnected = Boolean(prismRuntime?.enabled);
    const prismInstalled = prismConnected || Boolean(prismMeta.installed);
    const prismEnabled = prismConnected || Boolean(prismMeta.enabled);

    const memMeta = ecoStatus.hakimem || {};
    const memInstalled = Boolean(memMeta.installed);
    const memEnabled = Boolean(memMeta.enabled);

    const ecoCards = [
      {
        id: 'hakiprism',
        name: 'Hakiprism',
        fallbackIcon: 'prism',
        version: prismMeta.version || '',
        stateKind: prismConnected ? 'connected' : (prismInstalled ? (prismEnabled ? 'enabled' : 'disabled') : 'missing'),
        roleKey: 'settings.about.eco.prism.role',
        descKey: 'settings.about.eco.prism.desc',
        tags: [
          'settings.about.eco.prism.tagHud',
          'settings.about.eco.prism.tagStats',
          'settings.about.eco.prism.tagTheme',
        ],
        url: 'https://github.com/ffainy/Hakiprism',
      },
      {
        id: 'hakimem',
        name: 'Hakimem',
        fallbackIcon: 'brain',
        version: memMeta.version || '',
        stateKind: memInstalled ? (memEnabled ? 'enabled' : 'disabled') : 'missing',
        roleKey: 'settings.about.eco.mem.role',
        descKey: 'settings.about.eco.mem.desc',
        tags: [
          'settings.about.eco.mem.tagDualDb',
          'settings.about.eco.mem.tagLayers',
          'settings.about.eco.mem.tagDream',
        ],
        url: 'https://github.com/ffainy/Hakimem',
      },
    ];

    const ecoGrid = createTextEl('div', 'hakiaura-about-eco-grid');
    for (const eco of ecoCards) {
      const cardEl = createTextEl('div', `hakiaura-about-eco-card is-${eco.stateKind}`);
      cardEl.setAttribute('data-search-key', `${eco.id} ${eco.name}`);

      const topRow = createTextEl('div', 'hakiaura-about-eco-head');
      const logoEl = createPluginLogoEl(eco.id, eco.fallbackIcon, 'hakiaura-about-eco-logo');
      const titleCol = createTextEl('div', 'hakiaura-about-eco-title-col');
      const nameRow = createTextEl('div', 'hakiaura-about-eco-name-row');
      nameRow.appendChild(createTextEl('span', 'hakiaura-about-eco-name', eco.name));
      if (eco.version) {
        nameRow.appendChild(createTextEl('span', 'hakiaura-about-eco-ver', `v${eco.version}`));
      }
      titleCol.append(nameRow, createTextEl('div', 'hakiaura-about-eco-role', t(eco.roleKey)));

      const ECO_STATUS_KEYS = {
        connected: 'settings.about.eco.status.connected',
        enabled: 'settings.about.eco.status.enabled',
        disabled: 'settings.about.eco.status.disabled',
        missing: 'settings.about.eco.status.missing',
      };
      const statusPill = createTextEl('span', `hakiaura-about-eco-status is-${eco.stateKind}`);
      statusPill.append(
        createTextEl('span', 'hakiaura-about-eco-dot'),
        createTextEl('span', '', t(ECO_STATUS_KEYS[eco.stateKind] || ECO_STATUS_KEYS.missing)),
      );
      topRow.append(logoEl, titleCol, statusPill);

      const descEl = createTextEl('p', 'hakiaura-about-eco-desc', t(eco.descKey));
      const tagsEl = createTextEl('div', 'hakiaura-about-eco-tags');
      for (const tagKey of eco.tags) {
        tagsEl.appendChild(createTextEl('span', 'hakiaura-about-eco-tag', t(tagKey)));
      }

      const footEl = createTextEl('div', 'hakiaura-about-eco-foot');
      footEl.appendChild(createExternalLinkPill(t('settings.about.eco.viewRepo'), eco.url, 'github'));

      cardEl.append(topRow, descEl, tagsEl, footEl);
      ecoGrid.appendChild(cardEl);
    }
    ecoCard.appendChild(ecoGrid);

    // 3. Version & Update Check
    const hasNewVersion = Boolean(updateState?.ok && updateState.hasUpdate && updateState.latestVersion);
    const { card: updateCard } = createSection(page, t('settings.section.updates'), {
      collapsible: false,
      icon: 'rocket',
      summaryActive: hasNewVersion,
    });
    if (currentVersion) {
      updateCard.appendChild(createRow(
        t('settings.updates.currentTitle'),
        t('settings.updates.currentDesc'),
        createTextEl('span', 'hakiaura-settings-kbd', `v${currentVersion}`),
      ));
    }
    const updateRow = createTextEl('div', 'hakiaura-settings-row');
    const updateTxt = createTextEl('div', 'hakiaura-settings-row-text');
    updateTxt.appendChild(createTextEl('div', 'hakiaura-settings-row-title', t('settings.updates.rowTitle')));
    let updateStatusText = t('settings.updates.idle');
    if (updateCheckRequested) updateStatusText = t('settings.updates.checking');
    else if (updateState?.ok) {
      updateStatusText = updateState.hasUpdate
        ? t('settings.updates.available', { latest: updateState.latestVersion, current: updateState.currentVersion || currentVersion })
        : t('settings.updates.upToDate', { current: updateState.currentVersion || currentVersion });
    } else if (updateState && updateState.ok === false) {
      updateStatusText = t('settings.updates.error', { error: updateState.error || 'unknown' });
    }
    const updateStatusEl = createTextEl('div', 'hakiaura-settings-row-desc hakiaura-settings-update-status', updateStatusText);
    if (updateState?.ok && updateState.hasUpdate) updateStatusEl.classList.add('is-update');
    if (updateState && updateState.ok === false) updateStatusEl.classList.add('is-error');
    updateTxt.appendChild(updateStatusEl);

    const updateBtn = createActionButton(
      t(updateCheckRequested ? 'settings.updates.checkingButton' : 'settings.updates.check'),
      'refreshCw',
    );
    const updateBtnLabel = updateBtn.querySelector('.hakiaura-settings-btn-label');
    updateBtn.disabled = updateCheckRequested;
    updateBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (updateCheckRequested) return;
      updateCheckRequested = true;
      updateBtn.disabled = true;
      if (updateBtnLabel) updateBtnLabel.textContent = t('settings.updates.checkingButton');
      updateStatusEl.textContent = t('settings.updates.checking');
      updateStatusEl.classList.remove('is-update', 'is-error');
      if (!Hakiaura.requestUpdateCheck?.()) {
        updateCheckRequested = false;
        updateBtn.disabled = false;
        if (updateBtnLabel) updateBtnLabel.textContent = t('settings.updates.check');
        updateStatusEl.textContent = t('settings.updates.bridgeUnavailable');
        updateStatusEl.classList.add('is-error');
      }
    });
    updateRow.append(updateTxt, updateBtn);
    updateCard.appendChild(updateRow);

    if (updateState?.ok && updateState.hasUpdate && updateState.releaseUrl) {
      const latestLink = createExternalLinkPill(
        t('settings.updates.releaseLink', { version: updateState.latestVersion }),
        updateState.releaseUrl,
        'tag',
      );
      updateCard.appendChild(createRow(
        t('settings.updates.latestTitle'),
        t('settings.updates.latestDesc', { version: updateState.latestVersion }),
        latestLink,
      ));
    }

    // 4. Loopback & Env Proxy Diagnostics
    const envProxyLeak = isPlainObject(snapshot?.diagnostics?.envProxyLeak)
      ? snapshot.diagnostics.envProxyLeak
      : null;
    const proxyDetected = Boolean(envProxyLeak?.detected);
    const { card: diagCard } = createSection(page, t('settings.about.diag.section'), {
      collapsible: false,
      icon: 'wrench',
    });
    const varNames = [];
    if (proxyDetected) {
      if (Array.isArray(envProxyLeak.triggers)) {
        for (const name of envProxyLeak.triggers) {
          if (typeof name === 'string' && name.trim()) varNames.push(name.trim());
        }
      }
      if (Array.isArray(envProxyLeak.proxyVars)) {
        for (const name of envProxyLeak.proxyVars) {
          if (typeof name === 'string' && name.trim() && !varNames.includes(name.trim())) {
            varNames.push(name.trim());
          }
        }
      }
    }
    const diagPill = createTextEl(
      'span',
      `hakiaura-about-diag-status ${proxyDetected ? 'is-warn' : 'is-ok'}`,
      t(proxyDetected ? 'settings.about.diag.envProxy.warn' : 'settings.about.diag.envProxy.ok'),
    );
    const diagDesc = proxyDetected
      ? t('settings.about.diag.envProxy.warnDesc', { vars: varNames.join(', ') || 'NODE_USE_ENV_PROXY' })
      : t('settings.about.diag.envProxy.okDesc');
    const diagRow = createRow(t('settings.about.diag.envProxy.title'), diagDesc, diagPill);
    diagRow.setAttribute('data-search-key', 'diagnostics envProxyLeak proxy agent');
    diagCard.appendChild(diagRow);
  };

  const TAB_RENDERERS = {
    appearance: renderAppearanceTab,
    typography: renderTypographyTab,
    atmosphere: renderAtmosphereTab,
    identity: renderIdentityTab,
    reading: renderReadingTab,
    performance: renderPerformanceTab,
    config: renderConfigTab,
    about: renderAboutTab,
  };

  const renderActiveTab = () => {
    if (!contentEl) return;
    if (searchQuery.trim()) {
      renderSearchResults();
      return;
    }
    closeActiveFontPicker();
    fontStatusEl = null;
    refreshTypographyWeightsUi = null;
    pageScrollTops.set(activeTab, contentEl.scrollTop);
    contentEl.replaceChildren();
    const tabMeta = TABS.find((tab) => tab.id === activeTab) || TABS[0];
    const pageHead = createTextEl('div', 'hakiaura-settings-page-head');
    const pageHeadMain = createTextEl('div', 'hakiaura-settings-page-head-main');
    pageHeadMain.appendChild(createIconEl(tabMeta.icon, 'hakiaura-settings-page-icon'));
    const pageHeadText = createTextEl('div', 'hakiaura-settings-page-head-text');
    pageHeadText.append(
      createTextEl('div', 'hakiaura-settings-page-title', t(tabMeta.labelKey)),
      createTextEl('div', 'hakiaura-settings-page-desc', t(tabMeta.descKey)),
    );
    pageHeadMain.appendChild(pageHeadText);
    const pageHeadActions = createTextEl('div', 'hakiaura-settings-page-actions');
    pageHead.append(pageHeadMain, pageHeadActions);
    contentEl.appendChild(pageHead);
    const renderer = TAB_RENDERERS[activeTab] || TAB_RENDERERS.appearance;
    renderer(contentEl);
    appendPageCollapseToggle(contentEl);
    contentEl.scrollTop = pageScrollTops.get(activeTab) || 0;
    if (pendingTabTransition) {
      pendingTabTransition = false;
      contentEl.classList.remove('is-tab-enter');
      void contentEl.offsetWidth;
      contentEl.classList.add('is-tab-enter');
    }
    if (pendingSearchHighlight) {
      const query = pendingSearchHighlight;
      pendingSearchHighlight = '';
      highlightSearchMatch(query);
    }
  };

  // Pure metadata search (zero offscreen DOM rendering & zero global state swapping)
  const collectSearchResults = (rawQuery) => {
    const query = String(rawQuery || '').trim().toLowerCase();
    if (!query) return [];
    const results = [];
    const seen = new Set();
    const tabLabelById = new Map(TABS.map((tab) => [tab.id, t(tab.labelKey)]));
    const pushItem = (tabId, title, desc = '') => {
      const text = [title, desc].filter(Boolean).join(' — ').replace(/\s+/g, ' ').trim();
      if (!text || !text.toLowerCase().includes(query)) return;
      const key = `${tabId}|${text}`;
      if (seen.has(key)) return;
      seen.add(key);
      results.push({
        tab: tabId,
        tabLabel: tabLabelById.get(tabId) || tabId,
        text: text.length > 140 ? `${text.slice(0, 137)}…` : text,
      });
    };

    // 1) Declarative preferences schema (SSOT from 02-shared-utils.js)
    const schema = Hakiaura.prefs?.SCHEMA || {};
    for (const [prefKey, def] of Object.entries(schema)) {
      pushItem(def.tab, t(def.titleKey), `${t(def.descKey)} ${prefKey}`);
    }

    // 2) Language, themes & model color mode
    pushItem('appearance', t('settings.language.title'), t('settings.language.desc'));
    const themeState = Hakiaura.getThemeState?.();
    for (const theme of themeState?.themes || []) {
      const label = localizeThemeLabel(theme);
      const desc = localizeThemeDesc(theme);
      pushItem('appearance', `${label} (${theme.id})`, desc);
    }
    pushItem('appearance', t('settings.modelMode.title'), t('settings.modelMode.desc'));

    // 3) Typography families & zones (hosted in Typography tab)
    for (const famKey of FONT_FAMILY_KEYS) {
      pushItem('typography', t(`settings.fonts.family.${famKey}`), famKey);
    }
    for (const grp of FONT_ZONE_GROUPS) {
      for (const zone of grp.zones || []) {
        pushItem('typography', t(zone.labelKey), zone.path);
      }
    }

    // 4) Avatars & Desktop Mascot (hosted in Identity tab)
    for (const slot of getOrderedAvatarSlots()) {
      pushItem('identity', avatarSlotLabel(slot), slot);
    }
    const mascotCharKeywords = Array.from(new Set(
      (Hakiaura.mascot?.listSkins?.() || []).flatMap((s) => {
        const m = String(s.id || '').match(/^([a-z0-9_-]+?)(-sit)?-pixel$/i);
        const rawCid = (s.character || (m ? m[1] : '') || '').toLowerCase();
        const cid = rawCid === 'hakimi' ? 'gemini' : rawCid === 'xiaoyu' ? 'deepseek' : rawCid;
        if (!cid) return [s.id, s.label].filter(Boolean);
        return [cid, trOr(`mascot.character.${cid}.label`, cid)];
      }),
    )).join(' ');
    pushItem('identity', t('settings.mascot.section'), `${t('settings.mascot.show.desc')} ${t('settings.mascot.character.desc')} ${t('settings.mascot.pose.desc')} ${mascotCharKeywords}`);
    pushItem('identity', t('settings.mascot.character.title'), `${t('settings.mascot.character.desc')} ${mascotCharKeywords}`);
    pushItem('identity', t('settings.mascot.pose.title'), t('settings.mascot.pose.desc'));
    pushItem('identity', t('settings.mascot.quiet.title'), t('settings.mascot.quiet.desc'));

    // 5) Sidebar Monitor, Home Stage, Home Aura, Motion FPS Cap, Config/Backup & About/Ecosystem
    const sidebarMonitorKeys = Object.keys(SIDEBAR_MONITOR_PREF_DEFAULTS);
    pushItem('reading', t('settings.section.sidebarMonitor'), sidebarMonitorKeys.join(' '));
    for (const key of sidebarMonitorKeys) {
      pushItem('reading', t(`settings.pref.${key}.title`), `${t(`settings.pref.${key}.desc`)} ${key}`);
    }
    const workflowExtraKeys = Object.keys(WORKFLOW_EXTRA_PREF_DEFAULTS);
    pushItem('reading', t('settings.section.workflowExtras'), `${workflowExtraKeys.join(' ')} pasteLongTextThreshold`);
    pushItem('reading', t('settings.pref.composerGitBar.title'), `${t('settings.pref.composerGitBar.desc')} composerGitBar`);
    pushItem('reading', t('settings.pref.autoCollapseMcpCards.title'), `${t('settings.pref.autoCollapseMcpCards.desc')} autoCollapseMcpCards`);
    pushItem('reading', t('settings.pref.pasteLongTextAsFile.title'), `${t('settings.pref.pasteLongTextAsFile.desc')} pasteLongTextAsFile`);
    pushItem('reading', t('settings.pref.pasteLongTextThreshold.title'), `${t('settings.pref.pasteLongTextThreshold.desc')} pasteLongTextThreshold`);
    pushItem('performance', t('settings.pref.perfMotionFps.title'), t('settings.pref.perfMotionFps.desc'));
    pushItem('atmosphere', t('settings.homeStage.select.title'), t('settings.homeStage.select.desc'));
    pushItem('atmosphere', t('settings.aura.preset.title'), t('settings.aura.preset.desc'));
    pushItem('config', t('settings.about.localConfig.title'), t('settings.about.userThemes.title'));
    pushItem('config', t('settings.section.backup'), t('settings.config.hint'));
    pushItem('about', t('settings.about.ecosystem.section'), 'Hakiprism Hakimem');
    pushItem('about', t('settings.updates.currentTitle'), t('settings.updates.currentDesc'));
    pushItem('about', t('settings.about.diag.section'), `${t('settings.about.diag.envProxy.title')} NODE_USE_ENV_PROXY proxy`);

    return results.slice(0, 80);
  };

  const SEARCH_CANDIDATE_CLASSES = new Set([
    'hakiaura-settings-row',
    'hakiaura-theme-card',
    'hakiaura-settings-font-family-card',
    'hakiaura-settings-font-zone',
    'hakiaura-settings-avatar-card',
    'hakiaura-about-eco-card',
  ]);

  const collectNodeText = (node) => {
    if (!node) return '';
    const extra = [
      node.getAttribute?.('data-search-key'),
      node.getAttribute?.('data-theme-id'),
      node.getAttribute?.('data-avatar-slot'),
    ].filter(Boolean).join(' ');
    return `${String(node.textContent || '').replace(/\s+/g, ' ').trim()} ${extra}`.trim();
  };

  const highlightSearchMatch = (query) => {
    if (!contentEl) return;
    const needle = String(query || '').trim().toLowerCase();
    if (!needle) return;
    let target = null;
    const walk = (node) => {
      if (target) return;
      const classes = String(node.className || '').split(/\s+/);
      if (classes.some((cls) => SEARCH_CANDIDATE_CLASSES.has(cls))) {
        if (collectNodeText(node).toLowerCase().includes(needle)) {
          target = node;
          return;
        }
      }
      for (const child of Array.from(node.children || [])) walk(child);
    };
    walk(contentEl);
    if (!target) return;
    let anc = target;
    while (anc && anc !== contentEl) {
      if (anc.tagName === 'DETAILS') {
        if (!anc.open) anc.open = true;
        if (anc.dataset?.collapseKey) disclosureOpenState.set(anc.dataset.collapseKey, true);
      }
      anc = anc.parentElement;
    }
    syncPageCollapseToggle();
    target.classList.add('is-search-match');
    target.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    if (searchHighlightTimer !== null) clearTimeout(searchHighlightTimer);
    searchHighlightTimer = setTimeout(() => {
      searchHighlightTimer = null;
      try { target.classList.remove('is-search-match'); } catch {}
    }, 2200);
  };

  const renderSearchResults = () => {
    if (!contentEl) return;
    const query = searchQuery.trim();
    if (!query) {
      renderActiveTab();
      return;
    }
    closeActiveFontPicker();
    fontStatusEl = null;
    refreshTypographyWeightsUi = null;
    const results = collectSearchResults(query);
    lastSearchResults = results;
    contentEl.replaceChildren();
    contentEl.scrollTop = 0;
    const { card } = createSection(contentEl, t('settings.search.results'));
    if (results.length === 0) {
      card.appendChild(createTextEl('div', 'hakiaura-settings-backup-hint', t('settings.search.noResults')));
      return;
    }
    const list = createTextEl('div', 'hakiaura-settings-search-results');
    for (const result of results) {
      const item = createTextEl('button', 'hakiaura-settings-search-result');
      item.type = 'button';
      item.setAttribute('data-result-tab', result.tab);
      const tabPill = createTextEl('span', 'hakiaura-settings-search-tab', result.tabLabel);
      const textEl = createTextEl('span', 'hakiaura-settings-search-text', result.text);
      item.append(tabPill, textEl);
      item.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const jumpQuery = query;
        searchQuery = '';
        if (searchInput) searchInput.value = '';
        pendingSearchHighlight = jumpQuery;
        activeTab = result.tab;
        saveTabPreference(activeTab);
        pendingTabTransition = true;
        updateNavState();
        renderActiveTab();
      });
      list.appendChild(item);
    }
    card.appendChild(list);
  };

  const updateNavState = () => {
    for (const [id, btn] of navButtons.entries()) {
      const isActive = id === activeTab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    }
  };

  const setActiveTab = (tabId) => {
    if (!TABS.some((tab) => tab.id === tabId)) return;
    if (tabId === activeTab && !searchQuery.trim()) return;
    if (contentEl) pageScrollTops.set(activeTab, contentEl.scrollTop);
    activeTab = tabId;
    saveTabPreference(activeTab);
    if (searchQuery) {
      searchQuery = '';
      if (searchInput) searchInput.value = '';
    }
    pendingTabTransition = true;
    updateNavState();
    renderActiveTab();
  };

  const renderDrawerContent = () => {
    if (!drawerEl || !isOpen) return;
    closeActiveFontPicker();
    const themeState = Hakiaura.getThemeState();
    const activeTheme = Hakiaura.getTheme();

    drawerEl.replaceChildren();
    navButtons.clear();
    contentEl = null;
    subtitleEl = null;

    // Header
    const header = createTextEl('div', 'hakiaura-settings-header');
    const brand = createTextEl('div', 'hakiaura-settings-brand');
    const brandIcon = createPluginLogoEl('hakiaura', 'star', 'hakiaura-settings-brand-icon');
    const titleWrap = createTextEl('div', 'hakiaura-settings-title-wrap');
    const titleRow = createTextEl('div', 'hakiaura-settings-title-row');
    titleRow.appendChild(createTextEl('div', 'hakiaura-settings-title', t('settings.title')));
    const headerVersion = Hakiaura.getLocalConfig?.()?.version || '';
    if (headerVersion) {
      titleRow.appendChild(createTextEl('span', 'hakiaura-settings-header-ver', `v${headerVersion}`));
    }
    const subtitleWrap = createTextEl('div', 'hakiaura-settings-subtitle-row');
    subtitleWrap.appendChild(createTextEl('span', 'hakiaura-settings-subtitle-dot'));
    subtitleEl = createTextEl('div', 'hakiaura-settings-subtitle', t('settings.subtitle', {
      theme: localizeThemeLabel(activeTheme),
      scheme: t(activeTheme.scheme === 'light' ? 'settings.scheme.light' : 'settings.scheme.dark'),
    }));
    subtitleWrap.appendChild(subtitleEl);
    titleWrap.append(titleRow, subtitleWrap);
    brand.append(brandIcon, titleWrap);

    const headerActions = createTextEl('div', 'hakiaura-settings-header-actions');
    const reloadBtn = createTextEl('button', 'hakiaura-settings-icon-btn');
    reloadBtn.type = 'button';
    reloadBtn.title = t('settings.reloadThemes');
    reloadBtn.setAttribute('aria-label', t('settings.reloadThemes'));
    reloadBtn.innerHTML = ICONS.refreshCw;
    reloadBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      Hakiaura.reloadThemes();
    });
    const closeBtn = createTextEl('button', 'hakiaura-settings-icon-btn');
    closeBtn.type = 'button';
    closeBtn.title = t('settings.closeTitle');
    closeBtn.setAttribute('aria-label', t('settings.closeAria'));
    closeBtn.innerHTML = ICONS.close;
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

    const searchWrap = createTextEl('label', 'hakiaura-settings-nav-search');
    const searchIcon = createTextEl('span', 'hakiaura-settings-nav-search-icon');
    searchIcon.innerHTML = ICONS.search;
    searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'hakiaura-settings-search-input';
    searchInput.placeholder = t('settings.search.placeholder');
    searchInput.setAttribute('aria-label', t('settings.search.placeholder'));
    searchInput.value = searchQuery;
    searchInput.autocomplete = 'off';
    searchInput.spellcheck = false;
    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      closeActiveFontPicker();
      if (searchDebounce !== null) clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => {
        searchDebounce = null;
        if (!isOpen) return;
        if (searchQuery.trim()) renderSearchResults();
        else renderActiveTab();
      }, 100);
    });
    searchInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && searchQuery.trim()) {
        ev.preventDefault();
        ev.stopPropagation();
        if (searchDebounce !== null) {
          clearTimeout(searchDebounce);
          searchDebounce = null;
          renderSearchResults();
        }
        if (lastSearchResults.length > 0) {
          const first = lastSearchResults[0];
          const jumpQuery = searchQuery.trim();
          searchQuery = '';
          searchInput.value = '';
          pendingSearchHighlight = jumpQuery;
          activeTab = first.tab;
          saveTabPreference(activeTab);
          pendingTabTransition = true;
          updateNavState();
          renderActiveTab();
        }
      }
    });
    searchWrap.append(searchIcon, searchInput);
    nav.appendChild(searchWrap);

    for (const group of NAV_GROUPS) {
      const groupEl = createTextEl('div', 'hakiaura-settings-nav-group');
      groupEl.appendChild(createTextEl('div', 'hakiaura-settings-nav-group-label', t(group.labelKey)));
      for (const tab of TABS.filter((item) => item.group === group.id)) {
        const btn = createTextEl('button', `hakiaura-settings-nav-btn${tab.id === activeTab ? ' is-active' : ''}`);
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', tab.id === activeTab ? 'true' : 'false');
        btn.setAttribute('data-settings-tab', tab.id);
        const iconSpan = createTextEl('span', 'hakiaura-settings-nav-icon');
        iconSpan.innerHTML = ICONS[tab.icon] || '';
        const labelSpan = createTextEl('span', 'hakiaura-settings-nav-label', t(tab.labelKey));
        btn.append(iconSpan, labelSpan);
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          setActiveTab(tab.id);
        });
        groupEl.appendChild(btn);
        navButtons.set(tab.id, btn);
      }
      nav.appendChild(groupEl);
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
    if (searchQuery.trim()) renderSearchResults();
    else renderActiveTab();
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
    typographyDraft = null;
    isOpen = true;
    if (!getSystemFontsState()) requestSystemFonts(false);

    backdropEl = createTextEl('div', BACKDROP_CLASS);
    backdropEl.addEventListener('click', closeSettings);

    drawerEl = createTextEl('div', DRAWER_CLASS);
    drawerEl.setAttribute('role', 'dialog');
    drawerEl.setAttribute('aria-modal', 'true');
    drawerEl.setAttribute('aria-label', t('settings.trigger.aria'));
    drawerEl.addEventListener('click', (ev) => ev.stopPropagation());
    drawerEl.addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === 'f') {
        ev.preventDefault();
        searchInput?.focus();
        searchInput?.select();
      }
    });

    document.body.append(backdropEl, drawerEl);
    pendingTabTransition = true;
    renderDrawerContent();
    updateTriggerActiveState();
  };

  const toggleSettings = (tabId) => {
    if (isOpen) closeSettings();
    else openSettings(tabId);
  };

  // Mount entry 1: Titlebar right toolbar (available on conversation pages even when sidebar is collapsed)
  const syncToolbarEntry = () => {
    const toolbar = typeof Hakiaura.getActiveTitlebarToolbar === 'function'
      ? Hakiaura.getActiveTitlebarToolbar()
      : Array.from(document.querySelectorAll('[data-testid="pane-titlebar-toolbar"]')).find((tb) => {
          if (!tb.isConnected) return false;
          const r = tb.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }) || null;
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
    if (ev.key === 'Escape' && activeFontPicker?.isOpen?.()) {
      ev.preventDefault();
      ev.stopPropagation();
      closeActiveFontPicker();
      return;
    }
    if (ev.key === 'Escape' && isOpen && searchQuery && ev.target?.closest?.('.hakiaura-settings-nav-search')) {
      ev.preventDefault();
      ev.stopPropagation();
      searchQuery = '';
      if (searchInput) searchInput.value = '';
      if (searchDebounce !== null) {
        clearTimeout(searchDebounce);
        searchDebounce = null;
      }
      renderActiveTab();
      return;
    }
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

  const unsubscribeLocalConfig = Hakiaura.onLocalConfigUpdate?.((payload) => {
    if (!isOpen) return;
    if (payload?.error) {
      avatarPendingSlot = '';
      if (activeTab === 'identity') {
        setAvatarNotice(payload.error, true);
      } else if (activeTab === 'typography') {
        setTypographyNotice(t('settings.fonts.saveFailed', { error: payload.error }), true);
      } else {
        configImportPending = false;
        setConfigNotice(payload.error, true);
      }
      return;
    }
    if (payload?.notice) {
      configImportPending = false;
      setConfigNotice(t('settings.config.exported', { path: payload.notice }), false);
      return;
    }
    if (configImportPending) {
      configImportPending = false;
      setConfigNotice(t('settings.config.importSuccess'), false);
      return;
    }
    if (avatarPendingSlot) {
      const updatedSlot = avatarPendingSlot;
      avatarPendingSlot = '';
      setAvatarNotice(t('settings.avatars.updated', { slot: slotLabel(updatedSlot) }), false);
      return;
    }
    if (
      activeTab === 'typography' &&
      (document.activeElement?.closest?.('.hakiaura-settings-font-editor') || activeFontPicker?.isOpen?.())
    ) {
      return;
    }
    renderActiveTab();
  }) || null;

  const unsubscribeSystemFonts = Hakiaura.onSystemFontsUpdate?.((payload) => {
    systemFontsRequested = false;
    if (payload?.ok) refreshFontStatus();
    else if (isOpen && activeTab === 'typography') refreshFontStatus();
  }) || null;

  const unsubscribeUpdateCheck = Hakiaura.onUpdateCheckUpdate?.(() => {
    updateCheckRequested = false;
    if (isOpen && activeTab === 'about') renderActiveTab();
  }) || null;

  document.addEventListener('keydown', onKeyDown, true);
  Hakiaura.subscribeSync(syncEntries);
  Hakiaura.registerCleanup(() => {
    unsubscribeTheme();
    unsubscribeLocale?.();
    unsubscribeLocalConfig?.();
    unsubscribeSystemFonts?.();
    unsubscribeUpdateCheck?.();
    closeActiveFontPicker(true);
    clearAvatarNoticeTimer();
    clearTypographyNoticeTimer();
    clearConfigNoticeTimer();
    if (searchDebounce !== null) clearTimeout(searchDebounce);
    if (searchHighlightTimer !== null) clearTimeout(searchHighlightTimer);
    document.removeEventListener('keydown', onKeyDown, true);
    closeSettings(true);
    toolbarBtnEl?.remove();
    footerBtnEl?.remove();
    toolbarBtnEl = null;
    footerBtnEl = null;
    Hakiaura.registerSettingsController(null);
  });

  syncEntries();
})();
