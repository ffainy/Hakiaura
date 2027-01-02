<div align="center">
  <img src="./assets/logo.svg" alt="Hakiaura Logo" width="112" height="112" />
  <h1>Hakiaura</h1>
  <p><em>A breathing, multi-theme frosted-glass UI/UX suite for Antigravity desktop — from mossy deep forest and abyssal coral to sunlit cream and sea-salt mist.</em></p>
  <p>
    <a href="https://github.com/ffainy/Hakiaura/releases"><img src="https://img.shields.io/github/v/release/ffainy/Hakiaura?color=57b885&style=flat-square" alt="Latest Release" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-ebc975?style=flat-square" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Node-22%2B-35865c?style=flat-square" alt="Node 22+" />
    <img src="https://img.shields.io/badge/Antigravity-Desktop-1b291e?style=flat-square" alt="Antigravity Desktop" />
  </p>
  <p><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a></p>
</div>

When you are writing code or thinking through a problem, the interface shouldn't steal the spotlight — yet it shouldn't feel cold and sterile either. **Hakiaura** (`Haki` + `aura`) brings a declarative dark & light theme compiler with **4 built-in themes** (**Mossy Deep Forest**, **Abyssal Coral**, **Sunlit Cream**, and **Sea Salt Mist**) plus a **70-variable cross-iframe theme & font bridge** (`SEP-1865` + `hakiaura-theme-vars`) so sidecar plugins like **Hakiprism** and **Git Tree** blend right into the active palette. Everything is orchestrated from the redesigned **8-tab collapsible Hakiaura Settings Center** (`Ctrl+Shift+H` or the four-point star trigger). Unified layered frosted glass ties together the edge-peek sidebar, command palette, settings dialogs, and popovers; the conversation stage rests on an architectural dot-grid lit by a model-linked canopy aura, flanked by `34px` multi-persona companion avatars; perched flush on the composer rim is Hakiaura's **V5 borderless soft-pixel multi-frame mascot family** (**3 characters × 2 poses = 6 skins**: **Gemini**, **DeepSeek**, and **Claude**, each in half-body `96×92` and dangling-leg sitting `96×116`) with 18 live work/mood poses, 3 mini companion clones, and a Lucide quick-dock context menu. Fresh chats open into a **modular WebGL2 Home Stage** that defaults to **Follow Theme** — pairing the Star-Dust stage with Mossy/Sunlit and the **Ocean & Breaching Whale** stage with Abyssal/Sea Salt — with an orbital dynamic-Bayer usage stats stage powered by **Hakiprism**.

https://github.com/user-attachments/assets/d51ab297-3b0e-42b1-b672-feb903faa72f

<p align="center">
  <sub><b>1080p · 60fps Full Quality</b> · <a href="https://www.bilibili.com/video/BV1PF2mzrEY1/">Watch on Bilibili (BV1PF2mzrEY1)</a></sub>
</p>

---

## Showcase

> *Note: The showcase screenshots below were captured during the v2.1 release era (where V4.5 / Chibi mascot preview appeared). Current builds ship 4 built-in themes, the modular Star-Dust + Ocean & Whale home stages, V5 soft-pixel multi-character mascots (6 skins), and the 8-tab collapsible Settings Center.*

### 1. Dynamic Modular WebGL2 Home Stage & 6% Golden SSR Easter Egg

The **Modular Home Stage Registry** defaults to **Follow Theme**: **Mossy Deep Forest** and **Sunlit Cream** render the WebGL2 four-point star corona with 7,200 reactive cosmic dust particles and terminal typewriter quote hero (customizable via dedicated Home Hero typography roles, rotating across 84 dev/AI quotes), while **Abyssal Coral** and **Sea Salt Mist** switch automatically to the **Ocean & Breaching Whale** shader stage. On the Star-Dust stage, click blank space to materialize 4 non-repeating portraits in GPU ASCII stardust, with a 6% chance to trigger the rare golden **SSR Chibi Starlight** Easter egg.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/01-home-stage.webp" alt="Dynamic WebGL2 Home Stage in Mossy Deep Forest" width="100%" />
      <br /><sub><b>Dynamic Home Stage</b> · WebGL2 star-dust mist, terminal typewriter quote & pixel mascot</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/02-home-ssr.webp" alt="6% Rare Golden SSR Chibi Starlight Easter Egg" width="100%" />
      <br /><sub><b>6% Rare Easter Egg</b> · Golden ASCII stardust SSR Chibi Starlight portrait</sub>
    </td>
  </tr>
</table>

---

