// PHR's translate.ts over @tinyland/tsd/core (TIN-8889). PHR keeps its own order:
// ?lang=, then the phr_lang cookie, then Accept-Language.
import {
	createCatalogue,
	type ParamName as TsdParamName,
	type Params as TsdParams,
	type Part,
	type TArgs as TsdTArgs,
	type Translator as TsdTranslator,
} from '@tinyland/tsd/core';
import { ar } from './messages/ar.ts';
import { en, type MessageKey } from './messages/en.ts';
import { es } from './messages/es.ts';
import { fr } from './messages/fr.ts';
import { pt } from './messages/pt.ts';
import { so } from './messages/so.ts';
import type { Message } from './messages/types.ts';
import { LANG_COOKIE, LANG_PARAM, LOCALES, type Locale } from './locales.ts';

export type { MessageKey } from './messages/en.ts';
export type { Part };

export const catalogue = createCatalogue({
	source: en,
	sourceLocale: 'en',
	locales: LOCALES,
	messages: { so, fr, pt, ar, es },
	order: ['query', 'cookie', 'accept'],
	cookie: LANG_COOKIE,
	param: LANG_PARAM,
});

export const CATALOGUES: Readonly<Record<Locale, Partial<Record<MessageKey, Message>>>> = catalogue.catalogues;
export type Translator = TsdTranslator<typeof en, Locale>;
export type ParamName<K extends MessageKey> = TsdParamName<typeof en, K>;
export type Params<K extends MessageKey> = TsdParams<typeof en, K>;
export type TArgs<K extends MessageKey> = TsdTArgs<typeof en, K>;
export const translator = (locale: Locale): Translator => catalogue.translator(locale);
export const makeTranslator = (locale: Locale, own: Partial<Record<MessageKey, Message>>): Translator =>
	catalogue.makeTranslator(locale, own);
