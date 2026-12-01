/**
 * TSd core: the typed catalogue, with no import outside this folder. A server
 * or a worker imports it as `@tinyland/tsd/core`. test/core-graph.test.ts
 * resolves every import reachable from here and fails if one leaves src/core.
 *
 *   const cat = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, messages: { so, fr } });
 *   cat.translator('so').t('home.title')            // Somali text, or English per key
 *   cat.translator('so').parts('home.count', { count: 2 })  // the plural form, as text and value parts
 *   cat.translator('so').state('home.title')        // 'reviewed' | 'draft' | 'fallback'
 *   cat.resolveLocale({ path: '/so/about', cookie, query })
 */
export { createCatalogue, HTML_OPEN, parseAcceptLanguage, } from "./catalogue.js";
export { forms, isDraftFile, placeholders, sameMessage, } from "./drafts.js";
export { DAY_FORMS, DAY_STYLE_OPTIONS, formatter, writeDay, } from "./format.js";
export { LEWISTON_LOCALES } from "./locales.js";
export { accented, EXPANSION, mapMessage, mirrored, pseudoCatalogue } from "./pseudo.js";
export { switcherItems } from "./switcher.js";
