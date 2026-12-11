<script lang="ts">
	import Instagram from "$lib/assets/icons/Instagram/Instagram.svelte";
	import { resolve } from "$app/paths";
	import ActionLink from "$lib/components/common/buttons/ActionLink/ActionLink.svelte";
	import BreakfastBowlIllustration from "$lib/components/public/BreakfastBowlIllustration/BreakfastBowlIllustration.svelte";
	import PublicPageShell from "$lib/components/public/PublicPageShell/PublicPageShell.svelte";
	import { formatNutritionAmount } from "$lib/utils/food/nutrients/nutritionDisplay";
	import { HOMEMADE_RECIPE_NUTRITION_GUIDE } from "$lib/utils/guides/guideRoutes";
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
				<ActionLink href="/mix">Recipe calculator</ActionLink><a
					class="account-link"
					href={`${resolve("/auth")}?next=${encodeURIComponent(data.next)}`}
					>Sign in or create an account</a
				>
			</div>
			<p class="fine-print">
				No account needed. Try the example or calculate from your own food
				labels.
			</p>
		</div>
		<figure class="sample-recipe" aria-label="Example breakfast bowl">
			<div class="sample-recipe__art"><BreakfastBowlIllustration /></div>
			<figcaption>
				<div class="recipe-title">
					<div>
						<p class="fine-print">See how recipe amounts add up.</p>
						<h2>Breakfast bowl</h2>
						<p>Oats, yogurt &amp; berries</p>
					</div>
					<span class="recipe-weight">{example.grams} g</span>
				</div>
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
							{formatNutritionAmount(example.nutrients.protein)} <span>g</span>
						</dd>
					</div>
					<div>
						<dt>Fiber</dt>
						<dd>
							{formatNutritionAmount(example.nutrients.fiber)} <span>g</span>
						</dd>
					</div>
				</dl>
				<div class="recipe-link">
					<p class="fine-print">USDA FoodData Central reference values</p>
					<a href={resolve(HOMEMADE_RECIPE_NUTRITION_GUIDE.path)}
						>How this sample is calculated <span aria-hidden="true">→</span></a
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
				<dt>Find food and experiment.</dt>
				<dd>
					Search foods and enter label information in the calculator. Try one
					successful barcode lookup before signing in for ongoing scanning. An
					account also keeps what you have in Fridge and what you need in
					Shopping.
				</dd>
			</div>
			<div>
				<dt>Try a change.</dt>
				<dd>
					An extra spoonful of yogurt? A smaller portion of oats? Put your
					ingredients in a Mix and change the amounts to see what they
					contribute to the recipe’s nutrition.
				</dd>
			</div>
			<div>
				<dt>Save the good ones.</dt>
				<dd>
					Got your smoothie just right? Keep the recipe in Saved, mark it as a
					favorite, and come back to the same ingredients and amounts next time.
				</dd>
			</div>
		</dl>
	</section>

	<aside class="landing-information" aria-label="Food information and privacy">
		<p>
			Nutrition, allergen, recall, and food-preference information can be
			incomplete. Missing data or an absence of warnings does not mean a food is
			safe. Check the package and current recall notices. blendCalc doesn’t
			provide medical or dietary advice.
		</p>
		<p>
			The calculator keeps a temporary browser draft for recovery. Sign in to
			save recipes. Promotional email is optional; manage it in Profile. <a
				href={resolve("/privacy")}>Privacy &amp; advertising choices</a
			>
		</p>
	</aside>

	<div class="landing-maker">
		<section class="landing-support" aria-labelledby="support-title">
			<h2 id="support-title">Finding blendCalc useful?</h2>
			<a href="https://www.instagram.com/blendcalc/" rel="me">
				<Instagram /> <span>Follow @blendcalc on Instagram</span>
			</a>
			<p>
				You can help keep this independent project going by buying me a coffee.
				There’s no obligation, and donations don’t purchase ad-free access.
			</p>
			<a href="https://buymeacoffee.com/dylandupasquier"
				>Support on Buy Me a Coffee <span aria-hidden="true">↗</span></a
			>
		</section>
		<section class="landing-projects" aria-labelledby="projects-title">
			<h2 id="projects-title">More from ModernCraft</h2>
			<p>
				We make blendCalc—and tools that help other developers ship better
				software.
			</p>
			<dl>
				<div>
					<dt>
						<a href="https://ddupasquier.github.io/rehearsal-db/"
							>Rehearsal <span aria-hidden="true">↗</span></a
						>
					</dt>
					<dd>
						Catch database problems before your users do. Test changes against
						realistic data in a disposable local environment before you deploy.
					</dd>
				</div>
				<div>
					<dt>
						<a href="https://ddupasquier.github.io/rehearsal-db/vscode/"
							>Rehearsal for VS Code <span aria-hidden="true">↗</span></a
						>
					</dt>
					<dd>
						The same workflow, right in your editor. Review migrations, run
						checks, and see what needs attention without juggling terminal
						commands.
					</dd>
				</div>
			</dl>
		</section>
	</div>
</PublicPageShell>

<style lang="scss">
	@use "./page.scss";
</style>
