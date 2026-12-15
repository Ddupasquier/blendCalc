# blendCalcAPI Field Lineage

The [internal blendCalcAPI v1 preview](README.md#blendcalcapi-v1-status) shows
where a product’s data comes from. This guide explains how the catalog chooses
each value, which records qualify and what a missing value means.

## Quick Navigation

| Need                               | Sections                                                                                                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Follow the read pipeline           | [Canonical Read Path](#canonical-read-path) and [Field Resolution](#field-resolution)                                                                                   |
| Understand publication gates       | [Publication Readiness](#publication-readiness)                                                                                                                         |
| Trace response data                | [Product Response Fields](#product-response-fields), [Category Response Fields](#category-response-fields), and [Revision History Boundary](#revision-history-boundary) |
| Understand verification labels     | [Verification Labels](#verification-labels)                                                                                                                             |
| Understand blendCalc's added value | [What blendCalc Adds](#what-blendcalc-adds)                                                                                                                             |

## Canonical Read Path

Each product comes from one active record in the shared catalog. Different
sources can supply its name, serving size, nutrients and other fields.

1. Search and barcode lookup return only products that meet the
   [publication requirements](#publication-readiness).
2. A product includes its latest revision, category, sources, nutrients and
   servings. Images must be linked to that record. A matching barcode alone
   is insufficient.
3. The response names `blendcalc-shared-catalog` as its authority and credits
   the underlying sources in `sourceAttributions`.

Private foods, personal lists, review records, reviewer identities and individual
package details stay out of catalog responses.

## Field Resolution

Exact-barcode drafts are resolved through field-resolution policy version 1. The policy
does not rank USDA, Open Food Facts, or another provider as the whole-product winner.
Each populated field—including product name and brand—must retain its own evidence
before it can be selected.

Candidates are compared by:

1. accepted field confidence;
2. completeness of that field;
3. observation recency; and
4. a deterministic tie-break that does not imply provider trust.

Nutrients are selected independently by canonical nutrient ID. Values are never
averaged, and mixed-source nutrient sets retain nutrient-level lineage rather than
receiving a fabricated whole-nutrition source. Data without explicit field lineage may
remain available for review, but it cannot receive canonical provenance or public API
publication readiness.

<a id="audit-command"></a>

## Publication Readiness

Only eligible records appear in product and search results. A packaged product
must meet all of the following requirements.

- a valid exact GTIN, active shared-catalog record, current verification timestamp, and
  at least one immutable revision;
- product name, brand, enabled canonical category, ingredient statement, market, and
  source metadata, each with selected field evidence;
- only database-approved sources with reviewed storage, source name and URL, licence
  name and URL, attribution credit, and policy-review date; dataset-backed fields must
  also identify one active imported release with complete release attribution;
- every required nutrient from the linked completeness profile, with a nonnegative
  `reported`, `reported-zero`, or exactly explained `derived` value, approved canonical
  mapping, selected nutrient provenance, source reference, and confidence;
- an evidence-backed primary serving plus selected serving and gram-weight provenance;
- ingredient-list allergen evidence at minimum; and
- no unresolved medium/high material conflict or selected field, nutrient, or serving
  from a source that is ineligible for API redistribution.

Missing, trace, present-but-unquantified, invalid, and unmapped nutrient facts never
become numeric zero. An explicit zero is publishable only as `reported-zero` with the
same provenance requirements as any other value. A product that fails a check
stays available for review with its history intact.

Each image needs its own source and licence names and URLs, attribution text
and retrieval date. If an image lacks this information, the API can still
return the eligible product without that image.

## Product Response Fields

| API field                 | Canonical source                                                           | Population and validation                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                      | `shared_products.id`                                                       | Stable canonical product UUID.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `barcode`                 | `shared_products.barcode`                                                  | Normalized GTIN-14 enforced by DB constraints and route validation.                                                                                                                                                                                                                                                                                                                                                                                               |
| `name`                    | `shared_products.product_name`                                             | Requires selected `productName` provenance; provider-derived names are normalized before canonical storage.                                                                                                                                                                                                                                                                                                                                                       |
| `brand`                   | `shared_products.brand_owner`                                              | `null` when absent; a populated brand requires selected `brandOwner` provenance.                                                                                                                                                                                                                                                                                                                                                                                  |
| `category`                | `shared_products.category_option_id` → `custom_food_category_options`      | Returns the enabled canonical option ID, label, normalized slug, and category update time. Selected `categories` provenance is required.                                                                                                                                                                                                                                                                                                                          |
| `ingredients.text`        | `shared_products.food.ingredients`                                         | Preserves the accepted source text; populated text requires selected `ingredients` provenance.                                                                                                                                                                                                                                                                                                                                                                    |
| `ingredients.items`       | `shared_products.food.ingredientList`                                      | Deduplicated accepted ingredient strings.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ingredients.structured`  | `shared_products.food.structuredIngredients`                               | Accepted structured ingredient tree with percentages and nested ingredients; requires selected provenance when populated.                                                                                                                                                                                                                                                                                                                                         |
| `ingredients.analysis`    | `shared_products.food.ingredientAnalysis`                                  | Accepted source analysis only; hypotheses do not become explicit allergen disclosures.                                                                                                                                                                                                                                                                                                                                                                            |
| `ingredients.additives`   | `shared_products.food.additives`                                           | Deduplicated accepted additive identifiers with selected provenance when populated.                                                                                                                                                                                                                                                                                                                                                                               |
| `ingredients.allergens`   | `shared_products.food.allergens`                                           | Explicit `contains`-style source evidence only.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ingredients.traces`      | `shared_products.food.traces`                                              | Explicit `may contain`/trace source evidence only.                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ingredients.dietaryTags` | `shared_products.food.dietaryTags`                                         | Accepted source dietary classifications with field provenance.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `ingredients.labels`      | `shared_products.food.labels`                                              | Accepted package/provider labels with field provenance.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `packageQuantity`         | `shared_products.food.packageQuantity`                                     | Accepted package label, amount, and unit; never used as an invented serving.                                                                                                                                                                                                                                                                                                                                                                                      |
| `sourceRecord`            | `shared_products.food.sourceMetadata`                                      | Preserves accepted provider record language(s), market countries, created/published/available/modified/updated/discontinued timestamps, schema/revision, quality tags, completeness, obsolescence, and per-field tag-source metadata.                                                                                                                                                                                                                             |
| `nutrients[]`             | `food_nutrients` + `nutrient_definitions`                                  | Normalized per-100g values, canonical names/numbers/units, source reference, confidence, and safe quality metadata: source value status, source-reported standard error, source nutrient key/code, mapping status/method, and derivation method. Missing is `null`/absent, never invented zero; internal mapping review references are excluded.                                                                                                                  |
| `servings[]`              | `food_servings`                                                            | Normalized label, gram weight, quantity, unit, primary state, measure type, household flag, source measure key, serving origin, gram-weight method, measured calculation basis, source reference, and confidence. No serving produces an empty array and an honest 100g basis.                                                                                                                                                                                    |
| `images[]`                | explicitly linked active `food_image_assets` + `product_data_sources`      | Public URL, thumbnail, role, placement, source name and URL, approval time, retrieval date, and asset-level licence/attribution. Private paths and reviewer IDs are excluded; an unrelated same-barcode image is never attached as an API fallback.                                                                                                                                                                                                               |
| `warnings[]`              | `shared_products.compatibility_summary`                                    | DB-derived compatibility facts with stable code, friendly label, category, fact type, evidence source type, confidence, and source text.                                                                                                                                                                                                                                                                                                                          |
| `compatibilityEvaluation` | API serializer + canonical food evidence                                   | Shared four-state compatibility contract and evidence coverage. Public API reads have no user profile, so they remain `not_checked`; authenticated app reads apply the same contract with the user's current policy and preferences.                                                                                                                                                                                                                              |
| `sourceAttributions[]`    | `product_data_sources` + `generic_food_datasets`                           | Deduplicated underlying sources actually represented by accepted fields, nutrients, or servings, including source name/URL, licence name/URL, credit, and policy-review date. Dataset-backed records additionally expose the exact imported release name, version, source URL, credit, and import date. Missing attribution withholds the product rather than inventing a fallback. Image credits stay on each image rather than changing product-data licensing. |
| `catalog`                 | API serializer + canonical row                                             | Identifies `blendcalc-shared-catalog` as authority and reports active status, canonical verification state, reviewed redistribution policy, and represented source count.                                                                                                                                                                                                                                                                                         |
| `fieldSources`            | selected `shared_product_field_provenance` → `shared_product_observations` | Field-by-field selected observation ID, neutral source/reference, confidence, observation date, bounded evidence method, and review state for identity, category, ingredients, allergens, labels, package, and source metadata. Missing lineage remains `null`; raw payloads, submissions, users, evidence paths, URLs, path-like references, and shared-catalog submission references are excluded.                                                              |
| `revision`                | latest `shared_product_revisions` + `shared_products` timestamps           | Current revision ID/number, current-since time, observed label date, canonical update time, and verification time.                                                                                                                                                                                                                                                                                                                                                |
| `links.self`              | API serializer                                                             | Stable blendCalcAPI v1 product URL using the canonical GTIN-14.                                                                                                                                                                                                                                                                                                                                                                                                   |

<a id="moderator-evidence-read"></a>

## Verification Labels

The API describes how a field was checked using one of four labels — exact
barcode, package label, corroborated sources or moderator reviewed. A method
the API does not recognize appears as `null`. Review notes, private evidence
and reviewer identities stay private.

## Category Response Fields

`GET /api/v1/categories` reads enabled `custom_food_category_options` directly.

| API field   | DB column                                       |
| ----------- | ----------------------------------------------- |
| `id`        | `custom_food_category_options.id`               |
| `name`      | `custom_food_category_options.label`            |
| `slug`      | `custom_food_category_options.normalized_value` |
| `updatedAt` | `custom_food_category_options.updated_at`       |

Additional database columns cannot enter the category response because the server query
selects and remaps only these four fields and OpenAPI rejects undeclared properties.

## Revision History Boundary

A revision shows the approved changes to product identity, servings, ingredients,
allergens, traces and nutrients. Nutrient changes include the value and unit.
The API excludes full snapshots, submission links, reviewer identities and
private evidence.

## What blendCalc Adds

blendCalcAPI v1 is not a proxy for USDA, Open Food Facts, or a national dataset. It adds:

- one versioned canonical product identity and revision history;
- field-level source selection rather than whole-provider winners;
- normalized nutrient IDs, units, value status, and per-100g basis;
- normalized serving-to-weight conversions when evidence supports them;
- canonical category resolution across source vocabularies;
- explicit allergen versus trace separation;
- compatibility facts derived from stored evidence and DB rules;
- one bounded compatibility evaluation contract that keeps source disclosures,
  personalized conflicts, and evidence coverage distinct;
- public image placement plus asset-specific rights metadata;
- source-policy gating and complete response attribution; and
- deterministic DB-only reads with no provider request during API traffic.
