import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runDraft, type DraftIO } from '../src/cli/draft.ts';
import { translateRefineProvider } from '../src/cli/providers.ts';
import type { DraftFile } from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'fixtures');

/** A fresh copy of the fixture app (config, locales, drafts, translations) in a temp folder. */
function app(): string {
	const root = mkdtempSync(path.join(process.env.TEST_TMPDIR ?? tmpdir(), 'tsd-draft-'));
	cpSync(FIXTURES, root, { recursive: true });
	writable(root);
	return path.join(root, 'app');
}

/** Bazel runfiles are read-only and cpSync keeps their modes, so the copy is made writable. */
function writable(p: string): void {
	const st = statSync(p);
	chmodSync(p, st.mode | 0o200);
	if (st.isDirectory()) for (const e of readdirSync(p)) writable(path.join(p, e));
}

function io(cwd: string, extra: Partial<DraftIO> = {}) {
	const out: string[] = [];
	const err: string[] = [];
	return {
		out,
		err,
		io: {
			cwd,
			env: {},
			stdout: (s: string) => out.push(s),
			stderr: (s: string) => err.push(s),
			now: () => new Date('2026-11-26T12:00:00Z'),
			...extra,
		} satisfies DraftIO,
	};
}

const drafts = (dir: string, l: string): DraftFile => JSON.parse(readFileSync(path.join(dir, 'drafts', `${l}.json`), 'utf8'));

