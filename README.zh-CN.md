<div align="center">
  <img src="./assets/logo.svg" alt="Hakiaura Logo" width="112" height="112" />
  <h1>Hakiaura</h1>
  <p><em>给 Antigravity 桌面端换上一套会呼吸的多主题磨砂美学——从苔藓深林与深海珊瑚，到午后暖奶与海盐晨雾。</em></p>
  <p>
    <a href="https://github.com/ffainy/Hakiaura/releases"><img src="https://img.shields.io/github/v/release/ffainy/Hakiaura?color=57b885&style=flat-square" alt="Latest Release" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-ebc975?style=flat-square" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Node-22%2B-35865c?style=flat-square" alt="Node 22+" />
    <img src="https://img.shields.io/badge/Antigravity-Desktop-1b291e?style=flat-square" alt="Antigravity Desktop" />
  </p>
  <p><a href="./README.md">English</a> · <strong>简体中文</strong></p>
</div>

敲代码和琢磨问题的时候，界面本来不该抢戏——但也不该冰冷干瘪。**Hakiaura**（`Haki` + `aura`）内置声明式深/浅色多主题引擎，提供 **4 套内置主题**（**苔藓深林**、**深海珊瑚**、**午后暖奶**、**海盐晨雾**）与 **70 变量跨 iframe 主题/字体桥接**（`SEP-1865` + `hakiaura-theme-vars`），让 **Hakiprism**、**Git Tree** 等侧栏插件与宿主浑然一体；全部能力收口在全新设计的 **8 Tab 可折叠 Hakiaura 设置中心**（`Ctrl+Shift+H` 或顶栏四角星唤出）。统一分层磨砂玻璃体系贯穿边缘悬停侧栏、命令面板、设置弹窗与各类浮层；正文画布铺着细密的建筑微网格与随模型色系联动的双色光场，两侧悬着会随模型与状态自动换脸的 `34px` 多角色伴读双头像；输入框顶边贴地蹲着 **V5 柔和无黑框多帧像素小宠家族**（**3 角色 × 2 形态 = 6 套皮肤**：**Gemini**、**DeepSeek**、**Claude**，各含 `96×92` 半身与 `96×116` 垂腿坐姿），拥有 18 套动态工作/情绪姿势、3 只迷你伴侣分身与全新 Lucide 四图标快捷栏右键菜单；新开一页空白对话，默认进入**模块化 WebGL2 首页舞台**并**跟随当前主题**自动切换（苔藓/暖奶配星屑粒子雾场，深海/海盐配**星海跃鲸**舞台），也可轻点四角星原位翻出对接 **Hakiprism** 的**星曜轨道动态 Bayer 用量统计舞台**。

https://github.com/user-attachments/assets/ca547d9a-4ff7-4439-a93b-03834582f890

<p align="center">
  <sub><b>1080p · 60fps 高清满血版</b> · <a href="https://www.bilibili.com/video/BV1PF2mzrEY1/">前往 B 站观看（BV1PF2mzrEY1）</a></sub>
</p>

---

## 界面预览

> *说明：下方展示截图拍摄于 v2.1 时期（画面中含当时展示的 V4.5 / Q 版形态）。当前版本已升级为 4 套内置主题、模块化星屑 + 星海跃鲸首页舞台、V5 柔和像素多角色小宠（6 套皮肤）以及 8 Tab 可折叠设置中心。*

### 1. 动态模块化 WebGL2 首页舞台 & 6% 金辉 SSR 彩蛋

