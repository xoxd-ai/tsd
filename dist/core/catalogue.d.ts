import { type Formatter } from './format.ts';
import type { Dir, Entry, KeyOf, LocaleInfo, Message, Params, Part, ReviewState, SourceCatalogue, TArgs } from './types.ts';
/** A signal that can choose the locale of a request or a page. */
export type Signal = 'path' | 'cookie' | 'query' | 'accept';
export interface LocaleSignals {
    /** The URL path, whose first segment may name a locale (`/so/about`). */
    readonly path?: string | null;
    readonly cookie?: string | null;
    /** The `?lang=` value. */
    readonly query?: string | null;
    readonly acceptLanguage?: string | null;
}
/** A draft file as JSON imports type it: the same shape with wider strings. */
export interface DraftFileLike {
    readonly tsd: string;
    readonly locale?: string;
    readonly entries: Readonly<Record<string, {
        readonly state: string;
        readonly text: Message;
        readonly source: Message;
    }>>;
}
export interface CatalogueSpec<S extends SourceCatalogue, L extends string> {
    /** The source catalogue, `as const`. Its keys are the only keys. */
    readonly source: S;
    readonly sourceLocale: NoInfer<L>;
    /** Every locale, pseudolocales included, in switcher order. */
    readonly locales: Readonly<Record<L, LocaleInfo>>;
    /** Each locale's own catalogue: hand-written, or translated and kept. Missing keys fall back per key. */
    readonly messages?: Partial<Record<NoInfer<L>, Partial<Record<KeyOf<S>, Message>>>>;
    /** Each locale's machine drafts from `tsd draft`. A catalogue message wins over a draft. */
    readonly drafts?: Partial<Record<NoInfer<L>, DraftFileLike>>;
    /** The catalogue keys a native speaker reviewed, per locale, or `'all'`. Every other own text is a draft. */
    readonly reviewed?: Partial<Record<NoInfer<L>, 'all' | readonly KeyOf<S>[]>>;
    /** How each pseudolocale is generated; by default an RTL one is mirrored and any other accented. */
    readonly pseudo?: Partial<Record<NoInfer<L>, (s: string) => string>>;
    /** The cookie that remembers a chosen language. Default `tsd_lang`. */
    readonly cookie?: string;
    /** The query parameter. Default `lang`. */
    readonly param?: string;
    /**
     * The order in which signals choose a locale. Default path, then ?lang=, then
     * cookie, so an explicit ?lang= wins over a remembered choice and a
     * pseudolocale stays reachable when a cookie is set.
     */
    readonly order?: readonly Signal[];
    /**
     * Paths that stay in the source language only ("English only, linked"), such
     * as hash-locked terms or people pages. It gets the path without a locale
     * prefix, query or hash. localizePath sends every locale to the source
     * version of such a path, entries lists only that version, and the
     * switcher links every language to it.
     */
    readonly englishOnly?: (path: string) => boolean;
    /** True to give the source locale a path prefix too (`/en/about`). Default false. */
    readonly prefixSource?: boolean;
    /** ISO 4217 code for `fmt.currency`. Default USD. */
    readonly currency?: string;
}
export interface Translator<S extends SourceCatalogue, L extends string> {
    readonly locale: L;
    readonly dir: Dir;
    /** True while this locale as a whole awaits native-speaker review. */
    readonly draft: boolean;
    /** The message in this locale, its placeholders filled. */
    t<K extends KeyOf<S>>(key: K, ...args: TArgs<S, K>): string;
    /** The message split at the placeholders not given in `params`, for rendering components in place. */
    parts<K extends KeyOf<S>>(key: K, params?: Partial<Params<S, K>>): Part[];
    /** True when this locale has its own current text for `key` rather than the fallback. */
    has(key: KeyOf<S>): boolean;
    /** The review state of `key` in this locale. */
    state(key: KeyOf<S>): ReviewState;
    /** The message with its review state and the language of its words. */
    entry<K extends KeyOf<S>>(key: K, ...args: TArgs<S, K>): Entry<L>;
}
/** What a component reads: the active translator plus formatting, both following the locale. */
export interface I18n<S extends SourceCatalogue, L extends string> extends Translator<S, L> {
    readonly fmt: Formatter;
    readonly info: LocaleInfo;
}
export interface Catalogue<S extends SourceCatalogue, L extends string> {
    readonly source: S;
    readonly sourceLocale: L;
    readonly locales: Readonly<Record<L, LocaleInfo>>;
    /** Every locale, pseudolocales included. */
    readonly all: readonly L[];
    /** The locales a person can choose: real languages, in declared order. */
    readonly switcher: readonly L[];
    readonly cookie: string;
    readonly param: string;
    readonly order: readonly Signal[];
    /** Each locale's current own texts (catalogue, fresh drafts or generated pseudo text). */
    readonly catalogues: Readonly<Record<L, Partial<Record<KeyOf<S>, Message>>>>;
    translator(locale: L): Translator<S, L>;
    /** A translator over `own` texts, falling back per key. Every own text is a draft unless listed as reviewed. */
    makeTranslator(locale: L, own: Partial<Record<KeyOf<S>, Message>>, reviewed?: 'all' | readonly KeyOf<S>[]): Translator<S, L>;
    /** An I18n whose every read goes through `locale()`, so templates re-render when it changes. */
    i18nOf(locale: () => L): I18n<S, L>;
    formatter(locale: L): Formatter;
    isLocale(x: unknown): x is L;
    dirOf(locale: L): Dir;
    /** The attributes for the html element. */
    htmlAttrs(locale: L): {
        readonly lang: L;
        readonly dir: Dir;
    };
    /** The page chunk with `%lang%` and `%dir%` filled on its html element only. */
    fillHtml(chunk: string, locale: L, open?: string): string;
    fromPath(path: string | null | undefined): L | null;
    fromQuery(v: string | null | undefined): L | null;
    fromCookie(v: string | null | undefined): L | null;
    fromAcceptLanguage(header: string | null | undefined): L | null;
    /** The locale for these signals, read in `order`, else the source locale. */
    resolveLocale(signals: LocaleSignals, order?: readonly Signal[]): L;
    /** A switcher choice: the locale (switcher codes only) and a same-origin path to go to, or null. */
    chooseLanguage(lang: unknown, back: unknown): {
        locale: L;
        location: string;
    } | null;
    /** A same-origin path from untrusted input, without the query parameter; '/' otherwise. */
    returnPath(back: unknown): string;
    /** The path's locale prefix and the rest of the path. */
    splitPath(path: string): {
        locale: L | null;
        path: string;
    };
    /** True when the path, with or without a locale prefix, stays in the source language only. */
    isEnglishOnly(path: string): boolean;
    /**
     * The path in `locale`: its prefix replaced, none for the source locale unless `prefixSource`.
     * An English-only path always gets the source locale's version.
     */
    localizePath(path: string, locale: L): string;
    /** Every switcher locale's version of each path, for a prerender entries list; one version of an English-only path. */
    entries(paths: readonly string[]): string[];
    /** The keys `tsd draft` would fill for a locale: missing, or a draft whose source changed. */
    gaps(locale: L): {
        key: KeyOf<S>;
        reason: 'missing' | 'stale';
        source: Message;
    }[];
    /** How many keys are in each review state for a locale. */
    coverage(locale: L): Record<ReviewState, number>;
}
/** The html element a page template writes; `fillHtml` fills it per request. */
export declare const HTML_OPEN = "<html lang=\"%lang%\" dir=\"%dir%\"";
/** Accept-Language entries with q > 0, highest q first, header order among equals. Malformed entries are skipped. */
export declare function parseAcceptLanguage(header: string | null | undefined): {
    tag: string;
    q: number;
}[];
/** Builds a typed catalogue: translators, review state, locale resolution and path helpers. */
export declare function createCatalogue<const S extends SourceCatalogue, const L extends string>(spec: CatalogueSpec<S, L>): Catalogue<S, L>;
