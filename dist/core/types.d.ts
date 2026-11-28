/**
 * A message is a string with `{name}` placeholders, or a plural message chosen
 * by `Intl.PluralRules` on the `count` parameter. A plural message must have
 * `other`; a missing category falls back to `other`.
 */
export interface PluralMessage {
    readonly zero?: string;
    readonly one?: string;
    readonly two?: string;
    readonly few?: string;
    readonly many?: string;
    readonly other: string;
}
export type Message = string | PluralMessage;
/** A source catalogue: declare it `as const` so keys and placeholders are typed. */
export type SourceCatalogue = Readonly<Record<string, Message>>;
export type Dir = 'ltr' | 'rtl';
export interface LocaleInfo {
    /** The language named in its own tongue, as a switcher shows it. */
    readonly endonym: string;
    readonly dir: Dir;
    /** True until a native speaker has reviewed the locale as a whole. */
    readonly draft: boolean;
    /** True for generated test locales: reachable only through ?lang=, never listed or remembered. */
    readonly pseudo: boolean;
    /** The BCP 47 tag handed to Intl (plural rules, numbers, money, lists). */
    readonly intl: string;
}
/**
 * The review state of one string in one locale.
 * - `source`: the source locale's own text.
 * - `reviewed`: a native speaker reviewed this locale's text.
 * - `draft`: this locale's text is a machine or unreviewed draft. Show it, labelled.
 * - `fallback`: the locale has no current text; the source text shows.
 */
export type ReviewState = 'source' | 'reviewed' | 'draft' | 'fallback';
type Vars<S> = S extends `${string}{${infer N}}${infer R}` ? N | Vars<R> : never;
type MessageVars<M> = M extends string ? Vars<M> : 'count' | Vars<M[keyof M] & string>;
/** The keys of a source catalogue. */
export type KeyOf<S> = Extract<keyof S, string>;
/** The placeholder names of a source message; `count` selects a plural form. */
export type ParamName<S, K extends KeyOf<S>> = MessageVars<S[K]>;
export type Params<S, K extends KeyOf<S>> = {
    readonly [P in ParamName<S, K>]: P extends 'count' ? number : string | number;
};
/** t(key) for a message without placeholders, t(key, params) otherwise. */
export type TArgs<S, K extends KeyOf<S>> = [ParamName<S, K>] extends [never] ? [] : [params: Params<S, K>];
/** A piece of a message: literal text, or a placeholder left for the caller to render (a link, say). */
export type Part = {
    readonly text: string;
} | {
    readonly slot: string;
};
/** One message as a page shows it: its text, its review state and the language the text is in. */
export interface Entry<L extends string> {
    readonly text: string;
    readonly state: ReviewState;
    /** The locale whose words these are: the source locale on fallback, for the element's lang attribute. */
    readonly lang: L;
}
export {};
