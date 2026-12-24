# Hakiaura UI 视觉精修方案

> 目标：**漂亮 / 优雅 / 清晰 / 丝滑**。  
> 范围：全局磨砂玻璃·阴影·圆角规范、Hakiaura 设置中心视觉重设计、字体分区自定义重构、全站微动效。  
> 约束：所有改动必须同时适用于 **苔藓深林（暗色）** 与 **午后暖奶（浅色）** 两套主题，颜色一律走主题编译 Token，不在 CSS 中硬编码主题色。

---

## 0. 现状诊断

### 0.1 磨砂玻璃「重、实、脏」

- `theme-engine.mjs` 中暗色浮层填充约 `78%`、模态约 `80%` 不透明度，同时叠加 `blur(48px) saturate(1.7)`，导致背景几乎无法透出，观感接近实心色块。
- 阴影过深：暗色模态使用 `0 28px 74px rgba(shadow, 0.70)` + 二层 `38%` 深影，浮层达 `0.62 / 0.34`。
- 嵌套过厚：外层玻璃内部还有 `glass-inner-bg`（暗色 `64%`）、`glass-control-bg`（`66%`）、`glass-content-bg`（`88%`）等多层不透明衬底，叠加后完全失去通透感。
- 多个样式文件各自书写 `backdrop-filter` / 阴影字面量，并存在 `!important` 互相覆盖，难以统一调参。
- 边框过亮过粗（tint `20%–22%`）并叠加内圈 `inset` 描边，边界显得厚重。

### 0.2 设置中心缺少设计感

- 左侧导航只有纯文字，无图标、无分组、无活跃指示动效。
- 卡片使用不透明衬底 + 投影，像简陋后台表单；行与行缺少 hover 反馈。
- 搜索框挤在头部右侧；页面切换无过渡。

### 0.3 字体分区规则模糊

- 两套概念命名重叠：`families`（`ui / prose / heading…`）与 `zones`（`global.ui / conversation.prose / conversation.headings…`）互相交叉，用户难以理解「改角色」和「改区域」的关系。
- 继承链不明确：`null` 的语义、`headings` 与 `h1–h4` 的叠加关系、`cjk` 与 `cjkWeights` 的优先级没有在界面中表达。
- 设置界面只暴露了 40+ 个区域中的 10 个，且全部平铺显示 5 个输入框，没有覆盖状态与恢复入口。

### 0.4 缺少丝滑动效

- 全站 `transition` 时长与缓动各写各的，没有统一的 Motion Token。
- 缺少按钮 hover 上浮 / active 压缩、导航图标位移、卡片 hover 反馈、Tab 内容切换过渡、分段控件滑块等微交互。
- `prefers-reduced-motion` 仅在 3 个样式文件中处理，覆盖不全。

---

## 1. 全局材质规范（阴影 / 磨砂玻璃 / 圆角）

### 1.1 材质三档

| 层级 | 用途 | 填充 | 模糊 | 边框 / 高光 | 阴影 |
|---|---|---|---|---|---|
| **L1 Surface** | 设置页卡片、分组容器、内嵌列表 | 低透明叠色（`glass-inner-bg`），**不使用 `backdrop-filter`** | 无 | 1px 极淡分隔线 | 无投影 |
| **L2 Float** | 侧栏抽屉、周期表、Popover、右键菜单、统计卡、浮框、小宠菜单 | 暗 `~58%` / 浅 `~68%` 中性混色 + 顶部柔光渐变 | `blur(24px) saturate(1.45)`（浅色 `1.35`） | `1px` tint 低透明边框 + `inset 0 1px 0` 高光 | 暗：`0 18px 50px -18px rgba(shadow,.42), 0 2px 8px rgba(shadow,.16)`；浅：`0 16px 40px -16px rgba(shadow,.14), 0 2px 6px rgba(shadow,.06)` |
| **L3 Modal** | Hakiaura 设置、AGY 原生设置弹窗、命令面板 | 同 L2，透明度再低 4–6% | `blur(32px) saturate(1.5)`（浅色 `1.35`） | 同上 | 暗：`0 28px 80px -24px rgba(shadow,.55), 0 6px 18px rgba(shadow,.20)`；浅：`0 24px 64px -20px rgba(shadow,.18), 0 6px 16px rgba(shadow,.07)` |

规则：

1. **只有最外层玻璃元素使用 `backdrop-filter`**；内部控件/卡片只用半透明叠色，避免「玻璃套玻璃」带来的沉重感与额外合成开销。
2. 玻璃基底从画布色与表面色做中性混合，主题强调色只用于选中态、图标、焦点环与极细光效。
3. 遮罩 `scrim`：暗色 `0.30`，浅色 `0.16`，让背景模糊色适度透出。
4. 所有玻璃 Token 仅在 `sidecars/ui_tweaks/theme-engine.mjs` 派生，样式文件只消费 `var(--hakiaura-glass-*)`。
5. 覆盖面板：侧栏 peek 抽屉、fastpick 命令面板、Hakiaura 设置、AGY 设置页、元素周期表、模型/配额 Popover、右键菜单、小宠菜单与气泡、首页统计卡、悬浮输入栏、Toast、Tooltip。

