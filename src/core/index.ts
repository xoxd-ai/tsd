/**
 * TSd core: the typed catalogue, with no import outside this folder. A server
 * or a worker imports it as `@tinyland/tsd/core`. test/core-graph.test.ts
 * resolves every import reachable from here and fails if one leaves src/core.
 *
 *   const cat = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, messages: { so, fr } });
 *   cat.translator('so').t('home.title')            // Somali text, or English per key
 *   cat.translator('so').parts('home.count', { count: 2 })  // the plural form, as text and value parts
 *   cat.translator('so').state('home.title')        // 'reviewed' | 'draft' | 'fallback'
 *   cat.resolveLocale({ path: '/so/about', cookie, query })
 */
export {
	createCatalogue,
	HTML_OPEN,
	parseAcceptLanguage,
	type Catalogue,
	type CatalogueSpec,
	type DraftFileLike,
	type I18n,
	type LocaleSignals,
	type Signal,
	type Translator,
} from './catalogue.ts';
export {
	forms,
	isDraftFile,
	placeholders,
	sameMessage,
	type DraftEntry,
	type DraftFile,
} from './drafts.ts';
export {
	DAY_FORMS,
	DAY_STYLE_OPTIONS,
	formatter,
	writeDay,
	type DayForms,
	type DayStyle,
	type Formatter,
	type FormatterOptions,
} from './format.ts';
export { LEWISTON_LOCALES, type LewistonLocale } from './locales.ts';
export { accented, EXPANSION, mapMessage, mirrored, pseudoCatalogue } from './pseudo.ts';
export type {
	Dir,
	Entry,
	KeyOf,
	LocaleInfo,
	Message,
	ParamName,
	Params,
	Part,
	PluralMessage,
	ReviewState,
	SourceCatalogue,
	TArgs,
} from './types.ts';
export { switcherItems, type SwitcherItem, type SwitcherOptions } from './switcher.ts';
