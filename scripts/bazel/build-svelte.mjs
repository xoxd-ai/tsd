#!/usr/bin/env node
// Builds build/svelte (the package's dist/svelte): svelte-package compiles src/svelte (runes, TypeScript stripped)
// and writes .svelte.d.ts beside each component. The pattern of xoxd-spectrogram
// scripts/bazel/build-dist.mjs: BAZEL_TARGET names the external repo root when
// a consumer builds @tsd//:pkg.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

function packageRoot() {
	const target = process.env.BAZEL_TARGET ?? '';
	const match = target.match(/^@@?([^/@][^/]*)\/\//);
	return match ? path.join('external', match[1]) : '.';
}

const require = createRequire(import.meta.url);
const bin = path.join(path.dirname(require.resolve('@sveltejs/package/package.json')), 'svelte-package.js');
const result = spawnSync(
	process.execPath,
	[bin, '-i', 'src/svelte', '-o', process.argv[2] ?? 'build/svelte', '--tsconfig', 'tsconfig.svelte.json'],
	{ cwd: packageRoot(), stdio: 'inherit', env: process.env },
);
if (result.error) process.stderr.write(`build-svelte: failed to spawn: ${result.error.message}\n`);
process.exit(result.status ?? 1);
