<div align="center">
  <img src="./assets/logo.svg" alt="Hakiaura Logo" width="112" height="112" />
  <h1>Hakiaura</h1>
  <p><em>A breathing, multi-theme frosted-glass UI/UX suite for Antigravity desktop — from quiet mossy forest to sunlit cream paper.</em></p>
  <p><a href="./README.md">简体中文</a> · <strong>English</strong></p>
</div>

When you are writing code or thinking through a problem, the interface shouldn't steal the spotlight — yet it shouldn't feel cold and sterile either. **Hakiaura** (`Haki` + `aura`) brings a declarative dark & light theme compiler to Antigravity: sink rigid high-contrast panels into the `#131a14` **Mossy Deep Forest** dark theme, or switch with one click to **Sunlit Cream**, a sunlit cream-paper light theme with twilight indigo and warm amber accents — all managed from the dedicated Hakiaura Settings modal (`Ctrl+Shift+H` or the four-point star trigger). Unified layered frosted glass ties together the peek sidebar, command palette, settings dialogs, and popovers; the conversation stage rests on an architectural grid lit by a model-linked aura, flanked by 34px squircle companion avatars; perched on the composer is Hakiaura's signature cat-eared, pink-and-gold heterochromia **Hakimi** desktop mascot (defaulting to crisp `72×68` pixel art, switchable to high-res Chibi) with 18 dedicated work/mood poses, modular ears & tail, and floating Swarm mini clones; open a fresh chat and you're greeted by a WebGL2 particle-mist floor beneath a breathing four-point star and a terminal typewriter hero quote — click the star to cross-fade in a frosted usage & quota card right in place, or click the blank canvas to summon Hakimi from the mist before typing out a fresh line.

<p align="center">
  <img src="./docs/showcase/04-conversation.jpg" alt="Hakiaura Conversation Canvas & Dual Companion Avatars" width="100%" />
</p>

---

## Showcase

### 1. Interactive WebGL2 Home Stage & 5% SSR Golden Easter Egg

A WebGL2 drifting-mist glyph ripple floor paired with a terminal-style typewriter quote hero (glowing block caret, zero-shift layout, 60-second rotation across witty dev/AI/Hakimi quotes). Click the breathing four-point star to cross-fade in a **frosted usage stats card** (Overview KPIs + 26-week heatmap / Models breakdown / separate Gemini emerald & Claude caramel 5h & weekly quotas), or click blank space to reveal 3 non-repeating Hakimi portraits — with a 5% chance to trigger the rare golden **SSR Chibi Shuangyao** Easter egg.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/01-home-stage.jpg" alt="Interactive Home Stage Feature Callouts" width="100%" />
      <br /><sub><b>Home Stage Overview</b> · WebGL2 mist & portrait, toolbar pins, star-triggered stats & pixel mascot</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/02-home-ssr.jpg" alt="5% Rare SSR Golden Chibi Shuangyao Easter Egg" width="100%" />
      <br /><sub><b>5% Rare Easter Egg</b> · Golden halftone SSR Chibi Shuangyao</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/showcase/anim-home-stage.webp" alt="Live Demo of WebGL2 Home Stage Ripples and Portrait" width="92%" />
  <br /><sub><b>Live Demo</b> · Pointer wake ripples → Click to breach Hakimi from the mist → Dive splash & seamless quote swap</sub>
</p>

---

### 2. Edge-Hover Frosted Glass Sidebar

Collapse the sidebar (`Ctrl+B`) to enjoy an unobstructed centered reading column. Move your cursor to the left edge to glide open the draggable frosted-glass drawer without shifting conversation layout, with a minimal three-icon footer tucked cleanly below.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/03-sidebar-peek.jpg" alt="Edge-Hover Frosted Sidebar Feature Callouts" width="100%" />
      <br /><sub><b>Frosted Peek Drawer</b> · Floating overlay, zero layout shift & minimal 3-icon footer</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-sidebar-peek.webp" alt="Live Demo of Hovering Edge Sidebar Open and Close" width="100%" />
      <br /><sub><b>Live Demo</b> · Glide cursor to left edge to open; move back to dismiss</sub>
    </td>
  </tr>
</table>

---

### 3. 18-Column Periodic Table Model Selector

Click the model badge in the composer to open a frosted 18-column periodic table modal: available model elements light up automatically, showing instant hover previews and one-click `Effort` tier buttons (`Alt`/`Shift`-click anytime to fall back to the native menu).

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/05-periodic-table.jpg" alt="Periodic Table Model Selector Callouts" width="100%" />
      <br /><sub><b>Periodic Model Picker</b> · Lit model tiles, live hover details & Effort switcher</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-periodic-table.webp" alt="Live Demo of Periodic Table Hover Switching" width="100%" />
      <br /><sub><b>Live Demo</b> · Hover across Ne / C / H for real-time card & effort updates</sub>
    </td>
  </tr>
</table>

---

### 4. Hakimi V4.5 Desktop Mascot (Pixel / High-Res Chibi · 18 Modular Poses)

