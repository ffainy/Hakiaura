# Hakiaura 设置中心重构设计文档

## 1. 背景与目标

Hakiaura 设置中心（`scripts/70-hakiaura-settings.js`）目前是一个单栏长滚动弹窗：语言、主题、模型配色、小宠、阅读增强、氛围效果、工具、性能、工作区工具全部按顺序堆叠。随着字体排版与对话头像也具备用户覆盖能力，继续向现有结构追加内容会让设置更难查找、更难维护。

本次重构的目标：

1. **清晰的信息架构**：从单栏长列表改为「左侧分类导航 + 右侧内容页」的双栏设置中心。
2. **收拢散落的设置**：按用户心智分组，不再按代码实现顺序堆叠。
3. **把字体与头像纳入一等公民**：用户可以在界面中完成常见调整，不需要手写 JSON。
4. **保留文件层作为高级入口**：`.config/typography.json`、`.config/avatars.json` 仍是唯一持久化真源，设置界面只负责读取与写入局部覆盖。
5. **可扩展、可测试、可回归**：拆分渲染逻辑，交互更新不整页重绘，为后续导入导出、搜索、更多选项留出位置。

非目标（本阶段不做）：

- 不做完整的 JSON Schema 表单生成器；字体排版只暴露高频字段，高级字段保留折叠区与原始文件入口。
- 不替换现有主题引擎、模型配色注册表、小宠状态存储或 `localStorage` 偏好存储。
- 不在本阶段实现配置导入/导出、设置搜索、云端同步。
- 不引入第三方依赖或构建步骤。

---

## 2. 当前问题

| 问题 | 说明 |
| --- | --- |
| 分类过粗/交叉 | 主题与模型配色挤在同一节；阅读/氛围/工具拆成三个弱区分 section；性能与工作区工具混排。 |
| 扩展性差 | 所有 DOM 在一个函数里顺序构建，新增设置只能继续向下追加。 |
| 整页重绘 | 每次切换开关都调用 `renderDrawerContent()`，重建整个抽屉，焦点与滚动位置容易丢失。 |
| 缺少配置管理 | 页脚只显示用户主题目录；没有 `.config` 路径、配置状态、重置与高级文件入口。 |
| 缺少字体/头像入口 | 已有 `.config/typography.json` 与 `.config/avatars.json` 覆盖能力，但只能手写 JSON。 |
| 交互形态单一 | 只有开关和分段按钮，缺少输入框、下拉、预览、上传/重置类控件。 |

---

## 3. 信息架构

设置抽屉改为两栏布局，宽度 `min(56rem, calc(100vw - 32px))`：

- 顶栏：品牌、标题、当前主题副标题、刷新主题、关闭按钮
- 左侧导航：6 个一级分类
- 右侧内容区：独立滚动，每页由若干 `section` + `card` 组成
- 底栏：当前配置摘要路径与快捷键提示

一级分类：

| Tab | 名称 | 内容 |
| --- | --- | --- |
| `appearance` | 外观 | 界面语言、颜色主题、模型标识色、字体排版（字体族/字号/行高/预览）、侧栏宽度重置 |
| `identity` | 头像与角色 | 对话双头像槽位编辑器、哈基米小宠（显示/皮肤/安静模式） |
| `reading` | 阅读与输入 | 水墨文字、流式水墨、阅读锁、代码块折叠、单波浪线修复、草稿持久化、右键菜单、提问大纲 |
| `atmosphere` | 氛围与首页 | 输入栏 Halftone、首页统计卡片 |
| `performance` | 性能与兼容 | Tailwind 重索引、离屏历史冻结、中键滚动、侧栏 FLIP、iframe 主题桥、严格焦点守卫 |
| `about` | 配置与关于 | 配置文件路径与状态、用户主题目录、快捷键、版本信息（后续扩展导入导出与重置） |

设计约束：

- 分类保持 6 个以内，避免再造一层平铺列表。
- 单页内 section 不超过 3 个，每节卡片内行高一致，控件右对齐。
- 每个可覆盖项支持「恢复默认」；未覆盖项不写冗余值进 `.config`。
- 切换 tab 记忆上次位置（`localStorage` 键 `hakiaura:settings-tab`），刷新页面后保持。
- 响应式：窄屏（`< 720px`）时左侧导航折叠为顶部横向滚动标签。

---

## 4. 数据流与状态

### 4.1 单一真源

