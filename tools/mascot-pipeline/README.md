# Hakiaura Mascot Art Pipeline（V5 活体柔和多帧 & V4 模块化制作指南）

本目录同时保留了最新的 **V5 奶油柔和多帧像素管线（`build-mascot-v5.py`，推荐）** 与历史 **V4 模块化静图拼装管线（`build-mascot-v4.ps1` + `pack-mascot-v4.mjs`）**，新增或翻新角色皮肤均可直接复用，**无需改动核心播放器逻辑**。

---

## V5 奶油柔和多帧像素管线（`<id>-live-pixel`，推荐）

### 1. 规格与核心特性
- **画布尺寸**：`96 × 92` 逻辑像素（`scale: 2` → `192 × 184` 整数缩放渲染，`image-rendering: pixelated`）。
- **画风红线**：采用**彩色柔边（sel-out）与柔和多阶奶油着色**——严禁生硬黑线描边（皮肤用暖桃粉边、发丝用低反差柔色边、白衣用奶灰边），在暗色苔藓绿与浅色暖奶主题下均零绿边、零毛刺。
- **18 态真多帧精灵带**：每个动作导出为横向拼接的无损 WebP 精灵带（`clip_<pose>.webp`，160 色自适应索引无损压缩，全套 18 态 + 3 分身总计仅 **~160–180 KB**），由 `51-mascot.js` 单 Canvas 按动作独立帧率播放，窗口休眠零空转。
- **零露缝贴边**：除拎起后颈皮（`drag`）展示全身悬空外，其余 17 个半身动作均自动以头部水平居中、底边 100% 齐平输入框顶边。

### 2. 标准原画输入目录（`_aux/assets/<id>-live-v5/`）
以角色官方设定图（正面三视图）+ 奶油柔和像素画风参考图先生成 1 张 `soft_master_raw.png`（`1:1`，纯 `#00FF00` 亮绿幕），再以 `soft_master_raw.png` 为唯一视觉锚点生成以下 **8 张 `1:1`（`2048×2048`）2×2 绿幕动作表**：

| 文件名 | 4 格动作分布（左上 / 右上 / 左下 / 右下） |
| :--- | :--- |
| `sheet_idle_raw.png` | `idle` 4 帧：微笑趴桌 / 轻呼吸摇尾 / 闭眼折耳眨眼 / 歪头偷瞄 |
| `sheet_typing_raw.png` | `typing` 4 帧：敲小笔记本电脑（左手敲 / 右手敲+屏幕柔光 / 加速连打 / 闭眼拍回车蹦星） |
| `sheet_working_raw.png` | `working` 4 帧：高举银扳手 / 弯腰卡紧金色齿轮 / 拧紧迸发火星+小汗滴 / 举扳手大笑 |
| `sheet_think_listen_raw.png` | 上排 `thinking` 2 帧（点下巴思考 / 灵感闪星）；下排 `listening` 2 帧（双手托腮前倾 / 歪头折耳） |
| `sheet_read_search_raw.png` | 上排 `reading` 2 帧（捧书扫读 / 小手翻书页）；下排 `searching` 2 帧（放大镜左查 / 右查） |
| `sheet_happy_eat_raw.png` | 上排 `happy` 2 帧（双拳欢呼 / 挥手撒花）；下排 `eating` 2 帧（张嘴咬专属食物 / 闭眼鼓腮真嚼） |
| `sheet_shy_sleep_raw.png` | 上排 `shy` 2 帧（脸红捂嘴斜眼 / 捧脸眯眼蹭手）；下排 `sleeping` 2 帧（趴睡小泡泡 / 大泡泡） |
| `sheet_drama_raw.png` | `error` 惊慌 / `hiss` 炸毛举爪 / `sulk` 抱胸鼓腮 / `drag` 拎起后颈皮完整全身 |
| `sheet_work_extra_raw.png` | `drawing` 调色板作画 / `delegating` 指挥棒 / `compacting` 压行李箱 / `happy` Wink 比耶 |

> 提示：所有 Prompt 必须声明纯平 `#00FF00` 绿幕、无木桌条、无网格线、无文字，并固定尾巴方向始终在观众右侧。

### 3. 一键切帧、去背、对齐与打包

```powershell
# 哈基米（含可选尾巴修补与木桌条裁剪开关）
py tools/mascot-pipeline/build-mascot-v5.py `
  --id hakimi `
  --raw-dir _aux/assets/hakimi-live-v5 `
  --clones-from hakimi-pixel `
  --fix-typing-tail --strip-working-wood

# 小鱼 / 其他新角色（默认自动检测木桌条并复用对应角色分身）
py tools/mascot-pipeline/build-mascot-v5.py `
  --id xiaoyu `
  --raw-dir _aux/assets/xiaoyu-live-v5 `
  --clones-from xiaoyu-pixel
