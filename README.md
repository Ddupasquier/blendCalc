# blendCalc

<p align="center">
  <a href="https://www.blendcalc.food/">
    <img src="static/social-preview.png" width="1200" alt="blendCalc brand artwork: Know your food. Build with your goals. Organize ingredients, review food information, and save recipes." />
  </a>
</p>

<p align="center">
  <a href="https://www.blendcalc.food/mix"><img src="https://img.shields.io/badge/Try_the_calculator-No_sign--up-57A773?style=for-the-badge&amp;labelColor=1A1A2E" alt="Try the calculator · No sign-up" /></a>
  <a href="https://www.instagram.com/blendcalc/"><img src="https://img.shields.io/badge/Instagram-%40blendcalc-CB5C86?style=for-the-badge&amp;logo=instagram&amp;logoColor=white&amp;labelColor=1A1A2E" alt="Follow @blendcalc on Instagram" /></a>
  <a href="https://buymeacoffee.com/dylandupasquier"><img src="https://img.shields.io/badge/Support-Buy_Me_a_Coffee-F4B942?style=for-the-badge&amp;logo=buymeacoffee&amp;logoColor=white&amp;labelColor=1A1A2E" alt="Support Dylan on Buy Me a Coffee" /></a>
</p>

<p align="center">
  <a href="https://ddupasquier.github.io/blendCalc/">Read the docs</a>
  &nbsp;·&nbsp;
  <a href="#start-developing">Start developing</a>
  &nbsp;·&nbsp;
  <a href="https://hits.sh/github.com/Ddupasquier/blendCalc/blob/main/README.md/"><img src="https://hits.sh/github.com/Ddupasquier/blendCalc/blob/main/README.md.svg?style=flat-square&amp;label=README%20views&amp;color=57A773&amp;labelColor=1A1A2E" alt="Approximate README views, counted by Hits" title="Approximate badge loads, not unique visitors or app traffic" /></a>
</p>

**Explore what your food combinations provide.**

blendCalc is a recipe nutrition calculator for people experimenting with food. Combine
ingredients, adjust amounts, and see the nutrition available for your Mix. An account
also lets you organize foods you have in **Fridge**, foods you need in **Shopping List**,
and recipes you want to make again.

