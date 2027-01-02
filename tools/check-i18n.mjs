#!/usr/bin/env node
/*
 * Hakiaura i18n static check
 * Usage: node tools/check-i18n.mjs
 *
 * - Validates every locales/*.json (meta id, key parity, placeholders, empty values)
 * - Scans scripts/*.js for literal t('...') / trOr('...') keys missing from any locale
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES_DIR = join(ROOT, 'locales');
const SCRIPTS_DIR = join(ROOT, 'scripts');
const BASE_LOCALE = 'zh-CN';
const SKIP_SCRIPTS = new Set(['50-mascot-hakimi.js', '50-mascot-hakimi-sit.js', '50-mascot-xiaoyu.js', '50-mascot-xiaoyu-sit.js', '50-mascot-claude.js', '50-mascot-claude-sit.js', '59-home-hakimi-asset.js']);

const issues = [];
const warn = (msg) => issues.push(msg);

function readJson(file) {
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

const localeFiles = readdirSync(LOCALES_DIR)
  .filter((name) => name.toLowerCase().endsWith('.json'))
  .sort((a, b) => a.localeCompare(b));

const locales = new Map();
for (const name of localeFiles) {
  try {
    const data = readJson(join(LOCALES_DIR, name));
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      warn(`locales/${name}: root must be an object`);
      continue;
    }
    const meta = data._meta && typeof data._meta === 'object' ? data._meta : {};
    const id = String(meta.id || name.replace(/\.json$/i, '')).trim();
    if (!id) {
      warn(`locales/${name}: missing _meta.id`);
      continue;
    }
    if (locales.has(id)) {
      warn(`locales/${name}: duplicate locale id "${id}"`);
      continue;
    }
    if (!meta.label) warn(`locales/${name}: missing _meta.label`);
    const keys = new Map();
    for (const [key, value] of Object.entries(data)) {
      if (key === '_meta') continue;
      if (typeof value !== 'string') {
        warn(`locales/${name}: value for "${key}" must be a string`);
        continue;
      }
      if (!value.trim()) warn(`locales/${name}: empty value for "${key}"`);
      keys.set(key, value);
    }
    locales.set(id, { name, keys });
  } catch (err) {
    warn(`locales/${name}: failed to parse (${err?.message || err})`);
  }
}

if (!locales.has(BASE_LOCALE)) {
  warn(`base locale "${BASE_LOCALE}" not found in locales/`);
}

if (locales.has(BASE_LOCALE)) {
  const base = locales.get(BASE_LOCALE);
  const placeholderSet = (text) =>
    Array.from(new Set(Array.from(String(text).matchAll(/\{(\w+)\}/g), (m) => m[1])))
      .sort()
      .join(',');

  for (const [id, locale] of locales) {
    if (id === BASE_LOCALE) continue;
    for (const key of base.keys.keys()) {
      if (!locale.keys.has(key)) warn(`locales/${locale.name}: missing key "${key}" (present in ${BASE_LOCALE})`);
    }
    for (const [key, value] of locale.keys) {
      const baseValue = base.keys.get(key);
      if (baseValue === undefined) {
        warn(`locales/${locale.name}: extra key "${key}" not present in ${BASE_LOCALE}`);
        continue;
      }
      const a = placeholderSet(baseValue);
      const b = placeholderSet(value);
      if (a !== b) {
        warn(`locales/${locale.name}: placeholder mismatch for "${key}" (${BASE_LOCALE}: ${a || '-'} | ${id}: ${b || '-'})`);
      }
    }
  }
}

const usedKeys = new Map();
for (const name of readdirSync(SCRIPTS_DIR)) {
  if (!name.endsWith('.js') || SKIP_SCRIPTS.has(name)) continue;
  const src = readFileSync(join(SCRIPTS_DIR, name), 'utf8');
  for (const re of [/\b(?:t|trOr)\(\s*'([^']+)'/g, /\b(?:t|trOr)\(\s*"([^"]+)"/g]) {
    for (const match of src.matchAll(re)) {
      const key = match[1];
      if (!usedKeys.has(key)) usedKeys.set(key, new Set());
      usedKeys.get(key).add(name);
    }
  }
}

for (const [key, files] of usedKeys) {
  for (const [id, locale] of locales) {
    if (!locale.keys.has(key)) {
      warn(`locales/${locale.name}: missing key "${key}" used in ${Array.from(files).join(', ')}`);
    }
  }
}

const localeSummary = Array.from(locales.entries())
  .map(([id, locale]) => `${id} (${locale.name}, ${locale.keys.size} keys)`)
  .join(', ');
console.log(`[check-i18n] locales: ${localeSummary || '(none)'}`);
console.log(`[check-i18n] literal keys referenced in scripts: ${usedKeys.size}`);

if (issues.length > 0) {
  for (const msg of issues) console.error(`[check-i18n] ${msg}`);
  console.error(`[check-i18n] Failed with ${issues.length} issue(s).`);
  process.exit(1);
}
console.log('[check-i18n] All locale files passed cleanly!');
