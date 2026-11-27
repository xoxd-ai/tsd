<!--
	A language chip: the current language in its own name, opening the list of
	languages, each in its own name. A draft language (machine written or not
	yet reviewed by a native speaker) carries a small mark worded in that
	language, in the chip and in the list.

	mode="link" (default) gives each language a link to its version of the
	page, which suits a prerendered site with /so/... prefixes. mode="form"
	posts `name`=<code> and `back`=<path> to `action`, which a server route
	turns into a cookie and a redirect, so it works without JavaScript.

	On a page the catalogue keeps English only, every link goes to the
	English page and carries data-tsd-english-only and no hreflang.

	Build `items` with switcherItems(cat, locale, { path, mark }). Style it
	through `class` and the data-tsd-* attributes; it ships no CSS.
-->
<script lang="ts">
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

	let {
		items,
		label,
		mode = 'link',
		action = '/lang',
		back = '/',
		name = 'lang',
		class: className = '',
	}: {
		items: readonly Item[];
		/** The chip's accessible name, such as "Language", in the current language. */
		label: string;
		mode?: 'link' | 'form';
		action?: string;
		back?: string;
		name?: string;
		class?: string;
	} = $props();

	let details = $state<HTMLDetailsElement | undefined>();
	let summary = $state<HTMLElement | undefined>();
	const current = $derived(items.find((i) => i.current) ?? items[0]);

	// Escape and a click outside close the list; Escape returns focus to the chip.
	$effect(() => {
		const onKey = (ev: KeyboardEvent) => {
			if (ev.key !== 'Escape' || !details?.open) return;
			details.open = false;
			summary?.focus();
		};
		const onPointer = (ev: PointerEvent) => {
			if (details?.open && !details.contains(ev.target as Node)) details.open = false;
		};
		document.addEventListener('keydown', onKey);
		document.addEventListener('pointerdown', onPointer);
		return () => {
			document.removeEventListener('keydown', onKey);
			document.removeEventListener('pointerdown', onPointer);
		};
	});
</script>

{#snippet name_(item: Item)}
	<!-- A language's name and mark are in that language, so they keep its direction. -->
	<bdi lang={item.code} dir={item.dir} data-tsd-language>
		{item.endonym}
		{#if item.draft && item.draftMark}<span data-tsd-mark title={item.draftHelp}>{item.draftMark}</span>{/if}
	</bdi>
{/snippet}

<details class={className} bind:this={details} data-tsd-switcher>
	<summary bind:this={summary} data-tsd-chip>
		<span data-tsd-label>{label}</span>
		{#if current}{@render name_(current)}{/if}
	</summary>
	{#if mode === 'form'}
		<form method="POST" {action} data-tsd-list>
			<input type="hidden" name="back" value={back} />
			<ul>
				{#each items as item (item.code)}
					<li>
						<button type="submit" {name} value={item.code} aria-current={item.current ? 'true' : undefined}>
							{@render name_(item)}
						</button>
					</li>
				{/each}
			</ul>
		</form>
	{:else}
		<ul data-tsd-list>
			{#each items as item (item.code)}
				<li>
					<a
						href={item.href}
						hreflang={item.englishOnly ? undefined : item.code}
						aria-current={item.current ? 'true' : undefined}
						data-tsd-english-only={item.englishOnly ? '' : undefined}
					>
						{@render name_(item)}
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</details>
