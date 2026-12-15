<div align="center">
  <img src="./assets/logo.svg" alt="Hakiaura Logo" width="112" height="112" />
  <h1>Hakiaura</h1>
  <p><em>Tuck Antigravity desktop into a quiet, breathing mossy forest.</em></p>
  <p><a href="./README.md">简体中文</a> · <strong>English</strong></p>
</div>

When you are writing code or thinking through a problem, the interface shouldn't steal the spotlight — yet it shouldn't feel cold and sterile either. **Hakiaura** (`Haki` + `aura`) settles rigid high-contrast panels into a `#131a14` deep pine-needle canvas, edged with emerald light and restrained warm gold: seldom-used top and side bars tuck quietly behind frosted glass until your cursor approaches; perched on the composer is Hakiaura's signature cat-eared, pink-and-gold heterochromia **Hakimi** desktop mascot (defaulting to crisp `69×66` pixel art, right-click switchable to high-res Chibi) with independent natural blinking, glancing, and animated cat ears that react as you type, think, run tools, await approval, hit low quota, or doze off late at night — rub her head to pet, drag her by the collar, or right-click to feed rice or toggle quiet focus mode; open a fresh chat and you're greeted by a WebGL2 mossy particle-mist floor that ripples beneath your pointer, beneath a softly glowing four-point star and a timely line — click anywhere and Hakimi steps out from the mist to say hello, quietly swapping in a new quote as she fades away.

---

## What It Brings

- **Calm Mossy Deep-Forest Aesthetic**: Dedicated dark palette, frosted-glass sidebar and command palette (`Ctrl+Shift+P` / `Ctrl+K`), softly glowing focused composer, plus a `2px` smooth-gliding emerald caret.
- **Unobtrusive Workflow Polish**: Auto-hiding top-left menu and minimal three-icon footer, edge-hover draggable sidebar drawer after `Ctrl+B` collapse, **universal top-right toolbar plugin pins** (pin/unpin any aux-pane plugin from the `... → Plugins` submenu, pre-pinning `Git Tree` by default for flicker-free one-click toggle with live active state), right-shifted navigation rail with serif preview cards, and automatic thinking-block expansion (without overriding manual collapses).
- **Glanceable Micro-Widgets**: Zero-polling dual-capsule quota HUD reading passively from host Redux cache, an `18`-column periodic-table model selector (`Alt`/`Shift`-click anytime to fall back to the native menu), and an AGY-desktop-native **Hakimi Mascot** — defaulting to **lossless `69×66` Pixel** with right-click persistent switching to **High-Res Chibi**; built from 12 layered catgirl poses with independent blinking/glancing and behind-head ear animation (3-frame hard-alpha pixel ears + 19 custom 2x pixel FX sprites & RPG bubbles in pixel mode; spring-physics ears & soft FX in Chibi mode), covering 12 real AGY desktop states across 48 randomized variants (composer listening, tool execution, approval waiting, stop/cancel reaction, HUD low-quota link, late-night sleep, etc.) plus hover headpats, pokes, combo tickle/hiss, collar drag, rice feeding, and quiet mode.
- **Interactive New-Chat Home Stage**: WebGL2 drifting-mist character ripples paired with a luminous mossy particle-quote hero using standalone display fonts (independent of `typography.jsonc`); click anywhere to reveal 3 non-repeating Gemini-chan portraits from the mist, with a 5% chance to drop the golden **SSR Chibi Shuangyao** Easter egg.
- **Zoned CJK / Latin Typography Engine**: Fine-tune UI chrome, body text, Markdown headings, code blocks, and the right-hand Git tree independently in `typography.jsonc`, with weight-based font-family mapping, CJK optical scaling, and hot reload.

---

## Installation & Technical Overview

- **Prerequisite**: Launch the Antigravity desktop shortcut with `--remote-debugging-port=0` so it writes a local `DevToolsActivePort` file.
- **Local Mounting**: Point `~/.gemini/config/plugins.json` to the source parent directory (disabling `Hakiaura` in Plugins Manager cleanly tears down and restores the native UI):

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

- **Internal Structure** (Node 22+, zero build step, zero external dependencies; injected and hot-reloaded over local CDP):
  - `styles/00~50-*.css`: Palette tokens, app shell, conversation stream, composer, widgets, and home stage styles
  - `scripts/00~60-*.js`: Lifecycle & observers, edge drawer, toolbar plugin pins, caret/thinking blocks, passive quota HUD, periodic selector, mascot state machine, and WebGL2 home stage
  - `assets/`: Plugin emblem (`logo.svg`), layered Hakimi (Pixel / Chibi) mascot sprites, and home stage Gemini-chan grayscale portraits
  - `typography.jsonc`: Zoned CJK / Latin typography rules
  - `sidecars/ui_tweaks/`: CDP watcher/injector, font CSS compiler, and host-exit watchdog

```bash
node sidecars/ui_tweaks/main.mjs --once           # Compile and inject into all windows immediately
node sidecars/ui_tweaks/main.mjs --remove         # Unload all styles and scripts from windows
node sidecars/ui_tweaks/main.mjs --print-css      # Preview compiled typography CSS
node sidecars/ui_tweaks/main.mjs --inspect-fonts  # Inspect matched elements and resolved fonts per zone
```

---

## Credits

**Hakiaura** owes much of its existence to two inspiring open-source predecessors (both under the MIT License):

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)** (`Claude Style` for DSH) — Provided the core aesthetic inspiration for the desktop suite, status mascot interaction patterns, and the WebGL2 drifting-mist character-ripple canvas.
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)** (`Claude Studio` for AGY) — Inspired many of the Antigravity desktop UX refinements; the periodic-table model selector layout/data (`40-periodic-core.js`), the React Fiber / Sidecar Bridge pattern behind toolbar plugin pins (`15-toolbar-pins.js`), and the zero-polling passive host Redux cache reader are adapted and derived from this repository.

*Note: All Gemini-chan / Shuangyao fanart variants shown in the home stage Easter egg and desktop mascot are used strictly for personal desktop display and non-commercial tribute.*
