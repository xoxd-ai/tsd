import { sameMessage, type DraftEntry } from './drafts.ts';
import { formatter as formatterFor, type Formatter } from './format.ts';
import { accented, mirrored, pseudoCatalogue } from './pseudo.ts';
import type {
	Dir,
	Entry,
	KeyOf,
	LocaleInfo,
	Message,
	Params,
	Part,
	PluralMessage,
	ReviewState,
	SourceCatalogue,
	TArgs,
} from './types.ts';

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
	readonly entries: Readonly<
		Record<string, { readonly state: string; readonly text: Message; readonly source: Message }>
	>;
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
	makeTranslator(
		locale: L,
		own: Partial<Record<KeyOf<S>, Message>>,
		reviewed?: 'all' | readonly KeyOf<S>[],
	): Translator<S, L>;
	/** An I18n whose every read goes through `locale()`, so templates re-render when it changes. */
	i18nOf(locale: () => L): I18n<S, L>;
	formatter(locale: L): Formatter;
	isLocale(x: unknown): x is L;
	dirOf(locale: L): Dir;
	/** The attributes for the html element. */
	htmlAttrs(locale: L): { readonly lang: L; readonly dir: Dir };
	/** The page chunk with `%lang%` and `%dir%` filled on its html element only. */
	fillHtml(chunk: string, locale: L, open?: string): string;
	fromPath(path: string | null | undefined): L | null;
	fromQuery(v: string | null | undefined): L | null;
	fromCookie(v: string | null | undefined): L | null;
	fromAcceptLanguage(header: string | null | undefined): L | null;
	/** The locale for these signals, read in `order`, else the source locale. */
	resolveLocale(signals: LocaleSignals, order?: readonly Signal[]): L;
	/** A switcher choice: the locale (switcher codes only) and a same-origin path to go to, or null. */
	chooseLanguage(lang: unknown, back: unknown): { locale: L; location: string } | null;
	/** A same-origin path from untrusted input, without the query parameter; '/' otherwise. */
	returnPath(back: unknown): string;
	/** The path's locale prefix and the rest of the path. */
	splitPath(path: string): { locale: L | null; path: string };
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
	gaps(locale: L): { key: KeyOf<S>; reason: 'missing' | 'stale'; source: Message }[];
	/** How many keys are in each review state for a locale. */
	coverage(locale: L): Record<ReviewState, number>;
}

/** The html element a page template writes; `fillHtml` fills it per request. */
export const HTML_OPEN = '<html lang="%lang%" dir="%dir%"';

