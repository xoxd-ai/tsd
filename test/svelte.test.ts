import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { createCatalogue, LEWISTON_LOCALES, switcherItems } from '../src/index.ts';
import Bdi from '../src/svelte/Bdi.svelte';
import LocaleSwitcher from '../src/svelte/LocaleSwitcher.svelte';
import { en, fr } from './fixtures/messages.ts';

const cat = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, messages: { fr } });
const strip = (html: string) => html.replace(/<!--[^]*?-->/g, '');
const items = switcherItems(cat, 'ar', {
	path: '/ar/about',
	mark: (l) => (l === 'ar' ? { text: 'مسودة', help: 'ترجمة آلية' } : { text: 'draft' }),
});

describe('components', () => {
	it('TSD-050 LocaleSwitcher in link mode lists each real language in its own name and direction, linking its page', () => {
		const html = strip(render(LocaleSwitcher, { props: { items, label: 'اللغة' } }).body);
		expect(html).toContain('data-tsd-switcher');
		for (const i of items) {
			expect(html).toContain(`href="${i.href}"`);
			expect(html).toContain(`hreflang="${i.code}"`);
		}
		expect(html).toContain('<bdi lang="ar" dir="rtl" data-tsd-language="">');
		expect(html).toContain('<span data-tsd-mark="" title="ترجمة آلية">مسودة</span>');
		expect(html.match(/aria-current="true"/g)).toHaveLength(1);
		expect(html).not.toContain('en-XA');
		expect(html).not.toContain('<form');
		// English is the source: no draft mark.
		expect(html).toMatch(/<bdi lang="en" dir="ltr" data-tsd-language="">\s*English\s*<\/bdi>/);
	});

	it('TSD-051 LocaleSwitcher in form mode posts each code and the return path, so it works without JavaScript', () => {
		const html = strip(
			render(LocaleSwitcher, { props: { items, label: 'Language', mode: 'form', action: '/lang', back: '/about' } })
				.body,
		);
		expect(html).toContain('<form method="POST" action="/lang" data-tsd-list="">');
		expect(html).toContain('<input type="hidden" name="back" value="/about"/>');
		for (const l of cat.switcher) expect(html).toContain(`name="lang" value="${l}"`);
	});

	it('TSD-052 Bdi isolates a data value and passes attributes through', () => {
		const children = createRawSnippet(() => ({ render: () => '<span>195-000-253</span>' }));
		const html = strip(render(Bdi, { props: { dir: 'ltr', children } }).body);
		expect(html).toBe('<bdi dir="ltr"><span>195-000-253</span></bdi>');
	});
});
