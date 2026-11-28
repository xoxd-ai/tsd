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
export declare const TRANSLATE_RESULT_SCHEMA = "cade.translate-result/v1";
export interface GlossaryTerm {
    readonly source: string;
    readonly target: string;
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
export declare function translateRefineProvider(options: {
    readonly endpoint: string;
    readonly bearer?: string;
    readonly glossary?: Readonly<Record<string, readonly GlossaryTerm[]>>;
    readonly fetch?: typeof fetch;
    /** How long one text may take, polling included. Default 120 seconds. */
    readonly timeoutMs?: number;
    readonly pollMs?: number;
    readonly concurrency?: number;
}): TranslateProvider;
/**
 * Reads translations from a JSON file, for tests and hand-made batches:
 * `{ "<locale>": { "<id>": "text" } }`, where an id is a key or `key#form`.
 */
export declare function fileProvider(path: string): Promise<TranslateProvider>;
