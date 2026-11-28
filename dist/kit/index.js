/**
 * SvelteKit helpers. Types are structural, so this entry does not import
 * @sveltejs/kit at run time; test/kit-types.ts holds them assignable to Kit 3.
 *
 *   // src/hooks.server.ts
 *   export const handle: Handle = localeHandle(cat);
 *   // src/params.ts (Kit 3)
 *   export const params = defineParams({ lang: localeMatcher(cat) });
 *   // src/routes/[[lang=lang]]/+layout.ts
 *   export const prerender = true;
 *   export const entries = () => localeEntries(cat);
 */
import { HTML_OPEN } from "../core/catalogue.js";
/** A Kit request signal, or null when the request cannot have it (prerendering forbids url.searchParams). */
function read(f) {
    try {
        return f();
    }
    catch {
        return null;
    }
}
/**
 * A Kit `handle` that resolves the locale in the catalogue's order, puts it on
 * `event.locals`, and fills `lang` and `dir` on the html element.
 */
export function localeHandle(cat, options = {}) {
    const local = options.local ?? 'locale';
    const open = options.htmlOpen ?? HTML_OPEN;
    return ({ event, resolve, }) => {
        // An English-only page is in the source language whatever the signals say, so lang and dir stay true.
        const locale = cat.isEnglishOnly(event.url.pathname)
            ? cat.sourceLocale
            : cat.resolveLocale({
                path: event.url.pathname,
                cookie: cat.order.includes('cookie') ? read(() => event.cookies.get(cat.cookie) ?? null) : null,
                query: cat.order.includes('query') ? read(() => event.url.searchParams.get(cat.param)) : null,
                acceptLanguage: cat.order.includes('accept')
                    ? read(() => event.request.headers.get('accept-language'))
                    : null,
            });
        event.locals[local] = locale;
        return resolve(event, { transformPageChunk: ({ html }) => cat.fillHtml(html, locale, open) });
    };
}
/**
 * A Kit 3 param definition for `[[lang=lang]]`: the locale for a switcher
 * locale's exact path code, undefined otherwise. The source locale matches only
 * when it is prefixed.
 */
export function localeMatcher(cat) {
    return (param) => {
        const l = cat.fromPath(`/${param}`);
        return l !== null && l === param && (l !== cat.sourceLocale || cat.localizePath('/', l) !== '/')
            ? l
            : undefined;
    };
}
/**
 * The `lang` route param of each prefixed switcher locale, for `entries()`.
 * An unprefixed source locale has no entry: the prerender crawl starts at '/'.
 */
export function localeEntries(cat) {
    return cat.switcher.flatMap((l) => {
        const prefixed = cat.splitPath(cat.localizePath('/', l)).locale;
        return prefixed ? [{ lang: prefixed }] : [];
    });
}