**模块化首页舞台注册表**默认开启**跟随主题**：**苔藓深林 / 午后暖奶**呈现 WebGL2 四角星日冕噪点与 7,200 颗交互星屑粒子搭配终端打字机名言抬头（支持独立首页 Hero 字体角色定制，每 60 秒轮换 84 条语录），**深海珊瑚 / 海盐晨雾**自动切换至**星海跃鲸**着色器舞台。在星屑舞台点击空白处，会以 GPU ASCII 星尘凝聚显影 4 款不重复立绘，更有 6% 概率触发稀有限定**金辉 SSR Q 版抱星**彩蛋。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/01-home-stage.webp" alt="动态 WebGL2 首页舞台" width="100%" />
      <br /><sub><b>动态首页舞台</b> · WebGL2 星屑粒子雾场、终端打字机语录与像素小宠</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/02-home-ssr.webp" alt="6% 稀有限定金辉 SSR Q 版抱星彩蛋" width="100%" />
      <br /><sub><b>6% 稀有限定彩蛋</b> · 点阵金芒渲染的金辉 SSR Q 版抱星立绘</sub>
    </td>
  </tr>
</table>

---

### 2. 星曜轨道用量统计舞台、4 主题引擎 & 8 Tab 设置中心

轻点首页呼吸四角星即可原位切入**星曜轨道动态 Bayer 用量统计舞台**（优先对接 **Hakiprism** 主数据源，未安装时自动降级本地增量汇总；含 4 颗轨道 KPI 卡、26 周活动热力图、轨道模型分布、模型配额与贴右实时调参面板）。随时按 `Ctrl+Shift+H` 唤出全新 **8 Tab 可折叠设置中心**（Lucide 线性图标导航、一键展开/收起、实时搜索及生态/更新/代理诊断），一键在 **4 套深浅主题**间热切，支持双语界面切换与「随主题调和 / 鲜明固定色」模型配色模式。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/03-orbital-stats.webp" alt="星曜轨道动态 Bayer 用量统计舞台" width="100%" />
      <br /><sub><b>星曜轨道用量统计舞台</b> · Hakiprism 联动模型消耗分布、26 周热力图与动态 Bayer 星云</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/04-sunlit-cream-settings.webp" alt="午后暖奶浅色主题与 Hakiaura 专属设置中心" width="100%" />
      <br /><sub><b>午后暖奶 & 专属设置中心</b> · 深浅主题一键热切、模型配色模式与自定义主题目录</sub>
    </td>
  </tr>
</table>

---

### 3. 鼠标响应磨砂侧边栏 & 18 列元素周期表选模器

`Ctrl+B` 收起侧栏后释放整片沉浸居中画布；指针靠近左缘即可丝滑浮出可拖拽调宽的毛玻璃抽屉，不挤占正文排版；右上角支持通用插件钉选（默认预钉 `Git Tree`，零闪烁开关并高亮激活态）。点击底栏模型胶囊即可呼出 **18 列化学元素周期表选模器**：可用模型元素自动点亮，悬停即时呈现旋转原子轨道与模型详情，并一步直达 `Effort` 思考强度档位（`Alt`/`Shift` 点击随时退回原生菜单）。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/05-sidebar-peek.webp" alt="午后暖奶主题下的鼠标响应磨砂侧边栏" width="100%" />
      <br /><sub><b>鼠标响应磨砂侧边栏</b> · 边缘悬停浮出零重排抽屉 & 顶栏插件钉选</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/06-periodic-table.webp" alt="18 列元素周期表选模器" width="100%" />
      <br /><sub><b>18 列元素周期表选模器</b> · 点亮可用模型元素、原子轨道动效与 Effort 档位</sub>
    </td>
  </tr>
</table>

---

### 4. 沉浸正文画布 & V5 多角色桌面小宠家族

