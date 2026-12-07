# AGY UI Tweaks

给 Antigravity 桌面端用的轻量界面微调插件：通过本地 Chrome DevTools Protocol (CDP) 端口把仓库里的 `custom.css` 和 `custom.js` 注入到主窗口，改完文件自动热重载。

## 默认自带的调整

- **左上角菜单栏自动隐藏**：`Antigravity / Workspace / View / Window` 默认透明隐藏，鼠标移到左上角、键盘聚焦或菜单展开时平滑淡入；标题栏其余区域照常拖拽。
- **折叠侧边栏边缘悬停浮出**：正常展开的左侧栏不受影响；按 `Ctrl+B` 收起侧边栏后，鼠标贴近窗口左边缘（36px 内）会以半透明毛玻璃悬浮抽屉滑出侧边栏（展开态启用 `86%` 不透明度 + `blur(24px)` 与内层透光，收回后释放模糊层；不透明度可通过 `:root` 的 `--agy-sidebar-peek-opacity` 调整），不挤压聊天区，移开自动收回（打开弹窗、输入文字或按住鼠标时不会误收）。抽屉默认宽 `320px`（可在 `custom.css` 修改 `--agy-sidebar-peek-width`），并支持拖动抽屉右边缘细条实时调宽（`240px–520px`，自动记住到 `localStorage`，双击右边缘恢复默认）。
- **左栏顶部导航隐藏 + 底部三图标极简栏**：隐藏左栏上方的 `New Conversation / Automations / Plugins` 三个大按钮及分割线（保留原生 DOM 不影响宿主与插件探活），让会话列表顶格展示；同时将底部 `Settings` 按钮去文本纯图标化，并在同一行并排放置 `Automations` 和 `Plugins` 两个代理图标按钮（含 `title` / `aria-label`、微缩放点击动效与激活态同步）。
- **左栏整体视觉与微交互重塑**：建立 `16px → 15px → 14px` 字号阶梯（`Projects` 毛玻璃吸顶标题配渐变小胶囊与底部呼吸留白、工作区分组头暖沙金色 + 极淡顶线分隔、树状垂直引导线）；会话行增加滑过右移 + 圆角药丸指示条、选中态方向渐变玻璃卡片、思考/运行中态呼吸脉冲亮色（颜色抽在 `:root` CSS 变量中），以及细窄隐形滚动条与弱化时间戳。
- **命令/搜索悬浮面板（FastPick）毛玻璃与动效美化**：针对 `Ctrl+Shift+P` / `Ctrl+K` 弹出的 `[data-testid="fastpick"]` 面板及其 `Commands / Conversations` 前缀下拉菜单（严格不波及其他弹窗），采用高对比度半透明毛玻璃（默认 89%/88% 不透明度 + 背景 `blur(4px)` 暗幕，可在 `:root` 调整 `--agy-fastpick-bg-opacity`）、平滑进退场动效、`15vh` 黄金垂直落点、`52px` 宽松搜索框与 `40px` 舒展列表行；`Ctrl+K` 会话选择器内对思考/运行中对话同步亮橙脉冲高亮，并用暖沙金区分工作区标签。
- **对话导航条右移 & 预览卡美化**：把对话轮次导航 rail（`[data-testid="conversation-navigator"]`）移到对话区右侧，避免跟左侧栏的悬停触发区打架，同时保持预览浮窗向左弹出不被右侧辅助面板遮挡；悬停预览卡升级为 `88%` 半透明毛玻璃（`blur(24px)`）、`15.5px` `仓耳明楷 W05` 衬线标题、宽松摘要与带分隔线的暖色元信息栏，支持双向 Fade-In / Fade-Out 淡入淡出且退场不闪跳。
- **分区域细粒度排版 & 中英混排引擎（`typography.jsonc`）**：在 Node 侧把 `typography.jsonc` 热编译为独立的 `<style id="agy-ui-tweaks-typography">`，将 **AGY 界面 UI**（顶栏、三大导航按钮、Workspace 分组头、会话列表、底部输入区/模型选择器/步数 Token 监视器、弹窗/终端）与 **会话区正文**（用户气泡、AI 非标题正文、Markdown 各级标题 `h1`–`h4`、行内代码、代码块、思考与工具条）完全分离；支持 `latin + cjk` 混排、`unicode-range` 分区、`size-adjust` 中英文视觉等比校准与 `cjkWeights` 字重映射，默认已配置 `仓耳明楷 W05` 大字号标题（`h1`–`h4` 为 `28 / 24 / 21 / 18.5px`）及代码区中文无回退宋体兜底。
- **会话正文配色与代码块对比度增强**：将 `claude-dark` / 亮色主题正文里的冷蓝超链接与文件引用胶囊替换为贴合暖色系的暖杏珊瑚橙（`#e08d58` / `#b85635`，胶囊带微底光与细描边），并拉开行内代码（暖调浅炭灰底 + 细边框）与代码块（沉降底色 + 圆角边框）的对比度及标题上下呼吸留白。
- **右侧辅助栏（Right Aux Pane）、文件预览与 Git Tree 统一对齐**：
  - 顶部标签条升级为暖玻璃选中胶囊 + 底部焦糖橙亮线指示器，补齐分隔线拖拽高亮与极细悬停隐形滚动条；
  - 把 `rightPane.preview` 严格限定为右侧代码查看器 / Monaco（`Maple Mono NF CN`、`15px`、`1.6` 行高 + 悬停行微亮），与 Markdown 文件预览（`.md-divider-spacing`）彻底解耦，让右边打开 `.md` 文件时同步使用 `仓耳明楷 W05` 大标题、`PingFang SC` 正文、暖杏链接与高对比代码块；
  - 同步细化 `agy-git-tree` iframe 排版分区（`gitTreeToolbar` / `gitTreeList` 强制 `Maple Mono NF CN`，`gitTreePreview` / `gitTreeDiff` 单独放大到 `14.5px / 1.66` 行高）。

