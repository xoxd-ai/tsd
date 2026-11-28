import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { DAY_STYLE_OPTIONS, formatter, LEWISTON_LOCALES, type DayStyle } from '../src/index.ts';

const TAGS = [...new Set(Object.values(LEWISTON_LOCALES).map((l) => l.intl))];
const day = fc.date({ min: new Date('1900-01-01T00:00:00Z'), max: new Date('2100-12-31T00:00:00Z'), noInvalidDate: true });
const server = (tag: string, s: DayStyle, iso: string) =>
	new Intl.DateTimeFormat(tag, { ...DAY_STYLE_OPTIONS[s], timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

describe('pinned day forms', () => {
	it('TSD-030 each pinned style equals Node’s Intl output for every locale and every month', () => {
		fc.assert(
			fc.property(fc.constantFrom(...TAGS), day, fc.constantFrom<DayStyle>('long', 'medium', 'short'), (tag, d, s) => {
				const iso = d.toISOString().slice(0, 10);
				expect(formatter(tag).date(iso, s), `${tag} ${s} ${iso}`).toBe(server(tag, s, iso));
			}),
			{ numRuns: 2000 },
		);
		for (const tag of TAGS)
			for (let m = 1; m <= 12; m++)
				for (const s of ['long', 'medium', 'short'] as const) {
					const iso = `2026-${String(m).padStart(2, '0')}-21`;
					expect(formatter(tag).date(iso, s), `${tag} ${s} ${iso}`).toBe(server(tag, s, iso));
				}
	});

	it('TSD-031 a runtime whose Intl knows English only (Chrome for Somali) still prints the pinned Somali day', async () => {
		const Real = Intl.DateTimeFormat;
		class EnglishOnly extends Real {
			constructor(_tag?: string | string[], options?: Intl.DateTimeFormatOptions) {
				super('en-US', options);
			}
		}
		vi.resetModules();
		Intl.DateTimeFormat = EnglishOnly as typeof Intl.DateTimeFormat;
		let so: string;
		let mutant: string;
		try {
			const fresh = (await import('../src/core/format.ts')).formatter;
			so = fresh('so').date('2026-10-21');
			// Mutant: a day read from the runtime's Intl prints English.
			mutant = new Intl.DateTimeFormat('so', { ...DAY_STYLE_OPTIONS.long, timeZone: 'UTC' }).format(
				new Date('2026-10-21T00:00:00Z'),
			);
		} finally {
			Intl.DateTimeFormat = Real;
		}
		expect(so).toBe('Oktoobar 21, 2026');
		expect(mutant).toBe('October 21, 2026');
		expect(formatter('ar-u-nu-latn').date('2026-10-21')).toBe('21 أكتوبر 2026');
		expect(formatter('pt-PT').date('2026-10-21')).toBe('21 de outubro de 2026');
	});

	it('TSD-032 a calendar day never shifts with the zone, and money stays in its currency with the locale’s digits', () => {
		expect(formatter('en-US').date('2026-10-26T23:59:59-11:00')).toBe('October 26, 2026');
		expect(formatter('en-US').currency(1234.5, { cents: true })).toBe('$1,234.50');
		expect(formatter('ar-u-nu-latn').currency(1234)).toMatch(/1,234/);
		expect(formatter('ar-u-nu-latn').plural(3)).toBe('few');
		// A tag with no pinned forms uses the runtime's Intl.
		expect(formatter('de').date('2026-10-26')).toBe(server('de', 'long', '2026-10-26'));
	});
});
