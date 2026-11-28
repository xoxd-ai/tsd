import { readFile } from 'node:fs/promises';

/** One text to translate: an id (`key` or `key#form`), the source text and its placeholder names. */
export interface TranslateItem {
	readonly id: string;
	readonly text: string;
	readonly placeholders: readonly string[];
}

export interface TranslateRequest {
	readonly source: string;
	readonly target: string;
	/** The target's Intl tag, such as pt-PT or ar-u-nu-latn. */
	readonly targetTag: string;
	readonly items: readonly TranslateItem[];
}

/** Translations by item id; an item the provider could not translate is absent. */
export interface TranslateResult {
	readonly texts: ReadonlyMap<string, string>;
	/** Why an item is absent, by item id, where the provider knows (an HTTP error or a timeout, say). */
	readonly errors?: ReadonlyMap<string, string>;
	/** The name written into each draft entry. */
	readonly provider: string;
	/** A per-item name, where the provider tells items apart (such as refined or fallback). */
	readonly by?: ReadonlyMap<string, string>;
}

/** A pluggable translator. `tsd draft` checks every result's placeholders before it writes a draft. */
export interface TranslateProvider {
	readonly name: string;
	translate(req: TranslateRequest): Promise<TranslateResult>;
}

/** The result schema the translate-refine entry answers with (cade src/translate-refine.ts). */
export const TRANSLATE_RESULT_SCHEMA = 'cade.translate-result/v1';

/** Result statuses that carry a usable draft text. `failed` and `expired` do not. */
const USABLE = new Set(['refined', 'fallback', 'unchecked']);

export interface GlossaryTerm {
	readonly source: string;
	readonly target: string;
}

interface EntryResult {
	readonly schema?: unknown;
	readonly request_id?: unknown;
	readonly status?: unknown;
	readonly engine?: unknown;
	readonly text?: unknown;
}

/**
 * The translate-refine entry of TIN-8889 lane 4 (cade `POST /v1/translate`),
 * one text per request:
 *
 *   POST <endpoint>          { "source": "en", "target": "so", "text": "...", "glossary": [...], "wait_ms": 20000 }
 *   200                      { "schema": "cade.translate-result/v1", "request_id": "...", "status": "refined",
 *                              "engine": "refine", "label": "draft", "text": "..." }
 *   202                      { "request_id": "...", "status": "pending" }, then GET <endpoint>/<request_id>
 *
 * `refined`, `fallback` and `unchecked` results are drafts; `failed` and
 * `expired` leave the key untranslated. So does an HTTP error, a bad reply or
 * the time limit for one text: that item is left out and its error recorded,
 * and every other item still gets its draft. A bearer, when given, goes in the
 * Authorization header for the models switch in front of the entry.
 */
export function translateRefineProvider(options: {
	readonly endpoint: string;
	readonly bearer?: string;
	readonly glossary?: Readonly<Record<string, readonly GlossaryTerm[]>>;
	readonly fetch?: typeof fetch;
	/** How long one text may take, polling included. Default 120 seconds. */
	readonly timeoutMs?: number;
	readonly pollMs?: number;
	readonly concurrency?: number;
}): TranslateProvider {
	const doFetch = options.fetch ?? fetch;
	const endpoint = options.endpoint.replace(/\/+$/, '');
	const headers: Record<string, string> = { accept: 'application/json' };
	if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
	const timeoutMs = options.timeoutMs ?? 120_000;
	const pollMs = options.pollMs ?? 1_000;

	const parse = async (res: Response, what: string): Promise<EntryResult> => {
		if (res.status !== 200 && res.status !== 202)
			throw new Error(`translate-refine: ${res.status} ${res.statusText} from ${what}`);
		return (await res.json()) as EntryResult;
	};
	const one = async (req: TranslateRequest, text: string): Promise<{ text: string; tag: string } | null> => {
		const until = Date.now() + timeoutMs;
		// One deadline covers the whole text, polling included.
		const signal = AbortSignal.timeout(timeoutMs);
		const glossary = options.glossary?.[req.target] ?? [];
		let r = await parse(
			await doFetch(endpoint, {
				method: 'POST',
				headers: { ...headers, 'content-type': 'application/json' },
				body: JSON.stringify({
					source: req.source,
					target: req.target,
					text,
					...(glossary.length ? { glossary } : {}),
					wait_ms: 20_000,
				}),
				signal,
			}),
			endpoint,
		);
		while (r.status === 'pending' && typeof r.request_id === 'string' && Date.now() < until) {
			await new Promise((ok) => setTimeout(ok, pollMs));
			const url = `${endpoint}/${encodeURIComponent(r.request_id)}`;
			r = await parse(await doFetch(url, { headers, signal }), url);
		}
		if (typeof r.status !== 'string' || !USABLE.has(r.status) || typeof r.text !== 'string') return null;
		return { text: r.text, tag: `${r.status}${typeof r.engine === 'string' ? `/${r.engine}` : ''}` };
	};

	return {
		name: 'translate-refine',
		async translate(req) {
			const texts = new Map<string, string>();
			const by = new Map<string, string>();
			const errors = new Map<string, string>();
			const queue = [...req.items];
			const worker = async () => {
				for (let item = queue.shift(); item; item = queue.shift()) {
					// One failed text leaves only its own key untranslated.
					let got: Awaited<ReturnType<typeof one>>;
					try {
						got = await one(req, item.text);
					} catch (e) {
						errors.set(item.id, e instanceof Error ? e.message : String(e));
						continue;
					}
					if (got) {
						texts.set(item.id, got.text);
						by.set(item.id, `translate-refine ${got.tag}`);
					}
				}
			};
			await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 4) }, worker));
			return { texts, provider: 'translate-refine', by, errors };
		},
	};
}

/**
 * Reads translations from a JSON file, for tests and hand-made batches:
 * `{ "<locale>": { "<id>": "text" } }`, where an id is a key or `key#form`.
 */
export async function fileProvider(path: string): Promise<TranslateProvider> {
	const data = JSON.parse(await readFile(path, 'utf8')) as Record<string, Record<string, unknown>>;
	return {
		name: 'file',
		async translate(req) {
			const mine = data[req.target] ?? {};
			// A locale entry that is not an object of texts fails every batch for that locale.
			if (typeof mine !== 'object' || Array.isArray(mine))
				throw new Error(`${path}: "${req.target}" is not an object of texts`);
			const texts = new Map<string, string>();
			for (const { id } of req.items) {
				const v = mine[id];
				if (typeof v === 'string') texts.set(id, v);
			}
			return { texts, provider: 'file' };
		},
	};
}
