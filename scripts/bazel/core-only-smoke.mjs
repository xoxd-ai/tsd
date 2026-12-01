// A server's view of the package (TIN-8889, PHR-DEPLOY-013): node_modules holds
// @tinyland/tsd and nothing else, as after a production install that drops the
// svelte peer (README, Entries). svelte and @sveltejs/kit do not resolve here,
// so an import of either from the core, the root, the Kit helpers or the draft
// command would fail this run.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const absent of ['svelte', '@sveltejs/kit', 'vite', 'typescript'])
	assert.throws(() => require.resolve(absent), { code: 'MODULE_NOT_FOUND' }, `${absent} must not resolve in this test`);

const pkg = JSON.parse(readFileSync(require.resolve('@tinyland/tsd/package.json'), 'utf8'));
for (const field of ['dependencies', 'optionalDependencies']) assert.equal(pkg[field], undefined, `package.json ${field}`);
assert.deepEqual(pkg.peerDependencies, { svelte: '^5.57.0' });

const core = await import('@tinyland/tsd/core');
const cat = core.createCatalogue({
	source: { hi: 'Hello {name}', n: { one: '{count} day', other: '{count} days' } },
	sourceLocale: 'en',
	locales: core.LEWISTON_LOCALES,
	messages: { ar: { hi: 'مرحبا {name}' } },
});
assert.equal(cat.translator('ar').t('hi', { name: 'Cade' }), 'مرحبا \u2068Cade\u2069');
assert.equal(cat.translator('en').t('n', { count: 2 }), '2 days');
assert.ok(cat.translator('en').parts('n', { count: 1 }).length > 0);
assert.equal(core.LEWISTON_LOCALES.ar.dir, 'rtl');
assert.equal(core.DAY_FORMS[core.LEWISTON_LOCALES.ar.intl].months.length, 12);

assert.equal((await import('@tinyland/tsd')).createCatalogue, core.createCatalogue);
assert.equal(typeof (await import('@tinyland/tsd/kit')).localeHandle, 'function');
assert.equal(typeof (await import('@tinyland/tsd/cli')).runDraft, 'function');
await assert.rejects(import('@tinyland/tsd/svelte/context'), { code: 'ERR_MODULE_NOT_FOUND' }, 'the Svelte entry needs svelte');
console.log(`@tinyland/tsd ${pkg.version}: core, root, kit and cli load with no svelte installed`);