describe('tsd draft', () => {
	it('TSD-040 --list names each locale’s missing and stale keys and writes nothing; --check fails while gaps remain', async () => {
		const dir = app();
		const a = io(dir);
		expect(await runDraft(['--list'], a.io)).toBe(0);
		const text = a.out.join('');
		expect(text).toContain('so\t6 missing\t1 stale');
		expect(text).toContain('  stale\tnav.home');
		// fr has its own catalogue for 5 of 7 keys.
		expect(text).toContain('fr\t2 missing\t0 stale');
		expect(text).toContain('ar\t7 missing\t0 stale');
		expect(text).not.toContain('en-XA');
		expect(existsSync(path.join(dir, 'drafts', 'fr.json'))).toBe(false);
		expect(await runDraft(['--check', '--locale', 'fr'], io(dir).io)).toBe(1);
		expect(await runDraft(['--locale', 'xx'], io(dir).io)).toBe(2);
	});

	it('TSD-041 the file provider fills the gaps, writes drafts marked draft with their source, and keeps placeholders', async () => {
		const dir = app();
		const a = io(dir);
		const code = await runDraft(['--provider', 'file', '--file', 'translations.json'], a.io);
		// fr's "Rechercher {q}" invents a placeholder and ar lacks four keys: both are reported, not written.
		expect(code).toBe(1);
		expect(a.err.join('')).toContain('fr\tcommon.search: no usable translation');
		const so = drafts(dir, 'so');
		expect(so.tsd).toBe('drafts/1');
		expect(Object.keys(so.entries)).toEqual([
			'nav.home',
			'nav.about',
			'common.asOf',
			'common.search',
			'card.units',
			'error.whereNext',
			'draft.label',
		]);
		expect(so.entries['nav.home']).toEqual({
			state: 'draft',
			text: 'Bogga hore',
			source: 'Home',
			provider: 'file',
			at: '2026-11-26T12:00:00.000Z',
		});
		// Somali has one and other; each takes its own English form.
		expect(so.entries['card.units']!.text).toEqual({ one: '{count} guri', other: '{count} guri' });
		expect(so.entries['card.units']!.source).toEqual({ one: '{count} unit', other: '{count} units' });
		const fr = drafts(dir, 'fr');
		expect(Object.keys(fr.entries)).toEqual(['nav.about']);
		const ar = drafts(dir, 'ar');
		expect(Object.keys(ar.entries)).toEqual(['nav.about', 'common.search', 'draft.label']);
		// A second run finds only the gaps the provider could not fill.
		const b = io(dir);
		await runDraft(['--list'], b.io);
		expect(b.out.join('')).toContain('so\t0 missing\t0 stale');
		expect(b.out.join('')).toContain('ar\t4 missing\t0 stale');
	});

	it('TSD-042 an Arabic plural is drafted for each of its six categories from the matching English form', async () => {
		const dir = app();
		writeFileSync(
			path.join(dir, 'translations.json'),
			JSON.stringify({ ar: { 'card.units#one': 'وحدة {count}', 'card.units#other': '{count} وحدات' } }),
		);
		await runDraft(['--provider', 'file', '--file', 'translations.json', '--locale', 'ar'], io(dir).io);
		expect(drafts(dir, 'ar').entries['card.units']!.text).toEqual({
			zero: '{count} وحدات',
			one: 'وحدة {count}',
			two: '{count} وحدات',
			few: '{count} وحدات',
			many: '{count} وحدات',
			other: '{count} وحدات',
		});
	});

	it('TSD-043 translate-refine posts each text to the lane 4 entry from --endpoint or TSD_TRANSLATE_URL, and polls a pending one', async () => {
		const dir = app();
		const calls: { method: string; url: string; auth: string | null; body: Record<string, unknown> | null }[] = [];
		let n = 0;
		const sent = new Map<string, string>();
		const fakeFetch = (async (url: string, init: RequestInit = {}) => {
			const h = new Headers(init.headers);
			const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
			calls.push({ method: init.method ?? 'GET', url, auth: h.get('authorization'), body });
			const json = (status: number, doc: object) =>
				new Response(JSON.stringify(doc), { status, headers: { 'content-type': 'application/json' } });
			if (body) {
				const id = `r${++n}`;
				const text = String(body.text);
				sent.set(id, text);
				// The fourth text is still running when the wait ends; the Somali draft.label fails.
				if (n === 4) return json(202, { schema: 'cade.translate-result/v1', request_id: id, status: 'pending', label: 'draft' });
				if (text.startsWith('machine draft')) return json(200, { request_id: id, status: 'failed', label: 'draft', text: null });
				return json(200, { schema: 'cade.translate-result/v1', request_id: id, status: n % 2 ? 'refined' : 'unchecked', engine: 'refine', label: 'draft', text: `«${text}»` });
			}
			const id = url.split('/').pop()!;
			return json(200, { request_id: id, status: 'fallback', engine: 'libretranslate', label: 'draft', text: `«${sent.get(id)}» (mt)` });
		}) as unknown as typeof fetch;
		const none = io(dir, { fetch: fakeFetch });
		expect(await runDraft(['--locale', 'so'], none.io)).toBe(2);
		expect(none.err.join('')).toContain('TSD_TRANSLATE_URL');
		const a = io(dir, {
			fetch: fakeFetch,
			pollMs: 1,
			env: { TSD_TRANSLATE_URL: 'http://translate.invalid/v1/translate/', TSD_TRANSLATE_BEARER: 'test-bearer' },
		});
		// draft.label failed, so the run reports it and exits 1.
		expect(await runDraft(['--locale', 'so', '--batch', '3'], a.io)).toBe(1);
		const posts = calls.filter((c) => c.method === 'POST');
		expect(posts).toHaveLength(8);
		expect(posts.every((c) => c.url === 'http://translate.invalid/v1/translate')).toBe(true);
		expect(posts.every((c) => c.auth === 'Bearer test-bearer')).toBe(true);
		expect(posts.map((c) => c.body!.text)).toContain('As of {date}');
		expect(posts[0]!.body).toEqual({ source: 'en', target: 'so', text: 'Home', wait_ms: 20000 });
		const gets = calls.filter((c) => c.method === 'GET');
		expect(gets.map((c) => c.url)).toEqual(['http://translate.invalid/v1/translate/r4']);
		const so = drafts(dir, 'so');
		expect(Object.keys(so.entries)).not.toContain('draft.label');
		expect(so.entries['nav.home']).toMatchObject({ text: '«Home»', provider: 'translate-refine refined/refine', state: 'draft' });
		expect(Object.values(so.entries).map((e) => e.provider)).toContain('translate-refine fallback/libretranslate');
		const b = io(dir, { fetch: fakeFetch });
		expect(await runDraft(['--locale', 'fr', '--endpoint', 'http://other.invalid/v1/translate'], b.io)).toBe(0);
		expect(calls.at(-1)!.url).toBe('http://other.invalid/v1/translate');
		expect(calls.at(-1)!.auth).toBeNull();
	});

	it('TSD-045 one HTTP error or timeout leaves only its own key untranslated; every other draft is still written', async () => {
		const dir = app();
		const fakeFetch = (async (_url: string, init: RequestInit = {}) => {
			const text = String((JSON.parse(String(init.body)) as { text: unknown }).text);
			if (text === 'Home') return new Response('busy', { status: 503, statusText: 'Service Unavailable' });
			if (text === 'Search') throw new DOMException('The operation timed out.', 'TimeoutError');
			return new Response(JSON.stringify({ schema: 'cade.translate-result/v1', status: 'refined', engine: 'refine', text: `«${text}»` }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		}) as unknown as typeof fetch;
		const provider = translateRefineProvider({ endpoint: 'http://translate.invalid/v1/translate', fetch: fakeFetch, concurrency: 2 });
		const res = await provider.translate({
			source: 'en',
			target: 'so',
			targetTag: 'so',
			items: [
				{ id: 'nav.home', text: 'Home', placeholders: [] },
				{ id: 'common.search', text: 'Search', placeholders: [] },
				{ id: 'nav.about', text: 'About', placeholders: [] },
			],
		});
		expect([...res.texts]).toEqual([['nav.about', '«About»']]);
		expect(res.errors?.get('nav.home')).toContain('503');
		expect(res.errors?.get('common.search')).toContain('timed out');
		const a = io(dir, { fetch: fakeFetch, env: { TSD_TRANSLATE_URL: 'http://translate.invalid/v1/translate' } });
		// The two failed keys make the run exit 1, not throw; the rest are drafted.
		expect(await runDraft(['--locale', 'so'], a.io)).toBe(1);
		const so = drafts(dir, 'so');
		// nav.home keeps its old stale draft from the fixture; nothing new is written for it.
		expect(so.entries['nav.home']).toMatchObject({ text: 'Hoyga', source: 'Start', provider: 'file' });
		expect(Object.keys(so.entries)).not.toContain('common.search');
		expect(so.entries['nav.about']).toMatchObject({ text: '«About»', state: 'draft' });
		expect(a.err.join('')).toContain('nav.home: translate-refine: 503');
		// A provider that throws for a whole batch fails only that batch.
		const b = io(dir, { fetch: (async () => { throw new Error('connection refused'); }) as unknown as typeof fetch, env: { TSD_TRANSLATE_URL: 'http://translate.invalid/v1/translate' } });
		expect(await runDraft(['--locale', 'fr'], b.io)).toBe(1);
		expect(b.err.join('')).toContain('connection refused');
	});

	it('TSD-046 a provider whose translate() rejects fails only its own batches; the other locale is still drafted', async () => {
		const dir = app();
		const file = path.join(dir, 'translations.json');
		const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
		writeFileSync(file, JSON.stringify({ ...data, fr: 'not an object' }));
		const a = io(dir);
		expect(await runDraft(['--provider', 'file', '--file', 'translations.json', '--locale', 'so,fr', '--batch', '1'], a.io)).toBe(1);
		const err = a.err.join('');
		const failed = err.split('\n').filter((line) => line.startsWith('fr\t1 items: file failed: '));
		// fr has two missing keys, one batch each; both batches reject and both are reported.
		expect(failed).toHaveLength(2);
		expect(failed[0]).toContain('"fr" is not an object of texts');
		expect(err).toContain('fr\tnav.about: no usable translation');
		expect(a.out.join('')).toContain('so\t7 drafted');
		expect(a.out.join('')).toContain('fr\t0 drafted');
		expect(drafts(dir, 'so').entries['nav.home']).toMatchObject({ text: 'Bogga hore', state: 'draft' });
		expect(existsSync(path.join(dir, 'drafts', 'fr.json'))).toBe(false);
	});

	// Bazel sets TSD_CLI_BIN to the tsc output; a bare vitest run has no build to spawn.
	it.skipIf(!process.env.TSD_CLI_BIN)('TSD-044 the built bin runs under Node with a TypeScript config', () => {
		const bin = process.env.TSD_CLI_BIN!;
		const dir = app();
		const r = spawnSync(process.execPath, [path.resolve(bin), 'draft', '--provider', 'file', '--file', 'translations.json', '--locale', 'so'], {
			cwd: dir,
			encoding: 'utf8',
		});
		expect(r.stderr).not.toMatch(/Error/);
		expect(r.status).toBe(0);
		expect(r.stdout).toContain('so\t7 drafted');
		expect(drafts(dir, 'so').entries['nav.home']!.state).toBe('draft');
	});
});
