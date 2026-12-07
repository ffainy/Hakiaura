# Hakiaura

给 Antigravity 桌面端用的轻量独立 UI/UX 增强套件（原 `agy-ui-tweaks`，零构建、零外部依赖）：通过本地 Chrome DevTools Protocol (CDP) 端口将模块化 `styles/*.css`、`scripts/*.js` 与 `typography.jsonc` 热编译结果注入主窗口，保存即热重载。

## 目录结构

```text
styles/
  00-tokens.css        # 苔藓深林绿（Mossy Deep Forest Green）全局暗色色盘与动效变量
  10-shell.css         # 自动隐藏菜单栏、侧栏边缘悬停抽屉、三图标底栏、左栏分层、FastPick 与右栏
  20-conversation.css  # 右移对话导航条 + 毛玻璃预览卡、用户气泡、暖绿链接/代码块、思考块展开
  30-composer.css      # 现代苔藓浮窗输入区、平滑滑动光标（Smooth Caret）与极简被动配额胶囊
  40-widgets.css       # 元素周期表选模弹窗（Mossy 主题）与输入区右上角可换皮状态小宠
  50-home-stage.css    # 新对话首页互动舞台（WebGL2 字符水波 + Gemini 娘立绘 + 衬线名言抬头）
scripts/
  00-core.js           # 共享生命周期、统一 MutationObserver、React Fiber / 被动 Redux 读取与彻底卸载
  10-sidebar-peek.js   # 折叠侧边栏悬停抽屉（含拖拽调宽与 localStorage 记忆）+ 底栏三图标代理
  20-ux-polish.js      # 平滑滑动光标 + 思考块自动展开（尊重手动折叠）与高度释放
  30-mini-hud.js       # 极简被动配额百分比胶囊（仅读 Redux 缓存，零额外网络请求/轮询）
  35-model-badge.js    # 模型触发器图标与分组标识增强
  40-periodic-core.js  # 元素周期表数据与模型分组（MIT 衍生自 agy-claude-studio）
  41-periodic-selector.js # 点击模型选择器弹出元素周期表选模（Alt/Shift+点击直通原生菜单）
  50-mascot-assets.js  # 可插拔状态小宠皮肤注册表（含像素小螃蟹皮肤）
  50-mascot-whalegirl.js # 像素鲸娘（whalegirl）全彩 22 动作精灵图皮肤（默认启用）
  51-mascot.js         # 纯 DOM 状态机（发呆/思考/运行/报错/完工庆祝/摸摸拖拽交互，支持逐帧时长）
  59-home-hakimi-asset.js # Gemini 娘 / 雙曜多图随机池与 5% Q 版 SSR 彩蛋亮度蒙版资源
  60-home-stage.js     # 新对话首页互动舞台：苔藓字符水波（鼠标移动尾波+点击涟漪）与双模式 Gemini 娘随机/彩蛋登场
typography.jsonc       # 分区域中英混排 & 字体/字号/字重配置（Node 侧热编译）
```

## 默认自带的调整

- **苔藓深林绿独立暗色底座**：`#131a14` 深松针绿画布、`#101611` 侧栏、苔藓翡翠高亮 `#57b885` / `#72d19e` 与克制林间暖金 `#ebc975` 分组视觉层次，不依赖任何第三方主题插件。
- **左上角菜单栏自动隐藏**：`Antigravity / Workspace / View / Window` 默认透明隐藏，移入或聚焦/展开菜单时平滑淡入；其余标题栏区域照常拖拽。
- **折叠侧边栏边缘悬停浮出 & 极简底栏**：`Ctrl+B` 收起左侧栏后贴近左边缘滑出 `88%` 毛玻璃抽屉（支持拖右边缘 `240–520px` 记忆调宽）；隐藏顶部三大导航按钮，底部合并为 `Settings / Automations / Plugins` 三图标极简栏。
- **命令/搜索面板（FastPick）与右移导航条**：`Ctrl+Shift+P` / `Ctrl+K` 面板与前缀下拉框采用苔藓毛玻璃；对话轮次导航条移至右侧并将预览卡翻回左侧弹出。
- **现代输入区、平滑光标 & 极简 HUD**：输入区带聚焦翡翠光晕；`2px` 翡翠平滑滑动光标随输入丝滑滑行；极简胶囊仅在宿主已有被动配额缓存时展示剩余百分比。
- **元素周期表选模 & 状态小宠**：点击模型选择器呼出 18 列元素周期表选模弹窗（按住 `Alt` 或 `Shift` 点击可随时退回原生列表）；输入框右上角默认蹲守全彩 22 动作像素鲸娘（`whalegirl`，支持逐帧时长、喷水/爱心/竖大拇指互动），同时保留螃蟹皮肤可随时切换。
- **新对话首页互动舞台（苔藓水波 & Gemini 娘随机 / SSR 彩蛋 & Hakiaura 品牌名言抬头）**：仅在新对话空页自动挂载——底层为 WebGL2 飘雾字符水波场（鼠标滑过带出细碎尾波、点击荡开翡翠暖金涟漪、静置休眠零空转）；中央以放大发光的渐变四角星芒、金橙微光 `HAKIAURA` 落款与融入背景颗粒的亮苔藓色发光英文 AI/星辰名言替代原生 AGY 水印（整块抬头完全不拦截点击，点页面任意空白/文字区域都能召唤立绘，立绘出场时名言完全淡出让位，退场后自动静默切句再淡入）；点击后从波浪雾线中浮出随机 3 款 Gemini 娘立绘（星芒猫耳 / 双子星环 / 雙曜星图球，防连抽重复），另有 5% 极小概率触发 **SSR 金辉 Q 版雙曜** 弹跳彩蛋、双水花涟漪与暖金小标，每次在「双层高亮代码矩阵」与「半色调点阵」间交替出场。
- **分区域中英混排引擎（`typography.jsonc`）**：分离 UI 与正文/代码块/Markdown 预览/Git Tree 字体，支持 `latin + cjk`、`size-adjust` 与 `cjkWeights`。

## 前置条件与安装

Antigravity 桌面端需要开启本地调试端口（产生 `DevToolsActivePort` 文件，快捷方式加上 `--remote-debugging-port=0` 即可）。

推荐通过 `~/.gemini/config/plugins.json` 直接挂载源码目录（目录与插件 ID 保持 `agy-ui-tweaks`，在 Plugins Manager 中显示为 **Hakiaura**）：

```json
{
  "entries": [
    {
      "path": "G:/_dev",
      "include_only": ["agy-ui-tweaks"]
    }
  ]
}
```

## 日常使用与手动命令

- **热重载**：修改 `styles/*.css`、`scripts/*.js` 或 `typography.jsonc` 后，后台 sidecar 自动重新编译并注入所有窗口。
- **开关插件**：在 Plugins Manager 中关闭 `Hakiaura` 时，自动卸载全部样式、事件与 DOM 节点恢复原样。
- **常用 CLI**：

```bash
node sidecars/ui_tweaks/main.mjs --print-css
node sidecars/ui_tweaks/main.mjs --inspect-fonts
node sidecars/ui_tweaks/main.mjs --once
node sidecars/ui_tweaks/main.mjs --remove
```
