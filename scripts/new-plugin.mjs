#!/usr/bin/env node
/**
 * Scaffold a new DSH plugin under `plugins/<name>`.
 *
 * Usage:
 *   node scripts/new-plugin.mjs dsh-my-feature [--kind ui|patch] [--title "中文标题"]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const USAGE = 'Usage: node scripts/new-plugin.mjs <kebab-name> [--kind ui|patch] [--title "中文标题"]';

let parsed;
try {
  parsed = parseArgs({
    args: process.argv.slice(2),
    options: {
      kind: { type: 'string', default: 'ui' },
      title: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
    allowPositionals: true,
  });
} catch (err) {
  console.error(err.message);
  console.error(USAGE);
  process.exit(2);
}

if (parsed.values.help) {
  console.log(USAGE);
  process.exit(0);
}

const rawName = parsed.positionals[0];
if (!rawName || parsed.positionals.length > 1 || !/^[a-z][a-z0-9-]*$/.test(rawName)) {
  console.error(USAGE);
  process.exit(2);
}

const kind = parsed.values.kind ?? 'ui';
if (kind !== 'ui' && kind !== 'patch') {
  console.error(`Unsupported --kind "${kind}" (expected "ui" or "patch")`);
  process.exit(2);
}

const dirName = rawName.startsWith('dsh-') ? rawName : `dsh-${rawName}`;
const pkgName = `@local/${dirName}`;
const titleZh = parsed.values.title || dirName;
const titleEn = dirName
  .replace(/^dsh-/, '')
  .replace(/-/g, ' ')
  .replace(/^[a-z]/, (c) => c.toUpperCase());
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const targetDir = path.join(rootDir, 'plugins', dirName);

if (fs.existsSync(targetDir)) {
  console.error(`Plugin directory already exists: ${targetDir}`);
  process.exit(1);
}

fs.mkdirSync(path.join(targetDir, 'locale'), { recursive: true });

const pkg = {
  name: pkgName,
  version: '0.1.0',
  private: true,
  description: `Custom DSH ${kind} bundle: ${dirName}.`,
  type: 'module',
  exports: {
    ...(kind === 'ui' ? { '.': './index.js', './client': './client.js' } : { './cordis.patch.yml': './cordis.patch.yml' }),
    './locale/*.json': './locale/*.json',
    './icon': './icon.svg',
  },
  files: [
    ...(kind === 'ui' ? ['index.js', 'client.js'] : []),
    'cordis.patch.yml',
    'locale/*.json',
    'icon.svg',
    'README.md',
  ],
  dsh: {
    bundle: { patch: './cordis.patch.yml' },
    ...(kind === 'ui'
      ? {
        client: {
          platform: 'web',
          immediately: true,
          inject: ['@deepseek-ai/dsh-client-ui-chat'],
        },
      }
      : {}),
  },
};

fs.writeFileSync(path.join(targetDir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
fs.writeFileSync(
  path.join(targetDir, 'cordis.patch.yml'),
  kind === 'ui'
    ? `- insert:\n    - id: ${dirName}\n      name: '${pkgName}'\n      config: {}\n`
    : `# Override or insert Host configuration rows here\n- insert: []\n`,
);

if (kind === 'ui') {
  fs.writeFileSync(path.join(targetDir, 'index.js'), 'export function apply() {}\n');
  fs.writeFileSync(
    path.join(targetDir, 'client.js'),
    `window.__ModuleLoader__.load({\n  id: '${pkgName}',\n  factory() {\n    function apply(ctx) {\n      ctx.effect(() => () => {}, '${dirName}: lifecycle');\n    }\n    return {\n      inject: ['slots'],\n      apply,\n    };\n  },\n});\n`,
  );
}

fs.writeFileSync(
  path.join(targetDir, 'locale', 'zh.json'),
  `${JSON.stringify({ meta: { title: titleZh, description: `${titleZh} 插件说明。` } }, null, 2)}\n`,
);
fs.writeFileSync(
  path.join(targetDir, 'locale', 'en.json'),
  `${JSON.stringify({ meta: { title: titleEn, description: `Description for ${dirName}.` } }, null, 2)}\n`,
);
fs.writeFileSync(
  path.join(targetDir, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none">\n  <rect x="6" y="6" width="24" height="24" rx="6" stroke="#3F77D8" stroke-width="2" />\n  <circle cx="18" cy="18" r="5" fill="#67C7FE" />\n</svg>\n`,
);
fs.writeFileSync(
  path.join(targetDir, 'README.md'),
  `# ${pkgName}\n\n${titleZh}。\n`,
);

console.log(`Created ${pkgName} at ${targetDir}`);
