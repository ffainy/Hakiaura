<div align="center">
  <img src="./assets/logo.svg" alt="Hakiaura Logo" width="112" height="112" />
  <h1>Hakiaura</h1>
  <p><em>把 Antigravity 的桌面端，收进一片安静、会呼吸的苔藓森林。</em></p>
  <p><strong>简体中文</strong> · <a href="./README.en.md">English</a></p>
</div>

敲代码和琢磨问题的时候，界面本来不该抢戏——但也不该冰冷干瘪。**Hakiaura**（`Haki` + `aura`）把原本紧绷的高反差面板沉进 `#131a14` 的深松针绿画布里，拿翡翠光和克制的暖金勾出分寸感：不常用的顶栏和侧栏安静退到毛玻璃后面，鼠标靠近才轻轻浮出来；正文画布铺着细密的建筑网格与随模型色系联动的林冠双色光场，两侧悬着会随模型与状态自动换脸的 34px 柔方伴读双头像；输入框右角蹲着专属的猫耳粉金异瞳**哈基米**桌面小宠（默认 `69×66` 真像素版，可右键切高清 Q 版），会自然眨眼、左右偷瞄和独立抖猫耳；新开一页空白对话，底下是随指尖泛起涟漪的苔藓粒子雾，抬眼是一盏微亮的四角星和一句恰到好处的话——点一下页面，哈基米会从雾里跳出来跟你打个照面，退场后再悄悄换一句新的。

<p align="center">
  <img src="./docs/showcase/04-conversation.jpg" alt="Hakiaura 精致正文区与伴读双头像" width="100%" />
</p>

---

## 界面预览

### 1. 动态首页舞台 & 5% 金辉 SSR 彩蛋

WebGL2 飘雾字符水波场搭配独立展示字体的亮苔藓粒子名言抬头；鼠标拂过即泛起翡翠涟漪，轻点空白处从雾线中浮出 3 款随机哈基米立绘，更有 5% 概率触发稀有限定**金辉 SSR Q 版雙曜**彩蛋。

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/01-home-stage.jpg" alt="动态首页与功能标注" width="100%" />
      <br /><sub><b>动态首页全景</b> · WebGL2 字符雾场、立绘、被动配额 HUD 与像素小宠</sub>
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

### 4. 哈基米 V3 桌面小宠（真像素 / 高清 Q 版双形态）

专为 AGY 桌面端打造的分层角色引擎：猫耳独立后置驱动（像素版 3 帧硬边像素耳 / Q 版弹簧物理耳）+ 自然随机眨眼与偷瞄 + 19 种 2x 像素头顶特效，覆盖 **12 大真实工作状态共 48 变体**，支持头顶划动摸头、戳一戳、4 连点炸毛哈气、拎后颈、投喂大米与安静专注模式。

<p align="center">
  <img src="./docs/showcase/06-mascot-menu.jpg" alt="哈基米 V3 桌面小宠与线性 SVG 右键菜单标注" width="84%" />
  <br /><sub><b>像素小宠 & 15px 线性 SVG 右键菜单</b> · 一键切换真像素版 / 高清 Q 版、投喂大米或开启安静模式</sub>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-mascot-pixel.webp" alt="哈基米真像素版互动动图" width="100%" />
      <br /><sub><b>真像素版（69×66 默认）</b> · 摸头满血复活 → 戳一戳 → 4 连戳炸毛哈气 → 投喂大米</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-mascot-chibi.webp" alt="哈基米高清 Q 版互动动图" width="100%" />
      <br /><sub><b>高清 Q 版（右键切换）</b> · 弹簧猫耳微动 → 摸头脸红冒爱心 → 戳一戳 → 端碗干饭</sub>
    </td>
  </tr>
</table>

---

## 它能给你带来什么

