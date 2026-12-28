<div align="center">
  <img src="./assets/logo.svg" alt="Hakiaura Logo" width="112" height="112" />
  <h1>Hakiaura</h1>
  <p><em>给 Antigravity 桌面端换上一套会呼吸的多主题磨砂美学——从静谧苔藓深林，到午后暖奶窗光。</em></p>
  <p><strong>简体中文</strong> · <a href="./README.en.md">English</a></p>
</div>

敲代码和琢磨问题的时候，界面本来不该抢戏——但也不该冰冷干瘪。**Hakiaura**（`Haki` + `aura`）内置声明式深/浅色多主题引擎，既可以把原本紧绷的高反差面板沉进 `#131a14` 的**苔藓深林**里，也能一键切到奶白纸页配暮色靛紫与暖琥珀点缀的**午后暖奶**浅色主题，随时通过 `Ctrl+Shift+H` 或顶栏四角星入口打开专属设置中心切换与扩展；统一磨砂玻璃体系贯穿侧栏、命令面板与设置弹窗；正文画布铺着细密的建筑网格与随模型色系联动的双色光场，两侧悬着会随模型与状态自动换脸的 34px 柔方伴读双头像；输入框右角蹲着专属的猫耳粉金异瞳**哈基米**桌面小宠（默认 `72×68` 真像素版，可右键或在设置中心切换高清 Q 版），拥有 18 套专属工作/情绪姿势、独立动态猫耳猫尾与 Swarm 子代理迷你分身；新开一页空白对话，底下是随指尖泛起涟漪的粒子雾场，抬眼是一盏呼吸微亮的四角星和一句带终端闪烁光标逐字敲出的风趣语录——轻点四角星可原位切换为三页磨砂用量统计卡片，点空白处则会唤出哈基米立绘跟你打个照面，退场后再重新敲出下一句新的。

<p align="center">
  <img src="./docs/showcase/04-conversation.jpg" alt="Hakiaura 精致正文区与伴读双头像" width="100%" />
</p>

---

## 界面预览

### 1. 动态首页舞台 & 6% 金辉 SSR 彩蛋

WebGL2 四角星日冕噪点与 7,200 颗星屑粒子搭配独立展示字体的终端打字机名言抬头（发光方块光标逐字敲出、每 60 秒自动轮换 84 条风趣语录）；轻点抬头呼吸四角星可原位切换为**星曜轨道动态 Bayer 用量统计舞台**（优先对接 **Hakiprism** 主数据源，未安装时自动降级本地增量汇总；含 4 颗轨道 KPI 卡 + 26 周活动热力图 / 模型消耗分布 / 模型配额），点击空白处则以 GPU ASCII 星尘凝聚显影 4 款随机哈基米立绘，更有 6% 概率触发稀有限定**金辉 SSR Q 版抱星哈基米**彩蛋。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/01-home-stage.jpg" alt="动态首页与功能标注" width="100%" />
      <br /><sub><b>动态首页全景</b> · WebGL2 字符雾场、立绘彩蛋、星标用量统计与像素小宠</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/02-home-ssr.jpg" alt="5% 稀有限定金辉 SSR Q 版雙曜彩蛋" width="100%" />
      <br /><sub><b>5% 稀有限定彩蛋</b> · 点阵金芒渲染的 SSR Q 版雙曜</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/showcase/anim-home-stage.webp" alt="动态首页水波涟漪与立绘跃出实机演示" width="92%" />
  <br /><sub><b>实机动态演示</b> · 鼠标划出水波涟漪 → 轻点唤出哈基米立绘 → 潜回激起二次水波并无缝切换名言</sub>
</p>

---

### 2. 鼠标响应磨砂侧边栏

`Ctrl+B` 收起侧栏后释放整片沉浸阅读画布；指针靠近左缘即可丝滑呼出毛玻璃抽屉（支持拖拽调宽），悬浮覆盖而不挤占居中正文排版，左下角收纳为三图标极简底栏。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/03-sidebar-peek.jpg" alt="鼠标响应磨砂侧边栏功能标注" width="100%" />
      <br /><sub><b>磨砂侧边栏结构</b> · 边缘浮出、不挤占正文排版与三图标底栏</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-sidebar-peek.webp" alt="鼠标响应侧边栏丝滑呼出与收回动图" width="100%" />
      <br /><sub><b>实机交互演示</b> · 指针靠近左缘丝滑浮出，移回正文区自动收回</sub>
    </td>
  </tr>
</table>

---

### 3. 18 列元素周期表选模器