正文画布融合 OKLab 微噪点点阵与随模型色系联动的林冠光场、翡翠金光脊用户卡与 `34px` 柔方外侧伴读双头像，自动在 **Gemini**、**Claude** 与 **DeepSeek** 之间实时换脸。输入框顶边贴地蹲着 **V5 柔和无黑框多帧像素小宠**——涵盖 **Gemini / DeepSeek / Claude** 3 位角色 × 半身（`96×92`）/ 垂腿坐姿（`96×116`）共 6 套皮肤，实时演绎 **18 套动态姿势**（思考、敲代码、跑终端、读源码、搜索、画图、`/compact` 压缩与 Swarm 子代理 **3 只迷你伴侣**），配有角色专属投喂食物、吃醋/哄好互动以及全新 **Lucide 四图标快捷栏右键菜单**（投喂 / 换动作 / 安静 / 缩放复位 + 角色/形态解耦切换）。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/07-conversation-avatars.webp" alt="沉浸正文画布与多角色伴读双头像" width="100%" />
      <br /><sub><b>沉浸画布 & 多角色伴读双头像</b> · 微网格光场、代码块精修与多角色实时换脸</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/08-mascot-chibi-clones.webp" alt="小宠与子代理伴侣（v2.1 截图）" width="100%" />
      <br /><sub><b>子代理伴侣（v2.1 截图）</b> · 当前版本已全面升级为 V5 柔和像素多角色皮肤</sub>
    </td>
  </tr>
</table>

---

### 5. 像素小宠形态 & 四段式 Hakiprism 联动遥测 HUD

V5 柔和像素管线为全部 6 套皮肤带来流畅无黑框的多帧精灵动画与配套迷你伴侣。底栏检测到已启用 **Hakiprism** 时，自动挂载自适应 **四段式遥测 HUD**（`速度` / `Token` / `上下文` / `额度`，窄屏优雅折叠），点击展开 **4-Tab 磨砂浮层**（实时速度曲线、缓存命中率、上下文分段占比、额度窗口，并支持一键直达 Hakiprism 对应侧栏子页）。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/09-mascot-pixel-clones.webp" alt="像素小宠形态与贴地像素伴侣" width="100%" />
      <br /><sub><b>像素小宠形态</b> · 18 套动态姿势与 3 只贴地伴侣分身</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/10-prism-hud.webp" alt="四段式 Hakiprism 联动遥测 HUD 与 4-Tab 浮层" width="100%" />
      <br /><sub><b>四段式 Hakiprism 遥测 HUD</b> · 速度 / Token / 上下文 / 额度与 4-Tab 磨砂浮层</sub>
    </td>
  </tr>
</table>

---

## 核心特性一览

