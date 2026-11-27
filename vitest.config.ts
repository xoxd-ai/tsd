import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

// Rooted at this file: Bazel runs vitest from the runfiles root, not the package.
export default defineConfig({
	root: fileURLToPath(new URL('.', import.meta.url)),
	// The sandbox leaves bazel-bin/node_modules read-only, so the Vite cache lives in the test's temp folder.
	cacheDir: process.env.TEST_TMPDIR ? `${process.env.TEST_TMPDIR}/vite` : undefined,
	plugins: [svelte({ compilerOptions: { runes: true } })],
	test: {
		include: ['test/**/*.test.ts'],
		environment: 'node',
		passWithNoTests: false,
		testTimeout: 60_000,
	},
});
