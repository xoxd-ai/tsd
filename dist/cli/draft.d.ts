import type { LocaleInfo, Message, SourceCatalogue } from '../core/types.ts';
import { type GlossaryTerm } from './providers.ts';
/**
 * The default export of a `tsd.config.{ts,mjs,js}`. It names the same
 * catalogue the app builds, plus the folder where drafts live.
 *
 *   import { en } from './src/lib/i18n/messages/en.ts';
 *   export default { source: en, sourceLocale: 'en', locales: LEWISTON_LOCALES,
 *     messages: { so, fr }, reviewed: { fr: ['nav.main'] }, drafts: './src/lib/i18n/drafts' };
 */
export interface TsdConfig {
    readonly source: SourceCatalogue;
    readonly sourceLocale: string;
    readonly locales: Readonly<Record<string, LocaleInfo>>;
    readonly messages?: Readonly<Record<string, Readonly<Record<string, Message | undefined>>>>;
    readonly reviewed?: Readonly<Record<string, 'all' | readonly string[]>>;
    /** The drafts folder, relative to the config file. */
    readonly drafts: string;
    /** Terms translate-refine must keep, per target locale. */
    readonly glossary?: Readonly<Record<string, readonly GlossaryTerm[]>>;
}
export declare const defineConfig: (c: TsdConfig) => TsdConfig;
export interface DraftIO {
    readonly cwd: string;
    readonly env: Readonly<Record<string, string | undefined>>;
    readonly stdout: (s: string) => void;
    readonly stderr: (s: string) => void;
    readonly fetch?: typeof fetch;
    /** The instant written into new entries. */
    readonly now?: () => Date;
    /** How often translate-refine polls a pending request. */
    readonly pollMs?: number;
}
export declare const ENDPOINT_ENV = "TSD_TRANSLATE_URL";
/** A bearer for the models switch in front of translate-refine, read from the environment only. */
export declare const BEARER_ENV = "TSD_TRANSLATE_BEARER";
/** Runs `tsd draft`. Returns the exit code. */
export declare function runDraft(argv: readonly string[], io: DraftIO): Promise<number>;
