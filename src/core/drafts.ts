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

const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

/** The placeholder names in a text. */
export const placeholders = (s: string): Set<string> => new Set([...s.matchAll(PLACEHOLDER)].map((m) => m[1]!));

/** Each text of a message: the string, or every plural form. */
export const forms = (m: Message): string[] => (typeof m === 'string' ? [m] : Object.values(m));

/** True when two messages have the same text in every form. */
export function sameMessage(a: Message, b: Message): boolean {
	if (typeof a === 'string' || typeof b === 'string') return a === b;
	const ra: Record<string, string | undefined> = { ...a };
	const rb: Record<string, string | undefined> = { ...b };
	const ka = Object.keys(ra).sort();
	const kb = Object.keys(rb).sort();
	return ka.length === kb.length && ka.every((k, i) => k === kb[i] && ra[k] === rb[k]);
}

export const isDraftFile = (x: unknown): x is DraftFile =>
	typeof x === 'object' &&
	x !== null &&
	(x as { tsd?: unknown }).tsd === 'drafts/1' &&
	typeof (x as { entries?: unknown }).entries === 'object';
