import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const justfile = readFileSync(path.join(ROOT, 'Justfile'), 'utf8');
const BAZEL = /\bbazel(isk)?\b/;

// A recipe's header line and its indented body. The name must head exactly one recipe.
function recipe(name: string): { header: string; body: string[] } {
	const lines = justfile.split('\n');
	const header = new RegExp(`^${name}( [^:]*)?:`);
	const starts = lines.flatMap((line, i) => (header.test(line) ? [i] : []));
	expect(starts, `recipe ${name}`).toHaveLength(1);
	const start = starts[0]!;
	const body: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (!/^\s/.test(line) || line.trim() === '') break;
		body.push(line.trim());
	}
	return { header: lines[start]!, body };
}

it('TSD-067 just test asks GF for the rows and builds nothing on the host', () => {
	const { header, body } = recipe('test');
	expect(header).toBe('test *args:');
	expect(justfile).toContain('[positional-arguments]\ntest *args:');
	expect(body).toEqual([
		'@command -v gf-test >/dev/null || { echo "The installed GF package must include gf-test and gf-reapi-credhelper." >&2; exit 2; }',
		'@exec gf-test -rows-only -include-builds -cell gf.xoxd.ai -root {{quote(justfile_directory())}} -from {{quote(invocation_directory())}} "$@"',
	]);
});

it('TSD-068 the default recipe lists, and every Bazel call in the Justfile is one batch call', () => {
	const { header, body } = recipe('default');
	expect(header).toBe('default:');
	expect(body).toEqual(['@just --list']);
	const calls = justfile.split('\n').filter((line) => BAZEL.test(line) && !line.trim().startsWith('#'));
	expect(calls.length).toBeGreaterThan(0);
	for (const call of calls) expect(call, call).toMatch(/\bbazel --batch (test|build) /);
});

it('TSD-069 test-local names exactly the targets of the GF rows', () => {
	const plan = JSON.parse(readFileSync(path.join(ROOT, '.github/lanes.json'), 'utf8'));
	const rows = Object.values(plan.actions) as { command: string; targets: string[] }[];
	const { header, body } = recipe('test-local');
	expect(header).toBe('test-local:');
	const calls = body.filter((line) => BAZEL.test(line));
	expect(calls).toHaveLength(2);
	['test', 'build'].forEach((command, i) => {
		const prefix = `cd {{quote(justfile_directory())}} && bazel --batch ${command} `;
		const call = calls[i]!;
		expect(call.startsWith(prefix), call).toBe(true);
		const want = rows.filter((row) => row.command === command).flatMap((row) => row.targets);
		expect(call.slice(prefix.length).trim().split(/\s+/).sort()).toEqual([...want].sort());
	});
});

it('TSD-070 the Justfile runs a plain bash', () => {
	expect(justfile.split('\n')).toContain(
		'set shell := ["bash", "--noprofile", "--norc", "-eu", "-o", "pipefail", "-c"]',
	);
	expect(justfile.match(/set shell/g)).toHaveLength(1);
});
