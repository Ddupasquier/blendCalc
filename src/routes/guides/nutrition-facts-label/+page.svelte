<script lang="ts">
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicArticle from "$lib/components/public/PublicArticle/PublicArticle.svelte";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import {
		formatGuideCount,
		LABEL_EXAMPLE,
		LABEL_EXAMPLE_RESULT,
	} from "$lib/utils/guides/guideExamples";
	import {
		NUTRITION_FACTS_LABEL_GUIDE,
		PER_SERVING_VS_PER_100_GRAMS_GUIDE,
	} from "$lib/utils/guides/guideRoutes";

	const label = LABEL_EXAMPLE;
	const result = LABEL_EXAMPLE_RESULT;
	const amount = formatNutritionAmount;
	const FDA_LABEL_GUIDE_URL =
		"https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label";
</script>

<PublicArticle
	guide={NUTRITION_FACTS_LABEL_GUIDE}
	heading="How to read a Nutrition Facts label"
>
	{#snippet lead()}
		<p>
			A Nutrition Facts label packs a lot into a small box. Read it in this
			order and it makes sense in under a minute.
		</p>
	{/snippet}

	<section class="public-article__section" aria-labelledby="serving-title">
		<h2 id="serving-title">1. Start with the serving size</h2>
		<p>
			Every number on the label describes one serving, so check the serving size
			first. It usually appears as a household measure with its weight in grams,
			such as {label.servingMeasure} ({label.servingGrams} g). It reflects the amount
			people typically eat at one time. It is not a recommendation of how much you
			should eat.
		</p>
		<p>
			<strong>Servings per container</strong> tells you how many of those
			servings the package holds. A package of {label.servingsPerContainer} servings
			at
			{label.energy} calories each holds {formatGuideCount(
				result.packageEnergy,
			)}
			calories in total.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="nutrients-title">
		<h2 id="nutrients-title">2. Read calories and nutrients per serving</h2>
		<p>
			Calories, fat, sodium, carbohydrate, fiber, sugars, protein and the listed
			vitamins and minerals are all amounts in one serving. Some packages add a
			second column for the whole package or a single unit, which saves you the
			multiplication.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="amount-title">
		<h2 id="amount-title">3. Adjust for the amount you eat</h2>
		<p>If you eat more or less than one serving, scale by weight:</p>
		<p class="public-article__formula">
			your amount = label value × grams you eat ÷ serving grams
		</p>
		<p>
			With {label.energy} calories per {label.servingGrams} g serving, a {label.eatenGrams}
			g bowl is {label.energy} × {label.eatenGrams} ÷ {label.servingGrams} =
			{amount(result.eatenEnergy)} calories, and the label’s {label.protein} g of
			protein becomes {amount(result.eatenProtein)} g.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="daily-value-title">
		<h2 id="daily-value-title">4. Use % Daily Value as a quick guide</h2>
		<p>
			The % Daily Value (%DV) shows how much one serving contributes to a day’s
			worth of that nutrient. The FDA’s rule of thumb: 5% DV or less per serving
			is low, and 20% DV or more is high. The label uses 2,000 calories a day as
			a general guide for nutrition advice; your own needs may be higher or
			lower.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="compare-title">
		<h2 id="compare-title">5. Compare like with like</h2>
		<p>
			Different products use different serving sizes, so their labels don’t line
			up side by side. Convert both to the same amount first:
			<a href={PER_SERVING_VS_PER_100_GRAMS_GUIDE.path}
				>per serving vs per 100 g</a
			> shows how.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="try-title">
		<h2 id="try-title">Try it with your own labels</h2>
		<p>
			In the recipe calculator, type in a label’s serving weight and values,
			then the amount you used. blendCalc scales every nutrient for you, and you
			don’t need an account.
		</p>
		<ActionLink href="/mix">Open the recipe calculator</ActionLink>
		<p class="public-article__note">
			Source: U.S. Food and Drug Administration,
			<a href={FDA_LABEL_GUIDE_URL}
				>How to Understand and Use the Nutrition Facts Label</a
			>. The label figures on this page are an illustrative example, not a real
			product.
		</p>
	</section>
</PublicArticle>
