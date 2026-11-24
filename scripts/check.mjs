#!/usr/bin/env node
/**
 * Validate every DSH bundle under `plugins/*`:
 * - valid `package.json`, `dsh.bundle.patch`, `icon.svg`, `README.md`
 * - valid `locale/zh.json` and `locale/en.json` with `meta.title` & `meta.description`
 * - JS syntax check (`node --check`) on `index.js`, `client.js`, and `*.mjs` scripts
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginsDir = path.join(rootDir, 'plugins');

if (!fs.existsSync(pluginsDir)) {
  console.error(`Missing plugins directory: ${pluginsDir}`);
  process.exit(1);
}

const dirs = fs.readdirSync(pluginsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
  .map((d) => d.name)
  .sort();

let errors = 0;
function fail(plugin, msg) {
  console.error(`  [FAIL] ${plugin}: ${msg}`);
  errors += 1;
}

for (const dirName of dirs) {
  const dir = path.join(pluginsDir, dirName);
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    fail(dirName, 'missing package.json');
    continue;
  }

  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch (err) {
    fail(dirName, `invalid package.json: ${err.message}`);
    continue;
  }

  if (!pkg.name || !pkg.version) fail(dirName, 'package.json must declare name and version');
  const patchRel = pkg?.dsh?.bundle?.patch;
  if (!patchRel || !fs.existsSync(path.join(dir, patchRel))) {
    fail(dirName, `missing dsh.bundle.patch (${patchRel || 'unset'})`);
  }

  for (const required of ['icon.svg', 'README.md']) {
    if (!fs.existsSync(path.join(dir, required))) {
      fail(dirName, `missing ${required}`);
    }
  }

  for (const loc of ['zh', 'en']) {
    const locPath = path.join(dir, 'locale', `${loc}.json`);
    if (!fs.existsSync(locPath)) {
      fail(dirName, `missing locale/${loc}.json`);
      continue;
    }
    try {
      const data = JSON.parse(fs.readFileSync(locPath, 'utf8'));
      if (!data?.meta?.title || !data?.meta?.description) {
        fail(dirName, `locale/${loc}.json must contain meta.title and meta.description`);
      }
    } catch (err) {
      fail(dirName, `invalid locale/${loc}.json: ${err.message}`);
    }
  }

  if (pkg?.dsh?.client) {
    const clientRel = pkg?.exports?.['./client'];
    if (!clientRel || !fs.existsSync(path.join(dir, typeof clientRel === 'string' ? clientRel : clientRel.default))) {
      fail(dirName, 'dsh.client declared but ./client export file is missing');
    }
  }

  for (const entry of fs.readdirSync(dir)) {
    if ((entry === 'index.js' || entry === 'client.js' || entry.endsWith('.mjs')) && fs.statSync(path.join(dir, entry)).isFile()) {
      try {
        execFileSync(process.execPath, ['--check', path.join(dir, entry)], { stdio: 'pipe' });
      } catch (err) {
        fail(dirName, `syntax error in ${entry}: ${err.stderr?.toString() || err.message}`);
      }
    }
  }

  console.log(`  [OK]   ${pkg.name}@${pkg.version} (${dirName})`);
}

if (errors > 0) {
  console.error(`\nValidation failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`\nValidated ${dirs.length} plugin(s) successfully.`);
