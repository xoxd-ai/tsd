/**
 * Number, money, date and list formatting for an Intl tag. Dates given as ISO
 * strings are calendar days: their first ten characters are read as a UTC day
 * and formatted in UTC, so a day never shifts with the server's zone.
 */
export interface Formatter {
	number(n: number, options?: Intl.NumberFormatOptions): string;
	/** Whole units by default; `{ cents: true }` keeps two decimals. */
	currency(n: number, options?: { readonly cents?: boolean }): string;
	/** A calendar day, long by default ("October 26, 2026" in en-US). */
	date(day: string | Date, style?: DayStyle): string;
	plural(n: number): Intl.LDMLPluralRule;
	list(items: readonly string[]): string;
}

export type DayStyle = 'long' | 'medium' | 'short';

/** A locale's day forms: a pattern per style and its month names, January first. */
export interface DayForms {
	readonly long: string;
	readonly medium: string;
	readonly short: string;
	readonly months: readonly string[];
	readonly monthsShort: readonly string[];
}

/**
 * Day forms written out from CLDR 46 (Node 22, ICU 76.1) rather than read from
 * the runtime. A browser without a locale's data falls back to its own
 * language: Chrome has no Somali data, so a page the server rendered
 * "Oktoobar 21, 2026" would read "October 21, 2026" once it loaded, and a short
 * day could swap its day and month. With the forms pinned, the server and every
 * browser print the same text. Keyed by Intl tag, so a pseudolocale takes its
 * base language's forms. test/format.test.ts holds each form equal to Node's
 * Intl output.
 *
 * Pattern slots: {d} day, {dd} two-digit day, {M} month number, {MM} two-digit
 * month, {MMM} short month name, {MMMM} month name, {y} year, {yy} two-digit year.
 */