A modular layered desktop character engine built specifically for Antigravity: dual independent pipelines (`72×68` grid-locked 96-color lossless pixel art & `288×272` HD cel-shaded Chibi) with **4-state independent cat ears + 4-state dynamic cat tail**, 13 natural blink/glance groups, and 23 custom 2× pixel head FX sprites. Backed by incremental Sidecar Language Server sensing, she acts out **18 dedicated poses** (thinking, typing, running terminal commands, reading books, investigating with a magnifying glass, painting with a palette, squishing a starry suitcase during `/compact`, and commanding floating mini Hakimi clones for active Swarm/subagent workers) — complete with headpats, a progressive poke → pout/sulk → headpat-coax chain, rival-model jealousy (Claude/GPT) & Gemini forgiveness, collar drag, dried-fish feeding, `Ctrl+wheel` resizing, and quiet focus mode.

<p align="center">
  <img src="./docs/showcase/06-mascot-menu.jpg" alt="Hakimi Pixel Mascot and Linear SVG Context Menu" width="84%" />
  <br /><sub><b>Pixel Mascot & 15px Linear SVG Context Menu</b> · Switch Pixel / Chibi skins, feed dried fish, reset size, or enable quiet mode</sub>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-mascot-pixel.webp" alt="Live Demo of Pixel Hakimi Interactions" width="100%" />
      <br /><sub><b>True Pixel (72×68 Default)</b> · 18 modular poses, mini Swarm clones & headpat/sulk/coax interactions</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/anim-mascot-chibi.webp" alt="Live Demo of High-Res Chibi Hakimi Interactions" width="100%" />
      <br /><sub><b>High-Res Chibi (Right-Click)</b> · Spring-physics cat ears/tail, heterochromia blinks & full work/mood suite</sub>
    </td>
  </tr>
</table>

---

## What It Brings

- **Declarative Dark & Light Theme Engine + Unified Frosted Glass**: Ships with **Mossy Deep Forest (dark)** and **Sunlit Cream (light)** presets compiled from `presets/*.jsonc`, with zero-build hot reload for custom user themes dropped into `~/.gemini/config/hakiaura/themes/`. A unified multi-layer frosted-glass system aligns the peek sidebar, `Ctrl+P` / `Ctrl+K` command palette, two-pane AGY Settings modal, Periodic Table, and popovers, paired with a `2px` smooth-gliding caret.
- **Dedicated Hakiaura Settings Modal**: Open from the toolbar/sidebar four-point star icon, mascot context menu, or `Ctrl+Shift+H` to preview and switch themes live, filter dark/light schemes, toggle model color modes, and control the Hakimi mascot — styled in relative `rem` units so typography scales automatically with Antigravity's host font-size setting.
- **Standalone Model Color Registry**: Decouples model identity colors and 18-column periodic-table tile palettes from individual themes via `presets/_models.jsonc` (overridable at `~/.gemini/config/hakiaura/models.jsonc`), automatically harmonizing colors to any dark or light theme with a one-click **Harmonized / Vivid** switch.
- **Refined Conversation Stage, Reading Flow & Outer Companion Avatars**: `36px` architectural grid, top `1px` glass specular rim, seamless alpha-masked scroll-edge feathering, 5-state semantic bottom edge aura, and gentle background particles; accent-gold spine user cards paired with `34px` outer squircle avatars (warm-gold star badge for you + sticky Hakimi companion switching faces for Neon / Carbon / Hydrogen / thinking / error states, overridable via `.config/avatars.json` (slot → image inside `.config/`, e.g. `.config/avatars/me.png`) or `~/.gemini/config/hakiaura/avatars/`). Includes `CSS.highlights` streaming ink fade-in, scroll-up reading lock, jump-free long code-block folding, single-tilde `~` strikethrough recovery, draft persistence, enhanced 4-zone context menu, and prompt outline (`Alt+↑/↓`).
- **Unobtrusive Workflow Polish**: Auto-hiding top-left theme-gradient four-point star emblem and minimal footer dock, edge-hover draggable sidebar drawer after `Ctrl+B` collapse, **universal top-right toolbar plugin pins** (pin/unpin any aux-pane plugin from the `... → Plugins` submenu, pre-pinning `Git Tree` by default for flicker-free one-click toggle with live active state), flowing conic-gradient ring on the thinking cancel button, and automatic thinking-block expansion (without overriding manual collapses).
- **Clean Native Composer & 18-Pose Living Mascot**: Keeps the composer footer clean and native while running a zero-polling headless passive quota bridge (`30-quota-bridge.js`) to power the **18-pose Hakimi V4.5 Desktop Mascot** (paired with the `18`-column periodic-table model selector, Swarm mini clones, rival-model jealousy, quota-refill dried-fish celebration & low-quota ear/tail sag; pauses cleanly at `0fps` on multi-monitor blur while preserving the static backdrop, and releases GPU VRAM when minimized).
- **Interactive New-Chat Home Stage & Star-Triggered Usage Card**: WebGL2 drifting-mist character ripples (re-tinted live on theme switch) paired with a terminal typewriter quote hero (blinking block caret, 60s rotation, 24 humorous quotes, standalone display typography independent of `typography.jsonc`). Click the breathing four-point star to cross-fade in a frosted stats card right above the composer (**Overview** with 6 KPIs, 26-week heatmap & 12 randomized witty quips; **Models** breakdown; **Model Quota** with brand-locked Gemini emerald & Claude caramel OKLCH gradient bars — lazy incremental caching with zero background scans while closed), or click blank space to summon 3 non-repeating Hakimi portraits and the 5% golden **SSR Chibi Shuangyao** Easter egg.
- **Zoned CJK / Latin Typography Engine**: Tracked `typography.jsonc` provides the defaults, while personal tweaks live in `.config/typography.json` (gitignored) and are deep-merged over the defaults; fine-tune UI chrome, body text, Markdown headings, code blocks, and the right-hand Git tree independently, with weight-based font-family mapping, CJK optical scaling, and hot reload.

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