### 2. Orbital Usage Stats Stage, 4-Theme Engine & 8-Tab Settings Center

Click the breathing four-point star on the home stage to flip in-place into the **Star Orbit Dynamic-Bayer Usage Stats Stage** (powered by **Hakiprism** with automatic local incremental fallback: 4 orbital KPI cards, 26-week activity heatmap, orbital model mix, quota windows, and a live Aura Tuner). Press `Ctrl+Shift+H` anytime to open the redesigned **8-tab collapsible Hakiaura Settings Center** (Lucide icons, expand/collapse-all, instant search, and ecosystem/update/proxy diagnostics), hot-swap across all **4 dark & light themes**, switch bilingual UI locales, or toggle **Harmonized / Vivid** model colors.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/03-orbital-stats.webp" alt="Star Orbit Dynamic Bayer Usage Stats Stage" width="100%" />
      <br /><sub><b>Orbital Usage Stats Stage</b> · Hakiprism-backed orbital model mix, 26-week heatmap & Bayer plumes</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/04-sunlit-cream-settings.webp" alt="Sunlit Cream Light Theme and Dedicated Hakiaura Settings" width="100%" />
      <br /><sub><b>Sunlit Cream & Settings Center</b> · Instant dark/light hot-swap, model color modes & custom themes</sub>
    </td>
  </tr>
</table>

---

### 3. Edge-Hover Frosted Sidebar & 18-Column Periodic Model Selector

Collapse the sidebar (`Ctrl+B`) to free up a centered reading canvas; glide your pointer to the left edge to float open a draggable frosted-glass drawer without shifting layout, while universal top-right toolbar pins toggle aux-pane plugins (pre-pinning `Git Tree`) with zero flicker. Click the bottom model capsule to summon the **18-Column Periodic Table Model Selector** — lighting up available elements with spinning Bohr atomic orbitals, instant preview cards, and one-click `Effort` tiers (`Alt`/`Shift`-click to fall back to the native menu).

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/05-sidebar-peek.webp" alt="Edge-Hover Frosted Glass Sidebar in Sunlit Cream" width="100%" />
      <br /><sub><b>Edge-Hover Frosted Sidebar</b> · Zero-reflow glass overlay drawer & universal toolbar plugin pins</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/06-periodic-table.webp" alt="18-Column Periodic Table Model Selector" width="100%" />
      <br /><sub><b>18-Column Periodic Selector</b> · Lit available elements, spinning atomic orbitals & Effort tiers</sub>
    </td>
  </tr>
</table>

---

### 4. Immersive Conversation Canvas & V5 Multi-Character Desktop Mascots

The conversation canvas pairs an OKLab micro-grain dot grid with model-tinted canopy light, emerald-gold user message cards, and `34px` outer dual avatars that automatically swap personas across **Gemini**, **Claude**, and **DeepSeek**. Grounded flush on the composer rim is the **V5 borderless soft-pixel mascot engine** — 3 characters (**Gemini**, **DeepSeek**, **Claude**) × 2 poses (half-body `96×92` & dangling-leg sitting `96×116`), performing **18 live multi-frame poses** (thinking, coding, terminal, reading, searching, painting, `/compact` compression, and subagent rallies with **3 mini companions**), character-themed foods & jealousy/coax reactions, and a **Lucide quick-dock right-click menu** (feed / pose / quiet / reset zoom + decoupled character & pose switches).

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/07-conversation-avatars.webp" alt="Immersive Conversation Canvas and Multi-Persona Dual Avatars" width="100%" />
      <br /><sub><b>Conversation Canvas & Multi-Persona Avatars</b> · Micro-grid glow, code polish & auto face-swap</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/08-mascot-chibi-clones.webp" alt="Mascot and Subagent Companion Clones (v2.1 Capture)" width="100%" />
      <br /><sub><b>Companion Clones (v2.1 Capture)</b> · Current builds use V5 soft-pixel Gemini / DeepSeek / Claude skins</sub>
    </td>
  </tr>
</table>

---

### 5. Pixel Mascot Aesthetic & 4-Segment Hakiprism Telemetry HUD