| 数据 | 存储位置 | 读取方 | 写入方 |
| --- | --- | --- | --- |
| 主题 / 模型配色模式 | `~/.gemini/config/hakiaura/state.json` + 注入 manifest | 主题引擎、设置 UI | bridge `setTheme` / `setModelColorMode` |
| 字体排版覆盖 | `.config/typography.json`（gitignored） | sidecar 编译、设置 UI | 设置 UI → bridge；用户手改文件 |
| 头像槽位覆盖 | `.config/avatars.json` + `.config/avatars/*` | sidecar 注入 `__hakiauraAvatars`、设置 UI | 设置 UI → bridge；用户手改文件 |
| 功能开关偏好 | 渲染层 `localStorage`（现有 `getPref`/`setPref`） | 各功能脚本、设置 UI | 设置 UI 直接写入 |
| 语言偏好 | `localStorage` | i18n | 设置 UI 直接写入 |

设置 UI 不维护第三套状态：打开时从页面注入的本地配置快照读取；编辑后通过 bridge 交给 sidecar 写文件，sidecar 写回后广播新快照并触发现有热重载链路。

### 4.2 页面侧 API（`scripts/00-core.js`）

```js
Hakiaura.getLocalConfig()                  // 当前快照（同步）
Hakiaura.onLocalConfigUpdate(cb)           // 快照变化订阅，返回取消函数
Hakiaura.requestLocalConfig()              // 主动向 sidecar 拉取快照
Hakiaura.setTypographyOverride(override)   // 写入 .config/typography.json
Hakiaura.setAvatarSlot(slot, mode, path)   // mode: 'reset' | 'hide' | 'path'
Hakiaura.uploadAvatar(slot, { fileName, dataBase64 })
```

### 4.3 Sidecar bridge（`sidecars/ui_tweaks/main.mjs`）

通过现有 `Runtime.addBinding('__hakiauraBridge')` 接收 JSON：

| action | 行为 |
| --- | --- |
| `getLocalConfig` | 构造快照，推送给请求的 host session |
| `setTypographyOverride` | 校验对象、原子写入 `.config/typography.json`、触发重载、推送新快照 |
| `setAvatarSlot` | 更新 `.config/avatars.json` 中单个槽位（删除键 / 写 `null` / 写相对路径）、触发重载、推送新快照 |
| `uploadAvatar` | 校验扩展名、MIME、大小（≤ 1.5MB）与 base64 解码结果，写入 `.config/avatars/<slot>.<ext>`，同步更新 `avatars.json`，触发重载并推送快照 |

安全与健壮性：

- 所有写入限制在 `.config/` 内，复用现有 `isPathInsideDir` 与头像安全校验。
- 写文件使用临时文件 + rename 原子替换，避免热重载 watcher 读到半截 JSON。
- 设置 UI 发送的字体覆盖结构只接受白名单顶层键（`enabled` / `families` / `zones`），大小上限 256KB。
- 非法输入不崩溃：记录警告并推送带 `error` 字段的回执，不影响现有界面。

### 4.4 快照结构

```ts
interface LocalConfigSnapshot {
  configDir: string;            // .config 的绝对路径（展示用）
  typographyFile: string;       // .config/typography.json 或 .jsonc
  avatarFile: string;           // .config/avatars.json 或 .jsonc
  typographyBase: object;       // typography.jsonc 默认配置
  typographyOverride: object;   // 用户局部覆盖
  typographyEffective: object;  // base + override 合并结果
  avatarOverridePaths: Record<string, string | null>; // 槽位 -> 相对路径 / null
  avatarSlots: string[];        // 全部可用槽位
}
```

注入时机：快照随 `pluginAssets` 一起注入宿主页面（`__hakiauraLocalConfig`），与现有 `__hakiauraAvatars` 同生命周期；avatar 图片内容变化或 typography 覆盖变化会改变插件资产哈希，自动触发宿主重注入。

---

## 5. 字体排版编辑器

面向 80% 常见需求，避免把全部 50+ zone 变成巨型原始表单。

### 5.1 基础层

- **字体族卡片**：`ui` / `prose` / `heading` / `code` / `stats` / `composerInput` / `rightPane`，每族提供：
  - 英文主字体（文本输入 + 常用预设建议 `datalist`）
  - 中文主字体（同上）
  - 字重映射折叠项（高级）：保留按字重分族能力