浅色主题特别注意：

- 浅色背景明亮，玻璃需要略高不透明度保可读性，但阴影必须显著轻于暗色（使用暖棕 `shadow` 色低透明漫射影），避免发灰发脏；
- 边框在浅色下采用 `tint` `14%` 左右，配合白色顶高光即可形成干净的纸面浮层。

### 1.2 圆角体系

| Token | 值 | 用途 |
|---|---|---|
| `--hakiaura-radius-xs` | 6px | 快捷键、徽章、小 chip |
| `--hakiaura-radius-sm` | 8px | 小图标按钮、微控件 |
| `--hakiaura-radius-md` | 10px | 输入框、分段控件、按钮 |
| `--hakiaura-radius-lg` | 14px | 内嵌卡片、Popover、分组 |
| `--hakiaura-radius-xl` | 18px | 模态、抽屉、统计卡 |
| `--hakiaura-radius-overlay-md` | 14px | 浮层菜单 / 气泡 |
| `--hakiaura-radius-overlay-lg` | 18px | 模态 / 命令面板 |
| `--hakiaura-radius-pill` | 9999px | 胶囊、开关轨道 |

同心规则：子元素圆角 = 父容器圆角 − 内边距。

### 1.3 阴影

- 统一为柔和漫射阴影；暗色避免超过 `0.6` 的集中重影。
- 内嵌卡片原则上不加投影，靠底色与分隔线分层。
- `--hakiaura-card-shadow-sm/md` 同步减重，仅用于可交互卡片 hover 反馈。

---

## 2. 设置中心重设计

### 2.1 左栏导航

- 6 个一级 Tab 配 1.75px 线性 SVG 图标（外观 / 头像与角色 / 阅读与输入 / 氛围与首页 / 性能与兼容 / 配置与关于），与品牌星标统一描边语言。
- 分组小标题：「个性化」「系统」。
- 活跃项：圆角胶囊底 + 主色左边光条（`::before` 缩放展开）+ 图标着色 + 文字加粗；hover 时图标轻移、背景淡入。
- 搜索框移入导航顶部，带搜索图标，支持 `Ctrl+F` 聚焦；移动端仍可用。
- 头部关闭按钮改用线性 SVG 图标。

### 2.2 内容区

- 页面顶部提供统一 Page Head（标题 + 说明文案 + 「重置本页」）。
- Tab 切换内容带 `opacity + translateY(6px)` 140–180ms 过渡。
- 卡片采用 L1 Surface：14px 圆角、低透明叠色、淡边框、无投影；行 hover 有 `3–4%` 浅色反馈。
- 主题卡片：hover 上浮 2px、边框亮起、预览轻微放大；当前主题显示主色描边与轻盈光晕。
- 头像卡片、字体卡片、按钮、开关、分段控件统一改为 Motion Token 驱动的过渡。
- 窄屏 `<720px`：导航变顶部横向滚动图标胶囊条，隐藏分组标题。

---

## 3. 字体分区自定义重构

### 3.1 两层模型

**第一层：字体角色（Font Roles，7 个）** —— 可复用的字体配方：

`ui` 界面、`prose` 对话正文、`heading` 标题、`code` 代码、`stats` 元信息/统计、`composerInput` 输入框、`rightPane` 右侧栏。

每个角色 = 拉丁主字体 + 中文主字体 + 兜底字体 + 高级项（按字重映射、CJK 缩放/基线）。  
修改主字体时，若默认存在 `latinWeights / cjkWeights`，自动将其置空以确保新字体立即生效（配置文件与界面提示保持一致）。

**第二层：应用区域（Zones，按界面位置分 6 组）**：

1. 全局（全局 UI、全局代码）
2. 顶栏与侧栏（菜单、面包屑、工具栏、导航按钮、快捷键、分组标题、工作区标题、会话行、徽章、底栏）
3. 对话（用户气泡、用户元信息、正文、强调、引用、表格、标题总控、h1–h4、行内代码、代码块、思考条、工具调用、系统消息）
4. 输入栏（输入框、占位符、模型选择、权限、状态监控、底栏按钮）
5. 右侧栏（标签、原生预览、Git Tree 工具栏/列表/预览/Diff）
6. 弹层与辅助（菜单、对话框、悬浮卡、Monaco、终端）

继承优先级（自高到低）：

```
区域显式覆盖 → 区域所属分组 / 全局同名字段 → 宿主原生样式
```

