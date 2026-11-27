import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createCatalogue, type DraftFileLike } from '../core/catalogue.ts';
import { placeholders, type DraftEntry, type DraftFile } from '../core/drafts.ts';
import type { LocaleInfo, Message, PluralMessage, SourceCatalogue } from '../core/types.ts';
import {
	fileProvider,
	translateRefineProvider,
	type GlossaryTerm,
	type TranslateItem,
	type TranslateProvider,
} from './providers.ts';

/**
 * The default export of a `tsd.config.{ts,mjs,js}`. It names the same
 * catalogue the app builds, plus the folder where drafts live.
 *
 *   import { en } from './src/lib/i18n/messages/en.ts';
 *   export default { source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES,
 *     messages: { so, fr }, reviewed: { fr: ['nav.main'] }, drafts: './src/lib/i18n/drafts' };
 */
export interface TsdConfig {
	readonly source: SourceCatalogue;
	readonly sourceLocale: string;
	readonly locales: Readonly<Record<string, LocaleInfo>>;
	readonly messages?: Readonly<Record<string, Readonly<Record<string, Message | undefined>>>>;
	readonly reviewed?: Readonly<Record<string, 'all' | readonly string[]>>;
	/** The drafts folder, relative to the config file. */
	readonly drafts: string;
	/** Terms translate-refine must keep, per target locale. */
	readonly glossary?: Readonly<Record<string, readonly GlossaryTerm[]>>;
}

export const defineConfig = (c: TsdConfig): TsdConfig => c;

export interface DraftIO {
	readonly cwd: string;
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly stdout: (s: string) => void;
	readonly stderr: (s: string) => void;
	readonly fetch?: typeof fetch;
	/** The instant written into new entries. */
	readonly now?: () => Date;
	/** How often translate-refine polls a pending request. */
	readonly pollMs?: number;
}

export const ENDPOINT_ENV = 'TSD_TRANSLATE_URL';
/** A bearer for the models switch in front of translate-refine, read from the environment only. */
export const BEARER_ENV = 'TSD_TRANSLATE_BEARER';

const USAGE = `usage: tsd draft [options]

Lists the keys each locale lacks (or whose draft is stale) and fills them
through a translate provider, writing <drafts>/<locale>.json marked draft.

  --config <file>       tsd.config.ts, .mjs or .js (default: the first found in the working directory)
  --locale <a,b>        only these locales
  --list                list the gaps and write nothing
  --check               as --list, and exit 1 when any gap remains
  --provider <name>     translate-refine (default) or file
  --endpoint <url>      the translate-refine URL, ending /v1/translate (default: $${ENDPOINT_ENV});
                        a bearer for it comes from $${BEARER_ENV} only
  --file <file>         the file provider's JSON: { "<locale>": { "<key or key#form>": "text" } }
  --batch <n>           items per provider call (default 40); translate-refine sends one text per request
  --dry-run             translate, report, write nothing
`;

const CONFIG_NAMES = ['tsd.config.ts', 'tsd.config.mjs', 'tsd.config.js'];

async function loadConfig(file: string): Promise<TsdConfig> {
	const mod = (await import(pathToFileURL(file).href)) as { default?: TsdConfig };
	const c = mod.default;
	if (!c || typeof c !== 'object' || !c.source || !c.locales || !c.sourceLocale || !c.drafts)
		throw new Error(`${file}: the default export needs source, sourceLocale, locales and drafts`);
	return c;
}

async function readDrafts(file: string): Promise<DraftFile | undefined> {
	if (!existsSync(file)) return undefined;
	const data = JSON.parse(await readFile(file, 'utf8')) as DraftFile;
	if (data?.tsd !== 'drafts/1' || typeof data.entries !== 'object')
		throw new Error(`${file}: not a tsd drafts/1 file`);
	return data;
}

/** The source form each of the target's plural categories is drafted from. */
function formsFor(m: PluralMessage, intl: string): Record<string, keyof PluralMessage> {
	const out: Record<string, keyof PluralMessage> = {};
	for (const c of new Intl.PluralRules(intl).resolvedOptions().pluralCategories)
		out[c] = (c in m ? c : 'other') as keyof PluralMessage;
	return out;
}

