# Database Testing

blendCalc uses a resettable local Supabase stack for migration, RLS, Auth, Storage,
and database-integration testing. The local stack is isolated from the linked production
project and contains only disposable QA data. The [Testing Strategy](testing.md) decides
which layer owns a test; this guide covers the local database environment.

## Quick Navigation

| Need                               | Sections                                                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start or understand the test stack | [First Run](#first-run), [Seeded Personas](#seeded-personas), and [Commands](#commands)                                                                               |
| Promote or mutate data safely      | [Production Migration Promotion](#production-migration-promotion), [Safety Boundary](#safety-boundary), and [Manual QA Database Changes](#manual-qa-database-changes) |
| Build representative coverage      | [What This Enables](#what-this-enables), [Verification Corpus Standard](#verification-corpus-standard), and [Food-Safety Corpus](#food-safety-corpus)                 |

## First Run

```bash
npm run db:test -- start
```

This command starts the Docker-compatible runtime when Colima is installed, starts the
local Supabase services, writes local credentials to the gitignored
`.env.test.local`, applies deterministic runtime reference fixtures, and repairs ten
purpose-built QA personas. The personas cover populated everyday use, food warnings,
empty states, guided onboarding, privileged roles, and three isolated browser workers
without requiring manual setup before each pass.
The local Auth service also runs the production-shaped blocked-signup and Custom Access
Token hooks, so regular, moderator, and administrator QA sessions receive the same
database-owned `app_role` claims that hosted sessions receive.

Local lifecycle commands stage public config, migrations, seeds, tests, function source and email
templates beneath the primary checkout's ignored `.cache/local-supabase/<project-id>/`.
Canonical source remains `supabase/` or the API project's Supabase directory. Hosted
links, version caches and environment files are never copied, and the CLI runs from the
staged directory, so it never reads an environment file kept in canonical source.
Project IDs, ports and persistent Docker volumes stay unchanged. Template mounts use
this stable location, not disposable feature checkouts. Stop the owned stack before
changing config or template source; live preparation refuses those changes.
Migration/test inputs can refresh without resetting QA records. Do not edit generated
copies directly.
Both the application and blendCalcAPI workdirs run the Supabase CLI locked in
`package.json` with the current Node.js, never a `supabase` found first on `PATH` such
as a Homebrew install, so the two stacks share one CLI version and one image set.

Run the app against the local database with:

```bash
npm run dev:test
```

The local account password and emails are printed by the database command and stored in
`.env.test.local` for local tooling.

## Seeded Personas

All accounts use `BlendCalc-Local-QA-2026!`. `npm run db:test -- start` repairs missing
baseline records without moving a tester's existing list items. Use
`npm run db:test -- reset` whenever the exact baseline below is required.
Seeding adds each persona's list foods one at a time, so every food has its own creation
time and lists come back in the same newest-first order after every reset.

| Persona             | Email                                                                 | Deterministic state                                                                                                                                                                                     |
| ------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Populated           | `qa-user@blendcalc.local`                                             | 60 Fridge items, 40 Shopping items, one private food, 4 Saved Recipes, one active 10-food Mix, tutorial complete                                                                                        |
| Warnings            | `qa-preferences@blendcalc.local`                                      | Vegan and gluten-free restrictions; peanut and shellfish allergies; 10 foods covering beef, shrimp, dairy, peanut, wheat/soy, egg, tree nuts, sparse alcohol labels, wheat beer, and sulfite disclosure |
| Empty               | `qa-empty@blendcalc.local`                                            | No list items, Saved Recipes, or Mix state; tutorial complete                                                                                                                                           |
| Onboarding          | `qa-onboarding@blendcalc.local`                                       | Guided tour pending, 10 Fridge foods, `QA Morning Green`, and an active Mix so every tour target exists                                                                                                 |
| Moderator           | `qa-moderator@blendcalc.local`                                        | Moderator claim, 6 list items, one Saved Recipe, and access to two deterministic catalog-review cases                                                                                                   |
| Admin               | `qa-admin@blendcalc.local`                                            | Admin claim, 6 list items, one Saved Recipe, moderation access, and data-health access                                                                                                                  |
| Developer           | `qa-developer@blendcalc.local`                                        | Developer claim, 6 list items, one Saved Recipe, full privileged capability coverage, and protected-account boundaries                                                                                  |
| Browser workers 1–3 | `qa-browser-1@blendcalc.local` through `qa-browser-3@blendcalc.local` | Equivalent populated state, including one private food, isolated by Playwright worker; not intended for manual QA                                                                                       |

The populated account includes `QA Morning Green` (10 ingredients), `QA Berry Repeat`,
`QA Export Berry Mix`, and `QA Server Load`. The Saved view can therefore test collapsed
cards, the more-than-eight ingredient disclosure, search, sorting, export/share actions,
server loading, and goal summaries immediately after reset.

The first-Mix lesson also has ten generic-food records in the separate
`qa-first-mix-salad` dataset. These are explicitly synthetic QA nutrient values with
`example.invalid` provenance, using the supported USDA-shaped import format. The registered
`health-canada-cnf` source key exercises the national-dataset search path; these are not
Health Canada or USDA nutrition data. Reapplying the seed repairs this fixture's source
classification without changing its foods or nutrient values. These records cover
the vegan chopped salad and its dressing through real public search; they are not
nutrition guidance and do not change the 112-product catalog/100-item inventory baseline.

The moderation queue includes `QA Reviewable Pantry Crisps` with three private local
evidence images and `QA Missing Evidence Pantry Crisps` without evidence. Existing
fixed-ID submissions are not recreated by `start` after they have been reviewed; a
`reset` restores both pending cases.

## Commands

| Command                     | Purpose                                                                                                                                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run db:test -- start`  | Start the local stack (retrying a start that hit a registry rate limit or a still-bound port up to three times), apply pending local migrations and reference fixtures, wait for Supabase services, and repair missing persona fixtures.     |
| `npm run db:test -- reset`  | Destroy local data, replay every migration, refresh the local gateway, and reseed reference fixtures and QA accounts after services are ready.                                                                                               |
| `npm run db:test -- verify` | Reset and test the local database, then stop the stack; Colima stops only when this command started it and no other container is still running.                                                                                              |
| `npm run db:test -- status` | Print local service URLs and status.                                                                                                                                                                                                         |
| `npm run db:test -- stop`   | Stop the local Supabase stack while retaining its Docker volume. Colima stops only when the stopping process or verification run started it and nothing else is running; a marker left by an exited session is stale and never stops the VM. |
| `npm run dev:test`          | Start SvelteKit in test mode against `.env.test.local` at `http://localhost:5174`.                                                                                                                                                           |

`dev:test` also starts the isolated local blendCalcAPI workdir and injects both sets of
local credentials through a clean process environment. The tracked `.env` file and
ambient hosted credentials are not loaded into the test application.

### Rehearsal export authorization proof

Rehearsal itself verifies the exact provider reader, allowed memberships, view
fingerprints, readable columns, expiry and denied capabilities during reviewed
`source apply`. Its standalone regression tests belong to
[Rehearsal Test Lab](https://github.com/Ddupasquier/rehearsal-test-lab), not the QA stack.
The historical export migration and database policy tests remain immutable project
source-authorization contracts; they are not an executable consumer sanitizer.

### Rehearsal baseline and migration run

Use the root `rehearsal.config.mjs`; its publication dependency has a separate config.
The source policies currently bind only approved loopback copies. See
[package-owned source preparation](environment.md#package-owned-source-preparation)
for reviewed source inputs and both target commands.

```bash
npm run rehearsal -- source plan
npm run rehearsal -- source apply --confirm-source-access=<full-digest>
npm run rehearsal -- baseline refresh
npm run rehearsal -- source retire
npm run rehearsal -- source retire --confirm-source-retirement=<full-digest>
```

Apply and retire require the exact preview digests. Execute these source commands
separately for each target and sequentially, never concurrently in the same project.
They do not authorize production access. Native preparation executes the reviewed
privacy v2 declarations, streams data, records schema/migration evidence and transfers
approved Storage bytes. Failed preparation leaves the prior baseline active.

`npm run rehearsal -- candidates` prints the exact candidate receipt. Use `run` with
`--confirm-candidates=<full-digest>` when candidates exist; otherwise it restores and
verifies the baseline without proving a new migration. Prove all pending migrations in
one command-line `run` per migration change; use the Rehearsal VS Code extension only
when the owner asks to watch a run. The package owns two-target restoration, sequence
handling, synthetic Auth placeholders and physical assets.
Runtime prerequisites, local role/scheduler rows and account association remain
project-specific declarations, not adapters or callback hooks.

Reset verifies baseline row counts and foreign keys. Later `verify` allows intended
sandbox edits while checking baseline integrity, migration lineage and isolation.
The ordinary application proof covers publication positives/negatives, roles/RLS/MFA,
refresh, signed images and browser behavior; genuine Google login and copied-account
association require a separate owner-observed run. Nothing disables MFA in Rehearsal.

## Production Migration Promotion

Local verification and production delivery are separate gates. A migration can be
tested from a feature branch, but it cannot change the linked database until its exact
source is reviewed and present on `origin/main`.

Use this release order:

1. Write an additive expansion migration and update the schema map, generated types,
   database tests, and recovery reasoning.
2. Rebuild the disposable local database and prove the current production application
   contract still works against the expanded schema.
3. Merge that migration-only compatibility slice into `staging`; `main` fast-forwards to
   it once its checks pass. Do not include application code that requires the new
   structure.
4. Run `npm run db:push:dry`, then `npm run db:push` or `npm run db:push:auto`. The real
   push refreshes `origin/main` and fails before reading credentials when a local
   migration is absent from or differs from remote `main`.
5. Verify linked migration history, database lint, generated linked types, and the
   production application before merging dependent application code into `staging`,
   because that merge ships it.
6. Remove or tighten the old contract only in a later contract migration after the
   compatible application is live and no supported instance uses the old structure.

Do not run `supabase db push` directly against the linked project. The guarded npm
commands are the only maintained production migration entry points.

Playwright is the browser-facing consumer of this disposable environment. It signs in
through the real local Auth UI, uses the seeded personas and catalog, and stores generated
session state only under ignored test output. A browser verification run records which
local stacks were already running before it prepared and stops only the ones it
started, so a stack serving review or another session stays up afterwards. See [Browser Testing](browser-testing.md)
for projects, snapshots, and commands, and [Testing Strategy](testing.md) for ownership
and execution stages.

Migration and database-test ownership changes also trigger the checked-in Database
Verification workflow. Each remote run creates its own Supabase stack before pgTAP, so
it does not share mutable state with browser jobs or another workflow run.

## Safety Boundary

- Test commands always pass `--local` for destructive database resets and pgTAP tests.
- The generated environment writer rejects any Supabase URL that is not localhost.
- Never add `--linked` to a test command. The linked project contains live application
  data and is not a disposable test target.
- Never copy production users or private records into local seeds. Create synthetic QA
  fixtures instead.
- `supabase/seed.sql` contains only deterministic local reference fixtures for manual
  nutrients, serving measures, category selection, food-preference options, and approved
  catalog products. It remains safe to replay. Its synthetic category catalog
  intentionally exceeds 1,000 enabled rows so server-side category search and selection
  persistence can be tested beyond the former client-list cutoff without copying
  production data.
- The local catalog contains 112 approved foods: ten focused package-label fixtures,
  nineteen generic fixtures, and eighty-three source-shaped USDA FoodData Central
  Branded snapshots. The snapshots retain their exact GTIN, FDC ID, source category,
  raw ingredient statement when reported, selected source nutrient records, source
  dates, and CC0 attribution. Every record is publishable through the local blendCalc
  API without making a live provider request.
- The populated QA user starts with 100 distinct catalog products: 60 in Fridge and 40
  in Shopping List. The remaining twelve catalog products stay searchable but unsaved,
  preserving add-item coverage while providing enough saved data for pagination,
  filtering, movement, and list-performance QA.
  `Tomatoes, Green, Raw` preserves USDA SR Legacy identity `170456` and provides a
  deterministic multi-word partial-search result for `green tomat`.
- UPC `072360002031` normalizes to local catalog GTIN `00072360002031` and resolves to
  a reviewed USDA FoodData Central snapshot for El Pato jalapeno salsa. It remains
  unsaved for the populated account so Manual Entry can exercise initial add, unchanged
  duplicate, and changed-product review in sequence. Its reusable front image remains a
  separately attributed Open Food Facts asset.
- The populated and browser-worker accounts each own the private custom fixture
  `Green Tomato Pantry Preserve`, so combined search can prove that account-only foods,
  approved catalog foods, and USDA-backed catalog records participate while every
  parallel worker retains an independently owned record.
- Focused local catalog products include normalized nutrients, servings, categories,
  ingredients, allergen declarations, traces, package metadata, and field-level
  provenance. USDA snapshots normalize only reported nutrient values and exact
  source-weight servings. Volume-only or malformed source serving units remain in the
  raw observation and do not become guessed gram conversions. USDA ingredient text is
  retained without inventing structured ingredients, allergen declarations, traces, or
  dietary classifications that the source did not report. One focused fixture
  intentionally reports no serving.
- `npm run dev:test` disables outbound USDA and Open Food Facts requests. The real
  barcode route may read source-shaped responses already stored in the disposable local
  provider cache. UPC `00030000581728` is the maintained general Open Food Facts example;
  UPC `00897922002775` is the source-only sharing control and deliberately has no local
  shared-catalog row. Any other barcode missing from the local catalog and local provider
  cache returns the normal not-found result without spending provider or hosted-database
  quota. Provider adapters also remain covered through injected unit tests and separate
  explicit live-source audits. Open Food Facts records are not silently republished
  through the blendCalcAPI because their redistribution model remains separate from
  USDA CC0 data.
- Local login-capable users are created only after the local Auth and PostgREST APIs are
  available.

## Manual QA Database Changes

When a QA task needs a temporary database condition, use only the exact setup and
restoration commands written in that task. Run SQL against local Supabase Studio at
`http://127.0.0.1:54323`, never against the linked project.

Unless a task provides a narrower safe restoration script, restore the deterministic
local state with:

```bash
npm run db:test -- reset
```

This reset deletes disposable local QA records, replays all migrations, and recreates
the maintained reference fixtures, personas, Saved Recipes, Mix state, preferences,
tutorial state, Storage evidence, and moderation queue.

Resetting recreates Auth users with new IDs. A browser session created before the reset
is therefore invalid. Test mode validates the current Auth record and sends that stale
session back to sign-in; sign in again with a seeded account after the reset. The new
session should not show onboarding unless the active QA task explicitly removes that
account's tutorial preference with its supplied SQL.

## What This Enables

- Complete migration-chain verification from an empty database.
- Low-level pgTAP checks for schema, functions, constraints, and RLS configuration.
- Supabase-client integration tests against real Auth, PostgREST, Storage, and database
  policies rather than mocks.
- Repeatable destructive QA without risking production records.

## Verification Corpus Standard

A minimal reproduction identifies the original failure; it does not prove the affected
behavior is fixed. Deterministic database and data-flow QA must exercise a representative
corpus containing the original input, comparable positive cases across the affected
source or data path, and applicable negative and boundary controls. Record every tested
input and its result in the QA evidence. Do not clear a search, barcode, validation,
calculation, mapping, or data-behavior task from one successful example. See
[the QA process rule](dev-rules/dev-rules.md#rule-qa-process) for the authoritative QA
requirement.

Before ending a requested database or data-flow QA run, restore the documented baseline
and retry every remaining deterministic failure, blocker, or partial result once when
its dependencies are available. The retry must rerun the representative corpus and
applicable negative or boundary controls; it must not convert a repeated failure or an
unavailable dependency into a passing result.

## Food-Safety Corpus

The maintained safety corpus has two deliberately separate layers:

| Layer       | Fixture origin                                                                              | Coverage                                                                                                                                                                            |                    Current size |
| ----------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------: |
| Application | Authored synthetic Open Food Facts-shaped payloads plus synthetic private and generic foods | Provider normalization, ingredient/declaration mapping, policy evaluation, API serialization, and user-facing status copy                                                           |                        28 cases |
| Database    | Authored synthetic source observations stored in `shared_product_observations`              | Relational ingredient projection, reviewed multilingual extraction, exact precautionary statements, immutable policy links, formulation changes, negative controls, and idempotency | 22 observations / 20 assertions |

The payloads are original test fixtures. They do not copy private user evidence, real
package-label prose, secrets, or provider records. Prepared compatibility facts remain
in a smaller evaluation-only unit corpus, but they are not accepted as proof that
source ingestion or database extraction works.

Coverage is reported separately by
`tests/lib/server/food-safety/foodSafetyEndToEndCorpus.test.ts` and
`supabase/tests/database/food_safety_end_to_end_corpus.test.sql`. New false positives,
false negatives, statement forms, supported languages, derivative rules, and
formulation changes must become source-shaped cases in the applicable layer.

The scheduled monitoring layer has a separate pgTAP and TypeScript corpus:

- `supabase/tests/database/catalog_revalidation_and_food_safety_monitoring.test.sql`
  proves deny-by-default grants, owner-only notifications, bounded worker claims,
  immutable snapshots/revisions, exact GTIN activation, package checks, deactivation,
  and superseding behavior.
- `tests/supabase/catalogMonitorNormalization.test.ts` proves stable normalization and
  hashing, reported-zero versus missing values, exact official identifiers, strong
  probable identity, package mismatch rejection, title-only rejection, both FDA
  and FSIS payload adapters, what a failed recall request records, and each FDA feed's
  own success time. It also proves the openFDA enforcement comparison: a recall FDA
  ended months after its report date stops being active, a record published late is
  stored, an unchanged record is counted and not written, a comparison keeps its place
  after a failed read and starts over on new data, and a recall stored under an event
  number ends only once every record of the event is numbered.
- `supabase/tests/database/recall_matches_follow_products.test.sql` proves that a
  product stored after a recall gets the same exact match as one stored before it, that
  a changed barcode, a retired product and an ended recall leave no stale match, that
  each holder is notified once whichever came first, the match or the saved food, and
  never again, and that probable matches stay as a moderator left them unless the
  product's own barcode is one the recall lists.
- `supabase/tests/database/recall_matches_follow_changed_recalls.test.sql` proves that
  a recall recorded again keeps a confirmed probable match whatever changed, with the
  recall's current package check, that a dismissal stands only while the recall's
  product, package and code text and the monitor's evidence are unchanged, that a
  waiting match keeps its place in the queue, that an ended and reopened recall sends
  the matches it ended back to review, that an exact match ends when the recall stops
  listing the product's barcode, that the product can then be proposed as a probable
  match, and that the migration's pass over stored matches follows the same rule.
- `supabase/tests/database/probable_recall_matches_follow_products.test.sql` proves
  that only the service role can propose products for a stored recall, that a product
  added after its recall was stored enters review with the recall's package check, that
  proposing a confirmed, dismissed, waiting or exact pair again with the same evidence
  writes nothing, that changed evidence returns only a dismissed product to review, and
  that a retired product and a closed recall get no proposal.
- `tests/supabase/catalogMonitorStoredRecallMatching.test.ts` proves that each recall
  source check proposes the products changed since its previous check, every product on
  the first, for the source's stored active recalls, leaves products saved in the last
  ten minutes for the next check, reads no recalls when no product changed, and keeps
  its place without failing the source check when proposing fails.
- `supabase/tests/database/catalog_monitor_recall_feed_health.test.sql` proves the
  administrator summary's recall feeds: their fixed order, failed checks counted per
  feed and for a whole-source failure within seven days, the newest failure's code and
  time, each FDA feed's own success time, USDA's cursor success time, and that a
  malformed stored time reads as no recorded success.
- `supabase/tests/database/source_policy_document_checks.test.sql` proves the
  service-role-only watch list, due-only bounded claims, baseline, unchanged and
  changed results, failure backoff, claim expiry, immutable observations, and the
  changed and unavailable review issues with their administrator summary.
- `tests/supabase/sourcePolicyDocuments.test.ts` proves stable document normalization
  and hashing, same-host HTTPS-only redirects, failure codes for status, timeout,
  content type and size, and that a failed document check is recorded without failing
  the run. `tests/supabase/denoNpmSpecifiers.d.ts` lets the application type check
  read the Deno `npm:` imports in the Edge Function modules these tests load.

Provider availability is not a database assertion. Before enabling the hosted monitor,
perform one secret-authenticated deployed-function smoke run with each configured
source and confirm that a failed source records an isolated retry without clearing
stored alerts or blocking other work. When direct official-source reads are unavailable
from Edge, verify the protected app relay with FDA's food safety recall RSS feed, one
allowed FDA recall page path, and the fixed FSIS dataset. The FSIS smoke result must
contain at least one source-shaped normalized alert and must preserve conditional cache
validators before treating that source as active.

A separate remote staging project can be added later for real-device and hosted-preview
QA. It should use the same migrations and synthetic fixtures, never a production data
copy.
