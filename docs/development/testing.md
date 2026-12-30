# Testing Strategy

blendCalc uses the narrowest test layer that can prove a behavior honestly. Tests
should fail close to the defect, run only the infrastructure they need, and have one
clear owner. Browser coverage is essential, but it does not replace fast logic tests,
database enforcement tests, compiler checks, or direct human verification.

## Quick Navigation

| Need                          | Sections                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Choose the correct test owner | [Ownership](#ownership), [ownership problems](#ownership-problems-to-avoid), and [choosing a layer](#choosing-a-layer)                        |
| Run an efficient test pass    | [Development workflow](#development-workflow), [parallelism](#parallelism), and [quiet output](#quiet-output)                                 |
| Verify a release boundary     | [Remote verification](#remote-verification), [browser matrix](#browser-matrix), and [database and QA boundaries](#database-and-qa-boundaries) |
| Avoid fragile coverage        | [Avoid](#avoid)                                                                                                                               |

## Ownership

| Layer                        | Use it for                                                                                                                                                                                | Do not use it for                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| TypeScript and Svelte checks | Type contracts, Svelte diagnostics, and compile-time integration                                                                                                                          | Runtime or visual behavior                                |
| Vitest                       | Calculations, normalization, validation, serializers, server handlers, provider adapters, isolated callbacks, synthetic failures, architecture, and migration-source guards               | Routed browser interactions already covered by Playwright |
| Local Supabase and pgTAP     | Migrations, constraints, indexes, triggers, functions, grants, RLS, Auth hooks, Storage policies, and transactions                                                                        | Browser presentation                                      |
| Playwright                   | Rendered flows, client routing, overlays, forms, focus, keyboard, pointer/touch behavior, responsive bounds, browser engines, structural accessibility, hydration, and approved snapshots | Exhaustive calculation matrices or direct schema proof    |
| Manual QA                    | Physical-device permissions, installed-browser sign-off, VoiceOver, TalkBack, camera behavior, OS integration, and subjective visual approval                                             | Repeatable behavior repository automation can prove       |

One assertion gets one primary owner. Different layers may cover the same feature at
different boundaries:

- Vitest proves nutrient normalization across a large value and unit corpus.
  Playwright proves one representative normalized value through the real form.
- pgTAP proves an RLS policy. Playwright proves the resulting user flow.
- Vitest proves every goal-evaluation branch. Playwright proves that changing a goal
  updates the rendered result.

## Lint And Formatting Ownership

`npm run lint` is the blocking TypeScript, JavaScript, Svelte, and SCSS correctness
check. Generated `.cache/` artifacts are excluded from source linting. `npx eslint . --cache --cache-location .cache/eslint` also prints explicitly nonblocking migration warnings for
older unkeyed Svelte collections, route resolution, and legacy reactive collections.

Prettier is adopted without a repository-wide churn-only rewrite. New supported files
must pass `npm run format:check`, which CI enforces; a local run is optional. Use
`npm run format -- <paths...>` when deliberately normalizing an existing file, and use
`npx prettier --check .` only to measure the remaining historical formatting debt.
Once an existing file is intentionally normalized, keep it formatted in later changes.

## Ownership Problems To Avoid

| Problem                                                                        | Why it hurts                                                 | Correct owner                                                                                                     |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| The same click flow exists in jsdom and Playwright                             | Both tests break for one UI change without adding confidence | Keep the routed Playwright flow; retain only an isolated callback or failure branch in Vitest                     |
| A browser test checks source text or migration SQL                             | It starts the slowest layer without proving browser behavior | Use a focused Vitest architecture guard or the local database suite                                               |
| A component test tries to prove layout, focus clipping, or responsive behavior | jsdom does not perform real layout or browser focus painting | Use Playwright at the required viewport                                                                           |
| Playwright creates impossible provider or database failures through UI hacks   | The setup becomes brittle and less honest than the contract  | Inject the failure in a server/unit test; keep one real user-facing failure flow in Playwright when deterministic |
| Several browser workers share one mutable account                              | Tests race persisted state and become flaky                  | Give every worker an isolated user and storage state; isolate each remote job's database                          |
| Manual QA repeats a deterministic browser flow                                 | Regressions rely on memory and consume repeated human effort | Move the reproducible flow to Playwright and keep manual QA for hardware or judgment                              |

When adding Playwright coverage, inspect the older component and route tests for the
same observable behavior. Delete only the replaced assertion; keep calculations,
policy branches, callback contracts, synthetic failures, and source-architecture guards
in their faster layer.

A focused component test may confirm that a reusable primitive is composed correctly,
that callbacks receive the right value, or that ARIA and data-state attributes express
the intended contract. It cannot prove pixel alignment, clipping, animation quality,
responsive fit, painted focus, or final visual hierarchy; those belong to Playwright or
direct visual review.

## Choosing A Layer

Calendar-based provider scenarios use a Date-only clock around fixed examples and
restore it in `finally`; request timeout timers remain real.

1. If PostgreSQL, Auth, Storage, an RPC, or RLS enforces the contract, test it against
   the disposable local database.
2. If correctness depends on a browser, routed application, layout, focus model, or
   browser API, use Playwright.
3. If a function, module, server boundary, injected failure, or data-policy test can
   prove it directly, use Vitest.
4. If it requires physical hardware, installed assistive technology, a named browser
   installation, or human judgment, keep it in manual QA.

Do not move pure calculations, migrations, provider mappers, or server error branches
into Playwright because their results eventually appear in the UI. Do not leave
browser-observable behavior in jsdom because a component test already exists. When a
routed Playwright scenario fully replaces a jsdom interaction test, delete the duplicate
assertion in the same change.

## Development Workflow

For added or modified regular public Markdown, Quick and Feature checks select formatting and the
`tests/config` guards, which include the documentation contracts, instead of application
compilation, browser or database work. The same strict scope decision is used in CI.
Renderer, configuration, dependency, renamed, deleted, executable, symlinked, private,
mixed or uncertain changes retain their existing source/affected checks.
Explicit Release and Exhaustive checks remain broad. Documentation site contracts build
and inspect the generated pages; the publication workflow creates the deployable build.

Test application and Playwright processes run with an allowlisted environment assembled
from the disposable local application and blendCalcAPI stacks. They do not layer the
developer's base `.env` file or inherit hosted/provider credentials from the parent
shell. A non-loopback database or Playwright base URL fails before the application or
browser starts.

Standalone component tests use `tests/test-setup.ts` for their framework environment
and teardown. It supplies the browser-safe test configuration and registers component
cleanup directly in each Vitest context to unmount the previous test's components.
Component projects use the
file-isolated thread pool: cached VM dependencies retained DOM prototypes and mocks
across files in the SvelteKit 3 compatibility checks.

### Fast Change Loop

Run the smallest relevant test while editing:

```bash
npm run test:focused -- tests/path/to/affected.test.ts
npm run test:watch -- tests/path/to/affected.test.ts
```

For browser work, prepare the disposable database once, then run the affected spec in
the primary browser:

```bash
npm run test:e2e:prepare && npm run test:e2e:server
# In another terminal while the prepared server remains open:
node scripts/operations/quality/run_affected_tests.mjs browser
npx playwright test tests/e2e/affectedInteractions.spec.ts --project=desktop-chromium
```

`npm run test:affected` selects related Vitest files from the current diff, then runs
every `tests/config` guard. The guards read source, style and documentation files
instead of importing them, so import tracing cannot tell which ones a change affects.
`npm run test:e2e:affected` prepares the browser environment and selects routed specs
from the same ownership map, using desktop Chromium. Run the selector directly during
an existing browser-test session so Supabase and the production build are not prepared again.

Rerun only browser failures with:

```bash
npx playwright test --last-failed
```

Use the visible terminal dashboard when a complete progress view is more useful than
compact output:

| Profile          | Command                    | Target       | Ownership                                                                                                       |
| ---------------- | -------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------- |
| Quick Check      | `npm run verify:quick`     | Under 4 min  | Formatting, lint, Svelte/TypeScript, and Vitest selected from changed ownership                                 |
| Feature Check    | `npm run verify:feature`   | Under 6 min  | Source gates plus Vitest and browser specs selected from changed ownership                                      |
| Release Check    | `npm run verify:release`   | Under 15 min | Dependency audit, source gates, affected tests, changed-database verification, build, and Chromium/WebKit smoke |
| Promotion Check  | `npm run verify:promotion` | Under 1 min  | Proves a clean promoted tree matches its tested candidate, using a local receipt when no ref is given           |
| Exhaustive Check | `npm run verify:nightly`   | Nonblocking  | Full unit/database coverage plus every scenario in all five browser projects; weekly or manual                  |

VS Code exposes the same checks through **Terminal → Run Task**. Each task opens
one dedicated terminal and shows stage progress, elapsed time, an estimate based on
ignored local duration history, the current test when the runner reports it, and the
failure-log path when a stage fails. This is a presentation layer over the maintained
commands; it does not replace focused iteration, GitHub's isolated browser jobs, or
manual physical-device verification.

### Feature Confidence

Locally, run only the affected unit tests with `npm run test:affected`. CI owns lint,
formatting, the full type check, the build and the browser gate: the pull request's
Verify run tests the affected browser specs. Run browser specs locally only for
approved screenshot comparisons, whose baselines are macOS-only, or for behavior CI
cannot run; then use `npm run test:e2e:affected`.

The selector maps Mix, Ingredients, Profile, Saved, and Auth ownership to their routed
browser specs. Shared unit-test configuration expands Quick Check to every Vitest
project. Shared shell, style, browser support, or Playwright configuration changes
expand affected browser verification to all desktop Chromium specs. A changed spec under
`tests/e2e/documentation/` is left to the documentation suite (`npm run docs -- test`),
because the application Playwright configuration ignores that directory. Do not rerun
browser tests after documentation, comments, or unrelated source-only edits.

### Release Confidence

Run the affected unit tests on child branches. After approved children are merged into
their parent feature branch, run the combined affected checks and complete the feature's
visual or manual review there. Promote the approved parent directly to `staging` as the
normal release candidate and let GitHub run source/build, affected unit tests and
Chromium/WebKit smoke once. The source job starts with a parallel security/repository-policy
preflight; expensive browser jobs begin only after that short preflight succeeds,
with one isolated job per smoke engine. Reserve `mock-staging` for an unusual, dangerous, or
conflict-prone integration that needs a disposable checkpoint before `staging`; a
multi-ticket feature does not require it merely because it has multiple children.

Use `npm run verify:release` locally only when the hosted candidate run is unavailable,
the candidate includes uncommitted work that cannot yet be published, or a fresh local
full run is explicitly requested. A successful local run records an ignored,
content-addressed receipt in the shared Git directory. `npm run verify:promotion`
validates that receipt; `npm run verify:promotion -- --against <candidate-ref>` validates
an exact Git-tree promotion without rerunning the suite. Both paths fail closed on a
dirty or changed tree. `--force-full` deliberately bypasses local reuse.

GitHub runs affected Vitest, every `tests/config` guard and Chromium browser coverage on
feature pull requests.
Verify runs on PR changes and protected integration-branch pushes, avoiding duplicate
feature push and PR runs. Shared browser ownership expands the affected Chromium
selection without triggering the release matrix. Narrow domain changes retain their
routed specs. Planning never installs browsers, prepares databases or runs tests.

Release integration branches (`release/**`) use one explicit `Verify` dispatch with
`scope=full`, rather than duplicate push and PR matrices. Keep their PRs draft until
that exact clean tree passes. Marking the PR ready then runs eligible PR checks that
verify and reuse the successful full proof; a missing, changed or dirty proof refuses
review. For PR checks, reuse anchors to the actual PR head after proving that it is an
immediate parent of GitHub's synthetic merge checkout and has the same clean tree.
It examines that head and its immediate parents; other events use the checked-out
commit and its immediate parents. Reuse then examines the source heads of their
associated merged PRs when those commits share the promoted tree. This retains
the candidate link after a protected squash merge changes its commit ID, without
searching unrelated recent runs or walking arbitrary history. Each source head must
have a successful exact-SHA full dispatch and the same clean tree. Discovery is bounded;
missing objects, unavailable or invalid API evidence and mismatches are reported and
cannot qualify reuse. Fresh dependency audits remain mandatory during reuse.

If the filtered Actions run list has no qualifying proof, discovery may use the exact
commit's successful GitHub Actions `Browser Matrix` checks as index hints: one page of
20 checks per eligible commit, with at most 20 distinct direct run lookups in total.
Each run must independently match the repository, registered Verify workflow, exact
commit, manual full-run title and successful completion. A check alone never qualifies
reuse. Planning receives read-only Checks access for this bounded lookup.

`Ship` may dispatch `Verify` with `scope=full` on the exact assembled candidate before staging;
when the later staging tree is identical and that dispatched run succeeded, staging
reuses it. Otherwise staging runs affected Vitest and the release smoke suite once.

Each staging check that finishes starts the Promote Main workflow
(`.github/workflows/promote-main.yml`). Once all five checks that protect `main` pass on
a staging commit, it fast-forwards `main` to that exact commit, so production receives
the tree staging verified and `main` runs no checks of its own. A failed, cancelled or
missing check leaves `main` unchanged. GitHub starts no push workflows for that push,
so the job starts the documentation publish itself when documentation paths changed.
GitHub may refuse the automatic token a commit that changes workflow files; promote
that commit with `npm run release:promote` from a checkout.

Database verification runs only when database-owned files changed. Hosted Auth health
runs only when Auth-owned files changed, plus its daily drift check and manual runs.

The scheduled Dependency Audit checks the lockfile daily through
`node scripts/operations/quality/audit_dependencies.mjs`. The same gate runs in release
and nightly profiles, promotion reuse, and the CI preflight for full/reused candidates
or dependency/policy-changing branches. It preserves full findings and requires a clean
production audit and a clean development audit. There is no active vulnerability
exception; see the [dependency safety policy](dev-rules/dev-rules.md#rule-dependency-supply-chain).
Network, parse and execution errors never count as a successful audit. Focused refusal
coverage lives in `tests/scripts/dependencyAuditPolicy.test.mjs`; it uses synthetic
public advisory evidence rather than contacting live registries.

#### Work-Quota Closeout

An explicit work-queue quota is one review batch, not permission to combine unrelated
source responsibilities. For a large feature, use one parent ticket and parent feature
branch, with focused child branches for independently reviewable work. Run the affected
unit tests on each child. After the user approves a child, merge it into the parent
branch and rerun only checks affected by the combined change. Complete visual and
manual feature review on the assembled parent, then promote its exact tree directly to
`staging` for one hosted release smoke run. Use `mock-staging` first only for a genuinely
dangerous, unusual, or conflict-prone integration that should remain disposable until
proven. If that run fails, reopen or repair the child that owns the failure and create
a new candidate result.

Use an auxiliary worktree only when unrelated uncommitted work makes a normal branch
switch unsafe. The quota handoff must include every branch, focused evidence, the exact
parent candidate, its hosted result, and any remaining direct user-verification steps.
A green candidate does not authorize commits, changed-content pushes, merges, database
deployment, or promotion. `npm run verify:nightly` remains a separate scheduled or
explicitly requested matrix.

During browser-facing feature work, the pull request's Verify run supplies the affected
browser coverage; run browser specs locally only for screenshot comparisons or behavior
CI cannot run.

The exact candidate's hosted `scope=full` run supplies release proof: source/build,
affected unit coverage and browser smoke. The name `full` identifies the release
workflow mode, not exhaustive coverage. Run
`npm run db:test -- verify` when migrations, policies, functions, grants, Auth hooks,
Storage behavior, or database-owned reference data changed. Run the maintained
dependency audit after dependency or lockfile changes. Documentation-only work needs
only the focused architecture and documentation checks that govern the changed text.

## Parallelism

Vitest separates work by runtime instead of paying for jsdom in every file:

- Source, server, and pure-utility files run in Node threads.
- Architecture guards in `tests/config` run in their own Node project, `config`. They
  read whole source, style and documentation trees, which can pass Vitest's 5-second
  default under a loaded full run on the external checkout drive, so each test there
  has a 20-second budget. Give a guard more only for a measured reason. `npm run
test:node` runs the `node` and `config` projects.
- Rendered component and browser-utility files use file-isolated threads with jsdom.
- The separate OCR component runtime project keeps its maintained command and the
  same isolated thread pool.

The former VM dependency-cache optimization retained DOM prototypes and mocks across
files during the SvelteKit 3 migration. Standard isolated threads preserve the test
boundaries, at the cost of rebuilding more runtime state. The earlier SvelteKit 2
timings do not establish performance for this configuration. The configured default
remains four workers locally and in CI inside the maintained 4 GiB Node heap and
heap limits; a focused local run can select fewer workers.
Pass `--no-file-parallelism` for a deliberately serial focused run so each inherited
runtime project uses one worker.

The progressive-list and server-request architecture checks build fresh source
inventories and use up to eight asynchronous content readers. Inventory and file reads
remain inside each timed test, filesystem errors fail the check, and every original
source domain and assertion remains covered. This bounds filesystem work on external
drives while preserving the existing test deadlines.

Playwright defaults to two workers. A clean bounded-matrix benchmark completed in 3.7
minutes with two workers and 4.2 minutes with three, so the extra worker increased local
contention instead of improving throughput. The maintained QA database still seeds three
equivalent browser-worker personas for future remeasurement. Override
`PLAYWRIGHT_WORKERS` only to select one or two workers while benchmarking; values above
two are rejected. A hosted test run must provide one comma-separated
`PLAYWRIGHT_QA_EMAILS` value per worker; one shared account is not parallel-safe.

Feature Check now runs only affected Vitest and Playwright ownership after source gates;
it no longer repeats every Vitest project. A browser-owning change still pays for the
isolated browser database and production test build. Further cold-start optimization
must not weaken database isolation, browser ownership,
production-build confidence, or failure diagnostics.

`fullyParallel` lets Playwright schedule independent tests from large responsibility
specs across those isolated workers. Splitting a spec is still appropriate when its
feature ownership becomes unclear, but splitting files solely to manufacture parallelism
is unnecessary and creates churn without reducing execution time.

Release browser verification uses one job per smoke engine. Every job creates its
own local Supabase stack. Release smoke and weekly exhaustive engine jobs cannot race
one another; workers within a job retain their isolated accounts.

The narrow affected-browser feature job is the exception: selected projects share one
disposable database and privileged reviewer fixtures, so it uses one Playwright worker.
Smoke and affected browser jobs each allow 35 minutes in total for installation,
database preparation, the production test build, tests and cleanup. Individual test
deadlines and worker limits remain in force.
Shared shell, control, style, browser-support and Playwright-configuration changes
select all desktop Chromium specs in the affected job. Extra engine or phone checks
are deliberate diagnostics when the change depends on that environment.
Catalog pagination fixtures retire through the audited helper in four-product
transactions, retaining the 40-second SQL limit and every cleanup assertion. Larger
batches can exceed that limit when the preserved TEST corpus has accumulated records.
Run multi-project checks of shared warning queues or MFA reviewer accounts locally with
`PLAYWRIGHT_WORKERS=1` too. Isolated release smoke jobs default to two workers. An
explicitly approved release verification may select `desktop_webkit_workers=1` when
dispatching Verify; this affects only desktop WebKit for that invocation. Push and pull
request runs retain two workers. Keep every test, assertion, timeout and project; this
resource adjustment does not establish the cause of an intermittent failure.

## Quiet Output

Keep successful runs compact and preserve full diagnostics for failures:

```bash
npm test
npx playwright test
```

Reports, traces, screenshots, videos, and logs belong in ignored test-output folders.
Routine evidence needs the command, exit status, pass/fail/skip counts, and relevant
failure block—not a complete successful log. Never truncate the diagnostic that explains
a failure.

Route performance uses two distinct gates. Deterministic tests require the maintained
instrumentation, lazy boundaries, and explicit budgets to remain present. A repeatable
Playwright diagnostic records server phases, hydration, and important interaction
durations as an attachment, but one local sample is not a production request blocker.
Functional browser tests must assert the resulting state, event order, request boundary,
and loading behavior instead of failing on a single narrow wall-clock measurement.
Ordinary Playwright assertion and test timeouts are deadlock guards, not product
performance budgets.
Release acceptance compares p75 production field metrics to the maintained Fridge
budgets: FCP and LCP at 2.5 seconds, INP at 200 milliseconds, and TTFB at 800
milliseconds. Diagnose failures with the fixed server phase budgets before changing a
user-visible or safety contract.

The maintained Vitest and Playwright configurations use compact dot output by default.
Redirect a long unattended run to `test-results/` when only its summary is needed; that
directory is ignored. Open retained HTML reports, traces, screenshots, videos, or logs
only when a failure needs investigation.

## Remote Verification

Workflow-planning fixtures copy the current imported helper modules into their disposable
repositories and provide controlled GitHub API JSON. Local affected-test selection owns
combined committed and working-tree changes; hosted planning qualifies committed trees.

The checked-in workflows use Node.js 24 and a clean dependency install:

- `.github/workflows/verify.yml` chooses documentation, feature, release-candidate
  (`full`), or exact-promotion scope before expensive setup. Plain Markdown uses the
  required Source job for documentation, structure and formatting checks; no application
  build, application browser or database setup is selected. Feature PRs run affected unit and
  desktop Chromium coverage. Release candidates run affected unit tests plus five
  tagged smoke scenarios in desktop Chromium and WebKit: authentication controls,
  authenticated navigation, ingredient search/list persistence, Mix save persistence,
  and Saved details. The two persistence lifecycles retain their Chromium-only guards;
  WebKit covers the three shared flows. Each engine job has its own local application
  and blendCalcAPI database. Source checks and browser jobs run concurrently after
  their required planning/preflight; compile-only loopback placeholders supply public
  Supabase types without production credentials.
- `.github/workflows/nightly-browser-matrix.yml` retains its filename for existing
  links but runs every scenario in all five projects **weekly, Monday at 10:00 UTC**,
  or on manual request before a substantial release. It is nonblocking for ordinary
  delivery. `npm run verify:nightly` remains the manual exhaustive profile, including
  full unit and database coverage. The repository owner reads the Monday result the
  same day it runs: a failed scheduled run becomes a tracker item (`gh tk new`) that
  names the first failing test, and the next scheduled run after the fix must pass
  without retries. Every Linux browser job first runs
  `scripts/operations/quality/install_phone_fonts.mjs`, which installs Roboto as the
  runner's `system-ui` and `sans-serif` font so phone-layout assertions measure text
  the way Android does instead of with DejaVu Sans, which is wider than any device font.
- `.github/workflows/database-verification.yml` rebuilds the local Supabase stack and
  runs pgTAP whenever migrations, database-test ownership files or the shared local
  Supabase runner in `scripts/lib/environment/` change. Its stable
  `Database Verification` conclusion still reports success when those files are
  unchanged, so GitHub can safely require the check without leaving a pull request
  pending. For a named candidate, `gh workflow run database-verification.yml --ref BRANCH`
  starts the same workflow manually. Manual runs always perform complete disposable
  database verification, with the same isolation, commands and required conclusion;
- `.github/workflows/hosted-auth-verification.yml` checks the public production site and
  Supabase Auth health endpoint after Auth-owned changes, on a daily schedule, and when
  manually requested. Unrelated pushes retain the stable required conclusion without
  installing dependencies. The publishable browser key is public configuration; the
  workflow receives no database password, service-role key, management token, or other
  protected credential.
- `.github/workflows/blendcalc-api-alerts.yml` calls the protected operational-alert
  route every 15 minutes and on manual request. The route owns alert evaluation and
  email delivery; the workflow owns scheduling and becomes a secondary visible failure
  signal when the route, metrics, or delivery provider is unavailable. It sends a JSON
  `POST` with an empty object body: SvelteKit rejects a `POST` without a content type
  as a cross-site form submission (403) before the route's Bearer check runs.

The stable required conclusions are `Security And Repository Policy Preflight`,
`Source, Tests, And Build`, `Browser Matrix`, `Database Verification`, and
`Hosted Auth Health`. Feature PRs and protected integration pushes report the maintained
gates, while expensive domain checks run only when their ownership changed.
Automatic database and hosted-Auth workflows run on PRs and protected integration pushes, not
both every feature push and its PR. Creating an unchanged local task branch therefore
starts no database rebuild. Their change detectors compare Git trees only; the Verify
preflight owns the one fresh dependency audit for full/reused candidates.
Documentation renderer changes retain their independent browser checks; plain text is
verified by the required Source job. Main documentation publication builds and uploads
the already-reviewed sources without repeating application checks or the docs browser
matrix.

Repository protection
must require all five on `staging` and `main`; pull requests target `staging` for normal
work and `main` only for an explicitly approved release.

## Browser Matrix

Release browser verification uses `--grep=@smoke` with `desktop-chromium` and
`desktop-webkit`. Smoke tags extend existing tests; assertions, timeouts, fixture
restoration and authorization remain intact. Add smoke coverage only for a missing
critical journey, not every feature or edge case.

`npm run test:e2e` remains an optional broader diagnostic: all routed desktop Chromium
interactions, mobile-tagged Chromium checks and compatibility-tagged Firefox/WebKit
checks. `PLAYWRIGHT_EXHAUSTIVE_MATRIX=true` includes every scenario in all five
projects. Neither broader command is a routine handoff requirement. Use extra engines,
phone layouts and exhaustive coverage when the changed behavior warrants them.

### Failure And Flaky-Test Handling

A reproducible failure in changed behavior, release smoke, authorization, data integrity
or migration checks blocks that candidate. Preserve the first failure and inspect it;
allow at most one focused diagnostic retry (CI's existing single automatic retry counts
as that retry). Do not rerun a green broad suite to investigate one failure.

An intermittent test with no reproducible product defect may be quarantined from
blocking selection only with a Project record identifying the exact case/environment,
failure artifacts, preserved coverage, owner and a concrete repair/recheck condition.
Retain it in weekly/manual diagnostics. Quarantine is an explicit test-selection change,
not `continue-on-error`, removal of assertions, or a blanket exception for security/data
checks. A failed unrelated exhaustive diagnostic is tracked separately and need not
hold an otherwise green scoped release. Report retries and remaining gaps honestly;
a passing retry does not establish the cause of a failure.

See [Browser Testing](browser-testing.md) for Playwright setup, authenticated state,
artifacts, snapshots, and authoring rules.

## Database And QA Boundaries

All destructive database verification uses the disposable local Supabase stack. It
must not copy production records, call external food providers during routine tests, or
reset a linked project. See [Database Testing](database-testing.md).

Compile and unit-test commands run through the hermetic TEST command wrapper. The
wrapper allowlists process settings, disables Vite environment-file loading, strips
ambient hosted credentials and provider secrets, and supplies only loopback database
targets. Browser verification uses the same process boundary with credentials derived
from its disposable local application and isolated blendCalcAPI stacks.
TEST-generated SvelteKit state stays in `.svelte-kit-test/`, separate from normal
development and the persistent sandbox. This prevents test compilation from replacing
the environment modules of a running application in another runtime; see
[Test Environment](environment.md#test-environment).

Rehearsal is not a replacement for TEST. TEST proves deterministic fixtures and routine
browser behavior; Rehearsal proves schema evolution against a sanitized,
production-shaped snapshot on a separately restored local stack. Generate or select a
verified baseline and run `npm run rehearsal -- run`. The package starts the app and
invokes the ordinary local application and publication proofs itself. Launch
`npm run rehearsal -- open` for direct review of only the flows affected by candidate
migrations. A Rehearsal pass requires the database verifier plus focused application
evidence; it never proves production-side
effects, external providers, real email, genuine Google interaction, or hosted
configuration. Signed image downloads and three-engine rendering are application
proofs; copied-account association and genuine Google login are separately reviewed.

The local application proof waits for the profile save's client return to `/profile`
as well as its database write before navigating again. A database commit alone does
not complete enhanced-form invalidation or navigation; interrupting either can create
a browser cancellation error. Console warnings and errors remain proof failures.

Automation can complete a QA task only when it proves every step and expected outcome
with the required corpus, project, route, and viewport. Physical devices, named
installed browsers, OS permissions, assistive technology, and subjective visual
approval remain manual.

## Avoid

- Migrating every test into Playwright.
- Testing the same interaction in jsdom and Playwright.
- Using a browser to prove a formula or database constraint.
- Raising worker counts while tests share mutable state.
- Running the complete browser matrix after every edit.
- Treating emulation as proof of physical-device behavior.
- Leaving deterministic browser checks in manual QA.
- Treating one example as proof of calculation, mapping, search, barcode, or validation
  behavior.
