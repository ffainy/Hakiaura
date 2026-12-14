<div align="center">
  <img src="./assets/logo.svg" alt="Hakiaura Logo" width="112" height="112" />
  <h1>Hakiaura</h1>
  <p><em>把 Antigravity 的桌面端，收进一片安静、会呼吸的苔藓森林。</em></p>
  <p><strong>简体中文</strong> · <a href="./README.en.md">English</a></p>
</div>

敲代码和琢磨问题的时候，界面本来不该抢戏——但也不该冰冷干瘪。**Hakiaura**（`Haki` + `aura`）把原本紧绷的高反差面板沉进 `#131a14` 的深松针绿画布里，拿翡翠光和克制的暖金勾出分寸感：不常用的顶栏和侧栏安静退到毛玻璃后面，鼠标靠近才轻轻浮出来；输入框右角蹲着可右键切皮肤的桌面小宠——除了默认上岗的雙曜哈基米（Q 版 / 像素双主题），也完整保留了全彩像素鲸娘 `whalegirl`，陪你发呆、思考冒星星或代码、敲键盘、开心撒花，戳一戳还有多种小反应；新开一页空白对话，底下是随指尖泛起涟漪的苔藓粒子雾，抬眼是一盏微亮的四角星和一句恰到好处的话——点一下页面，哈基米会从雾里跳出来跟你打个照面，退场后再悄悄换一句新的。

---

## 它能给你带来什么

- **沉得下来的苔藓深林视感**：独立暗色色盘、磨砂毛玻璃侧栏与命令行面板（`Ctrl+Shift+P` / `Ctrl+K`）、微光聚焦输入框，加上 `2px` 翡翠平滑滑动光标。
- **不打扰的效率顺手件**：自动隐身的左上角菜单与三图标极简底栏、`Ctrl+B` 收起后边缘悬停呼出的可拖拽侧栏抽屉、右移导航条与左侧衬线预览卡、以及思考块自动展开（不抢你手动折叠的控制权）。
- **只看一眼就够的小工具**：纯被动读取宿主缓存的双胶囊配额进度（零额外请求与轮询）、按 `18` 列化学元素周期表排布的模型选择器（`Alt`/`Shift` 点击随时退回原生菜单），外加支持右键切换并持久化的桌面小宠——内置**哈基米（Q 版）**、**哈基米（69×66 真像素版）**与 22 动作全彩像素鲸娘 `whalegirl`，哈基米双主题支持每状态 3–4 种随机变体动画（头上冒四色星、代码雨、星轨演算、炫大米、报错抖动等）与多种点击/连击互动反馈。
- **专属的新对话首页舞台**：WebGL2 飘雾字符水波 + 独立展示字体的亮苔藓粒子名言抬头（不介入 `typography.jsonc`）；轻点任意处从雾线中浮出 3 款随机 Gemini 娘立绘（防连抽重复），还有 5% 概率掉出金辉 **SSR Q 版雙曜** 彩蛋。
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
  - `scripts/00~60-*.js`：生命周期与观察器、边缘抽屉、光标/思考块、被动配额、周期表、小宠状态机与 WebGL2 首页舞台
  - `assets/`：插件图标（`logo.svg`）、哈基米双主题（Q 版 / 像素）与像素鲸娘小宠素材、以及首页 Gemini 娘立绘灰度资源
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

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)**（DSH 侧 `Claude Style`）— 给了整套桌面美学与互动舞台最重要的灵感；本项目借用了其中的全彩像素鲸娘（`whalegirl`）精灵图素材，并在此基础上参考衍生了 WebGL2 飘雾字符水波场的底层思路。
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)**（AGY 侧 `Claude Studio`）— 启发了 Antigravity 桌面端的诸多体验打磨方向；元素周期表选模器的数据与排布（`40-periodic-core.js`）及被动读取宿主 Redux 缓存的零轮询设计均借鉴、衍生自该仓库。

*注：首页随机彩蛋与桌面小宠所使用的 Gemini 娘 / 雙曜形象二次创作均仅用于本机个人桌面展示与非商业致敬。*
