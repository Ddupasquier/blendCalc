<script lang="ts">
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicArticle from "$lib/components/public/PublicArticle/PublicArticle.svelte";
	import RecipeNutritionWorkedExample from "$lib/components/public/RecipeNutritionWorkedExample/RecipeNutritionWorkedExample.svelte";
	import { MODERNCRAFT_CONTACT_EMAIL } from "$lib/config/brand";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import { HOMEMADE_RECIPE_NUTRITION_GUIDE } from "$lib/utils/guides/guideRoutes";
	import {
		calculateExampleRecipe,
		createExampleRecipeEntries,
		EXAMPLE_GREEK_YOGURT,
		EXAMPLE_RECORDS_WITHOUT_FIBER,
		EXAMPLE_SOURCE,
		formatExactAmount,
		getExampleSourceRecordUrl,
		type ExampleFoodId,
	} from "$lib/utils/guides/homemadeRecipeExample";

	const entries = createExampleRecipeEntries();
	const example = calculateExampleRecipe(entries);
	const contribution = (id: ExampleFoodId) =>
		example.contributions.find((entry) => entry.food.id === id)!;
	const oats = contribution("oats");
	const yogurt = contribution("yogurt");
	const blueberries = contribution("blueberries");
	const doubledOats = calculateExampleRecipe(
		entries.map((entry) =>
			entry.food.id === "oats" ? { ...entry, grams: entry.grams * 2 } : entry,
		),
	);
	const greekYogurtSwap = calculateExampleRecipe(
		entries.map((entry) =>
			entry.food.id === "yogurt"
				? { ...entry, food: EXAMPLE_GREEK_YOGURT }
				: entry,
		),
	);
	const threeServings = calculateExampleRecipe(entries, 3);
	const fiberKnownWithoutBlueberries =
		oats.nutrients.fiber + yogurt.nutrients.fiber;
	const [yogurtWithoutFiber, blueberriesWithoutFiber] =
		EXAMPLE_RECORDS_WITHOUT_FIBER;
	const amount = formatNutritionAmount;
	const exact = formatExactAmount;
</script>

<PublicArticle
	guide={HOMEMADE_RECIPE_NUTRITION_GUIDE}
	heading="How to calculate nutrition for a homemade recipe"
