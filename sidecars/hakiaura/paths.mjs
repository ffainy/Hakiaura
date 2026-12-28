/*
 * Hakiaura Single Source of Truth for Three-Tier Storage Paths
 * 1) Read-only built-in assets & presets inside PLUGIN_ROOT (overwritten on upgrade)
 * 2) User overrides unified under ~/.gemini/config/hakiaura/ (stateless plugin dir)
 * 3) Disposable runtime caches under ~/.gemini/config/hakiaura/cache/
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export const PLUGIN_NAME = 'hakiaura';
export const PLUGIN_ROOT = resolve(__dirname, '..', '..');
export const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

// Tier 1: Built-in read-only runtime directories
export const STYLES_DIR = join(PLUGIN_ROOT, 'styles');
export const SCRIPTS_DIR = join(PLUGIN_ROOT, 'scripts');
export const LOCALES_DIR = join(PLUGIN_ROOT, 'locales');
export const PRESETS_DIR = join(PLUGIN_ROOT, 'presets');
export const ASSETS_DIR = join(PLUGIN_ROOT, 'assets');
export const TOOLBAR_ICON_OVERRIDES_DIR = join(ASSETS_DIR, 'toolbar-icons');
export const AVATARS_DIR = join(ASSETS_DIR, 'avatars');
export const HOME_ASSETS_DIR = join(ASSETS_DIR, 'home');
export const MASCOT_ASSETS_DIR = join(ASSETS_DIR, 'mascot');
export const BUILTIN_TYPOGRAPHY_FILES = [
  join(PRESETS_DIR, '_typography.jsonc'),
  join(PRESETS_DIR, '_typography.json'),
];
export const BUILTIN_MODELS_FILE = join(PRESETS_DIR, '_models.jsonc');

// Tier 2: User configuration & overrides (persistent across plugin reinstalls/upgrades)
export const USER_CONFIG_DIR = join(homedir(), '.gemini', 'config', 'hakiaura');
export const USER_THEMES_DIR = join(USER_CONFIG_DIR, 'themes');
export const USER_MODELS_FILE = join(USER_CONFIG_DIR, 'models.jsonc');
export const USER_STATE_FILE = join(USER_CONFIG_DIR, 'state.json');
export const USER_AVATARS_DIR = join(USER_CONFIG_DIR, 'avatars');
export const USER_TYPOGRAPHY_FILES = ['typography.json', 'typography.jsonc'];
export const USER_AVATARS_FILES = ['avatars.json', 'avatars.jsonc'];

// Tier 3: Disposable runtime caches
export const USER_CACHE_DIR = join(USER_CONFIG_DIR, 'cache');
export const SYSTEM_FONTS_CACHE_FILE = join(USER_CACHE_DIR, 'fonts-cache.json');
export const USAGE_ROLLUP_CACHE_FILE = join(USER_CACHE_DIR, 'usage-rollup-cache.json');

// Legacy in-plugin .config/ directory (migrated once non-destructively to USER_CONFIG_DIR)
const LEGACY_LOCAL_CONFIG_DIR = join(PLUGIN_ROOT, '.config');

function resolveAppDataDir() {
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support');
  }
  if (process.platform === 'win32') {
    return process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  }
  return process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
}

export const PORT_FILE = join(resolveAppDataDir(), 'Antigravity', 'DevToolsActivePort');
export const HOST_CONFIG_FILE = join(homedir(), '.gemini', 'config', 'config.json');
export const PLUGINS_CONFIG_FILE = join(homedir(), '.gemini', 'config', 'plugins.json');

/**
 * One-time non-destructive migration of user overrides from legacy `<plugin>/.config/`
 * into `~/.gemini/config/hakiaura/` so existing customizations survive the stateless refactor.
 */
export function migrateLegacyLocalConfigOnce() {
  if (!existsSync(LEGACY_LOCAL_CONFIG_DIR)) return;
  try {
    mkdirSync(USER_CONFIG_DIR, { recursive: true });
    for (const name of [...USER_TYPOGRAPHY_FILES, ...USER_AVATARS_FILES]) {
      const src = join(LEGACY_LOCAL_CONFIG_DIR, name);
      const dst = join(USER_CONFIG_DIR, name);
      if (existsSync(src) && !existsSync(dst)) {
        try { copyFileSync(src, dst); } catch {}
      }
    }
    const legacyAvatars = join(LEGACY_LOCAL_CONFIG_DIR, 'avatars');
    if (existsSync(legacyAvatars)) {
      mkdirSync(USER_AVATARS_DIR, { recursive: true });
      for (const entry of readdirSync(legacyAvatars, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const src = join(legacyAvatars, entry.name);
        const dst = join(USER_AVATARS_DIR, entry.name);
        if (!existsSync(dst)) {
          try { copyFileSync(src, dst); } catch {}
        }
      }
    }
  } catch {}
}
