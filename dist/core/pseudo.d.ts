import type { Message } from './types.ts';
/** The share by which `accented` lengthens each message. */
export declare const EXPANSION = 0.35;
export declare function accented(s: string): string;
export declare function mirrored(s: string): string;
export declare const mapMessage: (m: Message, f: (s: string) => string) => Message;
export declare function pseudoCatalogue<K extends string>(source: Readonly<Record<K, Message>>, f: (s: string) => string): Record<K, Message>;
