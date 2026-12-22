/*
 * Hakiaura Dedicated Settings Entry & Modal Panel
 * - Mounts a crisp 4-point star trigger in both the titlebar toolbar and sidebar footer dock
 * - Shortcut: Ctrl+Shift+H (Cmd+Shift+H on macOS), Esc to close
 * - Manages Theme selection (dark/light), Hakimi mascot options, and quick workspace resets
 */
(() => {
  const Hakiaura = globalThis.__hakiaura;
  if (!Hakiaura) return;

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
    title.textContent = 'Hakiaura 设置';
    const subtitle = document.createElement('div');
    subtitle.className = 'hakiaura-settings-subtitle';
    subtitle.textContent = `当前配色：${activeTheme.label || activeTheme.name}（${activeTheme.scheme === 'light' ? '浅色' : '暗色'}）`;
    titleWrap.append(title, subtitle);
    brand.append(brandIcon, titleWrap);

    const headerActions = document.createElement('div');
    headerActions.className = 'hakiaura-settings-header-actions';

    const reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'hakiaura-settings-icon-btn';
    reloadBtn.title = '重新扫描主题目录';
    reloadBtn.setAttribute('aria-label', '重新扫描主题目录');
    reloadBtn.innerHTML = REFRESH_SVG;
    reloadBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      Hakiaura.reloadThemes();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hakiaura-settings-icon-btn';
    closeBtn.title = '关闭 (Esc)';
    closeBtn.setAttribute('aria-label', '关闭设置');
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

    // Section 1: Color Themes
    const themeSec = document.createElement('section');
    themeSec.className = 'hakiaura-settings-section';

    const themeHead = document.createElement('div');
    themeHead.className = 'hakiaura-settings-section-head';
    const themeTitle = document.createElement('div');
    themeTitle.className = 'hakiaura-settings-section-title';
    themeTitle.textContent = '配色方案';

    const filterGroup = document.createElement('div');
    filterGroup.className = 'hakiaura-settings-filter-group';
    for (const [key, text] of [
      ['all', `全部 (${allThemes.length})`],
      ['dark', '暗色'],
      ['light', '浅色'],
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

    for (const t of filteredThemes) {
      const isActive = t.id === themeState.activeId;
      const previewColors = Array.isArray(t.preview) && t.preview.length >= 4
        ? t.preview
        : ['#131a14', '#57b885', '#ebc975', '#dcead7'];

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `hakiaura-theme-card${isActive ? ' is-active' : ''}`;
      card.setAttribute('data-theme-id', t.id);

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

      const nameEl = document.createElement('div');
      nameEl.className = 'hakiaura-theme-name';
      nameEl.textContent = t.label || t.name;
      if (t.label && t.name && t.label !== t.name) {
        const sub = document.createElement('span');
        sub.className = 'hakiaura-theme-subname';
        sub.textContent = t.name;
        nameEl.appendChild(sub);
      }

      const badges = document.createElement('div');
      badges.className = 'hakiaura-theme-badges';
      const schemePill = document.createElement('span');
      schemePill.className = 'hakiaura-theme-pill';
      schemePill.textContent = t.scheme === 'light' ? 'Light' : 'Dark';
      badges.appendChild(schemePill);
      if (t.source === 'user') {
        const userPill = document.createElement('span');
        userPill.className = 'hakiaura-theme-pill';
        userPill.textContent = '自定义';
        badges.appendChild(userPill);
      }
      if (isActive) {
        const activePill = document.createElement('span');
        activePill.className = 'hakiaura-theme-pill is-active';
        activePill.textContent = '✓ 使用中';
        badges.appendChild(activePill);
      }

      headRow.append(nameEl, badges);
      meta.appendChild(headRow);

      if (t.description) {
        const desc = document.createElement('p');
        desc.className = 'hakiaura-theme-desc';
        desc.textContent = t.description;
        meta.appendChild(desc);
      }

      card.append(preview, meta);
      card.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (t.id !== themeState.activeId) {
          const sent = Hakiaura.setTheme(t.id);
          if (!sent && subtitle.isConnected) {
            subtitle.textContent = '请重启 Antigravity 以激活新版 Sidecar 实时主题切换桥';
          }
        }
      });
      grid.appendChild(card);
    }

    themeSec.appendChild(grid);

    // Model color harmonization mode selector (powered by themes/_models.jsonc)
    const modelModeCard = document.createElement('div');
    modelModeCard.className = 'hakiaura-settings-card';
    const rowModelMode = document.createElement('div');
    rowModelMode.className = 'hakiaura-settings-row';
    const rowModelTxt = document.createElement('div');
    rowModelTxt.className = 'hakiaura-settings-row-text';
    rowModelTxt.innerHTML =
      '<div class="hakiaura-settings-row-title">模型标识配色</div>' +
      '<div class="hakiaura-settings-row-desc">独立维护的模型色表，可选择随当前主题调和或保持鲜明固定标志色。</div>';
    const curModelMode = themeState.modelColorMode === 'vivid' ? 'vivid' : 'harmonized';
    const modeSeg = document.createElement('div');
    modeSeg.className = 'hakiaura-settings-seg';
    for (const [mKey, mLabel] of [
      ['harmonized', '随主题调和'],
      ['vivid', '鲜明固定色'],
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
            subtitle.textContent = '请重启 Antigravity 以激活新版 Sidecar 实时切换桥';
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
      mTitle.textContent = '哈基米桌面宠物';
      mHead.appendChild(mTitle);
      mascotSec.appendChild(mHead);

      const mCard = document.createElement('div');
      mCard.className = 'hakiaura-settings-card';

      // Row: Show Mascot
      const rowShow = document.createElement('div');
      rowShow.className = 'hakiaura-settings-row';
      const rowShowTxt = document.createElement('div');
      rowShowTxt.className = 'hakiaura-settings-row-text';
      rowShowTxt.innerHTML =
        '<div class="hakiaura-settings-row-title">显示哈基米状态小宠</div>' +
        '<div class="hakiaura-settings-row-desc">停靠在输入框右上角，随思考/执行/报错自动变换状态。</div>';
      rowShow.append(
        rowShowTxt,
        createSwitch(!mascotState.hidden, '显示哈基米状态小宠', (nextVisible) => {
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
        rowSkinTxt.innerHTML =
          '<div class="hakiaura-settings-row-title">宠物外观风格</div>' +
          '<div class="hakiaura-settings-row-desc">在硬边像素版与平滑 Q 版立绘之间随时切换。</div>';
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
      rowQuietTxt.innerHTML =
        '<div class="hakiaura-settings-row-title">安静专注模式</div>' +
        '<div class="hakiaura-settings-row-desc">关闭自动气泡与头顶飘字特效，只保留安静陪伴。</div>';
      rowQuiet.append(
        rowQuietTxt,
        createSwitch(Boolean(mascotState.quietMode), '安静专注模式', (nextQuiet) => {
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
    const readingCard = createSettingsSection('阅读与正文排版');
    appendPrefSwitchRow(readingCard, 'inkTextRender', true, '墨水屏纸墨文字润色', '采用 C 方案双层微渗墨、墨色光学补偿与对话静态微纸纹（代码与小字自动豁免）。');
    appendPrefSwitchRow(readingCard, 'streamInk', true, '流式文字水墨淡入', '基于浏览器原生 CSS.highlights 分阶淡入，零 DOM 包裹、零回流。');
    appendPrefSwitchRow(readingCard, 'readingLock', true, '上滚阅读锁与新输出胶囊', 'AI 长输出时上滚查看前文不被强行拽回底部，并提供排队消息撤回编辑。');
    appendPrefSwitchRow(readingCard, 'codeBlockFold', true, '长代码块防跳折叠', '已完成输出的 ≥48 行长代码块支持吸顶一键折叠并补偿滚动视口。');
    appendPrefSwitchRow(readingCard, 'singleTildeGuard', true, '单波浪线 (~) 误删修复', '自动视觉还原被误判为删除线的 ~100ms 范围与 ~/路径。');

    // Group 3b: Atmosphere & Visual Effects
    const atmosphereCard = createSettingsSection('氛围与视觉动效');
    appendPrefSwitchRow(atmosphereCard, 'composerHalftone', true, '输入框 Halftone 呼吸点阵光晕', '单通道 WebGL2 U 形半色调点阵，全程跟随当前模型色系，焦/失焦自动明暗切换，思考时附带外推波纹。');

    // Segmented selector for conversation background particles
    const rowParticles = document.createElement('div');
    rowParticles.className = 'hakiaura-settings-row';
    const rowPartTxt = document.createElement('div');
    rowPartTxt.className = 'hakiaura-settings-row-text';
    rowPartTxt.innerHTML =
      '<div class="hakiaura-settings-row-title">对话页背景轻粒子</div>' +
      '<div class="hakiaura-settings-row-desc">柔和林冠微尘漂浮，流式生成与窗口失焦时自动停帧并释放显存。</div>';
    const curPartMode = String(Hakiaura.getPref('convParticles', 'light'));
    const partSeg = document.createElement('div');
    partSeg.className = 'hakiaura-settings-seg';
    for (const [pKey, pLabel] of [
      ['off', '关闭'],
      ['light', '极轻'],
      ['normal', '标准'],
    ]) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = `hakiaura-settings-seg-btn${curPartMode === pKey ? ' is-active' : ''}`;
      pBtn.textContent = pLabel;
      pBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        Hakiaura.setPref('convParticles', pKey);
        renderDrawerContent();
      });
      partSeg.appendChild(pBtn);
    }
    rowParticles.append(rowPartTxt, partSeg);
    atmosphereCard.appendChild(rowParticles);

    // Group 3c: Efficiency & Interaction Tools
    const toolsCard = createSettingsSection('效率与交互工具');
    appendPrefSwitchRow(toolsCard, 'composerDrafts', true, '未发送草稿跨会话持久化', '按会话隔离保存输入框草稿，配编辑意图门禁防切换误清空。');
    appendPrefSwitchRow(toolsCard, 'homeStatsCard', true, '首页星标用量统计卡片', '点击首页四角星原位展开用量概览、模型分布、热力图与配额，点卡片返回或 Esc 收起。');
    appendPrefSwitchRow(toolsCard, 'contextMenu', true, '四区右键增强菜单', '提供复制 / 引用 / 侧边 /btw 追问与 Lexical 兼容操作（Shift+右键呼出原生）。');
    appendPrefSwitchRow(toolsCard, 'outlineNav', true, '提问大纲与 Alt+↑/↓ 跳轮次', '顶栏按需扫描当前对话提问目录，支持快捷跳转与一键折叠历史步骤。');

    // Section 4: Performance & Host Compatibility
    const perfSec = document.createElement('section');
    perfSec.className = 'hakiaura-settings-section';
    const perfHead = document.createElement('div');
    perfHead.className = 'hakiaura-settings-section-head';
    const perfTitle = document.createElement('div');
    perfTitle.className = 'hakiaura-settings-section-title';
    perfTitle.textContent = '性能治理与宿主兼容';
    perfHead.appendChild(perfTitle);
    perfSec.appendChild(perfHead);

    const perfCard = document.createElement('div');
    perfCard.className = 'hakiaura-settings-card';
    appendPrefSwitchRow(perfCard, 'perfTailwindReindex', true, 'Tailwind 样式重索引加速', '运行时优化宿主 .group 通配选择器，显著降低界面 hover 掉帧。');
    appendPrefSwitchRow(perfCard, 'perfOffscreenFreeze', true, '离屏历史动效冻结', '暂停滚出视口的历史轮次动画空转（始终保留最近 2 轮活跃区）。');
    appendPrefSwitchRow(perfCard, 'middleAutoscroll', true, '中键顺滑滚屏', '修复 Windows Chromium 下偶发卡顿的中键自由滚屏体验。');
    appendPrefSwitchRow(perfCard, 'sidebarFlip', true, '侧栏开合 FLIP 平滑过渡', 'Ctrl+B 切换侧栏时对正文区做合成层平移动画，告别瞬间硬跳。');
    appendPrefSwitchRow(perfCard, 'iframeThemeBridge', true, '插件与 MCP App 主题同步', '向 plugin:// 侧栏插件与已打开的 MCP App 实时广播当前 Hakiaura 主题。');
    appendPrefSwitchRow(perfCard, 'strictFocusGuard', true, '防输入框抢焦（点击外部正常失焦）', '点击输入框外时正常失焦并拦截宿主强行拉回焦点，需手动点回输入框或切换对话才重新聚焦。');
    perfSec.appendChild(perfCard);
    body.appendChild(perfSec);

    // Section 5: Workspace Quick Utilities
    const wsSec = document.createElement('section');
    wsSec.className = 'hakiaura-settings-section';
    const wsHead = document.createElement('div');
    wsHead.className = 'hakiaura-settings-section-head';
    const wsTitle = document.createElement('div');
    wsTitle.className = 'hakiaura-settings-section-title';
    wsTitle.textContent = '界面与快捷操作';
    wsHead.appendChild(wsTitle);
    wsSec.appendChild(wsHead);

    const wsCard = document.createElement('div');
    wsCard.className = 'hakiaura-settings-card';

    const rowPeek = document.createElement('div');
    rowPeek.className = 'hakiaura-settings-row';
    const rowPeekTxt = document.createElement('div');
    rowPeekTxt.className = 'hakiaura-settings-row-text';
    rowPeekTxt.innerHTML =
      '<div class="hakiaura-settings-row-title">重置悬浮侧栏宽度</div>' +
      '<div class="hakiaura-settings-row-desc">将左侧自动呼出抽屉恢复为默认 320px 宽度。</div>';
    const resetPeekBtn = document.createElement('button');
    resetPeekBtn.type = 'button';
    resetPeekBtn.className = 'hakiaura-settings-action-btn';
    resetPeekBtn.textContent = '恢复默认';
    resetPeekBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      try {
        localStorage.removeItem('hakiaura:peek-width');
        document.documentElement.style.removeProperty('--hakiaura-sidebar-peek-width-override');
      } catch {}
      resetPeekBtn.textContent = '已恢复 ✓';
      setTimeout(() => {
        if (resetPeekBtn.isConnected) resetPeekBtn.textContent = '恢复默认';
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
    pathSpan.textContent = `自定义主题目录：${userDir}`;
    pathSpan.title = `将自定义 .jsonc 主题文件放入 ${userDir} 即可自动热加载`;
    const shortcutHint = document.createElement('span');
    shortcutHint.textContent = '快捷键 Ctrl+Shift+H';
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
    drawerEl.setAttribute('aria-label', 'Hakiaura 设置');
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
      toolbarBtnEl.setAttribute('aria-label', 'Hakiaura 设置');
      toolbarBtnEl.title = 'Hakiaura 设置 (Ctrl+Shift+H)';
      toolbarBtnEl.innerHTML = STAR_SVG;
      toolbarBtnEl.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleSettings();
      });
    }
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
      existing.setAttribute('aria-label', 'Hakiaura 设置');
      existing.title = 'Hakiaura 设置 (Ctrl+Shift+H)';
      existing.innerHTML = STAR_SVG;
      existing.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        toggleSettings();
      });
      footer.appendChild(existing);
    }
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

  document.addEventListener('keydown', onKeyDown, true);
  Hakiaura.subscribeSync(syncEntries);
  Hakiaura.registerCleanup(() => {
    unsubscribeTheme();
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