The V5 soft-pixel pipeline delivers smooth, outline-free multi-frame sprites and matching mini companions across all 6 skins. Beneath the composer, when **Hakiprism** is enabled, Hakiaura mounts an adaptive **4-Segment Telemetry HUD** (`Speed` / `Tokens` / `Context` / `Quota`, gracefully compacting on narrower widths) with a **4-Tab frosted popover** (live sparklines, cache hit ratio, context bands, quota windows, and one-click navigation straight into Hakiprism sidebar tabs).

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/showcase/09-mascot-pixel-clones.webp" alt="Pixel Mascot Mode with Pixel Companion Clones" width="100%" />
      <br /><sub><b>Pixel Mascot Mode</b> · 18 live multi-frame poses & 3 grounded companion clones</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/showcase/10-prism-hud.webp" alt="4-Segment Hakiprism Telemetry HUD and 4-Tab Frosted Popover" width="100%" />
      <br /><sub><b>4-Segment Hakiprism Telemetry HUD</b> · Speed / Tokens / Context / Quota & 4-Tab frosted popover</sub>
    </td>
  </tr>
</table>

---

## Key Features

- **4-Theme Engine, Unified Frosted Glass & 70-Var Cross-Iframe Bridge**: Ships with **Mossy Deep Forest (dark)**, **Abyssal Coral (dark)**, **Sunlit Cream (light)**, and **Sea Salt Mist (light)** compiled from `presets/*.jsonc`, with zero-build hot reload for custom JSONC themes dropped into `~/.gemini/config/hakiaura/themes/`. Broadcasts **70 theme & typography variables** over `SEP-1865` and `hakiaura-theme-vars` (plus first-frame static injection for `plugin://` sidecars) so Hakiprism, Git Tree, and MCP App panels match seamlessly without flash.
- **8-Tab Collapsible Settings Center (`Ctrl+Shift+H`) & Local Font Discovery**: Redesigned Lucide-icon sidebar navigation with collapsible `<details>` domain groups, expand/collapse-all toggle, live search, and an About tab featuring Haki ecosystem status, GitHub update checks, and env-proxy leak diagnostics. Supports inheritable **left-sidebar** (`sidebarSection` / `sidebarWorkspace` / `sidebarItem`) and **Home Hero** typography tiers, plus user-gesture-triggered Chromium **`queryLocalFonts()`** discovery with bounded TTF/OTF/TTC `name`-table CJK parsing, 73 built-in CJK aliases (also enriching the Sidecar fallback), bilingual picker search, installed-weight hints, and synthetic-weight warnings in `weight` selects.
- **V6 "Alive" Multi-Character Desktop Mascots**: 3 characters (**Gemini**, **DeepSeek**, **Claude**) × 2 poses (half-body `96×92` & dangling-leg sitting `96×116`) = 6 skins with **32 multi-frame soft-pixel strips each (192 total)** and **21 scenes × 3–7 variants (516 total)**, driven by an organic non-uniform frame sequencer, context-weighted director (time of day, task duration, post-task recovery, typing cadence), character-specific FX palettes, decoupled 1:1 speech bubble & text FX scaling across 60%–150%, headpats/sulk/coax/jealousy chains, and a **Lucide quick-dock context menu**.
- **Neural Effort Slider, Aurora Breadcrumb & Unified Overlay Motion**: Magnetic snap neural-waveform **Effort slider** dynamically adapting to each model's tiers; **Aurora workspace capsule** titlebar breadcrumb with rotating thinking halo; floating **Overview panel** without medium-breakpoint squeeze; elevated readable sidebar typography; and unified expo-out `scale(0.96)` bidirectional enter/exit animations across host popups and all Hakiaura overlays.
- **Shared Motion FPS Throttler & Zero-Idle Policy**: Optional compact **`Native / 60 / 45 / 30 / 24 / 15` FPS cap** (`Hakiaura.motion`) powered by WAAPI takeover + a shared `setTimeout -> rAF` clock covering 37 whitelisted infinite status animations, both WebGL2 home stages, OffscreenCanvas Halftone main/worker loops, and mascot sprite clips — strictly skipping offscreen-frozen history turns and pausing all timers when the window is genuinely hidden/minimized.
- **Sidebar Parallel Monitor & Unread Alerts**: Passive Redux `trajectorySummaries` watcher (BigInt-safe timestamps + DOM spinner fallback) driving an optional dynamic **top active-sessions group** (`sidebarRunningGroup`, default off), **amber approval row glow** (`sidebarRunningGlow`, default off), **`MutationObserver`-protected `(N) ` window title unread badge** (`windowUnreadBadge`, default on), and non-destructive CSS **`MM-DD` creation date prefix** (`sidebarDatePrefix`, default off).
- **Zero-Subprocess Git Bar & Workflow Polish**: All opt-in (default off) — a left-rim **Git branch & worktree pill** reading `.git/HEAD` and `gitdir:` directly over the existing CDP bridge (12s TTL / 64-entry LRU cache, mascot collision avoidance, on-demand branch filter/switch with worktree-occupancy guards, and Git Tree shortcut); **MCP tool card auto-collapse** (`autoCollapseMcpCards`) with 4-way safety guards (running / approval / error / manual-expand `WeakSet`); and **`isTrusted`-gated long-paste-to-`.txt` attachment** (`pasteLongTextAsFile`, `2000`/`4000`/`8000` char thresholds, lossless plain-paste fallback).
- **Standalone Model Color Registry**: Decouples model identity colors and periodic-table palettes into `presets/_models.jsonc` (overridable via `~/.gemini/config/hakiaura/models.jsonc`), automatically harmonizing across dark/light themes with a one-click **Harmonized / Vivid** switch.
- **Conversation Polish & Reading Flow**: Architectural dot grid + pointer glow, frosted user cards, `34px` multi-persona companion avatars (`~/.gemini/config/hakiaura/avatars/` hot-loadable), `CSS.highlights` streaming ink fade-in, `2px` smooth sliding caret, OffscreenCanvas WebGL2 Halftone composer aura, mode-tinted permissions trigger, scroll-up reading lock, jump-free long code folding, aligned review & ask-question cards, draft persistence, enhanced 4-zone context menu, right-pane `@mention` file/directory links, and prompt outline (`Alt+O` / `Alt+↑↓`).
- **4-Segment Hakiprism Telemetry HUD & Passive Quota Bridge**: Keeps the native context ring when Hakiprism is absent; automatically upgrades to a responsive 4-segment telemetry capsule (`Speed` / `Tokens` / `Context` / `Quota`) with a 4-tab frosted popover and deep-link tab jump (`audit` / `files` / `commands` / `fleet` / `browser`) when **Hakiprism** (`v1.4.0+`) is active.
- **Resilient Sidecar & Stateless Three-Tier Storage**: Windows `EPERM`/`EBUSY`/`EACCES` retry atomic writes (`atomic-fs.mjs`), `agent: false` loopback HTTP + `NODE_USE_ENV_PROXY` variable-name diagnostics, and clean storage separation: read-only built-ins in `presets/`, user overrides in `~/.gemini/config/hakiaura/` (`themes/`, `models.jsonc`, `typography.json`, `avatars.json`, `avatars/`), and disposable caches in `~/.gemini/config/hakiaura/cache/`.