- **沉得下来的苔藓深林视感**：四层统一 Token 暗色色盘、磨砂毛玻璃侧栏与命令行面板（`Ctrl+Shift+P` / `Ctrl+K`）、微光聚焦输入框，加上 `2px` 翡翠平滑滑动光标。
- **精致正文画布与外侧伴读双头像**：`36px` 建筑细网格、顶边 `1px` 玻璃细高光、上下滚动羽化遮罩与随模型色系联动的林冠双色光场；品牌翠金光脊用户发言卡搭配 `34px` 柔方外侧双头像（主人暖金四角星徽章 + 哈基米 Sticky 伴读，随 Neon / Carbon / Hydrogen / 思考 / 报错自动换脸，窄屏自动内收避让，支持 `~/.gemini/config/hakiaura/avatars/` 热加载自定义覆盖）。
- **不打扰的效率顺手件**：自动隐身的左上角菜单与三图标极简底栏、`Ctrl+B` 收起后边缘悬停呼出的可拖拽侧栏抽屉、**右上角通用插件钉选栏**（在 `... → Plugins` 子菜单里一键 `📌` 钉选任意右侧面板插件，默认预钉 `Git Tree`，点击顶栏图标零闪烁开关并高亮激活态）、右移导航条与左侧衬线预览卡、以及思考块自动展开（不抢你手动折叠的控制权）。
- **只看一眼就够的小工具**：纯被动读取宿主缓存的双胶囊配额进度（零额外请求与轮询）、按 `18` 列化学元素周期表排布的模型选择器，外加默认 `69×66` 真像素 / 可一键切换高清 Q 版的**哈基米 V3 桌面小宠**。
- **专属的新对话首页舞台**：WebGL2 飘雾字符水波 + 独立展示字体的亮苔藓粒子名言抬头（不介入 `typography.jsonc`）；轻点任意处从雾线中浮出 3 款随机哈基米立绘（防连抽重复），还有 5% 概率掉出金辉 **SSR Q 版雙曜** 彩蛋。
- **分区域中英混排引擎**：在 `typography.jsonc` 里把 UI、正文、Markdown 标题、代码块与右侧 Git Tree 拆开微调，支持按字重分族映射、中文视觉缩放和热重载。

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

- **内部结构**（Node 22+ 零构建、零外部依赖，通过本地 CDP 注入并热重载）：
  - `styles/00~50-*.css`：色盘变量、壳层、对话流、输入区、组件与首页舞台样式
  - `scripts/00~60-*.js`：生命周期与观察器、边缘抽屉、顶栏插件钉选、正文精修与双头像、光标/思考块、被动配额、周期表、小宠状态机与 WebGL2 首页舞台
  - `assets/`：插件图标（`logo.svg`）、外侧伴读多状态头像（`avatars/`）、顶栏内联 SVG 图标（`toolbar-icons/`）、猫耳异瞳哈基米分层小宠素材（`mascot/`）与首页立绘资源（`home/`）
  - `docs/showcase/`：README 展示图与实机动态 WebP
  - `typography.jsonc`：分区域中英混排规则
  - `sidecars/ui_tweaks/`：CDP 监听注入、字体编译与主机退出看门狗

```bash
node sidecars/ui_tweaks/main.mjs --once           # 立即编译并注入所有窗口
node sidecars/ui_tweaks/main.mjs --remove         # 从窗口卸载全部样式与脚本
node sidecars/ui_tweaks/main.mjs --print-css      # 预览编译后的 typography CSS
node sidecars/ui_tweaks/main.mjs --inspect-fonts  # 检查各区域命中数量与实际字体
```

---

## Credits & 致谢

**Hakiaura** 的诞生离不开两位前辈开源作品的启发与慷慨协议（均为 MIT License）：

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)**（DSH 侧 `Claude Style`）— 给了整套桌面美学、桌面小宠互动形态与 WebGL2 飘雾字符水波场最重要的灵感与底层思路。
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)**（AGY 侧 `Claude Studio`）— 启发了 Antigravity 桌面端的诸多体验打磨方向；元素周期表选模器的数据与排布（`40-periodic-core.js`）、顶栏插件钉选的底层 React Fiber / Sidecar Bridge 思路（`15-toolbar-pins.js`）及被动读取宿主 Redux 缓存的零轮询设计均借鉴、衍生自该仓库。

*注：首页随机彩蛋与桌面小宠所使用的 Gemini 娘 / 雙曜形象二次创作均仅用于本机个人桌面展示与非商业致敬。*
