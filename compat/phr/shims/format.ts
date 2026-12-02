// PHR's format.ts over @tinyland/tsd/core (TIN-8889): TSd pins the same CLDR day forms.
import { formatter as tsdFormatter, type Formatter } from '@tinyland/tsd/core';
import { LOCALES, type Locale } from './locales.ts';

export type { Formatter };
export const formatter = (locale: Locale): Formatter => tsdFormatter(LOCALES[locale].intl);