const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;
const FSI = '⁨';
const PDI = '⁩';
const TAG = /^(?:\*|[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*)$/;
const Q = /^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i;
const DEFAULT_ORDER: readonly Signal[] = ['path', 'query', 'cookie'];

const isPlural = (m: Message): m is PluralMessage => typeof m !== 'string';

/** Accept-Language entries with q > 0, highest q first, header order among equals. Malformed entries are skipped. */
export function parseAcceptLanguage(header: string | null | undefined): { tag: string; q: number }[] {
	if (!header) return [];
	const out: { tag: string; q: number; i: number }[] = [];
	for (const [i, raw] of header.split(',').slice(0, 64).entries()) {
		const [tag = '', ...params] = raw.split(';').map((s) => s.trim());
		if (!TAG.test(tag)) continue;
		let q = 1;
		let ok = true;
		for (const p of params) {
			const m = Q.exec(p);
			if (m) q = Number(m[1]);
			else if (/^q=/i.test(p)) ok = false;
		}
		if (ok && q > 0) out.push({ tag, q, i });
	}
	return out.sort((a, b) => b.q - a.q || a.i - b.i).map(({ tag, q }) => ({ tag, q }));
}

/** Builds a typed catalogue: translators, review state, locale resolution and path helpers. */
export function createCatalogue<const S extends SourceCatalogue, const L extends string>(
	spec: CatalogueSpec<S, L>,
): Catalogue<S, L> {
	type K = KeyOf<S>;
	const { source, sourceLocale, locales } = spec;
	const all = Object.keys(locales) as L[];
	if (!Object.hasOwn(locales, sourceLocale)) throw new Error(`tsd: source locale ${sourceLocale} is not in locales`);
	const switcher = all.filter((l) => !locales[l].pseudo);
	const keys = Object.keys(source) as K[];
	const inSource = (k: string): k is K => Object.hasOwn(source, k);
	const cookie = spec.cookie ?? 'tsd_lang';
	const param = spec.param ?? 'lang';
	const order = spec.order ?? DEFAULT_ORDER;
	const sourceRules = new Intl.PluralRules(locales[sourceLocale].intl);

	/** A locale's own texts and the state of each. */
	const ownOf = (l: L): { own: Partial<Record<K, Message>>; states: Map<K, ReviewState> } => {
		const states = new Map<K, ReviewState>();
		if (l === sourceLocale) {
			for (const k of keys) states.set(k, 'source');
			return { own: { ...source } as Partial<Record<K, Message>>, states };
		}
		const info = locales[l];
		if (info.pseudo) {
			const gen = spec.pseudo?.[l] ?? (info.dir === 'rtl' ? mirrored : accented);
			for (const k of keys) states.set(k, 'draft');
			return { own: pseudoCatalogue(source, gen) as Partial<Record<K, Message>>, states };
		}
		const own: Partial<Record<K, Message>> = {};
		const file = spec.drafts?.[l];
		if (file && file.tsd === 'drafts/1') {
			for (const [k, e] of Object.entries(file.entries)) {
				if (!inSource(k) || e.state !== 'draft') continue;
				// A draft of an older source text is stale: the source shows until it is drafted again.
				if (!sameMessage(e.source, source[k]!)) continue;
				own[k] = e.text;
				states.set(k, 'draft');
			}
		}
		const reviewed = spec.reviewed?.[l];
		const isReviewed = (k: K) => reviewed === 'all' || (reviewed?.includes(k) ?? false);
		for (const [k, m] of Object.entries(spec.messages?.[l] ?? {}) as [string, Message | undefined][]) {
			if (!inSource(k) || m === undefined) continue;
			own[k] = m;
			states.set(k, isReviewed(k) ? 'reviewed' : 'draft');
		}
		return { own, states };
	};

	const build = (l: L, own: Partial<Record<K, Message>>, states: Map<K, ReviewState>): Translator<S, L> => {
		const info = locales[l];
		const rules = new Intl.PluralRules(info.intl);
		const numbers = new Intl.NumberFormat(info.intl);
		// In RTL text an interpolated value is isolated so its own direction cannot reorder the sentence.
		const value = (v: string | number): string => {
			const s = typeof v === 'number' ? numbers.format(v) : v;
			return info.dir === 'rtl' ? FSI + s + PDI : s;
		};
		const pick = (key: K, params: Readonly<Record<string, unknown>> | undefined): string => {
			const mine = own[key];
			const m: Message = mine ?? source[key]!;
			if (!isPlural(m)) return m;
			const count = params?.count;
			if (typeof count !== 'number') return m.other;
			// Fallback text is in the source language, so the source language's rule picks its form.
			const rule = mine === undefined ? sourceRules : rules;
			return m[rule.select(count)] ?? m.other;
		};
		const parts = (key: K, params?: Readonly<Record<string, unknown>>): Part[] => {
			const out: Part[] = [];
			let at = 0;
			const s = pick(key, params);
			for (const match of s.matchAll(PLACEHOLDER)) {
				const name = match[1]!;
				const v = params?.[name];
				const text = s.slice(at, match.index);
				if (typeof v === 'string' || typeof v === 'number') {
					out.push({ text: text + value(v) });
				} else {
					if (text) out.push({ text });
					out.push({ slot: name });
				}
				at = match.index + match[0].length;
			}
			if (at < s.length) out.push({ text: s.slice(at) });
			// Merge adjacent text so a fully filled message is a single part.
			return out.reduce<Part[]>((acc, p) => {
				const last = acc.at(-1);
				if (last && 'text' in last && 'text' in p) acc[acc.length - 1] = { text: last.text + p.text };
				else acc.push(p);
				return acc;
			}, []);
		};
		const t = (key: K, params?: Readonly<Record<string, unknown>>): string =>
			parts(key, params)
				.map((p) => ('text' in p ? p.text : `{${p.slot}}`))
				.join('');
		const state = (key: K): ReviewState => (Object.hasOwn(own, key) ? (states.get(key) ?? 'draft') : 'fallback');
		return {
			locale: l,
			dir: info.dir,
			draft: info.draft,
			t: ((key: K, params?: Readonly<Record<string, unknown>>) => t(key, params)) as Translator<S, L>['t'],
			parts: ((key: K, params?: Readonly<Record<string, unknown>>) => parts(key, params)) as Translator<S, L>['parts'],
			has: (key) => Object.hasOwn(own, key),
			state,
			entry: ((key: K, params?: Readonly<Record<string, unknown>>) => {
				const st = state(key);
				return { text: t(key, params), state: st, lang: st === 'fallback' ? sourceLocale : l };
			}) as Translator<S, L>['entry'],
		};
	};

	const owned = new Map<L, ReturnType<typeof ownOf>>();
	const ownFor = (l: L) => {
		let o = owned.get(l);
		if (!o) owned.set(l, (o = ownOf(l)));
		return o;
	};
	const catalogues = Object.fromEntries(all.map((l) => [l, ownFor(l).own])) as Record<
		L,
		Partial<Record<K, Message>>
	>;

	const cache = new Map<L, Translator<S, L>>();
	const translator = (l: L): Translator<S, L> => {
		let hit = cache.get(l);
		if (!hit) {
			const { own, states } = ownFor(l);
			cache.set(l, (hit = build(l, own, states)));
		}
		return hit;
	};

	const makeTranslator: Catalogue<S, L>['makeTranslator'] = (l, own, reviewed) => {
		const states = new Map<K, ReviewState>();
		for (const k of Object.keys(own) as K[])
			states.set(
				k,
				l === sourceLocale ? 'source' : reviewed === 'all' || reviewed?.includes(k) ? 'reviewed' : 'draft',
			);
		return build(l, own, states);
	};

	const formatter = (l: L): Formatter =>
		formatterFor(locales[l].intl, spec.currency ? { currency: spec.currency } : {});

	const i18nOf = (locale: () => L): I18n<S, L> => {
		const tr = () => translator(locale());
		return {
			get locale() {
				return locale();
			},
			get dir() {
				return locales[locale()].dir;
			},
			get draft() {
				return locales[locale()].draft;
			},
			get info() {
				return locales[locale()];
			},
			get fmt() {
				return formatter(locale());
			},
			t: ((key, ...args) => tr().t(key, ...args)) as Translator<S, L>['t'],
			parts: ((key, params) => tr().parts(key, params)) as Translator<S, L>['parts'],
			has: (key) => tr().has(key),
			state: (key) => tr().state(key),
			entry: ((key, ...args) => tr().entry(key, ...args)) as Translator<S, L>['entry'],
		};
	};

	const lower = new Map(all.map((l) => [l.toLowerCase(), l]));
	const offered = (l: L | undefined): L | null => (l && !locales[l].pseudo ? l : null);
	const primary = (tag: string) => tag.split('-')[0]!.toLowerCase();
	const isLocale = (x: unknown): x is L => typeof x === 'string' && Object.hasOwn(locales, x);

	const fromQuery = (v: string | null | undefined): L | null => {
		if (!v) return null;
		const s = v.trim().toLowerCase();
		return lower.get(s) ?? offered(lower.get(primary(s)));
	};
	const fromCookie = (v: string | null | undefined): L | null =>
		v ? offered(lower.get(v.trim().toLowerCase())) : null;
	const fromAcceptLanguage = (header: string | null | undefined): L | null => {
		for (const { tag } of parseAcceptLanguage(header)) {
			const l = offered(lower.get(primary(tag)));
			if (l) return l;
		}
		return null;
	};

	/** Splits '/so/about?x#y' into its path and its '?x#y' tail. */
	const tailOf = (p: string): [string, string] => {
		const i = p.search(/[?#]/);
		return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i)];
	};
	const splitPath = (path: string): { locale: L | null; path: string } => {
		const [p, tail] = tailOf(path);
		const m = /^\/([^/]+)(\/.*)?$/.exec(p);
		const l = m ? offered(lower.get(m[1]!.toLowerCase())) : null;
		if (!l) return { locale: null, path: (p || '/') + tail };
		return { locale: l, path: (m![2] ?? '/') + tail };
	};
	const fromPath = (path: string | null | undefined): L | null => (path ? splitPath(path).locale : null);
	const bare = (path: string): string => splitPath(path.startsWith('/') ? path : `/${path}`).path;
	const isEnglishOnly = (path: string): boolean =>
		spec.englishOnly ? spec.englishOnly(tailOf(bare(path))[0]) : false;
	const localizePath = (path: string, locale: L): string => {
		const rest = bare(path);
		const l = isEnglishOnly(rest) ? sourceLocale : locale;
		if (l === sourceLocale && !spec.prefixSource) return rest;
		const [p, tail] = tailOf(rest);
		return `/${l}${p === '/' ? '' : p}${tail}`;
	};
	const entries = (paths: readonly string[]): string[] => [
		...new Set(paths.flatMap((p) => switcher.map((l) => localizePath(p, l)))),
	];

	const resolveLocale = (s: LocaleSignals, o: readonly Signal[] = order): L => {
		for (const signal of o) {
			const l =
				signal === 'path'
					? fromPath(s.path)
					: signal === 'cookie'
						? fromCookie(s.cookie)
						: signal === 'query'
							? fromQuery(s.query)
							: fromAcceptLanguage(s.acceptLanguage);
			if (l) return l;
		}
		return sourceLocale;
	};

	const returnPath = (back: unknown): string => {
		if (typeof back !== 'string' || !back.startsWith('/') || back.startsWith('//') || back.startsWith('/\\'))
			return '/';
		let url: URL;
		try {
			url = new URL(back, 'http://tsd.invalid');
		} catch {
			return '/';
		}
		if (url.origin !== 'http://tsd.invalid') return '/';
		url.searchParams.delete(param);
		const path = url.pathname + url.search + url.hash;
		// Normalisation can turn '/.//host' into '//host', which a browser reads as another origin.
		return /^\/[/\\]/.test(path) ? '/' : path;
	};
	const chooseLanguage = (lang: unknown, back: unknown): { locale: L; location: string } | null => {
		const locale = typeof lang === 'string' ? fromCookie(lang) : null;
		if (!locale) return null;
		const location = returnPath(back);
		return { locale, location: order.includes('path') ? localizePath(location, locale) : location };
	};

	const gaps: Catalogue<S, L>['gaps'] = (l) => {
		if (l === sourceLocale || locales[l].pseudo) return [];
		const mine = spec.messages?.[l] ?? {};
		const drafts = spec.drafts?.[l]?.tsd === 'drafts/1' ? spec.drafts[l]!.entries : {};
		const out: ReturnType<Catalogue<S, L>['gaps']> = [];
		for (const k of keys) {
			if ((mine as Record<string, Message | undefined>)[k] !== undefined) continue;
			const d = (drafts as Record<string, Pick<DraftEntry, 'source' | 'state'> | undefined>)[k];
			if (d && d.state === 'draft' && sameMessage(d.source, source[k]!)) continue;
			out.push({ key: k, reason: d ? 'stale' : 'missing', source: source[k]! });
		}
		return out;
	};

	const coverage = (l: L): Record<ReviewState, number> => {
		const out: Record<ReviewState, number> = { source: 0, reviewed: 0, draft: 0, fallback: 0 };
		const tr = translator(l);
		for (const k of keys) out[tr.state(k)]++;
		return out;
	};

	return {
		source,
		sourceLocale,
		locales,
		all,
		switcher,
		cookie,
		param,
		order,
		catalogues,
		translator,
		makeTranslator,
		i18nOf,
		formatter,
		isLocale,
		dirOf: (l) => locales[l].dir,
		htmlAttrs: (l) => ({ lang: l, dir: locales[l].dir }),
		fillHtml: (chunk, l, open = HTML_OPEN) =>
			chunk.replace(open, open.replace('%lang%', l).replace('%dir%', locales[l].dir)),
		fromPath,
		fromQuery,
		fromCookie,
		fromAcceptLanguage,
		resolveLocale,
		chooseLanguage,
		returnPath,
		splitPath,
		isEnglishOnly,
		localizePath,
		entries,
		gaps,
		coverage,
	};
}
