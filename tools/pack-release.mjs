#!/usr/bin/env node
/*
 * Hakiaura Release Tarball Packager & Verifier
 * Usage:
 *   node tools/pack-release.mjs [--out <path/to/hakiaura.tar.gz>]
 *
 * Packages ONLY runtime-required files (strictly excluding _aux/, .config/, tools/,
 * docs/showcase/, legacy sidecars/ui_tweaks/, and VCS metadata), then validates the
 * resulting archive via `tools/check-hakiaura.mjs --strict --tarball`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function parseOutArg(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out' && argv[i + 1]) return resolve(argv[i + 1]);
  }
  return join(ROOT, 'hakiaura.tar.gz');
}

const RUNTIME_ENTRIES = [
  'plugin.json',
  'agy-market.json',
  'LICENSE',
  'README.md',
  'README.zh-CN.md',
  'assets',
  'locales',
  'presets',
  'scripts',
  'sidecars/hakiaura',
  'styles',
];

const outPath = parseOutArg(process.argv.slice(2));
for (const rel of RUNTIME_ENTRIES) {
  if (!existsSync(join(ROOT, rel))) {
    console.error(`[pack-release] Missing required runtime entry: ${rel}`);
    process.exit(1);
  }
}

mkdirSync(dirname(outPath), { recursive: true });
execFileSync(
  'tar',
  [
    '-czf',
    outPath,
    '--exclude=.DS_Store',
    '--exclude=Thumbs.db',
    '--exclude=*.log',
    '--exclude=*.tmp',
    '--exclude=assets/mascot/*/*.png',
    ...RUNTIME_ENTRIES,
  ],
  { cwd: ROOT, stdio: 'inherit' },
);

const bytes = statSync(outPath).size;
console.log(`[pack-release] Created ${outPath} (${(bytes / 1024).toFixed(1)} KB)`);

execFileSync(
  process.execPath,
  [join(ROOT, 'tools', 'check-hakiaura.mjs'), '--strict', '--tarball', outPath],
  { cwd: ROOT, stdio: 'inherit' },
);