- **区域微调**：按区域分组（全局 / 会话正文 / 输入栏 / 右侧栏 / 弹层与编辑器），每项提供字号、字重、行高、字距、字体族选择。
- **实时预览**：页内固定预览卡展示中文、英文、代码混排效果，随编辑即时更新。
- **状态标识**：字段处于覆盖状态时显示高亮/小圆点，可单项恢复默认（删除覆盖键）。

### 5.2 高级层与原始文件

- 高级字段（`cjkScale` / `cjkAscent` / `cjkDescent` / `cjkLineGap` / `cjkWeights` / 自定义 CSS font-family）默认折叠。
- 提供「编辑原始配置」入口：说明 `.config/typography.json` 路径，允许直接粘贴/编辑局部 JSON（可选后续阶段）；本阶段先显示路径与「恢复全部字体覆盖」。

### 5.3 写入语义

- 从有效值与默认值比较，只把有差异的字段写入局部覆盖。
- 「恢复默认」删除对应覆盖键，而不是写 `null`。
- `null` 在排版配置中有独立语义（强制继承原生/不生成 CSS），UI 层不自动把恢复默认写成 `null`。
- 注意 `cjk` 与 `cjkWeights` 的优先级：若用户只改中文主字体而默认存在字重映射，需在编辑器提示或自动同步覆盖，避免「改了没效果」。

---

## 6. 头像编辑器

- 槽位卡片网格：`user`、`hakimi`、`happy`、`thinking`、`error`、`neon`、`carbon`、`helium`、`hydrogen`、`argon`、`opus`、`sonnet`、`haiku`、`gemini`。
- 每槽位显示：
  - 当前生效缩略图（来自 `__hakiauraAvatars`）
  - 来源标签：`.config` 覆盖 / `~/.gemini/config/hakiaura` / 内置 / 隐藏 / 占位
  - 操作：上传/替换（文件选择）、恢复默认（删除覆盖键）、隐藏（写 `null`）
- 上传流程：`<input type="file" accept="image/...">` → FileReader 读 base64 → bridge `uploadAvatar` → sidecar 校验并写入 → 推送新快照 → UI 刷新并显示成功/错误提示。
- 限制：扩展名 `webp/png/jpg/jpeg/gif/svg`，大小 ≤ 1.5MB，SVG 做安全过滤（复用现有 `UNSAFE_SVG_RE`）。
- 兼容旧目录：`~/.gemini/config/hakiaura/avatars/` 仍作为二级覆盖源，UI 中显示来源即可，不在本阶段搬迁旧文件。

---

## 7. 组件与代码组织

将 `scripts/70-hakiaura-settings.js` 拆为可维护的小模块（仍在同一文件内按职责组织，避免新增构建步骤）：

- `SHELL`：抽屉骨架、导航、tab 切换、滚动位置记忆
- `renderAppearanceTab()`：语言、主题网格、模型配色、字体编辑器、侧栏重置
- `renderIdentityTab()`：头像网格、小宠设置
- `renderReadingTab()`：阅读与输入开关
- `renderAtmosphereTab()`：氛围与首页
- `renderPerformanceTab()`：性能与兼容
- `renderAboutTab()`：路径、快捷键、配置状态

通用控件工厂：

- `createSwitch`
- `createSegmented`
- `createSelect` / `createInput`
- `createRow` / `createSection` / `createCard`
- `createResetButton`

样式（`styles/55-settings.css`）新增：

- `.hakiaura-settings-main`、`.hakiaura-settings-nav`、`.hakiaura-settings-nav-btn`
- `.hakiaura-settings-page`、`.hakiaura-settings-page-head`
- 字体编辑器：`.hakiaura-settings-font-*`、预览卡、字段行
- 头像编辑器：`.hakiaura-settings-avatar-grid`、`.hakiaura-settings-avatar-card` 等
- 窄屏响应式规则

所有用户可见文案补齐 `locales/zh-CN.json` 与 `locales/en.json`。

---

## 8. 阶段性目标与提交计划

每一步单独提交，可独立回滚与验证。

### 阶段 0：本地覆盖配置基础设施（已完成，提交 `b43d98c`）

- `.config/typography.json` 深度合并、`.config/avatars.json` 槽位覆盖、`--init-config`、watcher、文档。

### 阶段 1：双栏设置中心与信息架构重排（已完成，提交 `45a547d`）

