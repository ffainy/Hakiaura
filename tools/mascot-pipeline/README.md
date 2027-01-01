# Hakiaura V5 Mascot Art Pipeline（奶油柔和多帧像素制作指南）

本目录保留 Hakiaura V5 桌面宠物（**半身 `96×92` & 全身垂腿坐姿 `96×116`，18 态真多帧精灵带**）的统一美术加工管线，新增或翻新角色均可直接复用，**无需改动核心播放器 `scripts/51-mascot.js`**。

---

## 一、V5 资源规格

| 形态 | 逻辑画布 | 渲染尺寸 (`scale: 2`) | 贴边定位 (`bottomOffset`) | 典型总体积（18 态 + 3 分身） |
| :--- | :--- | :--- | :--- | :--- |
| **半身 (`<id>-pixel`)** | `96 × 92` | `192 × 184` | `-2`（底边紧贴输入框顶边） | ~160–175 KB |
| **全身坐姿 (`<id>-sit-pixel`)** | `96 × 116` | `192 × 232` | `-72`（`seatY=80` 臀底齐平顶边，垂腿自然悬于输入框前） | ~150–160 KB |

### 核心美术红线
1. **无硬黑描边（Soft Sel-Out）**：严禁高对比度死黑外轮廓，采用同色系柔和彩色边缘（皮肤暖桃粉、发丝低反差柔色、白衣奶灰），确保深色苔藓绿与浅色暖奶主题均通透柔和。
2. **固定头身与坐面比例**：全身坐姿遵循「头 ~37%、上身+坐裙 ~31%、垂腿 ~32%」，`idle` 双手撑在坐面线与臀底齐平，切换动作时以恒定比例锚定发冠，头部与坐面零跳动。
3. **160 色自适应无损 WebP**：每态导出横向多帧精灵带 `clip_<pose>.webp`，休眠/隐藏零空转。

---

## 二、标准原画输入（`_aux/assets/<id>-(live|sit)-v5/`）

以角色官方设定图（三视图正面）+ 奶油柔和像素风格母版生成 1 张 `soft_master_raw.png`（`1:1` 纯 `#00FF00` 绿幕），再以该母版为唯一视觉锚点生成 **8 张 `1:1`（`2048×2048`）2×2 绿幕动作表**：

| 文件名 | 4 格内容（左上 / 右上 / 左下 / 右下） |
| :--- | :--- |
| `sheet_idle_raw.png` | `idle` 4 帧：微笑 / 轻呼吸摇尾 / 闭眼折耳 / 歪头偷瞄（坐姿带晃腿） |
| `sheet_typing_raw.png` | `typing` 4 帧：敲专属 Logo 笔记本电脑（左手敲 / 右手敲+屏幕柔光 / 加速连打 / 闭眼拍回车蹦星） |
| `sheet_working_raw.png` | `working` 4 帧：高举银扳手 / 卡紧金色齿轮 / 拧紧迸火星+小汗滴 / 举扳手大笑 |
| `sheet_think_listen_raw.png` | 上排 `thinking` 2 帧；下排 `listening` 2 帧 |
| `sheet_read_search_raw.png` | 上排 `reading` 2 帧（含翻书页）；下排 `searching` 2 帧（放大镜左/右） |
| `sheet_happy_eat_raw.png` | 上排 `happy` 2 帧（欢呼）；下排 `eating` 2 帧（角色专属食物咬下/鼓腮真嚼） |
| `sheet_shy_sleep_raw.png` | 上排 `shy` 2 帧（脸红捂嘴/捧脸蹭手）；下排 `sleeping` 2 帧（小/大鼻涕泡） |
| `sheet_drama_raw.png` | `error` 惊慌 / `hiss` 举爪炸毛 / `sulk` 抱胸鼓腮 / `drag` 拎后颈皮全身 |
| `sheet_work_extra_raw.png` | `drawing` 调色板作画 / `delegating` 指挥棒 / `compacting` 压行李箱 / `happy` Wink 比耶 |

---

## 三、一键加工与导出

```powershell
# 半身形态
py tools/mascot-pipeline/build-mascot-v5.py `
  --skin-id hakimi-pixel --mode half `
  --raw-dir _aux/assets/hakimi-live-v5 `
  --fix-typing-tail --strip-working-wood

py tools/mascot-pipeline/build-mascot-v5.py `
  --skin-id xiaoyu-pixel --mode half `
  --raw-dir _aux/assets/xiaoyu-live-v5

# 全身垂腿坐姿形态
py tools/mascot-pipeline/build-mascot-v5.py `
  --skin-id hakimi-sit-pixel --mode sit `
  --raw-dir _aux/assets/hakimi-sit-v5 `
  --clones-from hakimi-pixel --seat-y 80

py tools/mascot-pipeline/build-mascot-v5.py `
  --skin-id xiaoyu-sit-pixel --mode sit `
  --raw-dir _aux/assets/xiaoyu-sit-v5 `
  --clones-from xiaoyu-pixel --seat-y 80
```

运行后必看 `<raw-dir>/proof_soft_dark.png` 与 `proof_soft_light.png`（2× 实机比例 + 绿色输入框顶边基线），确认零绿边、零杂点、臀底齐平。

---

## 四、接入与校验

1. 维护对应元数据脚本 `scripts/50-mascot-<id>.js`（半身）与 `scripts/50-mascot-<id>-sit.js`（全身），并在 `tools/check-hakiaura.mjs` 的 `ASSET_SCRIPTS` 中登记。
2. 在 `locales/zh-CN.json` 与 `locales/en.json` 配置 `mascot.character.<id>.label` 与 `mascot.skin.<skinId>.label`。
3. 全量门禁检验：
   ```powershell
   node tools/check-i18n.mjs && node tools/check-hakiaura.mjs --strict
   ```
