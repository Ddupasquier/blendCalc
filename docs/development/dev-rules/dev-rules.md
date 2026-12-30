# Development Rules

Last reviewed: 2026-12-27

## Purpose

These are blendCalc's settled engineering decisions. Each rule changes what is built or
how it is delivered. Subject documents own the detail: find a domain's owner in the
[documentation index](../README.md) and read it before changing that domain. These
rules are the source of truth when a subject document, an older implementation or an
audit finding disagrees. When a request conflicts with a rule or a maintained contract,
stop, explain the conflict plainly and ask which contract should change; never rewrite
documentation to make an implementation look compliant. The
[audit method](dev-rules-audit.md) is a review procedure, not a findings list, and the
private tracker in [Rule 45](#rule-tracker-flow) holds all active work.

## Rule Groups

| Group                                                                         | Rules | Covers                                                                   |
| ----------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------ |
| [Canonical Change Lifecycle](#canonical-change-lifecycle)                     | —     | How every change is scoped, built, verified and closed                   |
| [Engineering](#engineering)                                                   | 1–9   | Practices, hygiene, privacy, dependencies, environment, tests, ownership |
| [Platform, Accessibility, And Security](#platform-accessibility-and-security) | 10–15 | Browser floor, accessibility, CSP, server and database boundaries        |
| [Interface](#interface)                                                       | 16–23 | Cohesion, tokens, shared primitives, overlays, routes and messages       |
| [Data And Database](#data-and-database)                                       | 24–32 | Authority, validation, reference data, migrations and food-data meaning  |
| [Sources, Catalog, And API](#sources-catalog-and-api)                         | 33–39 | Licensing, provenance, requests, catalog evidence and versioning         |
| [Branch And Delivery Workflow](#branch-and-delivery-workflow)                 | 40–45 | Branches, authority, commits, promotion, cleanup and the tracker         |
| [QA](#qa)                                                                     | 46–47 | Manual QA scope, evidence and clearance                                  |

## Canonical Change Lifecycle

Apply every step to every feature, fix, refactor, migration, script, style, test and
documentation change, scaled to its size; a small change may need a short inventory but
may not skip it.

1. **Establish the contract.** Read the applicable rules and subject documents. State
   the observable outcome, affected users and systems, non-goals and completion
   evidence before editing.
2. **Map the existing system.** Inspect the implementation, tests, schema, data flow,
   shared primitives, consumers and current Git changes. Map the whole affected state
   matrix, not only the reported screenshot: empty, populated, loading, error,
   disabled, selected, open and closed, permission, responsive, theme, motion and
   persistence. For UI, start from the closest approved Ingredients pattern; for data,
   map authority, provenance, missing values, writes, API exposure and security.
3. **Classify before coding.** Mark each affected owner keep, simplify, merge, replace
   or delete, and name the owner of each responsibility afterwards. Do not treat file
   splitting, token use, a shared wrapper, passing string-presence tests, or a
   successful build as proof of clean architecture or a cohesive experience.
4. **Implement one coherent slice.** Fix the root cause at the smallest complete
   ownership boundary. Extend an existing primitive before creating a parallel one, and
   remove the replaced behavior, owner and tests in the same change. Preserve unrelated
   working-tree changes; re-scope when the diff grows too broad to review.
5. **Verify outcomes.** Test observable behavior, transitions, boundaries and negative
   controls with representative data. Run the narrowest checks first and broaden by
   risk. A UI rebuild or visual adjustment is not complete based on compilation and
   unit tests alone: inspect the affected states at compact and wide sizes, light and
   dark, keyboard focus, text zoom and reduced motion, or report the change as visually
   unverified. Regression-check every consumer of a changed shared primitive.
6. **Close out cleanly.** Re-read the diff against the contract. Remove dead code,
   duplicate styles, stale tests, empty files and temporary artifacts. Update the owning
   document only when its contract changed, record unfinished work once in the tracker,
   and state exactly what was and was not verified.

## Rules

### Engineering

**1. Best practice is the floor.** Speed, visual iteration and partial refactors never
excuse bypassing maintainability, accessibility, data integrity, security, shared
primitives, tests or clear data ownership. Leave the system easier to change, and name
known schema, flow or ownership problems instead of leaving them unspoken.

**2. Repository hygiene.** Track only product source, migrations, tests, required
configuration and lockfiles, maintained documentation and intentional public assets;
ignore local, generated and scratch output, but never canonical migrations, generated
database types or licensing records. Remove empty files and directories; no `.gitkeep`.

**3. Public artifact privacy.** Tracked and public artifacts contain no private
workspace content, local task tracking, recovery notes, private operational instructions
or authorship-tooling labels. Audit changed tracked files for disclosure before handoff.

<a id="rule-dependency-supply-chain"></a>

**4. Dependency supply chain.** Keep the lockfile tracked and run
`node scripts/operations/quality/audit_dependencies.mjs` after dependency changes; it
fails closed and there is no standing vulnerability exception. A temporary risk
acceptance needs a new owner decision naming the advisory, paths, risk and expiry.
Review every install script and record only reviewed, version-pinned scripts in
`package.json` `allowScripts`; never approve scripts by wildcard or because they are
transitive. Remove obsolete dependencies, and stop when an upgrade conflicts with the
Node, SvelteKit, browser or deployment floor.

**5. Environment ownership.** Every environment variable has one documented consumer
and appears only in that consumer's tracked example, as defined in
[Environment Configuration](../environment.md). Change the example, local mirror,
deployed configuration, reader and tests together. Never expose a server secret through
`PUBLIC_` or `VITE_`, keep an obsolete alias, or print a secret.

**6. Test layers.** Prove each contract in the narrowest honest layer: database
enforcement in pgTAP, browser behavior in Playwright, isolated logic in Vitest, and
physical-device or subjective judgment in manual QA. Do not duplicate assertions across
runners, and do not test documentation wording. [Testing Strategy](../testing.md) owns
execution, isolation and parallelism.

**7. Semantic naming.** Name every file, component, type, function, variable and test in
plain domain language that a new contributor can understand, including units or basis
where relevant. Provider vocabulary stays inside provider adapters; external keys,
generated types, storage keys, database identifiers and public API fields are contracts
translated at focused adapters. [Project Structure](../project-structure.md#naming) owns
the conventions, including the `blendCalcAPI` namespace.

**8. Code ownership.** Views coordinate, components render one focused responsibility,
controllers own stateful flows and utilities own reusable logic. Extract repeated UI and
logic instead of copying it; split a component that joins unrelated jobs, without
creating pass-through wrappers to reduce line counts. Components, styles and types live
with their owner as described in [Project Structure](../project-structure.md); there are
no generic `helpers`, `misc` or `shared` dumping folders.

**9. Scripts and commands.** Add a root npm script only for a stable workflow a
developer is expected to run. Backfills, audits and investigations use the direct
`node scripts/...` command documented in their header.
[Repository Scripts](../../../scripts/README.md) owns script organization.

### Platform, Accessibility, And Security

**10. Mobile first and the browser floor.** Build for narrow phones first. Support
Safari/iOS 16.4, Chrome/Android 111, Edge 111 and Firefox 113, detect capabilities instead
of browser names, and give camera, clipboard, sharing and storage features a useful
failure and fallback. [Browser Testing](../browser-testing.md) owns the supported
environments and the staged browser workflow. Never refetch data merely because the
window regained focus.

**11. Accessibility.** Target WCAG 2.2 AA in normal implementation. Use native
semantics first; every control needs a name, keyboard operation, visible focus, honest
state and a practical touch target. Modal surfaces trap focus, close with Escape and
return focus. Announce changes once, honor reduced motion, support 200% text zoom and
never rely on color alone. The [Style Guide](../style-guide.md) owns the patterns.

**12. Strict Content Security Policy.** Never add `unsafe-inline` to `script-src` or
`script-src-attr`, use `javascript:` URLs, string event attributes or inline scripts.
When Svelte would emit an inline handler (for example a `load` or `error` handler on an
element with native load/error events), bind the node and attach listeners client-side
through the shared utility, and keep the server-compile regression test.

**13. Server and database security.** Deny by default. Browser roles receive only the
table operations an intentional RLS policy protects and only the RPCs the app needs.
Security-definer functions set a controlled search path, qualify objects, derive the
user from `auth.uid()`, validate bounded input and receive explicit grants. Bound every
request body before parsing, apply persistent rate limits (stricter for lookups,
uploads, submissions, auth and privileged actions), and fail closed on authentication,
authorization, moderation and rate-limit dependencies while keeping logout available.
Never return raw provider, database or stack errors or log credentials, tokens or
sensitive bodies. Re-encode accepted user images server-side before storing them.

**14. Authentication.** Keep authentication secure and predictable across localhost,
previews and production as defined in [Authentication](../authentication.md). Do not
show a user's email in ordinary app UI; prefer the display name or a safe fallback.

**15. Protected components.** The nutrient chart and the barcode scanner change
materially only with the owner's written approval.

### Interface

**16. Cohesion with the approved system.** Before editing UI, find the closest approved
Ingredients pattern and reuse or extend its primitives instead of creating a locally
similar card, control, status, animation or spacing rhythm. Changing a shared primitive
means checking every consumer; a new reusable expectation updates the
[Style Guide](../style-guide.md) in the same change. Ask for Figma screenshots or
written direction before building or materially changing a UI element, and confirm
before dropping data, controls or warnings a new design omits.

**17. Tokens and themes.** Global tokens in `src/styles/_variables.scss` hold only
app-wide decisions with stable semantic names; one-off values stay in the component's
stylesheet. Typography uses the shared semantic scale and spacing the `$app-gap-*`
scale. Every view supports light, dark and system themes through semantic color tokens
without reloading or forking markup. No box shadows in the app; keep the style calm with
rare accents and obvious primary actions.

**18. Shared primitives only.** Buttons, icons, badges, loading indicators, sheets,
view frames, disclosures, pagination, confirmations, toggles and feedback render through
their shared components; extend the primitive first when a shape or state is missing.
Loading uses the shared spinner (inside inputs, or through a button's `busy` state).
Lists page through explicit `Load more` and `Return to top` controls, never on scroll.
Destructive deletes need the shared two-step confirmation. On/off settings use the
shared toggle, not raw checkboxes. The [Style Guide](../style-guide.md#component-selection)
names each primitive and its contract.

**19. Honest controls.** Never render a control that does nothing: it acts, shows an
honest disabled state, or renders as plain information. A card with one primary action
is one full-surface native button or link, with secondary actions in a foreground layer
and no nested interactive elements. Reorderable lists use keyed items, a drag handle,
keyboard movement and move buttons, and persist only a server-validated permutation.

**20. URL-backed overlays and titles.** Meaningful overlays, sheets, scanners and
dialogs have readable path-backed routes; queries are for small modifiers only. Opening
or closing an overlay never reloads, resets or repaginates the page beneath it. Every
page and meaningful overlay sets a descriptive browser title with the app name last.
[UI Functionality](../ui-functionality.md#shared-requirements) owns the routing contract.

**21. Responsive readability.** Every surface works at the shared width and
compact-height breakpoints with readable 16px body text and roughly 44px touch targets.
Overlays fit the usable viewport, keep actions reachable and scroll their own content.
The [App-Wide Responsive Contract](../style-guide.md#app-wide-responsive-contract) lists
the required verification sizes.

**22. Plain-language failures.** Never show raw exceptions, database or provider errors,
HTTP diagnostics or `Failed to fetch`. Servers return stable issue codes with bounded
parameters; the shared client message catalog owns the wording, which says what the
user was doing, whether anything changed, and what to do next. Route failures use
SvelteKit's `+error.svelte`, and feedback uses the shared feedback components.

**23. Delight stays secondary.** Playful copy never sits beside allergen, recall,
alcohol-safety, medical, authentication, validation, warning or failure content; the
[Style Guide](../style-guide.md#feedback-and-user-facing-messages) owns the limits.

### Data And Database

**24. Supabase is the source of truth.** Fridge, Shopping List, custom foods, saved
recipes, profiles and other account records are never mirrored into browser storage or
read from it as a fallback. Browser storage holds only account-scoped drafts,
device-only preferences and disposable session context. Failed reads show an honest
retry state. [Data Architecture](../data-architecture.md) owns reads, writes, caches and
browser state.

**25. Server-first validation and one write path.** Every meaningful integrity rule is
enforced by the database or server; browser checks are feedback only. Each data domain
has one authoritative write path that derives ownership from the session, revalidates
current rules, writes atomically and returns a small typed outcome; then direct browser
writes are revoked. Protected routes load durable data on the server.

**26. Database-backed reference data.** Never hardcode catalogs, nutrient definitions,
allergens, dietary restrictions, categories, source labels or compatibility metadata in
components or constants. Seed reusable data only from observed or canonical sources,
with provenance, through a script that queries every relevant source; diagnostics that
do not write canonical data may stay source-specific.

**27. Schema first.** Inspect the schema, RLS, indexes, functions, generated types and
documented flow before building a data feature, and fix a limiting data model before
adding UI. Keep canonical tables focused and put flow, grouping and display metadata in
purpose-built tables. Update [Supabase Schema](../supabase-schema.md) and regenerate
`src/lib/types/database.types.ts` in the same change as every schema change.

**28. Verified, guarded migrations.** Migrations are forward-only; historical migrations
are never rewritten. Replay the full chain locally and run focused tests before any
push. Production receives only migration source whose exact contents are on `main`,
through `npm run db:push:dry` and `npm run db:push:auto`, never a direct linked CLI push.
Promote additive migrations with their schema map, types and tests but without the
application code that needs them; prove the deployed `main` app stays compatible; then
apply, verify and release the dependent app. Renames, removals and restrictive changes
use separate expand-migrate-switch-contract releases. Each production migration needs
the owner's approval.

**29. Continuous database and API hygiene.** When work touches a table, function,
policy, query or API field, fix small safe findings of orphaned, duplicated or stale
structure in the task, verify all use before removing anything, and record broader
findings once in the tracker.

**30. Test database isolation.** Destructive tests run against the resettable local
stack with synthetic fixtures. Every reset and test command passes `--local`, generated
test environments reject non-localhost URLs, and tooling never runs `db reset --linked`.
Routine tests never call live food providers and never copy production data.
[Database Testing](../database-testing.md) owns the workflow.

**31. Missing is not zero.** Reported zero, trace, missing, derived and unmapped stay
distinct from ingestion through storage, moderation and API output. Never store a
missing value as zero or copy it from a similar food. Where a total includes unknown
values, show a labeled subtotal naming the gaps; this display fallback never changes
stored data. [Normalized Food Nutrients](../normalized-food-nutrients.md) owns the
semantics.

**32. Food safety is server-owned and never inferred.** Package `Contains` and
`May contain` disclosures come only from source statements or confirmed facts, never
from names, categories or preferences. Compatibility evaluation (`conflict`, `checked`,
`incomplete`, `not_checked`) and preference warnings are computed on the server from
versioned policy that keeps prior snapshots; clients only render the bounded result, and
no result is described as safe or allergen-free. The
[Shared Product Catalog](../shared-product-catalog.md) owns the rules.

### Sources, Catalog, And API

**33. Licensing first.** Record a source's terms, licence and version, attribution,
storage and redistribution limits and current handling in
[Data Source Licensing](../data-source-licensing.md) before integrating it, changing
its caching, importing a release, promoting its fields or exposing them in an API. The
ledger, source registry, asset licences, attribution and API output must agree; missing
or contradictory approval means blocked.

**34. Field-level provenance, not provider trust.** Authority is chosen per field, not
per provider or product, and a provider name never creates a trust level. Barcode
evidence requires an exact normalized GTIN match. Keep origin, field authority and
verification as separate database concepts, store every source reference with dates,
never average across records or replace a reported zero, and show only neutral
attribution in detail views.

**35. Bounded, efficient requests.** Server requests go through the shared request
boundary with timeouts, bounded retries for idempotent work, `Retry-After` handling,
coalescing and caching only where terms allow. Read the database first; complete
records make no provider call. Probe barcode forms sequentially and stop at the first
exact match. Scripts back off on 429 and 503 and report partial coverage.
[Data Architecture](../data-architecture.md#external-sources) owns the details.

**36. Keep useful observed data.** Preserve accurately observed fields that may serve
nutrition, identity, safety, search or the future API when terms and privacy allow, with
full provenance; never store estimates, display fallbacks, prohibited payloads or
personal data as observations.

**37. Catalog changes go through evidence and review.** A changed label for a known
barcode is a proposed revision with evidence, checked against every source and reviewed
by a moderator; magnitude alone never discards it, and approval appends an immutable
revision. Clear identity contradictions stay private. A user identity that conflicts
with a verified barcode must drop the barcode to stay private. Categories, images and
servings follow the same API → database → UI path with evidence. Label OCR and GS1
Digital Links are input aids only: OCR values only fill the form until the user saves,
and a QR link yields only its verified GTIN. The [Shared Product Catalog](../shared-product-catalog.md)
and [Barcode Scanning](../barcode-scanning.md) own the details.

**38. The API is a separate contract.** blendCalcAPI reads only active canonical catalog
records, never calls providers, pages with bounded indexed queries, exposes neutral
provenance and stable errors, and never exposes users, private foods, pending
submissions, evidence or storage paths. Public access waits for redistribution rights,
corrections, limits, monitoring and abuse controls. [blendCalcAPI](../blendCalcAPI/README.md)
owns the contract.

**39. Versions are independent.** `package.json` alone holds the app version; the API,
migrations, catalog revisions, placement and browser storage keep their own versions.
Node.js 24 is the only supported runtime. [Versioning](../versioning.md) owns the
policy and commands.

### Branch And Delivery Workflow

**40. One branch per responsibility.** Before changing tracked content, create a
short-lived branch from current `staging` named `<type>/<ID>-<short-description>` for a
tracker item; never edit on `staging` or `main`. A new responsibility gets a new branch
without waiting to be asked. Use the primary checkout; an auxiliary worktree is only for
preserving unrelated uncommitted work, an explicit request for simultaneous checkouts,
or a documented release candidate. Never stash, discard or absorb unrelated changes.

<a id="rule-delivery-authority"></a>

**41. Delivery authority.** `Go` and equivalents authorize implementation and
verification, not release. `Ship`, `ship it`, `send it` or an unambiguous equivalent for
the exact item or named batch authorizes its commits, pushes, staging integration, main
promotion, deployment, guarded schema-first migration and `gh tk done` once every gate
passes, without asking again at each mechanical step. It never absorbs unrelated work or
permits bypassing a failure. Without it, do not commit, push, merge or deploy.

**42. Coherent commits.** One responsibility per commit, with its implementation, tests,
documentation, generated files and lockfile together, and a specific
`type(scope): imperative outcome` message with `tk-<ID>` after the colon for tracked
work. Stage by path or hunk and never sweep in unrelated changes.

**43. Promotion through staging.** Merge an approved branch into `staging` only after its
checks pass; merging ships it, because `main` then fast-forwards to that exact commit
once every required check passes on it. Never skip staging. Run at most one complete
hosted browser matrix per unique tree and reuse it only for an identical tree. Merge a
schema-first migration and, after it is applied, its dependent application separately.

**44. Clean up after merge.** Once a branch is proven merged and its target's checks
pass, delete it and any clean auxiliary worktree; never delete `main`, `staging`, dirty,
unpushed or unmerged work, or a partly promoted migration or app branch.

<a id="rule-tracker-flow"></a>

**45. Tracker flow.** The private `blendCalc Work` GitHub Project, used only through
`gh tk` (see `.tk.json`), holds every active item; nothing mirrors it. The item says
what and why; the pull request proves it.

1. **Pick** the highest-severity, then highest-priority Ready item unless the owner names
   one, after checking duplicates with `gh tk list --all`.
2. **Claim** it with its branch and `gh tk move <ID> progress`; never work an item left in
   Triage or Ready or reopen a Done one.
3. **Execute** one responsibility and record unrelated findings once with `gh tk new`.
   Creating an item is tracking, not authorization.
4. **Prove** it in the pull request: `tk-<ID>`, the checked acceptance list and linked
   runs. Owner checks go through `gh tk ask <ID>` with the branch, route, setup and
   numbered steps in `Next:`.
5. **Deliver** under Rule 41, then run `gh tk done <ID> <merged PR URL>`; nothing else
   marks Done.
6. **Leave the board honest:** every open item has a current `Next:`, blocked work says
   `Next: Blocked: <reason>`, and duplicates are archived with a reason.

### QA

<a id="rule-qa-process"></a>

**46. Manual QA is for what automation cannot prove.** Automation owns deterministic
code, schema, migration, API, RLS, build, lint and rendered-browser checks. Manual QA
covers visual judgment, real devices, named browsers, assistive technology,
operating-system permissions and owner decisions; emulation never proves a physical
device. Repros give exact numbered steps, concrete inputs, expected outcomes and local
links. Clear search, barcode, validation, calculation and mapping behavior only after a
representative corpus with positive and negative or boundary controls. Database setup
and restoration use exact commands against the disposable local database. Use test
credentials and synthetic data only.

**47. Clearance is earned.** A check stays open until the owner confirms it or
automation proves its complete outcome. Never mark an unproven check passed or silently
delete coverage; retire a superseded check with its reason. At the end of a QA run,
retry every failed, blocked or partial check once its environment is available, from a
restored baseline and with the full corpus, without weakening the expectation.
