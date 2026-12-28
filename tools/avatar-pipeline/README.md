# Avatar Pipeline

Processes 1:1 green-screen (`#00FF00`) or pre-transparent chibi avatar portraits into 256×256 transparent WebP icons ready for `assets/avatars/`.

## Prerequisites

- Windows PowerShell (`powershell.exe`, auto-invoked when called from `pwsh`)
- `cwebp` on `PATH` (e.g. `scoop install libwebp`)
- Optional: `magick` (ImageMagick) for generating dark/light preview contact sheets

## Usage

Process all images in a folder:

```powershell
pwsh -NoProfile -File tools/avatar-pipeline/build-avatars.ps1 `
  -InputDir H:\_temp\avatars-raw `
  -OutDir assets/avatars
```

Process selected files with output renaming (`source=targetStem`) and emit a dark+light contact sheet:

```powershell
pwsh -NoProfile -File tools/avatar-pipeline/build-avatars.ps1 `
  -InputDir H:\_temp\avatars-raw `
  -OutDir assets/avatars `
  -PreviewOut H:\_temp\avatars-raw\preview-sheet.png `
  -Files "gpt-v2.png=gpt,gpt-thinking.png=gpt-thinking,gpt-error.png=gpt-error"
```

## Adding a New Model Avatar

1. Place `<model>.webp` (plus optional `<model>-thinking.webp` / `<model>-error.webp`) into `assets/avatars/` or `~/.gemini/config/hakiaura/avatars/`.
2. Optionally register the model's theme colors in `presets/_models.jsonc` (or `~/.gemini/config/hakiaura/models.jsonc`).
3. Hakiaura automatically discovers new model avatar slots and resolves per-model / per-persona thinking and error variants without code changes.
