import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

it('TSD-060 MODULE.bazel is the one version site, and package.json agrees with it', () => {
	const module = readFileSync(path.join(ROOT, 'MODULE.bazel'), 'utf8');
	const version = /module\(\s*name = "tsd",\s*version = "([^"]+)"/.exec(module)?.[1];
	const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
	expect(version).toBe(pkg.version);
	const build = readFileSync(path.join(ROOT, 'BUILD.bazel'), 'utf8');
	expect(/npm_package\([^)]*version = "([^"]+)"/s.exec(build)?.[1]).toBe(version);
	expect(pkg.name).toBe('@tinyland/tsd');
});

// svelte is a peer because the Svelte entry imports it, and svelte-package reads the
// range to write Svelte 5 component types. Nothing here imports @sveltejs/kit: the Kit
// entry's types are structural (test/kit-types.ts), so Kit is not declared. An optional
// peer is the one kind a consumer's pnpm override cannot remove (README, Entries).
it('TSD-066 the manifest declares svelte as a peer and nothing else for an installer to add', () => {
	const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
	expect(pkg.peerDependencies).toEqual({ svelte: '^5.57.0' });
	for (const field of ['dependencies', 'peerDependenciesMeta', 'optionalDependencies'])
		expect(pkg[field], field).toBeUndefined();
	expect(pkg.exports['./core']).toEqual({ types: './dist/core/index.d.ts', default: './dist/core/index.js' });
	// The Kit helpers are checked against the Kit 3 in devDependencies.
	expect(pkg.devDependencies['@sveltejs/kit']).toMatch(/^3\./);
});
