// The published package as a consumer resolves it (TIN-8889): every export
// loads, the tsd bin and the Svelte components ship, and no archive or test
// file leaks in.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve('@tinyland/tsd/package.json'));
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

const core = await import('@tinyland/tsd');
for (const name of ['createCatalogue', 'formatter', 'LEWISTON_LOCALES', 'switcherItems', 'accented', 'mirrored'])
	assert.equal(typeof core[name] !== 'undefined', true, `@tinyland/tsd exports ${name}`);
const kit = await import('@tinyland/tsd/kit');
for (const name of ['localeHandle', 'localeMatcher', 'localeEntries']) assert.equal(typeof kit[name], 'function', name);
const cli = await import('@tinyland/tsd/cli');
assert.equal(typeof cli.runDraft, 'function');

const cat = core.createCatalogue({
	source: { hi: 'Hello {name}' },
	sourceLocale: 'en',
	locales: core.LEWISTON_LOCALES,
	messages: { ar: { hi: 'مرحبا {name}' } },
});
assert.equal(cat.translator('ar').t('hi', { name: 'Cade' }), 'مرحبا ⁨Cade⁩');
assert.equal(cat.translator('so').state('hi'), 'fallback');

const bin = path.join(root, pkg.bin.tsd);
assert.ok(existsSync(bin), 'the tsd bin ships');
assert.match(readFileSync(bin, 'utf8'), /^#!\/usr\/bin\/env node/);
for (const f of ['Bdi.svelte', 'Bdi.svelte.d.ts', 'LocaleSwitcher.svelte', 'LocaleSwitcher.svelte.d.ts', 'index.js', 'index.d.ts'])
	assert.ok(existsSync(path.join(root, 'dist', 'svelte', f)), `dist/svelte/${f}`);
assert.doesNotMatch(readFileSync(path.join(root, 'dist', 'svelte', 'index.js'), 'utf8'), /\.ts['"]/);
assert.ok(existsSync(path.join(root, 'dist', 'index.d.ts')));
const top = readdirSync(root).sort();
assert.deepEqual(top, ['LICENSE', 'README.md', 'dist', 'package.json'], `package root: ${top}`);
console.log(`@tinyland/tsd ${pkg.version}: exports, bin and components ok`);