```

运行后自动输出：
- `assets/mascot/<id>-live-pixel/skin.json` 与 `sprites/clip_*.webp`（18 态精灵带 + `body_idle/happy.webp` + `clone_0..2.webp`）
- `<raw-dir>/proof_soft_dark.png` 与 `proof_soft_light.png`（深浅双主题 2× 实机验收图，必看！）

### 4. 接入与校验
1. 新增元数据注册脚本 `scripts/50-mascot-<id>-live.js`（参考 `50-mascot-hakimi-live.js`），并将其文件名加入 `tools/check-hakiaura.mjs` 的 `ASSET_SCRIPTS`。
2. 在 `locales/zh-CN.json` 与 `locales/en.json` 补齐 `mascot.skin.<id>-live-pixel.label`。
3. 运行全量验收：`node tools/check-i18n.mjs && node tools/check-hakiaura.mjs --strict`（须 0 error / 0 warning）。

---

# Hakiaura Mascot V4 Art Pipeline（历史模块化静图指南）

本目录保留了 Hakiaura V4 桌面宠物（**无耳无尾 12 态身体 + 4 态独立猫耳 + 4 态动态猫尾 + 独立眨眼/偷瞄帧**）的完整美术制作与打包流水线，后续新增其他宠物皮肤时可直接复用，**无需修改核心引擎 `scripts/51-mascot.js`**。

---

## 一、V4 资源规格与分层架构

| 皮肤管线 | 逻辑画布 | 实际资源尺寸 | 渲染方式 | 目标体积 |
| :--- | :--- | :--- | :--- | :--- |
| **像素版 (`<id>-pixel`)** | `72 × 68` | `72 × 68`（共享耳/尾紧凑裁切） | `scale: 2` → `144 × 136`，`image-rendering: pixelated`，100% 偶像素对齐 | ~55–65 KB（96 色共享调色板 + 无损 WebP） |
| **高清 Q 版 (`<id>`)** | `72 × 68` | `288 × 272`（4x 逻辑尺寸） | `scale: 2` → `144 × 136`，WebP `q=86, alpha_q=100` | ~500–600 KB |

### 图层顺序（从后到前）
1. **Tail (`z-index: 0`)**：4 态独立尾巴（`idle` / `swish` / `droop` / `bristle`），按角色锚点挂载在身体右后侧。
2. **Body (`z-index: 1`)**：18 态无耳无尾身体（双发髻收低偏后、贴合设定图；睁眼态自动生成 `half` / `blink`，`idle` 额外生成 `lookL` / `lookR`）。
3. **EarL / EarR (`z-index: 2`)**：4 态独立左右耳（`normal` / `droop` / `perk` / `flat`），前挂于发冠与双发髻之前，底缘带贴合发色的弧形毛绒发簇自然衔接，垂耳与飞机耳绝不被发髻遮挡。

### 标准 12 姿势 + 可选 Sheet C 扩展 6 姿势（共 18 态）

- **Sheet A (2×3 网格)**：`idle`（待机趴桌）、`listening`（托腮倾听）、`thinking`（指尖点下巴思考）、`typing`（敲小笔记本）、`working`（举扳手干活）、`happy`（举双手闭眼大笑 `^ ^`）
- **Sheet B (2×3 网格)**：`shy`（双手捂脸害羞脸红）、`sleeping`（趴臂熟睡）、`error`（受惊慌张）、`hiss`（举小爪炸毛哈气）、`drag`（被拎后颈皮全身垂吊）、`eating`（捧着小鱼干开心嚼嚼）
- **Sheet C (可选 2×3 网格，V4.5)**：`drawing`（举画笔调色板画画）、`compacting`（双手压星空小行李箱压缩上下文）、`delegating`（挥星光指挥棒统领 Swarm/子代理）、`reading`（捧书细读源码）、`searching`（举放大镜检索）、`sulk`（抱胸鼓腮生闷气/吃醋）
- **Parts (3×4 网格)**：
  - 第 1 行（4 态左耳）：`normal`、`droop`、`perk`、`flat`
  - 第 2 行（4 态右耳）：`normal`、`droop`、`perk`、`flat`（与左耳镜像）
  - 第 3 行（4 态尾巴，尾根朝左下、尾尖朝右/上）：`idle`、`swish`、`droop`、`bristle`

---

## 二、Step 1：生图规范与防踩坑红线

每只新宠物准备 **6 张 `16:9` 纯亮绿幕 `#00FF00` 原图**（推荐 2K 高清档，如 `1344×756` 或更高），放入临时工作目录（如 `_aux/assets/<pet>-v4/raw/`）：

