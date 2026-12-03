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

**A home for your ingredients, nutrition goals, and recipes.**

blendCalc helps you organize food, understand nutrition, and build combinations around
your goals—from smoothies and shakes to everyday meals. Search foods, keep track of
your Fridge and Shopping List, and turn a Mix into a reusable Recipe. Review available
recall information, allergen disclosures, and dietary details alongside the food data.

> [!NOTE]
> **In active development · pre-MVP.** Food information depends on the evidence available.
> Missing information stays missing, source attribution stays attached, and external
> providers contribute fields without becoming blanket authorities.

## Quick Navigation

| Goal                               | Start here                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| Explore the app                    | [What The App Does](#what-the-app-does) and [See A Mix Take Shape](#see-a-mix-take-shape) |
| See what it is built with          | [Technology](#technology)                                                                 |
| Follow or support the project      | [Follow And Support](#follow-and-support)                                                 |
| Run the app locally                | [Start Developing](#start-developing)                                                     |
| Find a maintained command          | [Command Guide](#command-guide)                                                           |
| Understand repository ownership    | [Repository Map](#repository-map)                                                         |
| Find rules or domain documentation | [Documentation](#documentation) and the [Documentation Map](docs/README.md)               |

## What The App Does

| Area                       | Capability                                                                                                                                                             |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Find food**              | Search generic foods, packaged products, and the approved blendCalc catalog; scan barcodes; and combine complementary source data field by field.                      |
| **Organize food**          | Keep account-backed Fridge and Shopping List items mutually exclusive and easy to move.                                                                                |
| **Build and save**         | Create a Mix with serving controls, explicit nutrition goals, warnings, and suggestions, then save reusable Recipes without overwriting the original unless requested. |
| **Understand food**        | Review nutrition, ingredients, allergens, dietary details, package disclosures, source history, images, and active recall information when that evidence exists.       |
| **Personalize and review** | Save profile and food-preference settings, submit image or label evidence, and expose permission-scoped review and operations tools to elevated roles.                 |

### See A Mix Take Shape

Add ingredients, adjust their amounts, and compare the resulting nutrition with your
goals. The Mix view brings your nutrient chart and recipe totals together.

![The blendCalc Mix view, with a nutrient chart comparing actual nutrition against goals and a recipe summary showing calories, protein, fiber, carbohydrates, and fat.](tests/e2e/applicationVisualRegression.spec.ts-snapshots/mix-desktop-chromium-darwin.png)

_Actual application screenshot with sample data. The nutrient targets shown are an
example configuration._

## Technology

| Area                       | Primary tools                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Application                | SvelteKit, Svelte 5, TypeScript, Sass                                                                                  |
| Data and authentication    | Supabase Postgres, Auth, Storage, and RLS                                                                              |
| Food data                  | blendCalc catalog, USDA FoodData Central, Open Food Facts, imported national datasets, and licensed specialist sources |
| Image and label processing | Sharp and Tesseract.js                                                                                                 |
| Testing                    | Vitest, pgTAP, Playwright, and Svelte Check                                                                            |
| Deployment                 | Vercel                                                                                                                 |

## Start Developing

### Requirements

- **Node.js 24.** `.nvmrc`, `.node-version`, `package.json`, and the command preflight
  enforce this major.
- **npm.** The committed `package-lock.json` is the dependency source of truth.
- **Docker and the Supabase CLI** only when running the disposable local database or
  authenticated browser tests.
- **Xcode, Android Studio, and JDK 17 or newer** only when building the native iOS or
  Android shells.

### 1. Install Dependencies

```bash
npm install
```

Dependency install scripts are deny-by-default. Reviewed package versions are listed in
`package.json` under `allowScripts`; do not approve new lifecycle scripts globally.

Run `node scripts/operations/quality/audit_dependencies.mjs` to show the full security
audit and enforce the [dependency safety policy](docs/development/dev-rules/dev-rules.md#rule-dependency-supply-chain).
Any temporary acceptance is explicit, narrowly pinned and expires automatically; it
does not mean the vulnerability is fixed. Raw `npm audit` still shows every finding.

### 2. Configure The Environment

Ordinary development on port `5173` uses the real hosted BlendCalc application and API
projects. Its exact allowlist lives in the ignored, owner-only repository-root `.env`;
start from `config/environments/production-development.example.env`. Vite does not
layer ambient repository dotenv files—the maintained launcher reads only that reviewed
contract. Use Rehearsal on port `5175` whenever changes must not affect production.

Manually configured runtimes have consumer-specific key-name templates under
`config/environments/` so Edge Function, Vercel, Rehearsal, and privileged-operation
variables do not leak into environments that never consume them. TEST values are
generated from local services instead of copied from examples.
See [Environment Configuration](docs/development/environment.md) for the file map,
deployment ownership, and synchronization workflow. Never prefix a server secret with
`PUBLIC_` or `VITE_`; ignored value files must never be committed.

See [Authentication](docs/development/authentication.md) for the complete hosted Auth
configuration and verification checklist.

The scheduled catalog monitor also requires Vault values named
`blendcalc_project_url` and `blendcalc_catalog_monitor_cron_secret`. Keep the monitor's
database setting disabled until the deployed Edge Function and matching secret pass a
manual smoke run. The full table, retry, and enablement contract is documented in
[Supabase Schema](docs/development/supabase-schema.md#catalog-monitoring-and-food-safety).

### 3. Run The App

> [!IMPORTANT]
> `npm run dev` connects to **real production accounts and data** on port `5173`.
> Saves, edits, deletions, privileged actions, provider requests, and configured email
> side effects are real. Use TEST (`5174`) or Rehearsal (`5175`) for isolated work.

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The isolated test application uses port `5174`
and is started with `npm run dev:test`.

Rehearsal uses port `5175`; its active configuration is
[`rehearsal.config.mjs`](rehearsal.config.mjs), beside `package.json`.
Before its real Google sign-in flow can run, create the
dedicated local OAuth file described in
[`docs/development/environment.md`](docs/development/environment.md#rehearsal-environment).
Rehearsal opens ordinary Google and email/password sign-in directly; the Quick QA
account picker belongs only to TEST on port `5174`. A production refresh preserves the approved owner's private application
state and exact public catalog while keeping all database and Storage mutations local.

## Command Guide

`package.json` is the executable command source of truth. The tables below list the
stable commands intended for direct use; npm lifecycle helpers such as `predev` are
intentionally omitted.

### Development And Verification

<details>
<summary><strong>Show development, mobile, and verification commands</strong></summary>

| Command                                                                    | Purpose                                                                                     |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `npm run dev`                                                              | Start production-connected development on port `5173`.                                      |
| `npm run dev:local`                                                        | Explicit form of the production-connected development command.                              |
| `npm run dev:test`                                                         | Start port `5174` with disposable Supabase and Quick QA login.                              |
| `npm run dev:test:auth`                                                    | Start port `5174` with the official local Turnstile test widget.                            |
| `npm run rehearsal -- open`                                                | Open the verified sandbox on `http://localhost:5175`; Ctrl+C or Ctrl+Z closes only the app. |
| `npm run docs -- [dev\|build\|test]`                                       | Preview docs at `http://localhost:4178` (default), build pages, or test them.               |
| `npm run mobile:sync`                                                      | Copy the bundled mobile bootstrap and synchronize both native projects.                     |
| `npm run mobile:open -- ios`                                               | Open the generated iOS project in Xcode.                                                    |
| `npm run mobile:open -- android`                                           | Open the generated Android project in Android Studio.                                       |
| `npm run mobile:doctor`                                                    | Check the local Capacitor and native toolchains.                                            |
| `npm run build`                                                            | Create the production build.                                                                |
| `npm run verify:vercel-routes`                                             | Verify generated parameterized API routes after a production build.                         |
| `npm run preview`                                                          | Preview the production build.                                                               |
| `npm run check`                                                            | Run TypeScript and Svelte diagnostics.                                                      |
| `npm run check:watch`                                                      | Keep TypeScript and Svelte diagnostics running while editing.                               |
| `npm run check:auth`                                                       | Validate authentication environment and endpoint configuration.                             |
| `npm run auth:configure-hosted -- --turnstile\|--smtp\|--templates`        | Apply one explicit hosted Supabase Auth setting.                                            |
| `npm run lint`                                                             | Run the maintained TypeScript, Svelte, and SCSS lint contract.                              |
| `npx eslint . --cache --cache-location .cache/eslint`                      | Include tracked migration warnings while auditing code.                                     |
| `npm run format -- <paths...>`                                             | Apply the maintained Prettier layout to selected source or documentation.                   |
| `npm run format:check`                                                     | Verify newly added supported files match the maintained layout.                             |
| `npm run format:check:all`                                                 | Audit remaining legacy formatting debt without rewriting it.                                |
| `npm run resources:check`                                                  | Report local disk, swap, and process memory without blocking work.                          |
| `npm test`                                                                 | Run the non-browser Vitest suite with compact output.                                       |
| `npm run test:affected`                                                    | Run Vitest files related to the current branch and working-tree changes.                    |
| `npm run test:focused -- <path>`                                           | Run one focused Vitest file or directory in its configured runtime.                         |
| `npm run test:watch -- <path>`                                             | Run focused Vitest checks in watch mode.                                                    |
| `npm run test:e2e`                                                         | Run the optional broader authenticated Playwright diagnostic tiers.                         |
| `npm run test:e2e:affected`                                                | Prepare and run browser specs selected from changed feature ownership.                      |
| `npm run test:e2e -- --project=desktop-chromium --project=mobile-chromium` | Run desktop Chromium plus compact/touch Chromium coverage.                                  |
| `npm run test:e2e -- --grep @compatibility`                                | Run tagged compatibility smoke coverage across maintained projects.                         |
| `PLAYWRIGHT_EXHAUSTIVE_MATRIX=true npm run test:e2e`                       | Run every browser scenario in every maintained project.                                     |
| `npm run test:e2e:prepare && npm run test:e2e:server`                      | Prepare Supabase and keep one test build running on port `5174`.                            |
| `npm run test:e2e:headed`                                                  | Run desktop Chromium in a visible browser.                                                  |
| `npm run test:e2e:ui`                                                      | Open Playwright's interactive test explorer.                                                |
| `npm run test:e2e:update`                                                  | Review and update tracked Chromium visual snapshots.                                        |
| `npm run test:e2e:install`                                                 | Install Chromium, Firefox, and WebKit for Playwright.                                       |
| `npm run verify:quick`                                                     | Show source checks and affected Vitest in the live dashboard.                               |
| `npm run verify:feature`                                                   | Run source gates plus affected Vitest and browser coverage.                                 |
| `npm run verify:release`                                                   | Run source/build, affected tests and Chromium/WebKit release smoke.                         |
| `npm run verify:promotion`                                                 | Reuse a fresh Release Check for an identical clean promoted tree.                           |
| `npm run verify:nightly`                                                   | Run the weekly/manual exhaustive verification profile.                                      |

Use the [Testing Strategy](docs/development/testing.md) to choose a test layer. Browser
setup lives in [Browser Testing](docs/development/browser-testing.md); database fixtures
and personas live in [Database Testing](docs/development/database-testing.md).

</details>

### Database And QA

Local Supabase commands keep their generated inputs and CLI state in the primary
checkout's ignored `.cache/local-supabase/<project-id>/`, separate from hosted links.
Project IDs, ports and persistent volumes stay unchanged; edit config and templates
in their canonical source, not the generated directory.

> [!WARNING]
> Never reset a linked or production database. Real migration pushes fail closed unless
> the exact migration source already exists on remote `main`.

<details>
<summary><strong>Show Supabase, Rehearsal, and QA commands</strong></summary>

| Command                                                                                                                                        | Purpose                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `npm run db:test -- start`                                                                                                                     | Start local Supabase and repair missing QA baseline data.                                                           |
| `npm run db:test -- reset`                                                                                                                     | Recreate the exact local QA baseline.                                                                               |
| `npm run db:test -- verify`                                                                                                                    | Recreate and test local Supabase, then stop owned services.                                                         |
| `npm run db:test -- status`                                                                                                                    | Show local Supabase service status.                                                                                 |
| `npm run db:test -- stop`                                                                                                                      | Stop local Supabase.                                                                                                |
| `npm run db:local -- start`                                                                                                                    | Start local Supabase without resetting developer data.                                                              |
| `npm run db:local -- status`                                                                                                                   | Show local application Supabase endpoints.                                                                          |
| `npm run db:local -- stop`                                                                                                                     | Stop local Supabase while retaining developer data.                                                                 |
| `npm run rehearsal -- source plan`                                                                                                             | Preview the reviewed primary source access; performs no copy.                                                       |
| `npm run rehearsal -- source apply --confirm-source-access=<sha256>`                                                                           | Validate the exact reviewed reader and save its temporary credential.                                               |
| `npm run rehearsal -- baseline refresh`                                                                                                        | Sanitize and activate a baseline without resetting the runtime or pruning older copies.                             |
| `npm run rehearsal -- source retire`                                                                                                           | Preview retirement; apply only with its exact `--confirm-source-retirement=<sha256>`.                               |
| `npm run rehearsal -- start`                                                                                                                   | Start or restore the persistent sanitized Rehearsal runtime.                                                        |
| `npm run rehearsal -- reset`                                                                                                                   | Recreate Rehearsal from the active immutable baseline.                                                              |
| `npm run rehearsal -- status`                                                                                                                  | Show local Rehearsal endpoints and baseline identity.                                                               |
| `npm run rehearsal -- stop`                                                                                                                    | Stop Rehearsal while retaining its local database volume.                                                           |
| `npm run rehearsal -- discard`                                                                                                                 | Remove only the disposable Rehearsal runtime volume.                                                                |
| `npm run rehearsal -- candidates`                                                                                                              | List migrations after the immutable baseline prefix.                                                                |
| `npm run rehearsal -- migrate`                                                                                                                 | Apply the exact confirmed candidate-migration receipt.                                                              |
| `npm run rehearsal -- verify`                                                                                                                  | Verify artifact, migration, runtime, and project invariants.                                                        |
| `npm run rehearsal -- run`                                                                                                                     | Reset, migrate, and verify Rehearsal as one fail-closed workflow.                                                   |
| `node scripts/operations/database/verify_local_migration_history.mjs`                                                                          | Verify installed migration statements against local source.                                                         |
| `npm run rehearsal -- doctor`                                                                                                                  | Report whether the package-shaped Rehearsal contract is ready.                                                      |
| `npm run rehearsal -- explain`                                                                                                                 | Print the immutable local execution plan without changing state.                                                    |
| `npm run rehearsal -- run --dry-run`                                                                                                           | Return the same plan through the run surface without side effects.                                                  |
| `npm run rehearsal -- inspect baseline`                                                                                                        | Inspect verified baseline provenance without exposing row data.                                                     |
| `npm run rehearsal -- inspect migrations`                                                                                                      | Explain represented, applied, and candidate migration identities.                                                   |
| `node scripts/operations/quality/prove_local_application.mjs`                                                                                  | Test an already-running isolated app using explicit local service variables; the package invokes this during `run`. |
| `npm run supabase -- <args>`                                                                                                                   | Run the repository-installed Supabase CLI.                                                                          |
| `npm run blendCalcAPI:db -- start`                                                                                                             | Start the isolated local API publication database.                                                                  |
| `npm run blendCalcAPI:db -- status`                                                                                                            | Show the isolated local API database endpoints.                                                                     |
| `npm run blendCalcAPI:db -- reset`                                                                                                             | Replay the isolated API publication migrations locally.                                                             |
| `npm run blendCalcAPI:db -- test`                                                                                                              | Run isolated API publication database policy tests.                                                                 |
| `npm run blendCalcAPI:db -- stop`                                                                                                              | Stop the isolated local API publication database.                                                                   |
| `npm run blendCalcAPI:db:push -- --dry-run`                                                                                                    | Preview isolated hosted API-database migrations.                                                                    |
| `npm run blendCalcAPI:db:push`                                                                                                                 | Apply reviewed isolated migrations with confirmation.                                                               |
| `npm run blendCalcAPI:db:types`                                                                                                                | Generate isolated publication-database TypeScript types.                                                            |
| `node scripts/operations/recovery/run_blendcalc_api_recovery_drill.mjs --backup-dir=<absolute-path>`                                           | Restore and verify both database tiers in disposable local stacks.                                                  |
| `npm run db:link`                                                                                                                              | Link the CLI to the configured blendCalc Supabase project.                                                          |
| `npm run db:new -- <name>`                                                                                                                     | Create a forward-only migration.                                                                                    |
| `npm run db:push:dry`                                                                                                                          | Preview linked migrations without applying them.                                                                    |
| `npm run db:push`                                                                                                                              | Confirm and apply migrations already reviewed on remote `main`.                                                     |
| `npm run db:push:auto`                                                                                                                         | Apply the same reviewed migrations without another prompt.                                                          |
| `npm run db:lint`                                                                                                                              | Run linked Supabase database linting.                                                                               |
| `npm run db:types`                                                                                                                             | Regenerate linked Supabase TypeScript types.                                                                        |
| `node scripts/qa/database/run_deterministic_qa.mjs`                                                                                            | Run safe, read-only deterministic hosted data checks.                                                               |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_catalog_submission.mjs seed <email> <mode>`          | Add disposable local catalog review fixtures.                                                                       |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_catalog_submission.mjs cleanup <email>`              | Remove those catalog fixtures.                                                                                      |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_image_moderation_submission.mjs seed <email> <mode>` | Add disposable local image-review fixtures.                                                                         |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_image_moderation_submission.mjs cleanup <email>`     | Remove those image fixtures.                                                                                        |

</details>

### Data, Catalog, And Operations

Writing commands are deliberately not implied by their preview examples. Read
[Repository Scripts](scripts/README.md) before running imports, seeds, backfills,
privileged operations, or direct `node scripts/...` workflows.

<details>
<summary><strong>Show data, catalog, and operations commands</strong></summary>

| Command                                                                                                     | Purpose                                                                                                   |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `npm run import:nutrition:cnf -- --dry-run`                                                                 | Validate the Canadian Nutrient File import without writing.                                               |
| `npm run import:nutrition:cofid -- --dry-run`                                                               | Validate the UK CoFID import without writing.                                                             |
| `node scripts/audits/catalog/audit_blendCalcAPI_catalog_readiness.mjs`                                      | Audit blendCalcAPI publication readiness and field lineage.                                               |
| `node scripts/audits/catalog/audit_blendCalcAPI_catalog_readiness.mjs --json`                               | Reassess active products and print machine-repair, review, and unresolved readiness ownership as JSON.    |
| `node scripts/audits/catalog/audit_blendCalcAPI_response_performance.mjs`                                   | Measure authenticated product, category, search, and browser-cached repeat response budgets.              |
| `node scripts/audits/catalog/audit_blendCalcAPI_payload_sizes.mjs`                                          | Measure authenticated blendCalcAPI response sizes without changing catalog data.                          |
| `node scripts/audits/food-sources/report_product_source_quality.mjs`                                        | Report stored provider coverage, reliability, and request cost.                                           |
| `node scripts/audits/food-sources/audit_open_food_facts_nutrient_mappings.mjs`                              | Reconcile Open Food Facts taxonomy and anonymous observed key/unit identities with mapping review status. |
| `node scripts/seeds/nutrition/seed_open_food_facts_nutrient_mapping_candidates.mjs`                         | Preview observed Open Food Facts identities with cautious canonical review candidates.                    |
| `node scripts/generators/api/generate_api_structures.mjs`                                                   | Regenerate documentation-only provider payload references.                                                |
| `node scripts/operations/users/moderate_user.mjs ...`                                                       | Run privileged role or account operations.                                                                |
| `node scripts/operations/catalog/purge_catalog_product.mjs preview <UPC>`                                   | Preview every Supabase record selected for a catalog product purge.                                       |
| `node scripts/operations/catalog/purge_catalog_product.mjs apply <UPC> --confirm=<UPC> --reason="<reason>"` | Delete the confirmed product graph from local Supabase; add `--hosted` only for an intentional live run.  |
| `node scripts/operations/blendCalcAPI/manage_blendCalcAPI_publication.mjs ...`                              | Review concerns and manage reversible blendCalcAPI publication holds.                                     |
| `npm run version:check`                                                                                     | Verify Node, app, build, API, OpenAPI, test, and documentation versions.                                  |
| `npm run version:bump -- patch\|minor\|major`                                                               | Update application version files without committing or tagging.                                           |

</details>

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

**[Browse the BlendCalc documentation](https://ddupasquier.github.io/blendCalc/)**

Preview the documentation site with `npm run docs`, then open
[http://localhost:4178](http://localhost:4178). Build it with `npm run docs -- build`.
No application credentials or database are needed.

Start with the [Documentation Map](docs/README.md). It identifies the one maintained
owner for each subject so rules, contracts, schema details, and QA instructions do not
drift into duplicate copies.

| Before changing...           | Read                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| Anything                     | [Development Rules](docs/development/dev-rules/dev-rules.md)                                             |
| A specific feature or system | The task-specific owner in the [Documentation Map](docs/README.md)                                       |
| blendCalcAPI v1              | [blendCalcAPI](docs/development/blendCalcAPI/README.md) and [Versioning](docs/development/versioning.md) |

The internal API overview and OpenAPI entry point are in
[blendCalcAPI](docs/development/blendCalcAPI/README.md). Application and API releases
are versioned independently as documented in
[Versioning](docs/development/versioning.md).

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
