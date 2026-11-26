<!--
	Wraps a data value (an address, an account id, a source or organization
	name) so its own direction cannot reorder the translated text around it.
	Data values are never translated. Usage: <Bdi>{card.mapLot}</Bdi>
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	let { children, ...rest }: HTMLAttributes<HTMLElement> & { children?: Snippet } = $props();
</script>

<bdi {...rest}>{@render children?.()}</bdi>
