# Shared Product Catalog

The shared catalog lets one verified packaged product become searchable in the calculator without exposing the account or guest actor that submitted it.

## Guide Navigation

| Area                | Sections                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Intake and evidence | [User flow](#user-flow), [source policy](#source-policy), and [provenance and merging](#provenance-and-merging)                                                 |
| Product changes     | [Existing barcodes and label changes](#existing-barcodes-and-label-changes), [serving data](#serving-data), and [source lifecycle](#source-lifecycle)           |
| Runtime and quality | [Runtime source boundary](#runtime-source-boundary), [source quality monitoring](#source-quality-monitoring), and [verification rules](#verification-rules)     |
| Safety and review   | [Catalog security](#catalog-security-boundary), [moderation](#moderation), and the [submission improvement plan](#submission-and-moderation-improvement-plan)   |
| Supporting features | [Nutrition completeness](#nutrition-completeness-flow), [product identifier QR codes](#product-identifier-qr-codes), and [QA fixtures](#qa-moderation-fixtures) |

## User Flow

1. A user scans or enters a valid UPC/EAN barcode.
2. Adding a food to a Mix creates a recipe entry without silently adding it to Fridge
   or Shopping. Signed-in users may separately save a private ingredient or place it in
   either list. A community contribution does not require either private action.
3. Sharing with the community catalog starts on for every shareable product, for
   accounts and guests, and the person can turn it off before saving. Typed or edited
   values need package evidence; corrections to an existing shared product remain an
   explicit choice. Publication remains a separate server decision: source data that is
   not approved for canonical storage stays pending and cannot bypass that boundary.
4. The server validates the barcode, exact serving basis, nutrient values, and basic
   macro relationships.
   Before any automatic publication decision, it checks the active canonical product,
   both maintained exact-barcode providers, and—when no active canonical product
   exists—retained legally storable exact-barcode observations. A failed retained-
   evidence read fails closed into review rather than allowing automatic publication.
5. An exact, legally reusable USDA FoodData Central barcode match may publish or improve
   the blendCalc canonical product; the stored blendCalc record becomes the source used
   by later app and public-API reads while USDA remains recorded as field evidence.
6. Unknown labels require front-package, nutrition-label, and barcode photos. An
   unchanged exact-source match does not ask the user to re-photograph facts the source
   already supplied; source licensing and canonical publication eligibility are handled
   independently by the server.
7. Unknown labels stay pending until a moderator approves or rejects them. So does an
   exact Open Food Facts match shared without photos: a moderator approves it after
   comparing the shared values with that record, and its provenance records an
   `exact-barcode` moderator review (owner decision, December 25, 2026).
8. Approved products appear in ingredient text search and are checked before outside
   barcode services.
9. Repeated rejected submissions can pause community sharing. You can still
   calculate recipes and use your own ingredient lists during a pause.

Barcode autofill and publication use two category layers: raw category values from the
source APIs remain on the food payload for provenance, while `category_option_id` points
to the clean DB-backed category shown in the app. Publication is blocked if a canonical
category cannot be resolved. That reviewed category also bounds missing-image symbol
selection: a product name may refine its symbol only inside the category family, apart
from reviewed prepared-food overrides.

Submitting is optional. A failed catalog submission never discards the current recipe or
rolls back a separately saved private ingredient. Submission pauses only affect shared
catalog contributions. Calculator use remains available, and signed-in users retain
their private foods and inventory.
Private saves need Calories and may omit the other catalog-required nutrient values
and product evidence; those unknowns remain absent rather than becoming zero. Label
formats that may lawfully omit nutrition save without Calories. While community sharing is on, the
catalog nutrient and evidence requirements block Save, which offers a one-tap private
save instead, and the server independently rejects incomplete submissions.
Private saves never create catalog intake. The Share step starts sharing on for every
shareable product and clearly allows the user to turn it off; a declined choice is never
switched back on. An edit to an autofilled product is re-checked and needs the package
evidence a changed product requires. Leaving sharing on expresses submission consent,
not automatic publication eligibility; the server still withholds data that cannot
enter the canonical catalog.
The trusted route and database reject every submission without recorded sharing
consent.

Catalog evidence sources are bounded before transport so several modern camera photos
cannot freeze the mobile interface or exceed the hosted intake boundary. The browser
prepares role-specific WebP upload copies sequentially outside the main interface and
keeps the combined request below 4 MB; nutrition-label evidence receives the largest
detail budget. This is transport preparation, not a trust boundary: the intake server
still verifies type, signature, dimensions, size, ownership, and content before writing
to private Storage.

## Guest Contributions And Scanner Trial

Guests can use text search and temporary label entries without saving personal recipe
history or inventory. They receive one successful barcode lookup per browser through
the ordinary barcode route. Atomic service-only trial claims prevent two tabs from
spending the same allowance; failed/not-found lookups release the claim. Camera
cancellation or denial does not call that route. The first successful result remains
usable in the open Mix after the allowance is consumed. Additional lookups and the
separate barcode sharing-validation route require an account.

A guest's typed product facts and package evidence are submitted for community review
by default, and the guest can turn that off before adding the label. This is independent
of their temporary recipe: the UI explains that submitted facts/evidence can be retained
for review even when their Mix is not saved.
The server derives an opaque guest actor from an HttpOnly browser cookie, never from a
submitted account ID. It creates no Auth user or private food. Every contribution has
exactly one account submitter or guest actor, and guest origin cannot be reassigned.

Guest intake reuses the same fresh barcode/category/nutrient checks, exact-source
comparison, licensing, evidence requirements, moderation and publication qualification
as account intake. It does not return a provider product draft or grant repeated
barcode lookup access. Private evidence uses a service-owned guest namespace in the
existing bucket. Guests cannot read evidence, account intake history or moderator data.
The intake route acquires an actor-scoped idempotency key before uploading evidence or
mutating the catalog. Same-key/same-payload retries replay a terminal response or wait
for the original request; changed payloads conflict, and a processing request is never
stolen merely because it is old. The browser retains only the current uncertain upload
in memory, with its exact prepared body/key, so a lost response does not duplicate the
contribution. A confirmed terminal response releases that temporary upload. The existing request limits remain in force; a 51st moderator-rejected contribution
suspends sharing for six calendar months for that guest actor, independently of the
unchanged account enforcement state. Automated declines do not increase either count.

The actor stores only its opaque identifier, creation time, trial claim/consumption and
moderation enforcement metadata. Ordinary calculator page views do not create actor
rows. The browser identity has no person fingerprint; clearing/expiring its cookie can
start a new browser allowance. Authentication and cookie details belong to
[Authentication](authentication.md#guest-calculator-admission).

## Source Policy

- **blendCalc shared catalog:** the active `shared_products` row plus its normalized
  nutrient, serving, image, category, provenance, and revision records is the canonical
  source of truth for published product reads. External providers do not bypass or
  overwrite accepted nonmissing canonical fields. When search receives the same barcode
  from the catalog and an external provider, the canonical catalog record remains the
  result even if the transient provider payload contains more optional fields.
- **Exact identity versus field verification:** an exact barcode match confirms product
  identity only. Submission workflow records this as `exact_identity`; it does not
  assign provider-wide verification. Automatically published exact-source records
  remain `imported` at the whole-record level, while each selected field retains its
  own evidence and confidence.
- **External observations:** an exact, legally eligible value may fill a missing
  canonical field only when the observation, selected field provenance, and revision
  are persisted together. Provider-wide trust never substitutes for field evidence.
- **Generic datasets:** confidently linked generic foods remain separate from exact
  packaged-product identity.
- **User-entered labels:** publication requires moderator review.

Whether a provider may populate the future public blendCalc dataset is stored in
`product_data_sources` through `canonical_storage_allowed`, license, review date, and
policy notes. `api_redistribution_allowed` separately controls blendCalcAPI publication.
Application code must not infer redistribution permission from a provider name.

See [source rights and attribution](data-source-licensing.md) for each provider’s
terms and how they affect the catalog.

## Provenance And Merging

Every published field records the observation that supplied it. Source observations,
selected field provenance, and disagreements are stored separately from the canonical
product row.

An exact barcode proves that a provider record refers to the scanned product; it does
not independently verify every field in that record. Provider-reported fields therefore
remain `imported` unless separate evidence supports `corroborated` or
`moderator-reviewed`. The public field-source contract translates stored evidence into
the bounded methods `exact-barcode`, `package-label`, `corroborated-sources`, and
`moderator-reviewed`. It exposes the selected observation ID and observation date, but
never raw payloads, submission ownership, private label evidence, or reviewer identity.

When a canonical product is incomplete, the server may consult source caches and
external APIs only for the missing fields. A legally reusable exact-source value can be
promoted into the canonical row through the server-only enrichment transaction, which
rechecks that the field is still missing before writing it. Existing canonical values
are not silently replaced. Provider data whose terms do not allow inclusion in the
future blendCalc public dataset remains in its isolated licensed cache or image-asset
path and is never disguised as blendCalc-owned canonical data.

Field-resolution policy version 1 compares exact-barcode candidates independently by
field evidence, field completeness, observation recency, and a neutral deterministic
tie-break. It does not give a provider blanket priority. Nutrients are resolved by
canonical nutrient ID, and differently sourced nutrients retain their own lineage.

Fridge and Shopping List placement applies that policy through a user-owned boundary.
An exact source match may fill a missing snapshot field, but it does not authorize a
source record to replace the entire saved item. A populated field changes only when the
new candidate has stronger accepted review state or confidence, more complete evidence
at the same evidence level, or a newer observation after the other factors tie. User
names, user-label fields and nutrients, canonical categories, and fully private foods
remain untouched. Each accepted list enrichment stores the selected source and the
specific reason for the change so later audits do not have to infer why it happened.

Generic-food search uses the same evidence rules for records connected by exact source
identifiers. Category, household measures, scientific name, alternate description,
preparation, source-record metadata, and each canonical nutrient are selected
independently. Similar names never create an identity link. Complete source and licence
attributions from every represented dataset stay on the read model. This transient
search merge never changes an accepted shared-catalog product; catalog improvements
still require persisted observations, selected field provenance, and a new revision.

The missing-field plan covers nutrition, images, categories, servings, ingredient text
and lists, recursive structured ingredients, ingredient analysis, additives, explicit
allergens, explicit traces, dietary tags, labels, package quantity, and provider
record/version metadata, including source dates and market countries when reported.
One provider returning nutrition does not stop another provider from contributing a
missing field. Provider-derived trace hypotheses stay in ingredient analysis; only
explicit source trace/advisory fields populate `May contain`. Applicable existing
products are backfilled through the same canonical enrichment transaction so recovered
data, provenance, normalized rows, and revisions remain consistent with future writes.
Historical submissions remain immutable evidence of what was actually submitted.
User-linked list reads load the current accepted canonical record instead of
rewriting those historical submissions or duplicating canonical metadata into every
saved snapshot.

Provider ingredient text is normalized before it enters the canonical food snapshot or
client model. The stored form records the normalization method, version, source field,
and known language under `ingredientAnalysis.normalization`; raw source wording remains
available only in its private provider cache or exact source observation. Formatting is
conservative: structural artifacts are safe to clean across languages, English all-caps
statements become readable, nested lists remain intact, and explicit `Contains`, `May
contain`, shared-equipment, and shared-facility statements remain separate evidence.
The formatter does not infer allergens and does not rewrite user- or moderator-authored
text.

Reported ingredient evidence is also projected into relational statement and component
rows. A structured provider tree retains its exact order, source path, nesting, source
wording, language, source payload, and any explicitly reported percentage bounds. A
reported list retains its order. The exact provider observation retains the untouched
statement while the canonical JSON carries the versioned normalized form; neither is
reconstructed by splitting arbitrary punctuation.

Authenticated catalog reads project that evidence through one server-owned ingredient
presentation model. It formats nested source paths, explicit exact/estimated percentage
bounds, additives, source dietary classifications, analysis coverage, and reviewed
ingredient tags for the nutrition deep dive. Invalid or absent percentages remain
absent, source analysis stays visibly distinct from blendCalc verification, and warning
explanations link the exact compatibility fact, source wording, active policy version,
confidence, and matching structured path when available. Browser components do not
reconstruct those semantics or use product names, brands, or categories as safety
evidence.

Canonical ingredient terms, aliases, parent relationships, derivatives, and processing
relationships are review-gated database records. Ingestion never creates them merely
because a provider emitted a word. Derivatives and processed ingredients default to no
parent-conflict inheritance; any inheritance or jurisdiction-specific exemption needs
reviewed evidence. Ingredient-derived compatibility facts link the exact component,
match rule, active policy version, and source observation used to create them.

Compatibility policy is deployed as an immutable version-bound bundle rather than a
mutable set of global rules. A draft clones the current extraction rules, conflict
rules, reviewed ingredient aliases and relationships, jurisdiction exemptions, and
regional profiles, plus reviewed mappings from canonical ingredient terminology to
preference tags. Activation records complete snapshots plus a deterministic content
hash, switches the active version, re-extracts every product, observation, and
submission fact, rebuilds the preference option catalog, and re-resolves saved account
preferences in one transaction. A retired bundle can be reactivated through the same
transaction for rollback. Runtime views expose only the active bundle, and facts and
preference mappings remain bound to that version, preventing mixed-version evaluations.
Jurisdiction exemptions are retained as context and cannot suppress a warning for an
explicitly selected personal preference.

The active terminology bundle (policy version 3) includes reviewed English, French, and
Spanish aliases for canonical allergen ingredients and provider-reported declaration
fields, plus reviewed English ingredient names that carry an allergen, such as whey,
butter, shrimp, salmon, tahini, tofu and semolina, sourced from Health Canada's priority
allergen pages and the EU Annex II allergen products. Matching is accent-aware,
language-scoped when source language is known, and limited to exact declarations or
token-bounded structured/list ingredients. Inside one ingredient, every alias match is
kept unless a longer match covers the same words, so `tuna in soybean oil` warns for fish
and soy. Reviewed compound names resolve to their real allergen: `soy milk` is soy,
`almond milk` is tree nut, `peanut butter` is peanut, and `mixed nuts` is both peanut and
tree nut. Neutral compound names, such as `cocoa butter`, `coconut milk` and
`cream of tartar`, map to no allergen and only stop their own words from matching; milk
named elsewhere in the same ingredient still warns. The database extraction applies the
same neutral names before choosing a component's term. A provider-reported allergen
or trace value that joins several declarations, such as `milk and egg` or
`Contains: peanuts & tree nuts`, is split on commas, semicolons, `and`, `or`, `and/or`,
`&` and `/` after any leading declaration marker, and each part must still match a
reviewed alias exactly. Negated wording such as `free from milk and egg`, `no peanuts`
or `non-dairy` is never split and never warns; the disclosure lists it under label
claims instead of `Contains` or `May contain`. `non-GMO` and `non-fat` are not negation.
When one value yields several allergens, the disclosure shows that value once, as
written, while each allergen still raises its own warning. A separate bounded
parser recognizes explicit declaration markers embedded in English ingredient-label
text. It records its method, source field, exact statement, language, language status,
and extraction status under ingredient analysis; it never turns those derived results
into provider-reported allergen or trace fields. Known unreviewed languages are skipped,
and missing language metadata remains explicitly unknown. Either condition leaves
packaged-food policy coverage incomplete. Product names, brands, and categories are
never declaration evidence. Regional labeling exemptions retain reviewed derivative,
processing, threshold, and product context, but remain explanatory only and never
remove a personal warning.

Package precautionary statements are stored separately from ordinary ingredients and
provider analysis. Each row preserves exact wording, statement type, normalized
allergens, language, source field/reference, observation, and label revision. Multiple
statements remain independently traceable even when they mention the same allergen.
Compatibility facts link the exact statement and immutable match rule; the user-facing
nutrition view can group statements with friendly headings while still showing the
source wording. Legacy trace arrays can remain compatibility evidence, but they do not
fabricate a package statement when exact wording was not reported.
If a flat trace field and an exact package statement identify the same allergen, the
statement-linked fact replaces the duplicate flat fact so one disclosure cannot create
two warnings.

A reviewed current label may also provide explicit negative coverage: an empty trace
array with selected `traces` field provenance means the reviewer checked the applicable
package disclosure area and found no precautionary statement. The empty value is not a
promise of zero cross-contact risk and never becomes an allergen-free claim; it only
prevents the app from incorrectly describing that label field as unchecked. An empty
array without selected field provenance remains unknown.

Source/API product names are normalized to readable title-style capitalization and use
`&` instead of the standalone word `and` before publication so inconsistent vendor
naming does not become app display names. Canonical food JSON stores `nameProvenance` as
`source`, `barcode`, or `user`: source and barcode-assisted names use the shared
formatter, while fully manual and personally renamed user-owned capitalization is
preserved exactly. Raw API cache payloads, observations, revisions, and evidence remain
unchanged.

- Exact normalized barcode matches provide association evidence regardless of whether
  the match comes from USDA or Open Food Facts. When USDA returns duplicate records for
  one GTIN, select the newest active `Branded` record.
- Generic USDA food searches prefer `Foundation`, then `SR Legacy`, then
  `Survey (FNDDS)` only after description relevance has been compared.
- Values from different sources are never averaged.
- Do not fill a missing packaged-label nutrient from a different or generic food record.
  Select values independently by field and preserve the accepted provider, source
  reference, and evidence for every field.
- A reported zero is kept as zero. A missing nutrient remains unknown.
- Accepted nutrients retain reported, reported-zero, or derived status plus any exact
  source-reported standard error, source nutrient key/code, mapping decision, and
  derivation method. Trace, present-but-unquantified, missing, invalid, and unmapped
  source facts remain review evidence and never enter nutrition or Mix math.
- Open Food Facts barcode imports account for every usable numeric nutrient fact. An
  exact reviewed key, unit, and conversion may enter canonical nutrition; an unfamiliar
  key, mismatched unit, or unavailable conversion is retained in private
  `nutrientSourceReview` evidence without being used in calculations or exposed as
  internal review work during ordinary Manual Entry. Successful existing provider-cache
  refreshes also add only the
  anonymous exact key/unit identity, count, and first/last-seen times to
  `nutrient_source_mapping_observations`; they add no provider request and retain no
  user, barcode, product, amount, or raw payload. The complete provider taxonomy is
  reconciled with `node scripts/audits/food-sources/audit_open_food_facts_nutrient_mappings.mjs`; missing and pending identities
  stay unmapped rather than becoming guessed mappings, and a pending identity becomes
  review work only once a trusted lookup has reported its exact key and unit. The
  preview-first
  `node scripts/seeds/nutrition/seed_open_food_facts_nutrient_mapping_candidates.mjs`
  can place exact key/unit
  identities with both a trusted runtime observation and one cautious canonical
  candidate into the existing private review queue only when an operator explicitly
  adds `--apply`. Taxonomy-only and unsupported identities remain reported without
  creating review noise or inventing a canonical nutrient.
- Canonical categories are resolved through database options and mappings; they are not
  replaced with a generic packaged-food label during publication.
- Raw USDA and Open Food Facts category values remain attached to the food payload so
  mappings can improve without losing source information. Resolution guidance ranks
  exact source-observed candidates by specificity and rejects provider navigation noise
  such as `Groceries`; it does not remap products into a different broad semantic family.
  Broad categories remain fallbacks when the source provides no credible specific
  candidate. If no confident source-backed category exists, the user or moderator must
  choose rather than accepting an asserted classification.
- A presentation family may group a category for symbols or navigation, but it never
  replaces the product's evidence-backed primary category. For example, `Gochujang` may
  use the sauces-and-condiments symbol family while remaining categorized as
  `Gochujang`.
- Open Food Facts may return several comma-separated brand tags. The normalized product
  uses the provider's first declared brand while the complete raw response remains in
  the private source cache.
- Authoritative generic-food identities are typed separately from packaged products.
  Their reviewed taxonomy may identify an intrinsic allergen such as shellfish for
  shrimp. Packaged names, brands, descriptions, and categories never supply that
  evidence and never create `May contain`.
- Material serving, brand, unit, or nutrient disagreements are recorded as conflicts for
  review.
- A submitted serving that materially conflicts with active catalog or exact-barcode
  evidence is explicitly untrusted. It never auto-publishes or becomes selected field
  provenance. Complete current package evidence may preserve it only as a correction
  proposal for moderator review; the moderator must verify the serving against that
  evidence before it can replace the accepted value. This keeps legitimate label
  revisions possible without treating claims such as `64 oz` against an evidence-backed
  `1 oz (28 g)` serving as valid package information.
- Moderator-reviewed labels remain identified as community-reviewed rather than
  source-verified.
- Normalized nutrient and serving rows retain an exact source observation when one
  exists. Provider identity, an FDC ID, or a product-level source cannot independently
  verify a nutrient or serving; unsupported lineage remains `unknown`.
- An exact-basis nutrient value saved with a list item, a personal food or a pending
  submission never carries a verified level on its own word. A list value takes its
  linked active product's lineage only when the amount, unit and basis are the same.
  The `food_nutrient_measurements` notes in [`supabase-schema.md`](supabase-schema.md)
  own the rule.
- Moderators and admins can inspect full field candidates and observation metadata
  through the role-gated, non-cacheable provenance endpoint. Public reads never expose
  raw payloads, submitter identity, private evidence, or reviewer identity.

Generic-food search remains separate from the shared packaged-product catalog. National
dataset records must contain canonical measured nutrition before they are searchable,
and exact source-declared identifiers may connect equivalent source records without
using a title guess. For example, `Oil, Apricot Kernel` is USDA SR Legacy FDC `171032`
and CNF 2026 food `441`; CNF declares USDA NDB `04530`, so the app can retain CNF's 97
measured nutrients and five household measures while preserving both source identities.
Source-derived list records are enriched on the server from an exact barcode or positive
USDA FDC identifier before placement. Older list snapshots use the same exact-match
backfill. Records with no exact detail match keep their existing measured data and
remain explicitly incomplete instead of receiving a similar-food substitution.

This structure allows another source to be added later without losing which source
supplied each value or silently replacing a trusted value.

Catalog intake and blendCalcAPI publication are intentionally separate tiers. Private user saves
never publish automatically. Shareable observations and review candidates may improve
future evidence. Accepted field-by-field facts form the canonical catalog, while blendCalcAPI v1
returns only canonical revisions that pass the enabled DB-backed publication profile.
An incomplete row remains available for enrichment and moderation without polluting the
public read contract.

The packaged-product profile requires exact GTIN identity; name, brand, category,
ingredients, market, and source metadata with selected provenance; every required core
nutrient with explicit value state and approved mapping; an evidence-backed primary
serving; acceptable redistribution policy; current verification; revision history; and
no unresolved medium/high conflict. Reported zero is valid evidence, not a missing-value
fallback. Missing, trace, unquantified, invalid, and unmapped values stay nonnumeric.
Failed products are withheld rather than deleted, and the existing moderator data-health
view shows the exact block reasons. See
[`blendCalcAPI/catalog-field-lineage.md`](blendCalcAPI/catalog-field-lineage.md)
for the response-field map and row audit.

## Existing Barcodes And Label Changes

An existing barcode does not make the catalog permanent or make a new label
automatically correct. Packaging, serving sizes, ingredients, allergens, and nutrition
can change over time.

1. The server compares the submitted label with the active blendCalc product first.
2. An unchanged match returns the existing product and creates no duplicate submission.
3. A dedicated identity gate compares normalized product and brand identity with the
   active canonical record and every returned exact-barcode source record before any
   field proposals enter moderation. An ordinary submission that conflicts with the
   canonical identity, or with every exact source identity when no canonical record
   exists, is blocked. Mixed exact-source evidence and material brand differences require
   package-evidence review. An explicit catalog correction may proceed only through that
   evidence-backed review path.
4. A credible difference or explicit correction becomes a `product_update` submission linked to the active
   product and the exact revision reviewed by the comparison.
   Its submitted identity, normalized label snapshot, evidence, observation date, and
   structured differences are immutable after insertion. Moderation may advance only
   workflow metadata; a changed proposal requires a new comparison and submission.
5. USDA and Open Food Facts are checked for exact-barcode support. Their results are
   stored as research context; neither provider silently replaces the canonical row.
   When no active canonical product exists, retained exact USDA, Open Food Facts,
   manufacturer, and GS1 observations are also compared so a temporary provider outage
   cannot erase previously collected serving or nutrient evidence.
6. Moderation shows the old and proposed values, source-check results, and private label
   evidence before approval.
7. Approval succeeds only if the base revision is still current. It merges only the
   reviewed fields into the active product, retains untouched data and provenance,
   appends an immutable revision, and stores each changed field in
   `shared_product_revision_changes`.
8. If another update was approved while the submission waited, approval stops as stale
   and the change must be compared again.

Manual Entry exposes this existing-revision path only after an exact shared-catalog
barcode match has meaningful label differences. If that product is already in the
selected list, `Update and share` submits the immutable correction without adding,
moving, or overwriting the user's saved item. A nutrition-only correction may reuse an
eligible trusted front image and its saved placement while requiring current nutrition
label and barcode evidence; replacing that image or lacking one requires a current
front-package photo. An unchanged match remains `Already saved`, and the same user
cannot create another pending proposal against the same base revision.

Independent users may submit separate correction evidence against the same active
revision. Correction evidence is field-specific: unchanged canonical identity and an
eligible trusted product image stay attached, while only the evidence role needed for a
changed field family is requested. A nutrient-only correction needs nutrition evidence,
not duplicate barcode and front-package photos. A legally redistributable provider
observation that exactly supports the submitted change may satisfy that requirement
without another user photo; a provider image alone does not prove nutrient values. The
server derives these requirements from the actual submitted differences rather than a
client-supplied hint. The system never averages conflicting values or silently chooses a provider.
The first approved correction advances the revision; every other pending correction
must then be re-compared before it can change the catalog.

Readings of Open Food Facts package photos (`package_photo_readings`) are evidence only.
For a catalog product, a nutrition reading that disagrees with the active revision
opens a field conflict for moderators; it never edits the product, is never offered on
the scan card and cannot satisfy a correction's evidence requirement, because the
`package-photo-reading` source does not allow redistribution. For a provider draft, the
scan card offers the readings for empty fields only, and values the person fills in from
them are their own label entries, which ask for label photos before sharing.

Provider changes, open field conflicts, and confirmed warning reports retain separate
`catalog_correction_origins`. Each origin preserves the exact product, base revision,
affected field families, and a prefilled current snapshot. A later evidence-backed
catalog-correction submission links automatically only when its real changed fields
overlap that origin. Approval atomically records the exact resolving revision and closes
the linked work; rejection releases it for a later correction. The origin snapshot does
not invent a submission or satisfy evidence requirements by itself, so ordinary exact
matches and safe automated acceptance remain unchanged.
The privileged Product readiness handoff reuses this ordinary correction workflow. It
may also open the same prefilled form for a readiness gap without an origin row; that
submission still receives the full evidence and review treatment, and the subsequent
revision causes readiness to be recomputed. Existing pending corrections are surfaced
instead of creating duplicate product-update work.

`label_observed_at` records when blendCalc saw the submitted label. It is not presented
as the date the manufacturer changed the product unless a separate source provides that
date. Revision history is retained for the future public API, while private evidence
paths remain moderator-only.

Legacy structural gaps use the same evidence boundary as new changes. The audited
catalog repair can reconstruct a missing first revision only from an exact approved
matching submission or exact stored source observation. It can repopulate missing
field-change rows only from that revision's already-valid structured change summary.
The repair never compares nearby snapshots, infers a manufacturer date, or invents a
historical difference. If retained evidence is insufficient, the gap remains visibly
unresolved and the product stays subject to the normal readiness gate.

Public API removal is separate from canonical deletion. A credible rights,
attribution, privacy, accuracy, or source-retirement concern can place a reversible
publication hold on one product, image, dataset release, or provider. The affected
public output fails closed immediately while the shared product, accepted revisions,
observations, and private evidence remain available for review. Product data changes
still require the normal immutable correction/revision workflow; releasing a hold never
silently changes canonical fields.

### Catalog Date And Evidence Semantics

Run `node scripts/audits/catalog/audit_catalog_transparency.mjs` to measure current
population
across canonical products, selected source observations, normalized rows, blendCalcAPI v1
publication, and the app read model. Add `--json` for machine-readable output. The
report classifies each field as populated, sparse, or empty and prints representative
non-private values.

Run `node scripts/audits/catalog/audit_blendCalcAPI_catalog_readiness.mjs --json` for a fresh product-by-product publication
reassessment. It reads the live readiness gate and DB-owned issue contracts, separates
safe automated repairs from catalog, data-operations, food-policy, external, and system
work, and reports any blocker whose operational contract is not yet deployed. Source
licensing and redistribution exclusions remain hard publication gates, but the report
lists them separately from repairable catalog failures so legally restricted provider
records do not inflate the remediation queue. The audit
is read-only: it never repairs, publishes, or removes a product merely to improve its
result.

| User concept                     | Semantic owner                                                                                             | Meaning                                                                                                                   | Missing-value behavior                                                                                    |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Last verified                    | `shared_products.last_verified_at`                                                                         | Latest evidence-backed verification event accepted by blendCalc                                                           | Unknown; never substitute `updated_at`, a provider fetch date, or the current time                        |
| Current label since              | Explicit manufacturer effective date when supplied; otherwise `shared_product_revisions.label_observed_at` | Manufacturer effective date, or the date blendCalc explicitly observed the current label when no manufacturer date exists | Unknown; revision creation and product update timestamps are not manufacturer label dates                 |
| Revision history                 | `shared_product_revisions` and `shared_product_revision_changes`                                           | Immutable accepted snapshots and evidence-backed field changes                                                            | Leave unrecoverable historical differences unknown                                                        |
| Field source                     | `shared_product_field_provenance` joined to `shared_product_observations`                                  | Selected observation, method, confidence, source reference, and observation date for one accepted field                   | Unknown; never fall back to the whole-product provider                                                    |
| Source quality                   | `shared_products.food.sourceMetadata`                                                                      | Source-reported completeness, schema version, quality tags, dates, languages, and obsolete state                          | Not reported; absence is not a low-quality verdict                                                        |
| Serving source                   | `food_servings`                                                                                            | Reported serving and its source, reference, confidence, observation, or revision                                          | No reported serving; the 100g nutrition basis is not a serving claim                                      |
| Nutrient uncertainty             | `food_nutrients`, `generic_food_nutrients`, and parent `nutrientSourceReview`                              | Source-reported standard error, source key/code, value status, mapping decision, review reference, and derivation method  | Unknown uncertainty; absence does not alter nutrient math and nonnumeric source facts never become zero   |
| Compatibility policy             | `food_compatibility_policy_versions`                                                                       | Immutable reviewed match/conflict rules and references for one policy version                                             | No reproducible policy version                                                                            |
| Compatibility evidence           | `product_compatibility_facts`                                                                              | Policy-versioned evidence from ingredients, declarations, traces, source identity, or reviewed analysis                   | No conflict found in available evidence; never proof that a food is safe                                  |
| Relational ingredient evidence   | `product_ingredient_statements` and `product_ingredient_components`                                        | Lossless ordered projection of reported ingredient text/list/tree, including nesting and reported percentages             | Keep the source statement unparsed when structure was not reported; never guess boundaries or percentages |
| Precautionary statement evidence | `product_precautionary_statements`                                                                         | Exact package statement, normalized statement type/allergens, language, source, observation, and revision                 | Keep legacy normalized traces as evidence only; never invent exact package wording                        |
| Compatibility evaluation         | Server read model                                                                                          | `conflict`, `checked`, `incomplete`, or `not_checked`, with explicit evidence coverage and applied policy version         | `not_checked` without a user profile; missing evidence never becomes `checked`                            |

blendCalcAPI v1 exposes current revision metadata, selected field sources with observation IDs,
observation dates, bounded evidence methods, and honest review states, source-record
metadata, structured ingredient analysis, serving sources, compatibility warnings, and
the shared compatibility-evaluation contract. Because public API reads have no signed-in
profile context, their personalized result remains `not_checked`; authenticated app
reads use the same contract with current user preferences and policy coverage.
Its separate bounded revision-history endpoint exposes immutable revision dates and
evidence-backed field changes without exposing historical food snapshots or private
moderation evidence. API nutrients expose safe value-status, standard-error, source-key,
mapping, and derivation metadata; internal mapping review references remain
moderator-only. The app keeps ordinary nutrition concise and translates only useful
bounded uncertainty summaries into the closed Data quality disclosure. Policy snapshots
and broader history remain future presentations rather than inferred UI claims.

Authenticated Nutrition details present the accepted record as a closed Food passport.
Its concise summary may use `shared_products.last_verified_at`, the latest accepted
`shared_product_revisions` row, `label_observed_at`, selected field provenance, and the
information already present in the hydrated food read model. It never substitutes
`updated_at` for verification or label history, never treats absent package evidence as
safe, and never hides current recalls or personalized warnings. Product/source metadata,
quality context, and correction tools remain available as nested disclosures for users
who want the deeper record without making that detail part of the default reading path.

Canonical nutrient lineage cannot come from provider-name similarity alone. Exact
provider identifiers, explicit human decisions, and versioned source-controlled exact
rules own nutrient identity. Exact normalized units own lookup, and any unit change
requires a reviewed nutrient-specific conversion eligible for that decision path.
Deterministic rules append system-owned evidence without impersonating a reviewer;
confidence, names, and observation counts cannot trigger them. Semantic taxonomy
candidates remain pending moderation evidence and are excluded from catalog/blendCalcAPI
publication until reviewed.

Authenticated app reads may additionally resolve an account's optional regulatory
region against the regional profile in that same immutable policy version. The result
records the authority and policy reference plus which selected allergen settings use
regulated terminology in that profile. Region is explanation and coverage context only:
it never changes product facts or suppresses personal conflict warnings. Unsupported
regions remain explicitly unchecked. Public blendCalcAPI v1 reads have no account preference
context and therefore do not serialize this personalized regional evaluation.

## Serving Data

Reported serving sizes are normalized into `food_servings` when products are saved,
submitted, approved, revised, or observed. Each row keeps the readable label, optional
gram weight, optional milliliter volume, amount/unit pair, primary flag, source
reference, confidence, exact measure metadata, serving origin, gram-weight method, and
any measured calculation basis. Count/package servings preserve labels such as
`1 cookie` or `1 bottle` without inventing a weight. Exact nutrient values are stored in
`food_nutrient_measurements` on their reported mass, volume, or source-serving basis.
The product JSON remains a compatibility snapshot, but normalized rows are what
nutrition and Mix consume.

Provider adapters canonicalize reviewed foreign or malformed unit tokens before those
labels enter product snapshots, normalized serving rows, nutrient measurement bases, or
client responses. Thus a source label such as `1 ONZ` is represented as `1 oz` in the
application while the immutable source observation or raw provider payload retains `1
ONZ`. The map is deliberately narrow: it does not translate arbitrary descriptive
serving text, and it never changes a private user-authored label.

When a provider supplies an exact package volume but no separate serving, the package
volume can become the primary native serving with evidence from that exact observation.
It remains volume-only. A gram value may be calculated only through an enabled,
reviewed, product-specific row in
`shared_product_mass_volume_conversion_policies`; the serving records that policy and
its calculation basis. Product names, categories, and generic density assumptions never
create that policy.

The nutrition and Mix views default to a verified household, count, or package measure
when one exists and can represent the stored nutrient basis exactly. A source measure
such as `2 cups (100g)` remains the user-facing amount while calculations retain the
100g nutrient basis. A 100g standard view remains secondary and appears only when exact
mass data supports it. Missing source serving data stays missing; a 100g nutrition basis
is not treated as proof that the package reports a 100g serving or any household
equivalent. Database triggers synchronize future writes, and the serving migration
backfills valid serving and native nutrient data from existing catalog and user food
records only when an exact serving or user-entered value supports it. Provider identity,
food identity, names, and categories do not establish a serving origin,
weight-to-volume relationship, or count-to-weight conversion. A product with zero
serving rows is reported as missing a primary serving; it is not mislabeled as a simple
provenance repair until a real serving row and exact observation exist.

## Runtime Source Boundary

Provider requests and caches are server-only enrichment inputs. The catalog checks
canonical data first, requests only missing permitted fields, coalesces identical
requests, and may use an explicitly stale cache only during a provider outage.
Provider credentials and raw licensed caches never enter public catalog responses.
Exact runtime results may become immutable source observations only when the source row
has reviewed canonical-storage permission and license metadata. This evidence write is
asynchronous and does not bypass comparison, conflict, verification, or publication
policy. Sources without approved retention, including COLA Cloud, remain transient.
For USDA products, a detail lookup adds category and availability information
that search omits. Open Food Facts can fill gaps in individual fields without
replacing a complete record.

See [data architecture](data-architecture.md) for the read and write flow, and
[source rights and attribution](data-source-licensing.md) for reuse limits.

The database keeps origin, field authority, and verification separate. Origin identifies
each provider, field authority records which source supplied an accepted nutrition,
image, category, or serving value, and verification records evidence such as an exact
barcode match, corroboration, or moderator review. Public catalog membership does not
erase provider provenance. Compact cards do not expose provider or `Imported` hierarchy
badges; detailed nutrition keeps neutral source attribution and actionable verification
states remain consistent across views.
The database's role as the canonical product source is an internal data-flow rule, not a
consumer badge. Users see actionable verification, review, conflict, and completeness
states rather than a ranking of blendCalc, USDA, Open Food Facts, or future providers.

Saved Fridge and Shopping List rows hold normalized links to the active
`shared_products` row and the current user's pending `shared_product_submissions` row.
Database triggers refresh those links after a list write, automatic publication,
moderator action, product retirement, or source/confidence change. The UI reads these
links and their indexed origin/verification projection instead of guessing from an
older JSON snapshot. This means an approved product cannot continue to display a stale
state, and a pending catalog update can display `Pending` without pretending the
underlying active product has disappeared.

The authenticated intake status route exposes only the owning submitter's opaque
submission ID, normalized `pending`, `accepted`, or `declined` workflow state, and
submission/update timestamps. Owner-only RLS and an explicit owner filter protect the
read. Moderator identities, notes, validation reports, submitted product snapshots, and
private evidence paths never enter this response.

## Source Quality Monitoring

Open Food Facts lookups use one stable-v2 request with the fields needed for
the current match. A shared lease combines requests across instances. Each
miss gets one attempt within the shared budget of 12 reads per minute.
Consult the [source inventory](api-structures/source-data-inventory.md) for provider coverage.

External source usage is measured in privacy-safe daily aggregates. Runtime metrics
separate logical lookups from real outbound requests and USDA cache hits, then track
source errors, exact matches, nutrient depth, useful product metadata, and response
time. They do not retain barcodes, search terms, users, or raw API responses.

Because later providers normally receive harder or incomplete records, runtime match
rates are not a fair provider ranking. Controlled benchmarks send the same saved
barcodes to each source and treat availability, nutrient depth, useful metadata, latency,
and calls per lookup as operational evidence—not blanket trust.

The maintained report and benchmark commands, options, and interpretation notes belong
in [`../../scripts/README.md`](../../scripts/README.md#source-coverage-and-quality).
The generic-dataset contribution audit uses exact identifiers for identity evidence and
a balanced search corpus only to measure CNF/CoFID usefulness. It cannot create an
identity link or source-priority decision from similar names.

### Reviewed product-resolution policy

The reviewed policy in `src/lib/utils/products/productResolutionPolicy.ts` supplies the
shared boundaries used by exact-barcode source resolution, catalog comparison, category
suggestions, and USDA generic-food selection, and nutrition-completeness profiles name
it as their assessment policy. Its values change only through a reviewed pull request;
a component or provider adapter must not introduce its own competing threshold.
Provider expiry periods and nutrient relationship rules stay in the database.

An additive deployment can temporarily run against a database that has not received the
policy's database parts. Only exact missing-table or missing-column responses for them
activate rollout compatibility. General application reads and direct category search
stay available, while policy-dependent automation pauses or preserves provider order;
the app never substitutes hardcoded expiry or completeness values. The strict policy
reader remains required for canonical catalog decisions, and permission or unrelated
database failures are not hidden.

After a successful exact provider lookup, blendCalc stores an expiring outcome for each
requested field. A fresh `not-reported` or `not-applicable` outcome can skip only that
provider and field. A fresh exact `product-not-found` outcome can skip that provider's
product lookup. The next provider still contributes independently, and missing coverage
for any requested field keeps enrichment active.

Reported coverage confirms only that a provider returned a field at that time. It does
not select the value, verify it, publish it, or replace source observations and field
provenance. Failed requests never become absent-field outcomes, and every outcome
expires under the reviewed provider policy so future source changes can be discovered.

### Scheduled Product Revalidation

Active canonical products are checked outside user requests through the bounded catalog
monitor. The database owns provider identity, due time, priority, retry state, and
result. Open Food Facts checks revision/update metadata before downloading a full
record; USDA checks only a known FDC id. Recently used products move forward in the
queue, while inactive products pause.

Every changed response becomes an immutable source observation and normalized snapshot.
An Open Food Facts serving keeps the unit its label prints for the serving quantity,
such as grams in `1.5 cups (85 g)`, even when the provider stores another unit; older
snapshots compare the same way, so that correction is never reported as a change.
Identity, serving, nutrient, ingredient, allergen, image, and ABV differences are
compared field by field. Material differences create a review record while the last
approved canonical revision remains active. A moderator may dismiss a provider change,
or complete the existing catalog correction workflow and link the resulting approved
revision; the monitor never overwrites `shared_products` directly.
Rejecting or superseding an unlinked provider observation also resolves only open
conflicts whose `observed_values` cite that observation's immutable snapshot. It never
changes canonical values or clears an unrelated conflict. Catalog reviewers may close
one unlinked conflict while retaining the stored canonical value when the review shows
the exact field or nutrient, unit and reporting basis, stored value and source, and every
competing observation, and a required evidence note explains why the stored value remains
authoritative. The shortcut is unavailable when the stored value cannot be identified.
A linked correction must be reviewed instead so its approval or rejection owns the
outcome.

### Readiness And Operational Issues

Canonical availability and public blendCalcAPI publication are separate states. Every product
has one service-only `catalog_product_readiness` record with:

- shared-catalog state: `Active`, `Waiting for review`, or `Blocked`;
- blendCalcAPI v1 state: `Ready` or `Withheld`;
- explicit blendCalc search and use availability; and
- current revision, correction, conflict, verification, and API-withholding context.

`Withheld` means that blendCalcAPI v1 cannot legally or accurately publish the record yet. It
does not hide an otherwise active product from blendCalc. Current operational gaps are
projected through `catalog_health_issue_occurrences`. Stable issue metadata owns
urgency, responsible work group, supported resolution action, and whether a reviewed
evidence-only repair can be offered. Friendly UI wording remains application-owned.

The product-readiness passport is the bounded operational read for this state. It joins
the current canonical revision, independent blendCalc and blendCalcAPI availability, evidence
coverage counts, and normalized open issues without exposing raw observations or user
evidence. Catalog review and data operations share the contract while retaining
separate route and database permissions.

All privileged catalog reads pass through the shared queue-admission service before
returning work. It performs only current-state, exact-evidence decisions: legacy
submissions already satisfied by the active product close as accepted no-ops; stale
submission bases and superseded provider snapshots close without counting as moderator
rejections; provider-generated conflicts have one provider-review owner; and exact
normalized identity equivalence never becomes a human task. Immutable admission
receipts preserve the compared product/revision or provider evidence. Any unsupported
nutrition, serving, category, provenance, policy, or conflicting evidence remains in
the human queue.

An AAL2 data operator may finish an exact API-publication issue snapshot as
`accepted_withheld` only after every offered evidence-only repair has returned no safe
candidate. The append-only disposition removes that fingerprint from actionable queues,
but it neither changes canonical data nor makes the product publishable. The raw
readiness reasons remain queryable, the active product remains usable in blendCalc, and
a changed issue timestamp or issue set produces a new fingerprint that reopens review.

Nonpublication revision and provenance diagnostics are a separate work category. An
API-ready product remains published while those checks are open. Missing historical
field-by-field revision audit details remain discoverable in the neutral revision-audit
diagnostic and on the product passport, but do not inflate the red required-operator
queue or its Profile count. After every available
exact-evidence check is inconclusive, an AAL2 data operator may record
`accepted_evidence_gap`; this removes only the matching diagnostic fingerprint from the
actionable queue and does not rewrite product data or revision history. Raw diagnostics
remain queryable, and changed product, revision, observation, or submission evidence
produces a new fingerprint that reopens the follow-up.

Revision differences are durable data, not a UI guess. Every revision after Revision 1
must link to and differ from its exact predecessor. If the writer does not supply a
valid structured summary, the database derives leaf-level before/after rows from the
two immutable snapshots and stores human-readable field labels. Existing reconstructable
gaps are backfilled through that same comparison and leave the work queue. Identical
future snapshots are rejected rather than becoming repeat checks; only a legacy row
whose stored history truly cannot establish a difference uses the explicit
evidence-unavailable disposition. The UI renders that state as unavailable historical
audit detail; it never creates placeholder old and new values that could be mistaken for
real evidence.

### Official Recall Matching

FDA recall announcements, FDA enforcement records, and USDA FSIS recalls/public-health
alerts are ingested with immutable revisions and exact identifiers. The announcement
channel closes the gap where FDA has published a current notice that has not yet reached
openFDA enforcement data. Announcements come from FDA's food safety recall RSS feed and
the summary on each recall page it links; FDA's recall table refuses hosted servers.
FDA feed, FDA recall page, and FSIS dataset reads may pass through blendCalc's
fixed-origin protected relay when an official source blocks the Edge runtime. The
worker authenticates to that relay with a dedicated internal header
that remains independent from deployment-protection authorization. The FSIS adapter
reads the source's current `field_*` contract, keeps
active and recently changed notices, and uses conditional validators to avoid
reprocessing an unchanged dataset. FDA recall pages are read as structured
tables when the notice publishes package identifiers in UPC, GTIN, lot-code, or
use-by columns, in a row whose first cell names the codes beside it, or, in a table
without a header, after each cell's own label ("EXP 08/03/27", "LOT #98701524"). A lot
code counts only after a lot label or in a lot column, and only when it contains a digit
and at least three characters. A package date counts only after a best-by, use-by,
sell-by, or expiration label or in a date column, and only when it reads as a date,
including a date without a year, a month and year, and both ends of a range. The words
around a code, footnote marks, and notes beside a date are never stored, a date printed
beside each lot is stored as a date rather than a lot, and a sentence that names codes
only to exclude them ("No other products or lot codes are affected") contributes none.
An announcement's codes to check name its lots and date codes ("Lots 222, 223. Date
codes DEC 21, 2026; DEC 28, 2026").
A barcode counts only inside a UPC or GTIN column or after a UPC,
GTIN, EAN, or barcode label, including each entry of a list that follows the label,
printed unbroken or in groups separated by spaces or hyphens. A few words may separate
the label from its barcode ("UPC code is …", "UPC for QUART: …", "(Canada UPC) …"),
and each entry of a list may open with the package it is on ("Single Can: …; Club 2PK:
…"). The reader looks past those words only when no barcode follows the label directly.
They never cross a sentence or a semicolon, never name another code such as a lot, item,
date, or shipping-case code, never hold a number of five or more digits, and hold a digit
only when a colon ends them ("UPC outer carton (8 pack): …"), so a lot or item number
printed after a label that has no barcode is never read as one. The shortest run of
groups that forms a 12-, 13-, or 14-digit GTIN with a valid check digit wins, so a
number printed after the barcode is not absorbed; an 8-digit GTIN counts only when it
is printed alone. Unlabeled numbers, invalid check digits, and codes printed with a
digit missing remain ignored without hiding the valid entries listed after them, and
the reader never completes a malformed code or reads a shorter code from its middle.
openFDA enforcement records are read for labeled barcodes in both the product
description and the code information, while lots and use-by dates come only from the
code information.

openFDA republishes its enforcement data about weekly. It changes a record in place,
leaving the report date alone, when FDA ends the recall, gives it a recall number, or
corrects it, and it can publish a record more than a week after its report date. The
monitor therefore compares every enforcement record since January 1, 2020 with its
stored copy rather than reading a recent window. A comparison starts when openFDA's
data carries a new date or a new number of records, when the enforcement parser
changes, and at least once a week. Between comparisons a run asks openFDA only for that
date and number. A comparison reads one page a run, newest first. A new recall is
therefore stored by the run that notices the new data, and a recall FDA has ended stops
showing as active within about a day of openFDA publishing the change, whatever its
report date: 22 hourly pages of 500 records today. A record whose stored copy already
says the same counts as observed and is not written again, which leaves its matches and
their reviews untouched.

A recall FDA publishes before giving it a recall number is stored under FDA's event
number. It ends with the status `Replaced by numbered recall` on the last page of the
comparison in which every record openFDA lists for that event has a recall number, so
the numbered records that carry the recall are stored first. A stored recall whose event
openFDA no longer lists stays open.

The announcement and enforcement cursors each record their parser version. A parser
correction deliberately replays recent notices instead of accepting a stale
`not modified` response, and starts an enforcement comparison at once. It also reads
every stored announcement again once from its own recall page, including those the feed
no longer lists. Those re-reads go through the same relay and share a run's limit of ten
recall pages with the feed. They happen only in a run whose feed answered, so FDA gets no extra
requests while it refuses the monitor. A page that can't be read keeps its stored
announcement unchanged, and its failure is named in the run's `error_summary` as
`fda-stored-announcements`, separately from the feed. Stored recalls thus gain the
identifiers an earlier version missed and lose words it mistook for codes. Match policy
is deliberately conservative:

- an exact normalized GTIN can become visible immediately;
- a strong brand, product, and package identity match requires moderation, including
  additional catalog variants when an official notice also contains exact identifiers;
- title-only similarity creates no match;
- lot, use-by, and package evidence stays attached so the UI can ask the user to check
  the current package instead of claiming every package is affected; and
- a closed official notice supersedes current matches without deleting its history.

An exact match does not depend on which was stored first. The monitor matches a notice
against the catalog when it stores or changes the notice, and the database matches a
product against the active notices when the product joins the catalog, becomes active
again, or changes its barcode. One database rule decides both. An exact match ends when
its product is retired, when the product no longer carries a barcode the notice lists,
or when a changed notice stops listing that barcode, and returns if it applies again. A
strong identity match does not depend on the order either. The monitor checks a notice
against every active product when it stores or changes the notice, and each time it
checks an official source it also checks the products added or changed since its
previous check against that source's stored active notices, so a product added later
is proposed at the source's next check without the notice changing. A product saved in
the ten minutes before a check waits for the following one, and a failure in that
matching is retried at the next check without holding back the notices just read. Both
kinds of check follow one database rule, so a product with an exact match for a notice
is never proposed for it this way, and a moderator's decision stands as described
below. A product whose exact match ended can be proposed that way for the same notice.

A moderator's two decisions on a strong identity match last differently when the notice
changes. A confirmation stands until the notice closes, whatever changes in between, so
a recall a moderator confirmed never stops showing because the notice was reworded; its
package check follows what the notice says now. A dismissal stands only while the notice
gives the same product description, package description and code information and the
monitor offers the same evidence for that product. When the notice changes that text,
its dismissals end, and each of those products is reviewed again the next time the
monitor proposes it. When the monitor proposes a dismissed product with different
evidence, the product returns to review. A match still waiting for review keeps its
place in the queue and takes the newer evidence. A closed notice that opens again sends
the matches it ended back to review when the monitor proposes them.

One in-app notification is queued for each person who holds a matched product in the
Fridge or Shopping List, once for each notice: when the match becomes visible, or when
they save a product that is already matched. It is never queued again, including after
it was read or after the product was removed and saved again. No screen, email or push
reads these queued records; a person sees a recall as the notice on the food itself.

An official notice does not modify the product record or imply that products without a
match are safe. Active exact identifiers are checked independently during barcode lookup,
so a user can receive an attributed official warning even when no catalog or provider
product exists. That safety-only result never fabricates a food record or nutrition.
Catalog-backed foods continue to use exact or confirmed matches; saved private foods can
receive current exact-barcode notices during server hydration. Public product responses
include notices only for products that independently satisfy the public catalog contract.
Raw source payloads, private match evidence, moderator identity, and per-user delivery
state remain outside public reads.

## Catalog Security Boundary

Authenticated users may read their own submissions. Guest calculator reads receive
only server-projected public foods, never private custom foods, account safety
preferences or intake history. Browser clients cannot publish, review, reject, or
mutate canonical catalog rows.
Publication and enrichment use transactional server-only database functions. Revisions
are append-only, stale approvals cannot overwrite a newer revision, and public reads
exclude submitters, private evidence, raw provider payloads, and reviewer identities.

See [data architecture](data-architecture.md) for how account data and shared
food records stay separate.

## Moderation

The 51st moderator-rejected shared-product submission pauses public product
sharing for six calendar months. Automated declines do not increase that count.
See the [schema](supabase-schema.md), [database testing](database-testing.md)
and [moderation guide](moderation.md) for maintenance and review.

Pending product submissions appear on `/moderation` for moderators and admins. Review
every required evidence photo against the entered serving and nutrient values before
approval. A reused trusted front image remains visible with its attribution and saved
placement beside the current nutrition-label and barcode evidence.

- **Approve:** publishes the submitted label as `community-reviewed` and appends a
  revision. Existing-product updates also preserve the superseded revision and
  structured before/after fields.
- **Approve image:** if the submission has a front-package image, the moderator can
  review the automatic card placement and adjust it when needed. Approval copies that
  image into public product image storage and records it in `food_image_assets`,
  including the accepted fit, crop, zoom, clockwise quarter-turn rotation, placement
  method, algorithm version, and confidence. Automatic placement never bypasses image
  approval. Once approved, the image can become canonical automatically only when the
  product does not already have an eligible canonical front image.
- **Trusted source image placement:** when an exact-barcode provider supplies a new
  licensed front image, the server caches it with the honest Full image default and
  schedules bounded automatic placement: a hosted model locates the printed product
  name, with server text recognition standing in when the model is unavailable, and a
  daily pass revisits photos still unplaced or placed by an older reader
  ([Moderation](moderation.md#image-placement)). A confident result produces reusable
  crop metadata for the shared circular card viewport; uncertain detection leaves the
  centered product fallback, with padding for unusually narrow images, for a moderator
  to adjust. A result may update only unapproved placement metadata nobody changed
  meanwhile; it does not verify the product, approve a community image, or overwrite a
  moderator-approved crop.
- **Canonical image admission:** every shared product may have one selected canonical
  front image. An eligible selected image remains stable; later imports stay available
  as candidates instead of silently replacing it. If the selected image is retired, the
  database promotes the next exact licensed or moderator-approved candidate. Public API
  reads expose only the selected canonical front image and still require complete asset
  redistribution metadata.
- **Reject:** retains the private user ingredient, records the review note, and does not
  publish a shared product.
- **Submission pause:** moderator-rejected submissions are counted cumulatively in
  `user_catalog_submission_enforcement`. Rejection 51 starts a six-calendar-month pause
  on new public catalog submissions. Automated validation declines do not count. A new
  rejection after an expired pause starts another six-month pause, while private food
  tracking remains available.

## Submission And Moderation Improvement Plan

The current schema already gives us useful pieces: private custom foods, shared product
submissions, approved shared products, observations, field provenance, conflicts,
validation reports, evidence photos, and rejection blocks. New catalog features should
use those pieces first.

### Intake Outcomes

When a user tries to share a barcoded manual entry, route it into one of these clear
outcomes:

1. **Private save only:** no valid barcode, no consent, or a conflicting barcode has
   been explicitly removed. A user-authored identity must never remain attached to a
   verified barcode for private saving.
2. **Already in catalog:** barcode exists and submitted data matches the active shared
   product. Tell the user it already exists; do not create a duplicate submission.
3. **Catalog update request:** barcode exists, but the user’s data has meaningful
   differences. Let the user submit evidence, send it to moderation, and keep their
   private ingredient unchanged.
4. **Trusted source auto-accept:** barcode has an exact source match, each source record
   passes DB-backed internal validation, and submitted data matches closely enough.
   Publish without human review and keep field provenance.
5. **Human review:** unknown label, same-product source disagreement, or missing
   confidence. Require package, nutrition label, and barcode evidence.
6. **Evidence-aware divergence:** an exact-GTIN submission that materially differs from
   the current product becomes a correction when it includes the required current
   package evidence. A definite identity contradiction without that evidence remains
   private and does not create ordinary review work.

### Suggested Checks

- **Barcode:** valid GTIN format, duplicate active product, duplicate pending
  submission, trusted-source match, and source mismatch.
- **Identity:** product name similarity, brand similarity, category similarity, and
  ingredient list similarity.
- **Serving:** positive serving weight, unit consistency, and volume/weight consistency
  when both are present.
- **Nutrients:** required nutrients present, typed `0` accepted as real data, no
  negative values, child nutrients not greater than parent nutrients, and extreme values
  flagged.
- **Source agreement:** compare identity, explicitly reported source servings, and
  commonly reported nutrients independently. Missing fields remain unknown rather than
  becoming zero or a conflict.
- **Evidence:** front package, nutrition label, and barcode photos required for unknown
  labels, catalog update requests, and source disagreement.
- **User history:** repeated human rejections pause sharing, but silent machine blocks
  should be tracked separately unless we explicitly decide they should count.

### Auto-Accept Candidates

- Exact trusted barcode source match with no material conflicts.
- Existing shared product match with no changes.
- Missing optional nutrients filled from a trusted source without changing user-entered
  required label data.

Provider records are observations, not whole-product winners. A field that violates a
DB-backed nutrient relationship is excluded without discarding unrelated valid fields
from that source, and so is a value the food cannot hold: more of one nutrient than the
food weighs, or more energy than pure fat holds. An excluded value opens no conflict.
Material USDA/Open Food Facts disagreements require current package
evidence; low differences remain measurable without manufacturing moderator work.
Source publication and modification dates stay attached to the values under review.
The existing canonical revision remains available while a correction waits.

Exact USDA nutrient IDs are promoted automatically because FoodData Central and the
canonical nutrient catalog share those identifiers. The database also requires the
canonical unit and an exact USDA source reference before restoring missing legacy
lineage. This automation does not approve semantic name matches, conflicting values,
incomplete required nutrition, or a provider whose redistribution policy is unresolved.

Explicit nutrient qualifiers follow a separate path from numeric nutrition. Statements
such as `<1 g` and `not a significant source` retain their exact source, native serving
basis, mapping decision, and observation. They may satisfy a required-field publication
check only after attribution and canonical review, but they never become zero, their
upper bound, or an estimated per-100g value. Provider omission alone remains unknown.

Canonical serving publication stores both the complete package serving and its exact
gram-weight field as provenance from the same observation. This keeps household labels,
normalized serving rows, and blendCalcAPI publication readiness aligned instead of
blocking a valid product because only the numeric serving path was recorded.
Exact package-volume servings follow the same provenance rule without requiring or
inventing grams.

The same relationship validation runs before external barcode nutrition reaches
manual-entry autofill or legally permitted exact-source observation storage. Invalid
child values are omitted. If validation rules are unavailable, nutrition fails closed
while usable non-nutrition identity fields remain available.

Privacy-safe operational metrics distinguish field selection, internal invalidity,
cross-source disagreement, submitted-label disagreement, and moderator-confirmed label
correction. They never assign one blanket accuracy score to an entire provider, and a
disagreement alone does not declare which source is wrong.

### Auto-Block Candidates

These should not show as normal moderation rows unless we intentionally want moderators
to audit them:

- Barcode belongs to an existing catalog product, but the submitted name/brand/category
  is clearly unrelated.
- Barcode has a trusted source match, but the submitted nutrients differ materially;
  require current package evidence and route it as a correction rather than assuming
  the magnitude proves the submission is wrong.
- Submission appears to reuse a barcode for a different product.
- Required evidence is absent after the flow already told the user it is required.

### Schema Note

Normal `rejected` submissions count toward the 51st-rejection sharing suspension.
Historical `auto_declined` rows remain non-punitive audit records. New same-GTIN
differences are not assigned that status based on value magnitude; they either become
evidence-backed corrections or remain private when correction evidence is missing.

Current server behavior compares new barcoded submissions against an active shared
product before deciding the outcome:

- matching catalog data returns `already-available` and does not create a new
  submission;
- meaningful differences become a pending catalog update request with evidence;
- material same-GTIN changes with complete current-package evidence become pending
  catalog corrections; identity contradictions without that evidence stay private.

## Verification Rules

Current automatic checks reject:

- invalid or missing barcodes
- blank product names
- missing nutrient data
- negative or non-finite nutrient values
- non-positive serving weights
- fiber or sugar values greater than total carbohydrates

These checks identify malformed data; they do not prove that a manually entered label is
truthful. Human review and complete image evidence remain required when USDA cannot
verify the barcode.

## Nutrition Completeness Flow

Packaged products and generic foods use different evidence paths:

1. Exact barcode lookup checks the blendCalc catalog/cache first.
2. Missing packaged-product fields are filled independently from active legal sources.
   USDA nutrition stays authoritative when reported; another source may supply only an
   image, category, or serving.
3. Generic search can return active national dataset records. These keep their original
   food/preparation identity and are not automatically merged into a packaged barcode
   product.
   Import-enabled releases remain operationally incomplete until their canonical import
   completion time and exact source-file SHA-256 are present. An AAL2 data-operations
   preview/apply workflow may fill only those missing facts and must clear the owning
   health occurrence; it does not change imported foods or publication policy.
4. A database-backed completeness profile checks whether required nutrients are
   reported. It does not change missing, trace, or unmapped values into zero.
5. Optional label recognition may suggest missing packaged-label values, but the user
   must review and confirm them. A private background job receives only a bounded
   temporary crop and retains only structured suggestions; it does not create catalog
   evidence. A `% Daily Value` is never read as a nutrient amount, and unreadable text
   never becomes zero. Confirmed values remain user-label observations and follow normal
   moderation rules if shared, while any required moderation photo is selected and
   retained through the separate evidence flow.

Every accepted nutrient keeps its own source and source reference. Product-level field
provenance separately records product name, brand, nutrition, image, category, serving,
ingredient, allergen, trace, precautionary-statement, label, additive, package, and
source-metadata fields. A fuller
secondary record may supplement missing fields but cannot silently overwrite an
authoritative reported value or zero.

Source adapters assign food identity from their own reviewed contracts. Exact GTIN or
brand evidence may independently identify a packaged product, but an unrecognized
provider datatype does not. Unclassified records remain explicitly unknown and are
excluded from packaged-label and authoritative-generic completeness conclusions until
their adapter or canonical review supplies an identity.

## Product Identifier QR Codes

The scanner supports uncompressed GS1 Digital Link product QR codes containing
application identifier `01` and a valid GTIN-14. The app extracts that GTIN locally and
then uses the normal DB-first barcode lookup. It does not request the scanned URL. Lot,
serial, expiration, query, and fragment data are removed before the safe product-level
reference is stored. GS1 is therefore identifier provenance, not nutrition-source
provenance.

## Source Lifecycle

Provider availability and legal status are checked before benchmarks or runtime
integration. FoodRepo retired on 2026-02-28, so its source row is disabled and the
planned benchmark is recorded as not run rather than misreported as poor coverage.
Active providers must be tested on the same representative barcode sample before source
priority changes.

## QA Moderation Fixtures

Create clearly marked pending submissions in the disposable local test database without
calling outside product APIs. Run `npm run db:test -- start` first so the local credentials
and seeded moderator account exist:

```sh
node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_catalog_submission.mjs seed moderator@example.com
```

This creates one complete-but-questionable submission and one submission with missing
evidence. QA fixtures display review flags and cannot be approved, so use the Reject
action to exercise the moderation flow safely. Remove leftover fixtures with:

```sh
node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_catalog_submission.mjs cleanup moderator@example.com
```

Create fake image-review submissions for the moderated product image flow in the same
disposable local database:

```sh
node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_image_moderation_submission.mjs seed moderator@example.com
```

This creates one image-addition fixture and one image-adjustment fixture with private
front-package, nutrition-label, and barcode evidence. These fixtures are approvable so
the public image-publish path can be tested; reject them if you only need to check the
moderation UI. Remove unapproved leftovers with:

```sh
node scripts/operations/environment/run_test_command.mjs -- node scripts/qa/catalog/seed_image_moderation_submission.mjs cleanup moderator@example.com
```
