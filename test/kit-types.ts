/**
 * Compile-time witnesses, checked by //:typecheck: the Kit helpers are
 * assignable to Kit 3's own types although they never import Kit.
 */
import type { Handle } from '@sveltejs/kit/hooks';
import { defineParams } from '@sveltejs/kit/params';
import { createCatalogue, LEWISTON_LOCALES } from '../src/index.ts';
import { localeEntries, localeHandle, localeMatcher } from '../src/kit/index.ts';
import { en } from './fixtures/messages.ts';

const cat = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES });
export const handle: Handle = localeHandle(cat);
// Kit 3 matchers are defined with defineParams; a function returning the value or undefined is one.
export const params = () => defineParams({ lang: localeMatcher(cat) });
export const entries: () => { lang: string }[] = () => localeEntries(cat);
