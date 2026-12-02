// PHR's resolve.ts over @tinyland/tsd/core (TIN-8889).
import { parseAcceptLanguage } from '@tinyland/tsd/core';
import type { Locale } from './locales.ts';
import { catalogue } from './translate.ts';

export interface LocaleSignals {
	readonly query?: string | null;
	readonly cookie?: string | null;
	readonly acceptLanguage?: string | null;
}

export { parseAcceptLanguage };
export const fromQuery = (v: string | null | undefined): Locale | null => catalogue.fromQuery(v);
export const fromCookie = (v: string | null | undefined): Locale | null => catalogue.fromCookie(v);
export const fromAcceptLanguage = (h: string | null | undefined): Locale | null => catalogue.fromAcceptLanguage(h);
export const resolveLocale = (s: LocaleSignals): Locale => catalogue.resolveLocale(s);
export const chooseLanguage = (lang: unknown, back: unknown): { locale: Locale; location: string } | null =>
	catalogue.chooseLanguage(lang, back);
export const returnPath = (back: unknown): string => catalogue.returnPath(back);
