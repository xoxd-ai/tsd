import type { Message } from './types.ts';

/**
 * Pseudolocales generated from the source catalogue. `accented` accents every
 * letter and pads each message by about 35% to expose truncation and
 * overflow. `mirrored` forces each word right to left under dir="rtl" as an
 * RTL smoke test. Placeholders such as {date} are never altered.
 */

const PLACEHOLDER = /(\{[A-Za-z][A-Za-z0-9]*\})/;

const ACCENTS: Readonly<Record<string, string>> = Object.fromEntries(
	[...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c, i) => [
		c,
		[...'áƀçðéƒğĥîĵķļɱñöþǫŕšţûṽŵẋýžÅƁÇÐÉƑĞĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ'][i]!,
	]),
);

/** Applies `f` to the literal text of a message, leaving placeholders intact. */
const literals = (s: string, f: (text: string) => string): string =>
	s
		.split(PLACEHOLDER)
		.map((seg, i) => (i % 2 === 1 ? seg : f(seg)))
		.join('');

const literalLength = (s: string): number =>
	s.split(PLACEHOLDER).reduce((n, seg, i) => n + (i % 2 ? 0 : seg.length), 0);

/** The share by which `accented` lengthens each message. */
export const EXPANSION = 0.35;

export function accented(s: string): string {
	const body = literals(s, (t) => [...t].map((c) => ACCENTS[c] ?? c).join(''));
	const pad = '~'.repeat(Math.ceil(literalLength(s) * EXPANSION));
	return `[${body}${pad}]`;
}

const RLM = '‏';
const RLO = '‮';
const PDF = '‬';

export function mirrored(s: string): string {
	return RLM + literals(s, (t) => t.replace(/\S+/g, (w) => RLO + w + PDF));
}

export const mapMessage = (m: Message, f: (s: string) => string): Message =>
	typeof m === 'string'
		? f(m)
		: (Object.fromEntries(Object.entries(m).map(([k, v]) => [k, f(v as string)])) as unknown as Message);

export function pseudoCatalogue<K extends string>(
	source: Readonly<Record<K, Message>>,
	f: (s: string) => string,
): Record<K, Message> {
	return Object.fromEntries(Object.entries<Message>(source).map(([k, m]) => [k, mapMessage(m, f)])) as Record<
		K,
		Message
	>;
}
