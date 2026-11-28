// PHR's html.ts over @tinyland/tsd (TIN-8889).
import { HTML_OPEN } from '@tinyland/tsd';
import type { Locale } from './locales.ts';
import { catalogue } from './translate.ts';

export { HTML_OPEN };
export const fillHtmlLocale = (chunk: string, locale: Locale): string => catalogue.fillHtml(chunk, locale);
