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

### 1. Interactive WebGL2 Home Stage & 6% SSR Golden Easter Egg

A WebGL2 four-point star corona & 7,200 chaotic cosmic dust particles paired with a terminal-style typewriter quote hero (glowing block caret, zero-shift layout, 60-second rotation across 84 witty dev/AI/Hakimi quotes). Click the breathing four-point star to cross-fade in an **orbital dynamic-Bayer usage stats stage** (powered by **Hakiprism** as primary source with automatic local incremental fallback; 4 orbital KPI cards + 26-week heatmap / Models breakdown / Model Quota + live tuner), or click blank space to condense 4 non-repeating Hakimi portraits in GPU ASCII stardust — with a 6% chance to trigger the rare golden **SSR Chibi Starlight Hakimi** Easter egg.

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

A modular layered desktop character engine built specifically for Antigravity: dual independent pipelines (`72×68` grid-locked 96-color lossless pixel art & `288×272` HD cel-shaded Chibi; sprites live in `assets/mascot/` and hydrate lazily per active skin) with **4-state independent cat ears + 4-state dynamic cat tail**, 13 natural blink/glance groups, and 23 custom 2× pixel head FX sprites. Backed by incremental Sidecar Language Server sensing, she acts out **18 dedicated poses** (thinking, typing, running terminal commands, reading books, investigating with a magnifying glass, painting with a palette, squishing a starry suitcase during `/compact`, and commanding grounded 3-pose purple-white tabby loaf-cat companions along the composer edge for active Swarm/subagent workers) — complete with headpats, a progressive poke → pout/sulk → headpat-coax chain, rival-model jealousy (Claude/GPT) & Gemini forgiveness, collar drag, dried-fish feeding, `Ctrl+wheel` resizing, and quiet focus mode.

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
- **Refined Conversation Stage, Reading Flow & Multi-Persona Companion Avatars**: OKLab micro-grain + 12px theme-linked dot grid with subtle pointer spotlight; frosted theme-tinted user message cards paired with `34px` outer squircle avatars (soft jade-bordered user frame + sticky companion switching across Hakimi Neon / Carbon / Hydrogen / Helium / Argon / thinking / error, Claude-chan Opus / Sonnet / Haiku, and DeepSeek Xiaoyu personas, overridable via `~/.gemini/config/hakiaura/avatars/` and `avatars.json`). Includes `CSS.highlights` streaming ink fade-in, scroll-up reading lock, jump-free long code-block folding, single-tilde `~` strikethrough recovery, draft persistence, enhanced 4-zone context menu, right-pane file/directory `@mention` quick-link, and prompt outline (`Alt+↑/↓`).
- **Unobtrusive Workflow Polish**: Top-left dual-accent Antigravity emblem & floating glass capsule dock, edge-hover draggable sidebar drawer after `Ctrl+B` collapse, **universal top-right toolbar plugin pins** (pin/unpin any aux-pane plugin from the `... → Plugins` submenu, pre-pinning `Git Tree` by default for flicker-free one-click toggle with live active state), flowing conic-gradient ring on the thinking cancel button, and automatic thinking-block expansion (without overriding manual collapses).
- **Composer Micro-Console, Hakiprism HUD & 18-Pose Living Mascot**: Keeps the native context ring when Hakiprism is absent, and automatically mounts a 3-segment **Hakiprism Telemetry HUD** (speed / tokens / context & quota popover) when Hakiprism is installed; paired with an OffscreenCanvas WebGL2 Halftone aura, headless passive quota bridge (`30-quota-bridge.js`), `18`-column periodic-table model selector, and **18-pose Hakimi Desktop Mascot** (with grounded 3-pose tabby cat subagent companions). Enforces **true hidden/minimized zero-spin** while keeping all live animations and sync active when visible but unfocused on multi-monitor setups.
- **Interactive New-Chat Home Stage & Orbital Usage Stage**: WebGL2 four-point star corona + 7,200 star-spray particles (re-tinted live on theme switch) paired with a terminal typewriter quote hero (blinking block caret, 60s rotation across 84 humorous quotes; only hero display typography stays independent of the typography engine). Click the breathing four-point star to open the orbital Bayer-dither stats stage (queries **Hakiprism** first with transparent local rollup fallback; **Overview** with 4 orbital KPI cards, 26-week heatmap & 12 witty quips; **Models** breakdown; **Model Quota** + floating live aura tuner), or click blank space to condense 4 non-repeating Hakimi portraits and the 6% golden **SSR Chibi Starlight** Easter egg.
- **Stateless Three-Tier Storage & Zoned Typography Engine**: Built-in presets live read-only under `presets/` (`_typography.jsonc`, `_models.jsonc`, theme JSONCs), all personal overrides unify under `~/.gemini/config/hakiaura/` (`themes/`, `models.jsonc`, `typography.json`, `avatars.json`, `avatars/`), and disposable runtime caches live under `~/.gemini/config/hakiaura/cache/` so upgrades never clobber user customizations.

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
  - `presets/`: Declarative JSONC theme presets (`moss-forest.jsonc` dark, `sunlit-cream.jsonc` light), standalone model color registry (`_models.jsonc`), and default typography baseline (`_typography.jsonc`); extensible with hot reload via `~/.gemini/config/hakiaura/`
  - `locales/`: Bilingual localization bundles (`zh-CN.json`, `en.json`)
  - `styles/00~55-*.css`: Pure structural tokens + `--hakiaura-z-*` ladder, global primitives, shell & command palette, conversation stream, composer, widgets, settings views, and home stage styles (zero hardcoded theme colors)
  - `scripts/00~70-*.js`: Core lifecycle bus & shared color/model/pref registries (`00`–`05`), edge drawer, toolbar plugin pins, smooth caret & thought blocks, conversation polish & multi-persona avatars, reading flow / drafts / outline / streaming ink / context menu / file mention links, Hakiprism HUD & passive quota bridge, OffscreenCanvas Halftone aura, periodic selector, 18-pose mascot engine, WebGL2 home & orbital stats stage, and Hakiaura Settings modal
  - `assets/`: Plugin emblem (`logo.svg`), multi-persona companion avatars (`avatars/`), inline toolbar SVGs (`toolbar-icons/`), 18-pose modular Hakimi mascot sprites + loaf-cat clones (`mascot/`), and 5 WebP home stage portraits (`home/`), hydrated lazily via sidecar rather than inlined in JS
  - `tools/`: Unified static guardrail (`check-hakiaura.mjs`), release packager & verifier (`pack-release.mjs`), modular mascot pipeline (`mascot-pipeline/`), and avatar build pipeline (`avatar-pipeline/`)
  - `docs/showcase/`: README showcase posters and live animated WebP previews
  - `~/.gemini/config/hakiaura/`: Unified user overrides (`themes/`, `models.jsonc`, `typography.json`, `avatars.json`, `avatars/`) and disposable runtime caches (`cache/`), keeping the plugin directory completely stateless
  - `sidecars/hakiaura/`: Modular Node sidecar — CDP orchestrator (`main.mjs`), three-tier path & migration module (`paths.mjs`), shared JSONC & color math (`jsonc.mjs`, `color-math.mjs`), on-demand binary asset store (`asset-store.mjs`), Hakiprism HUD & home-stats client (`prism-client.mjs`), incremental Language Server monitor (`ls-monitor.mjs`), local fallback usage rollup (`usage-rollup.mjs`), multi-theme compiler (`theme-engine.mjs`), and typography/font-enumeration engine (`typography.mjs`)