>
	{#snippet lead()}
		<p>
			A food label or a database entry describes one ingredient at one amount.
			Your recipe is several ingredients at your amounts, shared between however
			many people eat it. Working out its nutrition is a short chain of
			arithmetic: scale each ingredient to the amount you used, add the
			ingredients together, then divide by servings. This guide walks through
			that chain with a real breakfast bowl, shows what to do when a value is
			missing, and ends with the same calculation done for you in blendCalc, no
			account needed.
		</p>
		<ActionLink href="/mix">Open the recipe calculator</ActionLink>
		<p><a href="#worked-example-title">Jump to the worked example</a></p>
	{/snippet}

	<section class="public-article__section" aria-labelledby="method-title">
		<h2 id="method-title">The method in five steps</h2>
		<ol>
			<li>
				<strong>List every ingredient with the amount you actually used,</strong
				>
				in grams wherever you can.
			</li>
			<li>
				<strong>Find one nutrition record per ingredient</strong> and note its basis:
				a label’s serving in grams, or a database value per 100 g.
			</li>
			<li>
				<strong>Scale each ingredient to your amount:</strong> reference value × your
				grams ÷ the record’s grams.
			</li>
			<li>
				<strong>Add the scaled values of all ingredients</strong> to get the whole
				recipe.
			</li>
			<li>
				<strong>Divide by the number of equal servings</strong> for one serving.
			</li>
		</ol>
		<p>
			The rest of this page takes each step in turn, then applies all five to
			one bowl.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="weigh-title">
		<h2 id="weigh-title">1. Weigh what goes in</h2>
		<p>
			Nutrition records are tied to weight, so a kitchen scale is the most
			useful tool you have. Volume is a poor stand-in: USDA lists a cup of dry
			rolled oats at 81 g and a cup of raw blueberries at 148 g, but how you
			fill the cup changes those figures more than you would expect. Weigh each
			ingredient in the state its record describes: dry oats against a dry-oats
			record, cooked rice against a cooked-rice record, a drained ingredient
			without its liquid. Include everything that stays in the finished dish,
			including oil, sauces and toppings, and leave out anything you pour away.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="record-title">
		<h2 id="record-title">2. Choose a matching record</h2>
		<p>
			Two kinds of record work. A package label gives nutrients per serving and
			usually states the serving weight in grams. A public database such as
			<a href={EXAMPLE_SOURCE.url}>USDA FoodData Central</a> gives values per 100
			g for generic foods. Either way, match the record to the food in front of you:
			whole-milk yogurt is not skim, raw spinach is not cooked, and a fortified cereal
			carries added nutrients that a plain record will not show. Write down the record’s
			basis, because every later step depends on it.
		</p>
		<p>
			Keep in mind what a record is. Label values are rounded by regulation
			before they reach you; in the United States, for example, calories are
			rounded to the nearest 5 or 10 under
			<a href="https://www.ecfr.gov/current/title-21/section-101.9"
				>21 CFR 101.9</a
			>. Database values are averages of sampled foods, so your particular
			blueberries will differ a little from the published figure.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="scale-title">
		<h2 id="scale-title">3. Scale each ingredient to your amount</h2>
		<p>
			A record tells you how much of a nutrient is in a reference amount; you
			want to know how much is in your amount. Multiply the reference value by
			your grams and divide by the record’s grams.
		</p>
		<p class="public-article__formula">
			nutrient in your amount = reference value × your grams ÷ reference grams
		</p>
		<p>
			With a per-100 g record: the USDA record for dry rolled oats lists
			{exact(oats.food.nutrients.energy)} kcal per 100 g, so {oats.grams} g of oats
			contributes {exact(oats.food.nutrients.energy)} × {oats.grams} ÷ 100 =
			{exact(oats.nutrients.energy)} kcal. With a label: an example label that reports
			150 kcal per 40 g serving, used at 80 g, contributes 150 × 80 ÷ 40 = 300 kcal,
			which is simply two servings. Repeat the same ratio for every nutrient you care
			about.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="add-title">
		<h2 id="add-title">4. Add the ingredients together</h2>
		<p>
			The whole recipe is the sum of the scaled ingredients, nutrient by
			nutrient: add energy to energy and protein to protein, never across
			nutrients. Add the ingredient weights too; the batch weight tells you how
			much food you made and lets you check that nothing was left out. Add
			unrounded values and round only what you display. Rounded rows may not add
			up to the rounded total by a digit, and that is normal.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="divide-title">
		<h2 id="divide-title">5. Divide by servings</h2>
		<p>
			Decide how many equal servings the batch makes and divide each recipe
			total by that number. Changing the serving count never changes the batch;
			it only changes how the batch is shared. If you portion by weight, weigh
			the finished batch and divide that: a cooked dish loses or gains water, so
			the finished weight is not the sum of the raw ingredients even though the
			nutrients largely are. Equal servings assume the ingredients are evenly
			mixed. The last ladle of a stew that settled is not an average serving.
		</p>
	</section>

	<section
		class="public-article__section public-article__section--wide"
		aria-labelledby="worked-example-title"
	>
		<p class="public-article__eyebrow">All five steps on one bowl</p>
		<h2 id="worked-example-title">Worked example: a breakfast bowl for two</h2>
		<p>
			{oats.grams} g of dry rolled oats, {yogurt.grams} g of plain whole-milk yogurt
			and {blueberries.grams} g of raw blueberries, split into two bowls. The reference
			values are USDA FoodData Central records, cited on each card and below. Each
			card shows the record’s value per 100 g and what that value becomes at the amount
			used.
		</p>
		<RecipeNutritionWorkedExample {example} />
		<h3 id="check-title">Check the energy column by hand</h3>
		<p>
			Oats: {exact(oats.food.nutrients.energy)} × {oats.grams} ÷ 100 =
			{exact(oats.nutrients.energy)} kcal. Yogurt: {exact(
				yogurt.food.nutrients.energy,
			)} × {yogurt.grams} ÷ 100 = {exact(yogurt.nutrients.energy)} kcal. Blueberries:
			{exact(blueberries.food.nutrients.energy)} × {blueberries.grams}
			÷ 100 = {exact(blueberries.nutrients.energy)} kcal. Together: {exact(
				example.nutrients.energy,
			)} kcal for the {example.grams} g bowl, shown as {amount(
				example.nutrients.energy,
			)} kcal. Each of {example.servings} servings: {exact(
				example.perServing.energy,
			)} kcal, shown as {amount(example.perServing.energy)} kcal. The other columns
			follow the same pattern.
		</p>
		<h3 id="sources-title">Where these values come from</h3>
		<p>
			{EXAMPLE_SOURCE.name}, {EXAMPLE_SOURCE.dataset} dataset ({EXAMPLE_SOURCE.release}
			release):
			<a href={getExampleSourceRecordUrl(oats.food.fdcId)}
				>{oats.food.sourceDescription}</a
			>
			(FDC ID {oats.food.fdcId}),
			<a href={getExampleSourceRecordUrl(yogurt.food.fdcId)}
				>{yogurt.food.sourceDescription}</a
			>
			(FDC ID {yogurt.food.fdcId}) and
			<a href={getExampleSourceRecordUrl(blueberries.food.fdcId)}
				>{blueberries.food.sourceDescription}</a
			>
			(FDC ID {blueberries.food.fdcId}), retrieved {EXAMPLE_SOURCE.retrieved}.
			FoodData Central data are in the public domain under
			<a href={EXAMPLE_SOURCE.licenseUrl}>CC0 1.0</a>; USDA asks to be named as
			the source and does not endorse this page. Values appear as published,
			describe typical foods rather than the ones in your kitchen, and are
			quoted here as reference values, not blendCalc catalog records.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="changes-title">
		<h2 id="changes-title">What changes when you change the recipe</h2>
		<p>
			Because each ingredient’s contribution is computed on its own, a change
			touches only the rows it belongs to.
		</p>
		<ul>
			<li>
				<strong>Double the oats</strong> to {oats.grams * 2} g and only the oats row
				changes: the bowl rises from {amount(example.nutrients.energy)} to
				{amount(doubledOats.nutrients.energy)} kcal and from {amount(
					example.nutrients.fiber,
				)} g to {amount(doubledOats.nutrients.fiber)} g of fiber, while the yogurt
				and blueberry rows are untouched.
			</li>
			<li>
				<strong>Swap the yogurt</strong> for the same {yogurt.grams} g of plain whole-milk
				Greek yogurt (USDA FDC ID {EXAMPLE_GREEK_YOGURT.fdcId}): protein rises
				from {amount(example.nutrients.protein)} g to {amount(
					greekYogurtSwap.nutrients.protein,
				)} g and energy from {amount(example.nutrients.energy)} to {amount(
					greekYogurtSwap.nutrients.energy,
				)} kcal, while fiber stays at {amount(example.nutrients.fiber)} g because
				neither yogurt record reports any. A swap compares two records at equal weight;
				it says nothing about taste, texture or safety.
			</li>
			<li>
				<strong>Serve three instead of two</strong> and the batch is unchanged;
				each serving is a third of it, {amount(threeServings.perServing.energy)}
				kcal instead of {amount(example.perServing.energy)}.
			</li>
		</ul>
	</section>

	<section class="public-article__section" aria-labelledby="missing-title">
		<h2 id="missing-title">When a value is missing</h2>
		<p>
			Records are incomplete more often than people expect, and the difference
			between zero and unknown matters.
		</p>
		<p>
			<strong>A reported zero is information.</strong> The yogurt record above
			reports {amount(yogurt.food.nutrients.fiber)} g of dietary fiber per 100 g,
			so the yogurt adds {amount(yogurt.nutrients.fiber)} g to the fiber total and
			that total is complete.
		</p>
		<p>
			<strong>A missing value is the absence of information.</strong> USDA’s
			newer Foundation Foods record for the same yogurt (FDC ID {yogurtWithoutFiber.fdcId})
			has no dietary fiber entry at all, and neither does its record for raw
			blueberries (FDC ID {blueberriesWithoutFiber.fdcId}). Had you used that
			blueberries record, you could add the fiber you know about, {exact(
				oats.nutrients.fiber,
			)} g from the oats and {amount(yogurt.nutrients.fiber)} g from the yogurt, but
			you could not call {exact(fiberKnownWithoutBlueberries)} g the total: the blueberries’
			fiber would be unknown, not zero, and the record used above puts it at {exact(
				blueberries.nutrients.fiber,
			)} g for {blueberries.grams} g of berries. The honest answer is a known subtotal
			with a note naming the ingredient and nutrient that are missing. That is what
			blendCalc shows: the sum of the amounts it can calculate, labeled as a subtotal,
			with the affected ingredient and nutrient identified. An unknown value is never
			written down as zero.
		</p>
		<p>
			Two other gaps behave the same way. A label that says “less than 1 g”
			gives a range, not a number you can add. An amount you cannot convert,
			such as one cup of a food whose record has no gram weight for a cup,
			cannot be scaled at all until you weigh it or find a documented gram
			equivalent.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="limits-title">
		<h2 id="limits-title">What the totals can’t tell you</h2>
		<p>
			A correct calculation is still a calculation about records. Reference
			values are averages and labels are rounded, so the result carries their
			uncertainty. Cooking changes water content and some nutrients, and the sum
			of raw ingredients is not a measurement of the cooked dish. Equal servings
			describe the average serving, not any particular plate. None of this
			arithmetic checks allergens, recalls or whether a recipe suits you, and
			blendCalc does not give medical advice or personalize nutrition targets.
			Treat the result as a well-founded estimate for comparing recipes and
			portions, not as a laboratory analysis.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="calculator-title">
		<h2 id="calculator-title">Do the same calculation in blendCalc</h2>
		<p>
			The recipe calculator performs these steps as you go: search for a food or
			type in the values from its label, enter the grams you used, and the
			whole-recipe and per-serving figures update, with any incomplete total
			marked as described above. You can experiment without an account; the
			calculator keeps a temporary draft in your browser so a refresh does not
			lose your work. One successful barcode lookup is available before signing
			in. Saving a recipe to come back to, keeping Fridge and Shopping lists and
			ongoing barcode scanning need an account.
		</p>
		<ActionLink href="/mix">Open the recipe calculator</ActionLink>
		<p class="public-article__note">
			Sign in only when you want to keep a recipe.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="about-title">
		<h2 id="about-title">About this guide and corrections</h2>
		<p>
			blendCalc is made by ModernCraft LLC in Oregon. This guide was reviewed on
			{EXAMPLE_SOURCE.retrieved} against the USDA records cited above. If a figure
			or an explanation looks wrong, send a reproducible example to
			<a href={`mailto:${MODERNCRAFT_CONTACT_EMAIL}`}
				>{MODERNCRAFT_CONTACT_EMAIL}</a
			> with the values you used and the result you expected, and leave out private
			health information.
		</p>
	</section>
</PublicArticle>
