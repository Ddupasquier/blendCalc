# blendCalcAPI

This directory documents the app-owned, versioned HTTP contract for approved canonical
catalog data. External provider payloads remain separately documented under
[`docs/development/api-structures`](../api-structures/README.md); they are not blendCalcAPI contracts.

`blendCalcAPI` is the canonical product name for blendCalc's app-owned food-data API.
Use `blendCalcAPI v1` when referring to the current contract, `internal blendCalcAPI v1`
for its current access state, and `public blendCalcAPI` for the planned public service.
Technical identifiers such as `/api/v1`, `BlendCalcAPIV1*`, database object names, and response
fields retain their stable versioned names.

## Quick Navigation

| Need                                | Sections                                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Understand API access and stability | [blendCalcAPI v1 Status](#blendcalcapi-v1-status), [Versioning](#versioning), and [Privacy And Rights](#privacy-and-rights) |
| Inspect available reads             | [Read Endpoints](#read-endpoints)                                                                                           |
| Read sample responses               | [Response Examples](#response-examples)                                                                                     |
| Review response budgets             | [Response Targets](#response-targets)                                                                                       |
| Understand publication rules        | [What Can Be Published](#what-can-be-published) and [Corrections And Rapid Removal](#corrections-and-rapid-removal)         |
| Understand future intake ownership  | [Shared Intake And Moderation](#shared-intake-and-moderation)                                                               |
| Understand database isolation       | [Publication Database Isolation](database-isolation.md)                                                                     |
| Inspect upstream provider samples   | [External API Structure References](../api-structures/README.md)                                                            |
| Review app-only intake observations | [App-Only Intake Contract](#app-only-intake-contract)                                                                       |

## blendCalcAPI v1 Status

| Property               | Current value                                                   |
| ---------------------- | --------------------------------------------------------------- |
| Status                 | Internal, read-only preview                                     |
| Access                 | Existing authenticated blendCalc Supabase session               |
| Base path              | `/api/v1`                                                       |
| Response version       | `1.0`                                                           |
| OpenAPI version        | `1.0.0`                                                         |
| Live provider requests | None; reads use stored canonical data only                      |
| Public API keys        | Credential lifecycle implemented; route access remains disabled |
| Public release         | Blocked pending the reviewed release process                    |

The executable contract is split between:

- [`static/api/v1/openapi.json`](../../../static/api/v1/openapi.json) for routes, schemas,
  status metadata, and authentication;
- `src/lib/blendCalcAPI/v1/blendCalcAPITypes.ts` for application-owned response types;
- versioned SvelteKit routes under `src/routes/api/v1/`;
- response serializers under `src/lib/server/blendCalcAPI/v1/`.

Open the OpenAPI document at `/api/v1/openapi.json`. To inspect raw API JSON in a
browser, sign in to blendCalc first and then open one of the endpoints below in the same
browser session. Public bearer keys and anonymous catalog access through `/api/v1`
remain disabled. The app's bounded guest-calculator search is a separate app surface.

Authenticated app submitters can read their own bounded intake state from
`GET /api/intake/v1/submissions/{submissionId}`. This operational route is outside the
public, read-only `/api/v1` catalog contract. It reports only the opaque submission ID,
the normalized `pending`, `accepted`, or `declined` state, and submission/update
timestamps. It never returns product payloads, evidence, validation reports, reviewer
identity, or review notes. An API key cannot replace the submitter's app session, and a
missing submission and another user's submission both return the same not-found result.

The application database remains the canonical source of truth. The separate
blendCalcAPI Supabase project is an isolated publication read model and receives only
complete, redistributable API snapshots. See
[Publication Database Isolation](database-isolation.md) for ownership, synchronization,
cutover, and rollback rules.

### Inspect The Published Catalog In Supabase

Open **Table Editor → Views → `blendcalc_api_v1_published_products`** to see every
canonical product currently exposed by blendCalcAPI v1. The view includes the product's
identity, catalog lineage, current revision, verification dates, publication profile,
quality dimensions, and exact API detail path. It is service-only and does not let app
clients bypass the versioned HTTP contract.

`shared_product_submissions` is community intake and review history. It is not the list
of products accepted for API publication. Accepted canonical records live in
`shared_products`; the published-products view contains only the subset that currently
passes `blendcalc_api_v1_product_readiness`.
Private user foods and their evidence never enter this intake automatically. Complete,
unchanged exact-source data may default to intake only when every represented source is
approved for canonical storage and the user leaves sharing enabled. User-entered
values, edits, corrections, and photos require an explicit community-share action
before the moderation and publication gates can consider that data.

The server can issue, expire, revoke, and atomically rotate high-entropy API keys while
storing only hashes and short display prefixes. This credential foundation does not by
itself expose any endpoint: keyed route access remains disabled until the reviewed
scope and public-access policies are implemented and enabled.

## Access Scopes

The database owns reviewed least-privilege scopes for the planned keyed API. Defining
these scopes does not enable public keys or anonymous access.

| Scope               | Planned responsibility                                                   |
| ------------------- | ------------------------------------------------------------------------ |
| `catalog.read`      | Read bounded publication-ready catalog responses                         |
| `intake.write`      | Submit bounded observations through existing catalog intake              |
| `corrections.write` | Submit evidence-backed corrections without changing canonical data       |
| `moderation.read`   | Read private moderation work                                             |
| `moderation.write`  | Resolve moderation work and implicitly read the related queue            |
| `administration`    | Manage approved API access resources and explicitly includes every scope |

Scopes grant only their named responsibility. Catalog reads do not grant intake,
intake does not grant corrections, and neither ordinary write scope grants moderation.
Unknown scope values fail closed. Route enforcement will be enabled only through the
deliberate public-release process after API keys and terms are approved.

## App-Only Intake Contract

The versioned app-only intake payload is owned by
`src/lib/blendCalcAPI/intake/v1/blendCalcAPIIntakeTypes.ts`. It describes one current
package-label observation; it does not create an accepted product, select canonical
values, approve evidence, or publish anything through blendCalcAPI. Intake transport,
idempotency, persistence, moderation, and status routes remain separate implementation
responsibilities.

Every payload carries `intakeVersion: "1.0"`, its observation time, its catalog-share or
catalog-correction purpose, declared image evidence, and all nine source-neutral
observation sections:

1. product identity;
2. current label-revision context;
3. exact source servings;
4. numeric or qualitative nutrient observations;
5. ingredient statements and optional structure;
6. allergen and precautionary statements;
7. submitted category labels and optional validated app category selections;
8. GTIN and other source identifiers; and
9. image-evidence roles and intended use.

`reported`, `checked-none`, and `not-observed` remain distinct. An absent nutrient is
unknown, while an explicit label zero uses `reported-zero`. A count serving such as
`1 cookie` is valid without grams or milliliters and cannot produce per-100g math until
separate exact conversion evidence exists. Weight, volume, count, and package servings
retain their native basis rather than being converted by name.

Evidence descriptors contain a client-local reference, role, media type, byte count,
SHA-256 digest, and optional capture time. Observation fields reference those IDs; they
never contain Storage paths, private account identity, moderation decisions, or raw
image bytes. The trusted server derives the actor, verifies uploads and identifiers,
applies bounded validation, and creates immutable intake/moderation records. Canonical
selection and API publication continue to happen only after evidence review and the
existing readiness gates.

## Shared Intake And Moderation

Accepted app intake enters the existing catalog observation, submission, and moderation
pipeline through `submitCatalogIntake`. Account and consented guest calculator
product-submission routes share this boundary. It owns
unclaimed evidence cleanup and delegates validation, source comparison, duplicate
detection, revision classification, submission persistence, automated approval, and
moderator review to the established catalog services.

Intake does not write a second API-specific product or submission store. Canonical
products remain in `shared_products`, review work remains in
`shared_product_submissions`, and accepted source observations retain their existing
field-level provenance. The public v1 API remains read-only; this shared server boundary
does not expose a write endpoint or enable public API keys.

Current intake writes acquire an actor-scoped idempotency key and a server-computed
SHA-256 fingerprint before evidence upload or catalog mutation. The first request
acquires the key; concurrent retries remain in progress, changed payloads conflict, and
completed requests replay the original safe response. Processing keys are never stolen
after an arbitrary timeout, so an ambiguous worker failure cannot duplicate submissions,
revisions, observations, or images.

The current browser client retains a single uncertain upload in memory for explicit
retry. Deployed legacy clients without a key receive a unique server key; existing
account RPC signatures remain compatible. Guest keys use a separate exclusive actor FK
and service-only RPCs, with no anonymous table access.

Future app-only intake persists each proposed field separately in
`shared_product_submission_field_evidence`. Every retained proposal keeps its exact
source value, nullable source unit and basis, matching source-observation record,
observation time, bounded unreviewed confidence, and private evidence identifiers.
Missing unit or basis never implies a conversion, and intake cannot label a proposal as
canonically verified. These rows are private moderation evidence; approval still
selects canonical lineage through `shared_product_field_provenance`.

App-only intake validates normalized product and brand identity before moderation can
accept proposed fields. The submitted identity is checked against the active canonical
record and every exact-barcode source record independently. Ordinary submissions fail
closed when canonical identity conflicts or every exact source is unrelated; mixed
source evidence, brand conflicts, unknown products, and explicit corrections require
complete package-evidence review. Exact identity never verifies unrelated fields.

## App-Only Intake

The blendCalc app submits product observations through
`POST /api/intake/v1/product-observations`. The trusted server derives an existing
verified Supabase app session or an opaque guest calculator actor. Guests must explicitly
consent to product review and receive the same qualification, evidence, licensing and
moderation checks; no fake account or permanent guest recipe is created. Guest writes
do not grant submission-status reads, which still require the owning account session.
API keys do not authorize this route, and `/api/v1` remains read-only.

The versioned app route reuses the existing catalog submission, evidence, deduplication,
and moderation pipeline; it never writes directly to the canonical catalog. The former
`POST /api/products/submissions` app route remains a compatibility alias while deployed
clients move to the versioned path. Intake versioning is independent from public read
API versioning, and enabling third-party writes requires a separate reviewed release.

## Read Endpoints

| Method and path                            | Returns                                                              |
| ------------------------------------------ | -------------------------------------------------------------------- |
| `GET /api/v1/products/{barcode}`           | One publication-ready canonical product identified by exact GTIN     |
| `GET /api/v1/products/{barcode}/revisions` | Bounded approved revision metadata and evidence-backed field changes |
| `GET /api/v1/foods/search?q={query}`       | Bounded, paginated publication-ready catalog search results          |
| `GET /api/v1/categories`                   | Bounded, paginated enabled canonical categories                      |

All successful responses use the same envelope:

```json
{
  "apiVersion": "1.0",
  "data": {}
}
```

Paginated responses add `meta.pagination`. Errors use the documented safe error envelope
and never expose raw database, provider, moderation, or server exception text. Every
response includes `x-blendcalc-api-version`; successful reads include a stable ETag,
honor `If-None-Match`, use private short-lived caching by default, and return errors with
`no-store`. Shared/CDN caching requires an explicit public route decision and is never
inferred from a successful authenticated response.

### Pagination

| Read              | Default limit | Maximum limit | Maximum offset |
| ----------------- | ------------: | ------------: | -------------: |
| Product search    |            15 |            50 |          1,000 |
| Categories        |            50 |           100 |          1,000 |
| Product revisions |            25 |           100 |          1,000 |

`limit` and `offset` must be whole numbers inside those bounds. Every paginated response
returns the applied limit and offset, total result count, whether another page exists,
and the next offset. Search results, categories, and revisions each use deterministic
database ordering with a unique final key, so following `nextOffset` visits the bounded
result set once without page overlap.

Route tests validate every status against the exact OpenAPI schema. Undeclared response
fields are rejected rather than silently entering blendCalcAPI v1.

### Nutrient Basis And Provenance

Product nutrients remain normalized to `amountPer100g` for stable API comparisons. A
package-serving observation is converted only when its exact gram weight or another
reviewed, product-specific mass conversion is available. The normalized value is then
labeled `derived`,
while `quality.sourceValueStatus` continues to describe the untouched source
observation and `quality.derivationMethod` records
`exact-native-basis-to-100g`. Missing conversion evidence returns `null`; it never
creates an estimated mass value.

An exact package volume can satisfy the internal primary-serving requirement while
remaining volume-only. It does not make `amountPer100g` available by itself. Any
volume-to-mass conversion requires an active DB policy linked to the same product and
source observation. Serving completeness and provider redistribution eligibility are
independent gates, so repairing a serving does not publish restricted Open Food Facts
fields or nutrients.

An explicit bounded or unquantified label statement is published separately from exact
math. Its nutrient row uses `amountPer100g: null`, a qualitative `valueStatus`, and
`quality.reportedLimit` with the original statement and native basis. A limit such as
`<1 g per serving` is never serialized as exactly `1 g`, and a missing nutrient remains
missing rather than inheriting a qualitative state from its product category. Reviewed
package-label evidence may complete the app's internal food record without becoming API
output; it clears publication completeness only when its source policy independently
permits redistribution.

### Response Examples

[Read the response examples](response-examples.json) for complete JSON bodies.
Every product, identifier, date, source, licence and value in that file is fictional.
The examples use no private records or copied provider payloads and do not assert that
their barcodes exist in the live catalog. Example source-policy and verification fields
illustrate the response format; they do not grant publication or redistribution rights.

The file is a collection of documentation fixtures. Each entry identifies its `id`,
example `request`, OpenAPI `path`, HTTP `status`, optional `headers`, and response `body`.
Only `body` is the API JSON response; the collection wrapper is not returned by the API.
All requests still require the existing signed-in app session. These samples do not
enable public API keys or anonymous catalog access.

| Example ID                                                                          | What the caller sees                                                                                 | How to interpret it                                                                               |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `published-core-optional-unknown`                                                   | HTTP 200 with Example Tomato Soup, its eight core nutrients, serving, revision and field attribution | Publication-ready core data can coexist with unknown optional data.                               |
| `incomplete-required-evidence`                                                      | HTTP 404 `product_not_found`                                                                         | The fictional candidate lacks a required nutrient or evidence-backed serving, so it is withheld.  |
| `absent-product`                                                                    | The same HTTP 404 `product_not_found`                                                                | The barcode has no approved match.                                                                |
| `unresolved-material-conflict`                                                      | The same HTTP 404 `product_not_found`                                                                | Conflicting 240 g and 300 g serving observations are unresolved; neither is exposed as canonical. |
| `categories-first-page`, `categories-last-page`                                     | Two HTTP 200 category pages                                                                          | Follow the returned `nextOffset`, preserving the original query and limit.                        |
| `empty-search`                                                                      | HTTP 200 with `data: []` and total 0                                                                 | A valid search with no matches is not an API failure.                                             |
| `authentication_required`, `invalid_barcode`, `rate_limited`, `service_unavailable` | A safe error envelope with HTTP 401, 400, 429 or 503                                                 | Use the status and stable error code, not text matching or raw exception details.                 |

#### Complete Core Data And Unknown Optional Data

The soup example provides energy, total fat, saturated fat, carbohydrate, fiber, total
sugars, protein and sodium on an exact 100 g basis. Its package serving is 1 cup = 240 g:
multiply an exact `amountPer100g` by 2.4 to calculate that serving. For example, 45 kcal
per 100 g gives 108 kcal per cup. The package quantity is 480 g and describes the package,
not another serving conversion.

Saturated fat is explicitly reported as zero: `amountPer100g` is `0`, `valueStatus` is
`reported`, and `quality.sourceValueStatus` is `reported-zero`. Vitamin D is absent from
the nutrient array and remains unknown. Do not turn its omission into a zero. Optional
`null` fields, such as `alcoholByVolume`, likewise do not mean a reported zero. An empty
`images` array means no eligible image is included, not that a placeholder should be
invented.

For bounded or unquantified label values, use `quality.reportedLimit` and the qualitative
`valueStatus` described in [Nutrient Basis And Provenance](#nutrient-basis-and-provenance).
A `<1 g` statement is not an exact amount of 1 g and must not enter exact nutrition math.

The API's `compatibilityEvaluation` is `not_checked` with `profileApplied: false`.
An authenticated API read does not apply that account's food preferences. Empty warnings
or safety alerts do not certify that a product is safe for a particular person.

#### Missing, Incomplete And Conflicted Products

All three exact-product cases intentionally return the same response:

```json
{
  "apiVersion": "1.0",
  "error": {
    "code": "product_not_found",
    "message": "No approved blendCalc product matches this barcode."
  }
}
```

Callers cannot distinguish an absent product from a withheld candidate or inspect its
private conflict evidence through this endpoint. Search omits withheld records as well.
An unresolved source conflict is not returned as a `200` response with a guessed or
averaged nutrient or serving value. It is also distinct from a user's dietary conflict,
which the API does not evaluate for that person.

#### Follow Pagination

The first category request is `/api/v1/categories?limit=2&offset=0`. It returns two rows
and the following metadata:

```json
{
  "limit": 2,
  "offset": 0,
  "total": 3,
  "hasMore": true,
  "nextOffset": 2
}
```

Request `/api/v1/categories?limit=2&offset=2` for the last row. That page has
`hasMore: false` and `nextOffset: null`; stop there. This JSON block is the
`meta.pagination` object, not a standalone response. The fixture file includes both
complete envelopes and their distinct category IDs. Search and revision reads use the
same metadata, with the limits in [Pagination](#pagination). Keep the search query or
product barcode unchanged between pages. Separate reads are not a frozen transaction:
catalog updates between requests can change totals and page contents.

#### Handle Errors

The error fixtures use the runtime's default safe messages. With a valid session,
invalid GTIN input receives `400 invalid_barcode`; an unauthenticated request receives
`401 authentication_required`.
Sign in through the existing app flow instead of adding a public bearer key.

For `429 rate_limited`, honor the response's actual `Retry-After` header. The fixture's
30-second delay is illustrative, not a fixed quota or promise. For a transient
`503 service_unavailable`, use bounded retries with backoff rather than a tight loop.
Do not retry unchanged invalid input. Errors carry no product `data` and are returned
with `Cache-Control: private, no-store`. Successful reads may return a bodyless `304`
when the client's `If-None-Match` matches their ETag; reuse the cached successful body.

## Response Targets

The internal API has measured p95 response budgets for representative authenticated
reads. These are regression budgets for the repeatable local production-preview audit,
not promises enforced inside live request handling.

| Scenario            | p95 budget | What is measured                                 |
| ------------------- | ---------- | ------------------------------------------------ |
| Exact product       | 1,000 ms   | One publication-ready product by exact GTIN      |
| Category first page | 750 ms     | First 50 enabled canonical categories            |
| Search first page   | 1,000 ms   | First 15 publication-ready matches for one query |
| Warm product repeat | 250 ms     | Same exact product URL after one priming read    |

Run `npm run test:e2e:prepare && npm run test:e2e:server`, then run
`node scripts/audits/catalog/audit_blendCalcAPI_response_performance.mjs` in another terminal. The audit reports p50,
p95, and maximum latency. It uses `cache: no-store` with contract-valid URLs and a
stable URL for repeat reads so those two measurements cannot be silently conflated. Its
20-sample minimum keeps nearest-rank p95 distinct from the single slowest request. A
noisy audit failure does not alter API availability or catalog
data.

`node scripts/audits/catalog/audit_blendCalcAPI_read_load.mjs` measures the common exact-product path, a broad first
search page, an empty search, a warmed product read, and a mixed concurrent read batch.
The bounded default uses five concurrent clients and fails on any unsuccessful response
or missed scenario p95 budget. It is a pre-beta regression audit, not a production
traffic generator or live request blocker.

## Query Plan Audit

Run `node scripts/audits/catalog/audit_blendCalcAPI_query_plans.mjs` after starting the
local test database. The read-only audit measures exact-product, representative search,
broad search, deepest bounded search and revision pages, plus first and deepest category
pages. It also inspects the exact-product and broad-search core predicates so index use
is visible even though PostgreSQL reports security-definer API functions as function
scans.

The report includes planning and execution time, buffers, node types, and sequential
scans. A sequential scan requests index review only after processing at least 10,000
rows. This keeps small-table scans visible without adding speculative indexes that cost
more to maintain than they save.

## Provider Independence

Every blendCalcAPI read uses stored, publication-ready canonical data. API routes never
contact USDA, Open Food Facts, COLA, recall feeds, or another external provider while
serving a request. Provider enrichment and monitoring remain separate background intake
workflows, so an upstream outage or rate limit cannot turn into a blendCalcAPI read
failure. Architecture and route tests block live-provider imports, direct outbound
requests, and accidental provider fallback inside the versioned read boundary.

Optional analytics and intake processing are not read-path dependencies. Required
source attribution uses a short server cache with stale-on-error protection: a transient
refresh failure may reuse the last complete verified attribution catalog, while an
initial failure still fails closed. Core catalog failures continue to return the safe
documented unavailable response.

Operational monitoring is stored separately in the isolated publication project and
is never required to complete a public read. In the blendCalcAPI Supabase SQL Editor,
use `blendcalc_api.api_request_operations_dashboard` for request volume, p50/p95
latency, database time, explicit database failures, result counts, errors, rate limits,
and cache effectiveness;
`blendcalc_api.api_shadow_parity_dashboard` for source/isolated parity failures; and
`blendcalc_api.publication_operations_dashboard` for active-generation age, count/hash
parity, synchronization duration and failures, additions/removals, and the database
currently serving reads. The protected `/api/internal/blendCalcAPI/operations` route
returns the same bounded operational summary for automation.

The protected `POST /api/internal/blendCalcAPI/alerts` route evaluates one centralized,
privacy-safe alert contract every 15 minutes. It alerts configured owners about
sustained server errors or latency, repeated database failures, pseudonymous API-key
request/denial anomalies, catalog-intake backlog or stuck idempotent work, stale or
failed publication synchronization, count/hash or removal parity failure, unexpected
zero-product generations, recent shadow-read divergence, and unsuccessful cutover or
rollback verification. Healthy checks send nothing. One combined message is
idempotent per alert set and UTC hour: a repeated check within that hour reports
`delivery: "already_sent"` with `200` instead of mailing again, because the provider
answers an idempotency replay with `409`. Any other provider failure returns `503` so
the scheduled GitHub workflow also fails visibly. Thresholds require a meaningful request sample and
recent time window, preventing lifetime counters or isolated errors from paging the
owner indefinitely.

The request boundary applies endpoint-specific burst and sustained quotas to each
available client identity: network address, authenticated account, and presented API
key. The private database consumes every applicable layer in one call; exceeding any
layer returns the documented `429 rate_limited` response and retry delay.

## Request Bounds

Every blendCalcAPI v1 read is bounded on the server:

- Authentication and account-block authorization use the verified server session. API
  routes do not accept an account, owner, role, or authorization decision from query,
  path, or browser state.
- Barcode path values must be exact digit-only GTINs with a valid check digit. The API
  does not apply the browser input sanitizer to punctuation, labels, or surrounding
  whitespace.
- Each endpoint accepts only its documented query parameters. Unknown and repeated
  parameters are rejected, pagination uses canonical base-10 whole numbers only, search
  text is limited to 120 characters, control and ambiguous invisible formatting
  characters are rejected, and the complete encoded query string is limited to 2,048
  characters.
- Search, category, and revision pages enforce their documented maximum page sizes and
  a maximum offset of 1,000 before the database is queried.
- Catalog work has a 10-second deadline. The same abort signal is passed into the
  underlying database reads so timed-out work is stopped rather than merely hidden from
  the caller. A deadline returns the existing safe `503 service_unavailable` response.
- The v1 contract is read-only and exposes no request payload or upload endpoint.
  Mutable application routes must use the shared byte-limited JSON or form-data readers;
  an architecture test rejects direct request-body parsing elsewhere.
- Collection responses are bounded by pagination. Exact-product responses remain
  complete rather than being silently truncated; the read-only payload audit measures
  those responses before a new detail level or production response-size gate is added.

The abuse regression corpus verifies indistinguishable absent/withheld product responses,
oversized and ambiguous query rejection, strict malformed-GTIN rejection, literal handling
of hostile-looking search text, burst and sustained retry-storm limits, revoked-key denial,
and the absence of upload or request-body operations from v1.

## Payload Measurement

Run `node scripts/audits/catalog/audit_blendCalcAPI_payload_sizes.mjs` against the prepared local preview to measure
the exact and gzip-estimated byte size of a full product, first search page, maximum
category page, and maximum revision page. The audit is read-only, authenticates like an
ordinary app session, and does not turn observational measurements into a production
request blocker.

No reduced-detail response shape exists today because no current client has demonstrated
a need for one. Adding summary/detail modes would expand the versioned contract and its
test matrix; that complexity is justified only when measured payloads and a real client
workflow show that the complete canonical response is wasteful.

## What Can Be Published

The shared catalog intentionally stores more than the API publishes. blendCalcAPI v1 returns only
the current approved revision of a record that passes its DB-backed publication profile.
The gate checks identity, required nutrition, serving basis, provenance, recency,
redistribution rights, image rights, and unresolved material conflicts.

Important semantics:

- Missing information remains `null` or absent; it never becomes numeric zero.
- Zero is publishable only when its state is explicitly `reported-zero`.
- Derived values require their exact derivation evidence.
- Exact USDA nutrient identifiers can satisfy canonical mapping automatically only when
  the canonical unit and exact source reference also agree. Semantic nutrient matching
  never satisfies the publication gate automatically.
- Alcohol-by-volume and package-disclosure fields are included only when approved,
  redistributable field provenance exists.
- `safetyAlerts` contains only current exact or moderator-confirmed official notices
  with classification, reason, status, package-check guidance, source attribution, and
  the official link. An empty array means no current match was found in available data;
  it never means the product is guaranteed safe.
- Restricted provider evidence may support internal review without entering blendCalcAPI v1.
- A record can remain useful in the catalog while being withheld from public reads.
- Readiness reports classify source-licensing and redistribution exclusions separately
  from repairable catalog failures. A provider policy restriction is not a claim that
  the product data itself is inaccurate.

[Catalog Field Lineage](catalog-field-lineage.md) owns the field-by-field read path,
publication gate, missing-value semantics, revisions, and moderator evidence boundary.
[Shared Product Catalog](../shared-product-catalog.md) owns intake, canonicalization,
review, and revision behavior.

## Privacy And Rights

Versioned HTTP routes are the only client-facing catalog API boundary. Browser sessions
cannot call the service-role catalog RPCs directly. Serializers use explicit allowlists
instead of returning database rows or stored JSON snapshots.

Every v1 response includes a server-generated `X-Request-ID`. The service-only request
log retains that identifier, a normalized endpoint template, response status, duration,
a keyed pseudonym for an authenticated actor, and the rate-limit outcome for 35 days.
It never stores raw URLs or path parameters, query values, request or response bodies,
headers, IP addresses, plaintext user IDs, credentials, or private evidence. Anonymous
requests retain no actor hash. Logging failures are contained and cannot change the API
response.

blendCalcAPI v1 excludes:

- private custom foods and user list state;
- pending, rejected, incomplete, or privately held submissions;
- submitter and reviewer identities;
- private evidence, internal notes, and private Storage paths;
- secrets and provider credentials;
- package-instance details such as lot, serial, and expiration values.

Official safety output also excludes raw recall payloads, private matching evidence,
probable matches awaiting review, moderator identity, and per-user notification state.

Each represented source must have reviewed database policy for its name, URL, licence,
required credit, and redistribution status. Each image must independently carry complete
public rights and attribution metadata. Missing image rights omit that image rather than
the entire otherwise eligible product.

[Data Source Licensing](../data-source-licensing.md) owns source-specific legal and
attribution requirements. [Public blendCalcAPI Release](public-release.md) owns the
professional terms review and deliberate public-access procedure; environment variables
alone cannot enable public release.

## Corrections And Rapid Removal

Normal product corrections use immutable update submissions and moderation. A bounded
publication concern can also identify one exact product, image, dataset release, or
source for correction, attribution, privacy, or rights review.

Related operational routes are deliberately outside `/api/v1`:

| Method and path                                               | Responsibility                                                       |
| ------------------------------------------------------------- | -------------------------------------------------------------------- |
| `GET /api/intake/v1/submissions/{submissionId}`               | Read the signed-in submitter's bounded intake state                  |
| `POST /api/publication-concerns`                              | Submit one bounded concern and receive an opaque tracking identifier |
| `GET /api/moderation/catalog/products/{productId}/provenance` | Read private accepted and candidate evidence with an elevated role   |
| `GET /api/moderation/publication-concerns`                    | Read unresolved concerns and active holds with elevated AAL2 access  |
| `PATCH /api/moderation/publication-concerns`                  | Record a reviewed concern resolution                                 |
| `POST /api/moderation/publication-holds`                      | Withhold one exact product, image, dataset release, or source        |
| `DELETE /api/moderation/publication-holds`                    | Release a reviewed hold without deleting its history                 |

Publication holds are reversible. They never delete the canonical product, revision,
observation, image, or submitted evidence. The stable operator entry point is
`node scripts/operations/blendCalcAPI/manage_blendCalcAPI_publication.mjs ...`; exact examples live in that script's header and in
[Repository Scripts](../../../scripts/README.md).

## Versioning

The API contract is versioned independently from the application. Compatible additions
remain under `/api/v1`; breaking response changes require a deliberate new major route.
Preview status is stored separately from semantic version metadata.

[Versioning](../versioning.md) owns release rules and consistency commands. Do not infer
an API release from the application package version.

The [API changelog](changelog.md) records compatible additions, corrections, announced
deprecations and breaking changes separately from app releases.

## Related Provider Documentation

The [External API Structure References](../api-structures/README.md) own sampled USDA
and Open Food Facts payload shapes plus the maintained source-capability inventory.
Those documents support adapters and source policy; they do not define blendCalcAPI.
