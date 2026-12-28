<script lang="ts">
	import type { SolidIconProps } from "../types";

	let { class: className = "", size = 22, title }: SolidIconProps = $props();
</script>

<svg
	xmlns="http://www.w3.org/2000/svg"
	width={size}
	height={size}
	viewBox="10.6 7.2 50 50"
	fill="none"
	class={className}
	role={title ? "img" : undefined}
	aria-hidden={title ? undefined : "true"}
>
	{#if title}
		<title>{title}</title>
	{/if}
	<path
		d="M16.5 11.5A2.5 2.5 0 0 1 19 9H24A2.5 2.5 0 0 1 26.5 11.5V22.34A17 17 0 1 1 16.5 38Z"
		fill="currentColor"
	/>
	<!-- The outline stays dark in both themes so the leaf separates from the letter. -->
	<g transform="translate(28.4 45.6) rotate(45) scale(1.06)">
		<path
			d="M0 0C-2.5 -1 -8.5 -4.5 -10 -12C-11.2 -19 -6 -27.5 .6 -35Z"
			fill="#f7a6a1"
		/>
		<path
			d="M0 0C3 -1 8.6 -5 9.6 -12.4C10.6 -20 5.5 -28.5 .6 -35Z"
			fill="#f5f2eb"
		/>
		<path
			d="M0 0C-2.5 -1 -8.5 -4.5 -10 -12C-11.2 -19 -6 -27.5 .6 -35C5.5 -28.5 10.6 -20 9.6 -12.4C8.6 -5 3 -1 0 0ZM0 0L.6 -35"
			stroke="#1a1a2e"
			stroke-width="2.6"
			stroke-linejoin="round"
		/>
	</g>
</svg>
