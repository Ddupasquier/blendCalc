<script lang="ts">
	import { resolve } from "$app/paths";
	import PublicArticle from "$lib/components/public/PublicArticle/PublicArticle.svelte";
	import { MODERNCRAFT_CONTACT_EMAIL } from "$lib/config/brand";
	import { HOMEMADE_RECIPE_NUTRITION_GUIDE } from "$lib/utils/guides/guideRoutes";
</script>

<PublicArticle heading="About blendCalc">
	{#snippet lead()}
		<p>
			blendCalc is a free recipe nutrition calculator. Add the foods you use,
			adjust the amounts, and see the calories, protein and other nutrients for
			the whole recipe and for each serving.
		</p>
	{/snippet}

	<section class="public-article__section" aria-labelledby="maker-title">
		<h2 id="maker-title">Who makes it</h2>
		<p>
			blendCalc is made by ModernCraft LLC, a small independent business in
			Oregon. ModernCraft also makes
			<a href="https://ddupasquier.github.io/rehearsal-db/">Rehearsal</a>, which
			helps developers test database changes against realistic data before they
			ship, and
			<a href="https://ddupasquier.github.io/rehearsal-db/vscode/"
				>Rehearsal for VS Code</a
			>, which brings the same checks into the editor.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="account-title">
		<h2 id="account-title">What you can do without an account</h2>
		<p>
			Search for a food or type in the numbers from its label, set the amounts
			and see the totals for the whole recipe and for each serving. You can also
			look up one product by scanning its barcode; after that, scanning needs an
			account, while search and label entry stay available. Sign in when you
			want to save recipes or keep lists of what you have and what you need to
			buy.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="numbers-title">
		<h2 id="numbers-title">Where the numbers come from</h2>
		<p>
			Every calculation starts from a nutrition record: values from a food
			database or from a package label you type in. blendCalc scales each
			ingredient to the amount you use, adds the ingredients together and
			divides by servings. When a value is missing, it tells you instead of
			counting it as zero.
			<a href={resolve(HOMEMADE_RECIPE_NUTRITION_GUIDE.path)}
				>See the method step by step</a
			>.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="limits-title">
		<h2 id="limits-title">What it can’t tell you</h2>
		<p>
			Nutrition, allergen and recall information can be incomplete, and a
			missing warning doesn’t mean a food is safe. Check the package and current
			recall notices. The numbers are estimates for comparing recipes and
			portions, not a lab analysis, and blendCalc doesn’t give medical or
			dietary advice.
		</p>
	</section>

	<section class="public-article__section" aria-labelledby="costs-title">
		<h2 id="costs-title">How it’s paid for</h2>
		<p>
			blendCalc is free to use. It may show ads to help cover its running costs;
			you can review your advertising choices on the
			<a href={resolve("/privacy")}>Privacy &amp; advertising</a> page.
		</p>
	</section>

	<section
		id="contact"
		class="public-article__section"
		aria-labelledby="contact-title"
	>
		<h2 id="contact-title">Contact</h2>
		<p>
			Questions, ideas or a correction? Email
			<a href={`mailto:${MODERNCRAFT_CONTACT_EMAIL}`}
				>{MODERNCRAFT_CONTACT_EMAIL}</a
			>, and please leave out private health information. You can also follow
			<a href="https://www.instagram.com/blendcalc/" rel="me"
				>@blendcalc on Instagram</a
			>.
		</p>
	</section>
</PublicArticle>