- `chibi_sheet_a.png`、`chibi_sheet_b.png`、`chibi_parts.png`
- `pixel_sheet_a.png`、`pixel_sheet_b.png`、`pixel_parts.png`

### 关键防踩坑红线（实战踩出来的经验）

1. **为什么用纯亮绿 `#00FF00` 而不是白底？**
   - 角色常有白色衣袖、绒毛、眼白或浅色道具，白底极易误抠前景。只要角色本身不含高饱和纯绿，亮绿幕配合 Chroma Key + Despill 去绿溢色可保留极干净的发丝与纯白边缘。
   - 若未来角色本身是绿色系（例如苔藓精灵），把背景改为纯洋红 `#FF00FF` 并对应调整脚本里 `IsGreen` 判定即可。
2. **像素版绝不能把高清 Chibi 当参考图，也绝不能拿 Chibi 缩小！**
   - 实测把 Chibi 当参考图喂给生图模型时，模型会产出 120–150px 高密度“像素化插画”，缩到 72×68 依然发糊。
   - 正确做法：先准备或生成一张**低分辨率粗颗粒像素参考图**（单角色约 56–68 逻辑像素高，1px 清晰深色阶梯描边），`pixel_sheet_a` **只参考像素图**，`pixel_sheet_b` 只参考 `pixel_sheet_a` + 像素设定图，保证全员像素颗粒度 100% 一致。
3. **强制声明无耳无尾 + 无文字网格线**：
   - Prompt 中必须强调 `COMPLETELY EARLESS and TAILLESS on ALL 6 characters`、`NO text, NO labels, NO grid lines, NO borders, NO shadows, NO floating ground dash lines`，避免部件重叠或底边残留虚线。
4. **双目颜色一致性**：
   - 如角色有异瞳（如哈基米左粉右金），务必在 Prompt 里明确写左右眼颜色（`viewer's LEFT eye ..., viewer's RIGHT eye ...`），并对每个睁眼格（尤其是 `typing`、`drag`）肉眼复查。
5. **Parts 表用连通分量提取**：
   - 尾巴高度常略高于 1/3 格线，构建脚本采用连通分量（Connected Components）而非机械等分 3×4 网格切图，只要 12 个部件彼此不粘连即可 0 裁切提取。

### 通用 Prompt 骨架

**Chibi Sheet A / B（`16:9`）**：
> 2D anime game sprite sheet of `<角色设定描述>`, arranged in a clean 2 rows by 3 columns grid (6 separate poses) on a completely flat, solid, uniform bright chroma-key green (`#00FF00`) background.
> CRITICAL RULES: (1) COMPLETELY EARLESS and TAILLESS on ALL 6 characters; (2) Identical HD cel-shaded chibi style, head size, and waist-up desk-resting scale; (3) NO text, NO labels, NO grid lines, NO borders, NO drop shadows, generous empty `#00FF00` padding around every character.
> Exact 6 poses in 2x3 grid: Top-Left: IDLE ... Top-Center: LISTENING ... Top-Right: THINKING ... Bottom-Left: TYPING ... Bottom-Center: WORKING ... Bottom-Right: HAPPY ...

**Pixel Sheet A / B（`16:9`，仅传入像素风格参考图）**：
> Authentic retro GBA/SNES style LOW-RESOLUTION PIXEL ART sprite sheet of `<角色设定描述>`, strictly matching the EXACT chunky pixel block size (~56-64 logical pixels per sprite), crisp 1-pixel dark stepped outlines, and color palette of the reference pixel art. Arranged in a 2x3 grid on a completely flat, solid `#00FF00` green background.
> CRITICAL RULES: (1) COMPLETELY EARLESS and TAILLESS; (2) Chunky low-res square pixel blocks ONLY, zero blur, zero smooth gradients, zero anti-aliasing, zero text/labels/grid lines/ground dashes.

---

## 三、Step 2：运行构建脚本生成切图、眨眼帧与验收图

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass `
  -File "G:\_dev\Hakiaura\tools\mascot-pipeline\build-mascot-v4.ps1" `
  -RawDir "G:\_dev\Hakiaura\_aux\assets\<pet>-v4\raw" `
  -OutDir "G:\_dev\Hakiaura\_aux\assets\<pet>-v4" `
  -PaletteColors 96