Food information depends on the evidence available. Nutrition uses available values and
flags gaps; a known subtotal is not a complete recipe total. Allergen and recall
information is not a guarantee of safety. Check the current package
label and official notices. Read the [User Guide](docs/user/README.md) for data limits,
[privacy](https://www.blendcalc.food/privacy), and sharing guidance.

## Quick Navigation

| Goal                   | Start here                                                                    |
| ---------------------- | ----------------------------------------------------------------------------- |
| Get a nutrition result | [Make Your First Mix](#make-your-first-mix)                                   |
| Understand the app     | [What The App Does](#what-the-app-does) and [User Guide](docs/user/README.md) |
| Run it locally         | [Start Developing](#start-developing)                                         |
| Choose a command       | [Command Guide](#command-guide)                                               |
| Find a source owner    | [Repository Map](#repository-map) and [Documentation](#documentation)         |
| Follow or support      | [Follow And Support](#follow-and-support)                                     |

## Make Your First Mix

1. Open the [calculator](https://www.blendcalc.food/mix) and choose **Add ingredient**.
   Guests can search for a food or enter its label information. Account users choose
   existing Fridge or Shopping items; add new foods on **Ingredients** first.
2. Set amounts and measures, then review how the combined nutrition changes.
3. Choose **Save recipe** to keep the result. Guests sign in or create an account,
   return to the Mix, and explicitly confirm the save.

No account is needed to calculate. Guests have one successful barcode lookup per
browser and temporary Mix recovery for up to 24 hours after their last change when
browser storage is available. An account is required for ingredient lists, further
scanning, and saved recipes. See [Make Your First Mix](docs/user/README.md#make-your-first-mix)
for the complete flow and recovery limits.

## What The App Does

| Task                | How blendCalc helps                                                            |
| ------------------- | ------------------------------------------------------------------------------ |
| Find food           | Search foods and products, scan a barcode, or enter label information.         |
| Organize food       | Save items to Fridge or Shopping List and move them as your needs change.      |
| Experiment          | Adjust a Mix's amounts, measures, nutrition goals, and serving view.           |
| Understand a result | Review available nutrition, source details, allergens, and recall information. |
| Reuse a combination | Save, reopen, and share recipes with an account.                               |

### See A Mix Take Shape

Add ingredients, adjust their amounts, and compare the resulting nutrition with your
goals. The Mix view brings your nutrient chart and recipe totals together.

![The blendCalc Mix view, with a nutrient chart comparing actual nutrition against goals and a recipe summary showing calories, protein, fiber, carbohydrates, and fat.](tests/e2e/applicationVisualRegression.spec.ts-snapshots/mix-desktop-chromium-darwin.png)

_Application screenshot with sample data and example nutrient targets._

## Technology

| Area                       | Primary tools                                                                    |
| -------------------------- | -------------------------------------------------------------------------------- |
| Application                | SvelteKit, Svelte 5, TypeScript, Sass                                            |
| Data and authentication    | Supabase Postgres, Auth, Storage, and RLS                                        |
| Food data                  | blendCalc catalog, USDA FoodData Central, Open Food Facts, and licensed datasets |
| Image and label processing | Sharp and Tesseract.js                                                           |
| Testing                    | Vitest, pgTAP, Playwright, and Svelte Check                                      |
| Deployment                 | Vercel                                                                           |

Source-specific rights and attribution are defined in [Data Source Licensing](docs/development/data-source-licensing.md).

## Start Developing

### Requirements

Use **Node.js 24** and **npm** with the committed lockfile. Docker is needed for the
disposable local database and authenticated browser tests, not for the documentation
site; those commands run the Supabase CLI that `npm install` locks, not a separately
installed one. Native builds additionally need the toolchains in
[Native Application](docs/development/environment.md#native-application).

### 1. Install Dependencies

```bash
nvm use 24
npm install
```

Install scripts are deny-by-default. Only reviewed versions in `package.json`'s
`allowScripts` may run; do not approve lifecycle scripts globally. See the
[dependency safety policy](docs/development/dev-rules/dev-rules.md#rule-dependency-supply-chain)
for audit and acceptance requirements.

### 2. Configure The Environment

Choose the environment for your task before starting the application. Follow
[Environment Configuration](docs/development/environment.md) for exact files and setup;
TEST values come from local services rather than copied production credentials.
Never commit environment values or prefix server secrets with `PUBLIC_` or `VITE_`.

| Environment                                    | Use and setup                                                                                                                                             |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TEST · port `5174`                             | Disposable local data and Quick QA login; follow [Database Testing](docs/development/database-testing.md) before `npm run dev:test`.                      |
| Rehearsal · port `5175`                        | Persistent local sandbox; follow the [Rehearsal environment](docs/development/environment.md#rehearsal-environment) setup and source-access requirements. |
| Production-connected development · port `5173` | Real hosted accounts and data; use only with the owner-only reviewed environment in [Environment Configuration](docs/development/environment.md).         |
| Documentation · port `4178`                    | `npm run docs`; no application credentials or database required.                                                                                          |

### 3. Run The App

For isolated application work, complete the TEST setup above, then run:

```bash
npm run dev:test
```

Open [http://localhost:5174](http://localhost:5174).

> [!IMPORTANT]
> `npm run dev` connects to **real production accounts and data** on port `5173`.
> Saves, edits, deletions, privileged actions, provider requests, and configured email
> side effects are real. Use TEST (`5174`) or Rehearsal (`5175`) for isolated work.

Hosted Auth configuration belongs in [Authentication](docs/development/authentication.md).
Deployment, secrets, and scheduled catalog-monitor enablement belong in their environment
and [schema](docs/development/supabase-schema.md#catalog-monitoring-and-food-safety) guides.

## Command Guide

`package.json` owns executable commands. Start with these routine entry points, then
follow the task-specific guide before running database or privileged operations.

### Development And Verification

| Command                              | Purpose                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `npm run dev:test`                   | Start the isolated TEST application after local setup.                                        |
| `npm run docs -- [dev\|build\|test]` | Preview, build, or test the documentation site.                                               |
| `npm run check`                      | Run TypeScript and Svelte diagnostics.                                                        |
| `npm run lint`                       | Check TypeScript, Svelte, and SCSS.                                                           |
| `npm run test:focused -- <path>`     | Run the Vitest coverage for a selected file or directory.                                     |
| `npm run test:affected`              | Run Vitest coverage affected by the branch and working tree, plus every `tests/config` guard. |
| `npm run build`                      | Create the production application build.                                                      |
| `npm run format -- <paths...>`       | Format selected source or documentation files.                                                |
| `npm run cleanup [-- --write]`       | Preview, or remove, local leftovers from finished work.                                       |

Use [Testing Strategy](docs/development/testing.md) to select checks and
[Browser Testing](docs/development/browser-testing.md) for browser coverage. Release
profiles and their evidence requirements stay in those guides.

### Database And QA

Read [Database Testing](docs/development/database-testing.md) for local services,
fixtures, resets, and verification. [Repository Scripts](scripts/README.md#linked-migration-delivery)
owns linked migration execution. Never reset a linked or production database; real
migration pushes require the exact reviewed migration source on remote `main`.

Local Supabase generated inputs and CLI state live separately from hosted links in
the primary checkout's ignored `.cache/local-supabase/<project-id>/`. Preserve project
IDs, ports, and persistent volumes; edit canonical configuration rather than generated
files.

### Data, Catalog, And Operations

Use [Repository Scripts](scripts/README.md) for imports, audits, backfills, native
commands, privileged actions, and release helpers. Read each executable's target and
write behavior before running it. A preview or dry run does not authorize a write.

## Repository Map

| Path                   | Responsibility                                                       |
| ---------------------- | -------------------------------------------------------------------- |
| `src/routes/`          | SvelteKit pages, layouts, endpoints, and route orchestration         |
| `src/lib/components/`  | Reusable and feature-owned UI components                             |
| `src/lib/utils/`       | Pure, browser-safe domain logic                                      |
| `src/lib/server/`      | Server-only persistence, policy, and external-source orchestration   |
| `src/styles/`          | App-wide semantic themes and design tokens                           |
| `supabase/migrations/` | Immutable migration history and forward-only schema changes          |
| `tests/`               | Vitest, Playwright, architecture, route, and database tests          |
| `scripts/`             | Audits, imports, seeds, backfills, QA data, and protected operations |
| `mobile/web/`          | Bundled local bootstrap for the native application shells            |
| `ios/` and `android/`  | Capacitor-managed native Xcode and Gradle projects                   |
| `capacitor.config.ts`  | Shared native application identifier and secure webview config       |
| `docs/user/`           | Product-facing help and feature guidance                             |
| `docs/development/`    | Tracked engineering rules, contracts, architecture, and operations   |

[Project Structure](docs/development/project-structure.md) owns exact file placement and
naming. [Data Architecture](docs/development/data-architecture.md) owns read, write,
cache, and external source boundaries.

## Documentation

[Browse the hosted documentation](https://ddupasquier.github.io/blendCalc/) or choose a
task in the [Documentation Map](docs/README.md).

| Reader or task                 | Start here                                                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Use the app                    | [User Guide](docs/user/README.md)                                                                                                           |
| Make a code change             | [Development Rules](docs/development/dev-rules/dev-rules.md), then the subject owner in the [Development Guide](docs/development/README.md) |
| Maintain a script              | [Repository Scripts](scripts/README.md)                                                                                                     |
| Work on the internal API       | [blendCalcAPI](docs/development/blendCalcAPI/README.md); app and API releases have independent [versions](docs/development/versioning.md)   |
| Preview or maintain these docs | [Maintaining the Documentation Site](docs/development/documentation-site.md)                                                                |

## Follow And Support

blendCalc is an independent project by [Dylan Dupasquier](https://github.com/Ddupasquier).

| Stay connected          | Where to go                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Try the app**         | [Open blendCalc](https://www.blendcalc.food/) and explore your food and recipes.                              |
| **Follow on Instagram** | [@blendcalc](https://www.instagram.com/blendcalc/) for app walkthroughs, food ideas, and development updates. |
| **Buy me a coffee**     | [Support Dylan on Buy Me a Coffee](https://buymeacoffee.com/dylandupasquier) to help keep the project going.  |
| **Share feedback**      | [Report a bug or suggest an improvement](https://github.com/Ddupasquier/blendCalc/issues).                    |

Support is optional. Donations do not purchase ad-free access.

<sub>The README counter measures approximate badge loads through <a href="https://hits.sh/github.com/Ddupasquier/blendCalc/blob/main/README.md/">Hits</a>. It does not measure unique visitors or usage of the blendCalc app.</sub>
