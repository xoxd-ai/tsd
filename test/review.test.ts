import { describe, expect, it } from 'vitest';
import { createCatalogue, LEWISTON_LOCALES, type DraftFile } from '../src/index.ts';
import { en, es, fr } from './fixtures/messages.ts';

const soDrafts: DraftFile = {
	tsd: 'drafts/1',
	locale: 'so',
	entries: {
		'nav.home': { state: 'draft', text: 'Bogga hore', source: 'Home', provider: 'file', at: '2026-11-26T00:00:00Z' },
		// Drafted from an older English text: stale, so the English shows.
		'nav.about': { state: 'draft', text: 'Ku saabsan', source: 'About us', provider: 'file', at: '2026-11-01T00:00:00Z' },
		'card.units': {
			state: 'draft',
			text: { one: '{count} guri', other: '{count} guri' },
			source: { one: '{count} unit', other: '{count} units' },
			provider: 'file',
			at: '2026-11-26T00:00:00Z',
		},
	},
};

const cat = createCatalogue({
	source: en,
	sourceLocale: 'en',
	locales: LEWISTON_LOCALES,
	messages: { fr, es, so: { 'common.search': 'Raadi' } },
	drafts: { so: soDrafts, fr: { tsd: 'drafts/1', entries: { 'nav.home': { state: 'draft', text: 'Maison', source: 'Home' } } } },
	reviewed: { fr: ['nav.home', 'common.asOf'], es: 'all' },
});

describe('review state', () => {
	it('TSD-010 each string carries source, reviewed, draft or fallback, and entry() names the language of its words', () => {
		expect(cat.translator('en').state('nav.home')).toBe('source');
		expect(cat.translator('fr').state('nav.home')).toBe('reviewed');
		expect(cat.translator('fr').state('card.units')).toBe('draft');
		expect(cat.translator('fr').state('nav.about')).toBe('fallback');
		expect(cat.translator('es').state('nav.home')).toBe('reviewed');
		expect(cat.translator('so').state('nav.home')).toBe('draft');
		expect(cat.translator('so').state('common.search')).toBe('draft');
		expect(cat.translator('en-XA').state('nav.home')).toBe('draft');
		expect(cat.translator('so').entry('nav.home')).toEqual({ text: 'Bogga hore', state: 'draft', lang: 'so' });
		expect(cat.translator('so').entry('draft.label')).toEqual({
			text: 'machine draft, review pending',
			state: 'fallback',
			lang: 'en',
		});
		expect(cat.translator('fr').entry('common.asOf', { date: '26 novembre 2026' })).toEqual({
			text: 'Au 26 novembre 2026',
			state: 'reviewed',
			lang: 'fr',
		});
	});

	it('TSD-011 a catalogue text wins over a draft; a stale draft is not shown; a plural draft picks its form', () => {
		expect(cat.translator('fr').t('nav.home')).toBe('Accueil');
		expect(cat.translator('so').t('nav.about')).toBe('About');
		expect(cat.translator('so').has('nav.about')).toBe(false);
		expect(cat.translator('so').t('card.units', { count: 4 })).toBe('4 guri');
		expect(cat.gaps('so').map((g) => [g.key, g.reason])).toEqual([
			['nav.about', 'stale'],
			['common.asOf', 'missing'],
			['error.whereNext', 'missing'],
			['draft.label', 'missing'],
		]);
		expect(cat.gaps('en')).toEqual([]);
		expect(cat.gaps('en-XA')).toEqual([]);
	});

	it('TSD-012 coverage counts each state, and the i18n view follows the locale getter', () => {
		expect(cat.coverage('so')).toEqual({ source: 0, reviewed: 0, draft: 3, fallback: 4 });
		expect(cat.coverage('es')).toEqual({ source: 0, reviewed: 1, draft: 0, fallback: 6 });
		expect(cat.coverage('en')).toEqual({ source: 7, reviewed: 0, draft: 0, fallback: 0 });
		let l: 'so' | 'fr' = 'so';
		const i18n = cat.i18nOf(() => l);
		expect(i18n.state('nav.home')).toBe('draft');
		expect(i18n.fmt.date('2026-10-21')).toBe('Oktoobar 21, 2026');
		l = 'fr';
		expect(i18n.state('nav.home')).toBe('reviewed');
		expect(i18n.draft).toBe(true);
		expect(i18n.info.endonym).toBe('Français');
		expect(i18n.fmt.date('2026-10-21')).toBe('21 octobre 2026');
	});
});
