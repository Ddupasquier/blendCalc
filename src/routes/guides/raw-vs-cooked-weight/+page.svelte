<script lang="ts">
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicArticle from "$lib/components/public/PublicArticle/PublicArticle.svelte";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import {
		RAW_COOKED_EXAMPLE_GRAMS,
		RAW_COOKED_RECORDS,
		RAW_COOKED_RESULT,
	} from "$lib/utils/guides/guideExamples";
	import {
		BATCH_COOKING_NUTRITION_GUIDE,
		RAW_VS_COOKED_WEIGHT_GUIDE,
	} from "$lib/utils/guides/guideRoutes";
	import {
		EXAMPLE_SOURCE,
		getExampleSourceRecordUrl,
	} from "$lib/utils/guides/homemadeRecipeExample";

	const { riceRaw, riceCooked, chickenRaw, chickenRoasted } =
		RAW_COOKED_RECORDS;
	const grams = RAW_COOKED_EXAMPLE_GRAMS;
	const result = RAW_COOKED_RESULT;
	const amount = formatNutritionAmount;
	const sources = [riceRaw, riceCooked, chickenRaw, chickenRoasted];
</script>

<PublicArticle
	guide={RAW_VS_COOKED_WEIGHT_GUIDE}
	heading="Raw vs cooked weight"
>
	{#snippet lead()}
		<p>
			Cooking changes how much food weighs, mostly by adding or removing water.
			The nutrients largely stay put, so the same food has very different
			numbers per gram before and after cooking.
		</p>
	{/snippet}

	<section class="public-article__section" aria-labelledby="rice-title">
		<h2 id="rice-title">Rice soaks up water</h2>
		<p>
			USDA lists raw white long-grain rice at {riceRaw.energy} kcal per 100 g and
			the same rice cooked at {riceCooked.energy} kcal per 100 g. Cooking didn’t remove
			energy; the cooked rice is mostly water ({amount(riceCooked.water)} g in every
			100 g).
		</p>
		<p>
			Weigh {grams.rice} g of cooked rice and the cooked record gives
			{amount(result.cookedRiceEnergy)} kcal. Look it up as raw rice by mistake and
			you get {amount(result.cookedRiceAsRawEnergy)} kcal, nearly three times as much.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="chicken-title">
		<h2 id="chicken-title">Chicken loses water</h2>
		<p>
			Chicken breast goes the other way. Raw skinless breast is {chickenRaw.energy}
			kcal and {amount(chickenRaw.protein)} g of protein per 100 g; roasted breast
			is {chickenRoasted.energy} kcal and {amount(chickenRoasted.protein)} g, because
			roasting drives water out. Weigh {grams.chicken} g of roasted chicken but use
			the raw record and you would count {amount(
				result.roastedChickenAsRawEnergy,
			)}
			kcal and {amount(result.roastedChickenAsRawProtein)} g of protein instead of
			{amount(result.roastedChickenEnergy)} kcal and {amount(
				result.roastedChickenProtein,
			)} g.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="rule-title">
		<h2 id="rule-title">The rule: weigh and look up in the same state</h2>
		<p>
			Weigh raw food against a raw record, or cooked food against a cooked
			record. Either works; mixing them is what goes wrong. Raw weights are
			often easier to keep consistent, because cooking time and method change
			how much water food gains or loses.
		</p>
		<p>
			For a dish made from raw ingredients, add up the raw ingredients, then
			weigh the finished pot to share it out.
			<a href={BATCH_COOKING_NUTRITION_GUIDE.path}
				>Nutrition for batch cooking and meal prep</a
			> shows how.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="try-title">
		<h2 id="try-title">Check it in the calculator</h2>
		<p>
			When you search for a food in the recipe calculator, pick the record that
			matches what’s on your scale, raw or cooked, then enter your grams. No
			account needed.
		</p>
		<ActionLink href="/mix">Open the recipe calculator</ActionLink>
		<p class="public-article__note">
			Values: {EXAMPLE_SOURCE.name}, {EXAMPLE_SOURCE.dataset} dataset ({EXAMPLE_SOURCE.release}
			release),
			{#each sources as source, index (source.fdcId)}<a
					href={getExampleSourceRecordUrl(source.fdcId)}
					>{source.sourceDescription}</a
				>
				(FDC ID {source.fdcId}){index < sources.length - 1 ? "; " : ","}{/each}
			retrieved {EXAMPLE_SOURCE.retrieved}. Public domain under
			<a href={EXAMPLE_SOURCE.licenseUrl}>CC0 1.0</a>; USDA does not endorse
			this page.
		</p>
	</section>
</PublicArticle>
