import { readFile } from 'node:fs/promises';
/** The result schema the translate-refine entry answers with (cade src/translate-refine.ts). */
export const TRANSLATE_RESULT_SCHEMA = 'cade.translate-result/v1';
/** Result statuses that carry a usable draft text. `failed` and `expired` do not. */
const USABLE = new Set(['refined', 'fallback', 'unchecked']);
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
export function translateRefineProvider(options) {
    const doFetch = options.fetch ?? fetch;
    const endpoint = options.endpoint.replace(/\/+$/, '');
    const headers = { accept: 'application/json' };
    if (options.bearer)
        headers.authorization = `Bearer ${options.bearer}`;
    const timeoutMs = options.timeoutMs ?? 120_000;
    const pollMs = options.pollMs ?? 1_000;
    const parse = async (res, what) => {
        if (res.status !== 200 && res.status !== 202)
            throw new Error(`translate-refine: ${res.status} ${res.statusText} from ${what}`);
        return (await res.json());
    };
    const one = async (req, text) => {
        const until = Date.now() + timeoutMs;
        // One deadline covers the whole text, polling included.
        const signal = AbortSignal.timeout(timeoutMs);
        const glossary = options.glossary?.[req.target] ?? [];
        let r = await parse(await doFetch(endpoint, {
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
        }), endpoint);
        while (r.status === 'pending' && typeof r.request_id === 'string' && Date.now() < until) {
            await new Promise((ok) => setTimeout(ok, pollMs));
            const url = `${endpoint}/${encodeURIComponent(r.request_id)}`;
            r = await parse(await doFetch(url, { headers, signal }), url);
        }
        if (typeof r.status !== 'string' || !USABLE.has(r.status) || typeof r.text !== 'string')
            return null;
        return { text: r.text, tag: `${r.status}${typeof r.engine === 'string' ? `/${r.engine}` : ''}` };
    };
    return {
        name: 'translate-refine',
        async translate(req) {
            const texts = new Map();
            const by = new Map();
            const errors = new Map();
            const queue = [...req.items];
            const worker = async () => {
                for (let item = queue.shift(); item; item = queue.shift()) {
                    // One failed text leaves only its own key untranslated.
                    let got;
                    try {
                        got = await one(req, item.text);
                    }
                    catch (e) {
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
export async function fileProvider(path) {
    const data = JSON.parse(await readFile(path, 'utf8'));
    return {
        name: 'file',
        async translate(req) {
            const mine = data[req.target] ?? {};
            // A locale entry that is not an object of texts fails every batch for that locale.
            if (typeof mine !== 'object' || Array.isArray(mine))
                throw new Error(`${path}: "${req.target}" is not an object of texts`);
            const texts = new Map();
            for (const { id } of req.items) {
                const v = mine[id];
                if (typeof v === 'string')
                    texts.set(id, v);
            }
            return { texts, provider: 'file' };
        },
    };
}
