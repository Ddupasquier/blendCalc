# Project Structure

## Purpose

This is the canonical ownership map for blendCalc. Put a file with the code that owns
it, not in a generic folder that merely describes what kind of file it is.

Visual implementation and token selection follow the Ingredients-derived system in
[`style-guide.md`](style-guide.md).

## Quick Navigation

| Area                    | Sections                                                                                                                         |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Change isolation        | [Feature Branches](#feature-branches)                                                                                            |
| Application placement   | [Application Source](#application-source), [Components](#components), [Routes](#routes), and [Domain Logic](#domain-logic)       |
| Naming and verification | [Naming](#naming) and [Tests](#tests)                                                                                            |
| Supporting material     | [Repository Root](#repository-root), [Infrastructure](#infrastructure), [Scripts](#scripts), and [Documentation](#documentation) |
| Final placement check   | [Ownership Check](#ownership-check)                                                                                              |

## Feature Branches

The authoritative branch gate is [Development Rules: Branch And Delivery
Workflow](dev-rules/dev-rules.md#branch-and-delivery-workflow). Apply it before deciding
where any file belongs:

1. Start every tracked change on a short-lived feature branch created from current
   `staging`. “Feature branch” includes focused fix, refactor, documentation, test,
   migration, dependency, script, and maintenance branches.
2. Keep the local branch inspectable during implementation and review. An unchanged
   upstream branch is unnecessary before editing; publish approved content only under
   the [delivery authority](dev-rules/dev-rules.md#rule-delivery-authority) and verify
   the origin branch at delivery.
3. Give the branch one plain-English responsibility and a matching prefix such as
   `feat/`, `fix/`, `refactor/`, `docs/`, `test/`, or `chore/`. When a tracker item
   owns the work, use `<type>/<ID>-<short-description>`, such as
   `fix/42-browser-title`. Do not invent an ID for unticketed maintenance.
4. Use the primary repository checkout for normal development and review. When it is
   clean, switch it to the focused branch and run localhost from that same directory.
5. Before acting on another prompt, verify that its outcome belongs to the active
   branch. If it does not and the primary checkout is clean, switch to a separate branch
   before editing. Do not create an auxiliary worktree for ordinary branch isolation.
6. When the primary checkout contains unrelated uncommitted work that must remain
   untouched, preserve it in place and create an auxiliary Git worktree from `staging`.
   An auxiliary checkout is also acceptable for explicitly requested simultaneous work
   or a documented temporary integration/release candidate. Do not move, stash, discard,
   or absorb unrelated changes.
7. For a necessary auxiliary worktree, link required ignored environment files from the
   primary checkout only after verifying each source is ignored and each target is
   absent. Never copy, move, print, or overwrite secret values.
8. Do not edit tracked content directly on `staging` or `main`. Those branches are
   integration and release boundaries, not development workspaces.

Read-only investigation does not require a branch. Creating a branch or worktree does
not authorize a commit, content push, merge, deployment, or database change. Publishing
a branch pointer is optional setup, not permission to push changed content.

## Repository Root

The root contains only conventional ecosystem entry points and files that must remain
immediately discoverable. Environment key-name templates are grouped under
`config/environments/`; secret-bearing dotenv files remain ignored but visible for
normal maintenance, while generated Rehearsal state is selectively hidden in the
repository-owned VS Code Explorer settings.

| Root owner                     | Files                                                                                                    | Classification and reason                                                                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Onboarding and agent discovery | `README.md`, `AGENTS.md`                                                                                 | Keep at root so people and supported agent tooling find the governing entry point immediately. `AGENTS.md` remains machine-local and untracked. |
| Package and runtime            | `package.json`, `package-lock.json`, `.npmrc`, `.nvmrc`, `.node-version`                                 | Keep at root for npm and runtime-manager discovery. Both Node selectors intentionally enforce Node 24 for different tools.                      |
| SvelteKit and TypeScript       | `vite.config.ts`, `tsconfig.json`                                                                        | SvelteKit 3 configuration lives in the Vite plugin. Vite accepts only the explicit process environment supplied by launchers or deployment.     |
| Quality tools                  | `eslint.config.js`, `stylelint.config.js`, `playwright.config.ts`, `.prettierrc.json`, `.prettierignore` | Keep at conventional discovery paths; relocating them would require fragile wrapper arguments or reduce editor compatibility.                   |
| Sandbox tool                   | `rehearsal.config.mjs`                                                                                   | Keep the active, reviewed configuration beside `package.json` for package discovery and easy maintenance.                                       |
| Deployment and native shells   | `vercel.json`, `capacitor.config.ts`                                                                     | Keep at the root expected by Vercel and Capacitor.                                                                                              |
| Repository metadata            | `.gitignore`                                                                                             | Keep at Git's conventional root location.                                                                                                       |
| Editor integration             | `.vscode/settings.json`, `.vscode/tasks.json`                                                            | Track only shared Node-terminal, focused Explorer, and verification-task behavior. Other workspace state remains ignored.                       |

Downloaded OCR language models, build output, test reports, local databases, Rehearsal
artifacts, and dotenv values are generated state rather than root architecture. They
must remain ignored and must not become tracked placeholders.

## Application Source

```text
src/
├── app.scss                 Global base styles only
├── hooks.server.ts          App-wide server hooks
├── lib/
│   ├── blendCalcAPI/        Versioned blendCalcAPI contracts and client-safe request helpers
│   ├── assets/icons/        Reusable icon components in namesake folders
│   ├── components/          Reusable and feature UI
│   ├── config/              Small, stable app configuration shared across domains
│   ├── server/              Server-only domain services and persistence
│   ├── supabase/            Supabase client construction
│   ├── types/               Generated or genuinely cross-domain types
│   └── utils/               Pure domain logic grouped by feature
│       └── animation/       Shared motion timing, accessibility, and reusable behaviors
├── routes/                  URL routes, loading, and high-level orchestration
└── styles/
    ├── _patterns.scss       Named looks shared by several components
    ├── _themes.scss         Runtime light/dark semantic color values
    ├── _variables.scss      App-wide SCSS design-token roles only
    └── _workspace.scss      Shared desktop dimensions and breakpoints
```

SvelteKit owns every application and API route. Do not add a top-level Vercel `api/`
source-function directory: it can shadow parameterized SvelteKit API routes in the
deployed routing table. Route-specific Vercel runtime limits belong in the owning
SvelteKit route configuration, while application policy and processing remain under
`src/lib/server/<domain>` so local and hosted paths share the same behavior.

`src/env.ts` declares the existing application environment variables for SvelteKit 3,
including their browser/server and static/runtime boundaries. It contains no values;
consumer templates and maintained launchers retain environment ownership.
`src/params.ts` owns the signed-integer and UUID route matchers. Vite and TypeScript
explicitly retain the existing `$lib` project alias; no deprecated framework alias
configuration or second library tree is needed.

## Components

Every component owns a namesake folder:

```text
components/<domain>/<Component>/
├── <Component>.svelte
├── <Component>.scss        Only when the component has styles
└── types.ts                Only when the component owns named types
```

Rules:

- Component prop contracts belong in that component's local `types.ts`, or in the
  nearest parent `types.ts` only when the exact contract is shared by multiple siblings.
- Do not declare inline object-shaped prop types in `.svelte` files.
- A parent-level `types.ts` may contain only contracts genuinely shared by multiple
  sibling components. It must not become a collection of sibling prop types.
- A local `types.ts` must be imported by its namesake component.
- Repeated presentation becomes a reusable component; it does not become a
  feature-global stylesheet.
- Components render focused UI. They do not own database access or server policy.
- Large multi-step flows follow the manual-entry model. `CustomIngredientForm.svelte`
  wires state; focused controllers beside it own reference data, barcode lookup,
  validation, outcomes and submission; and `ManualEntryFormShell.svelte` owns the shared
  flow chrome. Controllers expose typed state and actions and cancel stale asynchronous
  work. Never trade a large component for one catch-all controller.

## Routes

SvelteKit keeps reserved route names, so route ownership uses this shape:

```text
routes/<route>/
├── +page.svelte             Route state and high-level composition
├── +page.server.ts          Server loading/actions when needed
├── page.scss                Only when the page has route-owned styles
└── types.ts                 Only for route-owned named types
```

Layouts use the equivalent `+layout.svelte`, `+layout.server.ts`, `layout.scss`, and
`types.ts` structure. A route without styles does not need an empty `page.scss`.
Related base views and URL-backed overlays must share server data through their nearest
common `+layout.server.ts`; do not duplicate the same loader in every child route.
Prefer explicit route folders over broad catch-all parsers so unknown paths return a
real `404` and generated route types remain useful.

## Domain Logic

- `src/lib/utils/<domain>` owns pure calculations, formatting, validation, and state
  helpers that can run without server secrets.
- `src/lib/utils/animation` is the one cross-feature motion catalog. It owns shared
  JavaScript timing, reduced-motion helpers, disclosure animation, reusable transition
  builders, and SCSS timing/easing values. A component keeps only a genuinely unique
  animation sequence or geometry in its paired stylesheet.
- `src/lib/server/<domain>` owns database access, external API calls, privileged policy,
  and server-only orchestration.
- `src/lib/config` is for stable shared configuration. Domain defaults, constants, and
  storage keys stay with their domain owner.
- `src/lib/types` is not a prop-type folder. Generated database types and truly
  cross-domain contracts belong there.

Do not create generic dumping folders such as `defaults`, `helpers`, `misc`, or
`shared`. Name the domain and responsibility instead.

The private favorites domain keeps canonical hydration and account reads in
`src/lib/server/user-data/favorites.server.ts`, client event/types in
`src/lib/utils/favorites/`, the shared action in `common/actions/FavoriteButton`,
and Ingredients discovery in `ingredients/list/FavoriteFoodsList`. Its entity-specific
relationships and authoritative writes remain migration-owned.

Saved recipe sharing keeps one snapshot owner in `utils/recipes/recipeExport.ts`: the
shared text and the structured share snapshot carrying the canonical brand link.
`utils/recipes/recipeStoryImageLayout.ts` owns pure Story image geometry and text
fitting, `utils/recipes/recipeStoryImage.client.ts` owns canvas drawing, PNG encoding
and the download flow, and `utils/recipes/recipeShareDelivery.ts` owns share-sheet and
clipboard outcomes. `components/saved/SavedRecipeExportAction` owns the card's Share
control, `SavedRecipeShareSheet` composes the shared bottom sheet with the text and
Story image actions, and `SavedRecipeStoryImagePanel` owns image creation, preview,
share and download.

The advertising domain keeps policy, disposable account-scoped session state, browser
refusal and Google consent/delivery adapters under `src/lib/utils/advertising/`.
`components/advertising/AppAdvertising` owns application placement; `AdPlacement` owns
its shared visual frame. Ingredients supplies a footer snippet to its existing list
scroll owner; Mix and Saved mount the same component within their own scroll surfaces.
`server/advertising/advertising.server.ts` and `/api/advertising/access` own trusted
eligibility/configuration; the schema owns the service-managed access projection.
`src/routes/privacy` composes `components/privacy/PrivacyNotice`; the notice owns public
privacy copy, while `AdvertisingPrivacyChoices` owns browser/provider choices. The
repeated public/Profile links are `common/navigation/PublicPolicyLinks`.

Public information pages share `components/public/PublicPageShell`, which owns the
public header, footer and their navigation; its landing variant owns the cream canvas
and its default the plain page canvas, with no moving background.
`components/public/PublicArticle` owns
the shared reading layout of `/guides`, each guide and `/about`.
`components/public/PublicGuideList` owns the titled list of guide links shown under
those articles and under the guest calculator, and
`components/public/PublicErrorPage` owns missing or failed pages for
signed-out visitors outside the calculator. `components/public/BreakfastBowlIllustration`
owns decorative landing artwork. `components/public/RecipeNutritionWorkedExample` owns
the homemade guide's worked-example ingredient cards and totals.
`utils/guides/guideRoutes.ts` owns the guides index and each guide's path, title,
description and summary, plus the retired `/demo` alias, which
`routes/demo/+page.server.ts` redirects permanently. `config/publicPages.ts` adds About
and registers the indexable public information pages with their metadata.
`utils/guides/homemadeRecipeExample.ts` owns the cited USDA reference values, example
amounts and arithmetic rendered in the landing sample and the homemade guide, and
`utils/guides/guideExamples.ts` owns the shorter guides' figures; neither hydrates
actual catalog/account data nor persists drafts. The retired standalone label
calculator has no remaining component or second calculation state owner. All working
recipe controls belong to Mix, reached through the shared public calculator links.
`config/publicPages.ts` also names the calculator page (`/mix`) with its search title and
description. `searchDiscovery` owns indexability and sitemap entries for the registered
pages and the calculator page, while
the root server layout owns exact public-route admission. `common/buttons/ActionLink`
owns repeated public CTA geometry and native navigation semantics.

## Naming

Application-owned names must explain their domain responsibility without requiring the
reader to inspect the implementation. Prefer a longer exact name over an abbreviation,
generic label, stale provider term, or arbitrary character limit.
Use the new-contributor test: a junior developer should understand the name's domain,
responsibility, and relevant unit or basis from the name and nearby types without a
comment that only exists to explain an unclear identifier.

- Use `camelCase` for functions, methods, variables, and ordinary TypeScript
  properties.
- Use `PascalCase` for components, classes, types, interfaces, and enums.
- Keep immutable module constants in the established `UPPER_SNAKE_CASE` convention.
- Keep SCSS selectors in the established kebab/BEM-style convention.
- Name booleans as predicates when they represent domain decisions; conventional UI
  state names such as `open`, `disabled`, `selected`, and `busy` remain valid.
- Include units and calculation bases in numeric names when the type does not make them
  unambiguous.
- Use plural names for collections and identify `Map` or `Set` structures when that
  distinction explains behavior.
- Match a file or component folder to its primary export or owned responsibility.
- Keep provider terminology inside genuine provider adapters. Cross-source application
  models use source-neutral domain names.

Database identifiers, generated types, external payload keys, persisted storage keys,
public API fields, route contracts, and framework-reserved exports retain their
contracted names until their owning contract is deliberately versioned or migrated.
Translate them at focused boundaries instead of spreading legacy vocabulary through
the application.

The app-owned food-data API uses one explicit namespace: `blendCalcAPI` in product copy,
documentation, TypeScript values, files, and folders; `BlendCalcAPI` for TypeScript
types and components; and `blendcalc_api_` for PostgreSQL objects. Stable HTTP routes
remain under `/api/v1`, and external providers retain their own names or source-neutral
adapter ownership instead of being relabeled as blendCalcAPI.

## Tests

```text
tests/
├── config/                  Architecture, generated-contract, and migration guards
├── e2e/                     Playwright browser behavior and visual regression tests
├── fixtures/                Shared deterministic test data
├── lib/                     Unit/component tests grouped by source domain
├── routes/                  Route contract tests
└── supabase/                Database policy and Edge Function module tests
```

Tests should follow the same domain vocabulary as `src`. A component test may remain in
its domain test folder; it does not need a second namesake folder unless that component
needs multiple test/support files.

The [Testing Strategy](testing.md) owns the boundary between Vitest, database tests,
Playwright, and manual QA. Keep each test in the folder for its assigned layer and do
not duplicate the same assertion across runners.

`tests/e2e/support/localQaRegistration.ts` owns loopback-only captured confirmation
mail and cleanup for one UI-created QA account. The guest calculator browser spec
owns the real registration, new-tab confirmation and explicit recipe-save journey;
the fixture does not generate confirmation links or confirm accounts administratively.

## Scripts

`config/runtimeArtifactPaths.js` owns the shared local filesystem configuration used
by server OCR and command launchers. It resolves ignored temporary/cache paths without
embedding a developer-specific drive path; `environment.md` owns the runtime contract.

`scripts/lib/environment/local_supabase_workdir.mjs` owns staging public Supabase inputs
for local commands. Generated config, migrations, seeds, tests, templates and CLI state
live in `.cache/local-supabase/<project-id>/` under the primary checkout; they are derived
local artifacts, never a second source authority or a feature-checkout mount dependency.

`scripts/lib/environment/local_service_ownership.mjs` owns which local services a run may
stop: it reports which local Supabase projects already have running containers, binds the
Colima ownership marker to the starting process or run, treats an exited owner as stale,
and refuses to stop the VM while other containers run.

- Executable maintenance commands use a two-part ownership path under `scripts/`: the
  first folder names the operation (`audits`, `backfills`, `generators`, `imports`,
  `operations`, `qa`, or `seeds`) and the child folder names its domain (`catalog`,
  `database`, `food-safety`, `food-sources`, `images`, `nutrition`, `quality`, `recovery`,
  `releases`, `security`, or `users`).
- Reusable script code lives under the matching domain in `scripts/lib`; maintained
  reference catalogs remain in `scripts/lib/reference-data`.
- Cross-command environment construction and local service helpers live in
  `scripts/lib/environment`; executable launchers live in
  `scripts/operations/environment`.
- Do not add executable scripts directly inside a broad operation folder. Add another
  domain folder only when it owns a real script, and remove it when its final file is
  removed.
- Runtime/reference data belongs in canonical database tables rather than generated
  repository-local output or cache directories.
- Remove obsolete scripts instead of keeping undocumented alternatives.
- Keep the directory map and maintenance requirements in `scripts/README.md` current.

## Infrastructure

`config/contentSecurityPolicy.js` owns build-time CSP source composition. Local CSP
uses the explicitly configured application and publication service origins, rejects
non-loopback or credential-bearing URLs, and never adds a wildcard to accommodate
another runtime. Hosted policy remains independent of those local mappings and names no
public package CDN: the browser photo reader's worker, engine and English data are
bundled assets that BlendCalc serves itself.
Dependency audit evaluation belongs in `scripts/lib/security/`; the public command is
`scripts/operations/quality/audit_dependencies.mjs`. Both production and development
audits must be clean; there is no active vulnerability exception or allowlist.
`config/environments/` owns tracked, value-free environment templates for manually
configured consumers. Runtime values stay in each documented ignored destination or
deployment provider; the templates are never loaded as an application environment.

`capacitor.config.ts` owns shared native shell configuration. `mobile/web/` contains the
bundled local bootstrap copied into each platform, while `ios/` and `android/` contain
the Capacitor-managed Xcode and Gradle projects. Platform permissions and build settings
stay in their native project; cross-platform application behavior stays in shared source
or a versioned app API rather than being duplicated in platform controllers.

`infrastructure/blendCalcAPI/supabase/` owns the separate publication-read-model
project, its immutable migration history, database policy tests, and project-specific
Supabase configuration. Its generated `database.types.ts` remains beside that isolated
schema until application runtime code consumes it. It is deliberately outside the application project's root
`supabase/` directory so one CLI link or migration command cannot silently target both
projects. Every command for this project must pass the explicit
`infrastructure/blendCalcAPI` workdir.

The root `rehearsal.config.mjs` owns the active Rehearsal entry point.
`infrastructure/rehearsal/` owns the supporting database configurations and reviewed
sanitization policy. The reusable baseline, migration-ledger, local-runtime, diagnostics,
and safety engine is owned by the `@rehearsal-db/core` dependency. Runtime prerequisites,
local-only rows, account association and dependent database settings are declarations
under `infrastructure/rehearsal/`, not executable adapters. Ordinary application proofs
belong to `scripts/operations/quality/`, and local migration-history verification belongs
to `scripts/operations/database/`. Source-access planning, extraction, privacy recipe
execution and Storage preparation also belong to the package. BlendCalc keeps only
reviewed source/privacy declarations; no second engine or compatibility wrapper lives
in `scripts/`. Do not copy generic package source or documentation back into this
repository.

The ordinary `src/routes/auth/callback/` route owns only application authentication.
Copied-account association belongs to the package identity plan/claim workflow; there
is no callback claim hook or compatibility RPC. Production-connected development and
synthetic QA retain their normal launchers and behavior. Rehearsal starts the sandbox
directly through its public CLI.

## Consumer policy presentation

`components/privacy/LegalNoticeShell/` owns the shared long-form reading layout for
`PrivacyNotice` and `TermsNotice`. `PublicPageShell` owns the surrounding public header,
footer and background. `components/common/navigation/PublicPolicyLinks/` owns the
paired privacy and terms links used by the public footer, the sign-in surface and
Profile session settings. Exact public
route admission is owned by the root server layout, not by either content component.

## Documentation

The tracked documentation entry point is [`docs/README.md`](../README.md).

The public static documentation site reads those Markdown sources without moving them.
`config/documentation/` owns centralized navigation and presentation;
the build, rendering helpers and preview follow the existing script ownership folders.
See [Maintaining the documentation site](documentation-site.md).

Product help belongs under `docs/user/`; engineering rules, contracts, architecture, testing,
deployment, schema, and API references belong under `docs/development/`. Add detail to
the document that owns the subject and link to it from supporting documents; do not
create a second rule set, schema map, provider ledger, API field map, command guide, or
QA checklist.

`docs/assets/` holds files that the README and documentation show.
`docs/assets/brand-kit/` is the complete brand kit, stored unchanged; the
[brand rules](style-guide.md#brand) say how to use it and which copies live elsewhere.

Repository setup and the stable developer command surface remain in the root
[`README.md`](../../README.md). Script execution and organization remain in
[`scripts/README.md`](../../scripts/README.md). The audit method remains under
`docs/development/dev-rules/`. Active project tracking, temporary recovery material,
commit planning, and manual QA evidence are machine-local workflow artifacts rather
than maintained repository documentation. Tracked documents must not link to or depend
on those local files.

Keep a focused document as one file. When a long document contains independently owned
domains, preserve its established path as a short index and move each domain into a
clearly named child file. Do not split one rule set, one visual token system, one legal
ledger, or one cross-table schema map merely to reduce line count. Every child file must
have one subject, be reachable from the parent index, and avoid repeating parent text.

## Ownership Check

Before creating a file, ask:

1. Which route, component, or domain owns it?
2. Is the file local to one owner or genuinely shared?
3. Does an existing component or utility already provide this behavior?
4. Would the proposed folder name still explain the file six months from now?

If ownership is unclear, the boundary needs to be clarified before adding the file.

The root advertising seller declaration is owned by `static/ads.txt`; keep its public
publisher account aligned with `src/app.html` and the advertising configuration.

### Desktop and first-Mix owners

`src/styles/_workspace.scss` owns desktop dimensions and breakpoints; `app.scss` exposes
those settings as shared CSS tokens. Existing shell/navigation/ViewFrame owners consume
them for account and guest calculator workspaces. Guest navigation exposes only
Calculator, Help and Sign in, once, and the guest header keeps only the brand link
home; authenticated navigation retains private destinations.
The root client layout selects the current browser storage identity before constructing
keyed route children. Identity changes destroy the old route instance and cancel its
pending selections/example work rather than rendering old private state for a new actor.
`utils/navigation/lastWorkspaceRoute.ts` owns the bounded account-matched primary-route
hint; the root page server owns its verified return redirect.

`mix/insights/MixSummary` and `utils/mix/ui/mixSummary.ts` own the live nutrition overview.
`utils/mix/calculations/nutrientAvailability.ts` owns exact per-food nutrient
contributions and missing-value/unit/serving gap classification. Summary, analysis,
contributions and selected ingredient details consume that same calculation boundary;
presentation never changes canonical source data or invents conversions.
`components/mix/guest/` owns the signed-out calculator page: `GuestCalculator` composes
the start screen, three-step strip, food rows, numbers card and Add a food sheet over the
same recipe controllers the account workspace uses, and places
`GuestCalculatorExplanation`, the How this calculator works section, under them.
`utils/mix/guest/` owns its pure
rules: `recipePortions.ts` reads source-reported portions and never estimates a weight,
`recipeFoodAmounts.ts` chooses how a recipe food is measured, `recipeNumbers.ts` rounds
the shown numbers, `recipeStarters.ts` owns starter and popular-food search terms and
amounts without nutrient literals, `guestRecipeStart.ts` the session's start choice, and
`guestRecipeInProgressCookie.ts` the cookie hint that lets the `/mix` layout load choose
a returning guest's first screen.
`utils/mix/state/recipeStarterController.svelte.ts` resolves eligible catalog records and
applies a starter atomically.
`utils/mix/state/mixIngredientSelection.ts` and `mixRecipeFoods.ts` own independent recipe
food resolution and identity. Inventory lists are optional picker sources; choosing or
loading recipe foods does not implicitly place them in Fridge or Shopping.
`utils/mix/state/guestMixDraft.ts` owns bounded, versioned temporary browser recovery for 24 hours
and the explicit guest-to-account save handoff. Account cloud persistence and private
recipe ownership remain with their existing server services.

`utils/tutorial/firstMixProgress.svelte.ts` owns layout/identity-scoped account guide
progress and the Help callback. `TutorialOverlay` renders the compact checklist and
contextual instruction for account users; guests get `app/GuestCalculatorHelp` instead.
Durable account tutorial preferences retain their server owner. The retired spotlight
geometry, steps and icon owner remain removed.

### Mix workspace owners

`src/routes/mix/+page.svelte` keeps route data, layout, effect order and the wiring
between owners. Each responsibility with its own state, rules or requests has one
owner the page constructs. In `utils/mix/state/`:

- `mixRecipeCompositionController` owns the recipe draft, and `mixDraftEdits.ts` the
  user's edits, which save the draft and mark a loaded recipe changed.
- `mixNutritionAnalysis` derives totals, goal comparison and analysis.
  `mixGoalConfigurationController` owns goals and tracked nutrients, and
  `mixGoalPresetDialogsController` the preset save and delete dialogs.
- `mixPersistenceController.ts` owns saving and restoring the draft and section layout
  in the browser, the account or temporary guest recovery, through
  `mixDraftPersistenceController`. `mixSectionPreferencesController` owns section order
  and disclosure.
- `guestMixRecoveryController` owns guest recovery and its import after sign-in, and
  `mixRecipeSaveController` saving the Mix as a recipe through `savedRecipeController`.
- `mixInventoryListsController` owns the Fridge and Shopping List sources,
  `mixIngredientPickerController` adding ingredients and the guest scanner trial, and
  `mixResetController` the resets and Start new recipe.

`utils/mix/navigation/mixRouteController` owns overlay navigation over
`mixRouteState.ts`. In `utils/mix/ui/`, `mixSectionAvailability.ts` decides which
sections render and `mixWorkspaceFocus.ts` owns guide focus and scrolling. Components
under `mix/` stay Mix-only: `layout/MixBuilderSection` renders one workspace section,
`layout/MixWorkspaceNotices` the page's load and save notices, and `save/MixSaveDialog`
the review-and-save dialog. Page-level sheets and dialogs stay in the page, beside each
other.

### Official food safety notice owners

`ingredients/nutrition/ProductSafetyAlerts` owns the shared official recall notice:
the danger summary, its `View recall details` action and the composed
`ProductSafetyAlertInformationSheet`, as a controlled component whose owner supplies
the sheet's open state. `ingredients/nutrition/IngredientProductSafetyAlerts` owns the
Ingredients recall-notice route state for Nutrition Details and Manual Entry.
`mix/ingredients/MixIngredientAmountCard` renders the notice inside an isolated card
surface, so it passes `renderInformationSheet={false}` and the Mix page renders
`ProductSafetyAlertInformationSheet` once beside its other page-level sheets so it
layers above sticky actions and the navigation. `saved/SavedRecipeDetailsSheet`
renders the composed notice inside the recipe's Details panel, whose isolated stacking
context keeps the nested sheet above the panel. Mix owns its sheet state through
`utils/mix/navigation/mixRouteState.ts` (`/mix/ingredients/{foodId}/recall-notice`)
and Saved through `utils/recipes/savedRecipesRouteState.ts` (`/saved/sort`,
`/saved/recipes/{recipeId}` and `/saved/recipes/{recipeId}/recall-notice`); every
route folder re-exports its base page. `utils/food/safety/recipeRecallSummary.ts` derives a recipe's recalled
ingredients and deduplicated notices from the same rule as the
`foodSafetyFilters.ts` active-recalls filter.
`server/food-safety/foodSafetyAlertRefresh.server.ts` re-evaluates stored food
snapshots against the synchronized official-alert tables through the existing
`server/products/productSafetyAlerts.server.ts` readers; it never calls a provider, and
the Saved page data loader is its first consumer.