- **Internal Structure** (Node 22+, zero build step, zero external dependencies; injected and hot-reloaded over local CDP under an isolated `hakiaura-` namespace):
  - `presets/`: Declarative JSONC theme presets (`moss-forest.jsonc` dark, `sunlit-cream.jsonc` light) and the standalone model color registry (`_models.jsonc`); extensible with hot reload via `~/.gemini/config/hakiaura/themes/` and `models.jsonc`
  - `styles/00~55-*.css`: Structural tokens, global primitives, shell & command palette, conversation stream, composer, widgets, settings views, and home stage styles (zero hardcoded theme colors)
  - `scripts/00~70-*.js`: Core lifecycle/performance bus, edge drawer, toolbar plugin pins, conversation polish & dual avatars, reading flow / drafts / outline / streaming ink / context menu, headless passive quota bridge, periodic selector, 18-pose mascot engine, WebGL2 typewriter home stage, star-triggered home stats card, and Hakiaura Settings modal
  - `assets/`: Plugin emblem (`logo.svg`), multi-state companion avatars (`avatars/`), inline toolbar SVGs (`toolbar-icons/`), 18-pose modular Hakimi mascot sprites (`mascot/`), and home stage portraits (`home/`)
  - `tools/mascot-pipeline/`: Reusable V4/V4.5 modular mascot build (`build-mascot-v4.ps1`) and single-file packer (`pack-mascot-v4.mjs`) pipeline
  - `docs/showcase/`: README showcase posters and live animated WebP previews
  - `typography.jsonc`: Default zoned CJK / Latin typography rules
  - `.config/`: Local personal overrides (gitignored, preserved across releases): `typography.json` partial font override, `avatars.json` slot mapping, and `avatars/` images
  - `sidecars/ui_tweaks/`: CDP watcher/injector & bridge (`main.mjs`), incremental Language Server activity monitor (`ls-monitor.mjs`, zero polling while sleeping), lazy incremental usage rollup (`usage-rollup.mjs`, powered by `conversation_summaries.db` + `transcript.jsonl`), multi-theme compiler (`theme-engine.mjs`), font CSS compiler (`typography.mjs`), and host-exit watchdog

```bash
node sidecars/ui_tweaks/main.mjs --init-config            # Create local font & avatar override starters in .config/
node sidecars/ui_tweaks/main.mjs --once                   # Compile and inject into all windows immediately
node sidecars/ui_tweaks/main.mjs --remove                 # Unload all styles and scripts from windows
node sidecars/ui_tweaks/main.mjs --list-themes            # List built-in and user theme presets
node sidecars/ui_tweaks/main.mjs --set-theme sunlit-cream # Switch and persist the active theme
node sidecars/ui_tweaks/main.mjs --check-theme            # Audit contrast & verify zero hardcoded CSS colors
node sidecars/ui_tweaks/main.mjs --print-css              # Preview compiled typography CSS
node sidecars/ui_tweaks/main.mjs --inspect-fonts          # Inspect matched elements and resolved fonts per zone
```

---

## Credits

**Hakiaura** owes much of its existence and evolution to three inspiring open-source predecessors (all code under the MIT License):

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)** (`Claude Style` for DSH) — Provided the core aesthetic inspiration for the desktop suite, status mascot interaction patterns, and the WebGL2 drifting-mist character-ripple canvas.
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)** (`Claude Studio` for AGY) — Inspired many of the Antigravity desktop UX refinements; the periodic-table model selector layout/data (`40-periodic-core.js`), the React Fiber / Sidecar Bridge pattern behind toolbar plugin pins (`15-toolbar-pins.js`), and the zero-polling passive host Redux cache reader are adapted and derived from this repository.
- **[KCFindstr/hagemi-pet-agy](https://github.com/KCFindstr/hagemi-pet-agy)** — Inspired the incremental Sidecar Language Server activity monitor (`ls-monitor.mjs`), floating Swarm/subagent mini clones, post-`/compact` `tokenBreakdown` context estimation & median TTFT telemetry, as well as the progressive sulk/coax and rival-model jealousy mascot interactions (all Hakiaura mascot artwork is freshly produced via our own dual-pipeline art workflow; none of its CC BY-NC-SA art assets are used).

*Note: All Gemini-chan / Shuangyao fanart variants shown in the home stage Easter egg and desktop mascot are used strictly for personal desktop display and non-commercial tribute.*
