/**
 * Number, money, date and list formatting for an Intl tag. Dates given as ISO
 * strings are calendar days: their first ten characters are read as a UTC day
 * and formatted in UTC, so a day never shifts with the server's zone.
 */
export interface Formatter {
    number(n: number, options?: Intl.NumberFormatOptions): string;
    /** Whole units by default; `{ cents: true }` keeps two decimals. */
    currency(n: number, options?: {
        readonly cents?: boolean;
    }): string;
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
export declare const DAY_FORMS: Readonly<Record<string, DayForms>>;
/** The Intl options each day style stands for, when a tag has no pinned forms. */
export declare const DAY_STYLE_OPTIONS: {
    readonly long: {
        readonly day: "numeric";
        readonly month: "long";
        readonly year: "numeric";
    };
    readonly medium: {
        readonly day: "numeric";
        readonly month: "short";
        readonly year: "numeric";
    };
    readonly short: {
        readonly dateStyle: "short";
    };
};
/** A UTC day written in one of a locale's pinned patterns; an invalid date throws, as Intl does. */
export declare function writeDay(forms: DayForms, pattern: string, d: Date): string;
export interface FormatterOptions {
    /** ISO 4217 code for `currency`; US dollars by default. */
    readonly currency?: string;
    /** Day forms for a tag missing from DAY_FORMS; without them, the runtime's Intl writes the day. */
    readonly dayForms?: DayForms;
}
/** The formatter for an Intl tag, cached per tag and currency. */
export declare function formatter(tag: string, options?: FormatterOptions): Formatter;
