# Normalized Food Nutrients

This guide explains how blendCalc stores nutrient values, converts serving
sizes and preserves missing information.

Food records retain their source snapshot for reconstruction and audit.
`food_nutrient_measurements` is the authoritative application query model for nutrient
values on their exact reported mass, volume, or serving basis. `food_nutrients` remains
the backward-compatible per-100g projection and contains only values that have an exact
mass basis. A missing normalized row remains missing; readers do not silently recover
it from legacy embedded JSON or invent a mass conversion.

## Quick Navigation

| Need                           | Sections                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Understand canonical ownership | [Data Ownership](#data-ownership) and [Synchronization](#synchronization)                                           |
| Read nutrient data             | [Application Reads](#application-reads), [Access Control](#access-control), and [Example Queries](#example-queries) |
| Change the model safely        | [Change Workflow](#change-workflow)                                                                                 |

## Data Ownership

- `nutrient_definitions` owns canonical nutrient identity, number, name, unit, and
  display/reference metadata. No food snapshot can rename, recode or change the unit
  of a nutrient that already exists. Only a USDA or Open Food Facts record the server
  fetched and stored can add a nutrient that is new to blendCalc. Its name is still the
  provider's wording, so it is stored with `label_reviewed` false until a forward
  migration gives it a label name and sets the flag. Until then the list of nutrients a
  person can track, search and set goals for (`getNutrientCatalog`) leaves it out, and
  `npm run nutrients:label-review` lists it for catalog upkeep. It stays out of the
  entry form until a reviewed classification adds it. A fridge or shopping-list
  placement, a personal food and an entered label add nothing: a value for a nutrient
  blendCalc does not know stays in that food's saved JSON and has no normalized row.
- A definition's name reads the way a nutrition label names the nutrient (Calories,
  Total Fat, Dietary Fiber, Zinc), because it is what people read wherever no display
  profile supplies a label. A nutrient that never appears on a label keeps its
  scientific name in sentence case (Beta-carotene, Trans-lycopene, Free choline), and a
  fatty acid its short form (SFA 16:0, PUFA 22:6 n-3 (DHA)). A qualifier follows the
  name in parentheses, as in Vitamin A (RAE). A label name is never given to two
  definitions. Source codes stay
  in `nutrient_number`; a source's own wording is not copied into a reviewed name. A
  nutrient a provider record adds keeps the provider's wording only while
  `label_reviewed` is false.
- One compound has one definition. A source's nutrient code is its own, not another
  source's number: a national dataset value reaches a definition only through an
  approved `nutrient_source_mappings` row for that dataset, and a matching number is at
  most a mapping proposal for review. A dataset that reports a compound blendCalc
  already defines maps to that definition instead of adding its own.
- The database holds every reviewed name to that rule: it refuses a name with
  reference-database wording, which always contains ", " ("Zinc, Zn", "Carotene,
  beta"), and a name another reviewed definition already holds in any letter case. An
  entry-form label (`nutrient_manual_entry_fields.display_label`) is refused with ", "
  as well.
- `food_nutrient_measurements` owns one exact-basis value for exactly one parent:
  fridge or shopping-list item, custom food, pending shared-product submission, active
  shared product, shared-product revision, or source observation.
- `food_nutrients` owns the compatible per-100g projection for those same parents when
  the source value is already per 100g or has an exact reported gram basis.
- `food_nutrient_qualitative_evidence` owns explicit source statements such as `<1 g`
  or `not a significant source`. These rows are evidence, not exact nutrient amounts,
  and never enter nutrition calculations.

An exact nutrient basis is one of:

- mass, such as `100 g`;
- volume, such as `100 mL` or `1 tbsp`;
- one source-defined serving, such as `2 cookies` or `1 bottle`.

Volume and source-defined servings are never projected into grams without an exact
serving weight or an active, reviewed, product-specific mass-volume conversion policy
linked to the same source observation. Product names, categories, and assumptions such
as “water equals 1 g/mL” are not conversion evidence.

Each value retains reported-versus-derived status, source/reference, confidence, and an
exact selected source observation when canonical provenance supports one. The schema
map owns the column list and relationships; this document owns how those rows are
created and consumed.

A value saved with a list item, a personal food or a pending submission arrives with
the source and confidence its request states, and the database never stores a verified
confidence for it. An exact-basis row keeps the stated origin; a per-100g row or a
serving without supporting evidence is stored as `user-reported` for a `user-label`
source and otherwise as `unknown`. The catalog confirms one case instead: a list item's
value or serving equal to one the active shared product it is linked to holds (the same
amount, unit and basis for a nutrient; the same label and measures for a serving) takes
that product's source, reference and confidence. A personal food never takes catalog
lineage or trust from its saved JSON.

A saved list item linked to an active product is shown with that product's nutrients
and servings, so its card, Nutrition details and Mix use the numbers the product's
trust describes. Values the person saved on the item stay in their record but are not
shown while the link lasts.

## Synchronization

One save function, `private.save_food_nutrition`, rebuilds a parent's rows from its
food JSON: nutrients, servings, native measurements, then qualitative statements, each
with the default source, reference and confidence its parent row gives. Each parent
table has one trigger that calls it whenever the nutrition JSON or relevant provenance
metadata changes, so an update that changes only provenance rebuilds every family, not
just some. The per-100g synchronization keeps an independently reported 100g value as
reported. For any other native basis, it creates a
secondary projection only when an exact mass conversion exists: a mass unit, a verified
product-specific mass-volume policy, or the matching source serving's exact gram
weight. The projection is marked `derived` with `exact-native-basis-to-100g`; the
original package measurement remains unchanged and authoritative. This covers browser
writes, moderation approval, catalog revisions, and future server-side imports.
Deleting a parent deletes both forms through foreign-key cascades.

The migration also backfills all existing food snapshots.

Qualitative statements synchronize independently from numeric measurements. An exact
numeric value for a nutrient takes display and calculation priority. A bounded statement
retains its upper limit and native basis, while an unquantified statement retains only
the source wording. Removing the statement returns that nutrient to unknown; it does not
create a zero. Only attributed, canonically mapped, reviewed qualitative evidence may
satisfy blendCalcAPI publication completeness, and only while its source policy
explicitly permits API redistribution. Reviewed package-label evidence can complete the
app's safety and nutrition context while remaining withheld from blendCalcAPI.

blendCalcAPI v1 keeps its mass-normalized `amountPer100g` contract. When that value is
calculated from an exact native serving, the response marks the normalized value as
`derived`, retains the package observation's reported status under
`quality.sourceValueStatus`, scales any retained standard error by the same exact
factor, and exposes `exact-native-basis-to-100g` as the derivation method. A native
serving without exact mass evidence returns no per-100g amount.

blendCalcAPI exposes accepted qualitative evidence with `amountPer100g: null`, its
explicit value status, and `quality.reportedLimit`. This lets consumers distinguish
`<1 g`, present-but-unquantified, reported zero, and genuinely missing data without
using a bound as an exact value.

Barcode imports canonicalize enabled nutrient aliases before persistence. The
`20260727120000_canonical_barcode_nutrient_mappings.sql` corrective migration applies
the same database-reviewed equivalences to existing list items, custom foods, catalog
submissions, catalog products, revisions, and source observations. Reported values and
units are preserved; duplicate aliases yield to an already-present canonical nutrient.

Source nutrient mappings are active only after a source identifier or exact source key
and unit receive an explicit human decision or match a versioned source-controlled
deterministic rule. Taxonomy and name similarity can suggest a candidate for review, but
cannot mark a nutrient canonical. A deterministic rule records the exact provider key,
canonical nutrient, evidence reference, and immutable system decision; runtime service
credentials cannot create one. Runtime mapping requires the exact normalized source
unit; a different unit requires a reviewed nutrient-specific conversion that is itself
eligible for automatic use. Legacy semantic mapping metadata remains noncanonical
lineage rather than being deleted or silently trusted.

The deterministic-rule migration evaluates the complete pending-review snapshot before
future candidate triggers take over. It records one approved-or-skipped result per
mapping plus reconciled run totals. A skipped mapping remains disabled and records
whether it lacked an exact rule, lacked an eligible reviewed conversion, or changed
state before approval; a backfill never upgrades confidence or name similarity into
identity evidence.

The initial Open Food Facts corpus is deliberately key-and-unit specific. It includes
direct named nutrients supported by the provider's maintained field inventory and an
existing canonical definition, while broad totals, ratios, pet-food proximate fields,
stereochemical aliases without provider documentation, and apparent parent/component
matches remain human review. The source unit is normalized through the same canonical
aliases used by ingestion before a rule or reviewed conversion may match.

Open Food Facts `vitamin-k` is the Vitamin K a label declares. Since December 27, 2026
a deterministic rule maps it, in grams or micrograms, to BlendCalc's Vitamin K
(nutrient 1185, USDA 430, phylloquinone); grams convert through a reviewed UCUM path.
Menaquinone-4 (1183) and dihydrophylloquinone (1184) stay separate nutrients that no
label key maps to automatically.

A semantic candidate enters human review only after a trusted product lookup has
reported its exact provider key and unit. Candidates a provider taxonomy suggests stay
pending, outside the queue, until a product uses them.

Exact provider identifiers, source-controlled deterministic keys, and dataset mappings
continue through the automated path and never become routine human work. A semantic
candidate receives a stable mapping UUID and remains disabled with `pending_review`
status. An AAL2 admin or developer may open its focused data-operations route, search
the visible compatible choices, choose only a nutrient with a reviewed unit path, cite
identity evidence, and approve it as `moderator_verified`; or exclude it. Human and
deterministic decisions are both immutable and identify their actual actor type.
Approval affects future normalization and deliberate reprocessing, not historical
values through an implicit rewrite.

## Application Reads

The child rows own each stored food's nutrition. The application fills the
source-neutral `FoodItem.foodNutrients` contract from `food_nutrient_measurements`,
`nutrientQualitativeFacts` from `food_nutrient_qualitative_evidence`, and
`foodServings`, with the serving size its primary row names, from `food_servings`. The
copy of these fields inside a food's saved JSON is never read for them, and there is no
fallback to the legacy per-100g table. This applies to:

- fridge and shopping-list items
- saved custom foods
- catalog submissions, in the moderation queue, the pending submission list and the
  account data export
- shared catalog products returned by barcode lookup or search, and the products that
  submission admission, provider re-checks and correction handoffs compare against

Readers that show or compare saved records, such as the account data export, the
correction handoff, submission admission and provider re-checks, replace only these
fields and keep every other saved key, such as a serving weight the person set. A food
prepared for the app instead drops a custom serving when it has no serving rows. A
serving weight in grams is the one the person set, else the primary serving row's gram
weight, else a serving size stated in grams; a serving size in another unit, such as
`2 tbsp`, is never read as grams. The account data export writes nutrient units for
display, such as `mcg`, because stored rows name micrograms with a capital Greek Mu
(`ΜG`) that reads as milligrams.

Reads are batched by parent ID and nutrient definitions are fetched once per batch.
Each batch is read in pages ordered by row ID, so a list whose foods hold more nutrient
rows than one API response carries still returns every value.
Nutrition details and Mix scale each value only through a compatible exact basis:
grams for mass, milliliters for volume, or serving multipliers for source-defined
servings. Packaged foods open on their primary reported serving. A secondary 100g view
is available only when every displayed nutrient has an exact path to mass. A count such
as one cookie is not treated as one gram. An exact package volume may be the primary
serving without any gram value; Mix uses that native volume only when the nutrient basis
is compatible.

An empty normalized result is an empty nutrient set, not permission to substitute an
embedded snapshot, invent zeroes, or copy values from a similar food. Migration and
backfill work must populate applicable rows before readers depend on a new normalized
field.

### Carbohydrate With And Without Fibre

Sources state carbohydrate on two bases. US and Canadian sources and labels include
fibre (`1005`, Total Carbohydrate). UK and EU sources and labels leave it out; that is
a different nutrient, stored as `799001` and named `Carbohydrate`, the word those
packs print. The app shows one Carbs figure:

- A reported Total Carbohydrate is used as it is.
- A food with only the figure without fibre gets Total Carbohydrate added at the read
  boundary (`withDerivedTotalCarbohydrate`), so every food has one Carbs figure and
  recipe totals add like with like. With a known fibre amount on the same basis the
  total is their sum, marked `derived` with the method
  `available-carbohydrate-plus-fibre`. With fibre unknown the total is the figure
  without fibre, marked `estimated` with the method
  `available-carbohydrate-fibre-unknown`, because the true total is at least that much.
- The `alternate_basis` row in `nutrient_equivalences` makes the figure without fibre
  count as Carbs wherever a food has no total, and keeps it from being listed a second
  time beside one. It applies whichever source the value came from, because a saved
  copy of a food does not keep the source tag of each nutrient.
- The list of nutrients a person can track, search and set goals for
  (`getNutrientCatalog`) leaves out a nutrient that is only an `alternate_basis` of
  another, so Mix offers one carbohydrate.
- A barcode product from Open Food Facts is read by the countries it is sold in
  (`getCarbohydrateLabelBasisForMarkets`). Sold in the United Kingdom or an EU member
  state and not in the United States or Canada: the reported carbohydrate is stored as
  `799001` and Total Carbohydrate is derived from it. Sold in the United States or
  Canada only: the figure is Total Carbohydrate as reported. Sold in both, in neither,
  or with no country recorded: the figure is left as reported. The decision is kept
  as `carbohydrateLabelBasis` (`without-fibre`, `with-fibre` or `unknown`) in the
  product's source metadata whenever the source lists a country.
- The entry form for a food that carries `799001` shows that field, under its
  database name, in the place of Total Carbohydrate, so the person compares the same
  figure the pack prints. The form never holds the derived total: it is removed when a
  food or scan loads and worked out again from the entered carbohydrate and fibre
  when the form saves and when its checks run.
- Sugars, sugar alcohols and starch are checked against `799001` by their own
  `nutrient_relationship_rules` rows, which mirror the Total Carbohydrate rules but do
  not require the parent. Fibre is not part of `799001` and has no rule against it.

UK CoFID additionally publishes starch, sugars and carbohydrate as monosaccharide
equivalents, which weigh more than the carbohydrate itself (white sugar is published as
105 g per 100 g). `restate_cofid_carbohydrate_by_weight` restates them by weight:
starch divided by 1.10; sucrose, lactose and maltose divided by 1.05; glucose, fructose
and galactose unchanged. Total sugars and carbohydrate lose exactly what their measured
components lost. Each restated row keeps the published figure in
`metadata.sourceAmountPer100g`, records `sourceExpression` and `derivationMethod`, and
reads as a `derived` value. Total sugars with no measured sugar breakdown cannot be
split; they keep the published figure and are marked
`not-converted-no-sugar-breakdown`. The import calls the function after loading the
published values and before the dataset goes live, and running it again changes nothing.

Saved recipes intentionally retain their embedded composition snapshots. Loading a saved recipe
continues to reproduce what the user saved rather than silently changing historical
recipe nutrition when catalog data changes.

## Access Control

- Users can read normalized rows owned by their account.
- Authenticated users can read nutrients for active shared products.
- Pending submissions, source observations, and revisions remain server-only unless the
  row belongs to the submitting user.
- Browser roles cannot directly insert, update, or delete normalized rows.

The trigger functions use `security definer`, an empty `search_path`, and revoked
execute privileges so clients cannot invoke the synchronization path directly.

## Example Queries

Find the current user's custom-food protein measurements with their exact basis:

```sql
select
  custom_foods.food ->> 'description' as food_name,
  food_nutrient_measurements.amount,
  food_nutrient_measurements.unit_name,
  food_nutrient_measurements.basis_kind,
  food_nutrient_measurements.basis_quantity,
  food_nutrient_measurements.basis_unit_key,
  food_nutrient_measurements.basis_serving_label
from public.food_nutrient_measurements
join public.custom_foods
  on custom_foods.id = food_nutrient_measurements.custom_food_id
where food_nutrient_measurements.owner_user_id = auth.uid()
  and food_nutrient_measurements.nutrient_id = 1003
order by food_nutrient_measurements.amount desc;
```

Find active shared products high in fiber:

```sql
select
  shared_products.product_name,
  food_nutrients.amount_per_100g,
  food_nutrients.unit_name,
  food_nutrients.source,
  food_nutrients.confidence
from public.food_nutrients
join public.shared_products
  on shared_products.id = food_nutrients.shared_product_id
where shared_products.status = 'active'
  and food_nutrients.nutrient_id = 1079
order by food_nutrients.amount_per_100g desc;
```

## Change Workflow

Nutrient schema changes follow the migration, verification, deployment, type-generation,
backfill, documentation, and QA workflow in
[`database-testing.md`](database-testing.md),
[`supabase-schema.md`](supabase-schema.md#update-checklist), and the authoritative
database rules in [`dev-rules/dev-rules.md`](dev-rules/dev-rules.md). Do not maintain a
second command sequence here.
