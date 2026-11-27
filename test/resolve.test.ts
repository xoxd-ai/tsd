import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createCatalogue, HTML_OPEN, LEWISTON_LOCALES, switcherItems } from '../src/index.ts';
import { localeEntries, localeHandle, localeMatcher } from '../src/kit/index.ts';
import { en, fr } from './fixtures/messages.ts';

const cat = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, messages: { fr } });
const REAL = ['en', 'so', 'fr', 'pt', 'ar', 'es'];
const TAGS = ['en', 'so', 'so-SO', 'fr-CD', 'pt-AO', 'ar', 'es-US', 'ln', 'sw', 'en-XA', 'ar-XB', '*', 'zz'];
const opt = (a: fc.Arbitrary<string>) => fc.option(a, { nil: null });
const tag = fc.oneof(fc.constantFrom(...TAGS), fc.string({ maxLength: 10 }));
const pathOf = fc.oneof(
	fc.constantFrom('/', '/about', '/so', '/so/about', '/AR/x', '/en-XA/about', '/zz/about', '/fr?x=1#h'),
	fc.string({ maxLength: 12 }).map((s) => `/${s}`),
);

describe('resolution order', () => {
	it('TSD-020 the default order is URL prefix, then ?lang=, then cookie, then the source locale', () => {
		expect(cat.order).toEqual(['path', 'query', 'cookie']);
		expect(cat.resolveLocale({ path: '/so/about', cookie: 'fr', query: 'ar' })).toBe('so');
		// An explicit ?lang= wins over a remembered choice, as PHR-I18N-002 has it.
		expect(cat.resolveLocale({ path: '/about', cookie: 'fr', query: 'ar' })).toBe('ar');
		expect(cat.resolveLocale({ path: '/about', cookie: 'fr', query: 'xx' })).toBe('fr');
		expect(cat.resolveLocale({ path: '/about' })).toBe('en');
		expect(cat.resolveLocale({})).toBe('en');
		// Accept-Language is read only when the order names it.
		expect(cat.resolveLocale({ acceptLanguage: 'so' })).toBe('en');
		expect(cat.resolveLocale({ acceptLanguage: 'so' }, ['accept'])).toBe('so');
		// Property: the first signal in the order that names an offered locale wins.
		fc.assert(
			fc.property(opt(pathOf), opt(tag), opt(tag), (path, cookie, query) => {
				const got = cat.resolveLocale({ path, cookie, query });
				const want = cat.fromPath(path) ?? cat.fromQuery(query) ?? cat.fromCookie(cookie) ?? 'en';
				expect(got).toBe(want);
				expect(cat.all).toContain(got);
			}),
			{ numRuns: 1000 },
		);
	});

	it('TSD-021 a custom order is honoured, as PHR reads ?lang=, then cookie, then Accept-Language', () => {
		const phr = createCatalogue({
			source: en,
			sourceLocale: 'en',
			locales: LEWISTON_LOCALES,
			order: ['query', 'cookie', 'accept'],
			cookie: 'phr_lang',
		});
		expect(phr.resolveLocale({ query: 'fr-CD', cookie: 'es' })).toBe('fr');
		expect(phr.resolveLocale({ query: 'ln', cookie: 'es', acceptLanguage: 'so' })).toBe('es');
		expect(phr.resolveLocale({ acceptLanguage: 'ln-CD, fr;q=0.8, en;q=0.5' })).toBe('fr');
		expect(phr.resolveLocale({ acceptLanguage: 'en-US;q=0.4, so;q=0.9' })).toBe('so');
		expect(phr.resolveLocale({ acceptLanguage: 'ar;q=0, es' })).toBe('es');
		// Without 'path' in the order, a switcher choice keeps the path as it is.
		expect(phr.chooseLanguage('so', '/map?lang=ar')).toEqual({ locale: 'so', location: '/map' });
	});

	it('TSD-022 pseudolocales are reachable only through ?lang=: no prefix or cookie yields one, and the switcher omits them', () => {
		fc.assert(
			fc.property(opt(pathOf), opt(tag), (path, cookie) => {
				expect(LEWISTON_LOCALES[cat.resolveLocale({ path, cookie })].pseudo).toBe(false);
			}),
			{ numRuns: 1000 },
		);
		expect(cat.resolveLocale({ query: 'en-xa' })).toBe('en-XA');
		// A remembered language does not hide a pseudolocale asked for by ?lang=.
		expect(cat.resolveLocale({ path: '/about', cookie: 'fr', query: 'ar-XB' })).toBe('ar-XB');
		expect(cat.resolveLocale({ path: '/en-XA/about' })).toBe('en');
		expect(cat.switcher).toEqual(REAL);
		expect(cat.chooseLanguage('ar-XB', '/')).toBeNull();
	});
});

