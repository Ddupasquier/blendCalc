<script lang="ts">
	import Instagram from "$lib/assets/icons/Instagram/Instagram.svelte";
	import { resolve } from "$app/paths";
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import BreakfastBowlIllustration from "$lib/components/public/BreakfastBowlIllustration/BreakfastBowlIllustration.svelte";
	import PublicPageShell from "$lib/components/public/PublicPageShell/PublicPageShell.svelte";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import {
		GUIDES_INDEX_PAGE,
		HOMEMADE_RECIPE_NUTRITION_GUIDE,
		PUBLIC_GUIDES,
	} from "$lib/utils/guides/guideRoutes";
	import {
		calculateExampleRecipe,
		createExampleRecipeEntries,
	} from "$lib/utils/guides/homemadeRecipeExample";
	import type { LandingPageProps } from "./types";
	let { data }: LandingPageProps = $props();
	const example = calculateExampleRecipe(createExampleRecipeEntries());
</script>

<PublicPageShell next={data.next} variant="landing">
	<section class="landing-hero" aria-labelledby="landing-title">
		<div class="landing-copy">
			<h1 id="landing-title">What’s in the <span>food you make?</span></h1>
			<p class="landing-intro">
				A food label tells you about one ingredient. blendCalc helps you see the
				whole recipe. Add what you use, adjust the amounts, and see the
				calories, protein, and other nutrients without adding it all up
				yourself.
			</p>
			<div class="landing-actions">
				<ActionLink href="/mix">Calculate my recipe</ActionLink><a
					class="account-link"
					href={`${resolve("/auth")}?next=${encodeURIComponent(data.next)}`}
					>Sign in or create an account</a
				>
			</div>
			<p class="fine-print">No account needed. Sign in to save recipes.</p>
		</div>
		<figure class="sample-recipe" aria-label="Example breakfast bowl">
			<div class="sample-recipe__art"><BreakfastBowlIllustration /></div>
			<figcaption>
				<div class="recipe-title">
					<p class="fine-print">A worked example from our guide</p>
					<h2>Breakfast bowl</h2>
					<p>Oats, yogurt &amp; berries</p>
				</div>
				<div class="recipe-totals">
					<p class="recipe-basis">
						<span>Whole recipe · {example.servings} servings</span>
						<span>{example.grams} g</span>
					</p>
					<dl class="recipe-facts">
						<div>
							<dt>Energy</dt>
							<dd>
								{formatNutritionAmount(example.nutrients.energy)}
								<span>kcal</span>
							</dd>
						</div>
						<div>
							<dt>Protein</dt>
							<dd>
								{formatNutritionAmount(example.nutrients.protein)}
								<span>g</span>
							</dd>
						</div>
						<div>
							<dt>Fiber</dt>
							<dd>
								{formatNutritionAmount(example.nutrients.fiber)} <span>g</span>
							</dd>
						</div>
					</dl>
				</div>
				<div class="recipe-link">
					<p class="fine-print">USDA FoodData Central reference values</p>
					<a
						href={`${resolve(HOMEMADE_RECIPE_NUTRITION_GUIDE.path)}#worked-example-title`}
						>How this example is calculated <span aria-hidden="true">→</span></a
					>
				</div>
			</figcaption>
		</figure>
	</section>

	<section class="landing-features" aria-labelledby="features-title">
		<div class="features-intro">
			<p class="eyebrow">Smoothies, meal prep, and whatever’s for dinner</p>
			<h2 id="features-title">Build a recipe you’ll want to make again.</h2>
		</div>
		<dl>
			<div>
				<dt>Add your ingredients.</dt>
				<dd>
					Start from scratch or from a starter such as a smoothie or a salad.
					Search for a food or type in the numbers from its label, and use the
					amounts you actually cook with.
				</dd>
			</div>
			<div>
				<dt>Try a change.</dt>
				<dd>
					An extra spoonful of yogurt? A smaller portion of oats? Change an
					amount and see the new estimate for the whole recipe and for each
					serving.
				</dd>
			</div>
			<div>
				<dt>Save the good ones.</dt>
				<dd>
					Sign in to save a recipe and make it again. An account also keeps
					lists of what you have and what you need to buy.
				</dd>
			</div>
		</dl>
	</section>

	<section class="landing-guides" aria-labelledby="guides-title">
		<div class="landing-guides__intro">
			<h2 id="guides-title">New to the numbers?</h2>
			<p>Short guides that explain them, a few minutes each.</p>
			<a href={resolve(GUIDES_INDEX_PAGE.path)}
				>All guides <span aria-hidden="true">→</span></a
			>
		</div>
		<ul>
			{#each PUBLIC_GUIDES as guide (guide.path)}
				<li><a href={guide.path}>{guide.title}</a></li>
			{/each}
		</ul>
	</section>

	<aside class="landing-information" aria-label="Food information and privacy">
		<p>
			Food information can be incomplete, and a missing warning doesn’t mean a
			food is safe. Check the package and current recall notices. blendCalc
			doesn’t give medical or dietary advice.
		</p>
		<p>
			The calculator keeps your draft in this browser for up to 24 hours after
			your last change.
			<a href={resolve("/privacy")}>Privacy &amp; advertising choices</a>
		</p>
	</aside>

	<section class="landing-support" aria-labelledby="support-title">
		<h2 id="support-title">Support blendCalc</h2>
		<div class="landing-support__copy">
			<p>
				Finding blendCalc useful? You can help keep it going with a coffee.
				There’s no obligation, and donations don’t purchase ad-free access.
			</p>
			<div class="landing-support__links">
				<a href="https://buymeacoffee.com/dylandupasquier"
					>Support on Buy Me a Coffee <span aria-hidden="true">↗</span></a
				>
				<a href="https://www.instagram.com/blendcalc/" rel="me">
					<Instagram /> <span>Follow @blendcalc on Instagram</span>
				</a>
			</div>
		</div>
	</section>
</PublicPageShell>

<style lang="scss">
	@use "./page.scss";
</style>
