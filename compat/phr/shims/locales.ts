// PHR's locales.ts over @tinyland/tsd/core (TIN-8889): the same names, TSd's Lewiston table.
import { LEWISTON_LOCALES, type Dir, type LocaleInfo } from '@tinyland/tsd/core';

export type { Dir, LocaleInfo };
export const LOCALES = LEWISTON_LOCALES;
export type Locale = keyof typeof LOCALES;
export const DEFAULT_LOCALE: Locale = 'en';
export const ALL_LOCALES = Object.keys(LOCALES) as Locale[];
export const SWITCHER_LOCALES = ALL_LOCALES.filter((l) => !LOCALES[l].pseudo);
export const isLocale = (s: unknown): s is Locale => typeof s === 'string' && Object.hasOwn(LOCALES, s);
export const localeInfo = (l: Locale): LocaleInfo => LOCALES[l];
export const dirOf = (l: Locale): Dir => LOCALES[l].dir;
export const LANG_COOKIE = 'phr_lang';
export const LANG_PARAM = 'lang';
