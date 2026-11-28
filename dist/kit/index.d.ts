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
import { type Catalogue } from '../core/catalogue.ts';
import type { SourceCatalogue } from '../core/types.ts';
type MaybePromise<T> = T | Promise<T>;
/** The part of Kit's RequestEvent the hook reads. */
export interface LocaleEvent {
    readonly url: URL;
    readonly request: Request;
    readonly cookies: {
        get(name: string): string | undefined;
    };
    readonly locals: object;
}
export interface LocaleResolveOptions {
    transformPageChunk?: (input: {
        html: string;
        done: boolean;
    }) => MaybePromise<string | undefined>;
}
export interface LocaleHandleOptions {
    /** The `event.locals` field that receives the locale. Default `locale`. */
    readonly local?: string;
    /** The html element text to fill. Default `<html lang="%lang%" dir="%dir%"`. */
    readonly htmlOpen?: string;
}
/**
 * A Kit `handle` that resolves the locale in the catalogue's order, puts it on
 * `event.locals`, and fills `lang` and `dir` on the html element.
 */
export declare function localeHandle<S extends SourceCatalogue, L extends string>(cat: Catalogue<S, L>, options?: LocaleHandleOptions): <E extends LocaleEvent>({ event, resolve, }: {
    event: E;
    resolve: (event: E, opts?: LocaleResolveOptions) => MaybePromise<Response>;
}) => MaybePromise<Response>;
/**
 * A Kit 3 param definition for `[[lang=lang]]`: the locale for a switcher
 * locale's exact path code, undefined otherwise. The source locale matches only
 * when it is prefixed.
 */
export declare function localeMatcher<S extends SourceCatalogue, L extends string>(cat: Catalogue<S, L>): (param: string) => L | undefined;
/**
 * The `lang` route param of each prefixed switcher locale, for `entries()`.
 * An unprefixed source locale has no entry: the prerender crawl starts at '/'.
 */
export declare function localeEntries<S extends SourceCatalogue, L extends string>(cat: Catalogue<S, L>): {
    lang: string;
}[];
export {};
