// The committed dist/ is the build of src/ (TIN-8889). A pnpm git dependency
// installs dist/ as committed, so every file must equal the tsc and
// svelte-package output in //:dist_tree, and neither side may hold an extra file.
// bazel run //:write_dist rewrites dist/ from the build.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

function files(dir) {
	const out = [];
	const walk = (d) => {
		for (const e of readdirSync(d)) {
			const p = path.join(d, e);
			if (statSync(p).isDirectory()) walk(p);
			else out.push(path.relative(dir, p));
		}
	};
	walk(dir);
	return out.sort();
}

const built = path.resolve(process.argv[2]);
const committed = path.resolve('dist');
const a = files(built);
const b = files(committed);
const problems = [];
for (const f of a) if (!b.includes(f)) problems.push(`missing from dist/: ${f}`);
for (const f of b) if (!a.includes(f)) problems.push(`not in the build: dist/${f}`);
for (const f of a.filter((x) => b.includes(x)))
	if (!readFileSync(path.join(built, f)).equals(readFileSync(path.join(committed, f)))) problems.push(`differs: dist/${f}`);
if (problems.length) {
	console.error(`${problems.join('\n')}\nThe committed dist/ differs from the build of src/. Run bazel run //:write_dist and commit dist/.`);
	process.exit(1);
}
console.log(`dist/: ${a.length} files equal the build`);
