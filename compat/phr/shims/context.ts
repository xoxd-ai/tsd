// PHR's context.ts over @tinyland/tsd/core (TIN-8889). PHR adds msg() for its coded messages.
import type { I18n as TsdI18n } from '@tinyland/tsd/core';
import { i18nContext } from '@tinyland/tsd/svelte/context';
import { DEFAULT_LOCALE, type Locale } from './locales.ts';
import type { en } from './messages/en.ts';
import { formatMsg, type MsgArg } from './msg.ts';
import { catalogue, translator } from './translate.ts';

export interface I18n extends TsdI18n<typeof en, Locale> {
	/** A coded message (msg.ts) as one string, for an attribute; in markup use <Msg m={...} />. */
	msg(m: MsgArg): string;
}

export function i18nOf(locale: () => Locale): I18n {
	const base = catalogue.i18nOf(locale);
	return Object.assign(Object.create(base) as typeof base, { msg: (m: MsgArg) => formatMsg(translator(locale()), m) });
}

const ctx = i18nContext(i18nOf, DEFAULT_LOCALE);
export const provideI18n = ctx.provide;
export const useI18n = ctx.use;
