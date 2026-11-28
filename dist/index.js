/**
 * TSd v1: a typed compile-time translation catalogue. See README.md.
 *
 *   const cat = createCatalogue({ source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES, messages: { so, fr } });
 *   cat.translator('so').t('home.title')            // Somali text, or English per key
 *   cat.translator('so').state('home.title')        // 'reviewed' | 'draft' | 'fallback'
 *   cat.resolveLocale({ path: '/so/about', cookie, query })
 */
export { createCatalogue, HTML_OPEN, parseAcceptLanguage, } from "./core/catalogue.js";
export { forms, isDraftFile, placeholders, sameMessage, } from "./core/drafts.js";
export { DAY_FORMS, DAY_STYLE_OPTIONS, formatter, writeDay, } from "./core/format.js";
export { LEWISTON_LOCALES } from "./core/locales.js";
export { accented, EXPANSION, mapMessage, mirrored, pseudoCatalogue } from "./core/pseudo.js";
export { switcherItems } from "./core/switcher.js";
