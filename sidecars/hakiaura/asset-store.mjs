/*
 * On-Demand Binary Asset Loader (Home Portraits & Mascot Skins)
 * - Reads WebP files directly from assets/home/ and assets/mascot/<skinId>/sprites/
 * - Caches encoded data URIs in Node memory keyed by manifest mtime
 * - Prevents 1.5 MB+ binary payloads from being embedded in hot-reloaded scripts/*.js
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { HOME_ASSETS_DIR, MASCOT_ASSETS_DIR } from './paths.mjs';

const SAFE_SKIN_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/i;

function encodeWebpDataUri(filePath) {
  try {
    if (!existsSync(filePath)) return '';
    const buf = readFileSync(filePath);
    if (!buf || buf.length === 0) return '';
    return `data:image/webp;base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

let homeCache = { mtimeMs: -1, payload: null };

export function readHomePortraitsBundle() {
  const manifestPath = join(HOME_ASSETS_DIR, 'manifest.json');
  if (!existsSync(manifestPath)) {
    return { ok: false, error: 'home_manifest_missing', regular: [], easterEggs: [], easterEggChance: 0.06 };
  }
  let mtimeMs = 0;
  try {
    mtimeMs = Math.round(statSync(manifestPath).mtimeMs);
  } catch {}
  if (homeCache.payload && homeCache.mtimeMs === mtimeMs) {
    return homeCache.payload;
  }
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const hydrate = (entry) => ({
      ...entry,
      url: entry?.file ? encodeWebpDataUri(join(HOME_ASSETS_DIR, entry.file)) : '',
    });
    const payload = {
      ok: true,
      easterEggChance: Number.isFinite(manifest.easterEggChance) ? manifest.easterEggChance : 0.06,
      regular: Array.isArray(manifest.regular) ? manifest.regular.map(hydrate) : [],
      easterEggs: Array.isArray(manifest.easterEggs) ? manifest.easterEggs.map(hydrate) : [],
    };
    homeCache = { mtimeMs, payload };
    return payload;
  } catch (err) {
    return { ok: false, error: err?.message || 'home_manifest_invalid', regular: [], easterEggs: [], easterEggChance: 0.06 };
  }
}

const mascotSkinCache = new Map(); // skinId -> { mtimeMs, payload }

export function readMascotSkinBundle(skinId) {
  const id = String(skinId || '').trim();
  if (!id || !SAFE_SKIN_RE.test(id)) {
    return { ok: false, skinId: id, error: 'invalid_skin_id' };
  }
  const skinDir = join(MASCOT_ASSETS_DIR, id);
  const manifestPath = join(skinDir, 'skin.json');
  if (!existsSync(manifestPath)) {
    return { ok: false, skinId: id, error: 'skin_manifest_missing' };
  }
  let mtimeMs = 0;
  try {
    mtimeMs = Math.round(statSync(manifestPath).mtimeMs);
  } catch {}
  const cached = mascotSkinCache.get(id);
  if (cached && cached.mtimeMs === mtimeMs) {
    return cached.payload;
  }
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const spritesDir = join(skinDir, 'sprites');
    const bodies = {};
    for (const [k, file] of Object.entries(manifest.bodies || {})) {
      const uri = encodeWebpDataUri(join(spritesDir, file));
      if (uri) bodies[k] = uri;
    }
    const parts = {};
    for (const [group, map] of Object.entries(manifest.parts || {})) {
      parts[group] = {};
      for (const [k, file] of Object.entries(map || {})) {
        const uri = encodeWebpDataUri(join(spritesDir, file));
        if (uri) parts[group][k] = uri;
      }
    }
    const clones = [];
    for (const file of Array.isArray(manifest.clones) ? manifest.clones : []) {
      const uri = encodeWebpDataUri(join(spritesDir, file));
      if (uri) clones.push(uri);
    }
    const clips = {};
    for (const [k, meta] of Object.entries(manifest.clips || {})) {
      const file = typeof meta === 'string' ? meta : meta?.file;
      const uri = file ? encodeWebpDataUri(join(spritesDir, file)) : '';
      if (uri) {
        clips[k] = {
          url: uri,
          frames: Number(meta?.frames) || 1,
          ms: Number(meta?.ms) || 160,
        };
      }
    }
    const payload = { ok: true, skinId: id, bodies, parts, clones, clips };
    mascotSkinCache.set(id, { mtimeMs, payload });
    return payload;
  } catch (err) {
    return { ok: false, skinId: id, error: err?.message || 'skin_manifest_invalid' };
  }
}

let homeWhaleAtlasCache = { mtimeMs: -1, payload: null };

export function readHomeWhaleAtlas() {
  const atlasPath = join(HOME_ASSETS_DIR, 'breach-atlas.webp');
  if (!existsSync(atlasPath)) {
    return { ok: false, error: 'whale_atlas_missing', url: '' };
  }
  let mtimeMs = 0;
  try {
    mtimeMs = Math.round(statSync(atlasPath).mtimeMs);
  } catch {}
  if (homeWhaleAtlasCache.payload && homeWhaleAtlasCache.mtimeMs === mtimeMs) {
    return homeWhaleAtlasCache.payload;
  }
  const url = encodeWebpDataUri(atlasPath);
  const payload = url
    ? { ok: true, url, width: 192, height: 108, columns: 12, frames: 137 }
    : { ok: false, error: 'whale_atlas_empty', url: '' };
  homeWhaleAtlasCache = { mtimeMs, payload };
  return payload;
}

export function clearBinaryAssetCaches() {
  homeCache = { mtimeMs: -1, payload: null };
  homeWhaleAtlasCache = { mtimeMs: -1, payload: null };
  mascotSkinCache.clear();
}