不需要哪项，直接删改 `custom.css` / `custom.js` / `typography.jsonc` 就行，也可以往里面加自己的样式和脚本。

## 前置条件与安装

Antigravity 桌面端需要开启本地调试端口（产生 `DevToolsActivePort` 文件，开启调试模式或使用带调试端口的启动方式即可）。

推荐用 `~/.gemini/config/plugins.json` 直挂仓库目录，这样改 `custom.css` / `custom.js` 能直接热生效：

```json
{
  "entries": [
    {
      "path": "/path/to/agy-plugins",
      "include_only": ["agy-ui-tweaks"]
    }
  ]
}
```

也可以直接用 `agy plugin install /path/to/agy-ui-tweaks` 安装。Windows 下同样不要用 `mklink /J`。

## 日常使用与手动命令

- **热重载**：保存 `custom.css`、`custom.js` 或 `typography.jsonc` 后，后台 sidecar 会自动重新编译并注入所有已打开的 Antigravity 窗口。
- **开关插件**：在 Antigravity 的 Plugins Manager 里关掉 `AGY UI Tweaks` 时，sidecar 会自动清理已注入的样式、事件监听与 `<head>` 顺位观察器，恢复原样。
- **手动触发 / 排查 / 清理**：

```bash
# 预览当前 typography.jsonc 编译出的 CSS（不连 CDP）
node sidecars/ui_tweaks/main.mjs --print-css

# 查看各排版分区的 DOM 命中数量与当前生效字体（核对调参结果）
node sidecars/ui_tweaks/main.mjs --inspect-fonts

# 手动向所有已打开的 Antigravity 窗口注入一次
node sidecars/ui_tweaks/main.mjs --once

# 立刻移除所有窗口里注入的样式和脚本
node sidecars/ui_tweaks/main.mjs --remove
```
