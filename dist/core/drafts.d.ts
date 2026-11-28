import type { Message } from './types.ts';
/**
 * A locale's machine drafts, as `tsd draft` writes them to `<drafts>/<locale>.json`.
 * Each entry keeps the source text it was drafted from, so a draft whose source
 * has since changed is stale: the catalogue stops showing it and `tsd draft`
 * drafts it again. A reviewer promotes a draft by moving its text into the
 * locale's catalogue and listing the key as reviewed.
 */
export interface DraftFile {
    readonly tsd: 'drafts/1';
    readonly locale: string;
    readonly entries: Readonly<Record<string, DraftEntry>>;
}
export interface DraftEntry {
    readonly state: 'draft';
    readonly text: Message;
    /** The source text this draft translates. */
    readonly source: Message;
    /** The provider that wrote it, such as `translate-refine` or `file`. */
    readonly provider: string;
    /** When it was written, as an ISO instant. */
    readonly at: string;
}
/** The placeholder names in a text. */
export declare const placeholders: (s: string) => Set<string>;
/** Each text of a message: the string, or every plural form. */
export declare const forms: (m: Message) => string[];
/** True when two messages have the same text in every form. */
export declare function sameMessage(a: Message, b: Message): boolean;
export declare const isDraftFile: (x: unknown) => x is DraftFile;