- **4 套声明式深浅主题、统一磨砂玻璃 & 70 变量跨 iframe 桥接**：内置**苔藓深林（暗）**、**深海珊瑚（暗）**、**午后暖奶（浅）**、**海盐晨雾（浅）**四套预设（由 `presets/*.jsonc` 编译），支持向 `~/.gemini/config/hakiaura/themes/` 放入自定义 JSONC 主题热重载生效；通过 `SEP-1865` 与 `hakiaura-theme-vars` 同步广播 **70 个主题与排版变量**（含 `plugin://` Sidecar 首帧静态注入防闪烁），让 Hakiprism、Git Tree 及 MCP App 无缝融为一体。
- **8 Tab 可折叠设置中心（`Ctrl+Shift+H`）& 渲染层本地字体探测**：全新 Lucide 图标侧栏导航、可折叠 `<details>` 分组（含一键展开/收起与实时搜索）以及含生态状态、检查更新与代理泄露诊断的「关于」页；新增可继承的**左侧栏三层字体**与**首页 Hero 字体**角色，支持由用户手势触发 Chromium **`queryLocalFonts()`**（TTF/OTF/TTC `name` 表简繁解析 + 73 条静态中文字体别名并同步覆盖 Sidecar 回退），下拉中英文双语检索、显示已安装字重并在字重下拉中标注未安装的合成字重。
- **V6「活感」多角色桌面小宠家族**：**Gemini / DeepSeek / Claude** 3 角色 × 半身（`96×92`）/ 垂腿坐姿（`96×116`）共 6 套柔和无黑框多帧像素皮肤，每套扩至 **32 条精灵带（全 6 套共 192 条）** 与 **21 场景 × 3–7 变体（共 516 变体）**；内置非线性有机帧剧本、上下文权重导演（时段 / 思考与输出时长 / 任务后舒展喝茶小剧场 / 打字频率）、角色专属像素 FX 色板、**60%–150% 缩放下气泡与文字 1:1 清晰解耦**、生闷气/哄好/吃醋链以及 Lucide 四图标快捷栏右键菜单。
- **神经脉冲思考滑条、极光面包屑与统一浮层动效**：按各模型实际档位动态适配的磁吸**神经脉冲波形仪** Effort 滑条；顶栏**极光星芒流光舱**工作区面包屑（含思考中旋转流光环）；不挤压正文的悬浮 **Overview 面板**、清晰护眼侧栏字号排版，以及全站宿主弹出层与 8 套 Hakiaura 浮层统一的 `scale(0.96)` 双向进退场动效。
- **共享 FPS 动效节流器 & 真离屏零空转策略**：性能设置页提供紧凑单行 **`原生 / 60 / 45 / 30 / 24 / 15` FPS 上限**（`Hakiaura.motion`），基于 WAAPI 接管与共享 `setTimeout -> rAF` 时钟统一节流 37 个白名单无限状态动画、WebGL2 首页舞台、Halftone 主/Worker 循环与小宠精灵帧，严格跳过离屏冻结的历史轮次；窗口真正隐藏或最小化时彻底停表归零。
- **侧栏并行监控 & 未读提醒**：被动订阅 Redux `trajectorySummaries`（兼容 `BigInt` 时间戳 + DOM spinner 兜底），提供可选顶部**「进行中」动态分组**（`sidebarRunningGroup`，默认关）、运行态与**琥珀色待审批边框**（`sidebarRunningGlow`，默认关）、带 `MutationObserver` 守护的**窗口标题 `(N) ` 未读计数**（`windowUnreadBadge`，默认开），以及不改原生文本的等宽轻量 **`MM-DD` 创建日期前缀**（`sidebarDatePrefix`，默认关）。
- **零子进程 Git 分支条 & 输入体验微打磨**（默认全部关闭）：左侧顶边轻量 Git 分支与 Worktree 胶囊，常态**零 `git` 子进程**直读 `.git/HEAD` 与 `gitdir:`（走现有 CDP `__hakiauraBridge`，12s TTL / 64 项 LRU 缓存，自动避让右侧小宠），点击可筛选并切换本地分支（标注被其他 Worktree 占用分支）及一键跳 `Git Tree`；支持四重保护 + 手动展开记忆的 **MCP 工具卡片自动收起**（`autoCollapseMcpCards`），以及严格校验 `event.isTrusted === true` 的**超长粘贴自动转 `.txt` 附件**（`pasteLongTextAsFile`，`2000`/`4000`/`8000` 阈值，失败无损回退）。
- **独立模型标识配色注册表**：所有模型色与 18 列元素周期表色块从主题解耦，收口于 `presets/_models.jsonc`（可在 `~/.gemini/config/hakiaura/models.jsonc` 覆盖），按深/浅主题自动调和，并支持一键切换「**随主题调和**」与「**鲜明固定色**」。
- **正文阅读流与输入体验打磨**：OKLab 微噪点 + 12px 主题点阵与鼠标微光、`34px` 多角色伴读双头像（支持 `~/.gemini/config/hakiaura/avatars/` 热加载覆盖）、`CSS.highlights` 流式文字水墨淡入、`2px` 平滑滑动光标、OffscreenCanvas WebGL2 Halftone 输入光晕、权限按钮按模式着色、上滚阅读锁、长代码块防跳折叠、Review / Ask-Question 卡片与代码块对齐、未发送草稿持久化、四区右键增强菜单、右侧栏文件/目录 `@mention` 直链与提问大纲（`Alt+O` / `Alt+↑↓`）。
- **四段式 Hakiprism 遥测 HUD & 被动配额桥**：未安装 Hakiprism 时保持 AGY 原生圆环；检测到 **Hakiprism**（`v1.4.0+`）后自动升级为四段式底栏遥测胶囊（速度 / Token / 上下文 / 额度）+ 4-Tab 浮层，并支持直达 Hakiprism 侧栏子页（`audit` / `files` / `commands` / `fleet` / `browser`）。
- **高稳健 Sidecar & 三层无状态配置架构**：Windows `EPERM`/`EBUSY`/`EACCES` 退避重试原子写（`atomic-fs.mjs`）、环回请求 `agent: false` 与仅暴露变量名的 `NODE_USE_ENV_PROXY` 诊断；预设只读收口于 `presets/`，个人覆盖存于 `~/.gemini/config/hakiaura/`，可丢弃缓存位于 `~/.gemini/config/hakiaura/cache/`，升级覆盖零冲突。

