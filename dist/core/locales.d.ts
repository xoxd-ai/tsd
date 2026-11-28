/**
 * The six Lewiston and Auburn languages and two pseudolocales, as PHR's
 * catalogue defines them. Every non-English locale is a draft until a native
 * speaker reviews it.
 *
 * Arabic keeps Western digits (`ar-u-nu-latn`) so formatted numbers match the
 * map-lots, account ids and addresses shown beside them. Portuguese uses
 * pt-PT because ICU gives pt-AO the Brazilian plural rule (0 is singular),
 * while Angolan and European usage give 0 the plural.
 */
export declare const LEWISTON_LOCALES: {
    readonly en: {
        readonly endonym: "English";
        readonly dir: "ltr";
        readonly draft: false;
        readonly pseudo: false;
        readonly intl: "en-US";
    };
    readonly so: {
        readonly endonym: "Soomaali";
        readonly dir: "ltr";
        readonly draft: true;
        readonly pseudo: false;
        readonly intl: "so";
    };
    readonly fr: {
        readonly endonym: "Français";
        readonly dir: "ltr";
        readonly draft: true;
        readonly pseudo: false;
        readonly intl: "fr";
    };
    readonly pt: {
        readonly endonym: "Português";
        readonly dir: "ltr";
        readonly draft: true;
        readonly pseudo: false;
        readonly intl: "pt-PT";
    };
    readonly ar: {
        readonly endonym: "العربية";
        readonly dir: "rtl";
        readonly draft: true;
        readonly pseudo: false;
        readonly intl: "ar-u-nu-latn";
    };
    readonly es: {
        readonly endonym: "Español";
        readonly dir: "ltr";
        readonly draft: true;
        readonly pseudo: false;
        readonly intl: "es-US";
    };
    readonly 'en-XA': {
        readonly endonym: "[Ëñğļîšĥ]";
        readonly dir: "ltr";
        readonly draft: true;
        readonly pseudo: true;
        readonly intl: "en-US";
    };
    readonly 'ar-XB': {
        readonly endonym: "ar-XB";
        readonly dir: "rtl";
        readonly draft: true;
        readonly pseudo: true;
        readonly intl: "ar-u-nu-latn";
    };
};
export type LewistonLocale = keyof typeof LEWISTON_LOCALES;
