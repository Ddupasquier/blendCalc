# Development Rules

Last reviewed: 2026-10-04

## Purpose

These are the authoritative engineering and product-development requirements for
blendCalc. They contain settled decisions and remain the source of truth when another
document, an older implementation, or a current audit finding disagrees.

Use this document in three passes:

1. Follow the [Canonical Change Lifecycle](#canonical-change-lifecycle) for every task.
2. Open the relevant subject in [Rule Groups](#rule-groups) when working across a domain.
3. Use the [Rule Finder](#rule-finder) or the document outline when looking for one
   specific requirement.

## Canonical Change Lifecycle

This lifecycle is mandatory for every feature, fix, adjustment, refactor, migration,
script, style change, test change, and documentation behavior change. Apply each step at
the scale of the request; a small correction may need a short inventory, but it may not
skip the inventory.

### 1. Establish The Contract

1. Read the applicable rules in this document. Read the
   [development-audit method](dev-rules-audit.md) when performing or updating an audit.
2. Read every applicable domain source identified by
   `docs/development/README.md`.
3. State the observable outcome, affected users and systems, explicit non-goals, and
   completion evidence before editing.
4. Compare the request with maintained contracts. Stop and ask which contract should
   change when they conflict; never rewrite documentation merely to make an
   implementation appear compliant.

### 2. Map The Existing System

1. Inspect the relevant implementation, tests, schema, data flow, shared primitives,
   consumers, current Git changes, and indirect callers before choosing an approach.
2. Map the complete affected state matrix rather than only the reported screenshot or
   happy path. Include applicable empty, populated, loading, error, disabled, selected,
   open/closed, permission, responsive, theme, motion, and persistence states.
3. For UI work, identify the closest approved Ingredients pattern and compare its
   structure, ownership, spacing, typography, controls, states, and responsive behavior.
4. For data-backed work, map authority, provenance, missing-value semantics, reads,
   writes, migrations, API exposure, security boundaries, and cleanup opportunities.

### 3. Classify Before Coding

Classify each affected implementation owner as **keep**, **simplify**, **merge**,
**replace**, or **delete**. Define which route, component, utility, server service,
table, or document owns each responsibility after the change. Do not preserve obsolete
behavior merely because a component or test already exists. Do not treat file splitting,
token use, a shared wrapper, passing string-presence tests, or a successful build as
proof of clean architecture or a cohesive experience.

### 4. Implement One Coherent Slice

Fix the root cause through the smallest complete ownership boundary. Reuse or extend an
appropriate primitive before creating a parallel one. When replacing a behavior,
surface, fallback, or owner, remove the superseded implementation and tests in the same
change unless a documented compatibility period is required. Do not stack a new shared
shell around legacy padding, surfaces, interactions, or state logic without reconciling
the duplicate responsibility. Preserve unrelated working-tree changes and stop to
re-scope when the active diff becomes too broad to review confidently.

### 5. Verify Outcomes

1. Test observable behavior, state transitions, boundaries, negative controls, and
   representative data—not only implementation text or component presence.
2. Run the narrowest relevant checks first, followed by the broader regression checks
   justified by the affected ownership boundary.
3. For observable UI work, directly inspect the complete affected state matrix at the
   required compact, wider, light, dark, keyboard, focus, text-zoom, and reduced-motion
   conditions. A UI rebuild or visual adjustment is not complete based on compilation
   and unit tests alone. If the required visual environment is unavailable, report the
   change as visually unverified and incomplete rather than presenting it as finished.
4. Regression-check every consumer of a changed shared primitive.

### 6. Close Out Cleanly

Re-read the touched code against the contract, rules, audit, domain documents, and
current diff. Remove obsolete components, dead code, duplicate styles, stale tests,
empty files and directories, and temporary artifacts. Update maintained documentation
only when its owned contract, schema, structure, or reusable expectation changed. Record
unfinished work once in the designated active project tracker and state exactly what
was and was not verified. Never claim completion from green automation
alone when the requested outcome is visual, experiential, device-specific, or otherwise
unobserved.

Maintain the rules and audit method as the project evolves. Add only settled,
repeatable requirements here. Keep active findings in the designated project tracker;
the audit document remains a procedure, not a findings list.

## Rule Groups

| Group                                                                           | Covers                                                                            |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [Engineering Standards](#engineering-standards)                                 | Change process, hygiene, dependencies, testing, privacy, and cohesion             |
| [Platform, Accessibility, And Security](#platform-accessibility-and-security)   | Responsive/browser support, accessibility, CSP, and server boundaries             |
| [Product Flow And Search](#product-flow-and-search)                             | Core journeys, search relevance, and progressive results                          |
| [Visual System And Interaction](#visual-system-and-interaction)                 | Tokens, components, buttons, cards, destructive actions, and reordering           |
| [State, Data, And Code Ownership](#state-data-and-code-ownership)               | Supabase authority, validation, loading, component boundaries, and file ownership |
| [Branch And Delivery Workflow](#branch-and-delivery-workflow)                   | Branches, commits, promotion, screenshots, and rebuild policy                     |
| [Database And Reference Data](#database-and-reference-data)                     | Schema quality, migrations, reference catalogs, and seed workflows                |
| [External Sources And Catalog Evidence](#external-sources-and-catalog-evidence) | Provider requests, provenance, enrichment, licensing, allergens, and OCR          |
| [Catalog And API Product Features](#catalog-and-api-product-features)           | Retained data, categories, images, servings, API reads, and versioning            |
| [Runtime And Responsive Behavior](#runtime-and-responsive-behavior)             | Loading, SSR, mobile density, backend behavior, sheets, and route views           |
| [QA And Shared View Primitives](#qa-and-shared-view-primitives)                 | QA workflow plus shared view, sheet, icon, badge, and screenshot behavior         |
| [Validation, Lists, And Routes](#validation-lists-and-routes)                   | DB validation, list movement, URL state, metadata, naming, and catalog divergence |

## Rule Finder

Use the grouped navigation above when reading by subject. Use this compact finder
when you already know the rule you need.

| Rule                                                                             | Rule                                                                     | Rule                                                                               |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| [Core Engineering Rules](#rule-best-practices)                                   | [Canonical Change Lifecycle](#canonical-change-lifecycle)                | [Mandatory Rules Preflight](#rule-rules-preflight)                                 |
| [Repository Hygiene](#rule-repository-hygiene)                                   | [Dependency Supply-Chain Safety](#rule-dependency-supply-chain)          | [Environment Ownership](#rule-environment-ownership)                               |
| [Test Layer Ownership](#rule-test-layer-ownership)                               | [Public Artifact Privacy](#rule-public-artifact-privacy)                 | [Cross-View Cohesion](#rule-cross-view-cohesion)                                   |
| [Browser And Mobile Compatibility](#rule-browser-compatibility)                  | [Accessibility](#rule-accessibility)                                     | [Strict Content Security Policy](#rule-content-security-policy)                    |
| [Server And Database Security Boundaries](#rule-server-database-security)        | [Search Relevance](#rule-search-relevance)                               | [Explicit Pagination Controls](#rule-pagination-controls)                          |
| [Shared Loading Indicators](#rule-loading-indicators)                            | [Design Tokens And Spacing](#rule-design-tokens)                         | [Light And Dark Theme Support](#rule-theme-support)                                |
| [Component Styles And Folder Structure](#rule-style-file-boundaries)             | [Canonical Project Map](../project-structure.md)                         | [Shared Style Utilities](#rule-shared-style-utilities)                             |
| [Reusable Components And Buttons](#rule-reusable-components)                     | [Circular Icon Alignment](#rule-circular-icon-alignment)                 | [Ingredient Card Media](#rule-ingredient-card-media)                               |
| [Verified Status Badge](#rule-verified-status-badge)                             | [Destructive Action Confirmation](#rule-destructive-action-confirmation) | [Primary Card Interactions](#rule-primary-card-interactions)                       |
| [Reorderable Collections](#rule-reorderable-collections)                         | [Component And Route Boundaries](#rule-component-boundaries)             | [Targeted Component Responsibilities](#rule-targeted-component-responsibilities)   |
| [Semantic Naming](#rule-semantic-naming)                                         | [Manual Entry Modularization](#rule-manual-entry-modularization)         | [Database And API-Driven Data](#rule-no-hardcoded-reference-data)                  |
| [Schema Documentation Synchronization](#rule-schema-documentation)               | [Database And API Hygiene](#rule-database-api-hygiene)                   | [Manual Entry Nutrient Classification](#rule-manual-entry-nutrient-classification) |
| [Canonical Category Picker](#rule-canonical-category-picker)                     | [USDA Food Source Priority](#rule-usda-source-priority)                  | [Source Quality Measurement](#rule-source-quality-measurement)                     |
| [Field-Level Product Enrichment](#rule-field-level-product-enrichment)           | [National Nutrition Datasets](#rule-national-nutrition-datasets)         | [Missing Nutrient Semantics](#rule-missing-nutrient-semantics)                     |
| [Product Ingredients And Allergen Disclosure](#rule-product-allergen-disclosure) | [Compatibility Evaluation Status](#rule-compatibility-evaluation-status) | [Nutrition Food Deep Dive](#rule-nutrition-food-deep-dive)                         |
| [Confirmed Label OCR](#rule-confirmed-label-ocr)                                 | [GS1 Product QR Safety](#rule-gs1-digital-link)                          | [Source Lifecycle Reviews](#rule-source-lifecycle-reviews)                         |
| [Data Source Licensing Ledger](#rule-source-licensing-ledger)                    | [Future Public Data API And Retention](#rule-store-useful-api-data)      | [Versioned Catalog Read API](#rule-catalog-read-api)                               |
| [Independent App And API Versioning](#rule-app-versioning)                       | [Ingredient Source And Trust Identity](#rule-ingredient-provenance)      | [Private Custom Food Classification](#rule-private-custom-food-classification)     |
| [External API Request Efficiency](#rule-external-api-request-efficiency)         | [External API Rate Limits](#rule-api-rate-limit-handling)                | [Source-Backed Food Images](#rule-source-backed-food-images)                       |
| [Source-Backed Food Servings](#rule-source-backed-food-servings)                 | [Source Product Name Formatting](#rule-source-product-name-formatting)   | [Weight And Volume Conversions](#rule-serving-weight-volume-conversions)           |
| [Backend And Validation](#rule-backend-best-practices)                           | [Test Database Isolation](#rule-test-database-isolation)                 | [Exclusive Ingredient List Membership](#rule-exclusive-list-membership)            |
| [Atomic Bulk Ingredient Moves](#rule-bulk-list-moves)                            | [Long-Press Ingredient Selection](#rule-long-press-selection)            | [Sheets, Views, And URL State](#rule-bottom-sheet-flows)                           |
| [Readable URLs And Browser Titles](#rule-page-metadata)                          | [Privileged Actions](#rule-privileged-action-badges)                     | [QA Process](#rule-qa-process)                                                     |
| [QA Task Consistency](#rule-qa-task-consistency)                                 | [MVP QA Priorities](#rule-qa-priorities)                                 | [Unfinished Work Ownership](#rule-unfinished-work-ownership)                       |
| [Issue Discovery And Ticket Authority](#rule-ticket-creation-authority)          | [Development Audit Method](dev-rules-audit.md)                           |                                                                                    |

## Rules

These are the working rules gathered from prior product and implementation decisions.

### Engineering Standards

<a id="rule-best-practices"></a>

#### Rule 0 — Best Practices

Best practices are mandatory across every layer
of the app. Do not treat speed, visual iteration, or partial refactors as permission to
bypass maintainability, accessibility, data integrity, security, reusable primitives,
design tokens, tested behavior, clean architecture, or clear database ownership. If a
requested implementation conflicts with these rules or a defensible best practice, stop
and call out the conflict before writing code.

<a id="rule-rules-preflight"></a>

#### Rule 0a — Rules Preflight

Execute the
[Canonical Change Lifecycle](#canonical-change-lifecycle) for every change. It is a
required design, implementation, verification, and cleanup process—not an optional
handoff audit. The lifecycle scales with the task but no phase may be silently skipped.
The rules remain authoritative over task tracking and the audit method. When a request
conflicts with a maintained contract, stop the active queue, explain the conflict in
plain language, and ask which contract should change before editing.

<a id="rule-repository-hygiene"></a>

#### Rule 0b — Repository Hygiene

Keep the remote repository limited to
deliberate product source, migrations, tests, required configuration and lockfiles,
maintained documentation, and intentional public assets. Gitignore local environment
files, editor/workspace metadata, local TODO and QA trackers and screenshots, recovery
notes, database scratch queries, temporary exports, generated audit output, test
reports, logs, caches, and build artifacts. Before adding a new tool or workflow, audit
the files it creates and add narrowly scoped ignore rules for non-product output.
Remember that `.gitignore` does not remove files already tracked: delete or explicitly
untrack obsolete repository fluff after confirming it is not a required product
artifact. Do not hide canonical migrations, source code, maintained API contracts,
generated database types required by the app, dependency lockfiles, or durable licensing
records merely because they are generated. Gitignore is repository hygiene, not a
substitute for deleting dead code, documenting reproducible artifacts, or keeping
secrets out of files entirely. Empty files and empty directories are cleanup artifacts,
not project structure. Remove them before every handoff unless a current tool or runtime
explicitly requires the empty path; document that rare requirement beside the owning
configuration. Do not use `.gitkeep` to preserve speculative directories—create a
directory when it gains real content and remove it when its final file is removed.

<a id="rule-public-artifact-privacy"></a>

#### Rule 0c — Public Artifact Privacy

Keep tracked and public artifacts limited to product source, durable engineering
contracts, reproducible verification, and information intentionally meant for project
users or contributors. Do not publish private workspace content, local task tracking,
recovery context, private operational instructions, generated-by labels, or unrelated
maintenance metadata. Keep machine-local workflow context outside version control and
audit changed tracked files for accidental disclosure before handoff. Technical HTTP
`User-Agent` headers and dependency package names remain valid protocol and runtime
terminology.

<a id="rule-cross-view-cohesion"></a>

#### Rule 0d — Cross View Cohesion

Every feature, fix, adjustment, and
refactor must preserve cohesion with the established application system. Before editing
UI, identify the closest approved Ingredients pattern, inspect its reusable primitives
and states, and compare the proposed behavior with sibling views. Reuse or extend the
existing primitive when the purpose is the same; do not create a locally similar card,
control, focus treatment, status, animation, spacing rhythm, or responsive behavior.
A view-specific difference is acceptable only when its distinct function requires it,
and the difference must remain local and intentional rather than silently redefining a
shared pattern.

Changing a shared primitive requires checking every consumer for visual, behavioral,
responsive, and accessibility regressions. Before handoff, review every applicable
resting, hover, focus, active, selected, disabled, loading, error, empty, open/closed,
compact, mobile, desktop, reduced-motion, and text-zoom state—not only the screenshot or
state that prompted the change. If a deliberate change establishes or replaces a
reusable expectation, update the style guide and relevant tests in the same task.
Cohesion is a completion requirement, not a later polish pass.

<a id="rule-dependency-supply-chain"></a>

#### Rule 0e — Dependency Supply Chain

Treat dependency installation as a
supply-chain boundary. Keep the lockfile tracked, run the maintained vulnerability
audit after dependency changes, and resolve supported security updates before handoff.
Review every package install script before allowing it to execute. Record only the
reviewed, version-pinned package scripts in `package.json` `allowScripts`; never approve
all current or future scripts through a wildcard, suppress the review prompt globally,
or accept a script merely because it is transitive. Re-review a package when its pinned
script version changes. Remove obsolete dependencies rather than preserving them as
speculative compatibility, and stop when a required upgrade conflicts with the Node,
SvelteKit, browser, or deployment compatibility floor.

Use `node scripts/operations/quality/audit_dependencies.mjs` for the blocking audit.
It shows the full lockfile findings and separately requires clean production and
development trees. There is no active vulnerability exception. The former temporary
braces exception was retired after upstream withdrew advisory `GHSA-vfj7-8cjw-p6xm`
on October 23, 2026; the reviewed style checks remain mandatory.

Execution, network, parse and finding errors fail closed. Any future temporary risk
acceptance requires a new explicit owner decision identifying the advisory, exact
affected paths, risk and fixed expiry; no exception or renewal is automatic. Remove
unused acceptance policy once a compatible patch or advisory withdrawal resolves it.
Reused release evidence must pass the current audit too. Raw `npm audit` remains
available and reports all current findings.

<a id="rule-test-layer-ownership"></a>

#### Rule 0f — Test Layer Ownership

Use the narrowest test layer that can
prove a contract honestly. Database enforcement belongs in the local database suite,
browser-dependent behavior belongs in Playwright, isolated logic and synthetic branches
belong in Vitest, and physical-device or subjective judgment remains manual QA. Do not
duplicate assertions across runners or move pure calculations, schema contracts,
provider mappings, or injected failures into browser flows. Follow the execution,
isolation, parallelism, and evidence rules in [Testing Strategy](../testing.md).

<a id="rule-environment-ownership"></a>

#### Rule 0g — Environment Ownership And Synchronization

Every environment variable must have one documented consumer and appear only in that
consumer's tracked example. Keep local application, privileged-operation, test, Vercel,
and Supabase Edge Function contracts separate as defined in
[Environment Configuration](../environment.md). When adding, removing, renaming, or
rotating a value, update the applicable tracked example, ignored local mirror, deployed
Vercel or Supabase configuration, source reader, and focused tests in the same task.
Never duplicate a secret into unrelated environments, expose a server secret through
`PUBLIC_` or `VITE_`, preserve an obsolete alias after its replacement is confirmed, or
print secret values in logs, documentation, tests, issues, or command arguments.

### Platform, Accessibility, And Security

**1.** Build mobile-first. Every screen and component should work on narrow phones
before wider layouts.

<a id="rule-browser-compatibility"></a>

#### Rule 1a — Browser Compatibility

Build and test browser features against
an explicit compatibility floor. The current app floor is Safari/iOS 16.4,
Chrome/Android 111, Edge 111, and Firefox 113. Keep Vite and CSS build targets explicit,
provide `vh` before `dvh` fallbacks, account for device safe areas, and feature-detect
optional browser APIs instead of assuming they exist. Camera, clipboard, sharing,
storage, and other device-backed features must fail with useful guidance and preserve a
non-device fallback when practical. Do not use browser-name checks when capability
checks can answer the real question. Follow the staged browser workflow in
[Testing Strategy](../testing.md) while developing a browser-facing change: use
affected Chromium
flows during development and the short Chromium/WebKit smoke suite at release.
Reserve exhaustive coverage for weekly/manual runs or a substantial release whose
changes justify it; reuse passing exact-candidate evidence for unchanged promotions.
Move deterministic rendered behavior into Playwright instead
of preserving source-text assertions, duplicate jsdom interaction tests, or assigning
reproducible browser checks to the user. Audit existing component tests whenever a
Playwright flow expands; remove every interaction assertion the routed browser scenario
fully supersedes, while retaining isolated calculation, callback, failure-injection,
and data-policy coverage that the real route cannot create deterministically. Treat
the current and previous two stable desktop releases, iOS Safari, Android Chrome,
portrait/landscape, and assistive technology as supported environments to check when
the changed behavior depends on them. They are not mandatory full matrices for every
handoff; record environments not directly verified without claiming certification.
Do not reload or refetch page data merely because the browser
window regains focus; focus changes are not evidence that application data changed and
must not interrupt forms, selections, overlays, or other in-progress work. Synchronize
known mutations through explicit domain events and update local state in place.

<a id="rule-accessibility"></a>

#### Rule 1b — Accessibility

Target WCAG 2.2 AA and treat accessibility as
part of normal implementation, not a later polish pass. Use native semantic elements
first; add ARIA only when the resulting pattern is valid. Every control needs an
accessible name, keyboard operation, visible focus, honest state, and a practical touch
target. Dialogs and modal sheets must move focus inside, keep focus inside while modal,
close with Escape where a keyboard is present, and return focus to the opening control.
Announce loading, validation, and result-count changes without duplicating visible
warnings. Honor reduced-motion settings, preserve content at 200% text zoom, avoid
color-only meaning, and verify important flows with VoiceOver on Safari and TalkBack on
Android Chrome. Functional motion must explain a state or spatial change and remain
reversible: a surface or status that animates into view must transition out coherently,
list exits must be paired with reflow, and state transforms must animate in both
directions. Route JavaScript-driven durations through the shared reduced-motion helper;
CSS motion remains covered by the global reduced-motion rule. Do not add animation to
static content merely for decoration. Ambient progress, scanning, and loading motion
may loop only while the related process is active and must stop or become immediate
under reduced-motion preferences. Compact ingredient cards with a preference conflict
must retain the shared full-card amber `CardWarningFrame`; do not replace it with an
inline warning icon, text block, or image treatment. The frame must use the shared
three-pixel border treatment, remain solid at the right, and fade toward the left without
changing card geometry. The card's accessible action label
must include the warning text so the visual edge is not the only communicated signal.

<a id="rule-content-security-policy"></a>

#### Rule 1c — Content Security Policy

Keep the Content Security Policy
strict in development and production. Do not add `unsafe-inline` to `script-src` or
`script-src-attr`, use `javascript:` URLs, string-valued event attributes, or raw inline
scripts to work around a violation. Svelte server rendering can emit inline
`this.__e=event` capture attributes when `load` or `error` handlers, actions, or spread
attributes are attached directly to elements with native load/error events. For those
elements, bind the DOM node and attach standard event listeners client-side through a
shared utility instead. Preserve cached-resource handling, remove listeners during
effect cleanup, and add a server-compile regression test that rejects inline event
attributes. Fix the emitting component rather than weakening the policy.

<a id="rule-server-database-security"></a>

#### Rule 1d — Server Database Security

Use deny-by-default server and
database boundaries. Browser Data API roles receive only the table operations protected
by an intentional RLS policy and only the RPCs explicitly required by the app; RLS does
not justify broad `TRUNCATE`, `REFERENCES`, `TRIGGER`, `MAINTAIN`, or default public
function privileges. Security-definer functions must use a controlled search path,
schema-qualify referenced objects, derive user ownership from `auth.uid()` instead of a
caller-provided user id, validate bounded inputs, and receive explicit role grants.
Service-role credentials and internal maintenance functions stay server-only.

Bound every JSON, form, and upload request before parsing, reject unsupported content
types and request encodings, and set route limits from the actual domain payload rather
than a universal oversized maximum. Apply persistent server-side rate limits to API
reads and mutations with stricter quotas for expensive external lookups, uploads,
catalog submissions, feedback, authentication actions, password changes, profile
mutations, and privileged actions. Store only keyed pseudonymous quota subjects and
prune expired counters. Authentication, authorization, account moderation, and
rate-limit dependencies fail closed; logout remains available during an account status
outage. Never return raw provider, database, or stack errors to users, and never log
credentials, tokens, full authorization headers, or sensitive request bodies.
Decode and re-encode accepted user images server-side with bounded pixel dimensions
before persistence so file signatures alone never authorize malformed image structure,
embedded metadata, animation, or decompression-heavy payloads.

### Product Flow And Search

**2.** Keep the user flow simple. Barcode scanning, search, manual entry, fridge,
shopping, Mix, and saved recipes should feel like a guided flow instead of disconnected
tasks.

<a id="rule-search-relevance"></a>

#### Rule 2a — Search Relevance

Search candidate gathering, cross-source
deduplication, preference-aware ordering, relevance ranking, and pagination belong on
the server so the UI only renders the ordered result pages. Rank direct description
matches before metadata-only matches, prioritize matches within the first three
description words, and keep later matches available below stronger results. Use exact
required-word queries first and a wider partial-word fallback for unfinished input; do
not replace real search with hardcoded correction lists. Source quality, user
preferences, and alphabetical order are tie-breakers after textual relevance, not
substitutes for relevance. Authenticated private search must read the database through
the server; do not maintain a browser-local ingredient catalog as a failure fallback.

<a id="rule-pagination-controls"></a>

#### Rule 2b — Pagination Controls

Paginated result lists must use bounded
server pages, loading guards, stable ordering, and the shared footer containing explicit
`Load more` and `Return to top` controls. Never fetch another page from a scroll
threshold or intersection observer; loading must require a deliberate user action and
preserve the current scroll position. Show `Load more` only while another page exists.
Show `Return to top` only when the list actually overflows its scroll area. Use
`PaginatedListControls.svelte` instead of rebuilding these controls inside a feature.
Do not expose numbered pages, Previous/Next page navigation, or replacement-page
transitions anywhere in the user-facing application. API and database reads remain
bounded and cursor/offset paginated behind the progressive list controls.

### Visual System And Interaction

<a id="rule-design-tokens"></a>

#### Rule 3 — Design Tokens

Keep global design tokens genuinely app-wide.
`src/styles/_variables.scss` owns values reused by independent components or shared UI
primitives: the typography scale, spacing scale, app-shell surfaces, status roles,
breakpoints, common control dimensions, and other deliberate system-wide decisions.
Do not add a global variable for a value used by only one component, one button variant,
one illustration, or one temporary design pass. Put that value directly in the
component's paired SCSS file, or use a clearly named component-local SCSS variable when
it improves repeated calculations within that file. Global tokens must use stable,
semantic names and direct readable values; do not preserve implementation-era names
such as `figma` or `rebuild`, source-color aliases, duplicate semantic layers, or chains
where one variable points to another variable that points to the real value.
Use the maintained, Ingredients-derived implementation reference in
`docs/development/style-guide.md` when selecting tokens, primitives, and established visual patterns.
This development-rules file remains authoritative when the documents overlap.
All application `font-family`, `font-size`, `font-weight`, `line-height`, and
`letter-spacing` declarations must use the shared semantic typography scale or explicit
inheritance. Do not add route-local clamps, nearby font sizes, numeric weights, or
one-off tracking and line-height values. Fix layout constraints before shrinking type,
and extend the app-wide scale only when multiple independent surfaces need a genuinely
new role.

<a id="rule-spacing-tokens"></a>

#### Rule 3a — Spacing Tokens

Use the shared `$app-gap-*` scale for spacing
that establishes the app's repeated rhythm between controls, cards, sections, and
layouts. The standard rebuilt-view gap is `$app-gap-md` (`0.75rem`). A genuinely unique
component measurement may remain in that component's paired stylesheet; do not pollute
the global token file merely to avoid writing a local value. Repeated local values
should become a component-local variable first and graduate to a global token only when
multiple independent components share the same design decision.

<a id="rule-shared-style-utilities"></a>

#### Rule 3b — Shared Style Utilities

Centralize repeated styling behavior. If
the same accessibility helper, visually hidden text pattern, focus treatment, viewport
fallback, motion preference, card shell, control state, or layout pattern appears in two
places, move it into a shared utility, primitive, mixin, or token-backed class instead
of maintaining feature-local copies. Keep genuinely unique component presentation local;
do not create abstractions with no second use. Shared utilities must use semantic SCSS
tokens and must not become a dumping ground for unrelated feature styles. Shared motion
timing, easing, reduced-motion handling, disclosure behavior, and cross-feature Web
Animations helpers belong in `src/lib/utils/animation`. Keep genuinely unique keyframes
and movement geometry beside the reusable component that owns them; do not force
semantically different motion into one generic sequence.

<a id="rule-theme-support"></a>

#### Rule 3c — Theme Support

Every app view and reusable component must
support the shared light, dark, and device-following color themes. Use semantic
app-wide color tokens routed through the maintained theme custom properties; do not
hardcode page, panel, control, text, focus, border, status, or action colors that become
unreadable in another theme. Component-specific illustration and data-label colors may
remain local only when their contrast and intended appearance are independent of the
surrounding theme. Preserve WCAG 2.2 AA contrast, visible focus, semantic warning/error
roles, media legibility, and the established Ingredients hierarchy in every theme.
Store the account preference in `profiles`, mirror only the validated preference to the
theme bootstrap cookie, render the correct theme before hydration, and let `system`
respond to operating-system changes. A theme change must never reload the page, reset
in-progress UI, or fork component markup by theme.

**4.** Do not use box shadows. Use borders, spacing, and background contrast instead.
The standalone documentation site has a scoped exception for restrained illustration
and modal shadows. This does not change the application component contract.

**5.** Keep the visual style calm, polished, and not overstimulating. Accent colors
should be rare and intentional.

**6.** Make important actions obvious. Barcode scan, save, add, and confirm actions
should be easy to find without overwhelming the screen.

<a id="rule-reusable-components"></a>

#### Rule 7 — Reusable Components

Prefer reusable components for repeated UI.
One-off components are a strong code smell. If two components, blocks, controls, cards,
rows, dialogs, sheets, pills, headers, action areas, or list sections are basically the
same, extract or extend a reusable component instead of copying the pattern. Do not
reimplement close buttons, pagination, sorting, controls, icons, spacing wrappers, or
card shells ad hoc. A one-off is acceptable only when the UI and behavior are genuinely
unique and unlikely to repeat; if that changes later, refactor immediately. Repeated
expand/collapse sections must use the shared collapse component so summary spacing,
left-side chevrons, right-side badges/actions, focus treatment, and open-state behavior
remain consistent. Every native disclosure must use the shared animated-details
behavior so opening and closing motion is consistent, preserves mounted child state,
supports programmatic controls, and becomes immediate under reduced-motion preferences.

<a id="rule-button-primitives"></a>

#### Rule 8 — Button Primitives

All app buttons must use shared button
primitives. Circular icon actions, square icon controls, and rounded rectangle CTAs must
render through reusable components so icon swaps, spacing, tap targets, disabled states,
loading states, and typography stay consistent. Do not hardcode button dimensions, icon
centering, icon wrappers, hover states, active states, disabled states, or one-off
button layouts inside feature components. If a needed button shape or state does not
already exist, extend or create the shared primitive first, then use it in the feature.
An icon-only action defaults to the circular `CircleIconButton`. Reserve the squarish
`IconControlButton` for a deliberate compact horizontal control cluster where several
adjacent controls share one toolbar or input row, such as the Ingredients search,
barcode, filter, and manual-entry controls. A lone icon-only action, floating action,
or icon action placed beside ordinary content remains circular. A clustered row may
still use circles when that is the established design; the row is an exception that
permits the squarish control shape, not a requirement to use it. Never make a standalone
icon action squarish through feature-local radius or dimension overrides.

<a id="rule-circular-icon-alignment"></a>

#### Rule 8a — Circular Icon Alignment

Every icon inside a circular container
must be centered both horizontally and vertically by the shared `CenteredIcon` layer.
Interactive circles must use `CircleIconButton`, `CloseButton`, or another approved
shared button; non-interactive icon circles must use `CircularIconFrame` through a
focused component such as `StatusIconBadge`; circular avatars, circular food symbols,
and circular image previews must use `CircularMediaFrame`. These primitives own equal
width and height,
`inline-flex` or `flex` with `align-items: center` and `justify-content: center`,
clipping, token-backed container/icon sizing, and a zero-line-height inner icon wrapper.
Shared circular primitives must not apply a
family-wide optical translation that moves every child away from the mathematical
center. A genuinely asymmetric icon may receive an exceptional token-backed correction
only through its focused reusable component after visual QA; feature components must not
recreate circular wrappers, duplicate centering CSS, or compensate with glyph
whitespace, manual margins, one-off transforms, or browser-default alignment.

<a id="rule-ingredient-card-media"></a>

#### Rule 8b — Ingredient Card Media

Ingredient-card media must render
through the shared `IngredientCardMedia` resolver and `IngredientCardMediaLane`
presentation component. `IngredientCardMedia` owns food-image selection, stored
placement, alt text, image-failure state, and fallback-symbol resolution.
`IngredientCardMediaLane` owns the full-height lane, clipping, fade, interaction, and
image-or-fallback slot. Source-backed product images and database-driven fallback food
symbols use that same full-height left media lane,
left-corner clipping, fade, content offset, and warning-edge layering. The shared mask
must reach full transparency before the lane's text-facing boundary so source images
with opaque rectangular backgrounds do not leave a visible vertical seam. When a
contained or shifted image ends before the standard mask does, derive the mask radius
from the measured rendered image edge and finish the fade at least three pixels before
that edge. This is a render-time normalized constraint, not a fixed persisted crop or
card-specific offset, so existing images and every responsive card size receive the
same protection. Use a broad
elliptical transition with a soft intermediate opacity rather than a straight vertical
edge or abrupt opacity drop. The approved shared mask uses a `100%` horizontal radius
and `140%` vertical radius in `IngredientCardMediaLane.scss`; preserve that
component-local gradient across saved cards, search cards, and placement previews unless
a later deliberate visual decision replaces it. Card-image horizontal placement is
intentionally one-directional: the default keeps the image flush with the card's outer
edge so unused containment space falls on the faded, text-facing side. Adjustment may
shift the image left beneath the fade but must never move it right and expose an outer
gap. Keep that
control usable when a contained image does not overflow by allowing a bounded left
shift that always leaves a meaningful portion of the image visible. The shared geometry,
drag behavior, slider, smart suggestion, persisted validation, saved/search rendering,
and exact card preview must all use that same constraint. Fallback symbols must not use
a circular container inside saved or search-result cards. Center fallback symbols
vertically and place their horizontal center exactly halfway between the card's outer
edge and the shared title-start line. Derive that line from the same shared card-layout
measurement used by saved cards, search cards, and placement previews; do not maintain a
separate fallback offset. Do not use transforms, glyph whitespace, manual margins,
duplicated percentages, or card-specific offsets.
Source-backed images must preserve their intrinsic aspect ratio and may be clipped or
contained according to placement, but never stretched. Missing and failed images must
switch to the fallback within the existing media lane without changing card geometry,
hiding the media on small screens, or moving the card copy.
Use one shared media-lane proportion between 25% and 30% for saved cards, search cards,
Mix option cards, and image-placement card previews. Keep the copy inset separate and narrower than the
media lane so titles may overlap only the lane's low-opacity faded tail without covering
the solid, readable image. Resolve both measurements from the outer card's inline-size
container through `IngredientCardLayout.scss`; percentage padding on an inner grid
cell is not equivalent and causes preview drift. The shared layout owns card sizing,
padding, border width, radius, and media variables. Placement previews must use 100% of
their available width and must not impose a separate maximum width. User upload,
privileged moderator/admin/developer adjustment and moderation-review flows must render the same
`ImagePlacementCardPreview`; do not create a simplified, circular, capped-width, or
differently proportioned placement preview. When the current user's preference profile
would place a warning frame on the saved card, the adjustment preview must include that
same shared `CardWarningFrame` so it does not conceal part of the saved result.
Saved and search cards must not independently recreate image failure state, placement
resolution, fallback wrappers, media widths, masks, or clipping behavior.

<a id="rule-functional-controls"></a>

#### Rule 9 — Functional Controls

Never render non-functional controls. If
something looks clickable, tappable, adjustable, expandable, or actionable, it must
perform that behavior, have an honest disabled state, or render as plain non-interactive
information instead. Repeating press-and-hold behavior must use a shared control,
support touch, mouse, and keyboard input, stop immediately on release or cancellation,
and suppress the duplicate click browsers may fire after a pointer or keyboard hold.

<a id="rule-destructive-action-confirmation"></a>

#### Rule 9a — Destructive Action Confirmation

Destructive actions that
immediately remove user data must use a shared two-step confirmation flow for both touch
taps and mouse clicks. The first activation must never change data; it must arm the
action, visibly explain that the user must tap or click delete again, and update the
control's accessible label. Only a second, distinct activation may run the delete. Apply
the same guard to every route into the action, including compact card controls and
ingredient action sheets. Use `TwoStepConfirmation.svelte` rather than feature-local
timers, `dblclick` handlers, or one-off confirmation messages. The shared guard must
reject duplicate handling of the same browser event, expire automatically, preserve
keyboard access, prevent mobile double-tap zoom on the control, show a busy/disabled
state during the real delete, and use shared design tokens.

<a id="rule-primary-card-interactions"></a>

#### Rule 9b — Primary Card Interactions

When a card has one clear primary
action, make the full card surface one native button or link target instead of attaching
the action only to its title, image, or copy. Keep visible card content presentational
and unable to block the card target. Place explicit secondary controls—such as add,
move, menu, delete, share, or disclosure actions—in a foreground interaction layer so
they always take priority and never trigger the card action. Do not nest interactive
elements. The primary target needs an accurate accessible name, keyboard operation,
fully visible focus treatment, and honest pressed or selected state where applicable.
Selection mode may change what the same full-card target does, but must not shrink its
hit area. Do not apply this pattern to static information cards or forms containing
multiple equal controls; those surfaces must remain non-clickable outside their actual
controls.

<a id="rule-reorderable-collections"></a>

#### Rule 9c — Reorderable Collections

Reorderable collections must use
stable domain identifiers and keyed rendering, with one dedicated drag handle per item.
Support pointer and touch dragging, keyboard movement through Arrow Up, Arrow Down,
Home, and End, and visible move controls that remain usable without drag precision.
Announce the moved item's new position through one polite live region, keep focus stable,
disable every reorder control while persistence is pending, and animate displaced
siblings so the spatial change is understandable. Reduced-motion mode must preserve the
same controls and persistence while making displacement immediate. Persist only a
server-validated permutation of the allowed identifiers through the authoritative data
path; never trust an arbitrary client array or use HTML drag-and-drop as the sole input
method.

### State, Data, And Code Ownership

<a id="rule-supabase-source-of-truth"></a>

#### Rule 10 — Supabase Source Of Truth

Treat Supabase as the source of truth for authenticated users. Fridge, Shopping
List, custom foods, saved recipes, profiles, and other durable account records must never
be mirrored into `localStorage` or used from browser storage as a fallback authority.
Browser storage is limited to account-scoped unsaved drafts, device-only preferences,
and short-lived session context that can be safely discarded. Reads and duplicate
checks for durable records must use focused database queries or RPCs, and failed database
reads must show an honest retry state instead of silently displaying stale local data.
Legal, bounded server/API caches and in-memory request coalescing remain allowed under
the server-request rules because they reduce external calls without replacing canonical
Supabase data.

**11.** Avoid exposing user email in normal app UI. Prefer display name, profile name,
or a safe fallback.

**12.** Validate app actions. Prevent duplicate saves, invalid submissions, confusing
disabled states, and dead-end flows.

<a id="rule-loading-indicators"></a>

#### Rule 13 — Loading Indicators

Show honest loading or busy states for
actions with network, database, file-processing, or camera latency, and render every
visible loading indicator through the shared `LoadingSpinner` component. Input-triggered
work must place the spinner inside that input or select through `InputLoadingFrame`;
search and barcode lookups must not add detached loading text beside or below the field.
Buttons must pass `busy` through the shared button primitives, keep their normal action
label stable, and let the primitive add a decorative spinner instead of replacing the
label with `Loading…`, ellipses, or a one-off glyph. Standalone page, panel, and
reference-data loading states must use `LoadingSpinner` with a visible label. Do not
draw local spinner borders, duplicate spin keyframes, or create feature-specific loader
components. Loading states must expose `aria-busy` or one correctly named live `status`,
avoid duplicate announcements, use token-backed size/color/timing, and honor
reduced-motion preferences.

**14.** Keep authentication secure and predictable across localhost, previews, and
production.

<a id="rule-code-organization"></a>

#### Rule 15 — Code Organization

Keep files and folders maintainable, clean,
and beautiful. Structure should make the UI location and domain purpose obvious.

<a id="rule-component-boundaries"></a>

#### Rule 16 — Component Boundaries

Extract reusable components and utilities
whenever practical. Repeated UI, repeated functions, long route files, oversized
component styles, and duplicated business logic are maintenance problems. Views should
coordinate; components should render focused UI; utilities should hold reusable
calculations, formatting, filtering, sorting, validation, and storage helpers.

<a id="rule-semantic-naming"></a>

#### Rule 16aa — Semantic Naming

Name every application-owned file, folder,
component, type, class, function, variable, property, collection, and test in plain
domain language that explains its actual responsibility. Semantic precision outranks
arbitrary identifier-length limits: do not abbreviate, generalize, or retain obsolete
provider or feature terminology merely to keep a name short. A longer accurate name is
preferred over a compact name that requires implementation knowledge to understand.
Use the new-contributor test: a junior developer should be able to infer what the named
thing represents, what responsibility it owns, and—when applicable—its unit or data
basis from the name and nearby types without relying on tribal knowledge or a comment
that merely translates an unclear identifier.

Use `camelCase` for functions, methods, variables, and ordinary TypeScript properties;
`PascalCase` for components, classes, types, interfaces, and enums; the established
`UPPER_SNAKE_CASE` convention for immutable module constants; and the existing
kebab/BEM-style casing for SCSS selectors. Boolean domain names should read as
predicates such as `hasWarnings`, `canPublish`, or `shouldRefresh`, while conventional
component state and props such as `open`, `disabled`, `selected`, and `busy` remain
acceptable. Numeric names must identify their unit or basis when it is not already
unambiguous from a typed contract, such as `durationMilliseconds`, `weightGrams`, or
`amountPer100Grams`. Collections use plural names and include `Map` or `Set` when that
structure is important to understanding the behavior.

Names must describe business meaning rather than a stale implementation mechanism.
Provider-specific names such as FDC remain only inside genuine provider adapters and
payload contracts; normalized cross-source application models use source-neutral food,
nutrient, catalog, and evidence terminology. Preserve established industry acronyms
such as API, DB, URL, GTIN, USDA, OCR, RLS, and RPC when they improve recognition. Avoid
unqualified names such as `data`, `info`, `helper`, `manager`, `processor`, `smart`,
`result`, `payload`, `state`, or `context`; qualify them with the domain and exact job
when the concept is genuinely needed. Files and folders should match their primary
export or owned responsibility.

External provider keys, generated database types, persisted storage keys, database
identifiers, public API fields, SvelteKit-reserved exports, and versioned route segments
are contract boundaries rather than ordinary rename targets. Translate those names at
focused adapters instead of leaking obsolete or provider-specific vocabulary through
the application. Perform semantic renames atomically within one ownership boundary,
update tests and consumers in the same change, and do not preserve misleading aliases
unless a documented external compatibility contract requires them.

The app-owned food-data API uses `blendCalcAPI` in product copy, documentation,
TypeScript values, file names, and folder names; `BlendCalcAPI` for TypeScript types and
components; and `blendcalc_api_` for PostgreSQL tables, views, functions, triggers,
indexes, constraints, and policy keys. Keep the stable HTTP contract under `/api/v1`.
Do not apply this namespace to external providers, source-neutral caches, unrelated
SvelteKit endpoints, or generic API concepts. A temporary legacy alias is permitted only
for a documented expand-migrate-switch-contract rollout and must be removed after every
supported deployed caller uses the canonical owner.

<a id="rule-manual-entry-modularization"></a>

#### Rule 16a — Manual Entry Modularization

Use the current manual entry split
as the modularization standard for future feature work. Large flows should keep the
parent component responsible for wiring state and child components/utilities responsible
for focused UI, lookup flow, submit flow, reset/default state, validation, payload
building, and styling. Do not let one file become the home for every new behavior.

- <a id="rule-manual-entry-parent-role"></a>`CustomIngredientForm.svelte` is the model
  for parent flow composition. Parent flow components may instantiate focused
  controllers, connect typed step contracts, own DOM references, and render the flow
  shell and dialogs. They should not own dense step markup, large style blocks, repeated
  display pieces, submission payload building, barcode lookup details, reset defaults,
  validation message construction, request concurrency, or list outcome behavior.

- <a id="rule-manual-entry-controllers"></a>Stateful multi-step workflows use focused
  Svelte controller modules beside the owning component. Keep entered form data in one
  reactive form model, but divide behavior by responsibility: reference-data loading,
  barcode lookup and sharing, validation and navigation, destination outcomes, and
  submission. Controllers must expose typed state and actions, cancel or invalidate
  stale asynchronous work, and remain independently understandable. Do not replace a
  large component with one equally large catch-all controller.

- <a id="rule-manual-entry-shells"></a>Shared flow chrome belongs in shell components.
  `ManualEntryFormShell.svelte` owns common layout concerns such as the sheet/form
  frame, title area, step tabs, warning placement, body slot, action row, and repeated
  flow structure. Future multi-step flows should use the same pattern instead of
  rebuilding headers, tabs, warning rows, and buttons inside every feature.

- <a id="rule-manual-entry-step-components"></a>Each step gets its own focused component
  under a clear `steps/` folder. `IdentityStep.svelte`, `ServingsStep.svelte`,
  `NutrientStep.svelte`, and `ShareStep.svelte` should render one step each, receive
  values and callbacks from the parent, and avoid direct database/API calls, storage
  writes, route navigation, or final submit behavior.

- <a id="rule-manual-entry-step-content"></a>Step switching belongs in a small
  coordinator component such as `ManualEntryStepContent.svelte`. The parent should not
  contain a long `{#if}` block full of step markup. The step-content component should
  only choose which step component to render and pass through typed, step-specific prop
  contracts. Do not flatten every step's values and callbacks into one catch-all prop
  interface.

- <a id="rule-manual-entry-display-components"></a>Repeated or self-contained visual
  pieces should be child components, not inline parent markup. Examples from manual
  entry include barcode autofill suggestions, scan options, validation lists, outcome
  messages, nutrient fields, step tabs, and toggles. If a block has its own title, card
  shape, repeated controls, or conditional rendering, consider a component.

- <a id="rule-manual-entry-utils"></a>Reusable logic belongs in `utils/` files with
  plain names that describe the job. Examples from manual entry: `barcodeFlow.ts`,
  `barcodeScanFlow.ts`, `customFoodPayload.ts`, `formState.ts`, `listOutcome.ts`,
  `nutrientValues.ts`, `stepNavigation.ts`, `submitFlow.ts`, `submitValidation.ts`, and
  `validationItems.ts`. Put calculations, defaults, comparisons, payload shaping,
  navigation decisions, and validation builders there instead of inside Svelte markup.

- <a id="rule-manual-entry-validation-visibility"></a>Missing-required-field warning
  cards in multi-step forms must be attempt-gated. Do not show them when a step first
  loads or merely regains focus. Pressing `Continue`, selecting a later progress step,
  or submitting the form counts as an attempt and must reveal the first invalid step's
  warnings. A step that validates successfully must clear its attempted-error state so
  returning and editing it does not show new required-field warnings until the user
  attempts to advance again. Loading and infrastructure failures may still appear
  immediately when the user cannot proceed safely.

- <a id="rule-manual-entry-reference-data"></a>Reference data loading belongs in a
  focused data utility, not in step components. Manual entry uses
  `manualEntryReferenceData.ts` to load nutrient groups and nutrient relationship rules
  from the database-backed path, while the canonical category picker uses its focused
  server endpoint. Components render that data; they do not invent fallback lists or
  hardcode API-derived options.

- <a id="rule-manual-entry-types"></a>Flow-specific types and constants belong in
  `formTypes.ts` or `types.ts`, not scattered through components. Step ids, summary item
  shapes, nutrient value state, validation item shape, and create-handler types should
  stay centralized so future steps use one shared language.

- <a id="rule-manual-entry-styles"></a>Large manual-entry styles belong beside their
  owning component in a paired SCSS file. Repeated manual-entry fields, action rows,
  toggle rows, and step layouts must be reusable components instead of selectors in a
  flow-global stylesheet. Consume app-wide tokens for shared design decisions and keep
  component-only values local.

- <a id="rule-manual-entry-growth-check"></a>Before adding manual-entry behavior, decide
  where it belongs: visual UI in a step/display component, reusable logic in a utility,
  data loading in a data utility/server path, shared layout in the shell, and only final
  wiring in `CustomIngredientForm.svelte`. If a change would make the parent component
  grow materially, split it first.

<a id="rule-route-page-boundaries"></a>

#### Rule 16b — Route Page Boundaries

Route pages should not own reusable
visual sections, sheet collections, dense card markup, or specialized display widgets.
Keep route files focused on route state, data loading, and high-level orchestration;
move feature chrome, pop-ins, repeated card pieces, search result sorting, and
nutrition-label rendering into named components or utilities.

<a id="rule-refactor-findings"></a>

#### Rule 16c — Refactor Findings

When refactoring exposes a repeatable
process or architecture issue, add it to these development rules instead of fixing only
the current file. Do not create duplicate rule sets elsewhere; update this source of
truth and link QA items back here.

<a id="rule-style-file-boundaries"></a>

#### Rule 16d — Style File Boundaries

Organize every component as
`components/<domain>/<Component>/<Component>.svelte`, with `<Component>.scss` beside it
when the component has styles and a local `types.ts` when component-only types are
needed. Do not create empty companion files. A type shared by sibling components belongs
at their nearest common parent. Shared visual behavior must become a reusable component,
primitive, or mixin instead of a feature-global stylesheet. SvelteKit routes keep
`+page.svelte`, `page.scss`, and optional route `types.ts` together in the route folder;
layouts follow the equivalent `+layout.svelte` and `layout.scss` convention. Load private
SCSS only through the owner's scoped `<style lang="scss">` block. Do not use script-level
stylesheet imports in components or pages because they bypass Svelte's normal scoping.
Keep app-wide values in `_variables.scss`; keep component-only colors, dimensions,
radii, unique motion timing, and layout details in the paired SCSS file. Shared motion
timing and easing belong in `src/lib/utils/animation/_motion.scss`. Do not create global
one-off variables to make a local declaration look tokenized. `src/styles` must contain
only true app-wide style infrastructure, never ingredient-card or other feature styles.
Follow the complete ownership map in `docs/development/project-structure.md`. Do not create generic
dumping folders such as `defaults`, `helpers`, `misc`, or `shared`; place configuration,
constants, and utilities with the domain that owns them.

<a id="rule-type-file-boundaries"></a>

#### Rule 16e — Type File Boundaries

Keep reusable and feature-specific
TypeScript types out of Svelte component and route files. Components and pages should
import named types from nearby `types.ts`, `formTypes.ts`, or domain utility files
instead of declaring local `type`, `interface`, or inline object-shaped prop contracts.
Repeated option shapes, handler contracts, state shapes, sheet props, and route data
contracts must be centralized.
A named prop contract used by one component belongs in that component's local
`types.ts`. An exact prop contract used unchanged by multiple sibling components may
live in their nearest parent `types.ts`; that parent file must not merely collect the
siblings' separate `*Props` types. Flow-wide files such as `formTypes.ts` may hold shared
state and domain contracts, but component-specific prop contracts still stay with their
component owner.

<a id="rule-targeted-component-responsibilities"></a>

#### Rule 16f — Targeted Component Responsibilities

Do not build or preserve
overbuilt components. A component must have one clear user-facing or composition
responsibility that can be stated without joining unrelated jobs with “and.” Split it
into targeted components, controllers, or utilities when it accumulates independent
feature flows, unrelated display modes, feature-specific branches for distant
consumers, or a mixture of reusable presentation with routing, persistence, requests,
validation, normalization, or business policy. Shared primitives own the smallest
stable behavior common to their consumers; they must not become catch-all components
whose growing prop and conditional surface configures unrelated products across the
app.

Line count is an audit signal, not an automatic verdict. A large component may remain
when its markup is one cohesive visual responsibility and its behavior is delegated; a
small component can still be overbuilt when it mixes unrelated ownership. Do not split
cohesive markup into pass-through wrappers merely to reduce file size. Before extending
a component, state its existing responsibility, decide whether the new behavior belongs
to that responsibility, inspect every consumer, and create a focused owner when the
answer is no. Remove superseded branches and props during the split so the old catch-all
API does not survive behind the new components.

### Branch And Delivery Workflow

**17.** Use the branch gate for every tracked change. Before editing code,
documentation, tests, configuration, dependencies, scripts, migrations, generated
artifacts, or other repository-owned files, create or enter one short-lived
responsibility branch from current `staging`. In this workflow, “feature branch” is the
umbrella term for `feat/`, `fix/`, `refactor/`, `chore/`, `docs/`, `test/`, and other
focused change branches. Keep each branch local and inspectable during implementation
and review; publishing an unchanged branch before editing is not required. Publish its
changed content only under the scoped delivery authorization in Rule 20. Never make content changes directly on `staging` or `main`. Read-only investigation and
the explicitly authorized merge or release operation itself do not require another
branch.

Use the primary repository checkout for ordinary branch work. When it is clean, switch
that checkout from `staging` to the focused task branch and run localhost from the same
directory so its existing ignored environment remains available. Do not create an
auxiliary `git worktree` checkout merely to isolate a normal branch. An auxiliary
worktree is warranted only to preserve unrelated uncommitted work, satisfy an explicit
request for simultaneous checkouts, or build a documented temporary integration or
release candidate. Record its path whenever it exists.

When a branch implements or verifies a private Project ticket, include the exact ticket
ID in every new branch name using `<type>/<TICKET-ID>-<short-description>`, for example
`fix/QA-032-012-browser-title`. This applies prospectively; do not rename active branches
solely to satisfy the convention, and do not invent ticket IDs for genuinely unticketed
maintenance work.

**18.** Treat bypassing staging as a process problem. If a change is headed to `main`
without going through `staging`, stop and call that out before merging.

**19.** Do not automatically add changes to `staging`. Work must stay on the active
feature branch until explicitly approved for staging.

**20.** Do not commit or publish changed content without delivery authorization. The
owner saying `Ship`, `ship it`, `send it`, or an unambiguous equivalent for the exact
active ticket or named batch is explicit authorization to create its coherent commits,
push its changed-content branches, integrate and verify staging, promote and deploy the
unchanged approved release, apply any required guarded schema-first migration, and
complete its Project tickets when every gate passes. Do not stop for repeated approval
at each mechanical boundary. This authorization remains limited to the named work and
small separately ticketed corrections required to satisfy its release gates; it never
absorbs unrelated work or permits bypassing a failure. `Go`, `do it`, and equivalent
implementation instructions authorize implementation and verification, but not release,
unless the instruction also clearly requests delivery.

**20a.** Every commit must represent one coherent responsibility and use a meaningful,
specific message that states the delivered outcome. Prefer the established
`type(scope): imperative outcome` format; do not use vague messages such as `updates`,
`fix stuff`, or `work in progress`. For ticket-owned work, include the exact ticket ID
immediately after the colon: `type(scope): TICKET-ID imperative outcome`, for example
`fix(auth): QA-064-001 require Google account chooser`. Do not invent an ID for
unticketed maintenance. Split unrelated features, fixes, dependency updates, schema
changes, and cleanup into separate commits. Keep the implementation, tests,
documentation, generated artifacts, and lockfile changes required to make one
responsibility complete in that responsibility's commit rather than separating files by
type. Stage by path or hunk when the working tree contains unrelated work, and never
absorb another person's or another task's changes merely to make the tree clean. Merge
commits may retain their generated merge description when it clearly names the branches
or responsibility being integrated.

**20b.** Before making multiple authorized commits, reconcile the real diff, branch,
ticket ownership, exact commit messages, execution order, and required verification.
Keep that packaging in Git and the owning tickets; do not maintain a parallel proposed-
commit ledger or add a user round trip merely to narrate already-authorized mechanics.
Surface the proposed split only when ownership is ambiguous, a new material risk appears,
or the requested grouping would violate a release or data boundary.

**21.** Verify meaningful changes with `npm run check`, focused tests, and builds when
scope warrants it.

**21a.** When the user sets an explicit work-queue quota, complete the entire quota
before the final handoff instead of stopping after each item. Keep every responsibility
on its own locally reviewable feature branch and run its focused checks while iterating.
For a multi-ticket feature, use one parent ticket and parent feature branch. After the
user approves each child branch, merge it into the parent and run only the affected
checks. Complete combined visual and manual review on the assembled parent. After
approval, promote that exact tree directly to `staging` and run the complete hosted
source and bounded browser checks once. Reserve `mock-staging` for an unusual,
dangerous, conflict-prone, or otherwise disposable integration that should not touch
`staging` until its combined tree is proven; ticket count alone does not justify it.
If the candidate fails, fix or reopen the child that owns the failure and invalidate
the candidate result. Use an auxiliary worktree only
when unrelated uncommitted work makes a normal branch switch unsafe. The final report
must list every quota branch, its focused evidence, the assembled parent, and the exact
candidate result. The exhaustive Nightly Check remains separate unless
the user explicitly requests it or the release scope requires it.

**22.** At the start of every request, compare the requested outcome with the active
branch's single responsibility. Continue only when they match. If the prompt introduces
a separate feature, fix, refactor, migration, test effort, documentation policy, or
other responsibility, create a new feature branch from current `staging` before
editing without waiting for the user to repeat the branch requirement. Keep it local
and inspectable until changed-content delivery is approved. Use a descriptive prefix such as `feat/`, `fix/`,
`refactor/`, `chore/`, `docs/`, or `test/`, followed by a plain-English outcome. Do not
reuse long-lived view branches or combine unrelated work merely because it touches the
same page.

**22a.** Promote an explicitly approved responsibility branch to `staging` only after
its maintained local and remote checks pass. `staging` is the normal candidate for
single branches, assembled parent branches, and ordinary release batches. Use
`mock-staging` only when an unusual, dangerous, or conflict-prone merge needs a
disposable integration checkpoint before it can safely touch `staging`; size or ticket
count alone is not sufficient. Source and browser jobs may run
concurrently because their environments are isolated. Run the security and repository-
policy preflight before expensive browser fan-out. Run at most one complete hosted
browser matrix for each unique release tree: either dispatch the complete Verify workflow
on the exact assembled pre-staging candidate and reuse that successful result when
staging has the identical tree, or let staging supply the one complete run. Reuse a
candidate result only when immutable Git-tree identity and the maintained successful
full-run evidence both pass; any dirty tree, content mismatch, missing evidence, or
failed check requires a fresh complete candidate run. Assemble all compatible approved
responsibilities before creating that candidate. A mandatory schema-first database
expansion and its dependent application remain separate release trees. A local
`npm run verify:release` remains the fallback for an unavailable hosted run, an
unpublished candidate, or an explicitly requested local full check.
Promote `staging` to `main` only
for an explicitly approved release and never skip the staging integration boundary.
Push and verify every updated branch, then return the local
checkout to the active feature branch when more work remains. This workflow does not
grant standing permission to commit, push, merge, deploy, or include unrelated work.

**22b.** Preserve interrupted or uncommitted work when a new prompt needs another
branch. If the primary checkout is clean, switch it normally; do not create another
checkout. If unrelated uncommitted work must remain untouched, an auxiliary worktree is
necessary: create it from current `staging`, perform the new responsibility on its own
feature branch and leave the original checkout untouched. The new branch may remain
local until its changed-content delivery is approved. Never stash, discard, stage, or carry unrelated changes merely to switch
tasks. Before using an auxiliary checkout, link only the required ignored environment
files from the primary checkout after verifying that each source is ignored and each
target is absent. Never copy, move, print, or overwrite secrets. Branch creation,
environment linking, and initial remote publication do not grant permission to commit,
push changed content, merge, deploy, or include unrelated files.

**22c.** Remove completed local branch state after a successful merge. Once the complete
feature-branch tip is proven to be an ancestor of the approved target branch and that
target's required checks pass, remove any clean auxiliary worktree and delete the local
feature branch. Never delete `main`, `staging`, the current active work branch,
a dirty worktree, an unpushed commit, an unmerged branch, or a branch whose migration,
application, or contract responsibility was only partially promoted. Remote branch
cleanup remains a separate explicit action; deleting a merged local branch does not
authorize deleting its remote branch.

**23.** Stable high-risk components require explicit written approval before material
alteration. The nutrient chart and barcode scanner are currently protected; preserve
their approved behavior and focused regression coverage when adjacent work changes.

<a id="rule-figma-screenshots"></a>

#### Rule 24 — Figma Screenshots

Ask for Figma screenshots before implementing any new UI element or materially changing
an existing UI element when the user has not already supplied explicit visual direction.
Do not move forward with implementation until the relevant screenshots, states, or
written direction are provided. Match provided references before inventing layout
details, and name the exact screenshot references in QA notes for screenshot-backed UI
changes.

<a id="rule-ui-refactor-new-components"></a>

#### Rule 25 — UI Refactor New Components

During UI refactors, build new
focused components to match the approved Figma examples first, then wire the existing
app behavior and data into those components. Do not contort old UI components into the
new design when a clean replacement is more maintainable. If the new Figma UI does not
show existing data, controls, warnings, states, or behavior currently rendered by the
app, pause and confirm whether that functionality should move, be hidden, or be removed
before dropping it.

### Database And Reference Data

**26.** Keep database tables and data flow clean, normalized, and maintainable.
Canonical source tables should stay focused on canonical data; UI flow metadata,
grouping, ordering, and display configuration should live in separate purpose-built
tables when that keeps ownership clearer. Before adding schema, inventory existing
tables, RLS, indexes, and app access paths to avoid duplicated concepts.

<a id="rule-schema-documentation"></a>

#### Rule 26a — Schema Documentation

Update
`docs/development/supabase-schema.md` in the same change as every database table, column,
constraint, index, trigger, function/RPC, RLS policy, Storage policy, seed contract, or
other durable schema behavior change. Keep the documented table map, relationships,
access boundaries, backfill behavior, and operational commands synchronized with the
forward-only migration and regenerate `src/lib/types/database.types.ts` whenever the
generated database contract changes. A migration is not complete while its maintained
schema map or generated types are stale.

<a id="rule-verified-migration-deployment"></a>

#### Rule 26b — Verified Migration Deployment

Do not leave a verified
database migration unapplied. Replay the complete migration chain against the
resettable local Supabase stack, run focused database/application tests, inspect the
linked dry run and pending migration list, then apply only the expected migration with
`npm run db:push:auto`. Regenerate linked database types, run database lint, and confirm
the linked and local migration histories agree before handoff. Stop instead of applying
when local verification fails, the dry run includes an unexpected migration, or the
linked state differs from the reviewed chain. This standing database-migration workflow
does not grant permission to commit, push, merge, or deploy Git changes.

The linked production database may receive only migration source whose exact reviewed
contents already exist on remote `main`. The maintained `db:push` commands enforce this
promotion boundary and must not be bypassed with a direct linked Supabase CLI push.
Before promoting an expansion migration to `main`, prove that the application currently
deployed from `main` continues reading and writing safely both before and after the
change. The promotion must include the migration's schema map, generated types, database
tests, and recovery reasoning, but it must not include application code that requires
the new schema. Apply and verify that promoted migration only after those checks pass;
then promote dependent application code in a later release.

Prefer additive expansion migrations: add nullable or safely defaulted structures,
write-compatible functions and policies, and idempotent bounded backfills while
preserving the old contract. Renames, removals, restrictive constraints, changed write
semantics, and other coupled changes must use separate
expand-migrate-switch-contract releases. The contract migration may run only after the
compatible application release is deployed and older supported application instances
no longer use the old contract. Never make a production database change that leaves the
currently deployed `main` application unable to load, authenticate, read, or write.
This sequencing is mandatory even when the migration itself has already passed local
tests.

<a id="rule-database-api-hygiene"></a>

#### Rule 26c — Database API Hygiene

Treat database and blendCalcAPI hygiene
as a continuous responsibility, not a one-time cleanup project. Whenever work touches a
table, column, relationship, RPC, view, trigger, policy, index, seed, repository query,
or API field, inspect the surrounding domain for orphaned tables, dead or duplicated
columns, overlapping concepts, stale compatibility structures, inconsistent naming,
missing constraints or indexes, redundant joins, obsolete API fields, and structures
that can be normalized or consolidated without obscuring ownership. Before declaring
anything unused, verify direct and indirect use through routes, repositories, generated
types, database functions, views, triggers, RLS and Storage policies, scripts, tests,
moderation flows, imports, backfills, analytics, and public API contracts. Use production
or linked-data evidence when availability or migration risk depends on existing rows.

Do not rewrite or delete historical migrations. Remove confirmed legacy structures only
through reviewed forward-only migrations with explicit data preservation, backfill, API
compatibility, rollback or recovery reasoning, generated-type updates, schema-map
updates, and focused regression coverage. Merge tables only when their lifecycle,
authority, access policy, retention, and cardinality genuinely align; fewer tables is
not inherently cleaner. Keep naming consistent with the canonical domain vocabulary,
and keep the public API deliberately narrower and more stable than the internal schema.
Fix small, clearly safe findings within the active task. Record broader, destructive,
or uncertain findings once in the designated active project tracker, with evidence and
a completion condition, instead of silently expanding scope or creating another list.

<a id="rule-no-hardcoded-reference-data"></a>

#### Rule 27 — No Hardcoded Reference Data

Do not hardcode DB-backed catalog
data, API-derived reference data, nutrient definitions, allergens, dietary restrictions,
source labels, or compatibility metadata in components or utility constants. If the app
needs reusable reference data, seed it into a table and query it through a focused
utility.

**27a.** Treat allergen and dietary compatibility policy as versioned safety data.
Every deployed policy change must preserve the prior match/conflict snapshots, record
its effective and reviewed dates and official source references, associate generated
facts with the active version, and retain that version on user feedback. Regional
regulatory profiles provide reviewed jurisdiction context but must not suppress a
warning for a preference explicitly selected by the user.

<a id="rule-api-seed-scripts"></a>

#### Rule 28 — API Seed Scripts

If required reference data is not already
available in the database, create or extend a script that queries the available source
APIs, stores the observed/canonical data in Supabase with source/provenance metadata,
and renders from that database data instead of inventing fallback constants.

**28a.** Keep the root `package.json` command surface deliberate. Add an npm script only
for a stable, repeatable workflow that a developer is reasonably expected to run
directly, such as application development, validation, database lifecycle, maintained
imports, or documented QA operations. Internal backfills, narrow audits, temporary
investigations, and repository-maintenance scripts must use the exact direct
`node scripts/...` command documented in their file header unless they later become a
maintained developer workflow. Do not add npm aliases merely for implementation
convenience.

<a id="rule-api-observed-seeds"></a>

#### Rule 29 — API Observed Seeds

Seed reusable app data only from
API-observed or database-canonical data. Do not hand-write fallback constants, static
option lists, nutrient catalogs, category catalogs, allergen catalogs, dietary
restriction catalogs, or source-derived metadata. If an API does not expose the needed
data directly, write a script that samples every relevant available source API, stores
observations/provenance in Supabase, and renders only from the stored database result.

<a id="rule-manual-entry-nutrient-classification"></a>

#### Rule 29a — Manual Entry Nutrient Classification

Keep manual-entry
nutrient grouping, titles, order, visibility, semantic type, aliases, and replacements
in a versioned database catalog. Source APIs may add raw nutrient definitions and
observations, but a seed or sync script must never guess a UI group from a nutrient name
or overwrite an approved classification. Store unknown source nutrients as hidden,
unclassified observations for review instead of discarding them or exposing them in the
form. Keep Macros limited to common nutrition-label values; move specialized
carbohydrate, fat, carotenoid, mineral, vitamin, amino-acid, and other composition data
to Extended. Preserve retired aliases and their canonical replacements so new provider
terms can be adopted without losing history or creating duplicate inputs.

<a id="rule-nutrient-source-mapping-review"></a>

#### Rule 29b — Nutrient Source Mapping Review

Treat source nutrient names,
taxonomy labels, and observation similarity as candidate discovery only. They must never
become enabled canonical mappings from confidence, name similarity, simplified tokens,
or observation counts, even when units appear to match. An enabled mapping requires an
exact source identifier, an explicit human-reviewed source-key decision, or a versioned
source-controlled deterministic rule. A deterministic rule may approve automatically
only when its exact provider, exact source key, exact normalized source unit, canonical
nutrient, evidence reference, and immutable system-decision record all match. A
different unit additionally requires an exact nutrient-specific conversion whose
review method and confidence permit automatic use. Runtime service credentials must
not create deterministic rules. Preserve ambiguous, parent/child, near-name,
incompatible-unit, and conversion-incomplete candidates as disabled review work;
preserve reviewed rejections; and prevent legacy semantic metadata from reappearing as
canonical normalized lineage.

### External Sources And Catalog Evidence

<a id="rule-cross-reference-apis"></a>

#### Rule 30 — Cross Reference Apis

Cross-reference all relevant source APIs
before treating seeded reference data as verified. Any script that writes reusable,
shared, canonical, or reference data to the database must query every available source
API for that data domain, store source names, observation counts, first/last observed
timestamps, and enough provenance to distinguish single-source observations from
multi-source agreement. If a data domain can only be canonical from one source, still
record any available corroborating observations from the other APIs and expose that
confidence difference in the data model. Source-specific audit scripts are allowed only
when they are clearly named as diagnostics and do not write canonical app data.

<a id="rule-usda-source-priority"></a>

#### Rule 30a — USDA Source Priority

Apply source authority per field, not per
provider or whole product. Barcode lookup must require an exact normalized GTIN match
before any packaged-product source can provide verification evidence. USDA lookup must
select the newest active exact-match `Branded` record and must never substitute a
generic food estimate for a packaged label. Open Food Facts exact-barcode records are
equally valid association evidence and may provide nutrition, images, ingredients,
categories, or servings according to the policy for each field. Generic food search may
use `Foundation`, then `SR Legacy`, then `Survey (FNDDS)` as a quality tie-breaker after
text relevance. Store every provider, source subtype, source reference, and available
publication/modification date with field-level provenance, and show neutral attribution
in detailed views. A provider name alone must never create a user-facing trust level.
Never average nutrients across records, silently merge unrelated foods, replace a
reported zero, or store an unreported nutrient as a source-reported zero. Ingredient
labels and calculations may use the app's explicit zero fallback for an absent value,
but that presentation/calculation fallback must never be written back as observed data
or given source provenance.

<a id="rule-source-quality-measurement"></a>

#### Rule 30b — Source Quality Measurement

Measure external product sources
with privacy-safe backend metrics instead of assumptions. Count logical lookups, actual
outbound API requests, cache hits, API failures, completed lookups, exact barcode
matches, returned nutrient depth, useful metadata coverage, and response time
separately. Never store a user's barcode, search text, user id, or raw vendor payload in
source-usage metrics. Keep field authority, observed coverage, and verification evidence
separate: a fuller record does not automatically replace a stronger value for a specific
field, and a provider name does not make an entire product verified. Runtime fallback
traffic is biased because later providers receive harder misses, so direct source
comparisons must use the same representative barcode sample through the controlled
benchmark before changing a field-selection policy.

<a id="rule-external-api-request-efficiency"></a>

#### Rule 30c — External API Request Efficiency

Every external API integration
must minimize and bound outbound requests. Read the blendCalc database/cache first when
the source terms permit it. For barcode providers, use the shared candidate lookup so
the normal package code is tried before padded GTIN forms, candidates are requested
sequentially, and probing stops immediately after an exact usable match; never request
equivalent barcode forms in parallel. Fetch a detail record only after selecting an
exact search match. Coalesce identical requests that are already in flight so concurrent
app work shares one network call. Keep retries bounded, stop candidate probing on
provider errors or rate limits, and follow each provider's storage/license rules rather
than treating persistent caching as universally allowed. New providers and maintenance
scripts must use the shared barcode/request helpers, record logical lookups separately
from actual API calls and cache/request-reuse hits, report calls per lookup, and include
regression tests proving that requests stop after a match. Investigate any controlled
benchmark averaging more than 2.5 outbound calls per logical lookup before expanding or
reprioritizing that source.

<a id="rule-api-rate-limit-handling"></a>

#### Rule 30d — API Rate Limit Handling

API seed/audit scripts must handle
temporary failures politely. Retry short-lived server errors with backoff, honor
rate-limit responses with longer waits or stop the run, and never keep hammering an API
that is returning repeated 429/503 responses. Partial API instability should be
documented in the run summary instead of silently treated as complete coverage.

<a id="rule-server-request-efficiency"></a>

#### Rule 30e — Server Request Efficiency

All server-side outbound requests
must use a shared request boundary instead of calling `fetch` directly. Give every
request a finite timeout, retry only idempotent requests or writes protected by a
provider-supported idempotency key, limit retries, respect `Retry-After`, and avoid
retrying long rate-limit windows inside an interactive request. Cache provider responses
only when source terms allow it; isolate raw provider caches from canonical app data,
use ETags when available, bound in-memory caches, coalesce identical pending work, and
allow a recent stale response during a temporary provider outage. Cache read/write
failures must be logged but must not turn a healthy provider response into a user-facing
failure. Start independent database/storage requests together, keep truly dependent work
sequential, use embedded relationships or focused RPCs for hot related records, batch
storage signing and database reads instead of creating N+1 requests, select named
columns instead of `*`, and use bounded concurrency for variable-size batches. Reuse one
server admin client per process, cache stable global reference catalogs briefly, and
reuse short-lived signed media URLs, but never cache user authorization, account-block
status, or other security decisions in a way that delays enforcement. When the project
uses asymmetric Supabase JWT signing, verify request identity with `getClaims()` so
normal requests do not contact the Auth server solely to decode the same user again;
keep immediate database-backed account-block checks and use Auth-server operations
wherever current revocation state or an Auth mutation is actually required. Hand
noncritical metrics and cache writes to the deployment runtime's background-task hook so
they do not extend the user response, with an awaited fallback for runtimes without that
hook. Server client setup must be smoke-tested under the supported local and deployment
Node runtimes. Add request-count, timeout, retry, cache, stale-fallback, batching,
authentication, and runtime-client tests for every shared request utility, and inspect
real query statistics before adding or removing indexes.

<a id="rule-user-facing-failures"></a>

#### Rule 30e.1 — User Facing Failures

Never render raw browser exceptions,
database errors, provider responses, HTTP diagnostics, or strings such as `Failed to
fetch` in the UI. Keep the technical cause in structured console or server logs and
translate the visible message through the shared user-facing error utility. Messages
must explain what the user was trying to do, whether anything changed, and the most
useful next action in plain language. Network and timeout failures should mention
retrying or checking the connection when relevant. Validation warnings should identify
the field or decision that needs attention without exposing implementation terms.
Reusable features must own reusable wording and error mapping instead of duplicating
catch-block message parsing in components. Database tables may own business rules,
validation thresholds, structured evidence, severity, and stable machine-readable issue
codes, but must not own ordinary user-interface sentences. Server boundaries must enforce
those rules and return only an approved issue code plus bounded, non-sensitive parameters.
The shared client message catalog owns friendly wording, versioning, and future
localization. Unknown exceptions must be logged technically on the server and mapped to a
safe generic code before they reach SvelteKit pages or API consumers. Route failures must
use SvelteKit's native `+error.svelte` path, and all visible error, warning, and success
states must use the shared current-UI feedback components instead of one-off alert styles.

<a id="rule-ingredient-provenance"></a>

#### Rule 30f — Ingredient Provenance

Keep ingredient origin, field authority,
and verification as separate database-backed concepts. Origin answers where each value
came from, field authority selects the accepted value for nutrition, image, category,
or serving, and verification records evidence such as an exact barcode match,
cross-source agreement, or moderator review. `Imported` describes an ingestion method,
not a lower trust level. USDA, Open Food Facts, national datasets, and future providers
must never receive blanket verified or unverified status from their names alone. Keep
origin and field-level provenance internally and show neutral source attribution in
detailed nutrition views where useful or legally required, but do not show provider or
`Imported` hierarchy badges on compact saved/search cards. Saved Fridge and Shopping
List cards omit verification badges, including pending catalog review; current food
warnings and completeness treatment remain independent. Explain pending catalog review
inside Food passport rather than on a saved card or the Nutrition Facts heading.
Distinguish an update to an accepted catalog record from a new submission awaiting its
first review. Search result cards may show pending review and the
resolved `Verified` shield because verification helps the user choose a product before
adding it. Detailed nutrition views show accepted verification plus neutral source attribution.
Verified evidence states must share one user-facing label and treatment regardless of
whether the evidence was an exact source match, corroboration, or moderator approval.
Badge labels, ordering, enabled states, and tones must come from database reference rows.
Saved list rows must use normalized foreign keys to their active shared product and
current user submission; database triggers must refresh those links and their indexed
origin/verification projections whenever a list item is written, a submission changes
status, or a shared product changes. JSON food payloads may remain compatibility
snapshots but must never be the authority for whether an item is pending or approved.
Provider and internal acceptance-method filters must not be exposed as consumer trust
controls. Unknown origin must remain `unknown`; never assign USDA or another provider
merely because source metadata is absent. Render verification states through the shared
`IngredientProvenanceBadges` component only in search and nutrition headings, and use
its search-card and detail variants to show
the unified `VerifiedStatusBadge` where verification informs selection or detail review.
Retain the database label as the shield's accessible name and tooltip.

<a id="rule-field-level-product-enrichment"></a>

#### Rule 30g — Field Level Product Enrichment

No API owns an entire product
record merely because it returned the first or most authoritative match. Build
exact-barcode products field by field: select nutrition, image, category, and serving
data independently, retain the chosen source, source reference, and confidence for each
field, and preserve per-nutrient provenance. The active `shared_products` row and its
normalized child rows are the canonical source of truth for published blendCalc product
reads and the future public API. Read that canonical database record first, then legal
source caches, and call external providers only for fields that are still missing.
External providers supply observations and gap-fill candidates; they never outrank an
accepted nonmissing canonical value merely because of the provider name. Apply an
explicit selection policy independently to every field;
the policy may prefer a source for a particular field but must not turn that preference
into a whole-product hierarchy or user-facing provider badge. Continue checking only
missing fields instead of returning early; an exact source match may supplement
nutrition, image, category, or serving without replacing accepted nutrients or reported
zeroes. A complete database record must make no external product request. A partial
record may request a fallback only while a tracked field remains missing, and a cache
failure, missing optional field, or later-source outage must never discard usable data.
Canonical-storage permission, license identity, and review notes must come from the
database-backed source policy, never a provider-name condition in application code.
When a legally reusable exact-source observation fills a missing canonical field,
record the observation, selected field provenance, canonical update, normalized rows,
and immutable revision in one server-only transaction so later app and API reads use
the improved database row instead of repeating the provider request. Never promote
provider data into the canonical/public database when its storage or redistribution
terms do not permit that use; keep it in its licensed cache or asset path instead. When
a fallback serving changes the working gram basis, rescale the retained nutrient values
exactly once to that serving before saving. Persist field-level provenance through
manual-entry autofill, catalog creation, normalized serving rows, and saved food
snapshots, and cover complete-cache, mixed-source, missing-field, concurrent-update,
cache-failure, source-outage, zero-value, legal-storage, and serving-rescale cases with
regression tests. Provider priority remains internal and must never be presented to
users as a trust hierarchy.

<a id="rule-versioned-product-label-updates"></a>

#### Rule 30g.1 — Versioned Product Label Updates

Treat a changed package
label for an existing barcode as a proposed revision of the blendCalc canonical product,
not as a new product and not as permission for an external provider to overwrite the
database. Compare the submission with the active `shared_products` row first. An
unchanged match creates no duplicate submission. A plausible change must record the
target product, exact base revision, label-observed timestamp, structured old/new field
values, submitted evidence, and the results of exact-barcode checks against every
available product source. Source agreement informs moderation but does not replace an
accepted nonmissing canonical value. Block clearly incompatible identities server-side;
send credible label changes to moderator review. Approval must append an immutable
revision and queryable field-change rows while preserving observations and provenance.
Use optimistic revision checks so a review based on an old revision cannot overwrite a
newer approved change. Never invent a label effective date: distinguish when blendCalc
observed the label from a manufacturer-provided effective/publication date. Keep private
evidence out of public product/API responses, and design the future public API to expose
the current canonical record separately from its documented revision history.

<a id="rule-national-nutrition-datasets"></a>

#### Rule 30h — National Nutrition Datasets

Import official national
food-composition datasets only after recording the exact release, download URL, file
hash, license, attribution, review status, and legal storage/reuse decision in Supabase.
Import through idempotent scripts into normalized, indexed generic-food tables; retain
source food and nutrient identifiers, raw descriptions, preparation, basis, source
status, and mapping provenance. Do not automatically merge similarly named foods across
countries or preparations. `Per 100 ml` alcohol records, edible-portion values,
dry/prepared variants, and other non-100g bases must remain explicitly typed and must
never be silently presented as per 100g. A dataset requiring unaccepted terms or
unresolved share-alike review stays disabled until that review is complete.

<a id="rule-missing-nutrient-semantics"></a>

#### Rule 30i — Missing Nutrient Semantics

Keep `reported zero`, `trace`,
`missing`, `derived`, and `unmapped` as different source-data states throughout
ingestion, normalized storage, moderation, provenance, and API responses. A reported
zero is real data. A trace value remains trace unless the source supplies a numeric
amount. Missing and unmapped values remain unknown source facts and must never be stored
as reported zero or copied from a vaguely similar food. At the Mix consumption boundary, show the sum of currently calculable amounts.
When any selected ingredient lacks a numeric nutrient value, compatible unit, or exact
serving conversion, label that value as a known subtotal and identify the affected
ingredient and nutrient. Do not hide available amounts behind a generic Incomplete
label or present a partial sum as the complete total. An entirely unknown total stays
unknown; a genuinely reported zero remains numeric zero. Apply the same disclosure to
whole-Mix/per-serving summaries, contribution views, goal comparisons, charts, save
review, and shared recipe text. Keep optional display choices separate from invented
goal targets. This is an
explicit product calculation/display fallback only; it must not mutate canonical data,
field status, attribution, confidence, or future API output. Before assigning internal
completeness or moderation status, check enabled source mappings, aliases, units,
conversions, and the record's stated basis. Define any required and recommended
nutrients in database-backed completeness profiles, not component arrays, and use those
profiles for ingestion quality, search ordering, and moderation rather than exposing a
large missing-nutrient warning to ordinary users. Profile selection must distinguish
private manual ingredients from source-backed packaged records: a private custom food
uses the database-backed manual-entry requirements even when the user typed a barcode,
while a source-imported, pending-review, or shared packaged product uses the applicable
packaged-label profile. A barcode alone must not make a private manual record appear
deficient against a full regulatory label.

<a id="rule-product-allergen-disclosure"></a>

#### Rule 30i.1 — Product Allergen Disclosure

Preserve and display
source-provided product ingredients and allergen disclosures without inference.
Structured allergens from exact DB/API records and confirmed compatibility facts with
the `contains` fact type render as `Contains`; explicit source trace statements and
confirmed `may_contain` facts render separately as `May contain`. Never weaken an explicit
`Contains` statement into `May contain`, and if the same normalized allergen appears in
both groups, the explicit `Contains` statement wins. De-duplicate labels
case-insensitively while preserving readable source wording. Do not infer package
allergens or trace statements from the product name, category, ingredient text, or a
user preference warning. DB-reviewed exact-match rules may create
`ingredient_present` compatibility facts only from source-provided ingredient lists;
these facts must retain their matching provenance and must never be presented as package
`Contains` or `May contain` statements. Packaged-product titles, descriptions,
categories, brand names, and generic labels must never create a preference warning,
warning frame, allergen fact, or trace fact. An explicitly typed generic-food record from
an authoritative source dataset may create an intrinsic `contains` compatibility fact
from its food identity taxonomy—for example, a generic shrimp record is intrinsically
shellfish—but it must retain generic identity and taxonomy provenance and must never be
presented as a package-label disclosure or `May contain` statement. Never apply this
exception to a packaged, barcode, or private-custom food. If a packaged ingredient
statement is unavailable, show no inferred ingredient conflict; do not substitute the
product name. Keep preference conflicts separate from source package disclosures. Hide
empty disclosure groups rather than inventing `none`, `zero`, or
`allergen-free`. Nutrition details must use the reusable ingredients/allergen
presentation directly after the nutrition label, with `Contains` and `May contain`
following `Ingredients` and without a one-off card shell. Exact-barcode enrichment may
merge nonconflicting ingredient, allergen, trace, and label metadata from multiple
sources. Preserve structured ingredient trees, analysis tags, additive tags, package
quantity, provider record versions/dates, quality metadata, and explicit field sources
when supplied and legally storable. A provider-derived trace hypothesis is analysis
metadata, not an explicit `May contain` statement. Retain canonical identity and source
provenance, and never overwrite a nonempty canonical ingredient statement
automatically. When new legally accepted fields are added, backfill applicable existing
canonical and user-linked records instead of limiting the improvement to future saves.
Compatibility vocabularies, match patterns, conflict mappings, disclosure normalization,
and personalized warning evaluation are server/database responsibilities. Do not include
those rule tables in the browser reference catalog, execute compatibility regular
expressions in client utilities, or rebuild warnings from raw `allergens`, `traces`,
ingredients, titles, categories, labels, or compatibility summaries in Svelte
components. Authenticated server page loads and API endpoints must attach the evaluated
`allergenDisclosure` and `preferenceWarnings` fields before food records reach the
browser. Client code may only render those bounded results and translate their stable
issue codes through the shared user-facing message catalog. Paginated or refreshed user
lists must therefore use the authenticated server list endpoint rather than bypassing
evaluation with a direct browser database read.

<a id="rule-nutrition-food-deep-dive"></a>

#### Rule 30i.1a — Nutrition Food Deep Dive

Treat the nutrition detail view
as the complete user-facing food record. When stored values exist, display product
identity and brand, barcode/GTIN and format, categories, package quantity, labels,
scientific or alternate identity, preparation, every available nutrient through the
existing Nutrition Facts presentation, source-provided ingredients and structured
percentages, additives, server-evaluated `Contains` and `May contain` disclosures,
serving measures, legitimate weight-to-volume density with its qualifier, field-level
source attribution, source record identifiers and dates, dataset/version attribution,
and source/license links. Keep saved-list snapshots populated from the accepted canonical
record so search and saved nutrition views expose the same available details after a
refresh. Render no empty headings or placeholder rows, and never invent a missing value,
conversion, disclosure, source, identifier, or date. Do not expose private evidence,
moderation paths, user identifiers, internal catalog/submission IDs, raw provider quality
tags, or implementation metadata. Showing neutral provenance in this detailed view must
not create a provider hierarchy or substitute provider identity for verification.

<a id="rule-compatibility-evaluation-status"></a>

#### Rule 30i.1b — Compatibility Evaluation Status

Compute one bounded,
server-owned food compatibility evaluation with status `conflict`, `checked`,
`incomplete`, or `not_checked`. Keep this personalized evaluation separate from source
package disclosures and from the individual preference warnings that explain a
conflict. `conflict` wins whenever a reviewed rule finds a conflict, even when other
evidence is incomplete. `checked` requires an active preference profile, a known current
policy that covers every active preference, and every evidence field required by that
food type. Packaged and private foods require retained ingredient, allergen-declaration,
and trace-declaration coverage; a deliberately confirmed empty declaration must retain
field provenance so it is distinguishable from a missing field. An authoritative
generic food may use its typed source taxonomy instead of package-label declarations.
Missing required evidence, an uncovered custom preference, or an unavailable policy
produces `incomplete` when preferences are active. No active preference profile produces
`not_checked`; public API reads without user context must also remain `not_checked`.
Never describe a non-conflict result as safe or allergen-free. Use wording equivalent to
`No conflict found in available information`, explain incomplete and unchecked states
distinctly, and remind users that the current package label remains the final authority.
Only `conflict` may create the compact warning frame on cards; absence of that frame is
not a checked or safety claim. Saved-list, search, nutrition-detail, and versioned API
reads must use this same contract. Client components may render the bounded status and
translate it through the shared message catalog, but they must not recompute evidence
coverage or policy support.

<a id="rule-private-custom-food-classification"></a>

#### Rule 30i.2 — Private Custom Food Classification

Use `Custom` only for a
user-owned food that does not match an accepted blendCalc catalog record or external
source and that the user deliberately keeps as an unmatched, fully unshared personal
record. A source-backed autofill, active shared-catalog match, pending catalog
submission, approved catalog item, or otherwise shareable exact-barcode record is not
Custom merely because it entered the account through manual entry or is stored in the
user's personal-food table. Persist this classification in authoritative food data,
recompute stale projections from normalized catalog/source links, and use one shared
classification utility for cards, filters, badges, search, Mix, and saved views. Removing
a mismatched barcode for account-only saving converts the remaining draft to Custom;
accepting verified information or entering the review pipeline clears Custom. Do not use
table names, creation routes, provider names, or privacy alone as a substitute for this
classification.

<a id="rule-confirmed-label-ocr"></a>

#### Rule 30j — Confirmed Label OCR

Nutrition-label text recognition is an optional data-entry aid, not an authority. Run
recognition only after the user deliberately selects a label photo and starts the
action. Prepare a bounded user-reviewed crop without blocking the browser, upload that
crop to an owner-scoped private temporary job, and keep the form usable while the
background worker runs. Show upload and recognition state, allow cancellation, and
retry only through the bounded job contract. Delete the temporary crop after completion,
cancellation, terminal failure, or expiry cleanup, and retain only bounded structured
suggestions—never raw recognized text. Parse against database-backed nutrient aliases
and conversions, show the recognized amounts and serving for review, and apply only
values the user explicitly confirms. Never mistake `% Daily Value` for a nutrient
amount, never turn unreadable text into zero, and never publish unconfirmed recognition
output. Confirmed values remain `user-label` data with user-reported confidence. A
separately selected nutrition-label evidence photo remains private moderation evidence
under the image rules; the temporary OCR crop is not moderation evidence.

<a id="rule-gs1-digital-link"></a>

#### Rule 30k — GS1 Digital Link

GS1 Digital Link product QR codes are
identifier carriers, not permission to fetch arbitrary URLs. For the supported
uncompressed form, accept only HTTPS links containing a valid `01` GTIN application
identifier, verify the GTIN check digit, extract the GTIN locally, and run the existing
DB-first exact-barcode lookup. Do not request the scanned brand URL from the server or
browser. Before saving identifier provenance, remove lot, serial, expiration, query,
fragment, credentials, and other package-instance data; retain only the safe
product-level reference. Unsupported compressed links must fail clearly instead of being
guessed or partially decoded.

<a id="rule-source-lifecycle-reviews"></a>

#### Rule 30l — Source Lifecycle Reviews

Verify that an external provider is
active, documented, legally usable, and operational before building or rerunning a
benchmark. Record evaluations, retirement dates, replacements, and the decision outcome
in the source registry. Disabled or retired providers must not receive production
traffic. Benchmark active barcode sources with the same representative sample—roughly
200 products when practical—before changing priority, and distinguish
`not benchmarked because retired/unavailable` from poor coverage. Recheck provider
status, terms, and API version before every major integration expansion.

<a id="rule-source-licensing-ledger"></a>

#### Rule 30l.1 — Source Licensing Ledger

Maintain the tracked
`docs/development/data-source-licensing.md` ledger for every external data API, imported dataset,
image source, standards service, and data-processing tool. Before integrating a source,
changing its cache or retention behavior, importing a release, promoting any field to
the canonical catalog, rendering its attribution, or exposing it through an API, record
its official terms, exact licence/version when available, required attribution,
storage/modification/public-redistribution limits, share-alike obligations, excluded
rights, operational requirements, review date, current blendCalc handling, and known
gaps. The ledger, `product_data_sources`, release-specific dataset rows, per-asset
licence metadata, app attribution, and API output must agree. A missing or contradictory
approval defaults to blocked canonical/public use; do not turn uncertainty into
permission. Update the ledger in the same change whenever the source terms or blendCalc
usage changes, and distinguish repository policy review from professional legal advice.

### Catalog And API Product Features

<a id="rule-store-useful-api-data"></a>

#### Rule 31 — Store Useful API Data

Design blendCalc's ingestion and storage
as the foundation of a future incorporated, externally usable data API—not only as
support for the current UI. When an API, official dataset, approved label, moderation
result, or audit exposes an accurately observed field that may improve nutrition,
products, identifiers, servings, conversions, categories, ingredients, allergens,
compatibility, images, source quality, search, moderation, or user safety now or later,
preserve it in Supabase whenever the source terms and privacy rules permit. Do not
discard a useful field merely because the present UI does not render it. Add an
appropriate normalized table/column or legally permitted source-observation record and
an idempotent ingestion path instead of burying future-use data in feature-local code.
Preserve the raw observed value alongside the normalized value when legally allowed,
plus stable internal and source identifiers, units, basis, preparation, source
record/version, retrieval and publication timestamps, license and attribution,
confidence, mapping/conversion method, status, and field-level provenance. Keep
API-facing contracts versioned and separate from the physical database schema so storage
can evolve without breaking future consumers. Deduplicate repeated observations without
erasing meaningful source history or disagreement. Sample broadly—roughly 200
representative examples when practical—and add indexes, retention choices, and tests
appropriate to the expected access path. Never store fabricated estimates as observed
facts, persist the app's missing-value zero fallback as observed data, silently merge
uncertain matches, retain
prohibited vendor payloads, or collect secrets, private evidence, personal data, or
package-instance identifiers merely because storage is technically possible. If
storage/reuse rights or identity confidence are unresolved, retain only the legally
permitted audit metadata and mark the data unavailable for public/API use until
reviewed.

<a id="rule-category-resolution"></a>

#### Rule 31a — Category Resolution

Barcode and manual-entry category autofill
must preserve raw API category observations, then resolve the visible app category
through database-backed category options/mappings. Do not choose the first raw API
category string as the user-facing category. Product categories must ring true to the
observed product; they must not be forced into a broad app-authored family merely to
make the taxonomy look consistent. Resolution may normalize spelling, translation,
synonyms, hierarchy, and provider navigation noise, but it may select only a semantic
category supported by preserved source evidence or an explicit user choice. Treat broad
groups as fallbacks, not preferred answers, when a credible specific category is
available. Keep presentation families used for icons or navigation separate from the
product's primary category. If sources conflict or no confident exact/equivalent DB
mapping exists, keep the raw source data for moderation/provenance and ask the user to
choose a category instead of asserting one. Catalog
submission, automatic publication, moderator approval, and revision creation must
preserve the canonical category foreign key and the raw source categories; they must
never replace either with a generic placeholder category. The compatibility
`foodCategory` display field must mirror the canonical category label whenever a
canonical category id exists. `Custom Ingredient` describes origin, not category, and
must never be rendered or persisted as a category substitute.

<a id="rule-canonical-category-picker"></a>

#### Rule 31a.1 — Canonical Category Picker

Unresolved manual-entry categories
must use the shared canonical category picker backed by enabled
`custom_food_category_options` rows. The server ranks a small `Suggested` group from the
product name and preserved raw source categories, returns a bounded multi-source
`Common categories` group, and performs bounded database search as the user types. A
suggestion is help, not an automatic classification: the user must choose it before the
form can continue. Never render the entire category catalog in a native select, expose
raw provider labels as canonical choices, invent a client fallback list, or fetch and
sort every category in the browser. Persist both the chosen canonical category id and
label while retaining the raw source observations separately. A user's one-time choice
must not silently create or promote a global source mapping; mapping changes require the
normal evidence and review path. Never infer a preferred category from a product name,
brand, nutrient profile, or an app narrative when the product evidence does not state or
unambiguously imply it.

<a id="rule-source-backed-food-images"></a>

#### Rule 31b — Source Backed Food Images

Ingredient/product images must
follow the same API → DB → UI path as other reference data. Do not render new
third-party image URLs directly from live API responses without first storing the image
metadata, source, license, attribution, confidence, and fetch timestamp in Supabase.
Only store and display images whose source terms allow the app’s use case. Read the
active database image cache by normalized barcode before calling an optional image
provider; start that cache read alongside the primary nutrition lookup so request
savings do not add avoidable delay. Once a reusable image exists, do not call an
external image source merely to rediscover it. Prefer moderator-reviewed images over
source-verified images, source-verified images over imported images, and the newest
image only as a same-confidence tie-breaker. Database image records override stale image
snapshots embedded in saved food JSON. The accepted nutrition field and image field may
come from different providers: enrich exact barcode matches with legally usable package
images while preserving each field's provenance. A missing cache row, missing provider
image, or failed optional image lookup
must never discard an otherwise valid nutrition match. User-submitted product evidence
remains moderation evidence unless it is approved into a reusable image record.
Every detailed third-party image and trusted-image preview must use the shared asset
attribution component to show its stored credit and license, with the stored license URL
as an accessible link when available. Compact card thumbnails may omit inline credit to
protect readability only when the corresponding detailed view exposes it; never invent,
hardcode, or infer attribution in a component.

<a id="rule-image-placement-editor"></a>

#### Rule 31c — Image Placement Editor

Signed-in users may save account-owned card-image placement without elevated
authentication. These overrides never update the shared asset or enter a review queue.
Sharing is a separate, optional suggestion. Small shared changes may publish only after
three eligible distinct accounts agree under the database-owned community placement
contract in [Moderation](../moderation.md#community-image-placement). This is account
agreement, not proof of independent people. New accounts do not count automatically.
Moderators retain verified shared publishing, grouped rejection, rollback, locks,
contributor restrictions and an automation switch. Never let community consensus
replace a moderator-approved, locked, stale or disputed placement automatically.

Image zoom and placement must be
non-destructive and versioned. Keep the original image unchanged; placement only
controls card rendering. Otherwise-unplaced card images and untouched source-default
placements use version 2 `Fill card`, with the minimum aspect-aware fill and no
stretching. This is a rendering/draft fallback, not permission to rewrite stored crops.
Its measured minimum fill may exceed the manual zoom slider's bound for an extremely
narrow source; that does not relax any stored manual or accepted automatic zoom limit.
Saved manual, moderator-approved, accepted automatic and unknown legacy placements
remain authoritative. `Full image` remains an explicit contained preset: show the
complete orientation-corrected image, center it, and treat `1×` as the full-image size.
Offer the shared `Full image` and `Fill card` presets plus a plainly labeled
clockwise `Rotate 90°` control and a plainly labeled `Restore default` action that
returns to version 2 `Full image` at centered `1×` and `0°`;
restoration must remain a draft until the surrounding save or approval flow is
completed. `Fill card` must calculate the minimum aspect-aware zoom needed to cover
the real card image lane. `Custom` is an automatic placement state rather than a
separate preset: dragging, pinching, scrolling, moving a slider, changing zoom, or
rotating
must switch the placement to version 2 `Custom`. Normalized position always means
`0 = far left/top`, `50 = centered`, and `100 = far right/bottom`; disable an axis when
the measured image and frame leave no overflow on that axis. Keep native range controls
available for keyboard and assistive-technology use even when direct pointer/touch
interaction is supported. The complete interactive card preview must be one continuous
pointer/touch surface, including the copy, circular overlap, and transparent card area.
Never attach direct-manipulation handlers only to the clipped media lane because its
bounds and higher-layer copy create inaccessible drag dead zones. User submission,
moderation approval, admin/moderator/developer editing,
ingredient cards, and previews must use the same placement value (`fit_mode`, normalized
X/Y, zoom, clockwise quarter-turn rotation, and `placement_version`), shared geometry
utility, and shared measured
renderer so previews cannot disagree with saved cards. Editors must show one interactive
preview using the real card proportions, opaque circular image, copy spacing, and
action-space reservation instead of separate circular approximations. Show the unchanged full image
once in the surrounding flow through the shared `ProductImageFrame` or existing private
evidence gallery; it must use contained scaling, a compact content-led frame, semantic
SCSS tokens, and no large full-width outlined area around narrow images. Preserve
existing records as version 1 until a person edits them; new or newly edited records use
version 2. Automatic API refreshes must never overwrite a saved placement. For a newly
chosen image, smart placement runs automatically as a non-blocking, reversible draft.
For a newly discovered trusted DB/API front image, the server must schedule the same
bounded placement analysis after caching the untouched image so subsequent hydration
uses one canonical card placement instead of leaving each user with a different default.
It normalizes encoded phone orientation, evaluates clockwise quarter-turns, runs
Tesseract.js, caches browser OCR results in bounded memory, retries low-resolution
package fronts with a reviewed single-block pass, tolerates only small OCR token errors,
scores text against the known product and brand names, and penalizes
nutrition/disclaimer text.
Apply the draft only when the result clears the reviewed confidence threshold; otherwise
leave the otherwise-unplaced `Fill card` fallback unchanged. Never automatically replace an existing manual,
moderator-approved, or previously accepted smart placement. Keep manual drag, zoom,
sliders, presets, restore, and an explicit retry available after automatic placement.
Persist the accepted placement method, algorithm version, and bounded confidence, but do
not store raw OCR text. Existing-image backfills may update only untouched default rows
or legacy centered imports that remain explicitly source-automatic and unapproved.
They must leave ambiguous, manually adjusted, or moderator-approved images unchanged
for review. An ambiguous untouched legacy import may be upgraded only to the current
full-image default; it must not receive an invented custom crop. Do not rebuild
one-off full-image frames, sliders, placement math, crop CSS, OCR scoring, or preview
boxes in feature components.

<a id="rule-source-backed-food-servings"></a>

#### Rule 31d — Source Backed Food Servings

Serving information must follow
the API → DB → UI path and remain usable as conversion data. When a trusted source or
manual label provides a serving, store its display label, gram weight, optional
structured amount/unit, primary status, source, source reference, and confidence in
normalized `food_servings` rows. Nutrition views must load these rows and let users view
the source serving or the 100g standard. User-facing Nutrition and Mix views must prefer
an exact household, count, or package measure over a weight-only basis, including when a
verified measure maps the underlying 100g nutrition to a label such as `2 cups (100g)`.
The 100g standard is secondary and is available only when an exact mass basis, exact
serving gram weight, or verified volume/weight pair supports it. Never synthesize a cup,
spoon, count, or package label from 100g alone. The original source amount remains
reported, while its per-100g projection is marked
derived with the exact method and provenance. Count or volume labels without that
evidence must not expose a 100g value. Future Mix conversions must consume the same
normalized measurements instead of reparsing display text. When a stored serving is
selected, the nutrition sticker must show the household label first with grams in
trailing parentheses, such as `Serving Size 1/2 cup (125g)`, followed by
`Amount per serving`; omit the household
measurement when the source only provides weight, and do not show a serving statement
for an arbitrary viewing amount. Keep one primary serving per food parent, preserve
reported zero values, and never invent a package serving when the source did not provide
one. Existing food JSON may remain as a compatibility snapshot, but database triggers
and backfills must keep normalized serving rows current for list items, private custom
foods, submissions, shared products, revisions, and observations.

<a id="rule-serving-weight-volume-conversions"></a>

#### Rule 31e — Serving Weight Volume Conversions

Automatically provide weight
and volume choices when stored serving data contains a legitimate conversion between
them. A conversion is legitimate only when the same source-backed or user-entered
serving pairs an exact gram weight with a structured volume amount and unit, or when an
approved density record provides the relationship with source and confidence metadata.
Store and calculate from the normalized numeric values; never infer density from the
food name, a generic category, display text alone, or an unrelated product. Nutrition
and manual-entry views should expose both units where useful, and the Mix page must use
these conversions so users can enter either weight or volume and receive the same
calculated nutrients. Keep unit labels, aliases, availability, and conversion factors
database-backed, preserve the original serving as the primary reference, and clearly
omit volume choices when the conversion is unknown or too uncertain.

<a id="rule-catalog-read-api"></a>

#### Rule 31f — Catalog Read API

Keep the versioned blendCalcAPI
separate from both physical database rows and external provider responses. API reads
must use active canonical `shared_products` plus normalized child records as the source
of truth, perform no live provider request, return bounded indexed pagination, and use
one documented response contract for both the app and future consumers. Expose neutral
field-level source, revision, serving, image-license, warning, and missing-value
metadata without exposing provider hierarchy. Missing scalars are `null`; an observed
zero remains zero; unavailable collections are empty arrays. Never expose users,
private ingredients, pending submissions, moderation evidence, storage paths,
moderator identities, secrets, or package-instance identifiers. New information enters
through the existing observation/submission and review pipeline rather than direct
canonical writes. Authenticate the internal preview, publish and test its OpenAPI
specification, keep errors stable, and delay public keys, billing, and public write
access until redistribution rights, corrections, rate limits, monitoring, and abuse
controls are complete.

<a id="rule-app-versioning"></a>

#### Rule 31g — App Versioning

Version the blendCalc application and its API
as separate products. `package.json` is the single source for the app's semantic
version, and the MVP starts at app version `1.0.0`. Every build must carry that release
version plus a deterministic deployment identifier, expose the app release/build through
shared runtime constants, HTML metadata, and response headers, and use the same release
version in outbound user-agent strings. Keep this technical version metadata out of the
app header, navigation, and primary product screens. If users or support need a visible
version, show the complete app release in a focused About or Settings view rather than
repeating `V1` throughout the interface; API versions belong in API URLs, responses, and
documentation rather than the normal app UI. Use semantic versioning:
major for incompatible app or persisted-data behavior, minor for backward-compatible
features, and patch for backward-compatible fixes. The catalog API keeps its own URL and
contract version such as `/api/v1` and `apiVersion: 1.0`; an app release never changes
the API version automatically. Database migrations keep timestamp IDs, catalog records
keep revision numbers, image placement keeps placement versions, and browser storage
keeps feature-specific schema versions rather than reusing the app or API version.
Document compatibility and migration behavior before any major bump, and do not scatter
literal app versions through components, routes, scripts, headers, or provider clients.
Run `npm run version:check` before checks and builds, and use
`npm run version:bump -- patch|minor|major` for a reviewed app-release bump that updates
package metadata without creating a commit or tag. API contract bumps remain deliberate
and must keep the URL major, response `major.minor`, full OpenAPI version, tests, and
documentation aligned. Node.js 24 is the only supported development, test, preview,
and build runtime. Keep `.nvmrc`, `.node-version`, package engine metadata, runtime
checks, and local project-terminal selection aligned so new project shells select Node
24 automatically and unsupported runtimes fail before substantive work begins.

### Runtime And Responsive Behavior

<a id="rule-loading-states"></a>

#### Rule 32 — Loading States

Every fetch-backed, database-backed,
camera-backed, or long-running action needs a clear loading state. While pending,
prevent duplicate submissions or duplicate triggers, keep the user informed, and provide
useful failure feedback.

**33.** Do not schedule browser/API fetches during server-side rendering. Fetch route
data in SvelteKit `load` functions or server actions, and run client-only lookups from
`onMount`, user events, or code guarded with `browser`.

<a id="rule-mobile-readability"></a>

#### Rule 34 — Mobile Readability

Apply the shared responsive system to the
entire application, not only the currently rebuilt view. Every page, card, form, modal,
dialog, bottom sheet, right sheet, popover, menu, notification, button group, data
panel, and fixed control must remain usable at the shared width and compact-height
breakpoints. Use `$app-breakpoint-xs`, `$app-breakpoint-sm`, `$app-breakpoint-md`, and
`$app-breakpoint-height-compact`; do not add device-brand queries or feature-local
numeric breakpoints when an existing token describes the layout change.

Choose breakpoints by layout pressure. Width queries may stack columns, actions, and
form fields; the compact-height query may reduce repeated vertical gaps, fixed chrome,
and overlay padding without needlessly forcing a wide landscape layout into a narrow
single column. Shared primitives own responsive button, sheet, dialog, popover, and
control behavior so features do not duplicate it. Route-level styles may add only the
layout changes unique to that route.

Keep mobile typography and tap targets readable. Body text starts from a 16px baseline,
critical labels and controls avoid tiny metadata sizing, and interactive controls
target roughly 44px minimum touch size unless the style guide documents a compact
exception that still meets WCAG 2.2 target-size requirements. Dense data panels such as
Nutrition Facts must stack before columns force labels, values, badges, or source
details below readable sizes. Compact styling is not permission to use text smaller
than the shared readable metadata tokens.

Verify every changed surface at `320px × 568px`, `360px × 740px`, `390px × 844px`,
`420px × 844px`, `740px × 360px`, tablet, desktop, and 200% text zoom. Preserve
safe-area insets, full focus outlines, reachable scrolling, useful fixed navigation,
and zero unintended two-dimensional overflow. An overlay must fit the usable viewport,
keep its actions reachable, and scroll its own content rather than the obscured page.

<a id="rule-api-structure-references"></a>

#### Rule 35 — API Structure References

Keep external API structure references
generated and isolated. When the app needs a full understanding of vendor payload shape,
run `node scripts/generators/api/generate_api_structures.mjs` and store the generated reference files under
`docs/development/api-structures`. These files are documentation only and must not be imported by
runtime app code. If runtime types are needed, create curated app-owned types in
`src/lib/types` or the relevant `src/lib/utils/**` domain.

**36.** API structure references must come from observed API responses. Do not write
imagined vendor schemas by hand. The generator should use previously observed Supabase
query data or explicit script arguments, then hit every external API source the app
currently uses for that data domain.

<a id="rule-backend-best-practices"></a>

#### Rule 37 — Backend Best Practices

Follow best practices across the full
stack, especially backend and database design. Do not guess at schema, indexing, query,
RLS, or data-flow decisions. For sorting, filtering, pagination, and shared reference
data, prefer indexed database queries or focused views that keep the UI thin. Use RPC
only when the behavior is complex, transactional, security-sensitive, or meaningfully
reusable. Keep backend ownership clear, documented, and maintainable. This rule extends
the global [best practices rule](#rule-best-practices), not replaces it.

Protected routes must load their initial durable data through `+page.server.ts` and a
focused server coordinator rather than waiting for `onMount`. Server loads and later
user-triggered browser refreshes must reuse the same typed Supabase query functions by
passing an explicit authenticated data context. Durable mutations must use one focused
database function or server action that derives ownership from the session, validates
current state, performs related writes atomically, and returns a small typed outcome.
Once that path exists, revoke direct authenticated table writes that could bypass it.

<a id="rule-test-database-isolation"></a>

#### Rule 37a — Test Database Isolation

Run destructive database tests
against the resettable local Supabase stack by default. The test workflow must replay
the complete migration chain, use synthetic fixtures, run database-level pgTAP checks,
and exercise authenticated client behavior where RLS matters. Every reset and test
command must pass `--local` explicitly, generated test environments must reject
non-localhost Supabase URLs, and automated tooling must never run `db reset --linked`.
Do not copy production users, evidence, images, or private records into test seeds. A
future remote staging environment must remain a separate project with separate keys and
synthetic data; it supplements local testing for hosted/device QA and never becomes the
default destructive test target.

Routine test-app and internal-API reads must use source-shaped approved catalog fixtures
from the isolated local database and must not call live food providers. A missing fixture
returns the normal not-found state. External provider adapters are exercised only by
dependency-injected unit tests or an explicitly requested live-source audit.

Food-safety confidence tests must begin with legally usable, authored synthetic
provider-shaped payloads or database observations and exercise each applicable stage:
source normalization, lossless evidence projection, reviewed policy extraction,
personalized evaluation, API serialization, and bounded user-facing messages.
Prepared compatibility facts may remain focused evaluation fixtures, but they are not
primary evidence that ingestion or extraction works. Report extraction and evaluation
coverage separately, preserve positive and negative controls, and add every confirmed
false positive, false negative, supported statement form, language case, derivative,
exemption, and formulation change to the applicable source-shaped corpus.

**38.** Ingredient manipulation controls should use toggles, buttons, action sheets, or
explicit forms instead of raw checkboxes. If a setting behaves like on/off state, use
the shared toggle component.

<a id="rule-bottom-sheet-flows"></a>

#### Rule 39 — Bottom Sheet Flows

Bottom-sheet flows must use the shared
`BottomSheet` chrome. Manual entry, filters, ingredient actions, rename/edit sheets, and
future sheet content must share the same centered handle, title typography, top spacing,
backdrop behavior, Escape/backdrop close behavior, max/min height rules, and bottom-nav
anchoring. Bottom sheets must not add a redundant top Back or close arrow: the shared
handle, intentional backdrop press, Escape, and route history own sheet dismissal.
The shared sheet title is the only visible heading when it already names the enclosed
control or action group. Preserve any required fieldset, region, or group name for
assistive technology with an explicit visually hidden label rather than repeating the
same wording in the sheet body. Keep visible nested headings only when they distinguish
multiple meaningful sections. Right-sheet content owns one visible view heading because
the shared right-sheet shell intentionally renders no title chrome.
Multi-step content may keep its own in-flow Back action when that action changes steps
rather than closing the sheet. Do not hand-roll sheet headers inside individual sheet
bodies. The shared handle's complete keyboard focus
outline must remain visible inside the sheet's reserved top clearance; sheet chrome must
not clip interactive focus indicators. After a successful submit, the sheet wrapper
must close exactly once before forwarding to any next view; child forms must not issue a
second close or reset into a visible blank form while route navigation is in progress.

<a id="rule-right-sheet-flows"></a>

#### Rule 40 — Right Sheet Flows

Right-side full-content data views must use
the shared `RightSheet` primitive. Search views and future detail/data views that slide
in from the right should share the same shell bounds, right-to-left transition, Escape
close behavior, content width, and between-header-and-nav layout instead of each feature
hand-rolling its own slide-in panel.

### QA And Shared View Primitives

<a id="rule-qa-process"></a>

#### Rule 41 — QA Process

Maintain one active QA register and one completed evidence record in the designated
project workflow. Tracked product and domain documentation must remain complete on its
own and must not link to private or machine-local trackers.

Every new feature, component, UI, data flow, or behavior change must add concrete QA
coverage or QA notes before handoff unless it is documentation-only and needs no user
verification. Give every QA section a stable group ID and every check a stable task ID;
never reuse or renumber an established ID.

Active QA contains only checks that require visual judgment, real-device or named-browser
interaction, assistive-technology verification, user-controlled deployment
configuration, or another human decision. Repository-owned Playwright tests may prove
deterministic browser behavior and approved snapshots in their configured engines and
viewports, but they do not prove an untested installed browser, physical device,
operating-system permission, assistive technology, or subjective visual approval.
Deterministic code, schema, migration, API, data-integrity, RLS, build, lint, and test
checks belong to development automation rather than the manual tester.

Use disposable test credentials and categorized representative data only. Never place
production credentials or private user data in QA material. At the end of a requested
QA run, retry each remaining failure, blocker, partial result, or input-needed check when
its required environment is available. Restore its deterministic baseline first and use
the complete representative corpus rather than only the original example. A retry never
authorizes weaker expectations or a false pass. Preserve the honest blocker when the
required environment or decision remains unavailable.

<a id="rule-qa-priorities"></a>

#### Rule 41a — QA Priorities

Assign every active implementation item and QA group one explicit MVP priority in the
designated project tracker. **Launch blocker** means the behavior can produce wrong
calculations, data loss or corruption, duplicate records, a security or privacy failure,
a broken core save or navigation flow, unusable mobile behavior, an accessibility
blocker, or a failed required build, migration, or schema check. Launch blockers for the
current view must pass before work moves to the next major view. **Before launch** covers
common user flows, cross-view integration, readability, consistency, and maintainability
that may move into the full-app regression pass without blocking the next view.
**Post-launch** covers rare edge cases, deeper polish, benchmarks, and planned expansion
that does not compromise MVP correctness. Reassess priority whenever scope or behavior
changes; never downgrade correctness, security, privacy, data integrity, mobile
usability, or accessibility merely to keep moving.

<a id="rule-qa-task-consistency"></a>

#### Rule 41b — QA Task Consistency

Before adding or changing a QA task, search the active and completed QA records for the
same route, component, control, data flow, behavior, and expected outcome. Update an
existing task when its stable ID still represents the same behavior, merge duplicate
coverage, and retire superseded expectations with their reason and replacement ID. Do
not leave two active tasks that expect opposing behavior, test a removed control, or
describe an obsolete feature. Recalculate the single priority summary after changing
QA ownership.

<a id="rule-unfinished-work-ownership"></a>

#### Rule 41c — Unfinished Work Ownership

Use one designated active project tracker for priority, order, status, and next action.
Every verified unresolved implementation or architecture finding belongs there once
with a stable ID, evidence, affected ownership, next action, and exact completion
condition. Every active observable QA group is represented there once by its stable
group ID. Do not mirror active task lists in tracked documentation, audit findings, or a
second general TODO system.

<a id="rule-ticket-creation-authority"></a>

#### Rule 41d — Issue Discovery And Ticket Creation Authority

The project owner and the engineering agent are both authorized to create private
Project tickets. When the agent discovers a concrete defect, regression, security or
privacy risk, data-integrity problem, accessibility failure, maintainability issue, or
other actionable gap while performing authorized work, it must preserve that finding in
the Project rather than relying on memory or leaving it only in chat. The owner may add,
revise, prioritize, or close tickets at any time.

Before creating a ticket, search every active and completed Project item plus the legacy
completed archive for the same behavior, ownership, and expected outcome. Update or link
the existing item when one already represents the finding; never create duplicate,
contradictory, or speculative queue noise. A new ticket must include observable evidence,
affected ownership, impact and priority, an exact next action, a concrete completion
condition, and reciprocal links to any explicit dependency or related ticket.

Creating or updating a ticket is administrative tracking. It does not expand the active
implementation scope, move the item to `In Progress`, create a feature branch, authorize
an external mutation, or grant commit, push, merge, deployment, or database-push
permission. Fix a small discovery in the active ticket only when it belongs to the same
responsibility and is required for that ticket's correct outcome; otherwise record it
once and continue the authorized task.

<a id="rule-ticket-delivery-classification"></a>

#### Rule 41e — Classify Tickets Before Lifecycle Mutation

Before changing one or more approved tickets, write a compact pre-mutation table with
the ticket ID, exactly one delivery classification, any unpublished commit or deployment
delta, the evidence-bearing environment, and the next valid status. Use only these
classifications:

- **Verification-only** records observation of behavior owned and delivered elsewhere.
  It never creates a Git release. When the user approves and the reviewed behavior is
  already in the verified `main` tree, complete the ticket directly with that evidence.
  When the behavior is not yet in `main`, keep the ticket approved and link its owning
  implementation ticket instead of moving the QA ticket through staging or main.
- **Implementation delivery** owns an unpublished code, schema, configuration, script,
  or documentation delta on a dedicated branch. It alone follows commit, staging,
  Ready for Main, main promotion, deployment, and post-merge verification.
- **Operational/manual** owns an external action or direct observation rather than a Git
  delta. Advance it only from its own completion evidence; never attach another ticket's
  release path merely because both are approved at the same time.

Never place different classifications in one lifecycle batch. Shared batch evidence
must describe the common result without naming an unrelated ticket; ticket-specific
evidence belongs on that ticket. A staging-review QA approval is verification-only, not
implicit proof of an unpublished implementation. Confirm the classification and target
status before the first Project mutation, then run lifecycle doctor immediately after.

##### Required Project Management Flow

Owner command fast lane:

- **`Go`** performs one fresh Project recovery/doctor pass, selects the user's named
  ticket or the highest-priority eligible Ready item, creates its local focused branch,
  atomically records `In Progress`, implements the outcome, and runs affected
  verification. Changed-content publication follows Rule 20 delivery authorization.
  It does not request confirmation between those mechanical steps.
- **`Ship`** carries the exact named implementation or homogeneous batch through the
  full authorization in Rule 20. After the exact staging tree passes, use one
  `ship-ready-batch` mutation to record the durable Approved-on-staging fact instead of
  serially writing `In Staging`, `Ready for Main`, and `Approved`. After the exact main
  tree, deployment, migration when applicable, and smoke checks pass, use one
  `complete-batch` mutation. Verification-only and operational/manual tickets never use
  this implementation fast lane.
- Update the Project at durable outcome boundaries, not after every shell command. One
  validated pull or `go` at pickup and one at handoff or closeout are sufficient while
  state remains unchanged. The helper already validates its result; do not repeat a
  manual pull/doctor after an unchanged successful helper. Rerun immediately after an error, external edit, or
  lifecycle mutation that is not part of an atomic helper.

Use this sequence for every work session and every ticket. Status is an operational
fact, not a label to repair after work has started.

1. **Recover and validate the queue.** Use one maintained `pull` or `go` at pickup;
   each validates its result, so a second manual `doctor` is unnecessary while state
   remains unchanged. Use `resume` only after
   validation passes. Reconcile an externally changed status before
   selecting work. Stop on stale ownership, an invalid lifecycle combination, a missing
   active branch, or an uninspectable working tree.
2. **Triage Inbox before pickup.** Compare each Work Queue Inbox item with the current
   implementation, current `main`, deployment evidence, its dependencies, and active
   and completed Project items. Move an already completed and fully proven item to
   `Done`; move an unblocked actionable item to `Ready`; move an item waiting on a real
   prerequisite or direct user input to `Blocked` with the correct owner and exact
   unblock action; mark a duplicate, superseded, or obsolete item `Stale` with evidence;
   and leave deliberately deferred discovery or future-policy work in `Inbox` only when
   its deferral condition and selection trigger are explicit. Do not triage Personal
   Notes as implementation work.
3. **Select only an eligible ticket.** Choose the highest-priority eligible `Ready`
   item unless the user explicitly selects another item. Recheck duplicates, scope,
   dependencies, priority, and the current branch responsibility before claiming it.
4. **Move the ticket before doing the work.** A newly selected Inbox item first moves to
   `Ready`. Before implementation or active verification begins, create the required
   local dedicated branch when the work owns a repository delta, then atomically
   move the ticket to `In Progress` with `start`. Never leave actively worked content in
   `Inbox`, `Ready`, or an unrelated lifecycle state, and never restart a `Done` ticket;
   create or reopen the correct active responsibility instead.
   When GitHub cannot be read, `go` may use a valid last-known ticket and inspectable
   local branch with a visible warning. It does not invent a fresh status, approval or
   completion, and it writes no pending mutation queue. Reconcile when the tracker is
   available; actual delivery transitions still require live origin and Project
   verification.

5. **Execute one owned responsibility.** Read the complete ticket and applicable source
   contracts, classify the outcome and ownership, inspect current implementation and
   tests, implement only the coherent scope, and record discovered unrelated work once
   through the duplicate-aware ticket process. Keep the active branch and Project item
   mutually inspectable throughout the work.
6. **Verify the stated outcome.** Run the narrowest authoritative checks while
   iterating, broaden according to risk, and record exact evidence and the representative
   corpus. Deterministic automation that proves the complete ticket closes it
   immediately when no delivery remains. Observable browser, device, permission, or
   subjective visual behavior moves to `User Verification` with an exact branch,
   starting location, setup, numbered repro, boundaries, expected outcome, and pass or
   fail follow-up.
7. **Classify before approval handling.** Before mutating any approved item, write the
   pre-mutation table required by this rule. Process verification-only,
   implementation-delivery, and operational/manual items separately. Never infer that
   adjacent approval, a shared test run, or another ticket's branch changes what the
   approved ticket owns.
8. **Deliver according to ownership.** Verification-only work already proven on `main`
   goes directly to `Done`; if its behavior is not yet in `main`, it remains approved
   and links to the implementation owner. Implementation delivery alone follows
   authorized feature commit and push, staging integration, integrated verification,
   the atomic Approved-on-staging Ship transition, main promotion, post-merge
   verification, and `Done`. A scoped `Ship` instruction is the production-promotion
   approval; do not ask for it again. Operational/manual work closes only from its own
   external or observational evidence.
9. **Reconcile before selecting the next ticket.** Pull the Project and run `doctor`
   after lifecycle mutations and before moving on. Recheck Inbox and Ready items whose
   prerequisites changed during the completed work. Update the active recovery context
   and durable decision log, remove obsolete local artifacts, and leave every remaining
   item with an honest owner and next action. Shipping adjacent work never advances a
   ticket by association.
10. **Correct lifecycle mistakes before continuing.** If a ticket entered the wrong
    state, stop the queue, return every affected item to the state supported by its own
    evidence, remove false shared evidence or relationships, rerun link reconciliation
    and `doctor`, and only then resume. Never hide a transition error by weakening the
    ticket contract or inventing a dependency.

<a id="rule-qa-clearance"></a>

#### Rule 42 — QA Clearance

Keep each QA check active until the user explicitly confirms it passed or automation
directly proves its complete expected outcome. A checked item counts as user
confirmation. Automation must complete deterministic checks whose full outcome is
proved by current tests, database inspection, scripts, build output, or lint output.
Observable browser, device, visual, permission, and assistive-technology checks remain
active until the complete expected outcome is confirmed in the required environment.
Mixed checks remain active when any required observable outcome was not exercised, and
emulation never proves a physical-device requirement.

Record evidence for every completed check, remove it from active QA, update active and
completed counts, and remove empty groups. Before handoff, audit remaining active checks
for stale routes, controls, labels, components, files, expected outcomes, superseded
behavior, and duplicate coverage. Never mark an unproven item passed, and never silently
delete active QA coverage. When a behavior is intentionally removed or replaced, retire
its obsolete check with the reason and replacement ID rather than calling it passed.

<a id="rule-view-primitives"></a>

#### Rule 43 — View Primitives

Full-height app views and sheet views must use
shared view layout primitives (`ViewFrame`, `ViewTop`, `ViewBody`,
`ViewHeader`) instead of hand-rolled page grids. Keep always-visible controls in
`ViewTop`, place only the intended scroll region in `ViewBody`, and avoid competing
nested scroll containers unless a component explicitly owns a sub-scroll area.

<a id="rule-sheet-base"></a>

#### Rule 44 — Sheet Base

Sheet-style overlays must share implementation
through `SheetBase`, with thin semantic wrappers for placement-specific behavior
(`BottomSheet`, `RightSheet`, and future variants). `SheetBase` owns Escape and
intentional backdrop closing, entry focus, modal focus trapping, return focus, slide
transitions, safe-area-aware shell bounds, viewport fallbacks, z-index, and scroll
containment. A backdrop close must require a complete primary press that starts and ends
on the backdrop without becoming a drag. Leaving the browser or app window must disarm
backdrop dismissal so the first click used to return focus cannot close a sheet or
discard in-progress state. Feature sheets provide content and callbacks; they must not
duplicate or weaken those behaviors.

<a id="rule-icon-components"></a>

#### Rule 45 — Icon Components

All app UI icons must be reusable Svelte
components under `src/lib/assets/icons` or a clearly named nested icon folder. Avoid raw
emoji, one-off inline SVG, CSS-drawn icon glyphs, and ad hoc glyph spans in rendered UI
unless the symbol is user-facing text content rather than an icon. Directional chevrons
must use the shared `Chevron.svelte` component with a direction prop so shape, stroke,
sizing, and accessibility stay consistent; do not create separate feature-local chevron
paths or text characters. Feature-specific animated SVG is allowed only inside a
reusable, explicitly named icon component.

<a id="rule-privileged-action-badges"></a>

#### Rule 45a — Privileged Action Badges

Every admin-only or moderator-only
action group must show exactly one shared crown badge in the heading of the nearest
container that owns those actions. Put the crown at the far end of a collapse summary,
card header, sheet group header, or other clear container heading; do not repeat crowns
on every button, field, preset, or control inside that group. A privileged action mixed
into a general-purpose action list must be placed in a clearly titled
`PrivilegedActionGroup` rather than marked as a one-off crowned button. Use the reusable
`PrivilegedActionBadge`; do not hardcode crown glyphs, duplicate badge styling, or hide
privileged actions inside an unmarked container. The crown is a standalone filled
yellow mark without a circular background or border. The profile variant may continue
to identify an admin or moderator account independently of action-group marking. Both
variants must use the shared component and token-backed sizes.

<a id="rule-text-badges"></a>

#### Rule 45b — Text Badges

Compact text badges for actionable verification
states, statuses, and similar metadata must use the shared `TextBadge` component unless
an explicitly approved semantic status uses a focused shared icon badge such as
`VerifiedStatusBadge`. Provider origin and ingestion-method labels do not belong in
compact cards. Do not reproduce badge spans or pill styling inside feature components.
The shared primitive owns horizontal and vertical centering, minimum height, typography,
truncation, tone colors, padding, and rounding through SCSS variables; feature code
supplies only semantic label, tone, and accessible text.

Structured non-status metadata that combines a label with an icon, value, or compact
marker must use the shared `MetadataPill` component. `MetadataPill` owns the same
repeated geometry and semantic tones while allowing approved leading or trailing
content. Do not rebuild ingredient, calorie, goal-progress, or similar metadata pills
inside a feature stylesheet.

<a id="rule-verified-status-badge"></a>

#### Rule 45c — Verified Status Badge

Any verification backed by accepted
evidence—an exact source match, corroboration, or moderator approval—must render as the
same reusable `ShieldCheck` icon inside `VerifiedStatusBadge` when verification context
is useful, such as nutrition details or moderation. `VerifiedStatusBadge` must compose
`StatusIconBadge` and the shared circular icon frame. Do not create provider-specific
verified treatments, show a separate visible `Verified` text pill, inline the shield
SVG, or recreate its circle in ingredient features. Keep the database-provided badge
label available through the icon's accessible name and tooltip so the icon is
understandable without relying on color or shape alone. Saved Fridge and Shopping List
cards omit verification badges, including pending catalog review. Catalog review belongs
in the supporting Food passport, separate from current food warnings. Search results use
the search-card variant to show the verified shield before a user adds a product.
Detailed nutrition views use the detail variant and keep the verified shield plus neutral
source attribution, but no pending-review badge in the Nutrition Facts heading.

<a id="rule-qa-links"></a>

#### Rule 46 — QA Links

QA tasks must include exact reproduction steps,
concrete example inputs, observable expected outcomes, exact code references, and links
to the relevant development rules. Every task heading must keep its stable ID and add a
concise, outcome-focused title in the form
`QA-GROUP-TASK — Descriptive Task Title`. The title must identify the specific behavior
being proved rather than repeat only the surrounding group name, and it must remain with
the task when the task moves to the completed archive. Update the title when the task's
real scope changes. Every task must use the `Repro`, `Example input`, and
`Expected` labels. `Repro` must be a numbered bullet list with one exact action per
step. Whenever a repro step names a static application or API route that can be opened
directly, render that route as a clickable absolute localhost link, such as
[`/ingredients/fridge`](http://localhost:5173/ingredients/fridge), inside the step.
Keep the readable route text as the link label. Do not invent a link for a dynamic route
whose required identifier, token, or state is not available; explain how to reach that
view through the preceding interaction instead. Example inputs must name concrete
values, commands, roles, files, or UI controls; never use `None` as a shortcut for an
incomplete task. A written example is the minimum repro input, not sufficient proof by
itself. Before clearing search, barcode, validation, calculation, mapping, or
data-behavior QA, exercise multiple representative inputs that cover the stated
behavior, at least one comparable positive case, and an applicable negative or boundary
control. Record the tested corpus and evidence; do not generalize a single successful
product, query, barcode, or value to the entire behavior. Do not create duplicate rule
sets inside QA docs; reference this document as the source of truth.

<a id="rule-qa-database-mutations"></a>

#### Rule 46a — QA Database Mutations

Any QA task that requires changing
local or test-database state must include the exact copy-paste SQL or terminal command
for both setup and restoration. Never instruct a tester only to edit, disable, insert,
update, or delete a row manually. Identify the disposable test-database boundary,
concrete affected tables or rows, the expected command result, and whether restoration
deletes other local QA data. Prefer deterministic local SQL for setup and
`npm run db:test -- reset` for restoration when the test does not need to preserve other
disposable fixtures. Never direct destructive QA commands at a linked, staging, or
production database.

### Validation, Lists, And Routes

<a id="rule-db-backed-nutrient-validation"></a>

#### Rule 48 — DB Backed Nutrient Validation

Nutrient relationship validation
must be database-backed and enforced on both client and server paths. Rules like child
nutrients not exceeding parent nutrients, required source nutrients, and label
consistency checks should live in focused Supabase tables with provenance and indexes,
then be consumed through shared utilities. Do not add UI-only constants for nutrient
math or allow shared/catalog submissions to bypass the same rule set.

<a id="rule-db-validation-first"></a>

#### Rule 49 — DB Validation First

Prioritize database and server validation
over client-only validation. Client-side validation is for immediate UX feedback, but
every meaningful data integrity rule must be enforced through the database, server
actions, API handlers, RPC, constraints, triggers, policies, or indexed validation
tables as appropriate. Never rely on browser-only checks to protect canonical data.

<a id="rule-exclusive-list-membership"></a>

#### Rule 49a — Exclusive List Membership

Fridge and Shopping List are
mutually exclusive states for one canonical ingredient identity. The same user must
never have the same FDC identity or normalized barcode identity in both lists. Adding an
ingredient that already exists in the other list must ask before moving it; confirming
must perform one atomic database-backed move, and canceling must leave the existing
membership unchanged. Enforce this with a database identity key and unique constraint,
not only browser checks or add-then-delete client sequences.

<a id="rule-authoritative-write-paths"></a>

#### Rule 49b — Authoritative Write Paths

Use one authoritative backend write
path for each meaningful data domain. Browser code may validate early for responsive
feedback, but it must submit through a secured server action, API, or database function
that revalidates current database-backed rules and completes related writes atomically.
Once the authoritative path is in place, revoke direct browser insert/update privileges
that could bypass it. Derive ownership from the authenticated session, never from a user
id supplied by the browser, and return small typed outcomes for expected conflicts.

<a id="rule-bulk-list-moves"></a>

#### Rule 49c — Bulk List Moves

Bulk Fridge and Shopping List moves must be
one coordinated action. Animate visible selected cards in top-to-bottom order with a
short stagger. Give each card a subtle anticipatory nudge opposite the destination
before it exits: Fridge items nudge left and move toward Shopping List on the right;
Shopping List items nudge right and move toward Fridge on the left. Keep the complete
cascade short. Honor reduced-motion preferences by skipping the nudge, slide, and
stagger without delaying the write. Persist the complete selected set through one
authenticated atomic database function only after the visual cascade completes, reject
stale or partial selections, notify list consumers once, and update the visible lists
once after success. Never implement a bulk move as a loop of single-item writes or
reload the full list after each selected item. Render moving cards through a temporary,
noninteractive animation layer so their destination exit is not clipped by the list
scroll container; keep the real cards hidden in place until the atomic move resolves.
Single-item moves must use the same unclipped destination direction and reduced-motion
behavior while retaining their item-level busy state; they do not require the bulk
stagger or anticipatory nudge.

<a id="rule-long-press-selection"></a>

#### Rule 49d — Long Press Selection

Saved ingredient cards must keep bulk
selection controls out of the normal card layout. A deliberate 500ms long press on the
card's main content may enter selection mode, but the hidden gesture must never be the
only route: provide visible `Select items` and per-item action-sheet controls for mouse,
touch, keyboard, switch, and assistive-technology users. Cancel a pending hold when the
pointer moves far enough to indicate scrolling, suppress the follow-up browser click,
and avoid triggering selection from move, menu, or delete controls. Once selection mode
starts, let the card's native button toggle selection and expose the state through
`aria-pressed` plus an accurate `Select` or `Unselect` accessible name. Stretch that
native primary button across the complete card surface rather than limiting it to the
ingredient name or copy block. Keep move, menu, delete, and other explicit card actions
in a higher interaction layer so they always perform their own action instead of
triggering preview or selection. Do not add a second checkbox or circular selection
button. Reserve the selected-border width in every card so state changes do not shift
layout, show a shared visible check indicator so color is not the only cue, and keep the
keyboard focus treatment visibly distinct from the selected border. Announce selection
mode and the selected count through a polite live region. Hide unrelated item actions
and provide `Select all`, `Move`, and `Cancel` controls. Canceling, switching lists, or
completing a move must clear the selection and leave selection mode. Keep the press
behavior in one reusable interaction utility and test touch, mouse, keyboard
alternatives, movement cancellation, action-button priority, selection announcements,
and reduced-motion-safe bulk movement.

<a id="rule-url-backed-popins"></a>

#### Rule 50 — URL Backed Popins

Pop-in views, popovers, modals, sheets,
scanners, dialogs, and other meaningful overlay states need URL-backed state with
stable, readable path slugs. Use paths like `/ingredients/fridge/search`,
`/ingredients/fridge/manual-entry`, `/ingredients/fridge/barcode-scanner`, and
`/ingredients/fridge/nutrition/123` instead of hiding major state in local component
booleans or query-only URLs. Query params are acceptable for small modifiers, but the
main view, list tab, or overlay identity belongs in the path. Use
`/ingredients/fridge` and `/ingredients/shopping` rather than a `tab` query parameter.
Preserve the active list as a readable path prefix when opening a list-specific overlay.
Opening, closing, refreshing, direct loading, app-name/base-route navigation, and browser back/forward
must go through navigation-aware handlers. When an overlay belongs on top of the current
page, update its path with shallow history rather than remounting the page. Opening or
closing an overlay must not reload, reset, reorder, repaginate, or move the underlying
page content. SvelteKit can preserve the underlying server-loaded `page.url` during
shallow navigation, so every shallow route must store its active href in `page.state`
and derive route state, browser titles, open state, and Back/Forward restoration through
the shared shallow-route state utility. Never make a shallow overlay depend only on
`page.url` or an optimistic feature-local boolean.

<a id="rule-page-metadata"></a>

#### Rule 50a — Page Metadata

Every routable page, list tab, full-screen view,
and meaningful overlay must provide a concise, descriptive browser title that updates
during client-side and shallow-history navigation. Put the useful view or item name
first and the shared app name last, such as `Shopping List · blendCalc` or
`Tomato Soup Nutrition · blendCalc`, so narrow browser tabs remain identifiable. Keep
title composition and route labels centralized instead of scattering literal
`blendCalc` suffixes across pages. Canonical and social metadata URLs must use the
stable readable path and omit transient query parameters and hashes.

<a id="rule-source-product-name-formatting"></a>

#### Rule 50b — Source Product Name Formatting

Normalize every product name
supplied by USDA, Open Food Facts, shared source records, future external product APIs,
barcode scans, and valid barcodes entered in manual entry before those names are saved
or returned to the UI. Apply the same normalization when older API-backed records are
read so legacy DB or local-cache rows cannot bypass the rule. Collapse accidental
whitespace, use readable title-style capitalization for every API-backed display name,
and replace the standalone word `and` with `&` while preserving approved acronyms and
intentional mixed-case names. Record whether the current name came from a source, a
barcode-assisted entry, or the user. Preserve capitalization and wording exactly only
for a fully manual private item without a valid barcode and for an explicit personal
rename after saving; mark those names as user-owned so later saves, list moves, reads,
and backfills cannot reformat them. Keep raw vendor payloads and immutable audit
evidence unchanged. Backfills may update only source-backed names and inferred legacy
API records, and must skip records already marked as user-owned.

<a id="rule-input-placeholders"></a>

#### Rule 51 — Input Placeholders

All visible text, search, password,
textarea, and number inputs must have helpful placeholders. Required inputs should start
blank unless there is a real saved value to edit; do not prefill required fields with
fake `0`, `30`, or example values. Placeholder examples are for guidance only and must
not become submitted data. Numeric inputs should render blank for missing values so
typing a number never appends to a fake default.

<a id="rule-schema-first-features"></a>

#### Rule 52 — Schema First Features

Before creating or changing any feature
that stores, verifies, moderates, filters, sorts, or shares data, inspect the current
Supabase schema, RLS, indexes, RPC/functions, generated DB types, and documented data
flow. Build on what exists before adding new tables or new client logic. If the current
schema limits the requested behavior, call out that limit plainly, then fix the data
model before layering UI on top.

<a id="rule-system-growth"></a>

#### Rule 53 — System Growth

Every feature pass should improve the system, not
just add surface behavior. Prefer changes that reduce duplicate code, use existing
indexed/backend paths, preserve provenance, improve validation, tighten moderation, or
make future changes easier. Do not leave known schema, flow, or ownership problems
unspoken.

<a id="rule-catalog-divergence-blocks"></a>

#### Rule 54 — Catalog Divergence Blocks

Shared catalog submissions that are
materially different from an existing exact-barcode product must be classified
server-side and schema-aware. An exact duplicate reuses the canonical product. A
credible same-GTIN change with the required current-package evidence becomes a
`catalog_correction` review even when its name, serving, or nutrient values differ
substantially; magnitude alone must never discard a possible reformulation. A definite
identity contradiction without the required correction evidence is kept private and
blocked from shared review. Deterministic automated validation outcomes must remain
distinct from human moderator rejections because normal rejections affect the user’s
submission-block threshold. Private Custom records cannot be submitted directly. A source-backed
submission with any meaningful server-calculated identity, serving, ingredient,
allergen, category, or nutrient difference must require evidence and moderation rather
than relying on client review flags or automatic source publication. Validate GTIN
check digits, bounded names and brands, known unique nutrient identities, nonnegative
amounts, database-backed nutrient relationships, canonical categories, duplicate
submissions, evidence file signatures and sizes, and current submission blocks on the
server even when equivalent browser feedback exists.

<a id="rule-private-barcode-detachment"></a>

#### Rule 54a — Private Barcode Detachment

A user-authored product identity
that conflicts with a verified barcode must not be saved with that barcode still
attached. Offer the verified source data for shared use, or let the user explicitly
remove the barcode and keep the remaining draft as a private, user-owned ingredient.
Barcode removal must also clear source references, sharing consent, and barcode-specific
moderation evidence while preserving the user's other entered values. Enforce the
mismatch on the server and mirror the outcome immediately in the UI.
