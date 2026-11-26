import { getContext, hasContext, setContext } from 'svelte';

/**
 * A Svelte context for an I18n. `provide` is called once by the root layout
 * with a getter over its locale; `use` returns it, or the fallback locale's
 * I18n when no layout provided one (a component rendered alone).
 *
 *   const ctx = i18nContext(cat.i18nOf, 'en');
 *   // +layout.svelte: ctx.provide(() => data.locale);
 *   // any component:  const i18n = ctx.use();
 */
export function i18nContext<L extends string, I>(
	of: (locale: () => L) => I,
	fallback: L,
): { provide(locale: () => L): I; use(): I } {
	const key = Symbol('tsd-i18n');
	return {
		provide: (locale) => setContext(key, of(locale)),
		use: () => (hasContext(key) ? getContext<I>(key) : of(() => fallback)),
	};
}