describe('paths', () => {
	it('TSD-023 a prefix splits off and round-trips; the source locale has none by default', () => {
		expect(cat.splitPath('/so/about')).toEqual({ locale: 'so', path: '/about' });
		expect(cat.splitPath('/so')).toEqual({ locale: 'so', path: '/' });
		expect(cat.splitPath('/sox/about')).toEqual({ locale: null, path: '/sox/about' });
		expect(cat.localizePath('/so/about?x=1#h', 'ar')).toBe('/ar/about?x=1#h');
		expect(cat.localizePath('/so/about', 'en')).toBe('/about');
		expect(cat.localizePath('/', 'fr')).toBe('/fr');
		expect(cat.entries(['/', '/about'])).toEqual([
			'/',
			'/so',
			'/fr',
			'/pt',
			'/ar',
			'/es',
			'/about',
			'/so/about',
			'/fr/about',
			'/pt/about',
			'/ar/about',
			'/es/about',
		]);
		fc.assert(
			fc.property(pathOf, fc.constantFrom(...cat.switcher), (p, l) => {
				// A page whose own first segment is a locale code ('/fr/so') is ambiguous without a prefix.
				fc.pre(cat.splitPath(cat.splitPath(p).path).locale === null);
				const out = cat.localizePath(p, l);
				expect(cat.fromPath(out) ?? 'en').toBe(l);
				expect(cat.localizePath(out, 'en')).toBe(cat.splitPath(p).path);
			}),
			{ numRuns: 500 },
		);
		const pre = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, prefixSource: true });
		expect(pre.localizePath('/about', 'en')).toBe('/en/about');
		// With prefixes, the switcher's choice goes to that locale's version of the page.
		expect(cat.chooseLanguage('so', '/fr/about?lang=ar')).toEqual({ locale: 'so', location: '/so/about' });
	});

	it('TSD-024 the switcher returns only to a same-origin path, without ?lang=, whatever it is sent', () => {
		const base = 'http://tsd.invalid';
		const back = fc.oneof(
			fc.string({ maxLength: 30 }),
			fc.constantFrom('/', '/map?lang=so', '//evil.example', '/.//evil.example', '/\\evil.example', 'https://x.example'),
			fc.string({ maxLength: 20 }).map((s) => `/${s}`),
		);
		fc.assert(
			fc.property(back, (b) => {
				const p = cat.returnPath(b);
				expect(p.startsWith('/')).toBe(true);
				expect(/^\/[/\\]/.test(p)).toBe(false);
				const u = new URL(p, base);
				expect(u.origin).toBe(base);
				expect(u.searchParams.has('lang')).toBe(false);
			}),
			{ numRuns: 1000 },
		);
		expect(cat.returnPath('/.//evil.example')).toBe('/');
	});

	it('TSD-025 switcher items link each real language to its version of the page, with its draft mark in its own words', () => {
		const items = switcherItems(cat, 'fr', {
			path: '/fr/about',
			mark: (l) => (l === 'fr' ? { text: 'brouillon', help: 'Traduction automatique' } : { text: 'draft' }),
		});
		expect(items.map((i) => i.href)).toEqual(['/about', '/so/about', '/fr/about', '/pt/about', '/ar/about', '/es/about']);
		expect(items.find((i) => i.current)?.code).toBe('fr');
		expect(items[0]).not.toHaveProperty('draftMark');
		expect(items[2]).toMatchObject({ draftMark: 'brouillon', draftHelp: 'Traduction automatique', draft: true });
		expect(items[4]).toMatchObject({ dir: 'rtl', endonym: 'العربية' });
		expect(items.every((i) => !i.englishOnly)).toBe(true);
	});

	it('TSD-028 an English-only path stays English, linked: one prerender entry, every switcher item links the English page', () => {
		const only = createCatalogue({
			source: en,
			sourceLocale: 'en',
			locales: LEWISTON_LOCALES,
			englishOnly: (p) => p === '/terms' || p.startsWith('/people/'),
		});
		expect(only.isEnglishOnly('/terms')).toBe(true);
		expect(only.isEnglishOnly('/so/terms?x=1#h')).toBe(true);
		expect(only.isEnglishOnly('/people/jess')).toBe(true);
		expect(only.isEnglishOnly('/about')).toBe(false);
		expect(only.isEnglishOnly('/terms/x')).toBe(false);
		expect(cat.isEnglishOnly('/terms')).toBe(false);
		for (const l of only.switcher) expect(only.localizePath('/so/terms?x=1#h', l)).toBe('/terms?x=1#h');
		expect(only.localizePath('/about', 'so')).toBe('/so/about');
		expect(only.entries(['/', '/terms', '/people/jess'])).toEqual(['/', '/so', '/fr', '/pt', '/ar', '/es', '/terms', '/people/jess']);
		const items = switcherItems(only, 'so', { path: '/so/terms', href: (l) => `/${l}/terms` });
		expect(items.map((i) => i.href)).toEqual(Array(6).fill('/terms'));
		expect(items.every((i) => i.englishOnly)).toBe(true);
		expect(items.find((i) => i.current)?.code).toBe('so');
		// The switcher still remembers the choice; the page it returns to is the English one.
		expect(only.chooseLanguage('ar', '/terms')).toEqual({ locale: 'ar', location: '/terms' });
		const pre = createCatalogue({
			source: en,
			sourceLocale: 'en',
			locales: LEWISTON_LOCALES,
			prefixSource: true,
			englishOnly: (p) => p === '/terms',
		});
		expect(pre.entries(['/terms'])).toEqual(['/en/terms']);
		// Property: an English-only path has one version, the source locale's, whatever the locale asked for.
		fc.assert(
			fc.property(pathOf, fc.constantFrom(...cat.switcher), (p, l) => {
				const rest = only.splitPath(p).path;
				if (only.isEnglishOnly(p)) expect(only.localizePath(p, l)).toBe(rest);
				else expect(only.localizePath(p, l)).toBe(cat.localizePath(p, l));
			}),
			{ numRuns: 500 },
		);
	});
});

