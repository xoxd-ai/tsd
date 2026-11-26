import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createCatalogue, EXPANSION, LEWISTON_LOCALES, type Translator } from '../src/index.ts';
import { ar, en, es, fr, pt } from './fixtures/messages.ts';

const cat = createCatalogue({
	source: en,
	sourceLocale: 'en',
	locales: LEWISTON_LOCALES,
	messages: { fr, pt, ar, es },
});
type Tr = Translator<typeof en, keyof typeof LEWISTON_LOCALES>;

// Compile-time witnesses, checked by //:typecheck: t() rejects an unknown key, a missing placeholder and a text count.
export const _typing = (tr: Tr) => [
	// @ts-expect-error unknown key
	tr.t('nav.nope'),
	// @ts-expect-error {date} is required
	tr.t('common.asOf'),
	// @ts-expect-error count is a number
	tr.t('card.units', { count: '3' }),
	tr.t('common.search'),
	tr.t('card.units', { count: 3 }),
];

const KEYS = Object.keys(en) as (keyof typeof en)[];

describe('fallback', () => {
	it('TSD-001 a locale without a key shows the source text for that key only, and has() says it has none of its own', () => {
		const es_ = cat.translator('es');
		expect(es_.t('nav.home')).toBe('Inicio');
		expect(es_.t('nav.about')).toBe('About');
		expect(es_.has('nav.home')).toBe(true);
		expect(es_.has('nav.about')).toBe(false);
		// Every key renders in every locale; no placeholder is left when its value is given.
		fc.assert(
			fc.property(fc.constantFrom(...cat.all), fc.constantFrom(...KEYS), fc.string({ maxLength: 8 }), (l, k, v) => {
				const out = (cat.translator(l).t as (k: string, p?: object) => string)(k, {
					date: v,
					count: 2,
					search: v,
					home: v,
				});
				expect(out).not.toMatch(/\{(date|count|search|home)\}/);
			}),
			{ numRuns: 300 },
		);
		// A stray key in a locale catalogue is ignored.
		const stray = createCatalogue({
			source: en,
			sourceLocale: 'en',
			locales: LEWISTON_LOCALES,
			messages: { fr: { ...fr, 'nav.typo': 'x' } as never },
		});
		expect(Object.keys(stray.catalogues.fr)).not.toContain('nav.typo');
	});

	it('TSD-002 a fallback plural takes the source language’s rule, so French 0 shows English "0 units"', () => {
		const partial = cat.makeTranslator('fr', { 'nav.home': 'Accueil' });
		expect(partial.t('card.units', { count: 0 })).toBe('0 units');
		expect(partial.t('card.units', { count: 1 })).toBe('1 unit');
		// With its own text, French takes the French rule: 0 is singular.
		expect(cat.translator('fr').t('card.units', { count: 0 })).toBe('0 logement');
	});
});

describe('plurals', () => {
	it('TSD-003 plural messages choose the CLDR form for the count in each locale', () => {
		const u = (l: keyof typeof LEWISTON_LOCALES, count: number) => cat.translator(l).t('card.units', { count });
		expect([0, 1, 2, 1000].map((n) => u('en', n))).toEqual(['0 units', '1 unit', '2 units', '1,000 units']);
		expect([0, 1, 2].map((n) => u('fr', n))).toEqual(['0 logement', '1 logement', '2 logements']);
		// pt-PT: 0 takes the plural (pt-AO in ICU would not).
		expect([1, 0, 2].map((n) => u('pt', n))).toEqual(['1 habitação', '0 habitações', '2 habitações']);
		expect(u('ar', 0)).toBe('لا توجد وحدات سكنية');
		expect(u('ar', 1)).toBe('وحدة سكنية واحدة');
		expect(u('ar', 2)).toBe('وحدتان سكنيتان');
		expect(u('ar', 3)).toBe('⁨3⁩ وحدات سكنية');
		expect(u('ar', 11)).toBe('⁨11⁩ وحدة سكنية');
		// Without a count the other form shows, its placeholder left visible.
		expect((cat.translator('en').t as (k: string) => string)('card.units')).toBe('{count} units');
	});
});

describe('RTL and parts', () => {
	it('TSD-004 in an RTL locale each interpolated value is isolated with U+2068 and U+2069; LTR leaves it bare', () => {
		expect(cat.translator('ar').t('common.asOf', { date: '26 October 2026' })).toBe('بتاريخ ⁨26 October 2026⁩');
		expect(cat.translator('fr').t('common.asOf', { date: '26 octobre 2026' })).toBe('Au 26 octobre 2026');
		for (const l of cat.all) expect(cat.dirOf(l), l).toBe(l === 'ar' || l === 'ar-XB' ? 'rtl' : 'ltr');
		// The script ICU infers for each Intl tag agrees with dir.
		for (const l of cat.all)
			expect(new Intl.Locale(LEWISTON_LOCALES[l].intl).maximize().script === 'Arab', l).toBe(cat.dirOf(l) === 'rtl');
	});

	it('TSD-005 parts() leaves unfilled placeholders as slots, in the locale’s own word order', () => {
		expect(cat.translator('en').parts('error.whereNext')).toEqual([
			{ text: 'Try ' },
			{ slot: 'search' },
			{ text: ', or go back to the ' },
			{ slot: 'home' },
			{ text: '.' },
		]);
		expect(cat.translator('fr').parts('error.whereNext', { search: 'la recherche' })).toEqual([
			{ text: 'Essayez la recherche, ou revenez à l’' },
			{ slot: 'home' },
			{ text: '.' },
		]);
	});

	it('TSD-006 en-XA is at least 30% longer than en with placeholders intact, and ar-XB marks each word right to left', () => {
		expect(EXPANSION).toBeGreaterThanOrEqual(0.3);
		for (const k of KEYS) {
			const base = (cat.translator('en').t as (k: string, p?: object) => string)(k, { count: 5 });
			const xa = (cat.translator('en-XA').t as (k: string, p?: object) => string)(k, { count: 5 });
			expect(xa.length, k).toBeGreaterThanOrEqual(Math.floor(base.length * 1.3));
		}
		expect(cat.translator('en-XA').parts('common.asOf')).toContainEqual({ slot: 'date' });
		expect(cat.translator('ar-XB').t('nav.home')).toContain('‮');
		expect(cat.translator('ar-XB').dir).toBe('rtl');
	});
});
