<script lang="ts">
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import {
		EXAMPLE_NUTRIENTS,
		formatExactAmount,
		getExampleSourceRecordUrl,
	} from "$lib/utils/guides/homemadeRecipeExample";
	import type { RecipeNutritionWorkedExampleProps } from "./types";
	let { example }: RecipeNutritionWorkedExampleProps = $props();
</script>

<div class="worked-example">
	<div class="worked-example__ingredients">
		{#each example.contributions as contribution (contribution.food.id)}
			<article
				class="example-food"
				aria-labelledby={`example-food-${contribution.food.id}`}
			>
				<div class="example-food__heading">
					<div>
						<p class="category">{contribution.food.category}</p>
						<h3 id={`example-food-${contribution.food.id}`}>
							{contribution.food.name}
						</h3>
					</div>
					<span class="amount-badge">{contribution.grams} g used</span>
				</div>
				<p class="source-record">
					USDA record <a
						href={getExampleSourceRecordUrl(contribution.food.fdcId)}
						>{contribution.food.sourceDescription}</a
					>, FDC ID {contribution.food.fdcId}
				</p>
				<dl
					class="scaled-values"
					aria-label={`${contribution.food.name}: per 100 g and in ${contribution.grams} g`}
				>
					{#each EXAMPLE_NUTRIENTS as nutrient (nutrient.key)}
						<div>
							<dt>{nutrient.label}</dt>
							<dd>
								<span class="reference-value"
									>{formatExactAmount(
										contribution.food.nutrients[nutrient.key],
									)}
									{nutrient.unit} per 100 g</span
								>
								<span class="scaled-value"
									>{formatExactAmount(contribution.nutrients[nutrient.key])}
									{nutrient.unit} in {contribution.grams} g</span
								>
							</dd>
						</div>
					{/each}
				</dl>
				<p class="field-help">{contribution.food.note}</p>
			</article>
		{/each}
	</div>
	<div class="worked-example__totals">
		<section class="example-panel" aria-labelledby="whole-recipe-title">
			<h3 id="whole-recipe-title">The whole bowl</h3>
			<p>Each ingredient’s scaled values, added together.</p>
			<p class="example-recipe-weight">
				{example.grams} <span>grams in the bowl</span>
			</p>
			<dl aria-label="Whole recipe nutrition">
				{#each EXAMPLE_NUTRIENTS as nutrient (nutrient.key)}
					<div>
						<dt>{nutrient.label}</dt>
						<dd>
							{formatNutritionAmount(example.nutrients[nutrient.key])}
							{nutrient.unit}
						</dd>
					</div>
				{/each}
			</dl>
		</section>
		<section class="example-panel" aria-labelledby="per-serving-title">
			<h3 id="per-serving-title">One of {example.servings} equal servings</h3>
			<p>The whole bowl divided by {example.servings}.</p>
			<p class="example-recipe-weight">
				{formatExactAmount(example.gramsPerServing)}
				<span>grams per serving</span>
			</p>
			<dl aria-label="Per serving nutrition">
				{#each EXAMPLE_NUTRIENTS as nutrient (nutrient.key)}
					<div>
						<dt>{nutrient.label}</dt>
						<dd>
							{formatNutritionAmount(example.perServing[nutrient.key])}
							{nutrient.unit}
						</dd>
					</div>
				{/each}
			</dl>
		</section>
		<p class="field-help">
			Totals are rounded the way the calculator displays them. The ingredient
			rows are left unrounded so you can add them yourself.
		</p>
	</div>
</div>

<style lang="scss">
	@use "./RecipeNutritionWorkedExample.scss";
</style>
