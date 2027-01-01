# Data Architecture

## Purpose

blendCalc uses Supabase as the permanent source of truth for account data and the
canonical food catalog. Browser storage is not a second database.

A saved image position applies only to that account. Suggesting a shared
position is a separate action. Viewing a product or opening the editor never
changes the original image, the saved position or the public catalog response.

## Quick Navigation

| Area                         | Sections                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request and persistence flow | [API correction boundary](#api-correction-boundary), [read flow](#read-flow), [write flow](#write-flow), and [browser state](#browser-state)                                       |
| External and scheduled data  | [External sources](#external-sources) and [operational analytics](#operational-analytics)                                                                                          |
| Food calculations and policy | [Serving provenance](#serving-provenance-and-conversion), [nutrient uncertainty](#nutrient-values-and-uncertainty), and [compatibility policy](#server-owned-compatibility-policy) |
| Code ownership               | [Module boundaries](#module-boundaries) and [adding durable data](#adding-durable-data)                                                                                            |

## Account Export Maintenance

See [account data download](user-profiles.md#account-data-download) for the
contents of the archive and the account-specific allowance. The export
implementation lives in `src/lib/server/profile/accountDataExport.server.ts`.

## Image Placement Maintenance

Every account sees the shared placement stored on the photo's asset row; image hydration
reads no account-owned placement. The server places photos nobody placed or approved,
and moderators publish hand placements through the workflow in
[Moderation](moderation.md#image-placement), without changing public API image
serialization or original image bytes. Card/editor fallback movement belongs to
local `CardImagePlacementValue` state, separate from durable `ImagePlacementValue`.
Hydrated food snapshots, moderation DTOs and crop request payloads contain only durable
placement fields. A measured centered draft is converted to those existing coordinates
only for an explicit save; rendering and opening an editor do not write a placement.

## API Correction Boundary

blendCalcAPI consumer credentials are server-owned durable data. High-entropy keys are
shown once at issuance; only hashes and short display prefixes persist. Browser roles
cannot read key rows. Names, scopes, issue/use/expiry dates, revocation, and atomic
rotation are separate from Supabase user sessions, and API routes do not accept these
keys until the reviewed access policy explicitly enables keyed access.

Product intake begins through the independently versioned
`POST /api/intake/v1/product-observations` app route. It derives either a verified
Supabase account or the calculator's opaque guest contribution actor; an API key alone
never grants intake. Guest writes require explicit product-sharing consent, bounded
same-origin requests and the existing rate limits. They create no account or profile.
Requests reuse the existing catalog moderation pipeline rather than writing canonical
products directly. The legacy app submission path remains a compatibility alias, while
third-party write access requires a separate reviewed authorization release.

The route acquires `catalog_intake_requests` before evidence upload or catalog writes.
The actor-scoped key and server SHA-256 of parsed fields/evidence bytes distinguish an
exact retry from conflicting content. Active work stays in progress without timeout
stealing; completed success or failure replays its original safe response. Current
clients retain one uncertain attempt and its exact upload body in memory for explicit
retry; a rebuilt temporary food ID does not silently create a second attempt. Old clients
without a key receive a unique server key for backward compatibility. Guest ledger rows
have an exclusive guest actor FK, while existing account RPC signatures remain intact.

Public-data concerns are accepted only by the server route and stored in private
`blendcalc_api_publication_concerns`; browser roles have no direct table privileges. Exact targets
resolve against canonical IDs before storage, while contact details and evidence remain
outside API responses. Elevated AAL2 moderation routes read and resolve the queue.

Catalog submitters can read only their own normalized intake workflow state through the
authenticated app route. The query selects an explicit non-sensitive field allowlist,
applies the submitter ID in addition to owner-only RLS, and maps internal terminal states
to `accepted` or `declined`. Missing and non-owned identifiers are indistinguishable.
Product payloads, evidence, validation reports, reviewer details, and review notes remain
inside the private catalog and moderation boundaries.

`blendcalc_api_publication_holds` is a reversible publication control, not another canonical-data
store. Product holds feed the existing material-conflict readiness gate, source and
dataset holds feed field-level attribution eligibility, and image holds are filtered
during public API image hydration. App reads may retain canonical records for review,
but blendCalcAPI v1 omits held output. No hold path deletes revision or evidence history.

## Read Flow

1. A protected route verifies the current user through `locals.getVerifiedUser()`.
2. Its `+page.server.ts` calls a focused server coordinator.
3. The coordinator starts independent Supabase reads together.
4. Server repositories receive an explicit `{ supabase, userId }` context.
5. SvelteKit serializes the result into `page.data` before the UI renders.
6. Later user-triggered refreshes use authenticated app endpoints whenever server-owned
   policy, canonical hydration, or personalized evaluation is required.

Fridge, Mix, and Saved follow this flow. They must not start their first durable-data
read from `onMount` or display a browser-storage mirror while Supabase is unavailable.
Server rendering never schedules browser or provider fetches: route data comes from
`load` functions or server actions, and client-only lookups run from `onMount`, user
events or `browser`-guarded code.

Repositories select named columns, batch related reads and storage signing instead of
making N+1 requests, and run variable-size batches with bounded concurrency. Request
identity comes from `getClaims()` in `verifiedAuthUser.server.ts`; account-block checks
stay immediate and database-backed, and no authorization or security decision is cached
in a way that delays enforcement.

The hosted API answers one request with at most 1,000 rows and does not say that more
matched. A read whose result can pass that limit reads pages ordered by row ID:
`readParentBatchedRows` sends 100 parent IDs per request and pages each batch 500 rows
at a time, for the nutrient, serving and selected field provenance rows of a batch of
foods, and `readAllCursorPages` pages an account's whole list. A page that shows only
part of a large catalog asks for that part: the Profile pickers read every allergen and
dietary option and only the 48 most used ingredient options.

The same server-loaded application reference catalog owns fallback food symbols and
their reviewed resolution rules. Category rules select a broad symbol family; name
rules may refine only within that family. Prepared-food overrides run first, while a
bounded name-only fallback is reserved for missing or untrusted categories. Durable
food writes and backfills use the equivalent database resolver so stored snapshots and
rendered cards cannot drift into separate symbol policies.

The server-loaded application reference catalog also owns optional delight copy from
`app_delight_messages`. Client resolvers provide reviewed semantic trigger keys and may
render at most one matching line as secondary presentation. Standard and reviewed
playful copy are available by default to signed-in accounts, and the account can turn
playful messages off. The resolver independently restricts playful rows to approved
non-safety success triggers. This catalog never owns or replaces
authentication, safety, validation, warning, or failure instructions; those remain
stable code-based messages backed by server and database evidence.

## Write Flow

Durable writes use narrowly scoped Supabase functions. The database function:

- derives ownership from `auth.uid()`;
- validates the current database state;
- handles conflicts and related changes atomically;
- returns a small typed outcome such as `saved`, `duplicate`, or `move-required`;
- prevents direct authenticated table writes from bypassing the rule.

Client checks may provide faster feedback, but they are never the final authority.

The storage serialization helpers distinguish nullable JSON from required database
values. `toJson` preserves JSON null; `toRequiredJson` rejects a value that serializes
to null before writing a non-nullable JSON column. Required product documents, source
observations and provider-cache payloads use that boundary without replacing missing
information with an empty object.

Privileged dataset-import evidence follows the same boundary. The focused application
route calls AAL2 permission-checked database functions. Preview records the exact
release snapshot and proposed missing fields without editing canonical data. Apply
accepts only that current same-operator preview, writes the completion time, SHA-256,
and source reference into `generic_food_datasets`, appends private audit history, and
rolls back unless the normalized health finding clears. Browser code never writes the
dataset or its audit table directly.

Nutrition-label OCR is a separate asynchronous processing boundary. After explicit user
action, the browser prepares a bounded crop and uploads it through an authenticated app
route. The server normalizes it again, stores it in a private temporary bucket, creates
an owner-scoped durable job, and schedules recognition through the hosted request's
background-work lifetime using only the job ID. Recognition reads a copy that
`src/lib/server/ocr/nutritionLabelImagePreparation.server.ts` turns upright, levels
when the print is tilted, bounds, and sharpens. The browser polls a bounded status
response and remains usable throughout; cancellation is an authenticated owner action.
The worker reads DB-backed mappings, persists only structured suggestions, and deletes
the temporary crop. Raw recognized text, OCR image bytes, and moderation evidence never
enter the background handoff or job result. When `ANTHROPIC_API_KEY` is configured,
`src/lib/server/ocr/nutritionLabelModelReader.server.ts` sends the levelled, bounded
crop to the hosted model and
`src/lib/utils/food/ocr/nutritionLabelModelReading.ts` maps its answer onto the same
DB-backed mappings; the request carries the image and fixed instructions only, never
an account identifier. Text recognition is the reader without a key and the backup
when the model call fails. One Tesseract worker is used at a time
within each function runtime, reused briefly for a nearby scan, and terminated after a
short idle period to release memory.

### Private favorites

`src/lib/server/user-data/favorites.server.ts` owns account food-favorite state and
canonical hydration. `/api/favorites` verifies the session, bounds requests and delegates
writes to `set_user_favorite`; the browser never supplies ownership. Entity-specific
foreign keys retain catalog, generic-food, private-food and saved-recipe identities.
There is no durable browser mirror or separate favorite snapshot of food data.

Initial ingredient pages, Mix inventory lists and saved recipes carry account favorite
state from the server.
Subsequent detail requests and favorites discovery cross authenticated app routes.
The Ingredients Favorites filter reads all favorite foods, including those absent from
both lists. Current safety evidence is hydrated before safety-filtered totals/pagination.
Add ingredient and the account Mix search reuse this private collection for favorite
browsing, including an empty query. Their search-page adapter preserves the server's
ordered foods and total count. Source/trust preferences do not filter favorite pages;
favorite mode explicitly covers all sources. The Mix inventory chooser filters the
complete server-annotated active list before its local progressive display slice,
independently of its safety/selection filters. Successful favorite events synchronize
those inventory annotations without changing membership or saving a browser mirror.

`/api/saved-recipes` owns filtered favorites counts and deterministic recipe ordering.
Known mutations use one favorites event to synchronize mounted controls and the active
favorites collection; window focus never causes a reload. The shared star control gives
optimistic feedback, excludes duplicate pending requests and restores its previous state
on failed persistence. It compares its parent's target and favorite value, not the
object carrying them, and follows parent data only until the page writes that favorite
or hears its favorites event; a later parent refresh, which may predate the write,
cannot replace the pending or saved value. Unsupported/inaccessible targets are
omitted, without exposing another account's records.

### Account data export

An account export contains only the signed-in person’s data. The app prepares
the download in memory and returns it directly. It does not store, cache or
email the archive.

## Browser State

Browser storage is limited to data that can be discarded safely:

- an unfinished, account-scoped Mix draft;
- device-only preferences;
- short-lived session context for the currently loaded saved recipe.

The approved guest-calculator exception stores a bounded recipe draft, name and
presentation choices in this browser for 24-hour recovery, including across email
confirmation tabs. Expiry is checked on read; expired/corrupt drafts are removed then.
Clear Mix removes the draft. Storage failure keeps the active calculator in memory and
explains that recovery is unavailable. This is not permanent anonymous recipe storage.
Only an explicit Save request imports a guest draft after authentication, into a
temporary account-scoped preview. It must not replace the account's unfinished cloud
draft, inventory, goals or preferences before the user explicitly saves. Account changes
remount scoped UI and cancel queued writes from the previous owner.

A `blendcalc-guest-recipe-in-progress-v1` cookie tells the server one thing: this
signed-out browser has a recipe in progress. The `/mix` layout load reads it so the
first response to a returning guest holds the recipe's place instead of the start
screen that the server otherwise sends. The cookie is a hint, not a competing source of
truth: once the page runs, the session's start choice and the recovered draft decide
what the calculator shows, and the page rewrites the cookie or removes it. It carries
no recipe data and is sent only to `/mix` addresses. It lasts 30 days, longer than the
24-hour recovery, because a tab left open keeps its start choice for the whole session;
a stale hint costs one placeholder before the start screen, while a missing one would
flash the start screen before the recipe. `utils/mix/guest/guestRecipeInProgressCookie.ts`
owns its name, attributes, reading and writing.

Browser Mix and Saved operations capture the server-selected account before awaiting
authentication. One ephemeral `CloudDataContext` verifies the exact captured token's
subject and pins that token across each logical read/write operation. Check the
initiating owner again before transport and before applying results. Never let the
mutable browser Auth singleton choose another account for an already-started payload,
and never persist the captured token separately.

Mix composition and active goals are read through `read_mix_restore_state` in one
database snapshot. Its account-bound state token is an ephemeral replacement
precondition, not browser recovery data. Saved-recipe loading passes that exact token
to `restore_mix_state`, which locks the account's preferences and rejects changed
composition, goals or provenance before replacing both through one transaction.
Presentation-only section preferences remain unchanged and do not invalidate the token.
The client updates its disposable draft and loaded-recipe pointer only after confirmed
success. Missing RPCs and transport failures never fall back to independent writes.
Ordinary later autosaves retain their existing write semantics; this boundary does not
provide generation protection for every in-flight or cross-tab writer. The Mix layout
load replaces each stored draft food's `safetyAlerts` with the official alerts active
now, matched by shared product id or canonical barcode without a provider call, before
the page renders; a stored snapshot is never the authority for recall state.

Cookie-authenticated ingredient-list requests carry
`x-blendcalc-expected-user-id` when started through that context. The server compares
this assertion with its verified session before reading or mutating data; the header
never selects or authorizes an account. Requests without the assertion retain the
existing session-based contract. Optional loaded-recipe session pointers must not turn
a successful cloud operation into a failure when browser storage is blocked.

Mix recipe snapshots own their food data independently of inventory. Adding a food,
saving a recipe and loading a saved recipe never implicitly writes Fridge or Shopping.
Explicit inventory placement remains account-owned. Public search uses bounded trusted
catalog reads and public safety policy only; private custom foods and profiles remain
authenticated. Anonymous image projections omit reviewer identities and storage paths.

Fridge, Shopping List, custom foods, saved recipes, profiles, and canonical catalog data
must not be mirrored into local storage.

The account appearance theme is profile-owned durable data. A validated
`blendcalc-theme` cookie mirrors only that preference so SvelteKit can select the
correct theme before the page paints. The cookie is not a competing source of truth:
the authenticated root layout load resolves `profiles.appearance_theme`, and the server
`handle` hook renders the document with it and writes the cookie onto that same
response. A load that answers a data request first, such as the signed-in `/`
redirect, leaves the write to the next request. Invalid or missing values resolve to
the device theme. Like the app's other cookies, it is `Secure` only when the request
arrived over HTTPS, so every engine also stores it on the plain-HTTP local and test
origins.

Profile-image policy acceptances preserve upload consent, while
`profile_image_reports` owns private, exact-image report and review history. Ordinary
uploads remain active and outside the moderation queue. Future social report intake and
current moderator reads/writes cross trusted server boundaries; browser clients receive
neither the report table nor reporter identity.

Mix section order and open/closed disclosure state are account-owned presentation
preferences stored in `mix_preferences`. Authenticated RPCs validate the complete set
of stable section identifiers before saving either preference; browser storage is not
used as a fallback authority.

Mix nutrient goals are normalized account data rather than browser preferences or a
numeric JSON map. DB-owned presets use stable identities and immutable reviewed
versions; private user presets are reusable snapshots. Applying a preset atomically
copies its targets into `user_mix_nutrient_goals`, preserving explicit exact, minimum,
maximum, or range semantics plus tolerance, weighting, basis, and source version. Later
preset revisions never mutate active goals silently. The shared evaluation utility is
the only app calculation path for chart status, warnings, adjustment scoring, Saved goal
progress, and aggregate goal match.

## External Sources

Local, test, and Rehearsal runtimes are safe local environments. Their process launchers
remove provider, email, cron, hosted-database, and deployment credentials, while the
shared server request boundary rejects non-loopback application, database, and provider
requests. The sole safe-runtime exception is a `GET` or `HEAD` to the exact Open Food
Facts image host so already-stored public product images remain usable without enabling
provider data APIs or writes. Hosted staging and production retain the source policies
below. This runtime guard is defense in depth; new server integrations must still use
the shared external-request owner rather than a direct `fetch`.

Rehearsal additionally permits an explicitly declared external identity-provider
exchange. For BlendCalc that is a dedicated Google OAuth Web client whose callback is
the loopback Rehearsal Auth service. Its credential is passed only to the local Supabase
CLI/Auth container; it never enters Vite or application server state. Google proves the
identity, while the resulting user, profile, session, and mutations exist only in the
disposable local database. This exception does not enable hosted Supabase, hosted
blendCalcAPI, provider enrichment, or general application egress.

Transactional email in a safe local runtime returns a deterministic local sink receipt
without contacting Resend. This keeps moderation and operational flows testable while
making real delivery impossible.

Production-shaped source preparation is a separately authorized package operation,
not an application feature. BlendCalc declares the exact source target, provider-owned
reader groups/views, allowed columns, owner receipt, privacy recipes and approved asset
prefixes. The current policies bind only to approved loopback copies. A runtime launch
never grants permission to read a hosted source.

Rehearsal validates the complete source capability boundary: readable columns must
match the reviewed surface, memberships must match the allowlist, and writes, role
escalation, unsafe executable functions and unreviewed assets must be unavailable.
The provider supplies expiring credentials; a read-only transaction alone is not an
authorization boundary. Existing source roles/views and application RLS are not altered
by external-reader mode.

The package streams rows from one consistent database snapshot, executes bounded
privacy v2 declarations and records checksummed schema/migration evidence. Activation
is atomic. Physical Storage uses bounded recursive traversal and exact byte/hash/MIME
verification; database references and object paths share the declared identity mapping.
There is no BlendCalc-owned exporter, transformation runner, Storage preparator or
source compatibility adapter. Generic package regression coverage lives in Rehearsal
Test Lab; BlendCalc owns its policy semantics and application outcomes.

Restore verifies exact baseline table counts and references, reconstructs synthetic
Auth placeholders and checks immutable migration lineage. Candidate migrations require
the exact reviewed digest. Later verification permits deliberate sandbox edits while
continuing to check integrity and isolation. Runtime prerequisites, disabled scheduler
rows and local role overlays are declarations, not executable adapters.

The approved owner retains permitted private application values while identity and
Storage paths are pseudonymized. Other owners follow explicit sanitization rules; public
source rights and attribution stay governed by the licensing ledger. Neither a copy nor
a privacy declaration grants new redistribution rights.

The 5175 app uses ordinary Google or password authentication, without Quick QA login.
Application proofs create only their own synthetic test credentials. They do not set a
password on the copied owner or perform a Google login for that person. TOTP and account
blocks remain enforced. Copied-account association is a separately reviewed package
identity plan/claim, never a callback hook or compatibility RPC; its declaration covers
ownership, physical images, signup defaults and immutable history. Refresh or sign in
again afterward for current role claims. A different Google account remains independent
and cannot claim the approved copy. See
[Authentication](authentication.md#local-qa-and-rehearsal-sign-in).

Source database and Storage credentials are separate and server-only. Native source
retirement in external mode removes local access state; the provider owns revocation
and expiry. Baselines, privacy keys and runtime edits are not silently deleted. Runtime
processes receive only declared local services and the separate allowlisted Google
configuration, never source-reader credentials, hosted application credentials or
provider-enrichment authority.

External food APIs are enrichment inputs, not live UI databases. Server code checks
blendCalc data first, requests only missing permitted fields, records field-level source
and license information, and stores accepted data in Supabase. Public/catalog reads do
not call external providers.

External ingredient statements pass through one versioned normalization boundary before
they enter application storage or a client-facing food model. That boundary removes
provider markup artifacts, normalizes safe spacing and punctuation, formats confidently
English all-caps text, keeps nested groups intact, and separates explicit allergen and
precautionary statements without inferring warnings. Unknown or unsupported-language
casing is preserved. Raw provider responses remain unchanged in the private cache or
source observation, and user-, manufacturer-, community-, or moderator-authored text is
never rewritten by the automatic formatter.

The disposable local QA environment never sends provider requests. It may exercise the
same barcode route and mapping pipeline against deterministic source-shaped records in
its private provider cache; a cache miss remains a normal not-found result.

Product enrichment is field-based rather than provider-winner based. Exact identifiers
may link records, but similar names never establish identity. Raw or restricted
observations remain in their licensed cache/evidence boundary, while accepted canonical
fields retain their own provenance. Existing records receive the same applicable
backfill as future writes. The ingredient normalization backfill is database-only,
defaults to preview, makes no external requests, uses optimistic whole-record matching,
and appends a canonical revision instead of rewriting history.

Database-backed nutrient relationship validation runs before external barcode nutrition
reaches manual-entry autofill or legally permitted exact-source observation storage.
Invalid child values are withheld without discarding valid identity fields. If the
validation catalog is unavailable, provider identity may still identify the package,
but unchecked provider nutrition is withheld rather than displayed or stored as trusted
nutrition.

Product-resolution decisions use the active server-only database policy. That reviewed
version owns name-overlap boundaries, numeric comparison thresholds, serving tolerance,
field-selection weights, provider subtype ranks, category scoring, and nutrition-
completeness scoring. Runtime code must fail closed when required policy data is absent;
it must not restore a private fallback constant.

During an additive rollout, an application instance may briefly reach a database that
does not yet contain the new policy tables or columns. Only an exact missing-schema
response for those objects may enter rollout compatibility: the app shell and direct
category search remain available, policy-dependent automatic suggestions pause,
provider search preserves provider order, and nutrition-completeness assessment is
reported as unavailable instead of being guessed. The server retries the schema shortly.
Permission failures and unrelated database errors still fail closed.

Three external-source records serve different purposes:

- the request cache stores a provider response briefly to reduce network work and allow
  a bounded stale-on-outage response;
- expiring source-field coverage records that a successful exact lookup reported or did
  not report one requested field, allowing that same missing field to be skipped until
  its provider-specific expiry; and
- source observations plus selected field provenance preserve durable evidence for a
  canonical decision.

Coverage never becomes evidence. Provider errors do not create coverage, expired
coverage cannot suppress a lookup, and a later provider update remains discoverable.

Barcode providers go through `barcodeCandidateLookup.ts`: the normal package code comes
before padded GTIN forms, candidates are requested one at a time, and probing stops at
the first exact usable match, provider error or rate limit. Equivalent forms are never
requested in parallel, and a detail record is fetched only after an exact search match.
Identical in-flight requests share one call. Metrics count logical lookups separately
from actual calls and cache hits; a controlled benchmark above 2.5 calls per lookup
needs investigation before that source expands. Seed and audit scripts back off on
server errors, wait or stop on repeated 429 and 503 responses, and report partial
coverage instead of claiming a complete run.

### Current Cache Layers

Caching reduces repeated work but never promotes provider output into canonical data.
The active layers are:

| Layer                                | Current behavior                                                                                                                                                                                                                                   | Durability and boundary                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Shared catalog and imported datasets | Exact product and generic-food reads use Supabase before provider enrichment                                                                                                                                                                       | Durable canonical or licensed dataset data; this is the preferred read path                           |
| Provider request memory cache        | Keeps the 250 most recently used USDA and Open Food Facts request records in each running server process                                                                                                                                           | Process-local acceleration only; resets on a cold start                                               |
| `product_api_cache`                  | Stores keyed USDA and Open Food Facts payloads, status, expiry, and optional ETag; concurrent identical requests are coalesced in-process and by short shared request leases across app instances                                                  | Durable private licensed cache; never exposed by blendCalcAPI and never treated as canonical evidence |
| USDA request policy                  | Generic search: 12 hours; exact branded search and detail: 30 days; stale-on-provider-error: up to 30 additional days; searches are POST requests with their criteria in a JSON body                                                               | Persistent through `product_api_cache`                                                                |
| Open Food Facts request policy       | One stable-v2 provider-normalized exact read; field-specific response; 12 requests/minute shared ceiling; no inline retry; exact product: 7 days; product-not-found: 12 hours; stale-on-provider-error/budget exhaustion: up to 30 additional days | Persistent cache plus service-role-only shared lease and budget rows                                  |
| COLA Cloud request policy            | No response payload cache; requests use a transient no-op store until retention rights are reviewed                                                                                                                                                | No durable raw response storage; source-field coverage may still prevent unnecessary repeat lookups   |
| Source-field coverage                | Records whether a provider reported, omitted, could not apply, or could not find each requested exact-barcode field                                                                                                                                | Durable expiring lookup knowledge; suppresses known-unhelpful calls but is not provenance             |
| Server reference catalogs            | Nutrient, serving, product-source, food-safety, completeness, and application reference rows are cached with in-flight coalescing, generally for 10 minutes                                                                                        | Process-local DB-read acceleration; Supabase remains authoritative                                    |
| Product images                       | Reuses eligible `food_image_assets` rows and resolved placement metadata before requesting another image                                                                                                                                           | Durable licensed asset metadata; public image use still requires complete rights metadata             |
| Scheduled provider snapshots         | Revalidation stores normalized hashes, provider revisions, and immutable observations for changed existing catalog products                                                                                                                        | Durable evidence and change detection; unchanged responses do not create duplicate observations       |
| blendCalcAPI responses               | Successful reads include stable ETags and honor `If-None-Match`; authenticated reads remain private and only explicitly public, publication-ready routes may opt into shared caching                                                               | Private by default; shared/CDN caching is an explicit route decision                                  |

The provider request cache, source-field coverage, source observations, canonical catalog,
and blendCalcAPI publication gate are intentionally separate. A cache hit can save a
network request, but only licensed evidence selected through the canonical revision
workflow can become blendCalcAPI output.

A request replaces its own `product_api_cache` row, so rows for keys nobody requests
again would stay forever. A daily database job deletes rows that expired more than
30 days earlier, once no stale-on-provider-error fallback can use them.

`product_api_request_leases` prevents two app instances from sending the same expired
or missing cache request at once. `external_provider_request_budgets` atomically keeps
Open Food Facts at 12 reads per minute across instances, below the provider's documented
15-read ceiling. These service-role-only coordination rows contain provider/cache
identities and timing only. If coordination is unavailable, the Open Food Facts adapter
fails closed to stale cache, another provider, or manual completion instead of sending
an unbudgeted request. This policy does not change USDA or COLA Cloud behavior.

USDA searches send their criteria as a JSON body in a POST request. The GET search
intermittently answers HTTP 400 when its query string lists several data types, while
the POST search takes the same criteria reliably. A search only reads, so a failed one
is retried like a GET. Food details remain GET requests.

Each failed USDA, Open Food Facts or COLA Cloud attempt logs one server warning, such as
`usda search request failed: HTTP 429, Retry-After 48226 s, rate limit 10, 0 remaining.`
It names the provider, the request kind and what failed: the HTTP status with any
`Retry-After`, `X-RateLimit-Limit` and `X-RateLimit-Remaining` values, a timeout, a
network error code, or a response that is not valid JSON. It never includes the request
URL, the search text, the key or the error's own message, because provider URLs carry
the key and the query. The source counters still count the attempt as an API error.

Search completes its bounded database reads before deciding whether provider coverage
is insufficient. Exact provider results with reviewed canonical-storage rights are
retained asynchronously as immutable normalized observations; the existing catalog
policy still decides whether evidence can be promoted automatically or needs review.
COLA remains transient because its durable-retention decision is not approved.

Service-only cache health reports row count, expiry count, approximate relation size,
provider/request-kind distribution, and reviewed request budgets. Cleanup removes one
bounded expired batch at a time. Daily metrics distinguish fresh hits, misses,
stale-on-error fallbacks, coalesced requests, and real outbound requests without storing
queries, barcodes, or user identifiers.

Catalog intake also records privacy-safe field-level outcomes. Each exact provider
record is checked independently against DB-owned nutrient relationships before field
resolution. Shared identity, explicit source servings, and commonly reported nutrients
are compared without treating omitted data as zero. Material disagreement routes the
submission to current-label review while the existing canonical revision remains
available. Operational counts distinguish disagreement from a moderator-confirmed
label correction and never become a blanket provider trust score.

blendCalcAPI reads do not depend on optional analytics, provider traffic, or intake
processing. Source attribution remains legally required, but the server retains the
last complete attribution catalog for a bounded refresh interval and may reuse that
verified value during a transient database failure. With no verified attribution value,
the read fails closed rather than emitting incomplete legal metadata.

Exact USDA barcode lookup preserves its bounded detail read because the detail record
adds category and availability metadata omitted by search results. Shared caching and
request coalescing prevent repeated outbound detail calls. Stable UCUM unit codes and
bounded reviewed conversion factors are database reference data; seeding and runtime
reads do not depend on a remote unit-conversion service.

Ingredient search follows the same boundary. Exact normalized GTIN, USDA FDC, or
reviewed legacy-source identifiers may connect noncanonical search records. The search
read model then resolves names, categories, servings, preparation details, safety data,
and each canonical nutrient independently from field provenance; it never averages
values or joins records by title similarity. Every complete dataset attribution remains
attached to the merged result. If a shared-catalog product is present, its accepted
canonical revision remains untouched—transient provider data cannot enrich it without a
persisted observation and revision.

Catalog storage and blendCalcAPI publication are separate trust boundaries. Useful immutable
observations may be retained broadly, accepted fields may enter the canonical catalog,
and only canonical revisions satisfying the active DB-backed publication profile enter
blendCalcAPI v1. Publication fails closed on incomplete identity, nutrition, serving, provenance,
source policy, recency, or unresolved material conflicts. Withholding never deletes the
underlying evidence or revision history.

The separately operated blendCalcAPI Supabase project is a publication read model, not
a second catalog. The application project computes readiness and serializes only public,
redistributable projections into complete immutable generations. The target project
atomically activates a generation only after counts, hashes, and parity checks pass.
Private application, Auth, moderation, evidence, cache, and provider data never cross
that boundary. [Publication Database Isolation](blendCalcAPI/database-isolation.md)
owns synchronization, cutover, and rollback requirements.

The reusable `catalog_product_readiness` record makes that separation explicit. Shared
catalog state controls whether blendCalc can search and use a canonical product; blendCalcAPI v1
readiness independently controls whether that product may be redistributed publicly.
Operational gaps are normalized through `catalog_health_issue_occurrences` and stable
`app_issue_codes`, rather than reconstructed independently in each dashboard.
The privileged Profile summary projects that normalized model into one data-operations
action per distinct issue subject whose enabled code is owned by `data_operations`.
This prevents several gaps on one product, mapping, source, or dataset from inflating the
launcher badge while leaving the detailed issue rows available inside the workspace.
The product-readiness passport is the bounded per-product projection of that model for
privileged review and operations. It exposes status and coverage summaries while raw
evidence remains behind its existing server and database boundaries.
Before a privileged summary or focused catalog workspace returns records, the shared
server admission service invokes bounded database-owned catalog admission, rechecks
legacy submissions with the same current product comparator used at intake, and runs
only issue-code-authorized exact data repairs through the existing audited dry-run/apply
boundary. The subsequent read and every badge use the actionable views, so automatic
resolution, correction ownership, and human ambiguity cannot be counted differently.
Approved catalog-health repairs follow the same boundary. An AAL2 data operator first
runs a non-mutating exact-evidence check, then may apply only the candidates returned by
that current check. Immutable run and item records preserve what was considered and
what changed; unresolved evidence cannot be promoted by the repair path. Revision
repairs use a dedicated private handler behind the same public RPC: exact approved
submissions or source observations may restore a missing baseline, and an existing
valid structured revision summary may restore its queryable field-change rows. When
the immutable predecessor and successor snapshots both exist, their exact leaf-level
differences are also authoritative revision evidence: the database stores those
before/after rows, backfills historical gaps, and rejects identical successor snapshots.
Best-effort inference from provider data or a current canonical record remains
prohibited.
Canonical product images follow the same evidence-first rule without creating routine
review work. The database selects one exact licensed or moderator-approved front image
only when no eligible canonical image exists, keeps later alternatives as candidates,
and automatically promotes a replacement only after the selected image becomes
ineligible. App hydration prefers that durable selection; API hydration excludes
alternate and barcode-only images.

Nutrient mapping follows the same automation-first boundary. Exact reviewed provider
identifiers and source keys remain active without human review. Name or observation
similarity may create a disabled candidate, but only a focused AAL2 data-operations
decision can promote it. The database limits the selector to nutrients with an exact
unit match or reviewed source-specific conversion and records approval or exclusion as
immutable private evidence. Resolved and rejected mappings leave the operational queue;
historical nutrient facts are never silently rewritten by the decision.

blendCalcAPI v1 database readers are server-service-role-only. Browser sessions reach catalog
data through the versioned HTTP routes, whose serializers rebuild explicit public
objects and reject undeclared fields. Private foods, user-list state, pending review
records, identities, evidence paths, secrets, package-instance data, arbitrary revision
JSON, and unrelated same-barcode image assets cannot bypass that boundary.

The provider capability map, legal policy, and catalog merge behavior are maintained in
the [`source data inventory`](api-structures/source-data-inventory.md),
[`licensing ledger`](data-source-licensing.md), and
[`shared product catalog`](shared-product-catalog.md), respectively.

### Scheduled Revalidation And Official Safety Notices

External data maintenance is asynchronous. An hourly Supabase Cron request invokes the
secret-authenticated `catalog-monitor` Edge Function, which claims small due batches
from Supabase rather than scanning the catalog or calling providers during a user read.
The monitor is disabled by default until its deployment and secrets are verified.
During the additive rollout, current application readers recognize only the exact
missing-table, missing-column, or missing-function errors introduced by this migration.
They omit optional delight copy and recall data, preserve the existing food-symbol
catalog, and leave monitoring paused until the expanded schema is present. Permission
errors and unrelated database failures still fail closed. This keeps every established
view usable before, during, and after migration delivery without disguising access or
integrity failures.

Product revalidation follows this sequence:

1. The database prioritizes recently used products and queues only exact known Open
   Food Facts or USDA source identities.
2. Open Food Facts revision/update metadata is checked before a full payload. USDA
   re-fetches only the known FDC id under the configured request budget.
3. The provider response is normalized and hashed. Unchanged records are rescheduled
   without creating duplicate evidence.
4. A changed response creates an immutable source observation and normalized snapshot.
   Material identity, serving, nutrient, ingredient, allergen, image, or ABV differences
   become a review candidate; the active catalog product is not overwritten.
5. An accepted correction still uses the ordinary catalog revision workflow. A monitor
   review cannot claim acceptance without linking the approved revision it produced.

Each run then checks up to two due source terms, license, standard, or format documents
in a phase that cannot fail the product or recall work. A changed document stores its
normalized text as immutable evidence and becomes data-operations work; it never
changes a source policy by itself, because only a reviewed migration records a policy
decision.

Provider changes, product conflicts, and confirmed warning reports keep immutable
correction-origin rows separate from mutable queue status. The database links an origin
to a real evidence-backed correction by exact product, base revision, and overlapping
changed fields. One approval transaction records the resulting immutable revision and
resolves every linked origin; an unsuccessful correction releases the origin rather
than discarding it. This preserves automatic intake while preventing monitoring or a
moderation decision from fabricating canonical product changes.

Official FDA recall announcements and enforcement records share one FDA-owned cursor
with independent bounded offsets; USDA FSIS uses its own cursor, retry, and history.
Announcements come from FDA's food safety recall RSS feed and the summary on each
recall page it links, because FDA's recall table refuses hosted servers. An unchanged
feed is skipped with conditional requests. A recall page that cannot be read is
retried in the next full sweep, and a batch in which no page can be read records the
announcement source as failed. An unavailable safety source does not stop the other
source or product revalidation.
Because FDA.gov and FSIS can deny Supabase Edge network traffic while remaining
available to the deployed app server, the FDA recall feed, FDA recall pages, and the
fixed FSIS recall dataset may use the
fixed-origin, secret-authenticated `/api/internal/food-safety/fda-recall-source` relay.
The relay accepts no arbitrary upstream host, caps response size, preserves conditional
request metadata, passes on the official source's status when it refuses, and remains
unavailable to browsers and unauthenticated callers.
The database matches exact normalized GTINs automatically, sends strong brand/product/
package identity matches to moderation, and ignores weak title-only similarity. Exact
and confirmed active matches are hydrated onto catalog-backed foods, enqueue owner-only
notification records, and tell the user when package, lot, or use-by details still need
checking. Closed official records supersede visible matches without deleting evidence.

The safety surface is an official-data aid, not proof that an unmatched package is safe
and not medical advice. Public responses expose only current normalized notice fields,
source attribution, and the official link; raw provider payloads, match evidence,
moderator identity, and user notification state stay private.

## Transactional Email

Supabase Auth owns account confirmation, recovery, invitation, email-change,
reauthentication, and Auth security notifications through custom SMTP. The tracked
`supabase/templates/` catalog is the shared local and hosted content source; hosted
configuration is changed only through the guarded Auth configuration operation.

Application-owned moderation and operational messages cross one server-only Resend
transport in `src/lib/server/email/`. Callers provide an idempotency key, HTML and
plain-text bodies, and purpose-specific recipients; the transport owns provider
authentication, timeout/retry behavior, response parsing, and verified sender-domain
enforcement. Browser code never receives provider credentials. Transactional delivery
uses `noreply.blendcalc.food`.

Promotional email has a separate reviewed boundary. Supabase owns the normalized topic
catalog, effective account choices, consent-copy version, and append-only preference
history; missing choices are off. Account email remains in Auth and is resolved only by
trusted server work when an explicitly subscribed recipient is prepared for delivery.
Resend Contacts and public Topics are a delivery projection, not the consent authority,
and every Resend Topic must use its provider `opt_out` default so contacts do not receive
that topic until explicitly subscribed. Resend Broadcasts own the signed no-login
preference/unsubscribe page and suppression behavior. Provider changes must reconcile
back to Supabase before any campaign audience is used.

Promotional content uses `hello@updates.blendcalc.food`, replies to
`support@blendcalc.food`, and never crosses the transactional transport. The
source-controlled MVP-testing and public-launch announcement variants remain draft-only:
there is no campaign creation, scheduling, or sending endpoint. Local preview routes
under `/email-preview/` render only on a development server or localhost. Before the
first campaign, Engineering must verify the sending subdomain, configure three public
provider Topics, add the business postal address, configure and verify contact-update
reconciliation, synchronize only explicitly subscribed accounts, and review the exact
recipient list.

## Advertising Boundary

The server advertising owner is `server/advertising/advertising.server.ts`.
`read_current_user_advertising_access` derives identity from verified Auth and reads
`user_ad_free_access`: a current, unrevoked, finite grant means ad-free; an absent or
expired grant means ad-supported. Failed, malformed or missing-schema reads mean
unknown and suppress advertising. Only trusted service work can grant or revoke access.
Checkout and payment-event processing are separate from this access/read boundary.
The schema map owns the table and grants.

The root layout loads bounded eligibility for ordinary signed-in accounts only when
advertising is configured. `/api/advertising/access` independently verifies identity,
returns only eligibility with `private, no-store`, and is checked again before loading
the SDK and before a display request. Anonymous and privileged sessions receive no
placements. Browser storage, checkout return URLs and client metadata never grant
membership. The expansion migration can ship before this reader; a missing RPC fails
closed without preventing the ordinary app from loading.

`advertisingSession.svelte.ts` owns one document's account, visibility, editing,
consent and disposable usage state. `AppAdvertising` renders through the existing
Ingredients, Mix and Saved scroll owners. The UI contract lives in
[App shell](ui-functionality/app-shell-and-authentication.md#advertising-design-foundation).

Usage contains only a version, completed-action count, start time and last eligible
break-attempt time. Existing successful list/recipe mutation events increment it;
there is no clickstream, food payload or health information. Persistence uses the
existing account-scoped storage boundary. Restoring usage never grants consent or paid
status. Frequency caps count attempts conservatively, including unfilled inventory;
Google's filled status is not recorded as a billable impression or revenue metric.
No timer refreshes an ad. Account changes invalidate pending callbacks and requests.

### Browser Advertising Refusal And Certified Consent

`advertisingPrivacy.ts` owns the browser-wide refusal preference under
`blendcalc-advertising-block-v1`. Malformed/unreadable storage and supported Global
Privacy Control block advertising. Missing refusal or `allow-consent-request` only
permits consent collection; neither grants consent. Writes notify the current document,
while storage events update other tabs. A failed write remains blocked for that visit.
There are no identifiers, timestamps, ingredients or dietary values in this preference.

`googleAdvertisingConsent.ts` consumes Google's certified Privacy & messaging APIs.
API readiness alone is insufficient: purpose status, initial regional status and
revocation observers must all be available. Denied, unknown and unconfigured purposes,
or an applicable US opt-out, prevent display requests. A later framework change pauses
advertising for the remaining document rather than reusing the initial regional status.
The privacy page offers Google's supported consent-review entrypoint when available.
AdSense owns its default US Do Not Sell or Share link on applicable pages; the app
does not hide it or call the custom US-link APIs that Google supports only in Ad Manager.
Opening app consent review pauses delivery; a later framework change also pauses the
document, and the app must be reloaded after a changed decision. The browser refusal
remains independently available. See the [Google API contract](https://developers.google.com/funding-choices/fc-api-docs)
and [AdSense US message structure](https://support.google.com/adsense/answer/10961479?hl=en).

`googleAdDelivery.ts` loads one SDK per document using DOM listeners, carries the
existing CSP nonce, bounds loading, requests each connected slot once, and discards
unfilled inventory. It receives only public publisher/unit identifiers, never account,
food, recipe or health targeting fields. This is trusted third-party code; actual
provider processing, consent disclosures and live behavior require review before
activation. Google Auto ads remain off; no custom vignette, automatic creative refresh,
Offerwall, payment grant or ad-block recovery system is introduced.

Local, Rehearsal and staging runtimes cannot enable Google delivery. TEST renders clearly
labeled network-free previews, with real server eligibility and refusal guards.
Production requires explicit configuration and separate activation approval; see
[Environment Configuration](environment.md). The stricter CSP retains nonce-based script
trust and blocks unreviewed origins. Source tests and synthetic delivery tests do not
certify real Google serving, account approval or legal compliance. Privacy notice copy
lives with `PrivacyNotice` and must reflect actual approved processing before publication.

## Operational Analytics

Vercel Web Analytics owns anonymous page-view collection and the explicitly registered
`auth_login_success`, `auth_logout_success`, and `page_reload` events. Application code
sends only the stable event name; it does not attach email addresses, user ids, product
identifiers, search terms, or free-form properties. Analytics and Speed Insights strip
query strings and URL hashes before sending page URLs. The root layout loads both
optional SDKs through their SvelteKit 3 `/sveltekit-next` integrations asynchronously
only after mounting on an approved production hostname;
SSR, development and other hosts do not load them. App-owned timing listeners start
synchronously, queue at most 32 coarse events while loading, and release listeners,
observers and queued events on unmount. A rejected or late SDK load cannot block app
startup or initialize reporting after disposal. Provider-owned route subscriptions
remain within the pinned SDK integration; no polling or automatic retry is added.

The authenticated Ingredients layout server-renders only the requested Fridge or
Shopping List page, the opposite list count, route-target food, and current food-safety
annotation needed for first paint. The inactive list page, custom foods, complete list
identity index, and provenance controls load after first paint or immediately when an
overlay needs them. Deferred custom foods still cross an authenticated server boundary
and receive the current user food-safety policy before reaching the browser; deferral
never permits unchecked safety data.

Authenticated Ingredients responses expose coarse `Server-Timing` phases for verified
authentication, root profile data, root reference catalogs, ingredient data, and total
server time. Names are fixed and values are durations only; no user, product, query, or
route identifiers enter the header. Browser diagnostics likewise emit only a fixed
phase, coarse duration bucket, and coarse route group on approved production hosts.

A protected production cron route queries Vercel's aggregate API each day for the
previous three completed UTC days. It atomically replaces that bounded range in
`app_interaction_daily_metrics`, allowing delayed Vercel processing to settle without
collecting raw clickstream data. The sync stores totals, anonymous daily visitor counts,
and framework route patterns—not request paths or Vercel visitor hashes. Raw Vercel
Drains are intentionally not used.

Production configuration requires `VERCEL_ANALYTICS_ACCESS_TOKEN`, the Vercel-provided
`VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` for team-owned projects, and `CRON_SECRET`.
`VERCEL_ANALYTICS_SYNC_LOOKBACK_DAYS` may be set from 1 through 31 and defaults to 3.
Vercel plan support is required for custom-event collection; page-view aggregation
remains independently useful when custom events are unavailable.

## Serving Provenance And Conversion

Serving labels, gram weights, milliliter volumes, count/package measures, and conversion
lineage cross the provider boundary as one typed record. Source adapters require an
explicit recognized unit and preserve whether a measure came from a package label, a
source household measure, a direct reported weight or volume, or unknown evidence.
Manual values are explicitly user-entered. Bare provider quantities never inherit the
interactive form's default gram unit.

The database unit catalog decides which labels are units, so every server adapter loads
it before mapping a provider record. A national-dataset or USDA portion receives a
catalog unit only when its label is nothing but an amount and a weight or volume unit,
such as `140 g`, `100 ml` or `1 cup`. Any other portion the source names, such as
`1 medium`, `100 ml slices` or `50 berries`, is one complete reported serving: it keeps
its label and gram weight and carries no amount or unit, so it never becomes a number of
generic `item` units. A USDA portion's name keeps every part the record reports, because
its gram weight is for that many: an SR Legacy amount and modifier read `50 berries` or
`2 tbsp`, and a Foundation unit joins them as `1 banana, peeled`. A USDA survey food's
`Quantity not specified` (portion code 90000) is an assumed weight rather than a
portion, so the adapter drops it. A count unit comes only from a package label that
states a count, and a count is converted to grams only through the weight that same
serving reports.
National datasets do not mark a usual portion, so the dataset adapter marks one primary
portion per food: one medium item, then the first single named item, then the first
plain volume measure, then the first reported portion.

Before a provider serving reaches application storage or a client response, the server
canonicalizes only reviewed unit vocabulary to the application's English display units
(for example, USDA `ONZ` and Spanish `onza` become `oz`). This is a bounded unit map,
not free-text machine translation: unknown descriptive text remains unchanged, and
user-authored serving labels are never rewritten. Immutable provider observations and
private raw payload evidence retain the source's original text.

Normalized `food_servings` rows retain the canonical display label, source measure metadata,
serving origin, gram-weight method, and measured calculation basis.
`food_nutrient_measurements` retains nutrients on the exact mass, volume, or
source-serving basis. Nutrition presents that information in Product details. Mix may
convert within the same dimension and may cross dimensions only when the food has a
source-reported or user-reported measured pair. Food names, categories, provider
identity, serving form, and water-like defaults never supply density or item weight.
Packaged-food reads default to the primary reported serving. The backward-compatible
per-100g projection is secondary and is derived from that native value only when exact
mass evidence exists; its derived status, method, source, and uncertainty remain
queryable alongside the untouched native measurement.

## Nutrient Values And Uncertainty

Normalized nutrient math and source-review evidence are separate contracts. Accepted
numeric values live in `food_nutrients` and `foodNutrients`; each retains whether the
value was reported, explicitly reported as zero, or derived. Source-reported standard
error, source nutrient identifiers, mapping status/method, review reference, and exact
derivation method travel with the value but never modify its amount.

Generic source facts that cannot enter math—trace, present but unquantified, missing,
invalid, excluded, or unmapped rows—remain in `nutrientSourceReview`. They are not
coerced to zero and are not discarded. Ordinary nutrition details translate only
bounded useful summaries into the closed Data quality disclosure. The public API omits
internal mapping review references; moderator-only provenance reads receive the exact
normalized rows and complete source review trail.

Nutrition-detail routes may attach fresh canonical catalog metadata to the hydrated food
read model for the closed Food passport. That route-only metadata includes accepted
record creation, last verification, latest revision, and label-observation dates. It is
read from normalized catalog tables, is not copied into user list snapshots or browser
storage, and remains absent for private or generic foods when the concepts do not apply.

## Server-Owned Compatibility Policy

Compatibility rules and ingredient/taxonomy match patterns remain behind the server
boundary. Server coordinators evaluate versioned DB policy and canonical/source facts
against the signed-in user's preferences, then return bounded disclosures, warnings,
coverage, and stable issue codes. Browser components render those results and friendly
messages; they do not infer safety from product text or execute policy patterns.

The server selects the sole active policy version, then reads extraction and conflict
rows explicitly bound to that version. Database active-only views preserve stable names
for trigger and RPC execution without allowing draft or retired rules into runtime
evaluation. Policy activation is one service-only database transaction that snapshots
and hashes the complete bundle, changes the active version, refreshes all compatibility
facts, and rebuilds preference options. Application code never combines rows from
different policy versions or performs an independent partial activation.

Raw account preference wording remains in `user_food_preferences`. A database trigger
projects it into server-owned `user_compatibility_rules`, where every value is either
linked to one exact reviewed tag/term/alias mapping for the active policy or marked
unresolved. Application warning logic consumes only resolved canonical tags; browser
code receives bounded resolution status and never performs synonym or fuzzy matching.

The schema map owns compatibility tables and version relationships. The catalog
document owns product fact extraction, evidence meaning, and moderation lifecycle. This
document owns only the server/client boundary.

Reported ingredient lists and trees are normalized by database triggers into ordered,
source-linked relational evidence. That projection preserves provider wording and
structure but does not guess missing percentages, split raw statements, or create
canonical taxonomy automatically. Reviewed ingredient terms, derivative relationships,
processing states, jurisdiction rules, and compatibility inheritance remain
server-owned policy; clients receive only bounded explanations and disclosures.
The server also builds the ingredient presentation contract used by nutrition details:
nested paths, explicitly reported percentage labels, additives, source analysis,
coverage, and exact warning evidence. Browser components render that bounded contract
and never reinterpret source percentages, infer ingredient classifications, or rebuild
the policy evidence behind a warning.
The server policy loader also resolves reviewed language-tagged aliases and immutable
regional exemption conditions for one active version. Structured ingredient and
explicit allergen/trace fields may create canonical facts only through those reviewed
rows. Unsupported declared languages make policy coverage incomplete; ordinary client
code never translates, fuzzily matches, or supplies a synonym fallback.

Food identity also fails closed. A provider adapter translates only its own reviewed
record vocabulary into `packaged` or `generic`; private manual entries use
`private-custom`. The source-neutral resolver may recognize concrete package evidence
such as an exact GTIN or brand, but it never interprets provider datatype strings.
Records without explicit identity remain `unknown`, receive no generic or packaged
nutrition-completeness profile, and cannot be reported as fully checked by
identity-dependent food-safety policy.

Package precautionary statements use the same evidence-first boundary. Source adapters
preserve exact wording and classify only the statement form (`may contain`, shared
equipment, shared facility, or another precautionary form). Database projections attach
the statement to its observation and revision; policy facts attach the reviewed match
rule. Clients may present friendly headings, but they do not rewrite the source
statement, infer risk severity from the wording, or promote ingredient hypotheses into
package declarations.

When an explicit English declaration appears inside an ingredient-text field, the
source adapter stores the bounded parser result as derived ingredient analysis. That
analysis identifies its parser method, source field, exact wording, statement type,
language, language support state, and extraction outcome. It does not populate the
provider-reported allergen or trace arrays. Known unreviewed declaration languages are
skipped; missing language metadata remains unknown and prevents a packaged food from
being described as fully checked.

When a provider supplies both a flat trace array and exact precautionary wording for
the same allergen, the exact statement-linked fact is canonical. Extraction removes
the duplicate flat trace fact while preserving the lossless statement, source field,
observation, revision, and immutable policy link. Internal predecessor implementations
live outside the public schema so database helpers do not silently expand the Data API.

## Module Boundaries

- `src/lib/server/http/externalRequest.server.ts`: the one outbound request boundary.
  Every request has a finite timeout. Only `GET`, `HEAD`, a request its caller marks
  safe to repeat (such as a `POST` that only reads) or a write carrying an idempotency
  key retries, a bounded number of times, honoring `Retry-After`; an interactive request
  never waits out a long rate-limit window.
- `src/lib/server/runtime/backgroundTask.server.ts`: hands noncritical metrics and cache
  writes to the platform's `waitUntil` so they do not extend the response, with an
  awaited fallback where the runtime lacks it.
- `src/lib/server/ocr/createOwnedTesseractWorker.server.ts`: owns the server and
  image-backfill OCR engine lifetime. Tesseract runs inside a terminable host thread
  so language/startup failures cannot throw into the application or leave an
  inaccessible engine behind. Startup and each serial operation have a 30-second
  deadline; termination releases pending work and nested threads. Nutrition jobs
  retain their serial queue and 20-second warm reuse window. Engine chatter stays
  private; callers retain their existing safe failure and manual-entry fallback.
- `src/lib/server/products/automaticFoodImagePlacement.server.ts`: chooses a photo's
  automatic placement. It asks the hosted model first, within the shared daily ceiling,
  and only a caller that allows it falls back to server text recognition. A model
  failure returns no placement, so a submission never fails because its photo could
  not be placed; placing a stored photo catches every failure and leaves the photo as
  it was.
- `src/lib/server/ocr/productImageModelReader.server.ts`: the one hosted-model request
  for photo placement. It re-encodes the photo to a bounded JPEG, sends it with the
  product name and brand only, and takes a second look at a turned photo; an incomplete
  or untrusted answer is discarded.
- `src/lib/server/products/catalogImagePlacementPass.server.ts`: the daily catalog pass
  behind `/api/internal/food-images/placement`, bounded by photo count, concurrency, a
  start deadline and a time limit that stops photos still running inside the route's
  five minutes.
- `src/lib/server/products/packagePhotoReadingPass.server.ts`: the nightly pass behind
  `/api/internal/food-images/readings`. For products people have looked up (active
  catalog products and products whose Open Food Facts front photo the app keeps) it
  reads the front, nutrition-label and ingredients photos with
  `src/lib/server/ocr/packagePhotoModelReader.server.ts` and stores the facts in
  `package_photo_readings` through `packagePhotoReadings.server.ts`. A photo is read
  again only when its address or the reader version changes. It is bounded by the
  shared daily ceiling, one Open Food Facts lookup at a time with a 10-second wait after
  each one that needed a request, concurrency, a start deadline and a time limit.
  Nothing is read during a scan: the barcode route only adds the stored facts of a
  provider product to its answer, and the scan card offers them for the person to fill
  in (see `docs/development/ui-functionality/ingredients.md`).
- `src/lib/server/products/packagePhotoReadingConflicts.server.ts`: compares a catalog
  product's nutrition reading with its stored nutrients after allowing for label
  rounding (`src/lib/utils/products/packagePhotoNutrientComparison.ts`) and opens a
  moderator conflict for each clear disagreement. It never changes catalog values and
  never closes a conflict.
- `src/routes/**/+page.server.ts`: route authentication handoff and thin load wiring.
- `src/lib/server/moderation`: shared moderator role enforcement and bounded privileged
  read repositories. Catalog health uses the caller's authenticated client so the RPC
  must pass its independent role check; browser code never scans operational tables.
- `src/lib/server/user-data`: page-level server coordination.
- `src/lib/server/user-data/foodListPlacement.server.ts`: exact-source enrichment before
  authoritative Fridge or Shopping List placement.
- `src/lib/server/user-data/listHydration.server.ts`: saved-list reads. A row linked to
  an active catalog product takes that product's nutrient and serving rows and its
  serving and density figures, so cards, Nutrition details and Mix use the numbers the
  product's trust describes; an unlinked row keeps its own.
- `src/lib/utils/food/records/exactSourceListEnrichment.ts`: evidence-aware list
  snapshot resolution. Exact identity permits field comparison, not whole-record
  replacement. Missing fields may be filled, while populated fields change only for
  stronger accepted evidence after review state, confidence, completeness, and
  observation time are compared. Private foods and user-label fields remain owned by
  the user, and every accepted change stores its field, source, and selection reason in
  the saved snapshot.
- `rename_user_food_list_item`: treats a private custom food name as owner-authored
  canonical data and updates its custom-food record plus active list snapshot atomically.
  For catalog-backed, verified, or external-source food, the same action remains a
  personal list alias and preserves the source-owned canonical description.
- `src/lib/server/food-safety`: cached DB policy loading, compatibility evaluation,
  allergen disclosure normalization, and personalized warning annotation.
- `src/lib/utils/storage/supabase`: browser-safe identity reads and authoritative RPC
  adapters that do not evaluate canonical food-safety data.
- `src/lib/utils/storage/client`: browser event coordination and temporary UI state.
- `src/routes/api`: authenticated server boundaries for user-triggered writes and
  browser pagination/search reads that require server-owned policy evaluation.
- `supabase/migrations`: constraints, policies, triggers, and authoritative write
  functions.

## Adding Durable Data

Before adding a new durable feature:

1. Design the normalized schema, indexes, constraints, and RLS.
2. Add one authoritative write path that derives the user from the session.
3. Add a focused server repository that accepts an explicit server context.
4. Load initial route data on the server.
5. Keep only temporary drafts or device preferences in browser storage.
6. Test success, conflicts, missing data, permission boundaries, and database failure.
