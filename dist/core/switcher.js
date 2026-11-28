/** The switcher's items for the current locale: real languages only, each with its own link and mark. */
export function switcherItems(cat, current, options) {
    const englishOnly = cat.isEnglishOnly(options.path);
    return cat.switcher.map((l) => {
        const info = cat.locales[l];
        const mark = info.draft ? options.mark?.(l) : undefined;
        return {
            code: l,
            endonym: info.endonym,
            dir: info.dir,
            draft: info.draft,
            ...(mark ? { draftMark: mark.text, ...(mark.help ? { draftHelp: mark.help } : {}) } : {}),
            // An English-only page links every language to the source page, even when the caller builds links.
            href: options.href && !englishOnly ? options.href(l) : cat.localizePath(options.path, l),
            englishOnly,
            current: l === current,
        };
    });
}
