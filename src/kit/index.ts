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
import { HTML_OPEN, type Catalogue } from '../core/catalogue.ts';
import type { SourceCatalogue } from '../core/types.ts';

type MaybePromise<T> = T | Promise<T>;

/** The part of Kit's RequestEvent the hook reads. */
export interface LocaleEvent {
	readonly url: URL;
	readonly request: Request;
	readonly cookies: { get(name: string): string | undefined };
	readonly locals: object;
}

export interface LocaleResolveOptions {
	transformPageChunk?: (input: { html: string; done: boolean }) => MaybePromise<string | undefined>;
}

export interface LocaleHandleOptions {
	/** The `event.locals` field that receives the locale. Default `locale`. */
	readonly local?: string;
	/** The html element text to fill. Default `<html lang="%lang%" dir="%dir%"`. */
	readonly htmlOpen?: string;
}

/** A Kit request signal, or null when the request cannot have it (prerendering forbids url.searchParams). */
function read<T>(f: () => T): T | null {
	try {
		return f();
	} catch {
		return null;
	}
}

/**
 * A Kit `handle` that resolves the locale in the catalogue's order, puts it on
 * `event.locals`, and fills `lang` and `dir` on the html element.
 */
export function localeHandle<S extends SourceCatalogue, L extends string>(
	cat: Catalogue<S, L>,
	options: LocaleHandleOptions = {},
) {
	const local = options.local ?? 'locale';
	const open = options.htmlOpen ?? HTML_OPEN;
	return <E extends LocaleEvent>({
		event,
		resolve,
	}: {
		event: E;
		resolve: (event: E, opts?: LocaleResolveOptions) => MaybePromise<Response>;
	}): MaybePromise<Response> => {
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
		(event.locals as Record<string, unknown>)[local] = locale;
		return resolve(event, { transformPageChunk: ({ html }) => cat.fillHtml(html, locale, open) });
	};
}

/**
 * A Kit 3 param definition for `[[lang=lang]]`: the locale for a switcher
 * locale's exact path code, undefined otherwise. The source locale matches only
 * when it is prefixed.
 */
export function localeMatcher<S extends SourceCatalogue, L extends string>(cat: Catalogue<S, L>) {
	return (param: string): L | undefined => {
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
export function localeEntries<S extends SourceCatalogue, L extends string>(
	cat: Catalogue<S, L>,
): { lang: string }[] {
	return cat.switcher.flatMap((l) => {
		const prefixed = cat.splitPath(cat.localizePath('/', l)).locale;
		return prefixed ? [{ lang: prefixed }] : [];
	});
}