---

## 安装指南

### 前置要求

启动 Antigravity 桌面端时在快捷方式附加 `--remote-debugging-port=0`，使本地生成 `DevToolsActivePort` 供 CDP 注入。

### 方式一：插件市场 / Release 安装（推荐）

通过 Antigravity 插件市场（已配置 `agy-market.json`）直接安装，或在 [GitHub Releases](https://github.com/ffainy/Hakiaura/releases) 下载最新版 `hakiaura.tar.gz`。

> **推荐搭配**：配合 **Hakiprism**（`v1.4.0+`）使用，解锁完整四段式底栏遥测 HUD 与首页星曜轨道统计主数据源。

### 方式二：本地源码目录挂载

在 `~/.gemini/config/plugins.json` 中指向 `Hakiaura` 所在父目录（在 Plugins Manager 内关闭 `Hakiaura` 会自动清场恢复原生界面）：

```json
{
  "entries": [
    {
      "path": "G:/_dev",
      "include_only": ["Hakiaura"]
    }
  ]
}
```

---

## 内部架构与常用命令

基于 **Node 22+** 零构建、零外部依赖，通过本地 CDP 注入并热重载，全插件统一 `hakiaura-` 命名空间隔离宿主样式：

- `presets/`：4 套声明式 JSONC 主题预设（`moss-forest.jsonc`、`abyssal-coral.jsonc`、`sunlit-cream.jsonc`、`sea-salt-mist.jsonc`）、独立模型配色注册表（`_models.jsonc`）与默认排版基线（`_typography.jsonc`）
- `locales/`：中英双语语言包（`en.json`、`zh-CN.json`）
- `styles/00~55-*.css`：纯结构 Token 与 `--hakiaura-z-*` 阶梯、全局原语、壳层与侧栏监控、对话流、输入区与 Git 胶囊、组件、页面、设置中心与首页舞台样式（零硬编码主题色）
- `scripts/00~70-*.js`：核心总线与 Git/字体桥（`00`–`02`）、本地字体探测（`03-local-fonts.js`）、宿主性能与 `Hakiaura.motion` 节流器（`05-host-perf.js`）、边缘抽屉与侧栏并行监控（`10`–`11`）、壳层与顶栏插件钉选（`12`–`18`）、平滑光标 / 思考块 / 可信长粘贴转附件（`20`–`23`）、正文精修、阅读流与 MCP 自动折叠、草稿 / 大纲 / 氛围（`24`–`29`）、被动配额桥与四段式 Hakiprism HUD（`30`–`31`）、流式水墨 / 左侧 Git 胶囊 / Halftone 光晕 / 跨 iframe 兼容 / 右键菜单 / 文件直链（`32`–`39`）、18 列周期表（`40`–`41`）、6 套 V5 小宠皮肤与引擎（`50`–`51`）、模块化 WebGL2 首页舞台（星屑 / 星海跃鲸）与轨道统计（`59`–`62`）、以及 8 Tab 可折叠设置中心（`70-hakiaura-settings.js`）
- `sidecars/hakiaura/`：模块化后台服务——主进程与 CDP 调度（`main.mjs`）、Windows 退避原子写（`atomic-fs.mjs`）、零子进程 Git 上下文读取（`git-context.mjs`）、三层路径管理（`paths.mjs`）、共享 JSONC 与色彩数学（`jsonc.mjs`、`color-math.mjs`）、按需二进制资产库（`asset-store.mjs`）、Hakiprism 客户端（`prism-client.mjs`）、增量 LS 状态监控（`ls-monitor.mjs`）、本地降级统计汇总（`usage-rollup.mjs`）、多主题编译（`theme-engine.mjs`）与支持继承的排版引擎（`typography.mjs`）
- `assets/`：插件图标（`logo.svg`）、多角色伴读头像（`avatars/`）、顶栏内联 SVG（`toolbar-icons/`）、6 套 V5 柔和像素小宠精灵与迷你伴侣（`mascot/`）及首页 5 张 WebP 立绘与跃鲸图集（`home/`），按需由 Sidecar 供给
- `tools/`：统一离线架构守门脚本（`check-hakiaura.mjs`）、i18n 校验（`check-i18n.mjs`）、发版打包校验脚本（`pack-release.mjs`）与可复用美术管线（`mascot-pipeline/`、`avatar-pipeline/`）

```bash
node sidecars/hakiaura/main.mjs --init-config             # 在 ~/.gemini/config/hakiaura/ 生成字体与头像覆盖模板
node sidecars/hakiaura/main.mjs --once                    # 立即编译并注入所有窗口
node sidecars/hakiaura/main.mjs --remove                  # 从窗口卸载全部样式与脚本
node sidecars/hakiaura/main.mjs --list-themes             # 列出全部内置与用户主题预设
node sidecars/hakiaura/main.mjs --set-theme sunlit-cream  # 切换并持久化指定主题
node sidecars/hakiaura/main.mjs --check-theme             # 校验所有主题对比度与硬编码色值
node sidecars/hakiaura/main.mjs --print-css               # 预览编译后的 typography CSS
node sidecars/hakiaura/main.mjs --inspect-fonts           # 检查各区域命中数量与实际字体
node tools/check-hakiaura.mjs --strict                    # 运行全仓离线架构质检
node tools/pack-release.mjs                               # 打发版包 hakiaura.tar.gz 并自动校验
```

---

## Credits & 致谢

**Hakiaura** 的诞生与演进离不开四位前辈开源作品的启发与慷慨协议（代码均为 MIT License）：

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)**（DSH 侧 `Claude Style`）— 给了整套桌面美学、桌面小宠互动形态与 WebGL2 飘雾字符水波场最重要的灵感与底层思路。
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)**（AGY 侧 `Claude Studio`）— 启发了 Antigravity 桌面端的诸多体验打磨方向；元素周期表选模器的数据与排布（`40-periodic-core.js`）、顶栏插件钉选的底层 React Fiber / Sidecar Bridge 思路（`15-toolbar-pins.js`）及被动读取宿主 Redux 缓存的零轮询设计均借鉴、衍生自该仓库。
- **[KCFindstr/hagemi-pet-agy](https://github.com/KCFindstr/hagemi-pet-agy)** — 启发了 Sidecar 增量 Language Server 状态监控（`ls-monitor.mjs`）、Swarm 子代理伴侣、`/compact` 压缩后 `tokenBreakdown` 上下文修正与中位数 TTFT 统计，以及宠物渐进怒气哄好链与切模型吃醋等交互设计（Hakiaura 全部宠物美术均为自研管线独立绘制，未挪用其 CC BY-NC-SA 美术素材）。
- **[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)** — 启发了 Windows 退避原子写（`atomic-fs.mjs`）、环回代理环境变量泄露诊断、Chromium `queryLocalFonts()` 中文字体 `name` 表解析（`03-local-fonts.js`）、WAAPI 共享 FPS 节流（`Hakiaura.motion`）、侧栏并行监控与窗口标题未读提醒（`11-sidebar-monitor.js`），以及零子进程 `.git/HEAD` 与 Worktree 感知条（`git-context.mjs`）。

*注：首页随机彩蛋与桌面小宠所使用的 Gemini 娘 / 哈基米形象二次创作均仅用于本机个人桌面展示与非商业致敬。*