describe('html element and Kit', () => {
	it('TSD-026 lang and dir fill only the html element', () => {
		for (const l of cat.all) {
			const html = cat.fillHtml(`<!doctype html>\n${HTML_OPEN} data-theme="x">`, l);
			expect(html).toContain(`<html lang="${l}" dir="${cat.dirOf(l)}" data-theme="x">`);
			expect(cat.htmlAttrs(l)).toEqual({ lang: l, dir: cat.dirOf(l) });
		}
		expect(cat.fillHtml('<p>%lang% %dir%</p>', 'ar')).toBe('<p>%lang% %dir%</p>');
	});

	it('TSD-027 localeHandle resolves in order, sets locals.locale and fills the html element; prerendering cannot break it', async () => {
		const handle = localeHandle(cat);
		const run = async (url: string, cookie?: string, prerendering = false) => {
			const u = new URL(url);
			const event = {
				url: prerendering
					? new Proxy(u, {
							get: (t, k) => {
								if (k === 'searchParams') throw new Error('Cannot access url.searchParams on a prerendered page');
								const v = Reflect.get(t, k);
								return typeof v === 'function' ? v.bind(t) : v;
							},
						})
					: u,
				request: new Request(url),
				cookies: { get: (n: string) => (n === 'tsd_lang' ? cookie : undefined) },
				locals: {} as { locale?: string },
			};
			let html = '';
			await handle({
				event,
				resolve: async (_e, opts) => {
					html = (await opts?.transformPageChunk?.({ html: `${HTML_OPEN}>`, done: true })) ?? '';
					return new Response(html);
				},
			});
			return { locale: event.locals.locale, html };
		};
		expect(await run('https://x.example/ar/about', 'fr')).toEqual({
			locale: 'ar',
			html: '<html lang="ar" dir="rtl">',
		});
		expect((await run('https://x.example/about?lang=so', 'fr')).locale).toBe('so');
		expect((await run('https://x.example/about?lang=so')).locale).toBe('so');
		expect((await run('https://x.example/about?lang=so', undefined, true)).locale).toBe('en');
		const match = localeMatcher(cat);
		expect(['so', 'ar', 'en', 'en-XA', 'SO', 'zz'].map(match)).toEqual(['so', 'ar', undefined, undefined, undefined, undefined]);
		expect(localeEntries(cat)).toEqual([{ lang: 'so' }, { lang: 'fr' }, { lang: 'pt' }, { lang: 'ar' }, { lang: 'es' }]);
		// An English-only page keeps lang="en" whatever the prefix, cookie or ?lang= says.
		const only = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, englishOnly: (p) => p === '/terms' });
		const onlyHandle = localeHandle(only);
		const ev = { url: new URL('https://x.example/ar/terms?lang=so'), request: new Request('https://x.example/ar/terms'), cookies: { get: () => 'fr' }, locals: {} as { locale?: string } };
		let got = '';
		await onlyHandle({
			event: ev,
			resolve: async (_e, opts) => {
				got = (await opts?.transformPageChunk?.({ html: `${HTML_OPEN}>`, done: true })) ?? '';
				return new Response(got);
			},
		});
		expect(ev.locals.locale).toBe('en');
		expect(got).toBe('<html lang="en" dir="ltr">');
	});
});
