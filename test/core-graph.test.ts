import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPTIONS: ts.CompilerOptions = {
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	allowImportingTsExtensions: true,
	allowJs: true,
	types: [],
};

interface Graph {
	/** Every file reached by a relative import, the entry included, relative to the repository root. */
	files: string[];
	/** Every import that is not relative, as `specifier -> the package it resolves to` or `-> unresolved`. */
	outside: string[];
}

/**
 * The import graph of an entry file. The TypeScript scanner lists each file's
 * specifiers: static and dynamic imports, re-exports, `import type` and
 * `require`. A relative specifier is followed on disk. Any other specifier is
 * resolved the way a consumer's bundler would and recorded with the package it
 * lands in. A `.svelte` file is not scanned: it is recorded and its name is the
 * finding, because compiling one takes svelte.
 */
function graph(entry: string): Graph {
	const files = new Set<string>();
	const outside = new Set<string>();
	const queue = [path.join(ROOT, entry)];
	for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
		if (files.has(file)) continue;
		files.add(file);
		if (file.endsWith('.svelte')) continue;
		for (const { fileName: spec } of ts.preProcessFile(readFileSync(file, 'utf8'), true, true).importedFiles) {
			if (spec.startsWith('.')) {
				const target = path.resolve(path.dirname(file), spec);
				// A declaration file names its sibling by the .ts or .js path, and a
				// source file may name a .ts sibling by the .js path it compiles to.
				const candidates =
					file.endsWith('.d.ts') && !spec.endsWith('.svelte')
						? [target.replace(/\.[jt]s$/, '.d.ts')]
						: [target, target.replace(/\.js$/, '.ts')];
				const next = candidates.find((c) => existsSync(c));
				if (next === undefined) throw new Error(`${path.relative(ROOT, file)} imports ${spec}, which is not a file`);
				queue.push(next);
				continue;
			}
			const hit = ts.resolveModuleName(spec, file, OPTIONS, ts.sys).resolvedModule;
			outside.add(`${spec} -> ${hit?.packageId?.name ?? (hit ? path.relative(ROOT, hit.resolvedFileName) : 'unresolved')}`);
		}
	}
	return { files: [...files].map((f) => path.relative(ROOT, f)).sort(), outside: [...outside].sort() };
}

const inFolder = (folder: string, ext: string) =>
	readdirSync(path.join(ROOT, folder))
		.filter((f) => f.endsWith(ext) && (ext === '.d.ts' || !f.endsWith('.d.ts')))
		.map((f) => `${folder}/${f}`)
		.sort();

describe('the core entry', () => {
	it('TSD-061 the graph of src/core/index.ts is src/core and nothing else: no svelte, no kit, no package at all', () => {
		const g = graph('src/core/index.ts');
		expect(g.outside).toEqual([]);
		expect(g.files).toEqual(inFolder('src/core', '.ts'));
		expect(g.files.length).toBeGreaterThan(1);
	});

	it('TSD-062 the package root re-exports the core and reaches the same files', () => {
		const g = graph('src/index.ts');
		expect(g.outside).toEqual([]);
		expect(g.files).toEqual([...inFolder('src/core', '.ts'), 'src/index.ts']);
	});

	it('TSD-063 the committed dist/ holds the same for the code and for the types a consumer compiles against', () => {
		for (const [entry, ext] of [
			['dist/core/index.js', '.js'],
			['dist/core/index.d.ts', '.d.ts'],
		] as const) {
			const g = graph(entry);
			expect(g.outside, entry).toEqual([]);
			// tsc emits no import for a file of types only, so the code graph omits types.js.
			const all = inFolder('dist/core', ext);
			expect(g.files, entry).toEqual(ext === '.js' ? all.filter((f) => f !== 'dist/core/types.js') : all);
		}
		expect(graph('dist/index.js').outside).toEqual([]);
		expect(graph('dist/index.d.ts').outside).toEqual([]);
	});

	it('TSD-064 the Kit entry reaches the core only: its types are structural, so it imports no package', () => {
		const g = graph('src/kit/index.ts');
		expect(g.outside).toEqual([]);
		expect(g.files.filter((f) => !f.startsWith('src/core/'))).toEqual(['src/kit/index.ts']);
	});

	it('TSD-065 the same walk does find svelte from the Svelte entry, in src/ and in dist/', () => {
		const src = graph('src/svelte/index.ts');
		expect(src.outside).toEqual(['svelte -> svelte']);
		expect(src.files.filter((f) => f.endsWith('.svelte'))).toEqual([
			'src/svelte/Bdi.svelte',
			'src/svelte/LocaleSwitcher.svelte',
		]);
		expect(graph('dist/svelte/index.js').outside).toEqual(['svelte -> svelte']);
		expect(graph('dist/svelte/context.d.ts').outside).toEqual([]);
	});
});
