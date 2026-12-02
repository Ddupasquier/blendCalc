<script lang="ts">
	import { animatedDetails } from "$lib/utils/animation/animatedDetails";
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import PublicPageShell from "$lib/components/public/PublicPageShell/PublicPageShell.svelte";
	import {
		calculateDemoMix,
		createDemoAmounts,
		DEMO_FOODS,
		DEMO_NUTRIENTS,
	} from "$lib/utils/demo/publicDemo";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	const example = calculateDemoMix(createDemoAmounts())!;
</script>

<PublicPageShell next="/mix">
	<section class="demo-intro" aria-labelledby="demo-title">
		<p class="eyebrow">A guide to recipe nutrition</p>
		<h1 id="demo-title">Understand the food you put together.</h1>
		<p>
			Find foods, choose their amounts, and see the whole recipe in one working
			calculator. Start with an editable vegan chopped salad or build your own.
			No account is needed to experiment.
		</p>
		<ActionLink href="/mix">Open recipe calculator</ActionLink>
		<a href="#recipe-math-title">How the calculation works</a>
	</section>
	<section class="demo-intro" aria-labelledby="example-title">
		<h2 id="example-title">An illustrative breakfast bowl</h2>
		<p class="sample-notice" id="sample-notice">
			The fixed sample values below explain the arithmetic. They are not actual
			product labels or live catalog records. The working calculator and guided
			salad use the food records you select.
		</p>
	</section>
	<div class="demo-workspace">
		<section class="demo-ingredients" aria-labelledby="demo-ingredients-title">
			<h2 id="demo-ingredients-title">What goes into this example?</h2>
			{#each DEMO_FOODS as food (food.id)}
				<article class="demo-food">
					<div class="demo-food__heading">
						<div>
							<p class="category">{food.category} · Example food</p>
							<h3>{food.name}</h3>
						</div>
						<span class="sample-badge">{food.defaultGrams} g</span>
					</div>
					<p>{food.description}</p>
					<details use:animatedDetails>
						<summary>Illustrative nutrition per 100 g</summary>
						<dl>
							{#each DEMO_NUTRIENTS as nutrient (nutrient.key)}
								<div>
									<dt>{nutrient.label}</dt>
									<dd>{food.nutrients[nutrient.key]} {nutrient.unit}</dd>
								</div>
							{/each}
						</dl>
						<p class="field-help">{food.note}</p>
					</details>
				</article>
			{/each}
		</section>
		<div class="demo-results">
			<section class="demo-panel" aria-labelledby="demo-total-title">
				<h2 id="demo-total-title">The example bowl, together.</h2>
				<p>
					Each sample value scales to the ingredient amount, then the
					contributions add together.
				</p>
				<p class="mix-weight">
					{example.grams} <span>grams in the example</span>
				</p>
				<dl aria-label="Illustrative recipe nutrition">
					{#each DEMO_NUTRIENTS as nutrient (nutrient.key)}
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
			<section class="demo-panel" aria-labelledby="demo-next-title">
				<h2 id="demo-next-title">Try your own combination.</h2>
				<p>
					Add food directly to a Mix, adjust its amount and review the result.
					Fridge and Shopping are optional account lists, and stay unchanged
					while you experiment.
				</p>
				<ActionLink href="/mix">Build a Mix</ActionLink>
				<p class="field-help">
					The calculator keeps a temporary browser draft for recovery. Sign in
					to save recipes for next time.
				</p>
			</section>
		</div>
	</div>
	<section class="demo-intro" aria-labelledby="recipe-math-title">
		<p class="eyebrow">What the calculator is doing</p>
		<h2 id="recipe-math-title">From a food label to the whole recipe.</h2>
		<p>
			A serving on the package isn’t always the amount you put in the bowl.
			Divide the weight you used by the label’s serving weight, then multiply
			each nutrient by that number. Add the ingredients together for the batch;
			divide by the number of equal portions for one portion.
		</p>
		<h3>A worked example</h3>
		<p>
			Suppose an example oat label reports 150 kcal and 5 g protein per 40 g
			serving. You use 80 g: that is two label servings, so the oats contribute
			300 kcal and 10 g protein. An example yogurt label reports 90 kcal and 15
			g protein per 150 g, and you use exactly that amount. Together the 230 g
			batch contains 390 kcal and 25 g protein. Split it into two equal
			portions: each has 195 kcal and 12.5 g protein. These numbers illustrate
			the method; use your actual labels for your recipe.
		</p>
		<h3>Compare a shake ingredient swap</h3>
		<p>
			Keep a copy of your first result, then change just one ingredient using
			its own package label. To compare two shake bases fairly, use the same
			weight for each and keep the other ingredients unchanged. Compare both the
			batch and per-portion totals. If one label omits a nutrient, leave it
			blank: an incomplete total is not evidence that the replacement has less
			of it. This compares your entries, not taste, suitability or food safety.
		</p>
		<h3>Divide meal prep into equal portions</h3>
		<p>
			Enter all ingredients retained in your finished recipe, then choose how
			many equal portions you will make. Using the 390 kcal and 25 g protein
			batch in the worked example above, two equal portions contain 195 kcal and
			12.5 g protein each. Four equal portions instead contain 97.5 kcal and
			6.25 g protein each. Changing the portion count does not change the batch
			total. If portions are unequal or ingredients are not evenly distributed,
			these averages do not describe each container accurately.
		</p>
		<h3>Before you weigh the ingredients</h3>
		<p>
			Match the food to its label: dry rice and cooked rice have different
			weights, as do a drained ingredient and one packed in liquid. Include oil,
			sauces and toppings that stay in the finished dish. If you only have a
			volume measurement, weigh it or use that product’s documented gram
			equivalent instead of assuming a cup or milliliter has a fixed weight.
		</p>
		<h3>What these totals can’t tell you</h3>
		<p>
			Labels are rounded, and nutrients may change with preparation. Cooking can
			add or remove water, so the raw batch weight is not the cooked weight.
			Equal portions assume the ingredients are distributed evenly. Missing
			fiber or other values stay incomplete; a blank label field never becomes
			zero. These arithmetic examples do not check allergens, recalls or whether
			a recipe meets your individual dietary needs. Missing warnings never
			establish safety.
		</p>
		<h3>Where the numbers come from</h3>
		<p>
			The worked examples on this page use fixed illustrative values. In the
			working calculator, food facts come from the selected catalog records or
			labels you enter. Check their source and completeness before relying on a
			total. A rounded label value stays rounded even when the arithmetic
			produces more decimal places; displayed precision is not a guarantee of
			laboratory accuracy.
		</p>
		<h3>About this tool and corrections</h3>
		<p>
			blendCalc is maintained by ModernCraft LLC in Oregon. It is a tool for
			understanding recipe arithmetic, not medical advice or a food-safety
			certification. If a calculation looks wrong, check the serving weight,
			units and portion count first. Send a reproducible example to
			<a href="mailto:support@blendcalc.food">support@blendcalc.food</a>
			with the values entered and the result you expected. Please leave out private
			health information.
		</p>
		<p>
			Ready to try it? <a href="/mix">Open the recipe calculator</a>. Search
			foods, add your own label information and try the guided vegan salad. Sign
			in when you want to keep a recipe.
		</p>
	</section>
</PublicPageShell>

<style lang="scss">
	@use "./page.scss";
</style>
