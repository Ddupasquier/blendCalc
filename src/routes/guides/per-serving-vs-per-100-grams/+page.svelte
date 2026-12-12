<script lang="ts">
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicArticle from "$lib/components/public/PublicArticle/PublicArticle.svelte";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import { SERVING_COMPARISON_RESULT } from "$lib/utils/guides/guideExamples";
	import {
		PER_SERVING_VS_PER_100_GRAMS_GUIDE,
		RAW_VS_COOKED_WEIGHT_GUIDE,
	} from "$lib/utils/guides/guideRoutes";

	const [first, second] = SERVING_COMPARISON_RESULT;
	const amount = formatNutritionAmount;
</script>

<PublicArticle
	guide={PER_SERVING_VS_PER_100_GRAMS_GUIDE}
	heading="Per serving vs per 100 g"
>
	{#snippet lead()}
		<p>
			Each brand picks its own serving size, so two labels can look easy to
			compare and still mislead you. Converting both to per 100 g puts them on
			the same footing.
		</p>
	{/snippet}

	<section class="public-article__section" aria-labelledby="problem-title">
		<h2 id="problem-title">Why serving sizes get in the way</h2>
		<p>
			{first.name} lists {first.energy} calories per {first.servingGrams} g serving.
			{second.name} lists {second.energy} calories per {second.servingGrams} g serving.
			{second.name} looks lighter, but its serving is smaller, so the labels aren’t
			comparing the same amount of food.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="convert-title">
		<h2 id="convert-title">Convert to per 100 g</h2>
		<p class="public-article__formula">
			per 100 g = label value × 100 ÷ serving grams
		</p>
		<ul>
			<li>
				{first.name}: {first.energy} × 100 ÷ {first.servingGrams} =
				{amount(first.energyPer100Grams)} calories per 100 g.
			</li>
			<li>
				{second.name}: {second.energy} × 100 ÷ {second.servingGrams} ≈
				{amount(second.energyPer100Grams)} calories per 100 g.
			</li>
		</ul>
		<p>
			Gram for gram, {second.name} has slightly more energy. The same conversion works
			for protein, fiber, sugars or any other nutrient on the label.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="which-title">
		<h2 id="which-title">Which view to use</h2>
		<p>
			<strong>Per 100 g is for comparing foods.</strong> Food databases such as USDA
			FoodData Central list generic foods per 100 g, so a converted label lines up
			with them too.
		</p>
		<p>
			<strong>Per serving is for portions.</strong> It tells you what you get in one
			helping, as long as your helping matches the serving size.
		</p>
		<p>
			Both views depend on the serving’s weight in grams. If a label gives only
			a cup or a piece, weigh one serving yourself before converting. When you
			weigh cooked food, match it to a cooked record:
			<a href={RAW_VS_COOKED_WEIGHT_GUIDE.path}>raw vs cooked weight</a> explains
			why.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="try-title">
		<h2 id="try-title">Let the calculator do it</h2>
		<p>
			Type each label’s serving weight and values into the recipe calculator
			once, then change the amount: every nutrient scales with it. No account
			needed.
		</p>
		<ActionLink href="/mix">Open the recipe calculator</ActionLink>
		<p class="public-article__note">
			The granola labels on this page are illustrative examples, not real
			products.
		</p>
	</section>
</PublicArticle>
