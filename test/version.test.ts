import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

it('TSD-060 MODULE.bazel is the one version site: package.json and the svelte and kit peers agree with it', () => {
	const module = readFileSync(path.join(ROOT, 'MODULE.bazel'), 'utf8');
	const version = /module\(\s*name = "tsd",\s*version = "([^"]+)"/.exec(module)?.[1];
	const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
	expect(version).toBe(pkg.version);
	const build = readFileSync(path.join(ROOT, 'BUILD.bazel'), 'utf8');
	expect(/npm_package\([^)]*version = "([^"]+)"/s.exec(build)?.[1]).toBe(version);
	expect(pkg.name).toBe('@tinyland/tsd');
	expect(pkg.peerDependencies).toEqual({ '@sveltejs/kit': '^3.0.0', svelte: '^5.57.0' });
});