```

常用参数：
- `-RawDir`：包含 6 张（或加 Sheet C 共 8 张）绿幕原图的目录（默认找 `chibi_sheet_a.png` / `chibi_sheet_b.png` / `chibi_parts.png` / `pixel_sheet_a.png` / `pixel_sheet_b.png` / `pixel_parts.png`）
- `-ChibiSheetC` / `-PixelSheetC`：可选传入 Sheet C 绿幕原图（如 `chibi_sheet_c.png` / `pixel_sheet_c.png`）启用 18 态构建
- `-PixelSheetA`：覆盖 `pixel_sheet_a` 文件名（例如 `pixel_sheet_a_v3.png`）
- `-OutDir`：输出目录，自动生成 `chibi/`、`pixel/`、`verify/` 与 `rig-meta.json`
- `-PaletteColors`：像素版共享自适应调色板色数（默认 `96`，低于 256 色可让 `cwebp -lossless` 开启索引压缩，体积压缩约 3 倍）
- `-FixChibiTypingEye` / `-FixChibiReadingEye`：仅针对哈基米旧底图单眼偏金的特殊校正开关（新宠物默认关闭）

### 肉眼验收两张大图（必做！）
脚本执行完毕后会输出：
- `<OutDir>\verify\_verify-assembled-v4.png`：全部 12 态 × 双皮肤拼装效果 + 绿色底边参考线（检查耳根是否露缝、垂尾是否穿底、底边是否平齐、像素是否锐利）
- `<OutDir>\verify\_verify-eyes-v4.png`：睁眼 / 半闭 / 全闭 / 左右偷瞄逐格对比（检查睫毛位置与瞳色是否干净）

> 如果新宠物不是粉金异瞳（例如单色瞳或蓝瞳），只需微调 `build-mascot-v4.ps1` 中 `DetectEyes()` 的虹膜色域筛选条件即可精准锁定双眼坐标。若耳/尾锚点有 1–2px 偏差，直接修改 `<OutDir>\rig-meta.json` 中的 `anchors.<pose>` 或 `ComputeFineAnchor()` 后重跑验证。

---

## 四、Step 3：一键打包为独立皮肤 JS 并接入 Hakiaura

```bash
node tools/mascot-pipeline/pack-mascot-v4.mjs \
  --id mypet \
  --label "新宠物名" \
  --src "_aux/assets/mypet-v4" \
  --out "scripts/50-mascot-mypet.js" \
  --order 3
```

参数说明：
- `--id`：皮肤 ID 前缀，自动注册 `<id>-pixel`（像素版）和 `<id>`（Q 版）两个皮肤
- `--label`：在宠物右键菜单与 Hakiaura 设置面板中显示的名称（自动附加 `（像素版）` / `（Q 版）`）
- `--src`：Step 2 的输出目录（含 `chibi/`、`pixel/`、`rig-meta.json`）
- `--out`：输出脚本路径（`scripts/50-mascot-<id>.js` 会按文件名顺序自动被 sidecar 加载在 `51-mascot.js` 之前）
- `--order`：在皮肤切换菜单中的排序权重（哈基米占用 `1, 2`，新宠物可从 `3` 起）
- `--sync-assets`：可选，同步 PNG 源图到 `assets/mascot/<id>/` 与 `assets/mascot/<id>-pixel/`（哈基米默认同步）
- `--set-active`：可选，是否设为默认激活皮肤（新扩展皮肤建议不传，保留用户当前选择）

### 引擎自动发现机制
`scripts/51-mascot.js` 通过 `globalThis.__hakiauraMascotSkins.skins` 动态读取所有注册皮肤：
- 右键菜单和 Hakiaura 设置面板会自动列出新增皮肤；
- 只有当前激活的皮肤会被 `preloadActiveSkin()` 解码入内存，**新增皮肤不会常驻占用额外显存/内存**。

---

## 五、Step 4：校验与上线检查清单

1. **语法检查**：`node --check scripts/50-mascot-<id>.js scripts/51-mascot.js`
2. **体积检查**：像素版裸体积控制在 `~45–70 KB`，Q 版控制在 `~500–650 KB`
3. **实机检查**：在暗色（Mossy Deep Forest）与浅色（Sunlit Cream）两套主题下切换像素版/Q 版，验证摸头、戳一戳、4 连击哈气、拎后颈皮、投喂与休眠唤醒无异常。
