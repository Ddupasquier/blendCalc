# blendCalc

<p align="center">
  <img src="docs/assets/brand-kit/8-github/blendCalc-github-banner-animated.gif" width="1200" alt="The blendCalc logo: a lowercase b with a stained-glass leaf, which lands in a splash of the brand colors." />
</p>

Calculate nutrition for homemade recipes, per serving or for the whole batch.
Search for foods or enter label values, then change the amounts to see how the
calories, protein, fiber and other nutrients add up.

<p align="center">
  <a href="https://www.blendcalc.food/">
    <img src="static/social-preview.png" width="1200" alt="blendCalc compares the nutrients in a recipe with your goals and highlights food warnings." />
  </a>
</p>

<p align="center">
  <a href="https://www.blendcalc.food/mix"><img src="https://img.shields.io/badge/Try_the_calculator-No_sign--up-57A773?style=for-the-badge&amp;labelColor=1A1A2E" alt="Try the calculator · No sign-up" /></a>
</p>

<p align="center">
  <a href="https://ddupasquier.github.io/blendCalc/user/">User guide</a>
  &nbsp;·&nbsp;
  <a href="https://www.blendcalc.food/guides">Nutrition guides</a>
  &nbsp;·&nbsp;
  <a href="#start-developing">Start developing</a>
</p>

## Make your first recipe

You can calculate without an account.

1. **Open the [calculator](https://www.blendcalc.food/mix).** Answer **What are you
   making?** with a starter such as **Smoothie** or **Salad**, or choose **Start from
   scratch**. Nothing counts until you choose, and **Start over** asks before it
   clears a recipe.
2. **Add food and adjust amounts.** Use **Add a food** to search, tap a popular food
   or scan a barcode, then tap a food to change how much goes in. Compare the whole
   recipe with one serving. Signed in? Add new foods to **Ingredients** first, then
   pick them from **Fridge** or **Shopping List**.
3. **Save it if you like it.** Choose **Save recipe**. If prompted, sign in or
   create an account, return to your recipe and confirm the save.

![The signed-in recipe editor shows ingredient amounts on the left and nutrition totals for the whole recipe on the right.](tests/e2e/applicationVisualRegression.spec.ts-snapshots/mix-desktop-chromium-darwin.png)

_Change an ingredient’s amount to update the recipe totals._

A **Known subtotal** leaves out missing values. Check the current package label
and recall notices, even when you see no warning. The [user guide](docs/user/README.md)
explains nutrition gaps, guest drafts, barcode limits and sharing.
See [Privacy & advertising](https://www.blendcalc.food/privacy) for data choices.

## Start developing

blendCalc uses SvelteKit, TypeScript and Supabase. Use Node.js 24 and npm with
the committed lockfile. Keep the project’s [install script restrictions](docs/development/dev-rules/dev-rules.md#rule-dependency-supply-chain)
in place.

```bash
nvm use 24
npm install
```

**Docs only?** Run `npm run docs` and open [localhost:4178](http://localhost:4178).
You can preview the docs without Docker or app credentials.

> [!IMPORTANT]
> **`npm run dev` connects to real production accounts and data.** Changes,
> deletions and email sends can affect real people. Use the isolated TEST
> environment for local work.

For the app, start Docker and follow the [local database guide](docs/development/database-testing.md#first-run).
From the repository root, run the following commands and open [localhost:5174](http://localhost:5174).

```bash
npm run db:test -- start
npm run dev:test
```

[Development guide](docs/development/README.md) ·
[Commands](docs/development/README.md#command-guide) ·
[Repository map](docs/development/README.md#repository-map) ·
[Data sources and licensing](docs/development/data-source-licensing.md)

## Follow and support

Dylan Dupasquier builds blendCalc through ModernCraft LLC in Oregon.
[Contact Dylan](https://www.blendcalc.food/about#contact) with questions, feedback or a correction.
Please leave out private health information.

<p align="center">
  <a href="https://www.linkedin.com/company/blendcalc/"><img src="https://img.shields.io/badge/LinkedIn-blendCalc-0A66C2?style=for-the-badge&amp;labelColor=1A1A2E" alt="Follow blendCalc on LinkedIn" /></a>
  <a href="https://buymeacoffee.com/dylandupasquier"><img src="https://img.shields.io/badge/Support-Buy_Me_a_Coffee-F4B942?style=for-the-badge&amp;logo=buymeacoffee&amp;logoColor=white&amp;labelColor=1A1A2E" alt="Support Dylan on Buy Me a Coffee" /></a>
</p>

Donations support development and do not purchase ad-free access.

<p align="center">
  <a href="https://hits.sh/github.com/Ddupasquier/blendCalc/blob/main/README.md/"><img src="https://hits.sh/github.com/Ddupasquier/blendCalc/blob/main/README.md.svg?style=flat-square&amp;label=README%20views&amp;color=57A773&amp;labelColor=1A1A2E" alt="Approximate README views, counted by Hits" title="Approximate badge loads, not unique visitors or app traffic" /></a>
</p>

<sub>The counter estimates how often the badge loads. It doesn’t count unique readers or app visits.</sub>