---

## Installation

### Prerequisite

Launch Antigravity desktop with `--remote-debugging-port=0` in its shortcut/command so it writes a local `DevToolsActivePort` file for CDP injection.

### Option 1: Release / Antigravity Plugin Market (Recommended)

Install directly via Antigravity Plugin Market (powered by `agy-market.json`), or download the latest `hakiaura.tar.gz` from [GitHub Releases](https://github.com/ffainy/Hakiaura/releases).

> **Recommended Companion**: Pair with **Hakiprism** (`v1.4.0+`) to unlock the full 4-segment bottom Telemetry HUD and primary data source for the Orbital Usage Stats Stage.

### Option 2: Mount Local Source Directory

Point `~/.gemini/config/plugins.json` to the parent folder containing `Hakiaura` (disabling `Hakiaura` in Plugins Manager cleanly unloads all styles and restores the native UI):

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

---

## Architecture & CLI

Built with **Node 22+**, zero build step, and zero external dependencies — injected and hot-reloaded over local CDP under an isolated `hakiaura-` namespace:

- `presets/`: Built-in JSONC themes (`moss-forest.jsonc`, `abyssal-coral.jsonc`, `sunlit-cream.jsonc`, `sea-salt-mist.jsonc`), model color registry (`_models.jsonc`), and zoned typography baseline (`_typography.jsonc`)
- `locales/`: Bilingual UI bundles (`en.json`, `zh-CN.json`)
- `styles/00~55-*.css`: Pure structural tokens, `--hakiaura-z-*` ladder, primitives, shell & sidebar monitor, conversation stream, composer & git bar, widgets, pages, settings, and home stage styles (zero hardcoded theme colors)
- `scripts/00~70-*.js`: Core lifecycle bus & Git/font RPC (`00`–`02`), local font discovery (`03-local-fonts.js`), host perf & `Hakiaura.motion` FPS throttler (`05-host-perf.js`), edge sidebar & parallel monitor (`10`–`11`), shell chrome & universal toolbar pins (`12`–`18`), smooth caret / thought blocks / trusted long-paste (`20`–`23`), conversation polish, reading flow & MCP auto-collapse, drafts, outline & atmosphere (`24`–`29`), passive quota bridge & 4-segment Hakiprism HUD (`30`–`31`), streaming ink / left-rim Git bar / Halftone aura / host compat / context menu / file links (`32`–`39`), 18-column periodic selector (`40`–`41`), 6 V5 mascot skin bundles & engine (`50`–`51`), modular WebGL2 home stages (Star-Dust & Ocean Whale) & orbital stats (`59`–`62`), and 8-tab collapsible Settings Center (`70-hakiaura-settings.js`)
- `sidecars/hakiaura/`: Modular Node sidecar — CDP orchestrator (`main.mjs`), Windows-retry atomic FS (`atomic-fs.mjs`), zero-subprocess Git context reader (`git-context.mjs`), three-tier path manager (`paths.mjs`), shared JSONC & color math (`jsonc.mjs`, `color-math.mjs`), lazy binary asset store (`asset-store.mjs`), Hakiprism client (`prism-client.mjs`), incremental Language Server monitor (`ls-monitor.mjs`), local fallback rollup (`usage-rollup.mjs`), multi-theme compiler (`theme-engine.mjs`), and inheritable typography engine (`typography.mjs`)
- `assets/`: Emblem (`logo.svg`), multi-persona avatars (`avatars/`), inline toolbar SVGs (`toolbar-icons/`), 6 V5 soft-pixel mascot skins + mini companions (`mascot/`), and 5 WebP home portraits + whale breach atlas (`home/`), hydrated lazily on demand
- `tools/`: Offline architectural guardrail (`check-hakiaura.mjs`), i18n checker (`check-i18n.mjs`), release packager & verifier (`pack-release.mjs`), and reusable art pipelines (`mascot-pipeline/`, `avatar-pipeline/`)

```bash
node sidecars/hakiaura/main.mjs --init-config             # Generate user font & avatar starters in ~/.gemini/config/hakiaura/
node sidecars/hakiaura/main.mjs --once                    # Compile and inject into all windows immediately
node sidecars/hakiaura/main.mjs --remove                  # Unload all styles and scripts from windows
node sidecars/hakiaura/main.mjs --list-themes             # List built-in and user theme presets
node sidecars/hakiaura/main.mjs --set-theme sunlit-cream  # Switch and persist the active theme
node sidecars/hakiaura/main.mjs --check-theme             # Audit contrast & verify zero hardcoded CSS colors
node sidecars/hakiaura/main.mjs --print-css               # Preview compiled typography CSS
node sidecars/hakiaura/main.mjs --inspect-fonts           # Inspect matched elements and resolved fonts per zone
node tools/check-hakiaura.mjs --strict                    # Run all offline architectural guardrail checks
node tools/pack-release.mjs                               # Build and verify release hakiaura.tar.gz
```

---

## Credits

**Hakiaura** owes much of its inspiration and evolution to four open-source projects (all code under the MIT License):

- **[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)** (`Claude Style` for DSH) — Core desktop aesthetic direction, status mascot interaction ideas, and the WebGL2 drifting-mist ripple canvas.
- **[eosglyph/agy-claude-studio](https://github.com/eosglyph/agy-claude-studio)** (`Claude Studio` for AGY) — Antigravity UX refinements; periodic-table model selector layout/data (`40-periodic-core.js`), React Fiber / Sidecar Bridge toolbar pinning (`15-toolbar-pins.js`), and zero-polling passive host Redux cache reading.
- **[KCFindstr/hagemi-pet-agy](https://github.com/KCFindstr/hagemi-pet-agy)** — Incremental Sidecar Language Server monitoring (`ls-monitor.mjs`), Swarm subagent companions, post-`/compact` `tokenBreakdown` context estimation & median TTFT telemetry, plus progressive sulk/coax and rival-model jealousy interactions (all Hakiaura mascot art is freshly produced via our own pipeline; none of its CC BY-NC-SA art assets are used).
- **[WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)** — Inspiration for Windows-retry atomic FS (`atomic-fs.mjs`), loopback env-proxy leak diagnostics, Chromium `queryLocalFonts()` CJK `name`-table parsing (`03-local-fonts.js`), WAAPI shared FPS throttling (`Hakiaura.motion`), sidebar parallel monitoring & title unread badge (`11-sidebar-monitor.js`), and zero-subprocess `.git/HEAD` worktree awareness (`git-context.mjs`).

*Note: All Gemini-chan / Hakimi fanart shown in the home stage Easter egg and desktop mascot is strictly for personal desktop display and non-commercial tribute.*