```bash
node sidecars/hakiaura/main.mjs --init-config             # Create user font & avatar override starters in ~/.gemini/config/hakiaura/
node sidecars/hakiaura/main.mjs --once                    # Compile and inject into all windows immediately
node sidecars/hakiaura/main.mjs --remove                  # Unload all styles and scripts from windows
node sidecars/hakiaura/main.mjs --list-themes             # List built-in and user theme presets
node sidecars/hakiaura/main.mjs --set-theme sunlit-cream  # Switch and persist the active theme
node sidecars/hakiaura/main.mjs --check-theme             # Audit contrast & verify zero hardcoded CSS colors
node sidecars/hakiaura/main.mjs --print-css               # Preview compiled typography CSS
node sidecars/hakiaura/main.mjs --inspect-fonts           # Inspect matched elements and resolved fonts per zone
node tools/check-hakiaura.mjs --strict                    # Run all 7 offline architectural guardrail checks
node tools/pack-release.mjs                               # Build and verify release hakiaura.tar.gz
```

---

## Credits

**Hakiaura** owes much of its existence and evolution to three inspiring open-source predecessors (all code under the MIT License):

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)** (`Claude Style` for DSH) — Provided the core aesthetic inspiration for the desktop suite, status mascot interaction patterns, and the WebGL2 drifting-mist character-ripple canvas.
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)** (`Claude Studio` for AGY) — Inspired many of the Antigravity desktop UX refinements; the periodic-table model selector layout/data (`40-periodic-core.js`), the React Fiber / Sidecar Bridge pattern behind toolbar plugin pins (`15-toolbar-pins.js`), and the zero-polling passive host Redux cache reader are adapted and derived from this repository.
- **[KCFindstr/hagemi-pet-agy](https://github.com/KCFindstr/hagemi-pet-agy)** — Inspired the incremental Sidecar Language Server activity monitor (`ls-monitor.mjs`), floating Swarm/subagent mini clones, post-`/compact` `tokenBreakdown` context estimation & median TTFT telemetry, as well as the progressive sulk/coax and rival-model jealousy mascot interactions (all Hakiaura mascot artwork is freshly produced via our own dual-pipeline art workflow; none of its CC BY-NC-SA art assets are used).

*Note: All Gemini-chan / Shuangyao fanart variants shown in the home stage Easter egg and desktop mascot are used strictly for personal desktop display and non-commercial tribute.*