- 目标：只重排现有设置，不新增数据写入能力。
- 改动：
  - 双栏骨架 + 6 个分类 tab + 记忆上次 tab
  - 现有 section 迁移到新分类；交互更新只重绘当前页内容并保留滚动位置
  - 窄屏响应式；i18n 新 key
  - 设置页 `openSettings(tab)` 支持指定 tab
- 验收：
  - 原有全部开关、主题选择、模型配色、小宠控制、语言切换、重置侧栏宽度行为不回归
  - `Ctrl+Shift+H`、Esc、点击遮罩、刷新主题按钮正常
  - 窄屏可用

### 阶段 2：本地配置 bridge 与头像编辑器（已完成，提交 `8190467`）

- 目标：设置界面可读可写 `.config`，完成头像槽位管理。
- 改动：
  - sidecar 增加快照收集、原子写、bridge actions、头像上传校验
  - `00-core.js` 增加 `getLocalConfig` / `onLocalConfigUpdate` / set/upload API
  - 注入快照并随 pluginAssets 哈希触发刷新
  - `identity` 页新增头像槽位网格、上传/恢复/隐藏、来源标识
- 验收：
  - 上传图片后 `.config/avatars.json` 与 `.config/avatars/*` 正确生成，页面头像热更新
  - 隐藏槽位写 `null`，恢复默认删除对应键
  - 非法扩展名/超大文件/越界路径被拒绝且界面提示清楚
  - 不改 `.config` 时行为与重构前一致

### 阶段 3：字体排版编辑器（已完成，提交 `e5e3048`）

- 目标：设置界面覆盖常见字体调整，带实时预览与恢复默认。
- 改动：
  - 字体族基础编辑（英文/中文主字体 + 预设建议 + 高级字重映射折叠）
  - 常用区域微调（字号/字重/行高/字距/字体族）
  - 实时预览卡；只写差异字段；恢复默认删除键
  - 提示 `cjk` 与 `cjkWeights` 的优先级关系
  - 外观页展示 `.config/typography.json` 路径与「恢复全部字体覆盖」
- 验收：
  - 修改字体族/字号后约 150ms 热重载生效，`.config/typography.json` 只包含差异字段
  - 恢复默认后回到默认字体且覆盖键被删除
  - 非法输入/空值不破坏现有配置，失败有回执
  - 刷新手写 JSON 仍兼容

### 阶段 4（进行中，部分完成）：高级能力

已完成：
- 高级字体字段（提交 `f38d80c`）：启用开关、兜底字体栈、CJK 缩放/基线覆盖、字重映射 JSON 校验。
- 本地配置导入/导出（提交 `f57ec88`）：打包字体覆盖、头像槽位与头像图片到 `.config/exports/`，导入前做 schema/路径/图片校验。
- 跨分类设置搜索（提交 `9c7a523`）：索引全部 tab 的行、主题卡片、头像卡片与字体族卡片，结果可跳转并高亮定位。
- 版本更新检查（提交 `cf9183d`）：sidecar 读取 GitHub Releases Atom 并回退到仓库 `plugin.json`，做 semver 比较；关于页显示当前/最新版本、检查状态与发布说明链接。
- 按页一键重置（提交 `cf9183d`）：外观、头像与角色、阅读与输入、氛围与首页、性能与兼容页顶部提供「重置本页」，恢复偏好开关、小宠默认值、主题/语言/模型色、字体与头像覆盖和侧栏宽度。

暂不计划（后续按需再议）：
- 头像批量导入、设置搜索快捷键与键盘导航。

---

## 9. 风险与缓解

| 风险 | 缓解 |
| --- | --- |
| 大重构导致设置功能回归 | 阶段 1 不改数据流；逐项手工检查开关与主题/语言切换；保持原 DOM API 与选择器。 |
| 设置 UI 与手写 JSON 冲突 | UI 每次打开读取快照；写入前基于最新快照生成差异，原子写文件；watcher 触发同步。 |
| 字体覆盖写全量导致默认更新失效 | 只写与默认值的差异；恢复默认删除键而非写 `null`。 |
| 上传头像安全风险 | 扩展名/大小/内容校验 + `.config` 路径约束 + SVG 过滤。 |
| 快照注入增加页面负担 | 快照只包含配置对象与路径（几十 KB），随插件资产哈希仅在变化时重注入。 |
| 设置页 DOM 过大 | 按 tab 懒渲染，只渲染当前页；通用控件工厂降低重复代码。 |
