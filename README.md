# AGY UI Tweaks

给 Antigravity 桌面端用的轻量界面微调插件：通过本地 Chrome DevTools Protocol (CDP) 端口把仓库里的 `custom.css` 和 `custom.js` 注入到主窗口，改完文件自动热重载。

## 默认自带的三项调整

- **左上角菜单栏自动隐藏**：`Antigravity / Workspace / View / Window` 默认透明隐藏，鼠标移到左上角、键盘聚焦或菜单展开时平滑淡入；标题栏其余区域照常拖拽。
- **折叠侧边栏边缘悬停浮出**：正常展开的左侧栏不受影响；按 `Ctrl+B` 收起侧边栏后，鼠标贴近窗口左边缘（36px 内）会以悬浮抽屉滑出侧边栏，不挤压聊天区，移开自动收回（打开弹窗、输入文字或按住鼠标时不会误收）。
- **对话导航条右移**：把对话轮次导航 rail（`[data-testid="conversation-navigator"]`）移到对话区右侧，避免跟左侧栏的悬停触发区打架，同时保持预览浮窗向左弹出不被右侧辅助面板遮挡。

不需要哪项，直接删改 `custom.css` / `custom.js` 就行，也可以往里面加自己的样式和脚本。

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

- **热重载**：保存 `custom.css` 或 `custom.js` 后，后台 sidecar 会自动重新注入所有已打开的 Antigravity 窗口。
- **开关插件**：在 Antigravity 的 Plugins Manager 里关掉 `AGY UI Tweaks` 时，sidecar 会自动清理已注入的样式和事件监听，恢复原样。
- **手动触发 / 清理**：

```bash
# 手动向所有已打开的 Antigravity 窗口注入一次
node sidecars/ui_tweaks/main.mjs --once

# 立刻移除所有窗口里注入的样式和脚本
node sidecars/ui_tweaks/main.mjs --remove
```