- 未覆盖字段在 UI 中以占位符显示继承值/默认值，不写入 `.config/typography.json`；
- 每个区域可一键清除覆盖；只写差异字段，删除覆盖键而非写 `null`；
- 编译器支持常见别名路径（如 `conversation.heading` → `conversation.headings`、`conversation.body` → `conversation.prose`、`composer.editor` → `composer.input`），旧配置无需迁移。

### 3.2 编辑器界面

- 顶部：总开关、状态提示、说明、可折叠「实时预览」卡（标题/正文/代码/等宽元信息样张）。
- 「字体角色」：7 张紧凑卡片，显示当前字体样张、覆盖小圆点与高级折叠项。
- 「区域微调」：6 个折叠分组，每组显示已覆盖数量；每个区域可折叠，展开后显示 5 个字段（占位符为继承/默认值）、已覆盖状态与单区域「恢复此行」。
- 原始配置路径与「恢复全部字体覆盖」保留。
- 中英双语文案同步补齐。

---

## 4. 动效系统

### 4.1 Motion Tokens

| Token | 值 | 用途 |
|---|---|---|
| `--hakiaura-dur-fast` | 120ms | hover、颜色、焦点 |
| `--hakiaura-dur-base` | 180ms | 按钮、开关、分段、Tab |
| `--hakiaura-dur-enter` | 260ms | 浮层/模态进入 |
| `--hakiaura-dur-exit` | 140ms | 退出 |
| `--hakiaura-ease-smooth` | `cubic-bezier(0.22, 1, 0.36, 1)` | 默认缓出 |
| `--hakiaura-ease-spring` | `cubic-bezier(0.16, 1, 0.3, 1)` / 回弹用 | 开关拨钮、进入 |
| `--hakiaura-ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | 退出 |
| `--hakiaura-press-scale` | `0.97` | 点击压缩 |

### 4.2 交互原语

- 按钮：hover 轻微上浮 `translateY(-1px)` / 提亮；active `scale(.97)`。
- 列表行 / 菜单项 / 搜索结果：背景 120ms 淡入。
- 开关：轨道颜色过渡，拨钮弹性滑动，active 微压缩。
- 分段控件：hover/active 过渡，激活项轻盈浮起。
- 输入框：focus 外圈 2px 主色柔光展开。
- 模态：进入 `opacity + scale(.97→1) + translateY`，背景淡入；退出更快。
- 主题卡 / 头像卡 / 字体卡：hover 上浮 + 边框亮起。
- 导航项：图标微移 + 指示条展开。
- 全局 `prefers-reduced-motion: reduce` 关闭动画与过渡。
- 只动画 `transform / opacity / color / background-color / border-color / box-shadow` 等低成本属性。

---

## 5. 阶段划分与提交计划

每阶段独立提交、可单独回滚与验证。

| 阶段 | 提交 | 内容 | 验收 |
|---|---|---|---|
| P0 | `docs(ui): add visual refinement plan` | 本方案文档 | 文档入库 |
| P1 | `feat(theme): refine frosted glass, shadow and radius tokens` | 三档玻璃重算、暗/浅独立调参、圆角与阴影收敛、去除散落硬编码模糊/阴影、Motion Token、全局 reduced-motion | `--check-theme` 通过；暗/浅面板通透轻盈 |
| P2 | `feat(settings): redesign settings center visuals` | 左栏图标/分组/活跃动效、搜索移入导航、Page Head、卡片列表化、主题卡/头像卡/控件视觉、Tab 过渡、窄屏适配、i18n | 6 个 Tab 功能不回归，中英文案完整 |
| P3 | `refactor(typography): clarify role and zone model` | 两层模型文档化、别名兼容、设置页角色卡 + 6 组折叠区域 + 继承占位 + 单区域恢复 + 覆盖标记、i18n | 旧 `.config/typography.json` 兼容；只写差异字段 |
| P4 | `feat(motion): add unified hover and press micro-interactions` | 全局按钮/开关/分段/输入/菜单/卡片/导航微动效与 SVG 细节、暗/浅一致 | 交互顺滑无布局抖动；reduced-motion 生效 |
| P5 | `fix(ui): polish visual details after live verification` | 实机注入校验后的细节修正 | 暗/浅主题截图核对通过 |

## 6. 验证方式

- `node --check` 校验修改的脚本语法；
- `node tools/check-i18n.mjs` 校验双语文案完整性；
- `node sidecars/ui_tweaks/main.mjs --check-theme` 校验主题 Token 对比度与硬编码色值；
- `node sidecars/ui_tweaks/main.mjs --print-css` 检查字体编译输出；
- `node sidecars/ui_tweaks/main.mjs --once` 实时注入 Antigravity 窗口，人工检查暗/浅两套主题下的设置中心、命令面板、侧栏抽屉、周期表、右键菜单与首页统计卡。
