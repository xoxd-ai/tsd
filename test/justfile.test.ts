import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const justfile = readFileSync(path.join(ROOT, 'Justfile'), 'utf8');

// Each recipe's header line and its indented body.
function recipe(name: string): string {
	const lines = justfile.split('\n');
	const start = lines.findIndex((line) => new RegExp(`^${name}( [^:]*)?:`).test(line));
	expect(start, `recipe ${name}`).toBeGreaterThanOrEqual(0);
	const body: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (!/^\s/.test(line) || line.trim() === '') break;
		body.push(line.trim());
	}
	return body.join('\n');
}

it('TSD-067 just test asks GF for the rows and builds nothing on the host', () => {
	const body = recipe('test');
	expect(body).toMatch(
		/exec gf-test -rows-only -include-builds -root \{\{quote\(justfile_directory\(\)\)\}\} -from \{\{quote\(invocation_directory\(\)\)\}\} "\$@"/,
	);
	expect(body).not.toMatch(/\bbazel\b/);
	expect(justfile).toMatch(/\[positional-arguments\]\ntest \*args:/);
});

it('TSD-068 the default recipe lists, and every Bazel call in the Justfile is one batch call', () => {
	expect(recipe('default')).toBe('@just --list');
	const calls = justfile.split('\n').filter((line) => /\bbazel /.test(line) && !line.trim().startsWith('#'));
	expect(calls.length).toBeGreaterThan(0);
	for (const call of calls) expect(call, call).toMatch(/\bbazel --batch (test|build) /);
});

it('TSD-069 test-local names exactly the targets of the GF rows', () => {
	const plan = JSON.parse(readFileSync(path.join(ROOT, '.github/lanes.json'), 'utf8'));
	const rows = Object.values(plan.actions) as { command: string; targets: string[] }[];
	const body = recipe('test-local');
	for (const command of ['test', 'build']) {
		const want = rows.filter((row) => row.command === command).flatMap((row) => row.targets);
		const line = body.split('\n').find((l) => l.includes(`bazel --batch ${command} `));
		expect(line, command).toBeDefined();
		const got = line!.split(`bazel --batch ${command} `)[1].trim().split(/\s+/);
		expect(got.sort()).toEqual([...want].sort());
	}
});
