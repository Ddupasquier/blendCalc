# Repository Scripts

This directory contains operational workflows that support blendCalc without becoming
application runtime code. Scripts are grouped first by the kind of work they perform and
then by the domain they affect.

See the [command guide](../docs/development/README.md#command-guide) for routine
npm commands. This file covers script ownership, safety and task-specific steps.
Before running a script, read its header for the exact command and what it writes.

## Choose The Right Entry Point

- Use an **npm command** when `package.json` exposes a stable workflow.
- Use the documented **direct `node scripts/...` command** for narrow audits, protected
  recovery, or occasional backfills that do not need a permanent alias.
- Import a module under `scripts/lib/` only from another script. Those files are not
  standalone commands.
- Do not add an npm alias merely to make a one-time investigation easier to type.

All commands require Node.js 24. Database-writing, provider, and privileged workflows
load their exact ignored credentials from `.env.moderation.local` through
`lib/environment/environment_files.mjs`, which uses Node's own env-file parser and keeps
any variable the shell already set; no maintained script falls back to ambient `.env`
or `.env.local` files. The exact variable ownership is defined in
[Environment Configuration](../docs/development/environment.md). Never pass secrets on
the command line or place generated data in tracked files.

Local artifact placement is owned by
[Environment Configuration](../docs/development/environment.md#local-temporary-files-and-tool-caches).
Use the shared path configuration for temporary work and preserve cleanup on failure.
`npm run cleanup` owns the [local leftover retention rule](../docs/development/environment.md#local-leftover-retention);
do not delete live `.cache/local-supabase` inputs or current recovery evidence by hand.

## Quick Navigation

| Need                                  | Go to                                                                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pick and run a safe entry point       | [Choose The Right Entry Point](#choose-the-right-entry-point) and [Safety Before Execution](#safety-before-execution)                                                           |
| Find a script owner                   | [Directory Map](#directory-map)                                                                                                                                                 |
| Work with databases or QA             | [Local Database And QA](#local-database-and-qa) and [Linked Migration Delivery](#linked-migration-delivery)                                                                     |
| Audit, import, seed, or backfill data | [Catalog And API Audits](#catalog-and-api-audits), [Imports And Reference Seeds](#imports-and-reference-seeds), and [Catalog Backfills](#catalog-backfills)                     |
| Run protected operations              | [Hosted Security And Recovery](#hosted-security-and-recovery), [Privileged Operations](#privileged-operations), and [API References And Releases](#api-references-and-releases) |
| Add or move a script                  | [Maintaining This Directory](#maintaining-this-directory)                                                                                                                       |

## Safety Before Execution

`node scripts/operations/quality/audit_dependencies.mjs` is the shared read-only
dependency gate for CI, release/nightly verification and promotion reuse. It runs
bounded, scripts-disabled full and production lockfile audits, prints both reports,
and requires zero findings in both trees. The former temporary braces exception was
retired after its upstream advisory was withdrawn. There is no active exception or
runtime bypass. Audit errors and findings fail closed. See the
[dependency safety policy](../docs/development/dev-rules/dev-rules.md#rule-dependency-supply-chain)
for risk acceptance and patch-removal requirements. The command never modifies
dependencies, databases or credentials. The verification dashboard retains even a
passing audit's complete report under ignored `test-results/verification-dashboard/`
and prints its location at closeout. Raw `npm audit` remains an
unsuppressed report.

| Workflow type                            | Required practice                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Read-only audit                          | Confirm the target environment and use `--json` only when a machine-readable report is needed.        |
| Seed, import, or backfill                | Run the documented dry run first when one exists; review counts and exact write scope.                |
| Local QA database                        | Use only `db:test:*`; the manager rejects non-local Supabase URLs.                                    |
| Heavy local verification                 | Optional `npm run resources:check` reports capacity; verification retains heap and worker limits.     |
| Linked migration                         | Use only `db:push`, `db:push:auto`, or `db:push:dry`; never bypass the remote-`main` promotion guard. |
| Privileged account or publication action | Verify the actor, target identifier, reason, and environment before writing.                          |
| Backup or recovery                       | Store output outside the repository and verify permissions and checksums.                             |

Database-backed reference data is authoritative. Scripts must not introduce repository
cache fallbacks, infer missing values, fabricate review evidence, or promote a provider
as a whole-product authority.

### Local Resource Safety

Maintained verification commands retain bounded Node heaps, test-worker counts and
owned-runtime cleanup through `operations/quality/run_with_resource_limits.mjs` and
their existing browser/database runners. Machine-capacity checks do not block commands.

Use `npm run resources:check` for an optional read-only report. Low disk space, memory
pressure, retained swap, large processes and unavailable measurements are informational.
No override setting is required. See [Environment Configuration](../docs/development/environment.md#local-resource-safety)
for the reporting and execution-limit contract.

### Local Leftover Cleanup

`operations/environment/clean_local_state.mjs` finds BlendCalc's local leftovers:
stale local Supabase volumes and workdirs, old test and build output, old temporary
files, and finished task backups.

- `npm run cleanup` previews them, with size, age and reason, and changes nothing.
- `npm run cleanup -- --write` removes exactly the listed items.
- `npm run cleanup:check` is the fast handoff gate. It exits `1` while any leftover
  exists and `0` when none do. It stays offline, makes no Supabase CLI calls, and skips
  volumes with a note when Docker is unavailable.

[Local leftover retention](../docs/development/environment.md#local-leftover-retention)
owns what counts as a leftover.

## Directory Map

Documentation workflows: `npm run docs -- build` generates and checks all public pages;
`npm run docs` serves their loopback preview; `npm run docs -- test` runs the independent
documentation browser matrix. See [Maintaining this site](../docs/development/documentation-site.md).

The family entry point is `scripts/operations/documentation/run_documentation.mjs`.
It dispatches `scripts/generators/documentation/build_documentation.mjs` and
`scripts/operations/documentation/preview_documentation.mjs`, or the independent
documentation browser runner. Use the npm family command instead of adding aliases.

| Path                        | Responsibility                                                          |
| --------------------------- | ----------------------------------------------------------------------- |
| `audits/catalog/`           | Catalog publication, transparency, and barcode nutrition checks         |
| `audits/food-sources/`      | Provider coverage, quality, request-cost, and contribution checks       |
| `audits/security/`          | Hosted infrastructure and Auth checks                                   |
| `backfills/catalog/`        | Idempotent catalog and saved-source enrichment                          |
| `backfills/images/`         | Image discovery and metadata repair                                     |
| `generators/api/`           | Documentation-only external provider references                         |
| `generators/documentation/` | Public Markdown-to-site build with link and anchor validation           |
| `imports/nutrition/`        | Licensed national nutrition dataset imports                             |
| `operations/blendCalcAPI/`  | blendCalcAPI correction review and reversible publication controls      |
| `operations/auth/`          | Auth environment verification                                           |
| `operations/database/`      | Local database management and linked migration delivery                 |
| `operations/environment/`   | Safe local/test application and verification process launchers          |
| `operations/documentation/` | Loopback-only documentation preview; no app or database startup         |
| `operations/quality/`       | Repository linting and formatting verification helpers                  |
| `operations/recovery/`      | Protected hosted backups and offline verification                       |
| `operations/releases/`      | Version consistency and promotion of verified staging commits to `main` |
| `operations/users/`         | Privileged role and account operations                                  |
| `operations/catalog/`       | Privileged catalog inspection and destructive product operations        |
| `qa/catalog/`               | Disposable catalog and image-moderation fixtures                        |
| `qa/database/`              | Deterministic hosted database and API checks                            |
| `seeds/catalog/`            | Category, product-source, serving, and nutrient-reference discovery     |
| `seeds/food-safety/`        | Ingredient, allergen, trace, and dietary evidence discovery             |
| `seeds/nutrition/`          | Manual-entry nutrient-policy observations                               |
| `lib/<domain>/`             | Reusable script-only code; never run directly                           |
| `lib/environment/`          | Clean environments, env files, local Supabase, database passwords       |
| `lib/documentation/`        | Static documentation shell and Markdown rendering                       |
| `lib/reference-data/`       | Reviewed source queries, unit standards, and cautious matching catalogs |

## Local Database And QA

`scripts/operations/environment/run_local_vite.mjs` owns the bounded 64 KiB request-header
budget for local Vite development and previews. Both application launchers import its
Node arguments; npm previews and Rehearsal's declared application command use its CLI.
It preserves the invoking working directory and already-selected environment, starts
no database, and changes no deployment configuration. See the
[local HTTP-header contract](../docs/development/environment.md#local-http-headers).

`operations/database/manage_test_database.mjs` owns every `db:test:*` command. It can
start or reset only localhost Supabase, writes an ignored test environment, applies
`supabase/seed.sql`, and repairs the maintained personas in
`lib/qa/local_qa_personas.mjs`. A start that fails on a transient registry rate limit
or a database port still bound by the containers of a failed start is stopped and
retried up to three times with a growing pause; any other failure stops at once.
Its `stop`, and the end of `verify`, stop Colima only when the same process or
verification run started it: the ignored `.cache/test-database-runtime-owner` marker
records the owning process id and run id, a marker whose owner has exited is stale and
is removed without touching the VM, and Colima is never stopped while any other
container is still running. `lib/environment/local_service_ownership.mjs` owns those
decisions. `operations/quality/run_browser_verification.mjs` records which of the
application and blendCalcAPI stacks already had running containers before
`test:e2e:prepare` and stops only the stacks it started, passing its run id to the
manager so a Colima it started is the only one it stops. A step that cannot start,
such as a binary missing from the clean `PATH`, is reported on stderr with its command
name; the run still cleans up and exits non-zero. The run logs Playwright's exit code
and each stack it stops, and each stop, including its Docker probe, is killed and
reported after five minutes, so a hung stop fails the run instead of idling.

`lib/environment/local_supabase_workdir.mjs` stages reviewed public CLI inputs under
the primary checkout's ignored `.cache/local-supabase/<project-id>/`. Both primary and
API local commands use that independent state, preserving project IDs and volumes
without reading hosted links/version caches. Templates are generated copies in this
stable location; config/template changes refuse while the owned stack runs. Edit their
canonical source instead. Status and stop do not restage changed source inputs.
Configured public function source is included because the CLI validates entrypoints
even when Edge Runtime is excluded; function environment files are never copied.
`runLocalCommand` in `lib/environment/local_supabase.mjs` is the one local CLI runner,
also used by the test-database manager: it stages the workdir and refuses hosted-link
flags, then runs the CLI locked in `package.json` with the current Node.js instead of
the first `supabase` on the caller's `PATH`. The CLI runs from the staged workdir
because it parses the `.env` and `.env.local` files in the `supabase/` directory under
its working directory whatever `--workdir` says; staged workdirs never contain them.
`startLocalSupabaseStackWithRetry` in the same module owns the start retry for every
local stack: a registry rate limit or a port Docker still holds stops the partial stack
and retries after 30 s and then 60 s, while any other start failure surfaces at once.

`scripts/operations/environment/run_production_development.mjs` owns `dev:local` and port
`5173`. It reads only the reviewed production-development allowlist from the ignored,
owner-only `.env`, verifies the established hosted application/API projects, and starts
Vite with an explicit production-connected environment. It never reads or receives a
Google client secret; Google is owned by hosted Supabase Auth. Every 5173 mutation and
configured side effect is real.

`operations/environment/run_application_environment.mjs` owns only `dev:test` and
`dev:test:auth`. It starts the QA databases and launches Vite with an allowlisted
isolated environment. `npm run rehearsal -- open` independently starts the sandbox
through the installed package, without this launcher or an application-owned adapter.
Rehearsal reads `.env.rehearsal-auth.local` only for its local Google provider and
returns through port `58321`.
`operations/environment/run_test_command.mjs` provides the same fail-closed boundary
for compile, unit-test and standalone browser build/preview commands without requiring
the database stacks to be running. Browser build and preview entry points each load
that boundary; runtime values cannot repair missing public static build inputs.
The executable owners are the `@rehearsal-db/core` CLI,
`scripts/operations/environment/run_application_environment.mjs`,
`scripts/operations/environment/run_test_command.mjs`,
`scripts/operations/database/manage_local_database.mjs`, and
`scripts/operations/database/manage_blendcalc_api_local_database.mjs`.

Rehearsal owns source planning, reader verification, privacy transformations, baseline
activation and physical Storage preparation. BlendCalc retains only reviewed declarations
under `infrastructure/rehearsal/` and ordinary application acceptance tests. Generic
package regression verification belongs to [Rehearsal Test Lab](https://github.com/Ddupasquier/rehearsal-test-lab).

The active configuration is `rehearsal.config.mjs` beside `package.json`. Source access
is separate from ordinary runtime commands: review `source plan`, apply its exact
confirmation digest, run `baseline refresh`, then review and confirm `source retire`.
Repeat each step with `--config=infrastructure/rehearsal/publication/rehearsal.config.mjs`
for the publication target. Run state-changing commands sequentially.

The current source policies accept only the approved loopback copies and their exact
provider-managed reader groups/views. Supply the named server-only variables through
an owner-only environment manager; the CLI does not automatically load a source dotenv
file. Source operations require separately approved credentials and never inherit
authority from a runtime launch. See [source setup](../docs/development/environment.md#package-owned-source-preparation).

Native baselines, credentials and keys live under ignored
`.rehearsal-native/{primary,publication}/.rehearsal/`. Ignored `.rehearsal-publication/`
keeps the retained publication copy whose migration prefix the publication config
restores. Never replace or rotate a key merely to complete setup. `baseline refresh` leaves runtime edits and older generations
alone; deliberate reset or cleanup is a separate reviewed operation.

`node scripts/operations/database/verify_local_migration_history.mjs` remains an ordinary
local database check. QA verification retains pgTAP and migration-history checks; it
does not run a second Rehearsal extraction or sanitizer.

`npm run rehearsal -- migrate` accepts candidate migrations only after their ordered
filename and content hashes produce the exact receipt printed by
`npm run rehearsal -- candidates`. `npm run rehearsal -- run` performs reset, candidate
application, and verification as one fail-closed operation. With no candidates it still
proves the restored baseline.
Reset verifies every restored table count and foreign key before the runtime becomes
available. Later `verify` calls intentionally allow local row changes because Rehearsal
is a writable sandbox and candidate data migrations may alter counts; they continue to
verify the immutable source artifact, migration history, runtime boundary, and
project-owned invariants. Run `reset` whenever an exact baseline-data comparison is
required.

`npm run rehearsal -- doctor`, `explain`, `run --dry-run`, `inspect baseline`, and
`inspect migrations` check readiness and inspect plans without changing state. The
package's public configuration, safety, compatibility, command, and support contracts
live in the standalone `rehearsal-db` repository; this repository documents only
BlendCalc-owned integration.

`npm run rehearsal -- open` starts BlendCalc directly using the package-owned
application session. Ctrl+C and Ctrl+Z close only the application, preserving database
and Storage services. There is no consumer runtime adapter, copied-owner password,
callback claim hook or sandbox launcher.

`scripts/operations/quality/prove_local_application.mjs` is an ordinary application
test against an already-running isolated app. During `run`, the package supplies local
service variables, starts the app and invokes the test. Before the browser steps the
test requests each route it drives once, because a freshly started development server
compiles a route on first request and that can outlast a browser navigation. Chromium, Firefox and WebKit
exercise a purpose-created account, database-backed role and refresh claims, owner-only
profile reads, MFA denial, profile save/reload, three publication products/searches,
anonymous/malformed/missing API controls, signed avatar/evidence image rendering and
synthetic expired/tampered-session cleanup, not natural JWT expiration. Only its own
synthetic account is removed. It does not start,
stop, reset or claim a Rehearsal runtime.

`scripts/operations/quality/prove_local_publication.mjs` reads the active publication
generation and three detail/search payloads through the package-supplied local service
environment. It performs no writes.

Genuine Google interaction and copied-account association use ordinary sign-in followed
by the public reviewed `identity plan`/`identity claim` workflow, then a fresh sign-in.
The runtime and identity declarations live under `infrastructure/rehearsal/application/`.
The publication target has its own config and native baseline under ignored
`.rehearsal-native/publication/.rehearsal/`.

| Command                                                                                                                                                              | Behavior                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `npm run db:test -- start`                                                                                                                                           | Start local Supabase and restore missing baseline fixtures without moving current tester list items. |
| `npm run db:test -- reset`                                                                                                                                           | Destructively recreate only the local database from migrations and fixtures.                         |
| `npm run db:test -- verify`                                                                                                                                          | Recreate and test the local database, then stop the stack and manager-started Colima.                |
| `npm run db:test -- status`                                                                                                                                          | Report local service status.                                                                         |
| `npm run db:test -- stop`                                                                                                                                            | Stop local Supabase.                                                                                 |
| `node scripts/operations/database/verify_local_migration_history.mjs`                                                                                                | Compare installed migration statements with immutable local migration source.                        |
| `npm run rehearsal -- source plan`                                                                                                                                   | Preview the reviewed primary source access; performs no copy.                                        |
| `npm run rehearsal -- source apply --confirm-source-access=<sha256>`                                                                                                 | Validate the exact reviewed reader and save its temporary credential.                                |
| `npm run rehearsal -- baseline refresh`                                                                                                                              | Sanitize and activate a baseline without resetting the runtime or pruning older copies.              |
| `npm run rehearsal -- source retire`                                                                                                                                 | Preview retirement; apply only with its exact `--confirm-source-retirement=<sha256>`.                |
| `npm run rehearsal -- start`                                                                                                                                         | Start the persistent runtime, restoring it when no verified runtime exists.                          |
| `npm run rehearsal -- reset`                                                                                                                                         | Discard and recreate the runtime from the active immutable baseline.                                 |
| `npm run rehearsal -- status`                                                                                                                                        | Report runtime health, endpoints, baseline identity, and candidate state.                            |
| `npm run rehearsal -- stop`                                                                                                                                          | Stop the runtime while retaining its local database volume.                                          |
| `npm run rehearsal -- discard`                                                                                                                                       | Remove only the disposable Rehearsal runtime and its database volume.                                |
| `npm run rehearsal -- candidates`                                                                                                                                    | Print the exact ordered candidate files and confirmation receipt.                                    |
| `npm run rehearsal -- migrate --confirm-candidates=<sha256>`                                                                                                         | Apply only the candidate list matching the supplied immutable receipt.                               |
| `npm run rehearsal -- verify`                                                                                                                                        | Verify artifact, migration, runtime-boundary, configuration, and project identity invariants.        |
| `npm run rehearsal -- run`                                                                                                                                           | Reset, apply zero or confirmed candidates, and verify in one fail-closed workflow.                   |
| `npm run rehearsal -- doctor\|explain\|run --dry-run`                                                                                                                | Validate readiness or inspect the immutable package-shaped plan without mutating state.              |
| `npm run rehearsal -- inspect baseline\|inspect migrations`                                                                                                          | Inspect safe provenance and exact migration classifications.                                         |
| `node scripts/operations/quality/prove_local_application.mjs`                                                                                                        | Prove the already-running isolated application, CSP, Auth, signed images and publication API.        |
| `node scripts/operations/quality/prove_local_publication.mjs`                                                                                                        | Read-only active publication-generation and product-payload checks.                                  |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_catalog_submission.mjs seed <email> <reviewable\|incomplete\|both>`        | Add local product-review fixtures.                                                                   |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_catalog_submission.mjs cleanup <email>`                                    | Remove product-review fixtures created for that email.                                               |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_image_moderation_submission.mjs seed <email> <addition\|adjustment\|both>` | Add local image-review fixtures.                                                                     |
| `node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_image_moderation_submission.mjs cleanup <email>`                           | Remove unapproved image fixtures created for that email.                                             |

The full persona inventory, safe reset behavior, and database QA workflow live in
[Database Testing](../docs/development/database-testing.md).

## Visible Verification Dashboard

`operations/quality/run_verification_dashboard.mjs` runs the maintained verification
layers in one live terminal view. It stores duration estimates in ignored `.cache/`
state and writes complete diagnostics only for failed stages under ignored
`test-results/verification-dashboard/`.

`npm run format:check` runs
`operations/quality/check_new_file_formatting.mjs` to verify only changed and untracked
supported files against the maintained Prettier contract.
`scripts/operations/quality/run_affected_tests.mjs` maps changed paths to the smallest
maintained Vitest and Playwright ownership groups used by Quick and Feature checks, and
always adds the whole `tests/config` guard project.
`scripts/lib/quality/verification_scope.mjs` recognizes plain documentation for both
the existing CI planner and local Quick/Feature checks. Unknown, mixed and renamed
changes retain source checks; explicit release/nightly profiles stay broad.
`scripts/operations/quality/install_phone_fonts.mjs` runs only on Linux GitHub Actions
runners, after Playwright's browser install, and installs Roboto as the `system-ui` and
`sans-serif` font so phone-layout assertions measure text like Android instead of DejaVu
Sans, which is wider than any device font; it refuses to run outside GitHub Actions.

| Command                    | Scope                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| `npm run verify:quick`     | Formatting, lint, Svelte/TypeScript, and Vitest selected from changed ownership                           |
| `npm run verify:feature`   | Source gates plus Vitest and browser specs selected from changed ownership                                |
| `npm run verify:release`   | Dependency audit, source gates, affected tests, changed-database checks, build, and Chromium/WebKit smoke |
| `npm run verify:promotion` | Validate a fresh content-addressed Release Check receipt for the exact clean promoted tree                |
| `npm run verify:nightly`   | Full unit/database coverage and all five browser projects; weekly/manual and nonblocking                  |

Use the VS Code tasks with the same names for a dedicated visible terminal. Continue to
run the narrowest direct test while editing; the dashboard is for confidence passes,
not a reason to rerun every layer after a small change.

A successful local Release Check stores its receipt under the repository's shared Git
directory so every local branch can validate the same immutable tree. The routine
release path runs the complete hosted checks once on the exact assembled candidate. A
successful manually dispatched `Verify (full)` run may be reused by an identical staging
tree; otherwise `mock-staging` or `staging` supplies the complete run.
`verify:promotion -- --against <candidate-ref>` validates unchanged promotions.
Promotion checks never reuse results across changed, dirty, stale, missing, failed, or
differently executed candidates. The short security and repository-policy preflight
finishes before expensive browser jobs begin, and the scheduled Dependency Audit reports
new moderate-or-higher lockfile advisories before release day.
`npm run verify:promotion -- --force-full` bypasses reuse and runs the full Release
Check.

## Linked Migration Delivery

`operations/database/push_supabase_db.mjs` protects all real migration delivery. A live
push refreshes `origin/main` and compares every local migration byte for byte with the
reviewed remote source before credentials are loaded or Supabase is called.
The launcher passes the resolved password only through the child process's
`SUPABASE_DB_PASSWORD` environment variable, never through command arguments or npm
command notices. It uses `SUPABASE_DB_PASSWORD` from the environment or
`.env.moderation.local` first and otherwise the optional `blendcalc-supabase-db-password`
macOS Keychain copy. When that copy is empty or differs, it warns without printing
either value. `lib/environment/database_password.mjs` owns this lookup and the prompted
Keychain save command for both launchers and the protected backup.

| Command                | Behavior                                                    |
| ---------------------- | ----------------------------------------------------------- |
| `npm run db:push:dry`  | Show pending linked migrations without applying them.       |
| `npm run db:push`      | Apply reviewed migrations after an explicit confirmation.   |
| `npm run db:push:auto` | Apply the same reviewed migrations without a second prompt. |
| `npm run db:lint`      | Run linked database linting.                                |
| `npm run db:types`     | Regenerate and Prettier-format linked database types.       |

The isolated API publication database uses a different Supabase workdir and credential
set. `npm run blendCalcAPI:db -- start`, `npm run blendCalcAPI:db -- reset`,
`npm run blendCalcAPI:db -- test`, and `npm run blendCalcAPI:db -- stop` operate only its
local stack. Hosted
delivery uses the dedicated `npm run blendCalcAPI:db:push -- --dry-run`,
`npm run blendCalcAPI:db:push`, and `npm run blendCalcAPI:db:push -- --yes` promotion guard,
which verifies the isolated link and exact
remote-main migration source before reading credentials or writing. It passes its own
resolved password through the same child-only environment variable, preserving the
separate application and publication credential sources. Generate the local
isolated contract with `npm run blendCalcAPI:db:types`; never repoint the root
application link.

Use schema-first delivery: release one backward-compatible expansion, apply and verify
it, then release dependent application code. Renames, removals, restrictive constraints,
and changed write semantics require a later contract migration.

## Catalog And API Audits

| Command                                                                         | What it checks                                                                                                                                   |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `node scripts/audits/catalog/audit_blendCalcAPI_catalog_readiness.mjs`          | Every active catalog row's publication status, gate failures, provenance, nutrition, servings, images, and rights metadata                       |
| `node scripts/audits/catalog/audit_blendCalcAPI_catalog_readiness.mjs --strict` | The same audit, failing unless every active row is publication-ready                                                                             |
| `node scripts/audits/catalog/audit_blendCalcAPI_catalog_readiness.mjs --json`   | The same fresh readiness reassessment with DB-owned automated-repair, review-owner, and unresolved-contract classifications as structured output |
| `node scripts/audits/catalog/audit_blendCalcAPI_query_plans.mjs`                | Representative and bounded worst-case local PostgreSQL plans; flags only measured high-row sequential scans for index review                     |
| `node scripts/audits/catalog/audit_blendCalcAPI_payload_sizes.mjs`              | Read-only authenticated byte-size and gzip-size measurements for every blendCalcAPI v1 read shape                                                |
| `node scripts/audits/catalog/audit_catalog_transparency.mjs`                    | Verification dates, revisions, observations, source quality, ingredients, uncertainty, compatibility, API exposure, and app reads                |
| `node scripts/audits/catalog/audit_catalog_transparency.mjs --json`             | The same read-only transparency report as structured output                                                                                      |
| `node scripts/audits/catalog/audit_blendCalcAPI_response_performance.mjs`       | Authenticated production-preview p50/p95 checks for product, category, first-page search, and browser-cached repeat reads                        |
| `node scripts/audits/catalog/audit_blendCalcAPI_read_load.mjs`                  | Bounded authenticated load corpus for common, broad, empty, warmed, and mixed concurrent blendCalcAPI reads                                      |

The barcode audit writes its detailed report to ignored `scripts/output/`. Provider
anomalies, source disagreements, app math defects, and legally blocked fields remain
separate findings; the audit never promotes data merely to improve its pass rate.

Run the performance audit while `npm run test:e2e:prepare && npm run test:e2e:server` is serving the local
production build on port `5174`. It uses the disposable QA account and fails only the
audit process when a response budget regresses; the budgets never block application
traffic. Use `--json`, `--samples=15`, `--barcode=<14-digit GTIN>`, or `--query=<term>`
to produce structured evidence or change the representative input.

Run the load audit against the same prepared preview. It defaults to five concurrent
clients and five iterations, remains read-only, and fails on any HTTP error or missed
scenario-specific p95 budget. Use `--concurrency=2..10`, `--iterations=3..20`, and
`--json` for a controlled pre-beta run; do not point it at production without explicit
authorization.

## Source Coverage And Quality

| Command                                                                                                | Purpose                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `node scripts/audits/food-sources/benchmark_product_sources.mjs --limit=10`                            | Controlled same-barcode provider comparison recorded as benchmark metrics                                                                        |
| `node scripts/audits/food-sources/report_product_source_quality.mjs --days=30 --origin=runtime`        | Runtime requests, cache use, coverage, selected field contributions, missing fields, and unresolved disagreements                                |
| `node scripts/audits/food-sources/report_product_source_quality.mjs --days=30 --origin=benchmark`      | Controlled-benchmark metrics plus current contribution, missing-field, and disagreement evidence                                                 |
| `node scripts/audits/food-sources/report_product_source_quality.mjs --days=30 --origin=runtime --json` | The same privacy-safe report with field-level counts as structured JSON                                                                          |
| `node scripts/audits/food-sources/audit_barcode_provider_experience.mjs --sample-size=50`              | Read-only USDA, Open Food Facts, and COLA Cloud exact-barcode coverage, latency, source math, and manual-entry experience audit                  |
| `node scripts/audits/food-sources/audit_open_food_facts_nutrient_mappings.mjs`                         | Read-only Open Food Facts taxonomy plus anonymous observed key/unit reconciliation against approved, queued, candidate, and unsupported outcomes |
| `node scripts/audits/food-sources/audit_generic_dataset_contribution.mjs --queries=100`                | Read-only imported-dataset record, nutrient, measure, identity, and bounded search contribution                                                  |
| `npm run nutrients:label-review`                                                                       | Read-only list of nutrients a provider record added that still wait for a reviewed label name, with stored-value and shared-product counts       |
| `npm run nutrients:label-review -- --json`                                                             | The same report as structured JSON                                                                                                               |

These reports measure coverage and efficiency. They do not establish provider-wide
trust, merge similar food names, or change field-selection policy. Reviewed UCUM codes
and conversions live in `lib/reference-data/` and Supabase; product-reference seeding no
longer depends on the NLM UCUM network service.

The exact-barcode provider audit owns current USDA and Open Food Facts ingredient,
allergen, trace, and dietary-field coverage. The older provider-specific name-search
probes were removed because they selected one fuzzy result and duplicated a weaker
version of that maintained evidence.

## Imports And Reference Seeds

CoFID validates the complete source identity set before creating a database client or
deactivating/deleting an existing dataset. Duplicate food codes, inconsistent worksheet
food identities and repeated nutrient keys refuse; no arrival-order winner or synthetic
source code is chosen. After live writes, exact dataset-scoped food/nutrient counts must
match preflight before activation. Before that check, a live run asks the database to
restate carbohydrate values by weight (`restate_cofid_carbohydrate_by_weight`); the
summary reports how many values changed. Dry runs report input/distinct counts, not persisted
counts; after source validation they still read the configured approval/mapping registry.
Later write failures are not an atomic rollback of the existing replacement workflow.

The CNF import maps a Canadian nutrient code only through an approved
`nutrient_source_mappings` row for `health-canada-cnf`. A CNF code is not a USDA
nutrient number (CNF 859 is 24:1 undifferentiated; USDA 859 is a trans 18:1 isomer), so
an unmapped code whose number matches a definition gets a disabled, pending mapping
proposal for review and stays unmapped. The summary lists those proposals in
`proposedNutrientMappings`.

| Command                                                                                           | Write scope                                                                                                                      |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `npm run import:nutrition:cnf -- --dry-run`                                                       | Download and validate Canadian Nutrient File 2026 without replacing dataset rows                                                 |
| `npm run import:nutrition:cofid -- --dry-run`                                                     | Download and validate UK CoFID 2021 without replacing dataset rows                                                               |
| `node scripts/seeds/food-safety/seed_food_preference_api_observations.mjs --dry-run`              | Preview provider-backed ingredient, allergen, trace, and dietary observations                                                    |
| `node scripts/seeds/catalog/seed_custom_food_categories.mjs --dry-run`                            | Preview category observations and canonical mapping rebuild                                                                      |
| `node scripts/seeds/catalog/seed_custom_food_categories.mjs --deep`                               | Run the wider category source sweep and rebuild mappings                                                                         |
| `node scripts/seeds/catalog/seed_custom_food_categories.mjs --rebuild-mappings-only`              | Rebuild mappings from stored observations only                                                                                   |
| `node scripts/seeds/nutrition/seed_manual_entry_nutrients.mjs --dry-run --pages=1 --page-size=25` | Preview nutrient metadata and manual-entry policy observations                                                                   |
| `node scripts/seeds/nutrition/seed_open_food_facts_nutrient_mapping_candidates.mjs`               | Preview observed exact Open Food Facts identities eligible for the private mapping-review queue; add `--apply` only after review |
| `node scripts/seeds/catalog/seed_product_reference_data.mjs --sample-size=200`                    | Idempotently store source identities, nutrient mappings, reviewed unit conversions, servings, and aliases; no dry run exists     |

Remove `--dry-run` only after reviewing the script's proposed scope and the governing
licence, catalog, nutrient, or food-safety documentation.

## Catalog Backfills

| Command                                                                                | Purpose and guardrails                                                                                                                       |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `node scripts/backfills/catalog/backfill_shared_product_categories.mjs --dry-run`      | Preview exact-identity category repair; live mode can remove invalid category links.                                                         |
| `node scripts/backfills/catalog/backfill_source_food_details.mjs --dry-run --limit=10` | Preview exact USDA identifier or GTIN enrichment for saved snapshots without fuzzy matching or changing user names/categories.               |
| `node scripts/backfills/catalog/backfill_catalog_metadata.mjs --dry-run --cached-only` | Preview exact-barcode canonical metadata enrichment using only licensed cached data.                                                         |
| `node scripts/backfills/catalog/backfill_external_ingredient_statements.mjs --local`   | Preview versioned external ingredient formatting from stored rows only; makes zero provider requests and never rewrites user/moderator text. |
| `node scripts/backfills/images/backfill_food_images.mjs --dry-run --limit=25`          | Preview reusable Open Food Facts image discovery and licensed asset metadata.                                                                |

Catalog metadata backfill can recover missing USDA brand, ingredient statement,
explicit declarations, labels, package quantity, source dates/market, and legitimate
servings through canonical observation and enrichment RPCs. Open Food Facts metadata may
be cached and audited but is not promoted while its canonical-storage policy is disabled.

External ingredient statement normalization defaults to a read-only preview. Apply
requires both `--apply` and
`--confirm-apply=normalize-external-ingredients-v1`. Use `--local` for disposable QA;
the script refuses a non-local URL in that mode. It reads stored snapshots only, skips
user/community/moderator provenance, stops on concurrent record changes, preserves raw
provider caches and historical revisions, and records a new revision for canonical
products. A second preview after apply must report zero eligible changes.

## Hosted Security And Recovery

Run the secret-safe hosted inventory:

```bash
node scripts/audits/security/audit_hosted_security.mjs
```

Add `--strict` to fail while launch controls are missing, or `--json` for structured
output. The report never prints secrets or trusted CIDRs.

Apply an explicitly requested hosted Auth setting after a successful dry run:

```bash
npm run auth:configure-hosted -- --turnstile --dry-run
npm run auth:configure-hosted -- --turnstile --confirm-project=<project-ref>
npm run auth:configure-hosted -- --smtp --dry-run
npm run auth:configure-hosted -- --smtp --confirm-project=<project-ref>
npm run auth:configure-hosted -- --templates --dry-run
npm run auth:configure-hosted -- --templates --confirm-project=<project-ref>
```

This command reads only the selected `SUPABASE_AUTH_*` inputs from the ignored
`.env.moderation.local`, identifies the linked project during dry run, requires that
exact project reference on apply, updates only those hosted fields, and never prints
protected values. Before a Turnstile update, it confirms that Cloudflare recognizes
the protected secret; afterward it verifies that Supabase accepted and retained an
opaque secret value without attempting to compare that protected value as plaintext.
For SMTP, it requires the returned protected password marker to remain present and
matches every non-secret field exactly. The separate hosted-security audit checks the
configured Resend sender domain through the provider API; configured credentials alone
remain blocked rather than being reported as delivery-ready.
For templates, it loads the tracked `supabase/templates/` catalog, updates every Auth
subject and HTML body together, enables password/email/MFA/identity security notices,
keeps phone-change notices disabled with phone Auth, and verifies exact hosted equality.
The dry run never prints message bodies or protected values.

Create and verify a protected backup outside the repository:

Future output belongs under the external Development directory's
`.local-data/blendCalc/backups/`, reached through the `~/Development` link wherever the
checkout lives; a missing link, an unplugged drive, internal storage and redirected
paths fail closed. `--output-dir` must stay within that backup root. Existing backups
are preserved in place. See
[Protected Backups](../docs/development/hosted-security.md#protected-backups).

```bash
node scripts/operations/recovery/create_protected_hosted_backup.mjs
node scripts/operations/recovery/verify_protected_hosted_backup.mjs \
  "/absolute/path/to/backup"
node scripts/operations/recovery/run_blendcalc_api_recovery_drill.mjs --backup-dir="/absolute/path/to/backup"
```

The backup workflow reads production without changing it. Verification checks required
database artifacts, migration history, Storage manifest coverage, owner-only permissions,
and SHA-256 checksums without contacting Supabase. The recovery drill restores the
backup in disposable local stacks, applies forward migrations, validates counts and
foreign keys, restores Storage bytes, rebuilds the isolated publication generation,
and proves rollback. Legacy backups require an independently verified explicit migration
cutoff. See
[Hosted Security](../docs/development/hosted-security.md)
for retention, restore drills, and incident procedures.

## Privileged Operations

| Command                                                                                                             | Responsibility                                                            |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `node scripts/operations/users/moderate_user.mjs role <email> <moderator\|admin\|developer\|none> --user-id=<uuid>` | Grant or revoke an application role after email and Auth ID agree         |
| `node scripts/operations/users/moderate_user.mjs ban <email> <reason>`                                              | Ban an account and record moderation history                              |
| `node scripts/operations/catalog/purge_catalog_product.mjs preview <UPC>`                                           | Preview the exact local Supabase deletion graph for one product           |
| `node scripts/operations/catalog/purge_catalog_product.mjs apply <UPC> --confirm=<UPC> --reason="<reason>"`         | Atomically delete that confirmed local graph and verify it is absent      |
| `node scripts/operations/blendCalcAPI/manage_blendCalcAPI_publication.mjs list`                                     | Read publication concerns and active holds                                |
| `node scripts/operations/blendCalcAPI/manage_blendCalcAPI_publication.mjs hold ...`                                 | Immediately withhold one exact product, image, dataset release, or source |
| `node scripts/operations/blendCalcAPI/manage_blendCalcAPI_publication.mjs release ...`                              | Release a reviewed hold while preserving its history                      |
| `node scripts/operations/blendCalcAPI/manage_blendCalcAPI_publication.mjs resolve ...`                              | Record the reviewed outcome of one concern                                |

These commands require service-role credentials and an authorized actor where
documented. They never authorize unrelated Git commits, migration pushes, or application
deployments.

Catalog product purge defaults to the disposable local stack and refuses any non-local
URL. `--hosted` is an explicit override for an intentional live operation; preview,
exact UPC confirmation, and a reason remain mandatory. The database audit stores counts
without retaining the deleted product identity.

## API References And Releases

| Command                                                             | Purpose                                                                             |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `node scripts/generators/api/generate_api_structures.mjs`           | Regenerate sampled, documentation-only USDA and Open Food Facts payload references  |
| `npm run check:auth`                                                | Validate Auth-related environment values and endpoint health                        |
| `npm run auth:configure-hosted -- --turnstile\|--smtp\|--templates` | Apply one explicit hosted Supabase Auth configuration safely                        |
| `npm run version:check`                                             | Verify Node, app, build, API, OpenAPI, tests, and documentation version consistency |
| `npm run verify:vercel-routes`                                      | Reject root-function collisions and missing generated dynamic API functions         |
| `npm run version:bump -- patch\|minor\|major`                       | Update application release files without committing or tagging                      |
| `npm run release:promote`                                           | Fast-forward `main` to the verified staging head; `-- --dry-run` only reports       |

`operations/releases/promote_staging_to_main.mjs` ships a staging merge. The Promote Main
workflow runs it after each staging check, and it pushes the exact staging commit to
`main` only when all five checks that protect `main` passed on that commit, the commit
is still on `staging` and `main` fast-forwards to it. Waiting or already-promoted
commits succeed without changes; a failed check, a diverged `main` or a refused push
fails. Run it by hand from a checkout when GitHub refuses the automatic push.

The API generator may call providers and read stored query terms but never mutates
Supabase. Generated references are not runtime types. See
[External API Structure References](../docs/development/api-structures/README.md) for
their ownership.

For a focused inspection:

```bash
node scripts/generators/api/generate_api_structures.mjs --query="almond milk" --query="protein bar" --samples=2
```

When adding a provider, update its adapter, policy, licensing entry,
[source inventory](../docs/development/api-structures/source-data-inventory.md)
and generated reference coverage together.

## Maintaining This Directory

- Give every executable `.mjs` file a concise `Purpose` header, exact command, and clear
  read/write, dry-run, idempotency, and cleanup behavior.
- Mark shared `lib/` modules as non-executable and name their parent workflow.
- Reuse existing HTTP, retry, environment, normalization, and database helpers.
- Bound external calls, identify the application, respect rate limits, and preserve
  source attribution.
- Fail loudly on invalid configuration. Never make an empty or failed write appear
  successful.
- Remove one-time scripts after their result is represented by maintained runtime code,
  a migration, a durable audit, or database-backed reference data.
- Keep this directory map current and remove empty folders when their final owner moves.