点击底部模型胶囊即可呼出 18 列化学元素周期表磨砂浮层：当前可用模型元素自动点亮，悬停即时预览简介并一步直达目标 `Effort` 思考强度档位（`Alt`/`Shift` 点击随时退回原生菜单）。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/05-periodic-table.jpg" alt="18 列元素周期表选模器功能标注" width="100%" />
      <br /><sub><b>周期表选模浮层</b> · 点亮可用模型元素 + 实时详情预览 + Effort 档位</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-periodic-table.webp" alt="元素周期表选模器悬停切换动图" width="100%" />
      <br /><sub><b>实机交互演示</b> · 依次滑过 Ne / C / H 动态切换预览卡与档位</sub>
    </td>
  </tr>
</table>

---

### 4. 哈基米 V4.5 桌面小宠（真像素 / 高清 Q 版双形态 · 18 态模块化分件）

专为 AGY 桌面端打造的模块化分层角色引擎：采用 `72×68` 原生像素画（96 色共享无损 WebP）与 `288×272` 高清 Q 版双独立管线（精灵资产独立存于 `assets/mascot/` 按需供给），配备 **4 态独立猫耳 + 4 态动态猫尾**、13 组自然随机眨眼与偷瞄、以及 23 枚 2× 像素头顶特效；通过 Sidecar 增量 Language Server 状态感知，精准演绎 **18 套专属姿势**（涵盖思考、敲代码、跑终端、捧书读源码、举放大镜搜索、举画笔画图、压行李箱 `/compact` 压缩上下文、挥星光指挥棒统领 Swarm/子代理并在输入框顶边贴地排开 3 态紫白虎斑哈基米小猫伴侣），还支持头顶摸头、渐进怒气 → 抱胸鼓腮生闷气 → 摸头二段哄好、切别家模型吃醋与切回 Gemini 原谅、拎后颈皮、投喂小鱼干、`Ctrl+滚轮` 缩放与安静专注模式。

<p align="center">
  <img src="./docs/showcase/06-mascot-menu.jpg" alt="哈基米桌面小宠与线性 SVG 右键菜单标注" width="84%" />
  <br /><sub><b>像素小宠 & 15px 线性 SVG 右键菜单</b> · 一键切换真像素版 / 高清 Q 版、投喂小鱼干、重置体型或开启安静模式</sub>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-mascot-pixel.webp" alt="哈基米真像素版互动动图" width="100%" />
      <br /><sub><b>真像素版（72×68 默认）</b> · 18 态分件猫耳猫尾 + 迷你分身 + 摸头/逗猫/哄好互动</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-mascot-chibi.webp" alt="哈基米高清 Q 版互动动图" width="100%" />
      <br /><sub><b>高清 Q 版（右键切换）</b> · 弹簧物理猫耳猫尾 + 粉金异瞳自然眨眼 + 全套工作/情绪演出</sub>
    </td>
  </tr>
</table>

---

## 它能给你带来什么