const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x));

/** Runs `tsd draft`. Returns the exit code. */
export async function runDraft(argv: readonly string[], io: DraftIO): Promise<number> {
	let args;
	try {
		args = parseArgs({
			args: [...argv],
			options: {
				config: { type: 'string' },
				locale: { type: 'string' },
				list: { type: 'boolean', default: false },
				check: { type: 'boolean', default: false },
				provider: { type: 'string', default: 'translate-refine' },
				endpoint: { type: 'string' },
				file: { type: 'string' },
				batch: { type: 'string', default: '40' },
				'dry-run': { type: 'boolean', default: false },
				help: { type: 'boolean', short: 'h', default: false },
			},
			strict: true,
			allowPositionals: false,
		}).values;
	} catch (e) {
		io.stderr(`${(e as Error).message}\n${USAGE}`);
		return 2;
	}
	if (args.help) {
		io.stdout(USAGE);
		return 0;
	}
	const configFile = args.config
		? path.resolve(io.cwd, args.config)
		: CONFIG_NAMES.map((n) => path.join(io.cwd, n)).find((f) => existsSync(f));
	if (!configFile || !existsSync(configFile)) {
		io.stderr(`tsd draft: no config (${CONFIG_NAMES.join(', ')}) in ${io.cwd}\n`);
		return 2;
	}
	const config = await loadConfig(configFile);
	const draftsDir = path.resolve(path.dirname(configFile), config.drafts);
	const real = Object.keys(config.locales).filter(
		(l) => l !== config.sourceLocale && !config.locales[l]!.pseudo,
	);
	const wanted = args.locale ? args.locale.split(',').map((s) => s.trim()) : real;
	const unknown = wanted.filter((l) => !real.includes(l));
	if (unknown.length) {
		io.stderr(`tsd draft: not a draftable locale: ${unknown.join(', ')}\n`);
		return 2;
	}

	const files = new Map<string, DraftFile | undefined>();
	for (const l of wanted) files.set(l, await readDrafts(path.join(draftsDir, `${l}.json`)));
	const cat = createCatalogue({
		source: config.source,
		sourceLocale: config.sourceLocale,
		locales: config.locales,
		...(config.messages ? { messages: config.messages as never } : {}),
		drafts: Object.fromEntries([...files].filter(([, f]) => f)) as Record<string, DraftFileLike>,
	});

	let gapCount = 0;
	const gapsBy = new Map(wanted.map((l) => [l, cat.gaps(l)]));
	for (const [l, gaps] of gapsBy) {
		gapCount += gaps.length;
		const missing = gaps.filter((g) => g.reason === 'missing').length;
		io.stdout(`${l}\t${missing} missing\t${gaps.length - missing} stale\n`);
		if (args.list || args.check) for (const g of gaps) io.stdout(`  ${g.reason}\t${g.key}\n`);
	}
	if (args.list || args.check) return args.check && gapCount > 0 ? 1 : 0;
	if (gapCount === 0) return 0;

	let provider: TranslateProvider;
	if (args.provider === 'file') {
		if (!args.file) {
			io.stderr('tsd draft: --provider file needs --file\n');
			return 2;
		}
		provider = await fileProvider(path.resolve(io.cwd, args.file));
	} else if (args.provider === 'translate-refine') {
		const endpoint = args.endpoint ?? io.env[ENDPOINT_ENV];
		if (!endpoint) {
			io.stderr(`tsd draft: translate-refine needs --endpoint or $${ENDPOINT_ENV}\n`);
			return 2;
		}
		const bearer = io.env[BEARER_ENV];
		provider = translateRefineProvider({
			endpoint,
			...(bearer ? { bearer } : {}),
			...(config.glossary ? { glossary: config.glossary } : {}),
			...(io.fetch ? { fetch: io.fetch } : {}),
			...(io.pollMs !== undefined ? { pollMs: io.pollMs } : {}),
		});
	} else {
		io.stderr(`tsd draft: unknown provider ${args.provider}\n`);
		return 2;
	}

	const batch = Math.max(1, Number.parseInt(args.batch, 10) || 40);
	const at = (io.now?.() ?? new Date()).toISOString();
	let rejected = 0;
	for (const [l, gaps] of gapsBy) {
		if (gaps.length === 0) continue;
		const intl = config.locales[l]!.intl;
		const items: TranslateItem[] = [];
		for (const g of gaps) {
			const src = g.source;
			if (typeof src === 'string') items.push({ id: g.key, text: src, placeholders: [...placeholders(src)] });
			else
				for (const form of new Set(Object.values(formsFor(src, intl)))) {
					const text = src[form]!;
					items.push({ id: `${g.key}#${form}`, text, placeholders: [...placeholders(text)] });
				}
		}
		const texts = new Map<string, string>();
		const names = new Map<string, string>();
		for (let i = 0; i < items.length; i += batch) {
			const slice = items.slice(i, i + batch);
			let res;
			try {
				res = await provider.translate({ source: config.sourceLocale, target: l, targetTag: intl, items: slice });
			} catch (e) {
				// A provider that fails a whole batch leaves those keys untranslated; the other batches still count.
				io.stderr(`${l}\t${slice.length} items: ${provider.name} failed: ${e instanceof Error ? e.message : String(e)}\n`);
				continue;
			}
			for (const [id, text] of res.texts) {
				texts.set(id, text);
				names.set(id, res.by?.get(id) ?? res.provider);
			}
			for (const [id, why] of res.errors ?? []) io.stderr(`${l}\t${id}: ${why}\n`);
		}
		const byId = new Map(items.map((x) => [x.id, x]));
		// A translation must be non-empty and keep its source's placeholders exactly.
		const good = (id: string): string | null => {
			const t = texts.get(id);
			const item = byId.get(id)!;
			if (typeof t !== 'string' || t.trim() === '') return null;
			return same(placeholders(t), new Set(item.placeholders)) ? t : null;
		};
		const fresh: Record<string, DraftEntry> = {};
		for (const g of gaps) {
			let text: Message | null;
			if (typeof g.source === 'string') text = good(g.key);
			else {
				const out: Record<string, string> = {};
				let ok = true;
				for (const [cat_, form] of Object.entries(formsFor(g.source, intl))) {
					const t = good(`${g.key}#${form}`);
					if (t === null) ok = false;
					else out[cat_] = t;
				}
				text = ok ? (out as unknown as PluralMessage) : null;
			}
			if (text === null) {
				rejected++;
				io.stderr(`${l}\t${g.key}: no usable translation (missing, empty or placeholders changed)\n`);
				continue;
			}
			const name = names.get(typeof g.source === 'string' ? g.key : `${g.key}#other`) ?? provider.name;
			fresh[g.key] = { state: 'draft', text, source: g.source, provider: name, at };
		}
		const before = files.get(l)?.entries ?? {};
		const own = config.messages?.[l] ?? {};
		const entries: Record<string, DraftEntry> = {};
		// Source order; a key the source dropped, or one the catalogue now has, leaves the file.
		for (const k of Object.keys(config.source)) {
			if (own[k] !== undefined) continue;
			const e = fresh[k] ?? before[k];
			if (e) entries[k] = e;
		}
		const file: DraftFile = { tsd: 'drafts/1', locale: l, entries };
		const written = Object.keys(fresh).length;
		io.stdout(`${l}\t${written} drafted${args['dry-run'] ? ' (dry run)' : ''}\n`);
		if (args['dry-run'] || written === 0) continue;
		await mkdir(draftsDir, { recursive: true });
		const target = path.join(draftsDir, `${l}.json`);
		await writeFile(`${target}.tmp`, `${JSON.stringify(file, null, 2)}\n`);
		await rename(`${target}.tmp`, target);
	}
	return rejected > 0 ? 1 : 0;
}
