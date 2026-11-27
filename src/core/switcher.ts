import type { Catalogue } from './catalogue.ts';
import type { Dir, SourceCatalogue } from './types.ts';

/** One choice in a language switcher, as LocaleSwitcher.svelte takes it. */
export interface SwitcherItem {
	readonly code: string;
	/** The language in its own name. */
	readonly endonym: string;
	readonly dir: Dir;
	/** True while the language awaits native review. */
	readonly draft: boolean;
	/** The draft mark, worded in that language. */
	readonly draftMark?: string;
	/** The mark's help text, in that language. */
	readonly draftHelp?: string;
	/** The page in that language, for link mode. On an English-only page, the source page for every item. */
	readonly href: string;
	/** True when the page stays in the source language only, so `href` is the source page ("English only, linked"). */
	readonly englishOnly: boolean;
	readonly current: boolean;
}

export interface SwitcherOptions {
	/** The current path; each item links to its version of it. */
	readonly path: string;
	/** A language's draft mark and help, in that language (from its own translator). */
	readonly mark?: (locale: string) => { readonly text: string; readonly help?: string } | undefined;
	/** Each item's link; by default its locale prefix on `path`. */
	readonly href?: (locale: string) => string;
}

/** The switcher's items for the current locale: real languages only, each with its own link and mark. */
export function switcherItems<S extends SourceCatalogue, L extends string>(
	cat: Catalogue<S, L>,
	current: L,
	options: SwitcherOptions,
): SwitcherItem[] {
	const englishOnly = cat.isEnglishOnly(options.path);
	return cat.switcher.map((l) => {
		const info = cat.locales[l];
		const mark = info.draft ? options.mark?.(l) : undefined;
		return {
			code: l,
			endonym: info.endonym,
			dir: info.dir,
			draft: info.draft,
			...(mark ? { draftMark: mark.text, ...(mark.help ? { draftHelp: mark.help } : {}) } : {}),
			// An English-only page links every language to the source page, even when the caller builds links.
			href: options.href && !englishOnly ? options.href(l) : cat.localizePath(options.path, l),
			englishOnly,
			current: l === current,
		};
	});
}
