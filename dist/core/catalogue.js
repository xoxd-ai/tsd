import { sameMessage } from "./drafts.js";
import { formatter as formatterFor } from "./format.js";
import { accented, mirrored, pseudoCatalogue } from "./pseudo.js";
/** The html element a page template writes; `fillHtml` fills it per request. */
export const HTML_OPEN = '<html lang="%lang%" dir="%dir%"';
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;
const FSI = '⁨';
const PDI = '⁩';
const TAG = /^(?:\*|[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*)$/;
const Q = /^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i;
const DEFAULT_ORDER = ['path', 'query', 'cookie'];
const isPlural = (m) => typeof m !== 'string';
/** Accept-Language entries with q > 0, highest q first, header order among equals. Malformed entries are skipped. */
export function parseAcceptLanguage(header) {
    if (!header)
        return [];
    const out = [];
    for (const [i, raw] of header.split(',').slice(0, 64).entries()) {
        const [tag = '', ...params] = raw.split(';').map((s) => s.trim());
        if (!TAG.test(tag))
            continue;
        let q = 1;
        let ok = true;
        for (const p of params) {
            const m = Q.exec(p);
            if (m)
                q = Number(m[1]);
            else if (/^q=/i.test(p))
                ok = false;
        }
        if (ok && q > 0)
            out.push({ tag, q, i });
    }
    return out.sort((a, b) => b.q - a.q || a.i - b.i).map(({ tag, q }) => ({ tag, q }));
}
/** Builds a typed catalogue: translators, review state, locale resolution and path helpers. */
export function createCatalogue(spec) {
    const { source, sourceLocale, locales } = spec;
    const all = Object.keys(locales);
    if (!Object.hasOwn(locales, sourceLocale))
        throw new Error(`tsd: source locale ${sourceLocale} is not in locales`);
    const switcher = all.filter((l) => !locales[l].pseudo);
    const keys = Object.keys(source);
    const inSource = (k) => Object.hasOwn(source, k);
    const cookie = spec.cookie ?? 'tsd_lang';
    const param = spec.param ?? 'lang';
    const order = spec.order ?? DEFAULT_ORDER;
    const sourceRules = new Intl.PluralRules(locales[sourceLocale].intl);
    /** A locale's own texts and the state of each. */
    const ownOf = (l) => {
        const states = new Map();
        if (l === sourceLocale) {
            for (const k of keys)
                states.set(k, 'source');
            return { own: { ...source }, states };
        }
        const info = locales[l];
        if (info.pseudo) {
            const gen = spec.pseudo?.[l] ?? (info.dir === 'rtl' ? mirrored : accented);
            for (const k of keys)
                states.set(k, 'draft');
            return { own: pseudoCatalogue(source, gen), states };
        }
        const own = {};
        const file = spec.drafts?.[l];
        if (file && file.tsd === 'drafts/1') {
            for (const [k, e] of Object.entries(file.entries)) {
                if (!inSource(k) || e.state !== 'draft')
                    continue;
                // A draft of an older source text is stale: the source shows until it is drafted again.
                if (!sameMessage(e.source, source[k]))
                    continue;
                own[k] = e.text;
                states.set(k, 'draft');
            }
        }
        const reviewed = spec.reviewed?.[l];
        const isReviewed = (k) => reviewed === 'all' || (reviewed?.includes(k) ?? false);
        for (const [k, m] of Object.entries(spec.messages?.[l] ?? {})) {
            if (!inSource(k) || m === undefined)
                continue;
            own[k] = m;
            states.set(k, isReviewed(k) ? 'reviewed' : 'draft');
        }
        return { own, states };
    };
    const build = (l, own, states) => {
        const info = locales[l];
        const rules = new Intl.PluralRules(info.intl);
        const numbers = new Intl.NumberFormat(info.intl);
        // In RTL text an interpolated value is isolated so its own direction cannot reorder the sentence.
        const value = (v) => {
            const s = typeof v === 'number' ? numbers.format(v) : v;
            return info.dir === 'rtl' ? FSI + s + PDI : s;
        };
        const pick = (key, params) => {
            const mine = own[key];
            const m = mine ?? source[key];
            if (!isPlural(m))
                return m;
            const count = params?.count;
            if (typeof count !== 'number')
                return m.other;
            // Fallback text is in the source language, so the source language's rule picks its form.
            const rule = mine === undefined ? sourceRules : rules;
            return m[rule.select(count)] ?? m.other;
        };
        const parts = (key, params) => {
            const out = [];
            let at = 0;
            const s = pick(key, params);
            for (const match of s.matchAll(PLACEHOLDER)) {
                const name = match[1];
                const v = params?.[name];
                const text = s.slice(at, match.index);
                if (typeof v === 'string' || typeof v === 'number') {
                    out.push({ text: text + value(v) });
                }
                else {
                    if (text)
                        out.push({ text });
                    out.push({ slot: name });
                }
                at = match.index + match[0].length;
            }
            if (at < s.length)
                out.push({ text: s.slice(at) });
            // Merge adjacent text so a fully filled message is a single part.
            return out.reduce((acc, p) => {
                const last = acc.at(-1);
                if (last && 'text' in last && 'text' in p)
                    acc[acc.length - 1] = { text: last.text + p.text };
                else
                    acc.push(p);
                return acc;
            }, []);
        };
        const t = (key, params) => parts(key, params)
            .map((p) => ('text' in p ? p.text : `{${p.slot}}`))
            .join('');
        const state = (key) => (Object.hasOwn(own, key) ? (states.get(key) ?? 'draft') : 'fallback');
        return {
            locale: l,
            dir: info.dir,
            draft: info.draft,
            t: ((key, params) => t(key, params)),
            parts: ((key, params) => parts(key, params)),
            has: (key) => Object.hasOwn(own, key),
            state,
            entry: ((key, params) => {
                const st = state(key);
                return { text: t(key, params), state: st, lang: st === 'fallback' ? sourceLocale : l };
            }),
        };
    };
    const owned = new Map();
    const ownFor = (l) => {
        let o = owned.get(l);
        if (!o)
            owned.set(l, (o = ownOf(l)));
        return o;
    };
    const catalogues = Object.fromEntries(all.map((l) => [l, ownFor(l).own]));
    const cache = new Map();
    const translator = (l) => {
        let hit = cache.get(l);
        if (!hit) {
            const { own, states } = ownFor(l);
            cache.set(l, (hit = build(l, own, states)));
        }
        return hit;
    };
    const makeTranslator = (l, own, reviewed) => {
        const states = new Map();
        for (const k of Object.keys(own))
            states.set(k, l === sourceLocale ? 'source' : reviewed === 'all' || reviewed?.includes(k) ? 'reviewed' : 'draft');
        return build(l, own, states);
    };
    const formatter = (l) => formatterFor(locales[l].intl, spec.currency ? { currency: spec.currency } : {});
    const i18nOf = (locale) => {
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
            t: ((key, ...args) => tr().t(key, ...args)),
            parts: ((key, params) => tr().parts(key, params)),
            has: (key) => tr().has(key),
            state: (key) => tr().state(key),
            entry: ((key, ...args) => tr().entry(key, ...args)),
        };
    };
    const lower = new Map(all.map((l) => [l.toLowerCase(), l]));
    const offered = (l) => (l && !locales[l].pseudo ? l : null);
    const primary = (tag) => tag.split('-')[0].toLowerCase();
    const isLocale = (x) => typeof x === 'string' && Object.hasOwn(locales, x);
    const fromQuery = (v) => {
        if (!v)
            return null;
        const s = v.trim().toLowerCase();
        return lower.get(s) ?? offered(lower.get(primary(s)));
    };
    const fromCookie = (v) => v ? offered(lower.get(v.trim().toLowerCase())) : null;
    const fromAcceptLanguage = (header) => {
        for (const { tag } of parseAcceptLanguage(header)) {
            const l = offered(lower.get(primary(tag)));
            if (l)
                return l;
        }
        return null;
    };
    /** Splits '/so/about?x#y' into its path and its '?x#y' tail. */
    const tailOf = (p) => {
        const i = p.search(/[?#]/);
        return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i)];
    };
    const splitPath = (path) => {
        const [p, tail] = tailOf(path);
        const m = /^\/([^/]+)(\/.*)?$/.exec(p);
        const l = m ? offered(lower.get(m[1].toLowerCase())) : null;
        if (!l)
            return { locale: null, path: (p || '/') + tail };
        return { locale: l, path: (m[2] ?? '/') + tail };
    };
    const fromPath = (path) => (path ? splitPath(path).locale : null);
    const bare = (path) => splitPath(path.startsWith('/') ? path : `/${path}`).path;
    const isEnglishOnly = (path) => spec.englishOnly ? spec.englishOnly(tailOf(bare(path))[0]) : false;
    const localizePath = (path, locale) => {
        const rest = bare(path);
        const l = isEnglishOnly(rest) ? sourceLocale : locale;
        if (l === sourceLocale && !spec.prefixSource)
            return rest;
        const [p, tail] = tailOf(rest);
        return `/${l}${p === '/' ? '' : p}${tail}`;
    };
    const entries = (paths) => [
        ...new Set(paths.flatMap((p) => switcher.map((l) => localizePath(p, l)))),
    ];
    const resolveLocale = (s, o = order) => {
        for (const signal of o) {
            const l = signal === 'path'
                ? fromPath(s.path)
                : signal === 'cookie'
                    ? fromCookie(s.cookie)
                    : signal === 'query'
                        ? fromQuery(s.query)
                        : fromAcceptLanguage(s.acceptLanguage);
            if (l)
                return l;
        }
        return sourceLocale;
    };
    const returnPath = (back) => {
        if (typeof back !== 'string' || !back.startsWith('/') || back.startsWith('//') || back.startsWith('/\\'))
            return '/';
        let url;
        try {
            url = new URL(back, 'http://tsd.invalid');
        }
        catch {
            return '/';
        }
        if (url.origin !== 'http://tsd.invalid')
            return '/';
        url.searchParams.delete(param);
        const path = url.pathname + url.search + url.hash;
        // Normalisation can turn '/.//host' into '//host', which a browser reads as another origin.
        return /^\/[/\\]/.test(path) ? '/' : path;
    };
    const chooseLanguage = (lang, back) => {
        const locale = typeof lang === 'string' ? fromCookie(lang) : null;
        if (!locale)
            return null;
        const location = returnPath(back);
        return { locale, location: order.includes('path') ? localizePath(location, locale) : location };
    };
    const gaps = (l) => {
        if (l === sourceLocale || locales[l].pseudo)
            return [];
        const mine = spec.messages?.[l] ?? {};
        const drafts = spec.drafts?.[l]?.tsd === 'drafts/1' ? spec.drafts[l].entries : {};
        const out = [];
        for (const k of keys) {
            if (mine[k] !== undefined)
                continue;
            const d = drafts[k];
            if (d && d.state === 'draft' && sameMessage(d.source, source[k]))
                continue;
            out.push({ key: k, reason: d ? 'stale' : 'missing', source: source[k] });
        }
        return out;
    };
    const coverage = (l) => {
        const out = { source: 0, reviewed: 0, draft: 0, fallback: 0 };
        const tr = translator(l);
        for (const k of keys)
            out[tr.state(k)]++;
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
        fillHtml: (chunk, l, open = HTML_OPEN) => chunk.replace(open, open.replace('%lang%', l).replace('%dir%', locales[l].dir)),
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
