const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;
/** The placeholder names in a text. */
export const placeholders = (s) => new Set([...s.matchAll(PLACEHOLDER)].map((m) => m[1]));
/** Each text of a message: the string, or every plural form. */
export const forms = (m) => (typeof m === 'string' ? [m] : Object.values(m));
/** True when two messages have the same text in every form. */
export function sameMessage(a, b) {
    if (typeof a === 'string' || typeof b === 'string')
        return a === b;
    const ra = { ...a };
    const rb = { ...b };
    const ka = Object.keys(ra).sort();
    const kb = Object.keys(rb).sort();
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && ra[k] === rb[k]);
}
export const isDraftFile = (x) => typeof x === 'object' &&
    x !== null &&
    x.tsd === 'drafts/1' &&
    typeof x.entries === 'object';
