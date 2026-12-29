<script lang="ts">
	import { resolve } from "$app/paths";
	import PublicGuideList from "$lib/components/public/PublicGuideList/PublicGuideList.svelte";
	import {
		HOMEMADE_RECIPE_NUTRITION_GUIDE,
		PUBLIC_GUIDES,
	} from "$lib/utils/guides/guideRoutes";
	import type { GuestCalculatorExplanationProps } from "./types";

	let { split = false }: GuestCalculatorExplanationProps = $props();

	const steps = [
		{
			title: "Add your foods",
			text: "Search for a food, scan a barcode or type in the numbers from a label. A starter gives you a recipe you can change.",
		},
		{
			title: "Set the amounts",
			text: "Use the portions you cook with, such as a cup, a tablespoon or a slice, or weigh each food in grams.",
		},
		{
			title: "Read the numbers",
			text: "See calories, protein, carbs, fat, fiber, sugar and sodium for one serving or for the whole recipe. The full nutrition label lists the rest.",
		},
	];
</script>

<div
	class="guest-calculator-explanation"
	class:guest-calculator-explanation--split={split}
>
	<section
		class="guest-calculator-explanation__block"
		aria-labelledby="guest-calculator-explanation-title"
	>
		<h2 id="guest-calculator-explanation-title">How this calculator works</h2>
		<ol class="guest-calculator-explanation__steps">
			{#each steps as step, index (step.title)}
				<li>
					<span class="guest-calculator-explanation__mark" aria-hidden="true"
						>{index + 1}</span
					>
					<div>
						<strong>{step.title}</strong>
						<p>{step.text}</p>
					</div>
				</li>
			{/each}
		</ol>
		<p>
			Each food’s numbers come from a nutrition record: a food database entry or
			a package label. The calculator scales that record to your amount, adds
			the foods together and divides by your servings. A missing value is shown
			as missing, never counted as zero.
			<a href={resolve(HOMEMADE_RECIPE_NUTRITION_GUIDE.path)}
				>See the method step by step</a
			>.
		</p>
	</section>
	<div class="guest-calculator-explanation__block">
		<PublicGuideList title="Guides" guides={PUBLIC_GUIDES} />
	</div>
</div>

<style lang="scss">
	@use "./GuestCalculatorExplanation.scss";
</style>
