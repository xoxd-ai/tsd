type Item = {
    readonly code: string;
    readonly endonym: string;
    readonly dir: 'ltr' | 'rtl';
    readonly draft: boolean;
    readonly draftMark?: string;
    readonly draftHelp?: string;
    readonly href: string;
    readonly englishOnly?: boolean;
    readonly current: boolean;
};
type $$ComponentProps = {
    items: readonly Item[];
    /** The chip's accessible name, such as "Language", in the current language. */
    label: string;
    mode?: 'link' | 'form';
    action?: string;
    back?: string;
    name?: string;
    class?: string;
};
declare const LocaleSwitcher: import("svelte").Component<$$ComponentProps, {}, "">;
type LocaleSwitcher = ReturnType<typeof LocaleSwitcher>;
export default LocaleSwitcher;
