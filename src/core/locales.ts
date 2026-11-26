import type { LocaleInfo } from './types.ts';

/**
 * The six Lewiston and Auburn languages and two pseudolocales, as PHR's
 * catalogue defines them. Every non-English locale is a draft until a native
 * speaker reviews it.
 *
 * Arabic keeps Western digits (`ar-u-nu-latn`) so formatted numbers match the
 * map-lots, account ids and addresses shown beside them. Portuguese uses
 * pt-PT because ICU gives pt-AO the Brazilian plural rule (0 is singular),
 * while Angolan and European usage give 0 the plural.
 */
export const LEWISTON_LOCALES = {
	en: { endonym: 'English', dir: 'ltr', draft: false, pseudo: false, intl: 'en-US' },
	so: { endonym: 'Soomaali', dir: 'ltr', draft: true, pseudo: false, intl: 'so' },
	fr: { endonym: 'Français', dir: 'ltr', draft: true, pseudo: false, intl: 'fr' },
	pt: { endonym: 'Português', dir: 'ltr', draft: true, pseudo: false, intl: 'pt-PT' },
	ar: { endonym: 'العربية', dir: 'rtl', draft: true, pseudo: false, intl: 'ar-u-nu-latn' },
	es: { endonym: 'Español', dir: 'ltr', draft: true, pseudo: false, intl: 'es-US' },
	'en-XA': { endonym: '[Ëñğļîšĥ]', dir: 'ltr', draft: true, pseudo: true, intl: 'en-US' },
	'ar-XB': { endonym: 'ar-XB', dir: 'rtl', draft: true, pseudo: true, intl: 'ar-u-nu-latn' },
} as const satisfies Record<string, LocaleInfo>;

export type LewistonLocale = keyof typeof LEWISTON_LOCALES;