- **深浅双色系多主题引擎 & 统一磨砂玻璃**：内置**苔藓深林（暗色）**与**午后暖奶（浅色）**两套预设，所有界面与组件由 `presets/*.jsonc` 声明式编译，支持在 `~/.gemini/config/hakiaura/themes/` 放入自定义 JSONC 主题并热重载生效；统一的分层磨砂玻璃体系覆盖侧栏抽屉、`Ctrl+P` / `Ctrl+K` 命令面板、AGY 双栏设置弹窗、元素周期表与各类 Popover，配 `2px` 平滑滑动光标。
- **专属 Hakiaura 设置中心**：通过顶栏/侧栏底部的四角星图标、小宠右键菜单或快捷键 `Ctrl+Shift+H` 一键唤出，支持主题实时预览切换、深/浅色筛选、模型配色模式切换及哈基米小宠快捷控制；全量采用 `rem` 相对字号，随 AGY 宿主字体大小设置实时同步缩放。
- **独立模型标识配色注册表**：所有模型色与 18 列元素周期表色块从主题中解耦，由 `presets/_models.jsonc` 单一真源统一管理并按当前深/浅主题自动调和与派生，支持一键切换「**随主题调和**」与「**鲜明固定色**」，并支持 `~/.gemini/config/hakiaura/models.jsonc` 自定义覆盖。
- **精致正文画布、阅读流与多角色外侧伴读双头像**：OKLab 微噪点 + 12px 主题联动点阵与克制鼠标微光；半透轻雾主色淡染用户发言卡搭配 `34px` 柔方外侧双头像（主人玉边柔框 + 伴读头像，内置哈基米多模型 Neon / Carbon / Hydrogen / Helium / Argon / 思考 / 报错、Claude 娘 Opus / Sonnet / Haiku 与 DeepSeek 小鱼多角色自动换脸，支持 `~/.gemini/config/hakiaura/avatars/` 与 `avatars.json` 热加载覆盖）；内置 `CSS.highlights` 流式文字水墨淡入、上滚阅读锁、长代码块防跳折叠、单波浪线 `~` 误删修复、未发送草稿持久化、四区右键增强菜单、右侧栏文件/目录直链与提问大纲（`Alt+↑/↓`）。
- **不打扰的效率顺手件**：左上角主题双色浸染反重力拱翼 Logo 与悬浮玻璃胶囊底栏、`Ctrl+B` 收起后边缘悬停呼出的可拖拽侧栏抽屉、**右上角通用插件钉选栏**（在 `... → Plugins` 子菜单里一键 `📌` 钉选任意右侧面板插件，默认预钉 `Git Tree`，点击顶栏图标零闪烁开关并高亮激活态）、思考取消按钮主题色流动光环、以及思考块自动展开（不抢手动折叠的控制权）。
- **克制底栏控制台、Hakiprism 联动 HUD 与 18 态状态小宠**：未安装 Hakiprism 时底栏保持 AGY 原生圆环，检测到已启用 **Hakiprism** 时自动挂载三段式底栏遥测 HUD（速度 / Token / 上下文与额度浮层）；搭配 OffscreenCanvas WebGL2 Halftone 光晕、无头被动配额桥（`30-quota-bridge.js`）、`18` 列元素周期表选模器与 **18 态哈基米桌面小宠**（含 3 态贴地虎斑小猫伴侣）。严格遵循**仅窗口最小化/不可见时零空转**，多屏场景下 AGY 仍在前台可见而仅失焦时不冻结任何动态效果与状态同步。
- **专属的新对话首页舞台 & 星标用量统计舞台**：WebGL2 四角星日冕噪点 + 7,200 颗星屑粒子（随主题实时重绘色盘）+ 带发光方块光标的终端打字机风趣语录（84 条语录、60 秒自动轮换，仅英雄展示字独立于排版系统）；轻点抬头呼吸四角星原位淡入星曜轨道动态 Bayer 统计舞台（优先调用 **Hakiprism**，缺席自动降级本地增量汇总；含 **概览** 4 颗轨道 KPI 卡 + 26 周热力图 + 12 种随机计量文案、**模型** 消耗分布、**模型配额** 与贴右实时调参面板）；点击空白处则以 ASCII 星尘显影 4 款随机哈基米立绘与 6% 金辉 **SSR Q 版抱星** 彩蛋。
- **三层无状态配置与分区域中英混排引擎**：仓库内置预设统一收口于 `presets/`（含 `_typography.jsonc` 默认排版、`_models.jsonc` 模型色表与主题预设），个人覆盖全部统一收口至 `~/.gemini/config/hakiaura/`（`themes/`、`models.jsonc`、`typography.json`、`avatars.json`、`avatars/`），可丢弃运行时缓存统一落于 `~/.gemini/config/hakiaura/cache/`，插件目录彻底无状态、升级覆盖零冲突。

---

## 安装与技术速览

- **前置要求**：Antigravity 桌面端快捷方式带 `--remote-debugging-port=0` 启动（使本地生成 `DevToolsActivePort`）。
- **本地挂载**：在 `~/.gemini/config/plugins.json` 中指向源码根目录（在 Plugins Manager 内关闭 `Hakiaura` 会自动清场恢复原生界面）：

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

