<script lang="ts">
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicArticle from "$lib/components/public/PublicArticle/PublicArticle.svelte";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import {
		BATCH_EXAMPLE,
		BATCH_EXAMPLE_RESULT,
		formatGuideCount,
	} from "$lib/utils/guides/guideExamples";
	import {
		BATCH_COOKING_NUTRITION_GUIDE,
		HOMEMADE_RECIPE_NUTRITION_GUIDE,
		RAW_VS_COOKED_WEIGHT_GUIDE,
	} from "$lib/utils/guides/guideRoutes";
	import { formatExactAmount } from "$lib/utils/guides/homemadeRecipeExample";

	const batch = BATCH_EXAMPLE;
	const result = BATCH_EXAMPLE_RESULT;
	const amount = formatNutritionAmount;
	const count = formatGuideCount;
</script>

<PublicArticle
	guide={BATCH_COOKING_NUTRITION_GUIDE}
	heading="Nutrition for batch cooking and meal prep"
>
	{#snippet lead()}
		<p>
			Cooking once for the week? You only need to work out the nutrition once,
			too. Total the batch, weigh it when it’s cooked, and portion by weight.
		</p>
	{/snippet}

	<section class="public-article__section" aria-labelledby="total-title">
		<h2 id="total-title">1. Total the batch</h2>
		<p>
			Add up every ingredient that goes into the pot at the amount you used.
			<a href={HOMEMADE_RECIPE_NUTRITION_GUIDE.path}
				>How to calculate nutrition for a homemade recipe</a
			>
			walks through it. Say a pot of chili adds up to {count(batch.energy)} kcal and
			{count(batch.protein)} g of protein.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="weigh-title">
		<h2 id="weigh-title">2. Weigh the finished batch</h2>
		<p>
			Weigh the cooked food without the pot: weigh the empty pot first and
			subtract it. This chili weighs {count(batch.cookedGrams)} g when it’s done.
			The finished weight rarely matches the raw ingredients, because water cooks
			off or soaks in. That’s fine: the nutrients are still all in the pot, and you
			share them out by the weight that’s actually there.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="portion-title">
		<h2 id="portion-title">3. Portion by weight</h2>
		<p class="public-article__formula">
			portion = batch total × portion grams ÷ finished batch grams
		</p>
		<p>
			{count(batch.energy)} kcal ÷ {count(batch.cookedGrams)} g = {formatExactAmount(
				result.energyPerGram,
			)} kcal per gram, so a {batch.portionGrams} g container holds {amount(
				result.portionEnergy,
			)} kcal and {amount(result.portionProtein)} g of protein. Portions don’t need
			to match: weigh each one and you still know what’s in it.
		</p>
		<p>
			Prefer equal containers? Divide the totals instead. Split into {batch.containers},
			this batch gives {count(result.containerGrams)} g, {amount(
				result.containerEnergy,
			)} kcal and {amount(result.containerProtein)} g of protein per container.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="tips-title">
		<h2 id="tips-title">Small habits that help</h2>
		<ul>
			<li>
				Stir the pot well before you portion, so every container gets a fair
				mix.
			</li>
			<li>Write each container’s weight on the lid.</li>
			<li>
				Match each ingredient to a record in the same state you weighed it,
				<a href={RAW_VS_COOKED_WEIGHT_GUIDE.path}>raw or cooked</a>.
			</li>
		</ul>
	</section>

	<section class="public-article__section" aria-labelledby="try-title">
		<h2 id="try-title">Plan the batch in the calculator</h2>
		<p>
			Add the ingredients and amounts to the recipe calculator, set the number
			of servings, and blendCalc divides the totals for you. Sign in when you
			want to save the recipe and make it again next week.
		</p>
		<ActionLink href="/mix">Open the recipe calculator</ActionLink>
		<p class="public-article__note">
			The chili on this page is an illustrative example, not a tested recipe.
		</p>
	</section>
</PublicArticle>
