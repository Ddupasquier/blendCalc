<script lang="ts">
	import PillButton from "$lib/components/common/buttons/PillButton/PillButton.svelte";
	import BottomSheet from "$lib/components/common/sheets/BottomSheet/BottomSheet.svelte";
	import type { ListSortSheetProps } from "./types";

	let {
		open,
		value,
		options,
		filterValue,
		filterOptions = [],
		filterTitle = "Show",
		label,
		title = "Sort",
		titleId,
		loading = false,
		favoritesOnly = false,
		showFavorites = false,
		resultCount = null,
		resultNoun = { one: "item", other: "items" },
		onApply,
		onClose,
	}: ListSortSheetProps = $props();

	const FAVORITES_CHOICE = "favorites";

	// Choices apply at once; the local copy keeps the pressed pill current while the
	// owner loads the matching items.
	let selectedSort = $state("");
	let selectedShow = $state("");
	const hasFilterOptions = $derived(filterOptions.length > 0);
	const allChoice = $derived(filterOptions[0]?.value ?? "");
	const showChoices = $derived(
		showFavorites && filterOptions.length > 0
			? [
					filterOptions[0],
					{ value: FAVORITES_CHOICE, label: "Favorites" },
					...filterOptions.slice(1),
				]
			: filterOptions,
	);
	const resultStatus = $derived(
		loading
			? "Updating results…"
			: resultCount === null
				? ""
				: `${resultCount} ${resultCount === 1 ? resultNoun.one : resultNoun.other}`,
	);

	$effect(() => {
		if (!open) return;
		selectedSort = value;
		selectedShow =
			showFavorites && favoritesOnly ? FAVORITES_CHOICE : (filterValue ?? "");
	});

	const applyChoices = () => {
		if (!hasFilterOptions) {
			onApply(selectedSort);
			return;
		}
		const favorites = selectedShow === FAVORITES_CHOICE;
		const nextFilter = favorites ? allChoice : selectedShow;
		if (showFavorites) onApply(selectedSort, nextFilter, favorites);
		else onApply(selectedSort, nextFilter);
	};

	const chooseShow = (choice: string) => {
		if (selectedShow === choice) return;
		selectedShow = choice;
		applyChoices();
	};

	const chooseSort = (choice: string) => {
		if (selectedSort === choice) return;
		selectedSort = choice;
		applyChoices();
	};
</script>

<BottomSheet {open} {title} {titleId} {label} {onClose}>
	<div class="list-sort-sheet">
		{#if hasFilterOptions}
			<section
				class="list-sort-sheet__section"
				aria-labelledby={`${titleId}-filters`}
			>
				<h3 id={`${titleId}-filters`}>{filterTitle}</h3>
				<div
					class="list-sort-sheet__options"
					role="group"
					aria-labelledby={`${titleId}-filters`}
				>
					{#each showChoices as option (option.value)}
						<PillButton
							variant={selectedShow === option.value ? "primary" : "neutral"}
							pressed={selectedShow === option.value}
							onclick={() => chooseShow(option.value)}
						>
							{option.label}
						</PillButton>
					{/each}
				</div>
			</section>
		{/if}

		<section
			class="list-sort-sheet__section"
			aria-labelledby={hasFilterOptions ? `${titleId}-options` : titleId}
		>
			{#if hasFilterOptions}
				<h3 id={`${titleId}-options`}>Sort</h3>
			{/if}
			<div
				class="list-sort-sheet__options"
				role="group"
				aria-labelledby={hasFilterOptions ? `${titleId}-options` : titleId}
			>
				{#each options as option (option.value)}
					<PillButton
						variant={selectedSort === option.value ? "primary" : "neutral"}
						pressed={selectedSort === option.value}
						onclick={() => chooseSort(option.value)}
					>
						{option.label}
					</PillButton>
				{/each}
			</div>
		</section>

		<p class="list-sort-sheet__result" role="status" aria-live="polite">
			{resultStatus}
		</p>
	</div>
</BottomSheet>

<style lang="scss">
	@use "./ListSortSheet.scss";
</style>