- **内部结构**（Node 22+ 零构建、零外部依赖，通过本地 CDP 注入并热重载，全插件统一 `hakiaura-` 命名空间隔离宿主样式）：
  - `presets/`：声明式 JSONC 主题预设（`moss-forest.jsonc` 暗色、`sunlit-cream.jsonc` 浅色）、独立模型配色注册表（`_models.jsonc`）与默认排版基线（`_typography.jsonc`）；用户可在 `~/.gemini/config/hakiaura/` 热加载覆盖
  - `locales/`：中英文双语语言包（`zh-CN.json`、`en.json`）
  - `styles/00~55-*.css`：纯结构 Token 与统一 `--hakiaura-z-*` 阶梯、全局原语、壳层与命令面板、对话流、输入区、组件、设置页与首页舞台样式（零硬编码主题色）
  - `scripts/00~70-*.js`：核心事件总线与共享工具/模型单源/偏好注册表（`00`～`05`）、边缘抽屉与顶栏插件钉选、平滑光标与思考块、正文精修与多角色头像、阅读流/草稿/大纲/水墨流式/右键菜单/文件直链、Hakiprism HUD 与被动配额桥、OffscreenCanvas Halftone 光晕、周期表、18 态小宠引擎、WebGL2 首页与轨道统计舞台、以及 Hakiaura 设置中心
  - `assets/`：插件图标（`logo.svg`）、多角色伴读头像（`avatars/`）、顶栏内联 SVG 图标（`toolbar-icons/`）、哈基米 18 态精灵与贴地小猫（`mascot/`）及首页 5 张 WebP 立绘（`home/`），重型二进制按需由 Sidecar 供给、不内联进脚本
  - `tools/`：统一离线守门脚本（`check-hakiaura.mjs`）、发版打包与校验脚本（`pack-release.mjs`）、宠物构建流水线（`mascot-pipeline/`）与头像抠图导出流水线（`avatar-pipeline/`）
  - `docs/showcase/`：README 展示图与实机动态 WebP
  - `~/.gemini/config/hakiaura/`：统一用户覆盖目录（`themes/`、`models.jsonc`、`typography.json`、`avatars.json`、`avatars/`）及可丢弃运行时缓存（`cache/`），与插件源码目录彻底解耦
  - `sidecars/hakiaura/`：模块化后台服务——主进程与 CDP 调度（`main.mjs`）、三层路径与迁移（`paths.mjs`）、共享 JSONC 与色彩数学（`jsonc.mjs`、`color-math.mjs`）、按需二进制资产库（`asset-store.mjs`）、Hakiprism 遥测/首页统计主源客户端（`prism-client.mjs`）、增量 LS 状态监控（`ls-monitor.mjs`）、本地降级统计汇总（`usage-rollup.mjs`）、主题编译（`theme-engine.mjs`）与排版/系统字体引擎（`typography.mjs`）

```bash
node sidecars/hakiaura/main.mjs --init-config             # 在 ~/.gemini/config/hakiaura/ 生成字体与头像覆盖模板
node sidecars/hakiaura/main.mjs --once                    # 立即编译并注入所有窗口
node sidecars/hakiaura/main.mjs --remove                  # 从窗口卸载全部样式与脚本
node sidecars/hakiaura/main.mjs --list-themes             # 列出全部内置与用户主题预设
node sidecars/hakiaura/main.mjs --set-theme sunlit-cream  # 切换并持久化指定主题
node sidecars/hakiaura/main.mjs --check-theme             # 校验所有主题对比度与硬编码色值
node sidecars/hakiaura/main.mjs --print-css               # 预览编译后的 typography CSS
node sidecars/hakiaura/main.mjs --inspect-fonts           # 检查各区域命中数量与实际字体
node tools/check-hakiaura.mjs --strict                    # 运行全仓 7 项离线架构质检
node tools/pack-release.mjs                               # 打发版包 hakiaura.tar.gz 并自动校验
```

---

## Credits & 致谢

**Hakiaura** 的诞生与演进离不开三位前辈开源作品的启发与慷慨协议（代码均为 MIT License）：

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)**（DSH 侧 `Claude Style`）— 给了整套桌面美学、桌面小宠互动形态与 WebGL2 飘雾字符水波场最重要的灵感与底层思路。
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)**（AGY 侧 `Claude Studio`）— 启发了 Antigravity 桌面端的诸多体验打磨方向；元素周期表选模器的数据与排布（`40-periodic-core.js`）、顶栏插件钉选的底层 React Fiber / Sidecar Bridge 思路（`15-toolbar-pins.js`）及被动读取宿主 Redux 缓存的零轮询设计均借鉴、衍生自该仓库。
- **[KCFindstr/hagemi-pet-agy](https://github.com/KCFindstr/hagemi-pet-agy)** — 启发了 Sidecar 增量 Language Server 状态监控（`ls-monitor.mjs`）、Swarm 子代理迷你分身、`/compact` 压缩后 `tokenBreakdown` 上下文修正与中位数 TTFT 统计，以及宠物渐进怒气哄好链与切模型吃醋等交互设计（Hakiaura 全部宠物美术均为自研双管线独立绘制，未挪用其 CC BY-NC-SA 美术素材）。

*注：首页随机彩蛋与桌面小宠所使用的 Gemini 娘 / 雙曜形象二次创作均仅用于本机个人桌面展示与非商业致敬。*
