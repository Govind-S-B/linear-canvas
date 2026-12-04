#!/usr/bin/env node
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const home = process.env.LINEAR_CANVAS_INSTALL_HOME || homedir();
const source = join(home, '.agents/plugins/sources/linear-canvas');
const catalogPath = join(home, '.agents/plugins/marketplace.json');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
// Fail before touching the catalog if dependencies or the UI build are missing.
await readFile(join(root, 'dist/index.html'));
await readFile(join(root, 'node_modules/tsx/dist/loader.mjs'));
const manifest = JSON.parse(await readFile(join(root, 'plugin/manifest.json'), 'utf8'));
manifest.version = pkg.version;
let catalog;
try { catalog = JSON.parse(await readFile(catalogPath, 'utf8')); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  catalog = { name: 'linear-canvas-local', interface: { displayName: 'Local plugins' }, plugins: [] };
}
if (!Array.isArray(catalog.plugins) || !catalog.name) throw new Error('Invalid personal marketplace; left unchanged.');
const entry = {
  name: 'linear-canvas', source: { source: 'local', path: './' + relative(home, source).split('\\').join('/') },
  policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Productivity',
};
const index = catalog.plugins.findIndex(p => p.name === entry.name);
if (index < 0) catalog.plugins.push(entry); else catalog.plugins[index] = entry;
await mkdir(join(source, '.codex-plugin'), { recursive: true });
await writeFile(join(source, '.codex-plugin/plugin.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(join(source, '.mcp.json'), JSON.stringify({ mcpServers: { linear_canvas: {
  command: process.execPath,
  args: ['--import', join(root, 'node_modules/tsx/dist/loader.mjs'), join(root, 'server/stdio.ts')],
  cwd: root,
} } }, null, 2) + '\n');
await mkdir(dirname(catalogPath), { recursive: true });
try { await copyFile(catalogPath, catalogPath + '.backup'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
await writeFile(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
if (!process.argv.includes('--catalog-only')) {
  const result = spawnSync(process.env.CODEX_CLI || 'codex', ['plugin', 'add', `linear-canvas@${catalog.name}`, '--json'], { stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    console.error('Catalog prepared. Install Linear Canvas from Local plugins in Codex, or set CODEX_CLI to its CLI executable.');
    process.exitCode = 1;
  }
}
console.log(`Linear Canvas ${pkg.version}: ${source}\nSource checkout: ${root}\nRestart the local canvas server, then reload Codex after updating the plugin. Keep this checkout in place.`);