export const DAY_FORMS: Readonly<Record<string, DayForms>> = {
	'en-US': {
		long: '{MMMM} {d}, {y}',
		medium: '{MMM} {d}, {y}',
		short: '{M}/{d}/{yy}',
		months: [
			'January',
			'February',
			'March',
			'April',
			'May',
			'June',
			'July',
			'August',
			'September',
			'October',
			'November',
			'December',
		],
		monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
	},
	so: {
		long: '{MMMM} {d}, {y}',
		medium: '{MMM} {d}, {y}',
		short: '{dd}/{MM}/{yy}',
		months: [
			'Janaayo',
			'Febraayo',
			'Maarso',
			'Abriil',
			'Maayo',
			'Juun',
			'Luulyo',
			'Agosto',
			'Sebtembar',
			'Oktoobar',
			'Noofeembar',
			'Diseembar',
		],
		monthsShort: ['Jan', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Lul', 'Ogs', 'Seb', 'Okt', 'Nof', 'Dis'],
	},
	fr: {
		long: '{d} {MMMM} {y}',
		medium: '{d} {MMM} {y}',
		short: '{dd}/{MM}/{y}',
		months: [
			'janvier',
			'février',
			'mars',
			'avril',
			'mai',
			'juin',
			'juillet',
			'août',
			'septembre',
			'octobre',
			'novembre',
			'décembre',
		],
		monthsShort: ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'],
	},
	'pt-PT': {
		long: '{d} de {MMMM} de {y}',
		medium: '{d}/{MM}/{y}',
		short: '{dd}/{MM}/{yy}',
		months: [
			'janeiro',
			'fevereiro',
			'março',
			'abril',
			'maio',
			'junho',
			'julho',
			'agosto',
			'setembro',
			'outubro',
			'novembro',
			'dezembro',
		],
		monthsShort: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
	},
	'ar-u-nu-latn': {
		long: '{d} {MMMM} {y}',
		medium: '{d} {MMM} {y}',
		// U+200F (right-to-left mark) before each slash, as CLDR writes the short Arabic day.
		short: '{d}‏/{M}‏/{y}',
		months: [
			'يناير',
			'فبراير',
			'مارس',
			'أبريل',
			'مايو',
			'يونيو',
			'يوليو',
			'أغسطس',
			'سبتمبر',
			'أكتوبر',
			'نوفمبر',
			'ديسمبر',
		],
		monthsShort: [
			'يناير',
			'فبراير',
			'مارس',
			'أبريل',
			'مايو',
			'يونيو',
			'يوليو',
			'أغسطس',
			'سبتمبر',
			'أكتوبر',
			'نوفمبر',
			'ديسمبر',
		],
	},
	'es-US': {
		long: '{d} de {MMMM} de {y}',
		medium: '{d} {MMM} {y}',
		short: '{d}/{M}/{y}',
		months: [
			'enero',
			'febrero',
			'marzo',
			'abril',
			'mayo',
			'junio',
			'julio',
			'agosto',
			'septiembre',
			'octubre',
			'noviembre',
			'diciembre',
		],
		monthsShort: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'],
	},
};

/** The Intl options each day style stands for, when a tag has no pinned forms. */
export const DAY_STYLE_OPTIONS = {
	long: { day: 'numeric', month: 'long', year: 'numeric' },
	medium: { day: 'numeric', month: 'short', year: 'numeric' },
	short: { dateStyle: 'short' },
} as const satisfies Record<DayStyle, Intl.DateTimeFormatOptions>;

const pad2 = (n: number) => String(n % 100).padStart(2, '0');

/** A UTC day written in one of a locale's pinned patterns; an invalid date throws, as Intl does. */
export function writeDay(forms: DayForms, pattern: string, d: Date): string {
	if (Number.isNaN(d.getTime())) throw new RangeError('Invalid time value');
	const day = d.getUTCDate();
	const month = d.getUTCMonth();
	const year = d.getUTCFullYear();
	const slot: Record<string, string> = {
		d: String(day),
		dd: pad2(day),
		M: String(month + 1),
		MM: pad2(month + 1),
		MMM: forms.monthsShort[month]!,
		MMMM: forms.months[month]!,
		y: String(year),
		yy: pad2(year),
	};
	return pattern.replace(/\{(d{1,2}|M{1,4}|y{1,2})\}/g, (_, k: string) => slot[k]!);
}

const asDate = (day: string | Date): Date =>
	typeof day === 'string' ? new Date(`${day.slice(0, 10)}T00:00:00Z`) : day;

export interface FormatterOptions {
	/** ISO 4217 code for `currency`; US dollars by default. */
	readonly currency?: string;
	/** Day forms for a tag missing from DAY_FORMS; without them, the runtime's Intl writes the day. */
	readonly dayForms?: DayForms;
}

const cache = new Map<string, Formatter>();

/** The formatter for an Intl tag, cached per tag and currency. */
export function formatter(tag: string, options: FormatterOptions = {}): Formatter {
	const currency = options.currency ?? 'USD';
	const id = `${tag}|${currency}|${options.dayForms ? 'own' : ''}`;
	const hit = options.dayForms ? undefined : cache.get(id);
	if (hit) return hit;
	const whole = new Intl.NumberFormat(tag, { style: 'currency', currency, maximumFractionDigits: 0 });
	const cents = new Intl.NumberFormat(tag, { style: 'currency', currency });
	const forms = options.dayForms ?? DAY_FORMS[tag];
	const rules = new Intl.PluralRules(tag);
	const lists = new Intl.ListFormat(tag, { type: 'conjunction' });
	const runtimeDay = (d: Date, style: DayStyle) =>
		new Intl.DateTimeFormat(tag, { ...DAY_STYLE_OPTIONS[style], timeZone: 'UTC' }).format(d);
	const f: Formatter = {
		number: (n, o) => new Intl.NumberFormat(tag, o).format(n),
		currency: (n, o) => (o?.cents ? cents : whole).format(n),
		date: (day, style = 'long') =>
			forms ? writeDay(forms, forms[style], asDate(day)) : runtimeDay(asDate(day), style),
		plural: (n) => rules.select(n),
		list: (items) => lists.format(items),
	};
	if (!options.dayForms) cache.set(id, f);
	return f;
}
