/**
 * TSd v1: a typed compile-time translation catalogue. See README.md.
 *
 *   const cat = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, messages: { so, fr } });
 *   cat.translator('so').t('home.title')            // Somali text, or English per key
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
} from './core/catalogue.ts';
export {
	forms,
	isDraftFile,
	placeholders,
	sameMessage,
	type DraftEntry,
	type DraftFile,
} from './core/drafts.ts';
export {
	DAY_FORMS,
	DAY_STYLE_OPTIONS,
	formatter,
	writeDay,
	type DayForms,
	type DayStyle,
	type Formatter,
	type FormatterOptions,
} from './core/format.ts';
export { LEWISTON_LOCALES, type LewistonLocale } from './core/locales.ts';
export { accented, EXPANSION, mapMessage, mirrored, pseudoCatalogue } from './core/pseudo.ts';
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
} from './core/types.ts';
export { switcherItems, type SwitcherItem, type SwitcherOptions } from './core/switcher.ts';
