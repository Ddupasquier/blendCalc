# Supabase Schema

This document is the plain-language map of the app-owned Supabase schema. The source of
truth remains the migrations in `supabase/migrations/` and the generated types in
`src/lib/types/database.types.ts`; update this file whenever tables, relationships,
policies, or core data ownership changes.

## Schema Navigation

| Domain                                                                                        | Tables and registries                                                                                                                                    |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Core User Data](#core-user-data)                                                             | `profiles`, `user_tutorial_preferences`, `user_food_preferences`, `user_compatibility_rules`, `mix_preferences`                                          |
| [Mix Goals](#mix-goal-presets-and-active-goals)                                               | Stable system presets, immutable versions, private user presets, and normalized active nutrient goals                                                    |
| [Ingredient Lists and Saved Mixes](#ingredient-lists-and-saved-mixes)                         | `user_food_list_items`, `custom_foods`, `saved_drinks`, `ingredient_provenance_options`, `app_issue_codes`                                               |
| [Nutrients and Validation](#nutrient-definitions-values-and-validation)                       | `nutrient_definitions`, `food_nutrients`, `nutrient_manual_entry_*`, `nutrient_relationship_rules`                                                       |
| [Product Sources and Servings](#product-reference-data-and-serving-measures)                  | `product_data_sources`, source metrics/mappings/conversions, serving measures, `food_servings`                                                           |
| [Shared Product Catalog](#shared-product-catalog-and-barcode-flow)                            | submissions, products, revisions, observations, provenance, resolution policy, source-field coverage, images, caches, and submission blocks              |
| [Compatibility and Allergens](#compatibility-allergens-and-dietary-restrictions)              | tags, conflict rules, product facts, preference options, and API observations                                                                            |
| [Food Categories](#custom-food-category-reference)                                            | category options, source observations, canonical mappings, and reusable food-symbol fallbacks                                                            |
| [Catalog Monitoring and Food Safety](#catalog-monitoring-and-food-safety)                     | Product revalidation, immutable provider snapshots, official recall evidence, conservative product matches, delivery history, and source document checks |
| [Moderation](#moderation-and-access-control)                                                  | roles, account moderation, action logs, email delivery, blocked signups, and image-policy acceptance                                                     |
| [Operational Analytics](#operational-analytics)                                               | Private daily Vercel page-view, visitor, login, logout, and reload aggregates                                                                            |
| [Request Security](#request-security-and-least-privilege)                                     | Private request quotas, deny-by-default grants, and protected maintenance functions                                                                      |
| [Nutrition Completeness and National Datasets](#nutrition-completeness-and-national-datasets) | completeness profiles, generic foods, exact source identifiers, CNF, CoFID, and future national food datasets                                            |
| [Product Source Policies](#product-source-policies)                                           | source evaluations and source-specific lifecycle policy                                                                                                  |
| [Database Functions](#rpc--database-functions)                                                | Shared trigger helpers, validation, search, publication, and API read functions                                                                          |
| [Rehearsal Export](#rehearsal-export-boundary)                                                | Explicit versioned read views, isolated owner/reader roles, and migration receipts                                                                       |
| [Storage](#storage-buckets)                                                                   | Private avatar and product-submission evidence buckets                                                                                                   |
| [Schema Update Checklist](#update-checklist)                                                  | Required migration, documentation, type, backfill, and test work                                                                                         |

## Schema Rules

- Auth accounts live in Supabase Auth (`auth.users`). App data lives in `public`.
- User-owned tables reference `auth.users(id)` and use RLS so users only read or mutate
  their own rows.
- Shared/reference tables are readable by authenticated users when the data is safe to
  expose, but writes should go through server-only scripts, migrations, moderation
  tools, or service-role code.
- API-observed reference data keeps provenance (`source`, `sources`, `source_count`,
  timestamps, raw payloads, or observations) so we know where it came from and how
  trustworthy it is.
- Nutrition, compatibility, and category UI should render from DB-backed
  definition/catalog tables, not hardcoded component constants.
- Browser-facing roles receive only the table and function privileges required by an
  intentional RLS or RPC access path. New public objects are deny-by-default.
- Security-definer functions use a controlled search path, derive user ownership from
  `auth.uid()` when user-scoped, and receive explicit role grants rather than inheriting
  PostgreSQL's default public execution privilege.
- RLS policies call `auth.uid()` and the other request helpers through a scalar
  subquery, such as `user_id = (select auth.uid())`, so PostgreSQL evaluates them once
  per statement instead of once per row.
  `supabase/tests/database/policy_auth_initplan.test.sql` fails for a bare call in a
  `public` policy.
- Extensions live in the `extensions` schema, never `public`. A function with an empty
  search path names extension functions with that schema, such as
  `extensions.similarity`.
- Every foreign key has an index that reaches all of its rows, so deleting a parent never
  scans the child table. A nullable reference may index only its filled rows with
  `where <column> is not null`; a partial index for open or pending rows does not count.
  Foreign keys into curated catalogs and append-only history that no runtime path
  deletes stay unindexed, because their joins reach the parent's primary key.
  `supabase/tests/database/database_index_hygiene.test.sql` lists those exceptions and
  fails for any other unindexed foreign key.
- No index repeats the leading key columns of another index; the same database test
  enforces it.

## Core User Data

| Table                               | Primary Key | Owner Scope              | Purpose                                                                                                                                                        | Key Relationships                                                      |
| ----------------------------------- | ----------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `profiles`                          | `user_id`   | One row per auth user    | Display/profile data, appearance and delight preferences, avatar metadata, and avatar policy state; deleted by account data deletion while the Auth user stays | `user_id → auth.users.id`                                              |
| `user_ad_free_access`               | `user_id`   | One row per auth user    | Trusted, finite ad-free access; expired/revoked grants do not apply                                                                                            | `user_id → auth.users.id`, cascading deletion                          |
| `marketing_email_topics`            | `topic_key` | Shared reference catalog | Active optional promotional-email categories and user-facing explanations                                                                                      | Referenced by current choices and history                              |
| `user_marketing_email_preferences`  | Composite   | One row per user/topic   | Latest explicit promotional-email choice, consent-copy version, and source; missing rows mean not subscribed                                                   | User and marketing topic                                               |
| `marketing_email_preference_events` | `id`        | Append-only user history | Evidence of effective promotional preference changes without copying Auth email addresses                                                                      | User and marketing topic                                               |
| `user_tutorial_preferences`         | `user_id`   | One row per auth user    | Tracks tutorial version and completion state; the legacy reminder field is retained only for backward compatibility and no longer schedules onboarding         | `user_id → auth.users.id`                                              |
| `user_food_preferences`             | `user_id`   | One row per auth user    | Optional unit system, allergens, dietary restrictions, nutrient priorities, and default serving preference                                                     | `user_id → auth.users.id`                                              |
| `user_compatibility_rules`          | `id`        | Many rows per auth user  | Server-derived exact resolution state for saved allergen and dietary preferences                                                                               | User, active policy version, optional canonical tag/term/alias/mapping |
| `mix_preferences`                   | `user_id`   | One row per auth user    | Versioned Mix draft state, goal-configuration source, goal basis, and validated section presentation                                                           | User, optional system preset version, optional private user preset     |

### `profiles`

Stores app-facing profile information. Email should not be copied here.

| Table      | Documented columns                                                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles` | `user_id`, `display_name`, `bio`, `appearance_theme`, `cheeky_messages_enabled`, `avatar_path`, `avatar_alt_text`, `avatar_moderation_status`, `avatar_policy_acknowledged_at`, `created_at`, `updated_at` |

Notes:

- Profile bios are optional and limited to 150 characters by the table constraint and
  owner-scoped save function.
- `MFA_REQUIRED` is the stable authentication code returned when an elevated action
  requires an AAL2 session. Friendly wording remains in the application message
  catalog.

- `display_name` is required and auto-filled with a safe `User##########` style value if
  the user has not chosen one.
- `bio` is optional. The currently deployed database contract retains its legacy
  300-character ceiling while the application and server validate the new 150-character
  product limit. A later contract migration may trim legacy values and tighten the
  database only after the compatible application is live on `main`.
- `appearance_theme` is constrained to `system`, `light`, or `dark` and defaults to
  `system`.
- `cheeky_messages_enabled` backs the user-facing `Playful messages` preference for
  occasional secondary copy, defaults to `true`, and remains user-disableable.
- Avatar files live in the private `profile-avatars` storage bucket under the user id
  folder.
- Profile fields are updated through narrow authenticated functions that derive the
  owner from `auth.uid()` and validate only the field family they own. Browser clients
  still cannot update the table directly.
- Avatar bytes and policy-acceptance evidence remain trusted-server writes. An avatar
  can become current only when `save_current_user_profile_image` finds matching policy
  evidence for the same authenticated owner, exact private Storage path, and policy
  version.

### Advertising access

`user_ad_free_access` contains `user_id`, finite `expires_at`, nullable `revoked_at`,
`created_at` and trigger-maintained `updated_at`. Its user primary key also indexes the
only account lookup. Auth deletion cascades; no email, payment token or food data is
copied. An absent, expired or revoked row means ad-supported, not paid access.

Authenticated callers can select only their own row through RLS and cannot insert,
update or delete grants. Anonymous callers have no table/RPC privileges. Trusted
service work owns writes. `read_current_user_advertising_access()` is an authenticated,
security-invoker read deriving the owner from `auth.uid()`; it returns only `ad-free` or
`supported`. The application treats RPC errors or unknown results as unknown and serves
no ads. The table is the access projection, not a checkout, subscription ledger or
consent store; payment reconciliation must update this owner rather than introduce a
second membership flag. No grant is created by the migration itself.

### Marketing email preferences

| Table                               | Documented columns                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `marketing_email_topics`            | `topic_key`, `label`, `description`, `sort_order`, `enabled`, `created_at`, `updated_at`              |
| `user_marketing_email_preferences`  | `user_id`, `topic_key`, `is_subscribed`, `consent_copy_version`, `source`, `created_at`, `updated_at` |
| `marketing_email_preference_events` | `id`, `user_id`, `topic_key`, `is_subscribed`, `consent_copy_version`, `source`, `created_at`         |

Notes:

- The initial optional catalog contains Product and launch updates, MVP testing
  invitations, and Tips, recipes, and education. Every topic is explicit-opt-in;
  an absent current row is interpreted as `false`.
- `save_current_user_marketing_email_preferences` derives its owner from `auth.uid()`,
  requires a boolean value for every enabled topic, writes current rows atomically, and
  appends history only when an effective value changes.
- `get_current_user_marketing_email_preferences` returns the active DB catalog with
  missing account rows coalesced to off.
- The Auth-user creation trigger records registration consent only when reviewed
  boolean metadata and a valid consent-copy version are present. Accounts created by
  Google, operations, or older application versions remain unsubscribed by default.
- Authenticated clients may read their own latest choices and history but cannot write
  the tables directly. The tables do not copy account email addresses.
- `source` distinguishes registration, Profile, provider preference-link, and provider
  webhook changes. Supabase remains authoritative; Resend is a delivery projection.

### `user_food_preferences`

Stores optional, potentially sensitive preference inputs. These are user-owned and
should not be required to use the app.

| Table                   | Documented columns                                                                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `user_food_preferences` | `user_id`, `unit_system`, `allergens`, `dietary_restrictions`, `prioritized_nutrient_ids`, `default_smoothie_serving_grams`, `regulatory_region_code`, `regulatory_region_source`, `sensitive_acknowledged_at`, `created_at`, `updated_at` |

Notes:

- Older broad preference fields were removed from the UI direction; keep the app focused
  on actionable allergens, dietary restrictions, and prioritized nutrients.
- `sync_user_compatibility_rules` keeps preference choices aligned with normalized
  compatibility rules.
- `regulatory_region_code` is optional and resolves only against an active,
  version-bound `food_allergen_regulatory_profiles.region_code`. The paired
  `regulatory_region_source` records whether the saved account value began as an
  accepted device suggestion or an explicit account choice.
- `validate_user_food_preference_regulatory_region()` rejects unsupported region codes
  at the database boundary. Regional context can explain labeling rules but cannot
  suppress a warning created by a user's allergen or dietary settings.
- `validate_user_food_preference_inputs()` rejects empty, oversized, or duplicate
  preference wording; duplicate or unsupported priority nutrients; serving defaults
  above 5,000 grams; and preference values saved without acknowledgement. Priority
  nutrients must belong to the enabled database-owned `mix_default` display profile.

### `mix_preferences`

Stores durable account-level Mix configuration separately from saved recipes.

| Table             | Documented columns                                                                                                                                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mix_preferences` | `user_id`, `mix_state`, `goal_basis`, `source_goal_template_version_id`, `source_user_goal_template_id`, `goal_configuration_initialized`, `goal_template_customized`, `section_order`, `section_disclosure_state`, `created_at`, `updated_at` |

Notes:

- `mix_state` remains an independently versioned nutrition-builder snapshot.
- `goal_configuration_initialized` distinguishes an intentionally empty tracked-goal
  set from an account that has never chosen goals, so the UI never invents defaults
  after a user removes every goal.
- `section_order` stores every supported stable Mix section identifier exactly once.
  Its database constraint and `save_mix_section_order(text[])` reject unknown,
  duplicate, or incomplete layouts.
- `section_disclosure_state` stores one boolean open/closed preference for every stable
  Mix section identifier. Its database constraint and
  `save_mix_section_disclosure_state(jsonb)` reject missing, unknown, or non-boolean
  entries so new sessions can restore the user's complete disclosure layout. Warnings,
  suggested adjustments, and nutrient contributions begin closed; a user's later choices
  remain authoritative across sessions.
- Browser clients retain scoped reads but cannot bypass the authoritative preference
  write functions.

`read_mix_restore_state()` reads the authenticated account's Mix composition, active
goals, goal-configuration provenance and section preferences in one consistent snapshot.
Its JSON response includes `userId`, `mixState`, `nutrientGoals` (the existing camel-case
goal array), `goalBasis`, `hasGoalConfiguration`, `sourceGoalTemplateVersionId`,
`sourceUserGoalTemplateId`, `goalTemplateCustomized`, `sectionOrder`,
`sectionDisclosureState` and `stateToken`. An account without a preference row receives
empty composition/goals, `per_mix`, an uninitialized/customized configuration, null
preset sources and empty section preferences without creating a row.

`restore_mix_state(jsonb,jsonb,text,text)` replaces composition and goals in one
transaction. It requires a valid account-bound SHA-256 `stateToken` from the consistent
read, locks the account's preference row, then compares the current snapshot in a new
statement after acquiring that lock. A stale token returns `false` without writing; the
check's sub-block also rolls back a newly inserted default preference row. A changed Mix
is an expected outcome, so it is not raised as an error that PostgREST would report as
HTTP 500. Invalid composition shape, token, goal basis or goal payload raises an error
without retaining either write. Existing goal validation and
`per_mix` restrictions remain authoritative; restoration clears preset provenance and
records customized goals, including an intentionally empty set.

The token covers account identity, composition and complete active goal configuration.
Section order/disclosure and timestamps do not invalidate it. Restoration leaves
section preferences, inventory and saved recipes unchanged. Both public RPCs derive
ownership from `auth.uid()`, use security-definer execution with an empty search path,
and grant execution only to authenticated and service roles. Their shared private
snapshot helper has no client execution grant. Existing writers retain their signatures
and ordinary later writes retain their existing semantics; this precondition does not
prevent an independent autosave or another tab from making a later change. Add these
RPCs through the schema-first expansion workflow before deploying application readers
or restore calls that depend on them.

## Mix Goal Presets And Active Goals

System presets are reviewed reference data; personal presets and active goals are
private user data. Applying any preset copies its current targets into the user's active
goal rows, so a later system-version change never silently changes an in-progress Mix.

| Table                            | Primary key                        | Owner scope               | Purpose                                                                                                           | Key relationships                                         |
| -------------------------------- | ---------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `mix_goal_templates`             | `key`                              | Shared stable identity    | Stable key, ordering, enabled/default state, and pointer to the current reviewed version                          | Current version → `mix_goal_template_versions.id`         |
| `mix_goal_template_versions`     | `id`                               | Shared reviewed reference | Immutable display copy, goal basis, publication state, review history, and source evidence for one preset version | Template key, product data source, optional reviewer      |
| `mix_goal_template_targets`      | `template_version_id, nutrient_id` | Shared reviewed reference | Per-nutrient direction, target/range, tolerance, importance, order, rationale, and source evidence                | Version, nutrient definition, product data source         |
| `user_mix_goal_templates`        | `id`                               | One user per preset       | Private reusable goal-preset identity, description, basis, and optional originating system version                | User, optional system preset version                      |
| `user_mix_goal_template_targets` | `template_id, nutrient_id`         | Private preset targets    | Immutable-at-application snapshot values for a personal reusable preset                                           | Personal preset, nutrient definition                      |
| `user_mix_nutrient_goals`        | `user_id, nutrient_id`             | Active goals for one user | Normalized goal rules currently driving Mix calculations, warnings, chart status, and scoring                     | User, nutrient, optional system or personal preset source |
| `mix_runtime_configuration`      | `key`                              | Shared runtime policy     | Versioned chart thresholds, point tolerance, and default Mix serving amount                                       | Product data source                                       |

Goal rows use one explicit `goal_type`: `exact`, `minimum`, `maximum`, or `range`.
`target_amount` is the point, lower bound, or upper ceiling according to that type;
`upper_amount` is populated only for a range. `tolerance_ratio` defines the accepted
boundary around the configured target, while `importance_weight` affects aggregate goal
scores without altering nutrient math. Numeric zero remains a real target value and is
never a missing-value sentinel.

A nutrient receives an automatic goal only from an explicit target in the active,
versioned default template. Runtime configuration does not contain unit-wide or generic
goal values. A nutrient without a reviewed default must receive a target entered by the
user before it can join the chart, warnings, scoring, or adjustment calculations.

The schema reserves both `per_mix` and `per_serving` bases so reviewed versions can
evolve without another structural rewrite. Current authoritative save/apply functions
accept only `per_mix`. Mix stores its serving count in `mix_state` for nutrition
display; that display preference does not enable `per_serving` goal presets.

Published system versions and their targets are protected from in-place edits. A
reviewed update creates another version and deliberately advances the stable template's
`current_version_id`. Personal templates remain owner-readable and can be written only
through authenticated functions. Active goal rows are also read-only to browser roles;
`save_mix_goal_configuration`, `apply_mix_goal_template`,
`apply_user_mix_goal_template`, `save_user_mix_goal_template`, and
`delete_user_mix_goal_template` enforce ownership, validation, and atomic replacement.
`restore_mix_state` composes the existing preference and goal writers in the same
transaction after checking the expected account snapshot.
Only the apply functions may mark a configuration as an unmodified preset copy;
ordinary goal saves are always recorded as customized so clients cannot fabricate
canonical preset provenance.

## Ingredient Lists And Saved Mixes

The product UI calls these **Saved Recipes**. The `saved_drinks` table name is a legacy
database contract and remains unchanged until a deliberate migration updates every
reader, writer, policy, generated type, and persisted reference.

| Table                           | Primary Key          | Owner Scope             | Purpose                                                                             | Key Relationships                                                                |
| ------------------------------- | -------------------- | ----------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `user_food_list_items`          | `id`                 | Many rows per auth user | User fridge and shopping-list items                                                 | `user_id → auth.users.id`, optional active shared product and pending submission |
| `custom_foods`                  | `id`                 | Many rows per auth user | User-created custom foods and barcode/manual-entry payloads                         | `user_id → auth.users.id`                                                        |
| `saved_drinks`                  | `id`                 | Many rows per auth user | Saved recipe snapshots; table name retained for deployed compatibility              | `user_id → auth.users.id`                                                        |
| `ingredient_provenance_options` | `(dimension, value)` | Shared reference        | DB-backed source/trust filters and badge presentation for ingredient list/search UI | No direct user ownership                                                         |

### `user_food_list_items`

Stores the user's active ingredient lists.

| Table                  | Documented columns                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_food_list_items` | `id`, `user_id`, `list_type`, `fdc_id`, `food`, `food_identity_key`, `shared_product_id`, `shared_product_submission_id`, `source_key`, `trust_status`, `created_at`, `updated_at` |

Notes:

- `list_type` is `fridge` or `shopping`.
- `food` is the normalized ingredient payload used by app UI.
- `food.nameProvenance` records whether the display name is source-managed,
  barcode-assisted, or explicitly user-owned. Source and barcode names use the shared
  title-style formatter and replace standalone `and` with `&`; personal renames keep the
  user's exact wording and casing.
- `food.canonicalDescription` retains the source, shared-catalog, or generic-dataset name
  when `food.description` is replaced by a personal list alias. Ingredient cards use the
  alias while nutrition details use the canonical name. A private custom food has no
  separately owned canonical source name: renaming it updates both descriptions in the
  saved-list snapshot and its owning `custom_foods` row so lists, search, manual editing,
  and nutrition details remain consistent. Existing unambiguous private aliases are
  synchronized forward by migration; conflicting legacy private names retain their
  unique custom-food identity until the user chooses a unique rename.
- `food_identity_key` is generated from the normalized barcode when available, otherwise
  from the FDC id.
- `shared_product_id` links the saved item to the active approved catalog product for
  its normalized barcode. `shared_product_submission_id` links the current user's
  pending catalog submission for that barcode.
- A database trigger resolves both links and derives `source_key` and `trust_status`
  from current catalog evidence. Product publication, retirement, a change to the
  product's food record, moderation approval, rejection, and new pending submissions
  refresh matching list rows automatically. The product refresh
  (`zzz_refresh_food_list_catalog_state_for_product`) is named to run after the
  product's own normalized rows are rebuilt, so a refreshed list row is compared with
  the product's current values.
- A linked row is shown with its product's own nutrient and serving rows and serving
  figures. The numbers saved on the item stay in its record but are not shown while the
  link lasts, so its card, Nutrition details and Mix use the numbers the product's
  trust describes.
- `trust_status` can be `source-verified`, `imported`, `corroborated`,
  `moderator-reviewed`, `pending-review`, `unverified`, or `user-private`. `Imported` is
  retained only as a legacy/internal ingestion method; provider-only rows project to
  `unverified`. A pending update takes priority for the submitting user, while accepted
  exact-match, corroboration, or moderator evidence uses a verified evidence state.
- `source_key` records `unknown` rather than falsely defaulting an unattributed row to
  USDA. `source_key` and `trust_status` support indexed internal queries. Consumer filters do
  not expose provider or ingestion-method hierarchy. The `food` JSON remains a UI
  compatibility snapshot and is not the authority for pending or approved state.
- `(user_id, food_identity_key)` is unique, so one ingredient cannot exist in both
  Fridge and Shopping List for the same user.
- `place_user_food_list_item` performs an atomic add or confirmed move and reports when
  a move needs user confirmation.
- A placement is JSON the signed-in person sends, so it cannot add to shared reference
  data. A nutrient that `nutrient_definitions` does not hold stays in `food` and gets
  no normalized row; the placement still succeeds.
- `move_user_food_list_items` moves a checked set in one transaction. It rejects stale
  or partial selections instead of moving only part of the requested set.
- Indexed for user/list sorting, pagination, source filtering, and text search.

### `custom_foods`

Private custom ingredients are written through `save_custom_food`, not through direct
browser inserts or updates. The database derives the owner from the signed-in session,
validates the food name, serving weight, canonical category, GTIN check digit, nutrient
catalog membership, duplicate nutrients, nonnegative values, and active nutrient
relationship rules in one transaction. A private save requires only the nutrients
marked `required_for_private_save` in `nutrient_manual_entry_required_nutrients`
(Calories); a reported zero counts, and other unreported values stay unknown. A food
whose regulatory disclosure profile is evaluated as `sparse-accepted` or
`case-specific`, such as an alcohol beverage label, may lawfully omit nutrition and
still saves without it. Only sharing a standard label requires the remaining core
nutrients, and catalog submissions enforce that. A
refused save raises `invalid_parameter_value` (`22023`), which the app reports as
details that need review rather than a connection problem. A `category_option_id`
foreign key records the canonical category separately from the preserved
source/category strings in the food JSON. Direct
authenticated inserts and updates are revoked so browser code cannot bypass this
validation path. Database triggers mirror that canonical label into the compatibility
`food.foodCategory` field; `Custom Ingredient` is never used as a category substitute.

Stores private user custom foods. Shared/public review happens through
`shared_product_submissions`, not by making every custom food public.

| Table          | Documented columns                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `custom_foods` | `id`, `user_id`, `fdc_id`, `barcode`, `name_key`, `category_option_id`, `search_text`, `source_key`, `trust_status`, `food`, `created_at`, `updated_at` |

Notes:

- Unique safeguards prevent duplicate custom names and duplicate user barcodes.
- `search_text` is trigger-maintained and trigram-indexed for partial server search.
  It includes the private food's canonical and alternate names, brand, categories,
  package and household-serving descriptions, structured and list ingredients,
  ingredient-analysis tags, additives, explicit allergen disclosures, precautionary
  statements, labels, market/language metadata, barcode, and retained source identifier
  values. Internal JSON property names, nutrient values, provenance internals, URLs,
  and quality diagnostics are deliberately excluded.
- Normalized nutrients for a custom food live in `food_nutrients`.
- `source_key` and `trust_status` are generated from the saved record. `trust_status`
  is `user-private` for a private label and `unverified` otherwise. The database holds
  no catalog link for a personal food, so a product or confidence its saved JSON names
  gives it neither catalog trust nor catalog lineage on its nutrient and serving rows.
- Externally sourced ingredient text carries versioned normalization metadata. The
  service-only normalization backfill may update an exact unchanged imported snapshot,
  but it rejects user-authored provenance and preserves every unrelated private field.
- The `food` JSON stores `nameProvenance`. Valid-barcode and autofilled names are
  normalized before saving, including standalone `and` → `&`; barcode-free private names
  and later personal renames preserve the user's exact wording. Renaming a private food
  through a saved-list action updates this owning record, its normalized name key and
  search text, and the active saved-list snapshot atomically.

### `saved_drinks`

Stores a saved recipe snapshot. The table and JSON-column names are legacy deployed
identifiers retained until a deliberate forward migration changes the database contract.

| Table          | Documented columns                                           |
| -------------- | ------------------------------------------------------------ |
| `saved_drinks` | `id`, `user_id`, `name`, `drink`, `created_at`, `updated_at` |

Notes:

- Recipe names are unique per user.
- `drink` stores the recipe composition as JSON; the legacy column name is isolated to
  the database adapter and does not define application terminology.

### Private account favorites

Four account-owned relationships preserve target integrity:

| Table                           | Target and lifecycle                                                                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_shared_product_favorites` | `shared_products.id`; only active products are readable; target/account deletion cascades                                                       |
| `user_generic_food_favorites`   | Composite `(dataset_key, source_food_key)` reference to `generic_food_records`; disabled datasets are omitted; target/account deletion cascades |
| `user_custom_food_favorites`    | Composite `(custom_food_id, user_id)` reference to `custom_foods`; ownership cannot differ; deletion cascades                                   |
| `user_saved_recipe_favorites`   | Composite `(recipe_id, user_id)` reference to `saved_drinks`; ownership cannot differ; deletion cascades                                        |

Each relationship has a unique account/target primary key and creation timestamp.
Target indexes support cascade cleanup; private foods and recipes have matching unique
owner keys. The active-product application-ID expression index supports stable food
resolution. Favorites deliberately reference neither list rows nor loose polymorphic IDs.
List movement/removal does not alter favorites; deleting the underlying private food or
recipe removes its relationship.

Authenticated roles receive owner-only SELECT through RLS, with no direct writes.
`set_user_favorite` derives `auth.uid()`, resolves a supported stable food identity or
owned recipe, and applies an idempotent desired state. Unknown/inaccessible targets both
return `unavailable`. Its internal resolver is not executable by browser roles.
`read_user_food_favorite_states` accepts at most 100 application food IDs;
`read_user_favorite_food_page` owns query, deterministic ordering, total counts and
bounded pagination (1–100). Retired products and inactive/non-importable datasets do not
contribute to reads or counts. New target types require their own constrained relationship.
Favorite metadata is account presentation data, not food/recipe snapshot content or public
API output. Unstored provider results have no favorite control until they resolve to a
supported stable catalog/private identity.

### `ingredient_provenance_options`

Stores app-ready origin and verification metadata. Provider rows remain available for
internal attribution; only actionable verification rows are enabled for compact badges.

| Table                           | Documented columns                                                                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ingredient_provenance_options` | `dimension`, `value`, `filter_label`, `badge_label`, `badge_tone`, `display_order`, `filter_enabled`, `badge_enabled`, `description`, `created_at`, `updated_at` |

Notes:

- `dimension` separates record origin (`source`) from verification evidence (`trust`).
- Supporting APIs used only for images or unit conversion do not become a food's primary
  source attribution.
- Compact components render only enabled actionable verification badges from the shared
  reference read. Detailed nutrition renders provider attribution separately.

### `app_issue_codes`

Stores stable machine-readable codes used by database-backed validation and business
rules.

| Table             | Documented columns                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app_issue_codes` | `code`, `kind`, `domain`, `description`, `operational_severity`, `responsible_group`, `resolution_action`, `automated_repair_key`, `automated_repair_allowed`, `enabled`, `created_at`, `updated_at` |

Notes:

- `description` is developer-facing contract documentation and must never be rendered as
  user-interface copy.
- The database owns rule evidence, operational severity, work ownership, resolution
  routing, reviewed repair capability, thresholds, and issue-code references. A
  responsible group never grants permission by itself.
- Server boundaries return approved codes with bounded, non-sensitive parameters.
- Guest barcode trial and catalog intake idempotency failures are registered with
  request-blocking severity, system ownership, and no automated repair capability.
  The account data download's hourly limit and failed build use the same registration.
- Friendly wording belongs to the versioned application message catalog so it remains
  available during database outages and can be tested, revised, and translated.
- `automated_repair_allowed` can be true only with a named reviewed handler. It never
  authorizes a write without the repair-run workflow, dry-run evidence, and an
  independently authorized server action.
- Direct table access is restricted to the service role.

## Nutrient Definitions, Values, And Validation

| Table                                      | Primary Key   | Owner Scope                              | Purpose                                                                                                                     | Key Relationships                                                               |
| ------------------------------------------ | ------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `nutrient_definitions`                     | `nutrient_id` | Shared reference                         | Canonical nutrient names, numbers, and default units                                                                        | Referenced by every nutrient table                                              |
| `food_nutrients`                           | `id`          | Shared or user-owned depending on parent | Normalized nutrient values per 100g for list items, custom foods, shared products, submissions, revisions, and observations | Exactly one parent id; `nutrient_id → nutrient_definitions.nutrient_id`         |
| `food_nutrient_measurements`               | `id`          | Shared or user-owned depending on parent | Exact nutrient values on a mass, volume, or source-serving basis without inventing a gram conversion                        | Exactly one parent id; `nutrient_id → nutrient_definitions.nutrient_id`         |
| `nutrient_manual_entry_groups`             | `id`          | Shared reference                         | Versioned DB-owned manual-entry UI groups and hidden review queues                                                          | Summarizes observation evidence without surrendering UI policy                  |
| `nutrient_manual_entry_fields`             | `nutrient_id` | Shared reference                         | Versioned DB-owned nutrient placement, labels, order, visibility, aliases, and review state                                 | `nutrient_id → nutrient_definitions`, `group_id → nutrient_manual_entry_groups` |
| `nutrient_manual_entry_required_nutrients` | `nutrient_id` | Shared validation reference              | DB-backed list of required manual-entry nutrients such as calories, macros, and sodium                                      | `nutrient_id → nutrient_definitions`, `group_id → nutrient_manual_entry_groups` |
| `nutrient_manual_entry_observations`       | `id`          | Shared reference/provenance              | Raw source API nutrient observations retained separately from approved UI classification                                    | Raw and canonical nutrient ids → `nutrient_definitions`                         |
| `nutrient_relationship_rules`              | `id`          | Shared validation reference              | DB-backed nutrient math/relationship rules, such as child nutrients not exceeding parent nutrients                          | `parent_nutrient_id` and `child_nutrient_id → nutrient_definitions`             |

### `nutrient_definitions`

Canonical nutrient lookup table.

| Table                  | Documented columns                                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `nutrient_definitions` | `nutrient_id`, `nutrient_name`, `nutrient_number`, `default_unit_name`, `label_reviewed`, `created_at`, `updated_at` |

Notes:

- This table is the anchor for manual entry, normalized nutrients, nutrient goal
  selection, and nutrient relationship validation.
- Food snapshots never change an existing definition: `replace_food_nutrients`
  leaves every known name, code and default unit untouched, whatever source the
  snapshot claims. Corrections to a definition are made through a reviewed migration.
- A change to a `default_unit_name` is refused when its transaction commits while an
  active shared product still writes that nutrient's unit another way (the deferred
  constraint trigger `refuse_unit_change_that_strands_shared_products`). A migration
  that corrects a unit respells those products in the same transaction, in either
  order.
- Only a provider record the server fetched itself may add a definition: a
  `shared_product_observations` row whose stored `source` is `usda` or
  `open-food-facts`. The stored row decides, not an argument or a field inside the
  food JSON. The new definition takes the record's name, the catalog code for its unit
  (`private.normalize_nutrient_unit_name`, so `µg` and `mcg` become `UG`), and its
  nutrient code only when no other definition holds that code. Its name is still the
  provider's wording, so it is stored with `label_reviewed` false; a forward migration
  that gives it a label name sets `label_reviewed` true. It has no
  `nutrient_manual_entry_fields` row, so the entry form does not offer it until a
  reviewed classification is added.
- `label_reviewed` defaults to true: every definition that existed when the column was
  added (December 25, 2026) counts as reviewed.
- Every other food parent (a list item, personal food, submission, shared product,
  revision or `user-label` observation) adds nothing. A nutrient the list does not
  know stays in that food's own JSON and gets no normalized row.
- `nutrient_name` uses nutrition-label wording for every nutrient that can appear on a
  label; `docs/development/normalized-food-nutrients.md` owns the naming rule. A
  reviewed name never contains ", " (`nutrient_definitions_reviewed_name_wording_check`)
  and is unique among reviewed names ignoring letter case (the partial unique index
  `nutrient_definitions_reviewed_name_key`). Neither applies while `label_reviewed` is
  false.

### `food_nutrients`

Stores normalized nutrient facts for any supported food parent.

| Table            | Documented columns                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_nutrients` | `id`, food-parent and ownership ids, `nutrient_id`, `amount_per_100g`, `unit_name`, `value_origin`, `value_status`, `value_qualifier`, `standard_error`, `source`, `source_reference`, `source_observation_id`, `source_nutrient_key`, `source_nutrient_code`, `mapping_status`, `mapping_method`, `mapping_review_reference`, `derivation_method`, `confidence`, timestamps |

Notes:

- A row must point to exactly one parent food record.
- Private user nutrients use `owner_user_id`; shared/catalog nutrients should not be
  user-owned.
- Unique indexes prevent duplicate nutrient rows for the same parent.
- `amount_per_100g` contains only accepted numeric values used by nutrition and Mix
  math. `value_status` keeps reported, reported-zero, estimated, and derived values distinct;
  missing, trace, present-but-unquantified, invalid, and unmapped source facts never
  become numeric rows. `value_qualifier` preserves an exact provider qualifier such as
  `source-estimate` instead of presenting an estimate as reported data.
- `standard_error` is source-reported review metadata. It never changes
  `amount_per_100g`. Source nutrient keys/codes and mapping/derivation metadata retain
  the exact normalization decision; `mapping_review_reference` is internal moderation
  evidence and is not serialized by the public API.
- Numeric Open Food Facts values whose exact source key, reported unit, or required
  conversion is not approved remain in the parent food JSON's private
  `nutrientSourceReview` evidence, including the source amount and its reported basis.
  They do not create `food_nutrients` rows. The read-only
  `node scripts/audits/food-sources/audit_open_food_facts_nutrient_mappings.mjs` command reconciles the complete provider
  taxonomy against approved, queued, unqueued-candidate, and unsupported mapping
  identities. Existing successful Open Food Facts cache refreshes populate the private
  `nutrient_source_mapping_observations` identity/count table without an extra provider
  request and without user, barcode, product, amount, or raw-payload data.
  `node scripts/seeds/nutrition/seed_open_food_facts_nutrient_mapping_candidates.mjs`
  previews only observed exact rows with
  a cautious canonical candidate as eligible for `pending_review`; only an explicit
  `--apply` writes those rows. Taxonomy-only candidates remain audit evidence.
- USDA FoodData Central nutrient identifiers are the canonical nutrient identifiers
  stored by blendCalc. When the identifier, canonical unit, USDA source, and exact
  source reference agree, the database records `source-identifier` lineage
  automatically. This is identifier matching, not nutrient-name inference. Semantic
  taxonomy and observation candidates remain noncanonical until reviewed.
- `apply_food_nutrient_uncertainty` populates these columns only from the exact parent
  food snapshot. It does not infer uncertainty from provider identity or a similar
  nutrient.
- A row whose parent is a list item or a personal food is built from a request, so
  `normalize_food_nutrient_lineage` settles its lineage. A list value takes the
  observation, source, reference and confidence of its linked active shared product's
  row for the same nutrient only when the amounts are equal and the units are the same
  (spelling aside). Every other such value has no observation and is stored as
  `user-reported` when its source is `user-label`, otherwise as `unknown`. A personal
  food never takes catalog lineage.

### `food_nutrient_measurements`

Stores the authoritative nutrient amount and the exact basis reported by the label or
source. This table prevents volume-only and count-based labels from being converted to
grams without measured evidence.

| Table                        | Documented columns                                                                                                                                                                                                                                                                                                                |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_nutrient_measurements` | `id`, food-parent and ownership ids, `nutrient_id`, `amount`, `unit_name`, `basis_kind`, `basis_quantity`, `basis_unit_key`, optional `basis_serving_label`, `value_origin`, `value_status`, `value_qualifier`, `source`, `source_reference`, source nutrient identity, mapping and derivation metadata, `confidence`, timestamps |

Notes:

- `basis_kind` is `mass`, `volume`, or `serving`.
- Exact USDA identifier lineage follows the same database enforcement and backfill as
  `food_nutrients`, so native serving measurements and their derived per-100g projection
  cannot disagree about mapping status.
- A row whose parent is a list item, a personal food or a pending submission is built
  from a request, so `confirm_food_nutrient_measurement_lineage` settles its `source`,
  `source_reference` and `confidence` before it is stored. A list value takes the
  lineage of the active shared product its item is linked to only when its amount, unit
  (spelling aside) and basis equal that product's row. Every other value keeps the
  origin it states and never a verified level: `user-label` is stored as
  `user-reported`, `unknown` as `unknown`, and any other origin keeps a stated
  `imported`, `user-reported` or `unknown` and otherwise becomes `imported`. Rows of
  products, revisions and observations keep the lineage the catalog wrote.
- Mass values may project into `food_nutrients.amount_per_100g`. Volume and serving
  values remain native unless an exact measured conversion supports a mass projection.
- A source serving such as `1 cookie`, `2 crackers`, or `1 bottle` uses the `serving`
  basis and references the matching `food_servings` row. The readable source label is
  preserved rather than replaced by a guessed mass.
- `sync_native_food_measurements_from_parent` rebuilds exact rows from a parent food
  snapshot. It creates a secondary `food_nutrients` projection only from exact mass
  evidence and marks the row `derived` with `exact-native-basis-to-100g`.
  `skip_non_mass_food_nutrient_projection` prevents native-only nutrient values from
  being forced into the legacy per-100g projection.
- Application reads prefer this table. `food_nutrients` remains the backward-compatible
  per-100g projection for consumers that explicitly require mass-normalized data.

### `food_nutrient_qualitative_evidence`

Stores source-reported nutrient statements that are meaningful but are not exact
numeric amounts.

| Table                                | Documented columns                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `food_nutrient_qualitative_evidence` | `id`, food-parent and ownership ids, `source_observation_id`, `nutrient_id`, `qualitative_status`, `statement_text`, optional `maximum_amount`, `unit_name`, `basis_kind`, `basis_quantity`, `basis_unit_key`, optional `basis_serving_label`, `source`, `source_reference`, `confidence`, source nutrient identity, mapping metadata, policy evidence, timestamps |

Notes:

- `qualitative_status` is `below-reporting-threshold` or
  `present-unquantified`. Missing provider data never creates a row.
- `maximum_amount` is an exclusive source-reported upper bound, not a nutrient amount.
  It is never copied into `food_nutrients`, `food_nutrient_measurements`, or Mix math.
- One row points to exactly one list item, custom food, submission, product, revision,
  or source observation. Parent-food triggers rebuild these rows from
  `nutrientQualitativeFacts` and remove stale rows when the facts disappear.
- Exact numeric evidence takes precedence over a qualitative fact for the same
  nutrient in app and blendCalcAPI output.
- Only canonically mapped, attributed evidence with an accepted reviewed confidence
  may satisfy a required nutrient in blendCalcAPI publication readiness when the source
  policy also permits API redistribution. Reviewed evidence remains usable by the app
  when redistribution is disabled, but it does not clear the public API gate. The
  original statement and basis remain public only after that gate passes;
  `amountPer100g` remains `null`.
- Authenticated clients can read their own rows and rows for active shared products.
  Parent-table permissions own writes; direct client mutation is blocked.

### `nutrient_manual_entry_*`

These tables make manual-entry UI DB-driven.

| Table                                      | Documented columns                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nutrient_manual_entry_groups`             | `id`, `entry_step`, `title`, `sort_order`, `enabled`, `group_role`, `source_count`, `observation_count`, `verification_status`, `sources`, `last_observed_at`, timestamps                                                                                                                                                                                                                                            |
| `nutrient_manual_entry_fields`             | `dedupe_key`, `nutrient_id`, `group_id`, `nutrient_type`, `display_label`, `required_for_manual_entry`, `sort_order`, `enabled`, `source_count`, `observation_count`, `verification_status`, `sources`, `last_observed_at`, `classification_status`, `classification_source_key`, `classification_reference`, `classification_version`, `classification_notes`, `replacement_nutrient_id`, `reviewed_at`, timestamps |
| `nutrient_manual_entry_required_nutrients` | `nutrient_id`, `requirement_key`, `group_id`, `field_sort_order`, `reason`, `source`, `source_count`, `observation_count`, `sources`, `provenance`, `enabled`, `required_for_private_save`, timestamps                                                                                                                                                                                                               |
| `nutrient_manual_entry_observations`       | Source/query/reference fields, raw `nutrient_id`, approved `canonical_nutrient_id`, observed group/field metadata, source payload, and timestamps                                                                                                                                                                                                                                                                    |

Notes:

- Seeded by `scripts/seeds/nutrition/seed_manual_entry_nutrients.mjs` through the current approved DB
  catalog. The script records new source nutrients but does not invent their UI group.
- Groups/fields render from enabled, approved DB rows only. Macros contains common
  nutrition-label fields; specialized carbohydrates, fats, carotenoids, vitamins,
  minerals, amino acids, and other composition data remain in Extended.
- The reviewed baseline Extended catalog is installed independently of provider
  observations so valid fields do not disappear when an optional source is unavailable.
  Source observations add evidence counts and review candidates; they do not decide
  whether an approved field exists in the UI.
- Required status should render from `nutrient_manual_entry_required_nutrients` via
  `nutrient_manual_entry_fields.required_for_manual_entry`; do not maintain a separate
  UI-only required nutrient list. The neutral `Core nutrition` group title describes
  the fields without promising that every save requires them. Rows marked
  `required_for_private_save` (Calories) are required for every save, and
  `prepare_custom_food_record` enforces the same flag. The other fields are required
  only for the current action of sharing a standard label; private saves preserve
  their blank values as unknown, and reviewed sparse-label profiles may save with no
  nutrition at all. An explicit reported zero is still a populated value.
- Observations preserve raw API provenance. Unknown nutrients go to the disabled
  unclassified review group until an approved DB classification is added. Retired
  aliases retain a canonical replacement rather than becoming duplicate inputs.
- Observation sync updates evidence counts only. It cannot overwrite approved DB
  grouping, labels, order, visibility, semantic type, or aliases.
- Observation seeds write in bounded idempotent batches and call
  `sync_nutrient_manual_entry_fields()` once after the import. The database does not
  rescan the full observation catalog after every batch.
- `nutrient_manual_entry_fields` keys one row per nutrient definition (`nutrient_id`);
  `dedupe_key` stays unique for observation matching, and the enabled index is
  `(group_id, sort_order, nutrient_id) where enabled`. Production applied
  `20260627170000` with that key while the tracked file keyed the table by
  `dedupe_key`; `20261209173122_reconcile_nutrient_manual_entry_fields_key` converges every
  replay on the production key and is a no-op where the key already matches.
- A `display_label` reads as on a nutrition label and never contains ", "
  (`nutrient_manual_entry_fields_display_label_wording_check`). Without one, the form
  shows the definition's name and unit.

### `nutrient_relationship_rules`

Stores validation rules for nutrient math.

| Table                         | Documented columns                                                                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `nutrient_relationship_rules` | `id`, `parent_nutrient_id`, `child_nutrient_id`, `relationship`, `severity`, `issue_code`, `requires_parent`, `tolerance`, `enabled`, `sort_order`, `source`, `source_count`, `observation_count`, `sources`, `provenance`, `created_at`, `updated_at` |

Notes:

- Used by client and server paths so canonical nutrient validation is not browser-only.
- Current rule type is `child_must_not_exceed_parent`.
- `severity` decides what a broken rule does. An `error` rule refuses the save, drops
  the value from a barcode merge and fails the shared-catalog snapshot check; a
  `warning` rule is shown to the person entering a label and does nothing else. Fibre
  above carbohydrate is a warning, because UK and EU labels state carbohydrate without
  fibre; every other rule is an error.
- Sugars, sugar alcohols and starch each have a second rule against `799001`
  (carbohydrate without fibre) with `requires_parent` false, so a UK or EU pack is
  checked like with like and a food stated with fibre is not asked for it. See
  [carbohydrate with and without fibre](normalized-food-nutrients.md#carbohydrate-with-and-without-fibre).
- Active shared catalog products are checked again inside PostgreSQL before insert or
  update. The canonical snapshot must contain known, unique nutrient IDs, valid
  non-negative values, canonical units, and no violation of an enabled, blocking
  parent-child relationship rule. Source observations remain immutable evidence and may retain conflicting
  provider claims, but those claims cannot become active canonical data until resolved.
  Before this enforcement was enabled, recognized microgram spellings such as Unicode
  `ΜG` and provider `MCG` were normalized to the canonical `UG` unit in active product
  snapshots; unknown or dimensionally different units were not rewritten.
  That clean-up respelled a unit only to the list's spelling at the time, so two USDA
  products kept `ΜG` for nutrients the list then also spelled `ΜG`, and failed the
  check once `20261221203000` restored the list to `UG`. `20261224200000` respelled
  every stored spelling of a nutrient's catalog unit to the catalog code, again leaving
  a different unit alone.
  An explicit empty nutrient array remains valid identity-only data: it preserves
  “nutrition not reported” as unknown and is withheld by blendCalcAPI completeness
  policy rather than inventing zeroes.
- Gram-based parent-child rules allow only a `0.1 g/100 g` normalization tolerance.
  This absorbs source measurement and normalization precision such as `3.60` versus
  `3.57`, while still rejecting material conflicts such as `14.4 g` added sugar inside
  `10 g` total sugar. The migration also removes one proven corrupt added-sugar value
  from existing private snapshots for GTIN `00058449771807`; the retained total-sugar
  value remains sourced from USDA and the raw provider cache remains unchanged.
- `issue_code → app_issue_codes.code`; the client message catalog combines that code
  with the joined nutrient labels to produce friendly wording.

#### Physically impossible values

`private.food_nutrition_plausibility_issue(food jsonb)` returns the issue code for the
first value a food cannot hold, or null. `prepare_custom_food_record` refuses a
personal-food save with that code, and `private.canonical_food_nutrient_snapshot_issue`
refuses an active shared product with it. The application applies the same limits in
`src/lib/utils/food/nutrients/nutritionPlausibility.ts` to manual entry, the label
review and shared-catalog publication; the limits live in these two places and change
together.

| Issue code                               | Refused when                                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `NUTRIENT_AMOUNT_EXCEEDS_WEIGHT`         | A gram, milligram or microgram amount weighs more than the serving plus 0.5 g                            |
| `NUTRIENT_MACROS_EXCEED_WEIGHT`          | Protein, total fat and total carbohydrate together weigh more than the serving plus 1.5 g                |
| `NUTRIENT_ENERGY_EXCEEDS_WEIGHT`         | Energy is above 9.1 kcal per gram of serving plus 5 kcal (kJ is converted at 4.184)                      |
| `NUTRIENT_CALORIES_DISAGREE_WITH_MACROS` | Never refused. The application warns when Calories are more than 30% and 50 kcal from the 4/4/9/7 macros |

- Values kept per 100 g are judged at `customServingWeightGrams`, the size a label is
  rounded at, so a 0.5 g serving labelled `0.5 g` carbohydrate still saves. The slack
  is label rounding: half a gram per amount and 5 kcal of energy. A food with no
  serving weight is judged at 100 g.
- A value whose basis is a volume or a serving with no weight has nothing to compare
  with and is not judged in the database.
- Each amount is judged in the catalog unit of its nutrient. Spellings of one unit are
  the same unit: `µg`, `mcg` and `UG`, or `Gram` and `G`. A personal-food save that
  states a different unit for a nutrient is refused with
  `Nutrient <id> must be stated in <unit>.`, and a value with no unit is read in the
  catalog unit. The shared-catalog check is stricter: a product snapshot spells each
  unit exactly as the catalog does, and anything else is `unit_mismatch:<id>`.
- Existing rows were not changed or re-validated when the check was added
  (`20261222110000`) or when it began judging by the catalog unit (`20261224060000`); a
  row that fails is refused the next time its nutrition is written.

## Product Reference Data And Serving Measures

The source responsibilities, useful field inventory, legal-storage boundary, and
provider-module map are documented in
[`api-structures/source-data-inventory.md`](./api-structures/source-data-inventory.md).
Source observations and caches remain separate from approved canonical catalog data.

These tables replace runtime nutrient, source, serving-unit, alias, and unit-conversion
constants. The app loads them from Supabase and uses them when it interprets USDA
FoodData Central and Open Food Facts products.

| Table                                             | Primary Key                                                               | Purpose                                                                                                                          | Key Relationships                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `product_data_sources`                            | `key`                                                                     | Canonical identity, display name, URLs, terms, and observation history for each external API, standards API, or internal catalog | Referenced by all source-specific mapping and serving tables                                                          |
| `product_source_daily_metrics`                    | `(metric_date, source_key, source_data_type, lookup_kind, lookup_origin)` | Privacy-safe daily API usage, reliability, match, nutrient-depth, metadata-coverage, cache, and timing counters                  | `source_key → product_data_sources.key`                                                                               |
| `product_source_field_daily_metrics`              | `(metric_date, source_key, field_path, evaluation_origin)`                | Privacy-safe field selection, validity, disagreement, and confirmed-correction counters                                          | `source_key → product_data_sources.key`                                                                               |
| `food_category_resolution_guidance`               | `source_normalized_value`                                                 | Reviewed specificity and exclusion bumpers for selecting among exact source-observed categories                                  | Same normalized value resolves through `custom_food_category_options`; no semantic target mapping                     |
| `nutrient_source_mappings`                        | `(source_key, source_nutrient_key, source_unit_name)`                     | Maps a source API nutrient key and unit to the app's canonical nutrient; immutable UUID `id` identifies review work              | `source_key → product_data_sources.key`, `nutrient_id → nutrient_definitions.nutrient_id`                             |
| `nutrient_mapping_deterministic_rules`            | `id`                                                                      | Versions source-controlled exact provider identities that may bypass routine human review only through an eligible unit path     | `source_key → product_data_sources.key`, `nutrient_id → nutrient_definitions.nutrient_id`                             |
| `nutrient_mapping_deterministic_backfill_runs`    | `id`                                                                      | Reconciles one complete pending-review snapshot against the enabled deterministic rule corpus                                    | Summarized by `nutrient_mapping_deterministic_backfill_results.run_id`                                                |
| `nutrient_mapping_deterministic_backfill_results` | `id`                                                                      | Records one approved-or-skipped result and reason for every mapping evaluated in a backfill                                      | `run_id → nutrient_mapping_deterministic_backfill_runs.id`, optional mapping and decision references                  |
| `nutrient_mapping_review_decisions`               | `id`                                                                      | Records immutable evidence-backed approval or exclusion decisions for ambiguous nutrient mappings                                | `mapping_id → nutrient_source_mappings.id`, selected and previous nutrient definitions, `reviewed_by → auth.users.id` |
| `nutrient_unit_conversions`                       | `(source_key, nutrient_id, from_unit_name, to_unit_name)`                 | Stores source- and nutrient-specific conversion multipliers                                                                      | `source_key → product_data_sources.key`, `nutrient_id → nutrient_definitions.nutrient_id`                             |
| `serving_measure_units`                           | `key`                                                                     | App-ready weight, volume, and count units, labels, dimensions, ordering, and same-dimension conversions                          | `source_key → product_data_sources.key`                                                                               |
| `serving_measure_aliases`                         | `(unit_key, normalized_alias)`                                            | Recognizes API and label spellings such as `tbsp`, `tablespoon`, and `tablespoons`                                               | `unit_key → serving_measure_units.key`, `source_key → product_data_sources.key`                                       |
| `food_servings`                                   | `id`                                                                      | Exact reported weight, volume, or count/package serving sizes used by nutrition and Mix                                          | Exactly one food parent; optional `unit_key → serving_measure_units.key`                                              |

`food_category_resolution_guidance` keeps provider taxonomy evidence separate from
selection policy. Guidance may prefer a specific exact candidate, retain a broad
candidate only as a fallback, or exclude non-category navigation buckets. It has no
target-category column and cannot semantically remap a product into an app-authored
family. Current provider-derived products and private copies are repaired only when the
new category is literally present in their preserved source evidence; user-selected
categories and immutable historical revisions remain untouched.

### `product_data_sources`

| Table                  | Documented columns                                                                                                                                                                                                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product_data_sources` | `key`, `display_name`, `source_type`, `homepage_url`, `api_base_url`, `terms_url`, `attribution_text`, `enabled`, observation counts/timestamps, `provenance`, `canonical_storage_allowed`, `canonical_license_name`, `canonical_policy_reviewed_at`, `canonical_policy_notes`, `api_redistribution_allowed`, and timestamps |

Canonical storage and API redistribution stay disabled until the provider's downstream
storage and redistribution terms have been reviewed; server enrichment and API
publication read this policy instead of hardcoding a provider hierarchy.

See [`data-source-licensing.md`](data-source-licensing.md) for the tracked official
terms, attribution requirements, current implementation, and unresolved release
blockers behind these policy columns.

Notes:

- Source names shown by barcode lookup come from this table. Runtime lookup code does
  not invent vendor labels.
- `cola-cloud` is an enabled server-key trial for exact U.S. alcohol-label lookup, but
  both canonical storage and API redistribution remain disabled pending a separate
  rights review and representative benchmark.
- `package-photo-reading` names the nightly reading of Open Food Facts package photos
  (see `package_photo_readings`). It is internal evidence for people and moderators to
  confirm, so canonical storage and API redistribution stay disabled.
- Source rows are maintained by the reference-data seed script, with API-observed
  provenance.
- `api_redistribution_allowed` is the separate API-publication decision. blendCalcAPI v1 never
  infers it from the provider name or from canonical storage alone.
- `blendcalc_api_v1_source_attribution_is_complete` additionally requires every
  represented field, nutrient, and serving source to retain complete reviewed source
  attribution. A source such as USDA may retain a direct provider record identifier even
  when the same provider also owns imported composition datasets. Dataset-derived rows
  must instead reference an exact active, approved, imported release with complete
  release metadata. Readiness evaluates the helper once per distinct source and
  reference pair of a product's nutrients and selected field observations; the
  per-row reference and confidence checks stay per row.

### `product_source_daily_metrics`

| Table                          | Documented columns                                                                                                                                                                                                                                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product_source_daily_metrics` | `metric_date`, `source_key`, `source_data_type`, `lookup_kind`, `lookup_origin`, lookup/API/error/match counters, cache hit/miss/stale/coalesced counters, evaluated product and reported nutrient totals, brand/category/serving/ingredient/image coverage counters, response milliseconds, and timestamps |

Notes:

- Runtime lookups record daily counters through the service-role-only
  `record_product_source_daily_metric` function, using one atomic upsert per completed
  source attempt. Only the cache-aware 23-argument signature remains; the superseded
  recorder that predated miss, stale-fallback, and coalescing counters is removed.
- The table deliberately stores no barcode, search text, user id, or vendor payload.
- `runtime` rows explain real traffic and API/cache load. `benchmark` rows send the same
  saved barcodes to each source for a fair coverage comparison.
- Cache hits, cache misses, stale-on-provider-error fallbacks, and reuse of an identical
  in-flight request are separate counters, so coalescing does not inflate cache hits.
- Run `node scripts/audits/food-sources/report_product_source_quality.mjs` for runtime activity, or run
  `node scripts/audits/food-sources/benchmark_product_sources.mjs --limit=10` followed by
  `node scripts/audits/food-sources/report_product_source_quality.mjs --origin=benchmark` for a direct comparison.
- Add `--reset-today` to the benchmark command when comparing request-count code
  changes; it deletes only the current UTC day's synthetic benchmark rows and never
  deletes runtime source metrics.
- The report's coverage index measures observed completeness and reliability; it does
  not replace the source-authority policy.
- The report includes outbound calls per logical lookup and flags controlled benchmark
  averages above `2.5` for request-fan-out review.

### `product_source_field_daily_metrics`

| Table                                | Documented columns                                                                                                                                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product_source_field_daily_metrics` | `metric_date`, `source_key`, `field_path`, `evaluation_origin`, evaluated, selected, internally invalid, cross-source disagreement, submitted-label disagreement, confirmed-label correction counters, and timestamps |

Notes:

- Catalog intake records batches through the service-role-only
  `record_product_source_field_daily_metrics` function. No barcode, product name,
  search text, user id, label payload, or private evidence path is retained here.
- A cross-source or submitted-label disagreement is not called a provider error. It
  becomes a confirmed label correction only after a moderator approves complete current
  package-label evidence.
- Metrics are field-specific, including `nutrient:<id>`, so one bad nutrient does not
  lower an unrelated field or assign a blanket trust score to the whole provider.
- Impossible DB-defined nutrient relationships are counted and excluded from canonical
  field selection. Other valid fields from the same source remain usable.
- Application roles cannot read or write this operational telemetry; access remains
  service-role only.

### `nutrient_source_mappings`

| Table                                             | Documented columns                                                                                                                                                                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nutrient_source_mappings`                        | `id`, `source_key`, `source_nutrient_key`, `source_unit_name`, `source_nutrient_name`, `nutrient_id`, `priority`, `mapping_method`, `review_status`, `review_reference`, `confidence`, `enabled`, observation counts/timestamps, `provenance`, and timestamps |
| `nutrient_source_mapping_observations`            | `source_key`, exact `source_nutrient_key` and normalized `source_unit_name`, neutral source name, anonymous observation count, first/last-seen times, and timestamps                                                                                          |
| `nutrient_mapping_deterministic_rules`            | `id`, exact source identity and unit, source name, canonical nutrient, rule version, unique review and evidence references, bounded review note, effective/enabled state, provenance, and timestamps                                                          |
| `nutrient_mapping_deterministic_backfill_runs`    | `id`, operation reference, rule and pending snapshot counts, approved and skipped totals, and start/completion times                                                                                                                                          |
| `nutrient_mapping_deterministic_backfill_results` | `id`, run and optional mapping references, exact source identity snapshot, approved-or-skipped result, bounded reason vocabulary, optional deterministic decision, and evaluation time                                                                        |
| `nutrient_mapping_review_decisions`               | `id`, `mapping_id`, source identity snapshot, `outcome`, previous and selected nutrient IDs, previous mapping method, bounded review note and evidence reference, decision origin, optional deterministic rule or human reviewer, and review time             |

Notes:

- `nutrient_definitions` remains the canonical owner of nutrient names, numbers, and
  default units. This table only explains how a source API field maps to that canonical
  row.
- Runtime barcode mapping resolves enabled `nutrient_equivalences` before form
  autofill, so source aliases such as USDA `1085` cannot bypass the canonical Total Fat
  field. Exact canonical rows take precedence if a response contains both forms.
- A `nutrient_equivalences` row with relation `alternate_basis` is not an alias. It
  names a different, app-defined nutrient that stands in for the canonical one when a
  food has no value for it, whichever source the value came from, as carbohydrate
  without fibre does for Total Carbohydrate. See
  [carbohydrate with and without fibre](normalized-food-nutrients.md#carbohydrate-with-and-without-fibre).
- Enabled mappings are reviewed identity decisions, not name-similarity decisions.
  Exact provider nutrient IDs, reviewed source keys, and approved dataset identities
  retain review evidence. Taxonomy/name similarity remains disabled and pending until
  reviewed into an identity-bearing method; seed runs may refresh only its observation
  metadata and cannot replace an approved or rejected identity.
- A deterministic rule is migration-owned, versioned reference policy. Only one version
  may be active for an exact provider/key/unit tuple. Runtime service credentials may
  read the rules for audits but cannot insert, update, or delete them. The rule remains
  inert until the canonical unit matches or a `reviewed_standard` or
  `moderator_verified` nutrient-specific conversion with full confidence provides the
  exact source-to-canonical unit path.
- Matching a deterministic rule approves the stable mapping UUID idempotently as
  `db_reviewed_api_key_match` and appends one `deterministic_rule` decision linked to
  that exact rule version. The decision has no fabricated human reviewer. Reprocessing
  the rule cannot duplicate the decision or silently change an already approved or
  rejected mapping.
- `run_deterministic_nutrient_mapping_backfill` is a migration-owner operation, not a
  runtime RPC. It evaluates every mapping that is pending at the start of the run and
  records one result row. Exact eligible rules approve; missing rules, missing reviewed
  unit conversions, and concurrent state changes remain skipped with their explicit
  reason. Completed run totals must equal the captured pending count. Service-role code
  may read the audit tables but cannot insert results or execute the backfill.
- Runtime lookup requires the exact normalized `(source key, nutrient key, source unit)`
  row. Equivalent unit spellings normalize to the same unit, while a genuinely different
  unit requires its own approved mapping plus a nutrient-specific reviewed conversion.
- Database constraints prevent pending mappings from being enabled, require evidence on
  approved rows, preserve reviewed semantic rejections, and prevent legacy semantic
  metadata from becoming canonical `food_nutrients` lineage.
- `id` is a stable review identifier; the exact source key/unit tuple remains the table's
  natural primary key. A disabled `pending_review` semantic candidate enters the
  data-operations queue only after a trusted product lookup reported its exact source
  key and unit, which `nutrient_source_mapping_observations` records. Candidates seeded
  from a provider taxonomy stay pending outside the queue until a product uses them.
  Exact approved mappings remain automated and never create routine review work.
- `get_nutrient_mapping_review_workspace(p_mapping_id)` returns one bounded candidate,
  its current suggested nutrient, the live count of product lookups that reported its
  exact key and unit, and only nutrient definitions with the same unit or a reviewed
  source-specific conversion. The stored `observation_count` is the seed's sample and
  is not shown as lookup evidence. `review_nutrient_source_mapping(...)` can approve
  that evidence-backed identity or exclude the candidate. Both functions require AAL2
  and `data_operations.nutrient_mappings.manage`.
- Approval changes the mapping method to `moderator_verified`, enables the mapping, and
  records an immutable `nutrient_mapping_review_decisions` row. Exclusion records the
  decision and leaves the candidate disabled. Neither action guesses a conversion or
  silently rewrites historical `food_nutrients`; older records require explicit safe
  reprocessing when applicable.
- The decision table is forced-RLS and service-role-only. Authenticated operators reach
  it only through the guarded functions, so reviewer identity and private notes do not
  enter ordinary application or API reads.
- The lookup index starts with source and source nutrient key so barcode mapping does
  not scan the full table.
- `20260727120000_canonical_barcode_nutrient_mappings.sql` restores the reviewed Open
  Food Facts label mappings, including Total Fat and gram-to-milligram Sodium, and
  rewrites applicable existing food snapshots through the enabled equivalence catalog.
- `20260902120000_open_food_facts_micronutrient_mappings.sql` adds the reviewed
  gram-unit Open Food Facts mappings observed on UPC `00030000581728` for Calcium,
  Iron, Potassium, and Vitamin D. Their source values convert to the canonical
  milligram or microgram units through nutrient-specific UCUM-backed conversion rows,
  so all four remain available in Manual Entry's Extended step instead of being
  discarded during barcode mapping.
- `20260902133000_complete_open_food_facts_mass_conversions.sql` completes that UPC's
  reviewed source-unit path with the missing gram-to-milligram conversions for Sodium
  and Cholesterol. The already-approved source identities can therefore retain all 17
  reported values instead of diverting those two values to mapping review.
- `20260910210000_deterministic_nutrient_mapping_rules.sql` adds the migration-owned
  exact-rule path and a reviewed Open Food Facts key-and-unit corpus for direct nutrient
  identities such as named sugars, minerals, vitamins, and fatty-acid components. A rule
  is installed only when its canonical nutrient definition exists in that environment;
  cross-unit rules become active only through their reviewed UCUM conversion. Every
  automatic result appends an immutable system decision. The same migration evaluates
  the complete existing pending-review snapshot and records one approved-or-skipped
  audit result per mapping; near-name, wrong-unit, broad-total, ratio, ambiguous,
  rejected, or conversion-incomplete candidates stay in review with a specific reason.
- `20261227043000_observed_nutrient_mapping_review_queue.sql` approves Open Food Facts
  `vitamin-k` in grams and micrograms as label Vitamin K (nutrient 1185, USDA 430,
  phylloquinone) through two deterministic rules and a reviewed UCUM gram-to-microgram
  conversion; menaquinone-4 and dihydrophylloquinone stay separate identities. The same
  migration limits the pending-mapping queue to observed key-and-unit pairs, restores
  `security_invoker` on `catalog_health_issue_occurrences`, and makes the dashboard and
  review workspace report live counts.

### `nutrient_unit_conversions`

| Table                       | Documented columns                                                                                                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nutrient_unit_conversions` | `source_key`, `nutrient_id`, `from_unit_name`, `to_unit_name`, `multiplier`, `conversion_method`, `confidence`, `observation_count`, `provenance`, and timestamps |

Notes:

- Conversion rows are source- and nutrient-specific because conversions such as vitamin
  IU values cannot be safely treated as universal unit math.
- The seed script stores `reviewed_standard`, moderator-reviewed, or paired
  API-observation provenance with each multiplier. `reviewed_standard` rows reference
  the official UCUM specification and licence rather than a live conversion service.
- A source mapping with a different unit cannot rely on same-family mass or energy
  assumptions. It remains unusable until this table contains the exact reviewed
  source/nutrient/from-unit/to-unit conversion.
- Open Food Facts observation rows come from trusted successful `product_api_cache`
  refreshes, not client-submitted food JSON. The cache write already exists, so the
  observation adds no provider request and does not occur on cache hits. Only the exact
  nutrient identity, a bounded neutral name, aggregate count, and first/last-seen times
  are retained. The service-role-only table has no user, barcode, product, nutrient
  amount, or raw-payload columns.

### `serving_measure_units` and `serving_measure_aliases`

| Table                     | Documented columns                                                                                                                                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `serving_measure_units`   | `key`, `display_label`, `short_label`, `dimension`, `base_unit_key`, `conversion_to_base`, `standards_code`, `display_order`, `is_default`, `enabled`, `source_key`, `source_reference`, `observed_at`, and timestamps |
| `serving_measure_aliases` | `unit_key`, `alias`, `normalized_alias`, `source_key`, observation counts/timestamps, and timestamps                                                                                                                   |

Notes:

- `serving_measure_units` has one enabled default per dimension and indexed display
  ordering.
- Count uses the generic `item` unit while the source label preserves the actual food
  form, such as `1 cookie`, `2 crackers`, `3 dumplings`, or `1 package`.
- Basic multiplication remains application code; available units, aliases, labels,
  enabled state, and conversion factors are database-owned.
- Authenticated users can read all five reference tables. Only service-role scripts can
  write them.
- Run `node scripts/seeds/catalog/seed_product_reference_data.mjs --sample-size=200` to sample USDA FoodData
  Central and Open Food Facts, then refresh mappings and serving observations against
  the reviewed local UCUM reference catalog. The workflow makes no NLM UCUM request.

`product_data_sources.ucum-standard` is the active reviewed unit-standard identity.
`product_data_sources.ucum-nlm` remains disabled as historical provenance. Existing
serving units and aliases reference `ucum-standard`; prior NLM conversion URLs remain
only in nutrient-conversion provenance as `previousServiceReference`.

### `food_servings`

Stores source-reported and user-entered serving sizes separately from each food's JSON
snapshot.

| Table           | Documented columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_servings` | `id`, `owner_user_id`, `user_food_list_item_id`, `custom_food_id`, `shared_product_submission_id`, `shared_product_id`, `shared_product_revision_id`, `shared_product_observation_id`, `source_observation_id`, optional `mass_volume_conversion_policy_id`, `serving_order`, `label`, optional `gram_weight`, optional `milliliter_volume`, optional `amount` and `unit_key`, `is_primary`, `measure_type`, `is_household_measure`, `source_measure_key`, `origin`, `gram_weight_method`, `calculation_basis`, `source`, `source_reference`, `confidence`, and timestamps |

Notes:

- A row points to exactly one food parent. Partial unique indexes enforce stable order
  and no more than one primary serving per parent.
- Every row must contain at least one exact basis: positive grams, positive milliliters,
  or a positive amount with a recognized unit. A gram value is not required for a
  volume-only or count/package serving.
- An exact package-volume observation may supply a primary volume-only serving when no
  separate package serving exists. The corrective backfill requires selected exact
  package provenance and does not inspect product names or categories.
- A calculated shared-product serving containing both grams and milliliters must link
  an enabled `shared_product_mass_volume_conversion_policies` row for the same product
  and observation. The trigger validates the ratio and copies the reviewed calculation
  basis; a generic density assumption cannot satisfy it.
- Parent-table triggers rebuild serving rows whenever food/source data changes. This
  keeps list items, custom foods, submissions, products, revisions, and observations
  synchronized without relying on browser writes.
- `source_observation_id` identifies the exact observation supporting the serving.
  A provider name, FDC ID, or product-level source is not sufficient field evidence;
  rows without an observation remain explicitly `unknown`.
- A list serving takes the lineage of one of its linked active shared product's
  servings only when its label, grams, milliliters, amount and unit all equal that
  serving's. Any other list or personal-food serving has no observation and is stored
  as `user-reported` when its source is `user-label`, otherwise as `unknown`.
- Canonical products retain both complete `serving` provenance and the normalized
  `servingWeightGrams` provenance used for nutrient math. The serving-lineage trigger
  accepts either path when linking an existing normalized row, preferring complete
  serving evidence. The August 2026 corrective backfill restored complete serving
  provenance and exact observation links where older catalog rows had only the weight
  path.
- `origin` distinguishes a package-label serving, source household measure, direct
  source weight, user-entered serving, calculated conversion, or unknown lineage.
  `gram_weight_method` separately records whether the gram value was reported,
  converted exactly from a weight unit, entered by the user, calculated from a measured
  weight-to-volume pair, or is unknown.
- `measure_type`, `is_household_measure`, and `source_measure_key` retain source measure
  semantics without using an internal key as display copy. `calculation_basis` records
  the measured relationship behind a calculated conversion when one exists.
- The serving-semantics trigger backfills only from an exact matching serving in the
  parent snapshot or linked source observation. It never infers lineage from a provider
  name, barcode, FDC identifier, food name, or category.
- The initial migration checks every existing parent row and backfills all valid serving
  data already present. Foods without a trustworthy serving stay empty; the migration
  does not invent a 100g package serving.
- The nutrition view loads these rows and defaults to the primary source serving. It
  offers a 100g view only when a mass basis or exact measured conversion exists. Mix may
  convert within weight, within volume, or between exact source servings; it crosses
  dimensions only through a measured relationship and preserves that calculation basis.
- Authenticated users may read their own serving rows and servings attached to active
  shared products. Only server/service-role paths may write them.

### `shared_product_mass_volume_conversion_policies`

Stores reviewed, product-specific mass-volume evidence used only when an exact label or
measurement supports converting a native package volume to grams.

| Table                                            | Documented columns                                                                                                                                                                             |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared_product_mass_volume_conversion_policies` | `id`, `shared_product_id`, `source_observation_id`, `grams_per_milliliter`, `calculation_basis`, `evidence_reference`, `reviewed_by`, `reviewed_at`, `enabled`, `created_at`, and `updated_at` |

RLS is forced and only the service role may manage rows. A partial unique index permits
one enabled policy per product. A trigger requires the evidence observation to carry the
same barcode as the product. The policy is not inferred from a title, category,
ingredient list, or broad food type. Volume-only products remain volume-only when no
reviewed conversion exists. The
`shared_product_primary_serving_has_complete_provenance` helper separately confirms
that the selected serving and any reported gram weight retain exact observation
evidence.

## Shared Product Catalog And Barcode Flow

### API Publication Concerns And Holds

`blendcalc_api_publication_concerns` stores private evidence-backed reports from users,
providers, brands, rights holders, or other reporters. Each row targets exactly one
`shared_products`, `food_image_assets`, `generic_food_datasets`, or
`product_data_sources` row and retains normalized reporter contact, concern type,
bounded HTTPS evidence references, urgency, status, and reviewed resolution. A partial
unique fingerprint makes repeated unresolved submissions idempotent.

`blendcalc_api_publication_holds` stores reversible blendCalcAPI holds for one exact
product, image, dataset release, or source. Partial unique indexes permit only one
active hold per subject. Each row records a reason code, safe public message, private
note, optional concern, placing actor/time, and release actor/time/note. Releasing
updates rather than deletes the row.

Product holds are mirrored into a high-severity `shared_product_conflicts` row by
`sync_blendcalc_api_product_publication_hold_conflict`, so the established readiness
gate withholds the product. `blendcalc_api_v1_source_has_active_hold` makes
source/dataset attribution fail closed. The trusted blendCalcAPI image reader filters
active image holds independently. Both tables force RLS and grant table access only to
`service_role`.

`blendcalc_api_catalog_product_readiness` is the canonical service-role-only projection
of shared-catalog readiness for blendCalcAPI consumers. It exposes explicitly named
`blendcalc_api_v1_status` and `blendcalc_api_v1_withholding_reasons` fields. The
service-only `get_blendcalc_api_catalog_product_readiness_passport` RPC returns the same
canonical status naming for privileged application reads.

The expand migration temporarily retained the previous publication table and
product-reader names as service-role-only rollout aliases. The contract migration
removes those aliases after all application callers switch to the canonical
`blendcalc_api_...` namespace.

| Table                                      | Primary Key             | Owner Scope                        | Purpose                                                                                                                    | Key Relationships                                                                                        |
| ------------------------------------------ | ----------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `shared_product_submissions`               | `id`                    | Exactly one account or guest actor | Community product submissions awaiting review or already reviewed                                                          | Nullable `submitted_by → auth.users.id` or `guest_actor_id → guest_product_actors.id`, optional reviewer |
| `guest_product_actors`                     | `id`                    | Service-only browser actor         | Opaque contribution provenance, one-successful-lookup trial lease and moderation enforcement                               | Optional FK from guest submissions; no Auth user or profile                                              |
| `nutrition_label_ocr_jobs`                 | `id`                    | One authenticated user             | Temporary queued/running state and bounded structured suggestions for an explicit nutrition-label scan                     | `user_id → auth.users.id`; private temporary Storage object                                              |
| `catalog_intake_requests`                  | `id`                    | One actor-scoped request key       | Service-only idempotency ledger for catalog intake retries                                                                 | Exactly one `actor_user_id → auth.users.id` or `guest_actor_id → guest_product_actors.id`                |
| `shared_product_submission_field_evidence` | `id`                    | Private proposed-field evidence    | Exact value, unit, basis, source observation, timestamp, confidence, and evidence references for each submitted field      | `submission_id`, matching `source_observation_id`                                                        |
| `shared_products`                          | `id`                    | Shared catalog                     | Approved active shared products searchable by all authenticated users                                                      | Optional approved submission/reviewer                                                                    |
| `shared_product_revisions`                 | `id`                    | Shared catalog                     | Historical revisions for approved products                                                                                 | `shared_product_id → shared_products.id`                                                                 |
| `shared_product_revision_changes`          | `id`                    | Shared catalog history             | Queryable old/new field values attached to an approved product revision                                                    | `revision_id → shared_product_revisions.id`                                                              |
| `shared_product_observations`              | `id`                    | Shared evidence/provenance         | API, user-label, manufacturer, or GS1 observations for a barcode                                                           | Optional submission/user links                                                                           |
| `shared_product_field_provenance`          | `id`                    | Shared evidence/provenance         | Which observation supplied each canonical shared product field                                                             | `shared_product_id`, `observation_id`                                                                    |
| `product_ingredient_statements`            | `id`                    | Shared evidence projection         | Exact reported ingredient statement/list/tree selected for a product, observation, or submission                           | Exactly one owner; optional source observation                                                           |
| `product_ingredient_components`            | `id`                    | Shared evidence projection         | Ordered relational ingredient tree preserving source text, nesting, reported percentages, and source payload               | `statement_id`, optional parent component and reviewed ingredient term                                   |
| `product_precautionary_statements`         | `id`                    | Shared evidence projection         | Exact package precautionary wording plus normalized statement type and allergens                                           | Exactly one owner; optional observation and revision links                                               |
| `shared_product_conflicts`                 | `id`                    | Shared moderation/provenance       | Open/resolved conflicts between observed values                                                                            | `shared_product_id → shared_products.id`                                                                 |
| `catalog_conflict_review_dispositions`     | `id`                    | Private catalog review             | Terminal insufficient-evidence outcome for one exact conflict evidence fingerprint                                         | `conflict_id → shared_product_conflicts.id`; `shared_product_id → shared_products.id`                    |
| `catalog_correction_origins`               | `id`                    | Private correction workflow        | Evidence-backed provider changes, field conflicts, and warning reports waiting on or linked to one real catalog correction | Product, base revision, exactly one origin, optional submission and resolved revision                    |
| `blendcalc_api_publication_concerns`       | `id`                    | Private blendCalcAPI review        | Evidence-backed correction, rights, attribution, privacy, and source concerns                                              | Exactly one product, image, dataset release, or source target                                            |
| `blendcalc_api_publication_holds`          | `id`                    | Private blendCalcAPI operations    | Reversible public-output holds with placing and release audit history                                                      | Exactly one product, image, dataset release, or source target                                            |
| `blendcalc_api_clients`                    | `id`                    | Private blendCalcAPI security      | Server-managed API consumer identity, ownership, and lifecycle                                                             | Optional owner and creator auth users                                                                    |
| `blendcalc_api_keys`                       | `id`                    | Private blendCalcAPI security      | Hashed API credentials, names, scopes, issue/use/expiry dates, rotation lineage, and revocation                            | `client_id → blendcalc_api_clients.id`, optional previous key                                            |
| `food_image_assets`                        | `id`                    | Shared image reference             | Source-backed product/ingredient image metadata rendered by ingredient UI                                                  | Optional `shared_product_id → shared_products.id`, optional barcode                                      |
| `catalog_product_purge_audit`              | `id`                    | Private operations audit           | Non-identifying completion record for an explicitly confirmed destructive product purge                                    | Optional `requested_by → auth.users.id`; intentionally stores no barcode or product id                   |
| `product_api_cache`                        | `(provider, cache_key)` | Server cache                       | External API response cache for searches, barcode lookup, and food detail                                                  | No user ownership                                                                                        |
| `user_catalog_submission_enforcement`      | `user_id`               | One current row per auth user      | Cumulative moderator rejection count and current public-sharing suspension                                                 | `user_id → auth.users.id`, optional latest submission/reviewer                                           |
| `product_submission_blocks`                | `id`                    | One auth user per block event      | Immutable history of public catalog submission suspensions                                                                 | `user_id → auth.users.id`, optional source submission                                                    |

An MFA-verified data operator can purge one exact UPC / GTIN through
`purge_catalog_product_by_barcode`, from the product page's delete dialog, after
retyping the barcode, with a standard reason. The maintained operations script previews
the same records through the service-only `service_preview_catalog_product_purge` before
it purges through `service_purge_catalog_product_by_barcode`. The apply
function takes an advisory lock, selects the explicit catalog relationship graph,
removes catalog, evidence, moderation, provider-cache, and Storage evidence records, and
fails closed if primary barcode rows remain. It never deletes anyone's private foods,
list items, current mix draft, or saved recipes, and it never matches recipe text. A
list item that pointed at the product keeps its food and nutrient rows; the
`user_food_list_items` foreign keys clear its catalog link. A favorite of the product
is removed with it, and the preview and the audit count those as `productFavorites`.
Preview `found` counts catalog, submission, observation, and cache records only, so a
barcode that exists only in people's own foods has nothing to purge. Immutable submission and
provider-snapshot triggers remain enabled; they recognize only the transaction-local
maintenance context established inside the protected purge function. The audit retains
the actor, reason, source, counts, and completion time but deliberately does not retain
the deleted barcode, product id, product name, or source payload.

### blendCalcAPI clients and keys

`blendcalc_api_keys` never stores a plaintext credential. The server returns a newly
generated key once and persists only its SHA-256 hash plus a short display prefix.
Browser roles have no table privileges. Rotation inserts the replacement and revokes
the prior key in one service-role-only database transaction; expiry, last use, explicit
revocation, and rotation lineage remain auditable.
Key expiry is optional at the database function boundary. Omitting it stores `NULL`;
the server never invents an expiry timestamp solely to satisfy transport typing.

### Isolated blendCalcAPI Publication Project

`infrastructure/blendCalcAPI/supabase/migrations/` owns a separate migration history
for the publication read model. Its `blendcalc_api` schema contains complete immutable
publication generations, public product and revision payloads, categories, attribution,
generation transition events, and bounded service-only safe request logs. The
application project's canonical tables remain authoritative and are never duplicated
as writable catalog structures.

The isolated generated schema contract is
`infrastructure/blendCalcAPI/supabase/database.types.ts`; it does not belong in
application source until a runtime consumer imports it.

The isolated schema also owns `api_request_observations`,
`api_shadow_parity_observations`, and `publication_sync_runs`. Browser roles have no
access. Privacy-safe request and parity observations retain only operation names,
status, timing, counts, an explicit database-failure flag, cache state, read mode, and
hashes for 35 days; they never
retain request identifiers or payloads. Service-role-only operational views expose
request p50/p95, database time, errors, rate limits, cache effectiveness, shadow parity,
generation state and age, source/target count and hash parity, sync duration/failures,
product additions/removals, and the latest production read mode. Recent alert views add
15-minute and one-hour windows plus aggregate pseudonymous API-key request and denial
maxima without returning a key or actor hash. The additive
`record_api_request_observation_v2` function records whether the database boundary
failed while the original function remains available during schema-first rollout.

Only `service_role` has schema usage or table/function privileges. `anon` and
`authenticated` cannot access this project through the Data API. A generation becomes
ready only when its stored product, revision, category, and attribution counts match the
source declaration. Stored payload hashes and representative source-equivalent search
results must also pass parity before activation. `category_search_text` preserves the
canonical source category ranking input without exposing private source records, while
`search_publication_generation_products` verifies a candidate and
`search_active_publication_products` reads only the active generation. Activation
atomically replaces the complete visible generation; the previous generation becomes
retired and remains available for bounded rollback.

`safe_request_logs` retains one server-generated request UUID, a fixed endpoint
template, bounded method, response status, duration, keyed actor pseudonym or explicit
anonymous actor, rate-limit result, observation time, and 35-day expiry. It deliberately
has no raw URL, path parameter, query, body, header, IP address, credential, plaintext
actor identifier, or evidence column. `record_safe_request_log` is idempotent by request
UUID, executable only by `service_role`, and prunes at most 500 expired records per
write. Browser roles have no schema or table access.
See [Publication Database Isolation](blendCalcAPI/database-isolation.md).

### `shared_product_submissions`

Stores account or guest product contributions before/after moderation.

| Table                        | Documented columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared_product_submissions` | `id`, `submitted_by`, `guest_actor_id`, `barcode`, `product_name`, `brand_owner`, `category_option_id`, `food`, `consent_to_share`, `status`, `verification_status`, `matched_source`, `matched_reference`, `validation_report`, `evidence_paths`, `evidence_complete`, `submission_intent`, `submission_kind`, `target_shared_product_id`, `base_revision_id`, `change_summary`, `label_observed_at`, `queue_resolution`, `reviewed_by`, `reviewed_at`, `review_note`, `created_at`, `updated_at` |

Notes:

- Public sharing requires `consent_to_share = true`.
- Exactly one actor is required: an account `submitted_by` or `guest_actor_id`.
  Guest origin is immutable. A private food/list row is not a submission prerequisite;
  browser clients cannot supply an account identity to impersonate a submitter.
- Guest evidence remains private and service-owned under
  `guest/<actor-id>/<upload-id>/<role>.<ext>` in the existing evidence bucket.
  Account RLS still exposes only the current authenticated submitter's own rows;
  guests receive no submission-history or evidence read grant.
- `status` can be `pending`, `approved`, `rejected`, or `auto_declined`.
- `verification_status` is workflow metadata, not field trust. `exact_identity` means
  an external source matched the exact barcode; `manual_review` means a human reviewed
  the submission. Neither state verifies every product field. Selected field evidence
  remains authoritative in `shared_product_field_provenance`.
- `auto_declined` is retained for historical machine-block audit rows and does not count
  as a human rejection. Current same-GTIN differences use the evidence-backed correction
  workflow instead of receiving this status based on value magnitude.
- `queue_resolution` distinguishes deterministic legacy-queue outcomes.
  `already_available` is an accepted no-op because the active catalog already contains
  the submitted values. `stale_revision` and `catalog_now_exists` close an obsolete
  proposal without penalty and require any remaining change to be resubmitted against
  the current catalog state.
- `validation_report` carries barcode/source comparison and nutrient validation results
  for moderation.
- `category_option_id` points to the canonical DB-backed app category selected or
  resolved before submission. Raw API categories remain inside `food` for source proof
  and future remapping.
- `submission_kind` is `new_product` or `product_update`. Product updates must point to
  both the active shared product and the exact base revision used for comparison.
- Product-update proposal fields are immutable after insertion. Status, reviewer,
  review time, review note, and verification status remain mutable workflow metadata;
  the proposed identity, category, label snapshot, evidence, base revision, and
  structured differences cannot be edited or deleted in place.
- `submission_intent` distinguishes ordinary catalog sharing from an explicit
  `catalog_correction`. A correction may reach moderation even when its differences
  would be too large for an ordinary same-barcode submission.
- `change_summary` stores structured before/after values and exact-source research
  results. `label_observed_at` records when blendCalc received the label; it does not
  claim to be the manufacturer's effective date.
- A user may have only one pending correction against a specific base revision.
  Different users may independently submit supporting or conflicting package evidence;
  approving one correction makes the others stale through the existing revision guard.

### `guest_product_actors`

Service-only browser contribution/trial metadata, introduced by
`20261128180000_guest_product_contributions_and_barcode_trial.sql`.

Columns: `id`, `created_at`, `barcode_trial_used_at`,
`barcode_trial_claim_token`, `barcode_trial_claim_expires_at`,
`moderator_rejection_count`, `sharing_suspended_until`.

- No Auth account, profile, recipe, fingerprint or raw network address is stored.
  Ordinary page views do not insert an actor; bounded barcode/intake operations create
  one lazily using the opaque HttpOnly browser cookie.
- Forced RLS denies all browser-role table access. `service_role` owns actor creation
  and updates; the narrowly granted export-owner read is described below.
- `claim_guest_barcode_trial(uuid,uuid)` atomically returns `claimed`, `busy` or `used`.
  Claims last two minutes; an expired abandoned claim can be replaced.
- `finish_guest_barcode_trial(uuid,uuid,boolean)` updates only the matching active
  claim. A found product consumes the allowance; failure releases it. A stale claim
  cannot consume or reset another request's allowance. Both RPCs are service-only.
- Guest submissions use a real FK and exactly-one-actor constraint. Pending guest
  barcode uniqueness and an actor/time index bound duplicate intake and ownership
  queries. The immutable-origin trigger prevents reassignment after insertion.
- Human rejections maintain the guest count and start a six-calendar-month sharing
  suspension after rejection 51. The existing account rejection counter and immutable
  account block history remain unchanged. Automated declines do not count.
- `20261128181000_guest_product_rehearsal_export_boundary.sql` appends guest FKs to the
  maintained restricted submission/ledger views and exposes the minimal actor relation
  through the same inert export owner/reader boundary. This preserves the restore FK
  graph and XOR constraints without granting the reader raw source-table access.
  Frozen native Rehearsal source/privacy policies and existing baselines remain pinned;
  a future new baseline requires a separately reviewed source-policy refresh rather
  than silently accepting a new fingerprint.

### `nutrition_label_ocr_jobs`

Stores short-lived state for user-requested nutrition-label recognition. Browser roles
have no table or function access; authenticated application routes use the service role
and always bind reads and cancellation to the verified `user_id`.

- `storage_path` is exactly `<user_id>/<job_id>.webp` in the private
  `nutrition-label-ocr-temporary` bucket.
- `(user_id, input_sha256, processor_version)` is unique so an identical current scan
  reuses its queued, running, or completed result instead of starting duplicate work.
- Claims are atomic, become reclaimable after 75 seconds (beyond the worker's 60-second
  hard limit), and allow at most three processing attempts. Claim, completion, and
  failure functions are service-role only.
- `result` may contain only bounded structured nutrient, qualitative, serving, and
  confidence suggestions. Raw OCR text and image bytes never enter the table.
- Jobs expire after 24 hours. The worker removes the image after completion or terminal
  failure, cancellation removes it immediately, and the daily cleanup removes expired
  orphaned images before deleting their rows.

### `catalog_intake_requests`

Stores no submitted food, image, evidence path, or raw request body. It retains an
actor-scoped idempotency key, SHA-256 request fingerprint, processing state, and the
safe terminal HTTP response needed to replay a completed request.

- `begin_catalog_intake_request` atomically returns `acquired`, `in_progress`,
  `conflict`, or `replay`. A reused key with a different fingerprint always conflicts.
- Account callers retain the original `begin_catalog_intake_request` and
  `complete_catalog_intake_request` signatures. Guest callers use the distinctly named
  `begin_guest_catalog_intake_request` and `complete_guest_catalog_intake_request` with
  the same result contract, without PostgREST overload ambiguity. Exactly one account
  or guest actor is required; the same textual key is independent between actors.
- `complete_catalog_intake_request` finalizes an acquired key exactly once. Terminal
  responses are replayed without rerunning submission, revision, observation, or image
  work.
- The ledger is forced-RLS and service-role-only. The app intake route acquires the
  key before evidence upload or any catalog mutation. Fingerprints cover parsed form
  values and evidence content bytes, not multipart boundaries or file names. Current
  browser clients retain one uncertain attempt's exact body/key in memory for retry;
  edited product facts start a fresh attempt. Legacy clients without a key receive a
  server-generated request key and still acquire before writing.
- Completion stores only a safe terminal response. An unavailable completion must not
  replace a successful product result with a recorded failure. The next same-key retry
  replays confirmed completion or remains in progress without repeating writes.
- Processing rows are deliberately not stolen after a timeout. An ambiguous worker
  failure therefore cannot cause a retry to duplicate downstream writes; operational
  recovery must resolve the original request or require a new key.

### `user_catalog_submission_enforcement`

Stores the current public-catalog sharing enforcement state for each user with at least
one moderator-rejected submission.

| Table                                 | Documented columns                                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_catalog_submission_enforcement` | `user_id`, `moderator_rejection_count`, `sharing_suspended_until`, `latest_rejected_submission_id`, `latest_rejected_by`, `latest_rejected_at`, `created_at`, `updated_at` |

Notes:

- `moderator_rejection_count` is cumulative and increases only when a moderator changes
  a submission from another state to `rejected`. `auto_declined` submissions do not
  count.
- The 51st moderator rejection starts a six-calendar-month public-sharing suspension.
  A later rejection after an expired suspension starts another six-month suspension;
  private food saving and every non-public catalog feature remain available.
- `latest_rejected_submission_id`, `latest_rejected_by`, and `latest_rejected_at` retain
  the latest review evidence without duplicating the complete submission or moderator
  note.
- `private.record_moderator_catalog_submission_rejection` updates the count and any new
  suspension atomically in the same transaction as the review status change. Each new
  suspension also appends a `product_submission_blocks` audit event.
- Authenticated users may read only their own row and cannot alter it. Moderator account
  review reads all current rows through the server-only service-role boundary.

### `product_submission_blocks`

Stores one audit event for every public catalog sharing suspension. Current submission
eligibility comes from `user_catalog_submission_enforcement`; this table preserves the
threshold count, first and latest rejection timestamps, suspension end, triggering
submission, reviewer, and policy note used at that moment.

### `shared_products`

Approved canonical blendCalc catalog product. This table and its normalized child rows
are the source of truth for published app reads and the planned public product API;
external API rows are evidence or missing-field candidates, not competing public
product authorities.

| Table             | Documented columns                                                                                                                                                                                                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared_products` | `id`, `barcode`, `product_name`, `brand_owner`, `search_text`, `category_option_id`, `food`, `source`, `source_reference`, `confidence`, `status`, `approved_submission_id`, `approved_by`, `last_verified_at`, `canonical_provenance`, `compatibility_summary`, `created_at`, `updated_at` |

Notes:

- Search uses indexed `search_text` assembled from the product name, canonical
  brand/owner value, barcode, canonical and alternate identity, categories, package and
  household-serving descriptions, source identifier values, structured and list
  ingredients, ingredient-analysis tags, additives, explicit allergen disclosures,
  precautionary statements, labels, and market/language metadata. It supports partial
  fragments across those fields without indexing arbitrary JSON or nutrition values.
  Server and API ranking keep direct names ahead of brand or responsible organization,
  then category and supporting metadata. Active official safety-alert relationships are
  searched separately so a recalling supplier can find affected products without
  becoming the product's canonical brand.
- Barcode lookup reads the active canonical row before source caches or external APIs.
  Complete rows make no external product request. A legally reusable exact-source value
  may fill only a field that is still missing through
  `apply_shared_product_external_enrichment` or the identity-and-precautionary companion
  `apply_shared_product_supplemental_enrichment`. Both write the source observation,
  selected provenance, normalized projections, and a revision through a service-only
  transaction.
- Existing nonmissing canonical values are never replaced by automatic provider
  enrichment. Data with incompatible storage or redistribution terms remains in its
  isolated cache or source-backed asset table and is not copied into the future public
  dataset.
- `apply_external_ingredient_statement_normalization` is executable only by
  `service_role`. It accepts a complete previewed before/after food snapshot, rejects
  unrelated field or provenance changes, rejects moderator-reviewed canonical rows,
  preserves precautionary evidence, uses an exact whole-snapshot concurrency check, and
  appends a linked revision for each canonical update. It performs no provider request.
- The `food` JSON preserves source identity separately from catalog status. For
  USDA-backed products this includes `sourceKey`, the DB-provided `sourceLabel`,
  `sourceDataType` (`Branded`, `Foundation`, `SR Legacy`, or `Survey (FNDDS)`), and
  available source publication/modification dates.
- Canonical food snapshots distinguish `foodIdentityType` as `packaged`, `generic`,
  `private-custom`, or `unknown`. Existing shared products/submissions are backfilled as
  packaged. Provider adapters assign source-specific identity; exact GTIN or brand
  evidence can identify a package, and all other unclassified snapshots remain unknown
  instead of interpreting provider datatype strings in shared application code.
- When a source supplies them and source policy permits canonical storage, `food`
  preserves a versioned normalized ingredient statement and `ingredientList`, recursive
  `structuredIngredients`, `ingredientAnalysis`, `additives`, explicit `allergens`,
  explicit `traces`, `dietaryTags`, `labels`, `packageQuantity`, and
  `sourceMetadata`. `sourceMetadata` includes source language, revision/schema version,
  market countries, created/published/available/modified/updated/discontinued
  timestamps, completeness, quality tags, obsolete state, and tag-source evidence.
  Each independently accepted field keeps its source in `fieldProvenance`. Untouched
  provider wording remains in its private cache or source observation rather than being
  exposed as the canonical display value.
- `ingredientAnalysis.derivedTraceTags` records a provider-derived ingredient analysis
  only. It is not promoted into `food.traces` and therefore cannot become a package
  `May contain` disclosure.
- USDA barcode products use exact normalized GTIN matches and keep the newest active
  `Branded` record. Missing nutrient values remain missing; values from unrelated USDA
  records are not blended into the product.
- The disposable local seed includes a focused USDA-backed El Pato jalapeno salsa
  fixture for canonical GTIN `00072360002031` (printed UPC `072360002031`). Its raw USDA
  observation, normalized canonical fields, reported-zero nutrient states, serving,
  relational provenance, and separately licensed Open Food Facts front-image metadata
  exercise Manual Entry without allowing outbound provider requests in test mode.
- Compatibility summaries are rebuilt from compatibility facts.
- `category_option_id` is inherited from the approved submission. A database trigger
  blocks publication when no enabled canonical category can be resolved.
- `food.foodCategory` mirrors the canonical category label on custom foods, saved-list
  snapshots, submissions, active products, and revisions. Raw source category strings
  remain separately preserved in `food.categories`.
- `shared_product_revisions.category_option_id` copies the published product category so
  historical revisions retain the category used at publication.
- Trusted blendCalcAPI v1 server code reads this table through `get_blendcalc_api_product_v1` and
  `search_blendcalc_api_products_v1`. These raw RPCs are executable only by `service_role`;
  browser `anon` and `authenticated` roles must use the versioned HTTP routes and cannot
  bypass their public-safe serializer. Both RPCs require an empty result from
  `blendcalc_api_v1_product_readiness_reasons`; therefore an active catalog row is not
  automatically an API-publishable row.
- `blendcalc_api_v1_product_readiness` is a service-role-only diagnostic view over every
  active shared product. It reports the profile key, `verified`, `under_review`, or
  `incomplete` publication status, exact block reasons, and separate quality dimensions
  for identity, required nutrition, servings, ingredient/allergen evidence, provenance,
  conflicts, recency, and redistribution without exposing private evidence to API
  consumers.
- `blendcalc_api_v1_published_products` is the service-only, read-only inventory of the
  canonical products currently exposed by blendCalcAPI v1. It filters the readiness
  contract to publishable rows and includes catalog lineage, current revision,
  verification timestamps, quality dimensions, and the exact product endpoint path.
  `shared_product_submissions` remains community intake and is never treated as API
  acceptance.
- `catalog_product_readiness` is the service-only reusable status record for canonical
  products. It reports `Active`, `Waiting for review`, or `Blocked` for the shared
  catalog; `Ready` or `Withheld` for blendCalcAPI v1; and explicit
  `searchable_in_blendcalc`/`usable_in_blendcalc` booleans. An API-withheld product can
  remain available inside blendCalc because catalog usefulness and public
  redistribution are separate decisions.
- `catalog_health_issue_occurrences` normalizes current API-publication reasons,
  material catalog conflicts, missing catalog revisions, accepted revisions without
  queryable change rows, observed nutrient-mapping gaps, enabled source-policy gaps,
  changed or unreadable watched source documents, active/import-enabled dataset gaps,
  and warning-policy coverage gaps. The view runs with `security_invoker`, so a reader
  needs its own grants on every base table. Every row uses
  an `app_issue_codes` contract for urgency, work ownership, supported action, and
  reviewed repair capability. Disabled unused datasets do not create failures.
- `catalog_health_review_dispositions` stores append-only `accepted_withheld`
  publication outcomes and `accepted_evidence_gap` diagnostic outcomes for one exact
  product fingerprint, including the private review note, bounded issue snapshot,
  reviewer, and timestamp. Authenticated clients have no direct table access.
- `catalog_health_actionable_issue_occurrences` removes a currently matching
  accepted-withheld API-publication fingerprint or accepted-evidence-gap product
  diagnostic fingerprint from operator queues. Raw occurrences, product data, revision
  history, and API publication remain unchanged. Changed product, revision, observation,
  submission, occurrence timestamp, or issue-set evidence automatically becomes
  actionable again. Fingerprints are evaluated only for their matching disposition
  outcome and once per disposed product through materialized CTEs, so unrelated review
  categories and repeated occurrence rows do not cause repeated readiness evaluation.
- `catalog_health_repair_runs` is the immutable audit header for one AAL2 dry run or
  apply request against an open occurrence. It records the requesting user, issue,
  approved handler, linked dry run, status, bounded outcome counts, summary, and timing.
- `catalog_health_repair_run_items` records each field, nutrient, serving, or revision
  item considered by a run, its changed/skipped/unresolved/failed outcome, a stable
  reason code, and bounded before/after audit values. These records never replace
  source observations or accepted revision snapshots.
- `run_catalog_health_repair` is the only browser-session repair boundary. Apply
  requires a successful same-user dry run from the previous hour with at least one
  exact candidate. Provenance handlers link unchanged canonical fields, nutrients, or
  a primary serving to exact, attribution-complete observations for the same barcode.
  The revision handler may restore a missing first revision only from an exact approved
  matching submission or exact stored source observation. It may restore missing
  `shared_product_revision_changes` only from that revision's already-valid structured
  change summary. Missing, conflicting, non-redistributable, or ambiguous evidence
  remains unresolved rather than becoming invented history.
- `blendcalc_api_publication_profiles` stores versioned fail-closed hard gates separately
  from the broader canonical catalog. The default blendCalcAPI v1 packaged-product profile links
  to `blendcalc-api-v1-packaged-core-v1`, requires evidence-backed core identity and serving
  fields, accepts only reported/reported-zero/exactly derived nutrient states, blocks
  unreviewed nutrient mappings and medium/high open conflicts, and expires stale
  verification. A failed row remains canonical but is omitted from API reads.
- `product_regulatory_disclosure_profiles` stores reviewed label contexts separately
  from product observations. Standard Nutrition Facts, regulated alcohol, permitted
  sparse, case-specific kombucha, and unknown contexts each retain authority, region,
  policy source, review date, and whether moderator review is required. Product JSON may
  reference only a known profile; no trigger infers one from a product name or category.
- `food.alcoholByVolume` is optional and valid only as an explicit `volume-percent`
  observation between 0 and 100. A reported zero uses `reported-zero`; an omitted ABV
  remains absent and unknown. The same validation protects submissions, canonical rows,
  and revisions.

### Catalog health review and repair audit

| Table                                  | Documented columns                                                                                                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_health_review_dispositions`   | `id`, `shared_product_id`, `issue_fingerprint`, `outcome`, `review_note`, `issue_count`, `issue_snapshot`, `reviewed_by`, `reviewed_at`                                                                                             |
| `catalog_health_repair_runs`           | `id`, `requested_by`, `occurrence_key`, `issue_code`, `repair_key`, `mode`, `dry_run_id`, `status`, `candidate_count`, `changed_count`, `skipped_count`, `unresolved_count`, `error_count`, `summary`, `started_at`, `completed_at` |
| `catalog_health_repair_run_items`      | `id`, `run_id`, `item_key`, `result`, `reason_code`, `before_value`, `after_value`, `created_at`                                                                                                                                    |
| `privileged_queue_admission_decisions` | `id`, `queue_name`, `subject_type`, `subject_key`, `evidence_fingerprint`, `outcome`, `reason_code`, `evidence_snapshot`, `created_at`                                                                                              |

Notes:

- Both tables use forced RLS. Browser roles have no direct table privileges; only the
  permission-checked repair RPC writes them.
- `requested_by` and `dry_run_id` make an apply run traceable to the exact user and
  safety check that authorized it.
- Before/after JSON stores bounded repair evidence only. Raw provider payloads remain in
  their existing observation owners.
- Run-item reason codes are machine contracts. Friendly operator wording remains in the
  application message catalog.
- `catalog_health_field_value` is `stable`, not `immutable`, because `to_jsonb` builds
  its result; no index, constraint or column default depends on it.
- `privileged_queue_admission_decisions` is immutable, forced-RLS, and service-only. It
  records conservative automatic queue resolutions and single-owner routing without
  replacing the underlying submission, provider snapshot, conflict, or repair audit.
- `apply_catalog_queue_admission` closes only stale provider snapshots, provider values
  already reflected by exact canonical values/evidence, and normalized-equivalent
  product-name or brand conflicts. `resolve_catalog_submission_queue_admission` accepts
  only a current product/revision evidence snapshot produced by the trusted server.
- `resolve_catalog_conflict_queue_admission` closes one open conflict after the trusted
  server found that each provider's latest record agrees with the stored value
  (`provider_latest_record_agrees`) or that the provider value cannot be true
  (`provider_value_impossible`). It returns false and changes nothing unless the
  conflict's field and observed values, the product's `updated_at`, and every named
  provider snapshot are exactly what the server compared; each snapshot must be its
  provider's latest record for the product and observed after the conflict opened.
  Observed values are compared through `private.jsonb_with_double_numbers`, which reads
  every number as a double, because the server's JSON copy cannot keep the extra digits
  of differences the database computed. It refuses a conflict a pending provider change
  or a linked correction owns, and dismisses a correction origin still waiting on the
  closed conflict.

### `shared_product_revisions` and `shared_product_revision_changes`

Every approved publication appends a revision. New revision columns include
`submission_id`, `supersedes_revision_id`, `change_summary`, and `label_observed_at` in
addition to the canonical food snapshot, source, source reference, category, creator,
revision number, and timestamps.

For an approved product update, a database trigger verifies that the submission's
`base_revision_id` is still the latest revision before the active product can change.
Another trigger copies the submission and observed-label metadata onto the new revision.
`shared_product_revision_changes` then stores one row per changed field with
`field_path`, `field_label`, `change_type`, `previous_value`, `new_value`, and
`severity`. These service-role-only rows make future API history queryable without
parsing every historical food document. Older revisions keep their original snapshots.
When two exact stored snapshots differ but the later revision lacks a valid structured
summary, the database derives leaf-level before/after rows from those snapshots and
labels the changed fields in human-readable terms. This reconstructs recorded history;
it does not infer a value or claim unsupported source evidence. The snapshot comparison
and field-label helpers are `stable`, not `immutable`, because `jsonb_build_object`,
`jsonb_agg` and `concat` build their results. A database test fails when any immutable
SQL function calls one of these stable JSON, text formatting, clock or settings
functions.

`catalog_change_summary_is_valid` requires each new product-update submission to carry
at least one uniquely named, typed change with both previous and submitted values.
The revision trigger rejects malformed update summaries and writes the complete
structured set in the same publication transaction. Trusted server code calls
`get_blendcalc_api_product_revision_history_v1`, which is a bounded service-role-only raw
reader over publication-ready products. The versioned HTTP serializer further allowlists
field paths, replaces stored labels with API-owned wording, and reduces values to bounded
public shapes. Browser roles cannot execute the RPC directly. Revision snapshots,
private evidence, arbitrary JSON, and reviewer identities are never returned. Historical
rows are left with empty changes when no retained evidence can prove the difference.

Every revision after Revision 1 must differ from and link to its exact predecessor. The
database rejects identical snapshots instead of creating duplicate review work and
automatically derives a valid structured summary when a caller omits one. The migration
backfills all reconstructable historical summaries and change rows through the same
comparison. `get_catalog_product_revision_context` returns only bounded revision
metadata and those human-readable differences to MFA-verified catalog reviewers and
data operators; it never returns the full food snapshots.

An AAL2 data operator may use the shared dry-run-first catalog repair boundary to repair
historical structural gaps without editing rows manually. A missing first revision is
reconstructible only when the canonical snapshot exactly matches its approved
submission or exact stored source observation. A later revision receives change rows
only when its existing structured `change_summary` already proves the field, change
type, values, and severity. Every attempt is recorded in the immutable repair audit;
unrecoverable history remains explicitly unresolved.

Product updates merge only the fields named in the reviewed `change_summary`.
Unsubmitted nutrients and metadata remain canonical, unchanged selected provenance is
retained, and the shared row keeps its existing whole-product source identity. New
label-review provenance replaces only the approved field paths.

### Product Evidence And Cache Tables

`shared_product_observations`, `shared_product_field_provenance`, and
`shared_product_conflicts` hold the evidence trail behind shared catalog data.
Observations retain the neutral provider key/reference, source licence, observed time,
content hash, normalized value, raw source payload, and optional private
submission/user links. The public API reads only the observation ID, source, reference,
and observed time from the selected row; raw payloads and private links remain
service-role only. Trusted server-side catalog hydration has explicit read access to
observations so authenticated app routes can return selected provenance without
granting browsers direct access to the evidence tables.

`catalog_conflict_review_dispositions` records that an MFA-verified catalog reviewer
could not determine a field from the currently stored evidence. Its fingerprint includes
the conflict identity, product, field, observed values, and severity. The service-only
`catalog_actionable_product_conflicts` view excludes a matching unchanged fingerprint,
conflicts linked to a pending correction, and provider-generated conflicts already
represented by their owning provider-change review. The companion
`catalog_actionable_provider_change_reviews` view excludes reviews already owned by a
correction workflow. Underlying evidence remains intact; changed material evidence
automatically returns to the appropriate single queue owner. Rows are private and do
not grant browser access to source evidence.

`shared_product_submission_field_evidence` is the private, append-only bridge between
one proposed field and the exact submission-owned source observation supporting it.
Each row retains the source value before normalization, nullable source unit and basis,
field observation time, bounded unreviewed confidence, and one or more bounded evidence
identifiers. A database trigger prevents evidence from borrowing an observation owned
by another submission. Browser roles have no access, and proposed confidence
cannot claim canonical verification. `NULL` unit or basis means not applicable or not
reported; it never authorizes a conversion. Canonical selection remains separately
owned by `shared_product_field_provenance` after review.

`shared_product_field_provenance` stores the canonical field path, selected observation,
source and normalized values, confidence, evidence method, and selected state. Evidence
methods in storage are `exact-barcode`, `label-review`, and `cross-source`; blendCalcAPI v1 maps
them to the bounded public vocabulary `exact-barcode`, `package-label`, and
`corroborated-sources`, while explicit moderator-reviewed confidence maps to
`moderator-reviewed`. Exact barcode identifies the provider product record but does not
blanket-verify all provider fields, so uncorroborated provider values remain
`imported`. Missing selected provenance stays unknown.

### Relational ingredient evidence

Ingredient normalization is a lossless projection of reported source evidence, not a
replacement for the canonical food snapshot or raw observation. Parent-table triggers
run `sync_product_ingredient_evidence` whenever a shared product, observation, or
submission changes.

| Table                           | Documented columns                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product_ingredient_statements` | `id`, exactly one owner id, `source_observation_id`, `source_field`, `extraction_method`, `language_code`, `source_key`, `raw_statement`, `source_value`, `content_hash`, `created_at`, `updated_at`                                                                                                                                                          |
| `product_ingredient_components` | `id`, `statement_id`, `parent_component_id`, `ingredient_term_id`, `source_path`, `source_order`, `depth`, `source_component_id`, `source_text`, `normalized_text`, `language_code`, `percent_exact`, `percent_estimate`, `percent_min`, `percent_max`, `processing_state`, `vegan_status`, `vegetarian_status`, `source_payload`, `created_at`, `updated_at` |

Notes:

- The projection prefers a provider-reported structured ingredient tree, then a
  provider-reported ordered ingredient list, then the raw ingredient statement.
- Structured trees retain exact parent-child relationships, array order, source paths,
  source component IDs, source wording, language, and the source payload. Reported
  exact, estimated, minimum, and maximum percentages remain separate columns.
- A raw ingredient statement is retained as one explicitly unparsed statement. The
  database does not guess ingredient boundaries from commas, parentheses, or other
  punctuation.
- `source_observation_id` links canonical product evidence to the selected ingredients
  observation when field provenance exists. Observation-owned projections point back
  to that same observation.
- Synchronization never invents percentages, processing states, canonical terms, or
  parent relationships. Missing information remains null.
- Compatibility facts produced by an ingredient-statement rule link both the exact
  `product_ingredient_components` row and the reviewed
  `food_compatibility_match_rules` row that generated the fact.
- These evidence tables are service-role-only. Browser roles receive bounded server
  disclosures rather than unrestricted access to source evidence.

### Precautionary statement evidence

Precautionary-label storage preserves what the package or permitted source actually
reported. Normalized fields support filtering and policy evaluation without replacing
the exact source wording.

| Table                              | Documented columns                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product_precautionary_statements` | `id`, exactly one owner id, `source_observation_id`, `shared_product_revision_id`, `statement_type`, `statement_text`, `normalized_allergens`, `language_code`, `source_field`, `source_key`, `source_reference`, `label_observed_at`, `source_payload`, `content_hash`, `created_at`, `updated_at` |

Notes:

- `statement_type` is `may_contain`, `shared_equipment`, `shared_facility`, or
  `other_precautionary`. It describes source wording and does not assign a relative
  level of risk.
- `statement_text` retains exact package/source wording. Distinct statements remain
  distinct even when they normalize to the same allergen.
- `normalized_allergens` supports reviewed compatibility matching. Ordinary ingredient
  text and provider hypotheses do not become package precautionary statements.
- Canonical rows link the selected source observation and current product revision when
  available. Observation and submission rows retain their own evidence independently.
- `sync_product_precautionary_statements` rebuilds the projection when source food JSON
  changes. Existing compatibility facts link the exact statement and active immutable
  match rule rather than flattening all cross-contact evidence into one trace list.
- When an exact statement-linked precautionary fact and a flat `label_trace_field` fact
  identify the same owner, tag, and fact type, extraction retains the exact
  statement-linked fact and removes only the duplicate flat fact.
- Authenticated and anonymous reads are limited by RLS to statements attached to active
  shared products. Service-role paths manage observation and submission evidence.

`product_api_cache` reduces external API load and is readable/writable only through
server code using the `service_role`. Browser roles receive no table privileges. Its
`(provider, cache_key)` primary key keeps each source in a separate namespace.
`request_kind`, `status_code`, `response`, `fetched_at`, `expires_at`, and optional
`etag` support positive/negative caching, conditional refreshes, and short
stale-on-outage fallback without turning cached provider data into canonical blendCalc
data. Negative results keep their provider status code and store an explicit non-null
JSON outcome marker; `null` never doubles as both “not found” and “missing cache data.”
Provider and request-kind names use normalized kebab-case so a new integration can use
the shared request boundary without a new provider-specific schema constraint.

`product_source_request_budgets` stores service-only operational ceilings by provider
and request kind. `get_product_api_cache_health` reports configured budgets together
with cache size, expiry, and provider distribution. `cleanup_expired_product_api_cache`
deletes one locked, bounded batch of expired rows so maintenance cannot turn into an
unbounded request. These operational records contain no user, query, or barcode data.

### Reviewed product resolution policy and source coverage

Accuracy-sensitive product matching, field selection, difference severity, category
suggestion, USDA subtype ranking, and nutrition-completeness scoring share one reviewed
policy version instead of private runtime constants.

| Table                                      | Primary key                          | Purpose                                                                                      |
| ------------------------------------------ | ------------------------------------ | -------------------------------------------------------------------------------------------- |
| `product_resolution_policy_versions`       | `key`                                | Owns the active reviewed version and its identity, numeric, serving, and category boundaries |
| `product_resolution_rank_values`           | Policy, ranking context, value       | Stores confidence and provider-subtype ordering                                              |
| `product_resolution_scoring_weights`       | Policy, scoring context, metric      | Stores field-completeness and category-candidate weights                                     |
| `product_resolution_difference_thresholds` | Policy, comparison context, severity | Stores ordered low, medium, and high comparison boundaries                                   |
| `product_resolution_ignored_terms`         | Policy, term context, term           | Stores reviewed noise terms used by bounded matching                                         |
| `product_source_field_coverage_policies`   | Policy and provider                  | Sets separate expiry periods for reported fields, absent fields, and exact product misses    |
| `product_source_field_coverage`            | Barcode, provider, field             | Records an expiring successful lookup outcome for one exact product field                    |

`nutrition_completeness_profiles` links each profile to the reviewed assessment policy
and owns exact, mapped, derived, and missing scores; required and recommended weights;
and the partial-label boundary. Their database constraints preserve score ordering.

Source-field coverage is server-only operational state. It may prevent a repeated
provider request while its expiry is fresh, but it is not provenance, verification,
canonical evidence, or proof that a field can never become available. Errors never
create absence coverage. The composite policy/provider relationship prevents a lookup
row from using expiry rules that were not reviewed for that provider.

`serving_measure_aliases` includes provider-observed unit spellings such as USDA
`GRM`, allowing source serving weights to normalize through the same database-backed
measure catalog as user-entered units.

### Community Image Placement

`20261020220000_community_image_placement.sql` adds account-only placement and bounded
community review. It is additive and must be deployed before dependent app code.

Since December 29, 2026 the app no longer calls `save_food_image_placement`,
`read_food_image_placement_preferences`, `review_food_image_placement` or
`get_food_image_placement_workspace`, and ignores the pending image count. These
tables, the lock and anchor columns and those functions remain until a separate
reviewed migration removes them. `publish_food_image_placement` stays the moderator save
path behind the privileged crop PATCH, and the trigger's `placement_revision` is the
optimistic lock that server placement writes against.

The expansion preserves the deployed application's existing asset reads and service-role
crop updates. New columns have safe defaults; the existing privileged summary gains an
additional count without removing its previous fields. Verify the unchanged application
against this expansion before promoting dependent code. Application rollback can restore
the previous release while leaving these additive structures intact; do not reverse the
migration or delete saved personal preferences to roll back application code.

| Table                               | Ownership and columns                                                                                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `food_image_placement_preferences`  | `(user_id, image_id)` primary key; exact `image_url`, validated geometry `placement`, `updated_at`; account-only RLS reads, validated owner RPC writes                                                       |
| `food_image_placement_suggestions`  | `id`, `image_id`, `user_id`, `base_revision`, normalized `placement`, `status`, `created_at`, `reviewed_by`, `reviewed_at`, `review_note`; one vote per user/image/revision; own or verified moderator reads |
| `food_image_placement_contributors` | `user_id`, `trusted`, `restricted`, `reviewed_by`, `updated_at`; private moderator controls, no role grants                                                                                                  |
| `food_image_placement_policy`       | singleton `singleton`, `automation_enabled`, `updated_by`, `updated_at`; private global automation control                                                                                                   |
| `food_image_placement_history`      | `id`, `image_id`, monotonic `revision`, original `image_url`, `previous_placement`, `next_placement`, `actor_id`, `created_at`; reversible shared history, moderator-only reads                              |

`food_image_assets` additionally has `placement_revision` and
`community_placement_locked`, plus internal `community_placement_anchor` geometry that
prevents cumulative automatic drift. The geometry/replacement/approval/lock trigger increments
revision, records history and invalidates old pending suggestions. Existing moderator
and provider consumers retain their asset identity, provenance and licensing contracts.

Authenticated callers cannot write these tables or shared assets directly.
`save_food_image_placement` derives the owner from `auth.uid()` and validates personal,
reset and optional suggest actions. Per-account advisory locks and per-image row locks
protect quotas and concurrent consensus. A shared policy-row lock serializes automation
and contributor eligibility controls against publication. Personal writes need no AAL2.
`read_food_image_placement_preferences` returns only current-user overrides for up to
1,000 requested assets; service sessions without a user receive no private rows.

`review_food_image_placement`, `publish_food_image_placement` and
`get_food_image_placement_workspace` require current authoritative moderator roles,
catalog-review permission and AAL2. The workspace bounds rows and groups; the existing
`get_privileged_tool_action_summary` includes the exact pending image count in its
existing role-filtered snapshot. Private validation/eligibility/audit helpers
have no browser execution grants. Shared audit records remain separate from personal
preferences and never invent moderator provenance for automatic publication.
The placement normalizer and value helpers are `stable`, not `immutable`
(`20261212211904_image_placement_lint_cleanup`), because `jsonb_build_object` builds
their result; no index, constraint or column default depends on them.

Account/image foreign keys clean up their owned rows on deletion. Indexes cover
owner/time quotas, active image proposals, reviewed-product eligibility, reverse image
preferences and reviewer/history lookup. The retired consensus thresholds and
account-age rules remain only in the migration; the current moderator save path is
described in [Moderation](moderation.md#image-placement).

### `food_image_assets`

Stores reusable image metadata for ingredients and packaged products. This table does
not replace private moderation evidence; it only stores source-backed or approved image
records that the app can safely render.

| Table               | Documented columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_image_assets` | `id`, `barcode`, `shared_product_id`, `source`, `source_reference`, `image_role`, `image_url`, `thumbnail_url`, `storage_path`, `license_name`, `license_url`, `attribution_text`, `confidence`, `canonical_status`, `canonical_selection_method`, `canonical_selected_at`, `canonical_selected_by`, `crop_x`, `crop_y`, `crop_zoom`, `rotation_degrees`, `fit_mode`, `placement_version`, `crop_source`, `placement_method`, `placement_suggestion_version`, `placement_suggestion_confidence`, `placement_suggestion_accepted_at`, `approved_by`, `approved_at`, `status`, `fetched_at`, `created_at`, `updated_at` |

Notes:

- Open Food Facts package images are stored here with source, license, and attribution
  before UI cards render them.
- Existing barcode-backed foods can be backfilled with
  `node scripts/backfills/images/backfill_food_images.mjs`,
  which stores image metadata instead of repeatedly calling external APIs from the UI.
- Users can read active rows, but only service-role/server code can write rows.
- Indexed lookup paths cover active barcode images, shared-product images, generic
  images, and source/reference deduping.
- One partial unique index permits at most one selected canonical front image per shared
  product. Other images remain `candidate` rows, so evidence is preserved without
  allowing a newer import to replace the established image silently.
- `refresh_canonical_food_image` keeps an eligible canonical image stable. When no
  canonical image exists, it automatically selects a moderator-approved community image
  or an exact-barcode Open Food Facts front image with complete asset rights metadata.
  Exact cached images are linked when the matching shared product is created. Retiring
  the selected image promotes the next eligible candidate deterministically.
- `canonical_selection_method`, `canonical_selected_at`, and
  `canonical_selected_by` record how and when selection occurred. Automated licensed
  source selection never invents a reviewer; a community selection must retain its
  approving moderator.
- Card thumbnails use normalized `crop_x`, `crop_y`, `crop_zoom`, quarter-turn
  `rotation_degrees`, and `fit_mode`; nutrition detail views use the unchanged full
  image.
- Version 1 rows retain the original cover-based rendering until edited. Version 2 rows
  make `1×` mean the fully contained image and support `contain`, calculated `cover`,
  measured `custom` placement, and clockwise 90-degree rotation. New rows default to
  version 2 `contain` at `0` degrees; any user/moderator edit upgrades that row to
  version 2.
- Automatic API image metadata refreshes omit placement columns so they cannot overwrite
  a user- or moderator-selected position.
- A front photo sent with a catalog submission carries the server's automatic placement
  as its proposed crop for moderator review. Server placement of stored photos updates
  only active, unapproved Open Food Facts front-image rows with `crop_source = 'auto'`
  whose `placement_revision` still matches the value read, and only while they show the
  arrival placement or an `automatic-ocr` placement from text recognition or an older
  model version. Manual, moderator-approved and previously accepted smart placements
  remain unchanged.
- `placement_method = automatic-ocr` distinguishes a confident automated placement from
  a suggestion accepted during upload or moderation. `placement_suggestion_version`
  names the reader (`product-name-model-v1` for the hosted model, a `tesseract-` version
  for text recognition) and `placement_suggestion_confidence` its 0–100 confidence, while
  `placement_suggestion_accepted_at` stays null because no person accepted that draft
  individually.
- Community images stay private until a moderator approves them. Approval writes a
  `community-reviewed` image row with `moderator-reviewed` confidence and approval
  metadata.
- blendCalcAPI v1 emits an image only when its active row retains a licence name and URL,
  attribution text, and retrieval date and its source registry row supplies the public
  source name and URL. It emits only the selected canonical front image; alternate
  candidates and barcode-only fallbacks remain internal. Missing asset attribution
  omits the image without withholding an otherwise eligible product.

| Storage bucket                | Visibility | Purpose                                                                                                    |
| ----------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------- |
| `product-submission-evidence` | Private    | Product evidence images scoped under the submitting user id                                                |
| `food-image-assets`           | Public     | Approved/source-backed product image files; private evidence must not move here before moderation approval |

### `package_photo_readings`

Holds what the nightly reading found printed on the package photos Open Food Facts
keeps for products people have looked up. A reading is evidence only: it never changes
a person's product or the shared catalog by itself.

| Table                    | Documented columns                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `package_photo_readings` | `barcode`, `photo_role`, `image_url`, `reader_version`, `status`, `facts`, and `read_at` |

Notes:

- One row per barcode and `photo_role` (`front`, `nutrition` or `ingredient`) holds the
  latest reading. `image_url` is the exact photo read and `reader_version` the reading
  instructions, so the nightly pass reads a photo again only when Open Food Facts
  replaces it or the instructions change.
- `status = 'unreadable'` records a photo that does not show what its role names, such
  as a front photo filed as the nutrition label; its `facts` stay empty. The bounded
  `facts` object holds the front's name, brand, package size and claims, the nutrition
  label's basis, serving and nutrients, or the ingredient statement with its Contains
  and May contain lists.
- Only the service role reads or writes the table. Readings are filed under the
  `package-photo-reading` source, which requires a person's confirmation and allows
  neither canonical storage nor API redistribution.
- The nightly pass in `src/lib/server/products/packagePhotoReadingPass.server.ts`
  writes the rows and removes those of photos Open Food Facts no longer keeps. The
  barcode route reads them back through
  `src/lib/server/products/packagePhotoReadings.server.ts`, parses them again, and sends
  them only with a provider product, never with a catalog product.
- A catalog product's nutrition reading is never offered to fill in. Where it clearly
  disagrees with the product's `food_nutrients`, the pass opens a
  `shared_product_conflicts` row whose `observed_values` entry names the
  `package-photo-reading` source and the photo address, and it never opens one again
  for the same photo and nutrient.

## Compatibility, Allergens, And Dietary Restrictions

| Table                                                | Primary Key | Owner Scope                  | Purpose                                                                                                                              | Key Relationships                                                                          |
| ---------------------------------------------------- | ----------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `compatibility_tags`                                 | `id`        | Shared reference             | Canonical compatibility tags for allergens, dietary claims, ingredients, and avoidance concepts                                      | Referenced by user rules and product facts                                                 |
| `ingredient_terms`                                   | `id`        | Shared reviewed taxonomy     | Canonical ingredient terms created only through reviewed evidence                                                                    | Optional source and reviewer                                                               |
| `food_compatibility_policy_ingredient_aliases`       | `id`        | Versioned reviewed policy    | Language-, region-, and source-specific aliases for a canonical ingredient term                                                      | Policy version and ingredient term                                                         |
| `food_compatibility_policy_ingredient_relationships` | `id`        | Versioned reviewed policy    | Reviewed parent, derivative, and processing relationships with explicit jurisdiction and inheritance policy                          | Policy version; child and parent ingredient terms                                          |
| `food_compatibility_policy_conflicts`                | Composite   | Versioned reviewed policy    | DB-owned mapping from a user preference tag to a conflicting product fact and warning severity                                       | Policy version and both compatibility tags                                                 |
| `food_compatibility_policy_match_rules`              | `id`        | Versioned reviewed policy    | Reviewed source-field extraction policy that converts exact evidence into normalized compatibility facts                             | Policy version and compatibility tag                                                       |
| `food_compatibility_policy_exemptions`               | `id`        | Versioned reviewed policy    | Jurisdiction-specific labeling, threshold, and processing context that cannot suppress a personal warning                            | Policy version, reviewed evidence subject, and source reference                            |
| `food_compatibility_policy_preference_term_mappings` | `id`        | Versioned reviewed policy    | Exact reviewed mapping from canonical ingredient terminology to an allergen or dietary preference tag                                | Policy version, ingredient term, and compatibility tag                                     |
| `food_compatibility_policy_versions`                 | `id`        | Shared policy history        | Immutable, content-hashed bundles containing every activated extraction, conflict, terminology, exemption, and regional-profile rule | Referenced by facts, regional profiles, and feedback                                       |
| `food_allergen_regulatory_profiles`                  | `id`        | Shared regulatory reference  | Reviewed jurisdiction-specific allergen declaration profiles                                                                         | `policy_version_id → food_compatibility_policy_versions.id`                                |
| `food_allergen_regulatory_profile_tags`              | Composite   | Shared regulatory reference  | Normalized compatibility tags covered by a regional allergen profile                                                                 | Profile and tag foreign keys                                                               |
| `product_compatibility_facts`                        | `id`        | Shared product metadata      | Facts extracted from shared products/submissions/observations                                                                        | `tag_id → compatibility_tags.id`; exactly one product/submission/observation parent        |
| `food_compatibility_feedback`                        | `id`        | User report/moderation queue | Versioned incorrect- and missing-warning reports with preserved product, preference, policy, revision, and private evidence context  | User, policy version, preference tag, optional product/revision, and reviewer foreign keys |
| `food_warning_policy_review_cases`                   | `id`        | Private warning follow-up    | Confirmed warning reports requiring versioned rule review or source-data correction                                                  | One feedback row, optional product/source, opening and resolving actors                    |
| `food_preference_mapping_requests`                   | `id`        | Shared review queue          | Privacy-safe normalized requests for saved preference text that has no single exact reviewed mapping                                 | Optional resolved mapping, term, tag, and reviewer                                         |
| `food_preference_option_catalog`                     | `id`        | Shared reference             | App-ready allergen/dietary/ingredient options built from product compatibility and ingredient data                                   | Optional `tag_id → compatibility_tags.id`                                                  |
| `food_preference_api_observations`                   | `id`        | Shared reference/provenance  | Raw observed allergen/dietary/ingredient metadata from external APIs                                                                 | No direct user ownership                                                                   |

### `compatibility_tags`

| Table                | Documented columns                                            |
| -------------------- | ------------------------------------------------------------- |
| `compatibility_tags` | `id`, `slug`, `label`, `category`, `created_at`, `updated_at` |

Notes:

- `category` is `allergen`, `dietary`, `ingredient`, or `avoidance`.

### Reviewed Ingredient Taxonomy And Terminology Policy

| Table                                                | Documented columns                                                                                                                                                                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ingredient_terms`                                   | `id`, `canonical_key`, `display_name`, `default_language_code`, `review_status`, `source_key`, `source_reference`, `reviewed_by`, `reviewed_at`, `created_at`, `updated_at`                                                                                     |
| `food_compatibility_policy_ingredient_aliases`       | `id`, `policy_version_id`, `ingredient_term_id`, `alias`, `normalized_alias`, `language_code`, `alias_type`, `review_status`, `source_key`, `source_reference`, `reviewed_by`, `reviewed_at`, `created_at`, `updated_at`                                        |
| `food_compatibility_policy_ingredient_relationships` | `id`, `policy_version_id`, `child_term_id`, `parent_term_id`, `relationship_type`, `processing_state`, `jurisdiction_code`, `conflict_inheritance`, `review_status`, `source_key`, `source_reference`, `reviewed_by`, `reviewed_at`, `created_at`, `updated_at` |
| `food_compatibility_policy_preference_term_mappings` | `id`, `policy_version_id`, `ingredient_term_id`, `preference_tag_id`, `preference_rule_type`, `source_reference`, `reviewed_by`, `reviewed_at`, `created_at`, `updated_at`                                                                                      |

Notes:

- Product ingestion does not automatically create taxonomy terms or aliases from
  provider text. Canonical terms and aliases require retained source evidence and a
  reviewed state.
- Relationship types are `is-a`, `derived-from`, and `processed-from`.
- A derivative or processed ingredient does not inherit every parent conflict.
  `conflict_inheritance` defaults to `none`; reviewed inheritance must be explicit and
  may be scoped by jurisdiction and processing state.
- Review metadata and source references make taxonomy changes auditable rather than
  inferred from application wording.
- The compatibility terminology rows belong to one policy version. The active-only
  `ingredient_term_aliases` and `ingredient_term_relationships` views preserve the
  stable runtime read names without exposing draft or retired rules.
- A custom saved preference becomes eligible for automated checking only when its
  normalized wording has one exact reviewed canonical term or reviewed alias and that
  term has an active version-bound preference mapping. No fuzzy match or hard-coded
  synonym is accepted.
- Policy version 2 activates reviewed English, French, and Spanish ingredient and
  allergen-declaration aliases. Accent and provider language prefixes are normalized,
  but the original source wording and language remain evidence. An explicitly reported
  unsupported language remains incomplete rather than being treated as checked.
- Policy version 3 keeps every version 2 alias and adds reviewed English ingredient
  names that carry an allergen, compound names that resolve to their real allergen,
  and neutral compound terms such as `cocoa-butter` and `coconut-milk` that have no
  preference mapping. `private.mask_neutral_compatibility_aliases` blanks neutral names
  once per relational ingredient component, before that component is matched to its
  term, so policy activation stays within the hosted statement timeout.

### Version-Bound Extraction And Conflict Policy

| Table                                   | Documented columns                                                                                                                                                                                                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_compatibility_policy_conflicts`   | `policy_version_id`, `preference_tag_id`, `fact_tag_id`, `severity`, `warning_code`, `priority`, `created_at`, `updated_at`                                                                                                                                                            |
| `food_compatibility_policy_match_rules` | `id`, `policy_version_id`, `tag_id`, `source_key`, `field_name`, `match_pattern`, `exclude_pattern`, `fact_type`, `source_type`, `confidence`, `priority`, `enabled`, `created_at`, `updated_at`                                                                                       |
| `food_compatibility_policy_exemptions`  | `id`, `policy_version_id`, `jurisdiction_code`, `ingredient_term_id`, `parent_term_id`, `fact_tag_id`, `processing_state`, `exemption_type`, `threshold_value`, `threshold_unit`, `product_context`, `warning_behavior`, `source_reference`, `reviewed_at`, `created_at`, `updated_at` |

Notes:

- The active bundle is the authority for extracting structured facts and matching
  active user preferences to those facts. Activated and retired rows are immutable.
- `compatibility_rule_conflicts` and `food_compatibility_match_rules` are active-only
  runtime views over the version-bound physical tables. Server loaders additionally
  constrain physical-table reads to the selected active version.
- App utilities must not recreate allergen or dietary vocabularies with name/category
  guesses.
- Conflict and extraction rows remain server-only policy. They are
  not serialized through the browser reference catalog. Authenticated page/API reads
  evaluate them before returning bounded `preferenceWarnings` and
  `allergenDisclosure`; client components only render those results.
- Packaged match rules operate only on source-provided ingredient statements. Product
  names, descriptions, categories, brands, and generic labels are not warning evidence.
  Separately, an explicitly typed authoritative generic-food record may match a
  `generic_food_identity` rule and create an intrinsic `contains` fact with
  `food_identity_taxonomy` provenance. This path is unavailable to packaged and
  private-custom foods.
- `warning_code → app_issue_codes.code`; ordinary warning sentences are not stored in
  this table.
- `prepare_custom_food_record` enforces the same nutrient relationship rules with their
  stable `issue_code`; the database no longer owns the user-facing warning sentence.
- Rules are ordered by `priority` and loaded through the server-only food-safety policy
  cache for exactly one active version.
- Packaged-product rules may inspect source-provided allergen, trace, ingredient, and
  ingredient-analysis fields. They do not inspect a packaged name, brand, category, or
  description.
- An authoritative generic food may use its typed taxonomy as intrinsic food evidence.
  That rule path remains unavailable to packaged and private custom foods.
- Positive dietary claims are accepted only when source labels normalize to an enabled
  dietary compatibility tag. Marketing labels do not become dietary evidence.
- Exemptions retain reviewed jurisdiction context only. Their enforced
  `warning_behavior` is `context-only`, so an exemption cannot suppress a conflict for
  a preference the user explicitly selected.
- Exemption snapshots preserve the derivative or parent term, processing state,
  threshold amount/unit, product context, jurisdiction, and reviewed source. Current EU
  and Australia/New Zealand rows record reviewed labeling context such as fully refined
  soybean oil and threshold-qualified wheat glucose syrup without converting those
  labeling rules into personal safety claims.

### `food_compatibility_policy_versions`

| Table                                | Documented columns                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_compatibility_policy_versions` | `id`, `version_number`, `status`, `change_summary`, `match_rule_snapshot`, `conflict_rule_snapshot`, `alias_snapshot`, `relationship_snapshot`, `exemption_snapshot`, `regional_profile_snapshot`, `preference_mapping_snapshot`, `bundle_content_hash`, `source_references`, `effective_at`, `reviewed_at`, `created_at`, `updated_at` |

Notes:

- A policy begins as `draft`; exactly one version is `active`, while prior activated
  versions remain `retired` and available for rollback. Product facts and feedback use
  the active version through `active_food_compatibility_policy_version_id()`.
- Every extraction, conflict, terminology, preference mapping, exemption,
  regional-profile, and profile-tag row is cloned into a draft and bound to that
  version before review.
- Activation snapshots the complete bundle, records its deterministic SHA-256 content
  hash, retires the prior version, activates the target, re-extracts all product,
  observation, and submission facts, rebuilds the option catalog, and re-resolves every
  saved user preference in one transaction. The same function can reactivate a retired
  bundle for rollback.
- Activated versions and child rows cannot be edited in place. Updating policy requires
  a new draft and activation rather than rewriting history.
- `source_references` records the official regulatory material reviewed for the policy.

### Regional allergen profiles

| Table                                   | Documented columns                                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_allergen_regulatory_profiles`     | `id`, `policy_version_id`, `profile_key`, `region_code`, `display_name`, `authority`, `policy_reference`, `source_url`, `reviewed_at`, `active`, `created_at`, `updated_at` |
| `food_allergen_regulatory_profile_tags` | `profile_id`, `tag_id`, `classification`, `source_label`, `created_at`                                                                                                      |

Notes:

- The initial policy records reviewed profiles for the United States, Canada, United
  Kingdom, European Union, and Australia/New Zealand.
- Regional profiles preserve each authority's source label and classification while
  mapping it to a normalized compatibility tag.
- Profiles add jurisdiction context and policy coverage. They never suppress a warning
  for a preference the user explicitly selected.
- A signed-in account may store one profile `region_code` in
  `user_food_preferences`. Evaluation resolves that stable code against the same active
  policy version used for extraction and conflict rules, records whether the profile was
  applied, and identifies selected allergen settings that the regional profile does or
  does not cover. Unknown or retired codes remain explicitly unsupported.
- Authenticated reads are limited by RLS to active profiles belonging to the active
  policy version.

### `product_compatibility_facts`

| Table                         | Documented columns                                                                                                                                                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `product_compatibility_facts` | `id`, `shared_product_id`, `shared_product_observation_id`, `shared_product_submission_id`, `tag_id`, `policy_version_id`, `ingredient_component_id`, `precautionary_statement_id`, `match_rule_id`, `fact_type`, `source_type`, `source_text`, `confidence`, `created_at`, `updated_at` |

Notes:

- A fact points to exactly one product, observation, or submission parent.
- These facts drive profile warnings such as allergen and dietary conflicts.
- `contains` comes from explicit allergen metadata, `may_contain` comes only from
  explicit trace metadata, and `ingredient_present` comes from a reviewed match against
  a source-provided ingredient statement.
- `dietary_conflict` records reviewed ingredient, source-analysis, or authoritative
  generic-taxonomy evidence relevant to dietary restrictions. Its source and confidence
  determine whether the user receives a confirmed warning or a potential warning.
- `contains` may also represent the intrinsic taxonomy of an authoritative generic food
  such as shrimp or milk. The source type is `food_identity_taxonomy`, keeping it
  distinct from a packaged-label allergen declaration.
- `shared_products.compatibility_summary` denormalizes all current facts for bounded
  reads. The server evaluates those facts against the current profile and returns
  friendly warnings, `Contains`, `May contain`, dietary labels, and dietary
  considerations without exposing regex policy or private evidence.
- Each fact records the policy version that generated it. Denormalized summaries include
  `policyVersion` and contain only facts from the active policy version.
- Ingredient-derived facts also record the exact normalized ingredient component and
  either its extraction rule or its active reviewed terminology mapping through the
  component term and immutable policy bundle. This preserves the source wording, tree
  position, selected observation, and policy decision used for the warning without
  rerunning mutable client logic.
- Precautionary facts record the exact normalized statement and match rule. Repeated
  allergens de-duplicate within one statement without discarding distinct package
  statements, wording, statement types, observations, or revisions.

### `food_compatibility_feedback`

| Table                         | Documented columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_compatibility_feedback` | `id`, `reported_by`, `policy_version_id`, `feedback_type`, `shared_product_id`, `shared_product_revision_id`, `source_key`, `source_id`, `barcode`, `food_description`, `warning_id`, `issue_code`, `issue_params`, `fact_snapshot`, `preference_type`, `preference_value`, `preference_tag_id`, `observed_label_date`, `evidence_path`, `evidence_sha256`, `report_reason`, `report_details`, `report_fingerprint`, `status`, `resolution_action`, `follow_up_status`, `decision_method`, `decision_metadata`, `reviewed_by`, `reviewed_at`, `review_note`, `created_at`, `updated_at` |

Notes:

- A signed-in user can report an existing warning as an incorrect match, outdated
  source record, wrong evidence type, or another evidence-specific problem. They can
  also report a missing warning against one exact currently resolved food preference.
- The report stores the warning parameters and exact matching fact snapshot from the
  active policy version. It does not rely on mutable client wording.
- A unique pending fingerprint makes repeated submissions idempotent.
- `reported_by` is nullable: account data deletion clears it so the report stays
  reviewable without naming the reporter. Decided reports keep `reviewed_by` because
  decisions are immutable.
- The pending queue uses a partial `(created_at, id)` index restricted to `pending`.
  Server reads return ten oldest-first rows and an exact, independently queried total;
  the cursor retains PostgreSQL timestamp precision. Evidence signing is limited to
  those ten returned rows, not the lookahead row or the entire queue.
- Incorrect-warning intake records the exact current shared-product revision when one
  exists. `apply_deterministic_food_warning_decision` dismisses only
  `incorrect_match` reports whose policy and revision remain current and whose complete
  confirmed fact snapshot exactly matches canonical `product_compatibility_facts`.
  Other report reasons, missing or changed revisions, changed policies, absent facts,
  non-confirmed facts, and mismatched evidence remain pending.
- `decision_method` distinguishes `human` decisions from
  `system_exact_evidence`; `decision_metadata` preserves the rule version, stable
  decision code, policy version, product revision, and matched canonical fact IDs.
  Completed decision fields are immutable. System decisions have no human reviewer and
  always dismiss with no follow-up.
- Missing-warning reports retain the catalog revision current at submission, an
  optional package-observation date, and an optional normalized private label image.
  Evidence paths remain in the private product-evidence bucket and are exposed only as
  short-lived signed URLs inside privileged moderation reads.
- `review_food_compatibility_feedback` is the AAL2, permission-checked decision
  boundary. It records the report outcome and creates required policy, source, or
  product-correction follow-up atomically. Dismissed reports cannot create follow-up
  work.

### `food_warning_policy_review_cases`

| Table                              | Documented columns                                                                                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_warning_policy_review_cases` | `id`, `feedback_id`, `case_type`, `responsible_group`, `shared_product_id`, `source_key`, `status`, `opened_by`, `resolved_by`, `resolution_note`, `created_at`, `resolved_at`, `updated_at` |

Rule and source cases remain private operational work. They retain the originating
feedback and explicit responsible group instead of flattening a confirmed report into
an ambiguous resolved status.
An `(created_at, id)` partial index restricted to `open` and `deferred` supports the
ten-row oldest-first queue; completed cases are excluded from both pages and totals.
`resolve_food_warning_policy_review_case` requires an AAL2 session with
`moderation.warnings.review`; Data operations cases additionally require
`data_operations.catalog_health.repair`. A required private note accompanies every
outcome. `resolved` and `dismissed` set the case and originating feedback follow-up to
their terminal state, while `deferred` remains queryable work with no resolved actor or
timestamp. The function does not mutate catalog, warning-policy, or source data.
`get_privileged_tool_action_summary` exposes `pendingFoodWarningReports` for unreviewed
feedback and `pendingFoodWarningFollowUps` for open/deferred rule and source cases plus
waiting/linked warning-origin product corrections. Both contribute to
`totalActionableItems`, so unfinished corrective work cannot vanish from the privileged
launcher after the initial report is reviewed.

### `catalog_correction_origins`

| Table                        | Documented columns                                                                                                                                                                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_correction_origins` | `id`, `shared_product_id`, `base_revision_id`, `origin_type`, `provider_change_review_id`, `shared_product_conflict_id`, `food_compatibility_feedback_id`, `affected_field_paths`, `prefilled_food`, `submission_id`, `status`, `resolved_revision_id`, `resolution_note`, `created_at`, `resolved_at`, `updated_at` |

Each row references exactly one provider change, product conflict, or warning report.
Warning-report origins have a separate `(created_at, id)` partial index restricted to
`food_warning_report` origins in `waiting_for_correction` or `linked` status. Their
ten-row queue and exact total use those same predicates; the broader product-scoped
work index remains available to the other correction workflows.
The database validates product and revision identity before linking a real
`catalog_correction` submission. Matching uses the correction's actual changed fields;
the prefilled product snapshot is only a safe starting point and never counts as proof
of a change. Approval requires and records the immutable revision that resolved the
origin, while rejection returns the origin to the waiting state.
An evidence-backed decision to retain the current value dismisses an unlinked waiting
origin without changing the product. Rejecting an unlinked provider observation also
dismisses its waiting origin and any waiting origins for conflicts produced by that exact
snapshot.

- Users may read only their own reports. Inserts and moderation updates use authenticated
  server boundaries; the service role owns privileged writes.
- Moderators resolve reports as `confirmed` or `dismissed` and record the next action as
  rule review, source correction, product correction, or duplicate.
- Confirming a report records an investigation decision only. Product corrections and
  policy changes continue through their existing revisioned workflows and compatibility
  refresh triggers.

### `food_compatibility_policy_coverage`

Service-only view reporting whether each allergen or dietary tag is selectable, how
many conflict mappings it owns, and how many enabled evidence rules are reachable
either directly or through those conflict mappings. It is revoked from browser roles
and is intended for deployment checks and policy audits.

### `food_preference_option_catalog`

| Table                            | Documented columns                                                                                                                 |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `food_preference_option_catalog` | `id`, `category`, `label`, `normalized_value`, `source_type`, `tag_id`, `source_values`, `usage_count`, `created_at`, `updated_at` |

Notes:

- Built by `rebuild_food_preference_option_catalog`.
- `rebuild_food_preference_option_catalog` first takes
  `pg_advisory_xact_lock(hashtext('public.food_preference_option_catalog'))`
  (`20261210223000_lock_food_preference_option_catalog_rebuild`), so the statement-level
  rebuilds fired by concurrent `shared_products` or `food_preference_api_observations`
  writers run one transaction at a time. The later writer's delete and insert see the
  earlier commit instead of colliding on the `(category, normalized_value)` key, and the
  lock releases with its transaction.
- UI should query this table for allergen and dietary dropdown options.
- `source_type` is `compatibility_tag`, `compatibility_fact`, `api_observation`, or
  `ingredient_list`. Canonical tags keep required selectable safety preferences
  available before any product happens to report them.

### Saved Preference Resolution And Review Requests

| Table                              | Documented columns                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_compatibility_rules`         | `id`, `user_id`, `tag_id`, `rule_type`, `severity`, `raw_value`, `normalized_value`, `active`, `resolution_status`, `resolution_method`, `resolution_policy_version_id`, `resolution_language_code`, `ingredient_term_id`, `ingredient_alias_id`, `preference_term_mapping_id`, `created_at`, `updated_at` |
| `food_preference_mapping_requests` | `id`, `preference_rule_type`, `normalized_value`, `language_code`, `status`, `occurrence_count`, `resolved_mapping_id`, `resolved_ingredient_term_id`, `resolved_preference_tag_id`, `reviewed_by`, `reviewed_at`, `review_note`, `first_seen_at`, `last_seen_at`, `created_at`, `updated_at`              |

Notes:

- `user_food_preferences` retains the user's exact saved wording. The server-owned
  `user_compatibility_rules` projection records whether each value is resolved by a
  direct canonical tag, reviewed ingredient term, reviewed alias, or remains
  unresolved under the active policy version.
- Unresolved values are saved but do not participate in warning evaluation. They place
  only their normalized value, rule type, and language in the shared review queue; user
  identity and raw account wording are not copied there.
- Mapping review happens on a draft policy. Activating that policy re-resolves existing
  preferences without rewriting user-owned values.
- Authenticated users may read only their own resolution rows. Mapping, queue, and
  resolution writes remain service-only.

### `food_preference_api_observations`

| Table                              | Documented columns                                                                                                                                                                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `food_preference_api_observations` | `id`, `category`, `fact_type`, `label`, `normalized_value`, `source`, `source_field`, `source_value`, `source_reference`, `source_payload`, `query`, `matched_name`, `brand_owner`, `observation_count`, `first_seen_at`, `last_seen_at` |

Notes:

- Seeded by food preference audit scripts.
- Used as provenance/reference data, not as direct user preference rows.

## Custom Food Category Reference

| Table                               | Primary Key               | Owner Scope                   | Purpose                                                                                                | Key Relationships                                      |
| ----------------------------------- | ------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `custom_food_category_options`      | `id`                      | Shared reference              | DB-backed dropdown options for manual custom-food categories                                           | Built from observations                                |
| `custom_food_category_observations` | `id`                      | Shared reference/provenance   | External API category observations used to build options                                               | No direct user ownership                               |
| `custom_food_category_mappings`     | `source_normalized_value` | Shared reference/provenance   | Maps raw observed API category strings to clean app category options for barcode/manual-entry autofill | `category_option_id → custom_food_category_options.id` |
| `food_symbol_definitions`           | `key`                     | Shared presentation reference | Reusable emoji fallbacks with reviewed family membership for foods without an image                    | Referenced by categories and scoped symbol rules       |
| `food_symbol_category_rules`        | `id`                      | Shared presentation policy    | Ordered, scoped category, name-refinement, prepared-form, and uncategorized-name patterns              | Symbol definition and product-data source              |
| `app_delight_messages`              | `key`                     | Shared presentation reference | Optional broad-audience secondary copy selected by reviewed semantic triggers                          | Loaded through the application reference catalog       |

### `custom_food_category_options`

| Table                          | Documented columns                                                                                                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `custom_food_category_options` | `id`, `label`, `normalized_value`, `sources`, `source_count`, `observation_count`, `verification_status`, `symbol_key`, `enabled`, `first_seen_at`, `last_seen_at`, `created_at`, `updated_at` |

Notes:

- UI category dropdowns should sort by `label`.
- Seeded by `scripts/seeds/catalog/seed_custom_food_categories.mjs`.
- The dropdown renders these app-ready options, not raw source payload strings.
- Trusted server-side catalog hydration has read access to these labels; authenticated
  browser access remains governed independently by RLS.
- `shared_product_submissions`, `shared_products`, and `shared_product_revisions`
  reference this table through `category_option_id`.

### Food-symbol fallbacks

| Table                        | Documented columns                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `food_symbol_definitions`    | `key`, `display_name`, `emoji`, `family_key`, `sort_order`, `enabled`, `created_at`, `updated_at`                                        |
| `food_symbol_category_rules` | `id`, `symbol_key`, `match_pattern`, `match_scopes`, `priority`, `enabled`, `source_key`, `source_reference`, `created_at`, `updated_at` |

Notes:

- One database-owned catalog supplies fallback media to Ingredients, search, Mix, and
  Saved. Components do not maintain their own keyword or emoji lists.
- Every symbol belongs to a reviewed `family_key`. A trusted canonical category selects
  that family first, and the food name can choose a more specific child symbol only
  within it. For example, `tuna steak` can resolve to tuna in a seafood category but
  cannot jump to beef because its name contains `steak`.
- `match_scopes` separates prepared-form overrides, broad category classifiers,
  within-family name refinements, and bounded name-only fallbacks. Name-only fallback
  runs only when no reviewed category matches; unknown foods retain the generic bowl.
- The curated catalog contains at least 150 enabled choices spanning alcoholic and
  nonalcoholic beverages, soups, produce, meat species and preparations, seafood,
  dairy, grains, pantry staples, desserts, and prepared-food forms. It remains a
  reusable taxonomy rather than attempting to assign a unique symbol to every product.
- Prepared forms take precedence when that is what users recognize at a glance: a
  turkey sandwich uses the sandwich symbol, beer bread uses bread, chocolate milk uses
  milk, and chicken curry uses curry. Inside a reviewed family, specific raw foods still
  beat broad groups, so salmon, duck, mango, spinach, and potatoes do not collapse into
  generic seafood, poultry, fruit, greens, or vegetables.
- Whole-word boundaries protect short mappings from accidental substring matches. For
  example, the intentionally playful feces-synonym fallback never matches `shiitake`
  or `cacao`.
- The compatibility name resolver remains available for uncategorized records, while
  the category resolver and full-food resolver own new durable writes. Category-sync
  triggers use the category resolver. The category-led migration also refreshes existing
  custom foods, catalog submissions, canonical products, revisions, and user-list
  snapshots so older items receive the same rules.

### Application delight copy

| Table                  | Documented columns                                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app_delight_messages` | `key`, `context_key`, `trigger_key`, `match_key`, `message`, `minimum_value`, `maximum_value`, `priority`, `tone`, `enabled`, `created_at`, `updated_at` |

Notes:

- The catalog contains optional, concise food, workout, and widely recognizable gamer
  humor. Niche developer references are deliberately excluded from the initial set.
- Application code supplies reviewed context, trigger, semantic match, and optional
  numeric values. The lowest-priority matching enabled row supplies at most one line.
- `tone` is `standard` or the retained internal key `cheeky`. The user-facing name for
  the latter is `Playful messages`. These rows are limited by database constraint to
  eligible food-add, goal-success, and recipe-save triggers and are excluded when the
  account turns playful messages off.
- Delight copy is secondary presentation only. It never replaces or appears inside
  allergen, recall, alcohol-safety, medical, authentication, validation, warning, or
  failure instructions.
- Authenticated users may read enabled rows. Writes remain service-only so ordinary
  clients cannot change copy or trigger behavior.

### `custom_food_category_observations`

| Table                               | Documented columns                                                                                                                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `custom_food_category_observations` | `id`, `category_id`, `label`, `normalized_value`, `source`, `query`, `source_field`, `source_value`, `source_reference`, `source_payload`, `observation_count`, `first_seen_at`, `last_seen_at`, `created_at`, `updated_at` |

Notes:

- Source values come from `fdc-search`, `fdc-branded-detail`, and `open-food-facts`.
- Observations preserve raw API source category data, including Open Food Facts
  categories, category tags, category hierarchy, and food groups when available.

### `custom_food_category_mappings`

| Table                           | Documented columns                                                                                                                                                                                                                                                    |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `custom_food_category_mappings` | `source_normalized_value`, `source_value`, `source_values`, `source_fields`, `sources`, `category_option_id`, `category_option_label`, `confidence`, `match_reason`, `source_count`, `observation_count`, `first_seen_at`, `last_seen_at`, `created_at`, `updated_at` |

Notes:

- Barcode/manual-entry autofill should use this table to pick the visible app category.
- Raw API category values remain stored in `custom_food_category_observations` and on
  product payloads for proof and moderation.
- Seeded by `scripts/seeds/catalog/seed_custom_food_categories.mjs`; add `--deep` for a
  broader API sample.
- Add `--rebuild-mappings-only` when observations already exist and only mappings need
  to be refreshed.
- Do not map category autofill by taking the first raw API category value.
- `resolve_custom_food_category_option(text[])` performs reusable DB-side category
  resolution using enabled options and observed mappings.
- `node scripts/backfills/catalog/backfill_shared_product_categories.mjs` checks USDA
  FoodData Central and Open Food Facts, records category provenance, and repairs legacy
  catalog rows.

## Catalog Monitoring And Food Safety

The catalog monitor is a bounded, server-only maintenance pipeline. Supabase Cron asks
one Edge Function to process due work; the function claims small database-owned batches,
records immutable evidence, and schedules the next attempt. The monitor is disabled by
default so applying the migration cannot make outbound requests before its function and
secrets are configured and verified.

| Table                                    | Primary key            | Purpose                                                                                                   |
| ---------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `catalog_monitor_settings`               | Singleton boolean `id` | Enables the worker and bounds product batches, recall pages, retry claims, and recall intervals           |
| `catalog_monitor_runs`                   | `id`                   | Records each cron, manual, or test run with bounded result counts and safe error codes                    |
| `catalog_revalidation_queue`             | `id`                   | Schedules one product/provider check with priority, reason, interval, claim token, attempts, and result   |
| `catalog_provider_product_snapshots`     | `id`                   | Immutable normalized provider snapshots linked to the exact stored source observation                     |
| `catalog_provider_change_reviews`        | `id`                   | Holds material provider changes without changing the canonical product                                    |
| `privileged_queue_admission_decisions`   | `id`                   | Preserves immutable deterministic queue-resolution and routing receipts                                   |
| `catalog_safety_alert_ingestion_cursors` | `provider_key`         | Schedules and retries each official recall source independently                                           |
| `official_food_safety_alerts`            | `id`                   | Stores the current normalized official recall or public-health-alert record                               |
| `official_food_safety_alert_revisions`   | `id`                   | Preserves immutable raw and normalized evidence for every changed alert payload                           |
| `official_food_safety_alert_identifiers` | Composite              | Preserves exact GTIN, UPC, lot, use-by, and package identifiers stated by the source                      |
| `official_food_safety_alert_matches`     | `id`                   | Links an alert to a canonical product through exact, probable, or reviewed evidence                       |
| `product_safety_alert_notifications`     | `id`                   | Records per-user in-app, email, or push delivery state without exposing another user's alerts             |
| `source_policy_documents`                | `id`                   | Schedules weekly checks of each watched source terms, license, standard, or format document               |
| `source_policy_document_observations`    | `id`                   | Preserves the immutable normalized text and SHA-256 of each watched document's first and changed versions |

Important behavior:

- `20260814233000_fix_catalog_monitor_summary_ordering.sql` corrects the projected
  recent-run ordering used by the moderator summary without changing its response
  contract or any stored data.
- Active catalog products receive Open Food Facts checks and receive USDA checks only
  when an exact USDA source identifier is known. Recent Fridge and Shopping List use
  raises priority; inactive products pause instead of consuming provider traffic.
- Open Food Facts metadata is checked before a full record is downloaded. USDA detail
  checks use the known FDC id. Normalized SHA-256 hashes make unchanged responses cheap
  and deterministic.
- A new provider snapshot creates a source observation. A material change creates a
  pending review; it never overwrites `shared_products`. Accepting that review requires
  the id of a real approved `shared_product_revisions` row.
- A bounded service admission pass supersedes an older pending provider review, or one
  whose complete changed-field set is already reflected by the current canonical
  values or selected exact observation. Provider-derived conflict rows are owned by
  that provider review rather than counted as additional decisions. Unsupported or
  ambiguous cross-shape comparisons remain pending.
- Official alert revisions and provider snapshots are immutable. Current alert rows may
  advance as an official source corrects or closes a record without deleting history.
- An exact normalized GTIN match becomes visible immediately. A strong identity match
  without an exact identifier remains `needs_review`; title-only similarity never
  creates a match. Package, lot, and use-by evidence can require the user to check the
  current package rather than implying every package is affected.
- The FDA source reads two feeds, openFDA enforcement reports and FDA recall
  announcements. A failed feed is named in the run's `error_summary`; a feed that
  answers records the check time in `cursor_value.feedLastSuccessfulAt`, and a failed
  feed keeps its earlier time. The source cursor itself counts as successful when
  either feed answers.
- The FDA cursor records the openFDA enforcement data its stored records were last
  compared with: `cursor_value.openFdaEnforcementDatasetDate` (the date openFDA
  published it), `openFdaEnforcementRecordCount` (how many records it held) and
  `openFdaEnforcementComparedAt` (when that comparison finished). While a comparison is
  under way, `skip` is its next page and `hasMore` keeps the source due for the next
  run. A compared record whose stored copy already says the same adds to the run's
  `safety_alerts_observed` and writes nothing.
- Exact matches have one owner, `private.sync_exact_food_safety_alert_matches`.
  `record_official_food_safety_alert` calls it for the alert it records, and the
  `match_changed_shared_product_food_safety_alerts` trigger calls it for a shared
  product that is added or whose status or barcode changes, so the order in which an
  alert and a product are stored does not matter. An exact match is superseded when its
  alert closes, when its product is retired, or when the alert no longer lists a barcode
  the product carries, and becomes active again when it applies again.
- Probable matches have one owner too, `private.queue_probable_food_safety_alert_matches`.
  `record_official_food_safety_alert` calls it with the products the monitor proposes
  for the alert it records, and the service-only
  `propose_food_safety_alert_probable_matches` calls it with products proposed for a
  stored active alert, without recording the alert again. A closed alert proposes
  nothing.
- Each source cursor's `cursor_value.catalogProductsMatchedThrough` is the latest
  `shared_products.updated_at` the source's stored active alerts have been matched
  against. Each successful check proposes the active products changed after it, and at
  least ten minutes before the check, through
  `propose_food_safety_alert_probable_matches`, then advances it. A failed matching pass
  keeps it and is named in `error_summary` as `safety:<provider_key>:catalog-products`.
- An alert treats a moderator's two decisions on a probable match differently.
  A `confirmed` match is never returned to review while the alert stays active; its
  `requires_package_check` follows the alert's current package and code text. A
  `dismissed` match is superseded when the alert's `product_description`,
  `package_description` or `code_information` changes, and returns to `needs_review`
  with its review fields cleared when the monitor proposes the product with different
  `match_evidence`. A proposal also returns a superseded match to `needs_review`,
  including a superseded exact match, and never replaces an active exact match. A
  `needs_review` match keeps its `detected_at` and takes the newer evidence and
  package check.
- Closing an official alert supersedes its active, confirmed and pending matches and
  keeps its dismissals. Exact or confirmed active matches enqueue one notification per
  affected user and remain visible on the user's current catalog-backed food. The
  notification is queued when the match becomes visible, for the people whose list items
  are linked to the product, and when a list item is linked to a product that already
  has a visible match (`enqueue_linked_product_safety_alert_notifications`). The unique
  user, match and channel key keeps it to one, read or not.
- Direct browser reads of monitor, raw alert, identifier, match, revision, and snapshot
  tables are denied. Users may read only their own notification rows and may mark one
  as read through the owner-scoped function. Worker writes remain service-role-only;
  moderator review functions require AAL2 and a current database permission.
- After the recall and product phases, each run claims at most two due watched source
  documents through `claim_source_policy_document_checks` and records each result
  through `complete_source_policy_document_check`; only the service role can execute
  either function, and it may read but not write either document table directly. The
  worker follows at most three HTTPS redirects on the watched host, accepts text
  formats up to 2 MiB, removes page chrome, and hashes the normalized text. A failure in
  this phase never affects recall or product monitoring.
- A watched document's first successful check records its reviewed baseline
  (`review_basis = 'first_observation'`). A later different hash stores the new text
  as immutable evidence and opens `SOURCE_DOCUMENT_CHANGED` for data operations. The
  issue stays open until a reviewed source-policy migration copies that exact hash into
  `reviewed_content_sha256` with `review_basis = 'policy_review'` and a review note.
  Three consecutive failures open `SOURCE_DOCUMENT_UNAVAILABLE`; failures retry after
  1, 4, 16, and 64 hours, then weekly, and one success clears them. Retire a document
  by disabling it, never by deleting it, so its evidence remains. Run rows count
  checked, changed, and failed documents.

The hourly cron call requires Vault secrets named `blendcalc_project_url` and
`blendcalc_catalog_monitor_cron_secret`. The Edge Function separately requires
`CATALOG_MONITOR_CRON_SECRET`, `USDA_API_KEY`, and the platform-provided Supabase URL and
service key; `OPENFDA_API_KEY` is optional but recommended for regular use.
`FDA_RECALL_PROXY_URL` and `FDA_RECALL_PROXY_SECRET` retain their original compatibility
names and connect the worker to the protected fixed-origin app-server relay when
FDA.gov or FSIS denies Edge traffic; the same proxy secret must be configured
server-side in the deployed app. The relay accepts only FDA's food safety recall feed,
FDA recall pages, and the fixed FSIS recall endpoint. Worker requests authenticate with
the dedicated `x-blendcalc-food-safety-relay-secret` header so deployment-protection
authentication cannot consume the relay credential. When the official source refuses,
the relay answers 502 with its `upstreamStatus`; when no answer comes, it answers 503
with a `failure` of `timeout`, `too_large`, `invalid_data`, or `request_failed`. Each
failed feed's entry in `catalog_monitor_runs.error_summary` keeps `scope` and `code`
and adds the `status` the worker received, the relayed `upstreamStatus`, and the
`failure` when known. A 401 or 403 from the official source records `access_denied`.
A relay answer with neither `upstreamStatus` nor `failure`, such as a missing relay
deployment or a rejected relay secret, records `relay_error` because the official source
was not the one that answered.
`FDA_RECALL_PROXY_PROTECTION_BYPASS_SECRET` is optional and is sent only to that fixed
relay when its Vercel preview uses Deployment Protection. Production does not require
it when the canonical domain is public. Enable
`catalog_monitor_settings.enabled` only after the deployed function and matching secret
have passed an authenticated dry run.

## Moderation And Access Control

| Table                               | Primary Key  | Owner Scope                     | Purpose                                                      | Key Relationships                                      |
| ----------------------------------- | ------------ | ------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------ |
| `app_role_assignments`              | `user_id`    | One row per elevated user       | Grants `moderator`, `admin`, or `developer` role             | `user_id → auth.users.id`, optional `granted_by`       |
| `app_role_permissions`              | Composite    | Global role policy              | Maps application roles to moderation capabilities            | `role + permission`                                    |
| `account_moderation`                | `user_id`    | One row per moderated user      | Tracks active/suspended/banned state                         | `user_id → auth.users.id`, optional `moderated_by`     |
| `moderation_actions`                | `id`         | Audit log                       | Records moderation actions and reason codes                  | `target_user_id`, optional `actor_user_id`             |
| `moderation_email_deliveries`       | `id`         | Audit log                       | Tracks moderation email delivery status                      | `moderation_action_id → moderation_actions.id`         |
| `blocked_signup_emails`             | `email_hash` | Blocklist                       | Prevents signup by hashed email                              | Optional source/blocking users                         |
| `profile_image_policy_acceptances`  | `id`         | Many rows per auth user         | Records profile image policy acceptance per avatar upload    | `user_id → auth.users.id`                              |
| `profile_image_reports`             | `id`         | Private moderation history      | Tracks reports and review outcomes for exact profile images  | Target profile and reporting/reviewing auth users      |
| `nutrient_mapping_review_decisions` | `id`         | Private data-operations history | Records immutable evidence-backed nutrient mapping decisions | Mapping, nutrient definitions, and reviewing auth user |

Notes:

- Moderation/admin writes are intentionally not available to normal authenticated
  clients.
- `profile_image_reports` is forced-RLS and service-role-only. Each row retains the
  exact current private avatar path, bounded reason/details, reporter, lifecycle, and
  review evidence. `reported_by` becomes null when the reporter deletes their account
  data; reports about a deleted profile cascade with it. Ordinary uploads create no row.
  Replacing an image supersedes its
  pending reports; a moderator decision dismisses or removes all pending reports for
  the exact reviewed path without affecting a replacement image.
- `get_pending_profile_image_review_count()` returns the number of distinct exact images
  requiring action rather than loading private report rows or counting duplicate reports
  as separate moderator tasks. Only the service role can execute it.
- `get_privileged_tool_action_summary()` returns exact AAL2, live-role-aware Profile
  counts for product submissions, combined catalog-review decisions, food-warning
  reports, distinct reported profile images, and deduplicated data-operation subjects.
  For authorized administrators and developers, the same grouped data-operations query
  returns up to 50 severity-ordered subject objects with safe identity, complete issue
  facts, resolution action, and either a focused destination or an explicit missing
  prerequisite; a truncation flag distinguishes a bounded list from a complete one.
  Watched source-document findings have no in-app workflow, so their prerequisite names
  the reviewed source-policy migration that records or corrects the document.
  Disabled issue codes, accepted publication-only diagnostics, and nonblocking missing
  historical revision-audit details are excluded from required-work counts. The latter
  remain queryable through catalog-health diagnostics and product passports. It
  excludes search-only Account access and sums only the counts permitted for the current
  database role assignment.
- Catalog-review counts use the same actionable conflict and provider-review views as
  the workspace itself, so filtered, routed, or correction-owned rows cannot leave a
  phantom red badge.
- `app_role_assignments` is the authority for application roles. The `app_role` enum
  contains `user`, `moderator`, `admin`, and `developer`, while assignments store only
  elevated roles. `app_role_permissions` maps those roles to database-owned
  capabilities. Developer permissions are explicit rows matching the current admin
  capability set; they are not inferred through a role hierarchy. The service role may
  read this reviewed policy but cannot insert, update, or delete permission rows;
  permission-policy changes require a forward migration.
- Catalog review and catalog data operations are separate capabilities. Moderators,
  admins, and developers receive `moderation.catalog.review`. Only admins and developers
  receive `data_operations.catalog_health.read`,
  `data_operations.catalog_health.repair`, and
  `data_operations.nutrient_mappings.manage`. All protected operations also require
  AAL2. `moderation.data_health.read` remains temporarily defined for compatibility but
  is not used by the focused application routes.
- `custom_access_token_hook` copies the current assignment into a newly issued JWT as
  `app_role`, defaults normal or malformed subjects to `user`, replaces stale or
  caller-supplied claims, and is executable only by `supabase_auth_admin`.
- JWT role claims are not the sole authorization boundary. Privileged server routes and
  security-definer functions independently query `app_role_assignments` so role
  revocation does not wait for token expiry.
- The server-only `service_role` has explicit least-privilege table grants for the
  moderation dashboard and reviewed catalog workflows. Those grants cover only the
  reads and writes performed by trusted server modules; they do not change browser
  access or bypass the route's independent moderator/admin/developer role check. Catalog intake
  includes `insert` on `shared_product_submissions` because the trusted server creates
  pending submissions before moderator review; ordinary authenticated clients still
  cannot insert, update, or delete those rows directly.
- `get_catalog_data_operations_health(p_days, p_issue_limit)` is an authenticated,
  MFA-verified admin/developer security-definer aggregate. It clamps the
  metric window to
  1–90 days and each issue queue to 1–50 rows. It returns catalog/publication counts,
  source metrics and safe latest-evaluation summaries, dataset import/licence/checksum
  state, active compatibility-policy coverage, and bounded conflict, publication,
  mapping, and revision gaps. The overview's `publicationReadinessGaps`,
  `nutrientMappingReviewGaps`, and `revisionHistoryGaps` count every matching item,
  while the matching issue lists stop at the bound. It deliberately excludes raw
  provider payloads, private evidence, user identities, secrets, source-evaluation
  `details`, dataset `metadata`, and dataset download URLs.
- Its nutrient-mapping count and bounded list read the same actionable occurrences as
  the Admin tools summary, so they include only disabled `pending_review` candidates
  whose exact key and unit a product lookup reported. Approved exact mappings and
  deliberately rejected candidates are resolved states, not recurring operational
  gaps. Each pending row includes its stable mapping UUID for the focused review route.
- `get_catalog_data_operations_monitor_summary(p_limit)` returns bounded monitor
  configuration, queue counts, and recent runs only to an AAL2 admin/developer with
  explicit data-operations permission.
- Its `recallFeeds` part lists FDA recall announcements, openFDA enforcement reports,
  and USDA FSIS recalls, in that order, with `observedAt` (the database time of the
  read) and `failureWindowDays` (seven). Each feed gives its `key`, `providerKey`,
  `lastSuccessfulAt`, and, from the runs in that window whose `error_summary` names the
  feed or its whole source, `failedChecks`, `lastFailedAt`, and `lastErrorCode`. An FDA
  feed's success time is its own entry in the source cursor's
  `cursor_value.feedLastSuccessfulAt`; USDA FSIS is one feed, so it uses the cursor's
  `last_successful_at`. `private.timestamptz_or_null` reads stored times and returns
  null for malformed text, so a bad value cannot break the summary.
- `get_catalog_review_work_summary(p_limit)` returns only material conflicts, provider
  changes, and possible recall matches to an AAL2 catalog reviewer.
- `get_catalog_review_page(p_queue, p_product_id, p_cursor, p_limit)` is the additive
  progressive read contract for the unique product inbox and exact-product conflict,
  provider and recall queues. It independently requires AAL2 catalog-review permission,
  rejects unscoped decision reads and pages larger than 20, and returns exact counts,
  a timestamp/UUID/priority continuation cursor, and a same-snapshot revision. Product
  priority puts possible recalls first. The private `catalog_review_page_entries`
  projection joins the existing actionable views and `needs_review` recall matches;
  browser roles cannot read it. No new durable queue or duplicate evidence store is
  created. Three partial product/timestamp/UUID indexes support current decision reads.
  A revision change requires visible-depth reconciliation, including same-count
  replacements and priority changes. The existing summary remains for rollout
  compatibility; decision effects and all-field conflict atomicity are unchanged.
  `finish_catalog_conflict_review` now accepts at most 200 decisions in one transaction;
  the server caps that form at 2 MiB and retains the exact-current-ID guard.
- `get_blendcalc_api_catalog_product_readiness_passport(p_shared_product_id)` returns one bounded
  product contract to an AAL2 catalog reviewer or data-operations reader. It separates
  shared-catalog and blendCalcAPI v1 status, includes the current revision and source-evidence
  counts, classifies every issue as a publication blocker or nonblocking catalog
  diagnostic, and maps open normalized issues to ownership and supported action metadata.
  It excludes raw provider payloads, private evidence paths, and contributor identity.
  Actionable occurrence matching is restricted to that same product before evaluating
  computed occurrence keys and review fingerprints; unrelated catalog growth must not
  turn a single-product passport into a global diagnostic scan.
- `private.build_catalog_product_readiness_passport(p_shared_product_id)` owns the
  bounded shared-catalog and blendCalcAPI readiness assembly. Direct execution is
  revoked; the canonical authenticated wrapper independently preserves the AAL2
  permission check. The former public function name remains only as a temporary rollout
  wrapper until the contract migration removes it.
- `private.build_moderator_data_health_summary(p_days, p_issue_limit)` and
  `private.build_catalog_monitor_summary(p_limit)` assemble bounded payloads without
  granting access. Direct execution is revoked from client and service roles. Every
  public wrapper independently enforces its exact role permission and AAL2 before
  calling a private builder. Catalog-monitor provider-change and safety-match objects
  expose their timestamps as the camelCase `createdAt` and `detectedAt` application
  fields so non-empty action queues satisfy the same typed contract as empty queues.
- `get_moderator_data_health` and `get_catalog_monitor_moderation_summary` remain
  temporary compatibility wrappers for the previous interface. New application code
  does not call them.
- `blocked_signup_emails` stores hashes, not raw email addresses.
- `reject_blocked_signup` is the auth hook function for blocking signups.
- `set_app_user_role` is the only service-role write path for role assignments; it
  updates the assignment and appends the moderation ledger in one transaction.
- Application requests fail closed when account-moderation state cannot be verified;
  logout remains available so a user is never trapped in a session.

## Operational Analytics

### `app_interaction_daily_metrics`

Stores private, daily aggregate interaction counts synchronized from Vercel Web
Analytics. It is an operational measurement table, not a user activity log.

| Table                           | Documented columns                                                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app_interaction_daily_metrics` | `metric_date`, `metric_key`, `dimension_key`, `dimension_value`, `metric_source`, `environment`, `event_count`, `visitor_count`, `source_query_version`, `created_at`, `synced_at` |

Notes:

- Initial metric keys are `page_view`, `auth_login_success`,
  `auth_logout_success`, and `page_reload`. Future interactions must be deliberately
  registered rather than copied from arbitrary event payloads.
- `page_view` is stored both as a daily total and, where Vercel provides a framework
  route pattern, by `dimension_key = route`. Exact request paths, query strings, and
  URL hashes are not persisted.
- Successful Vercel responses that omit an event for a synchronized day produce an
  explicit aggregate zero. Missing or invalid provider values are rejected rather than
  guessed.
- The table never stores user ids, email addresses, IP addresses, cookies, raw URLs,
  event properties, or Vercel's temporary visitor hashes.
- Browser roles cannot read or write this table. The service-role-only
  `replace_app_interaction_daily_metrics` function atomically replaces at most 32 days
  and 500 aggregate rows per run.

## Request Security And Least Privilege

### blendCalcAPI access scopes

Reviewed scope and operation definitions prepare public API access without enabling it.
Both tables use forced row level security and are service-role-readable only; browser
roles cannot inspect or alter access policy. Runtime database tests also verify that
browser roles cannot execute the service-only catalog read or credential-management
functions and cannot query publication-readiness diagnostics directly.

| Table                          | Primary key     | Purpose                                                                    |
| ------------------------------ | --------------- | -------------------------------------------------------------------------- |
| `blendcalc_api_scopes`         | `key`           | Reviewed least-privilege capabilities with risk, source, and review status |
| `blendcalc_api_scope_policies` | `operation_key` | Required scope for each bounded API operation                              |

The initial scopes separate catalog reads, intake, corrections, moderation reads,
moderation decisions, and administration. `moderation.write` implies only
`moderation.read`; `administration` is the sole all-scope capability. Unknown scope
values fail closed. Public API keys remain disabled until the separate release gate is
approved.

### `request_rate_limits`

Private fixed-window counters protect bounded application API scopes from abusive or
accidental request volume. The table is not exposed through the browser Data API.

| Table                 | Documented columns                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------- |
| `request_rate_limits` | `scope`, `subject_hash`, `window_started_at`, `expires_at`, `request_count`, `updated_at` |

Notes:

- `(scope, subject_hash)` is the primary key, so concurrent requests update one atomic
  quota row rather than creating duplicate counters.
- Subjects use a keyed SHA-256 HMAC derived inside the server boundary from the
  authenticated user identity or trusted client address. Raw user ids and network
  addresses are not stored, and stored hashes cannot be reproduced without the
  server-only key.
- `consume_request_rate_limit` validates all quota configuration, resets expired
  windows atomically, opportunistically prunes counters expired for more than one day,
  and is executable only by the service role.
- `consume_request_rate_limits` consumes at most 12 endpoint-specific burst and
  sustained windows for the client IP, authenticated account, and presented API-key
  identity in one service-role-only database call. Every applicable layer must allow
  the request.
- All application JSON and form endpoints parse through bounded request readers.
  Declared and streamed bodies that exceed the route limit are rejected before domain
  logic runs; compressed request bodies are rejected to prevent decompression abuse.
- Authentication, password, Profile, and Moderation form actions use persistent quotas
  in addition to the API, external lookup, upload, and catalog-submission scopes.
- Current and future Data API roles do not receive `TRUNCATE`, `REFERENCES`, `TRIGGER`,
  or `MAINTAIN` table privileges. PostgreSQL grants `EXECUTE` on every new function to
  `PUBLIC`, and a per-schema default privilege cannot remove that global default, so
  each migration revokes it from `public`, `anon` and `authenticated` and grants each
  browser-callable RPC intentionally. Trigger functions need no grant to fire, and a
  database test fails when an application function in `public` keeps the `PUBLIC`
  grant or is executable by `anon`.
- Reference rebuild and internal synchronization functions, including
  `sync_nutrient_manual_entry_fields` and
  `sync_user_compatibility_rules(uuid, text[], text[])`, are service-only.

## Nutrition Completeness And National Datasets

These tables keep completeness policy and imported generic-food data separate from
packaged barcode products. Imports are source-versioned, license-gated, and searchable
without calling the source again.

| Table                                       | Primary Key                                         | Purpose                                                                | Important Columns / Rules                                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nutrition_completeness_profiles`           | `key`                                               | Defines what complete nutrition means for a food scope/region          | `food_scope` (`generic`, `manual`, or `packaged`), `region_code`, DB-owned labels, source reference, one enabled default per scope/region                                         |
| `nutrition_completeness_profile_nutrients`  | `profile_key, nutrient_id`                          | Orders required and recommended nutrients for one profile              | `requirement_level`, `display_order`, `reason`; nutrient FK prevents invented definitions                                                                                         |
| `blendcalc_api_publication_profiles`        | `key`                                               | Versions the hard gates for one blendCalcAPI major and resource scope  | Linked nutrition profile, required/recommended fields, accepted nutrient states, conflict severities, verification age, reviewed policy source, and one enabled default per scope |
| `product_regulatory_disclosure_profiles`    | `key`                                               | Defines reviewed package-label contexts without product-name inference | Disclosure kind, nutrition evaluation mode, optional completeness profile, region, authority, ABV requirement, review gate, source reference, and enabled/default state           |
| `generic_food_datasets`                     | `key`                                               | Records each national release and its legal/import state               | Source/license URLs, attribution, file SHA-256, review status, import/active gates, imported row counts                                                                           |
| `generic_food_dataset_import_evidence_runs` | `id`                                                | Preserves AAL2 dataset evidence previews and applies                   | Append-only mode/outcome, exact release snapshot, before/proposed evidence, HTTPS reference, actor, private apply note; canonical evidence remains on `generic_food_datasets`     |
| `generic_food_records`                      | `dataset_key, source_food_key`                      | Stores one source-owned generic food/preparation                       | Raw description, group, preparation, searchable text, source reference and dates                                                                                                  |
| `generic_food_source_identifiers`           | Dataset food plus source, type, and value           | Stores exact source-declared cross-dataset identifiers                 | Supports exact joins such as CNF `USDA_NDB_Code` to USDA NDB without fuzzy name matching; includes source field and verification method                                           |
| `generic_food_nutrients`                    | `dataset_key, source_food_key, source_nutrient_key` | Stores source nutrient amounts and canonical mappings                  | Explicit basis, amount, unit, standard error, source code, mapping status, and `value_status` (`measured`, `trace`, `present-unquantified`, `missing`)                            |
| `generic_food_measures`                     | `dataset_key, source_food_key, source_measure_key`  | Stores source household measures                                       | Source label, gram weight, measure type and metadata, with no amount or unit columns: the application types each label on read; never inferred from names                         |
| `generic_food_dataset_reference_rows`       | `dataset_key, reference_type, source_key`           | Stores source dictionaries used to interpret imports                   | Reference labels and metadata remain tied to the dataset release                                                                                                                  |

A dataset's nutrient code (`generic_food_nutrients.source_nutrient_key`) is its own and
is never read as a USDA `nutrient_number`. Its canonical `nutrient_id` comes only from an
approved `nutrient_source_mappings` row for the dataset's source; an unmapped code stays
unmapped until a reviewed mapping exists. Migration
`20261227210000_merge_repeated_canadian_nutrients` removed five Canadian definitions that
repeated USDA compounds, moved their values and references to the USDA definitions, and
gave CNF 24:1 undifferentiated its own definition (`700859`).

Runtime generic search reads only active, import-enabled datasets through an indexed
prefix-search RPC. A result must have at least one canonical measured nutrient, so
identity-only shells cannot consume result slots. Results retain alternate descriptions,
scientific names, preparation metadata, and exact source-declared identifiers. Those
identifiers may connect the same source food across datasets, but similar names are never
treated as an identity match.

The public `search_generic_food_records` wrapper returns every source nutrient fact for
each bounded result, including trace, present-but-unquantified, missing, and unmapped
rows. The application splits canonical measured values into `foodNutrients` and keeps
all source rows in the review-only `nutrientSourceReview` contract. The prior ranked
search implementation is private so browser roles cannot bypass the wrapper or query
raw generic tables directly.

`restate_cofid_carbohydrate_by_weight(dataset_key)` restates a CoFID dataset's starch,
sugar and carbohydrate rows from monosaccharide equivalents to grams by weight and
keeps each published figure in the row's metadata. Only the service role may run it;
the CoFID import does so before activation. The rules belong to
[carbohydrate with and without fibre](normalized-food-nutrients.md#carbohydrate-with-and-without-fibre).

The current provider capability and intake-state inventory belongs in
[`api-structures/source-data-inventory.md`](api-structures/source-data-inventory.md);
source-specific legal and activation decisions belong in
[`data-source-licensing.md`](data-source-licensing.md).

Private custom foods use `private-manual-core-v1`, whose required rows are copied from
the enabled manual-entry nutrient requirements. A typed barcode does not switch that
private record to the U.S. packaged-label profile. Source-imported, pending-review, and
shared packaged products continue to use `us-packaged-label-v1`. A database trigger
refreshes the private-manual profile whenever the manual-entry requirements change so
the two policies cannot drift.

## Product Source Policies

| Table / Registry Row                       | Purpose                                          | Current Behavior                                                                                              |
| ------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `product_source_evaluations`               | Auditable provider benchmark/lifecycle decisions | Records sample target, run state, legal/operational findings, result summary, and decision                    |
| `product_data_sources.foodrepo`            | Retired barcode provider record                  | Disabled; retirement and Open Food Facts replacement are documented; no benchmark traffic is sent             |
| `product_data_sources.ucum-standard`       | Reviewed unit-standard identity                  | Active bounded UCUM codes/conversions with official licence metadata; no network request                      |
| `product_data_sources.ucum-nlm`            | Historical standards-service identity            | Disabled; prior service references remain only as immutable provenance                                        |
| `product_data_sources.nutrition-label-ocr` | Label-reading helper identity                    | Nutrient aliases/conversions are DB-backed; values require explicit user confirmation and remain `user-label` |
| `product_data_sources.gs1-digital-link`    | GS1 product QR identifier standard               | GTIN is extracted locally; arbitrary scanned URLs are never fetched; lot/serial/query data is not persisted   |

OCR aliases live in `nutrient_source_mappings` and safe unit conversions live in
`nutrient_unit_conversions`, so label parsing does not own a second nutrient catalog.
GS1 links identify a product but do not claim ownership of its nutrition, image,
category, or serving fields.

## RPC / Database Functions

| Function                                               | Purpose                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `set_updated_at`                                       | Shared updated-at trigger helper                                                                                                                                                                                                                                                                               |
| `default_profile_display_name`                         | Builds a safe default display/profile name                                                                                                                                                                                                                                                                     |
| `set_default_profile_display_name`                     | Trigger helper that fills missing profile display names                                                                                                                                                                                                                                                        |
| `create_profile_for_new_auth_user`                     | Auth trigger helper that creates a profile row for new users                                                                                                                                                                                                                                                   |
| `save_current_user_profile_details`                    | Updates only the authenticated account's validated display name and bio                                                                                                                                                                                                                                        |
| `save_current_user_appearance_theme`                   | Updates only the authenticated account's validated appearance preference                                                                                                                                                                                                                                       |
| `save_current_user_playful_message_preference`         | Updates only the authenticated account's playful-message preference                                                                                                                                                                                                                                            |
| `save_current_user_profile_image`                      | Activates one exact owner-scoped avatar only after matching server-recorded policy evidence exists                                                                                                                                                                                                             |
| `save_current_user_profile_image_description`          | Updates accessible text for the authenticated account's exact current avatar without replacing it                                                                                                                                                                                                              |
| `clear_current_user_profile_image`                     | Clears the authenticated account's avatar only while its exact expected Storage path remains current                                                                                                                                                                                                           |
| `delete_current_user_account_data`                     | Deletes the authenticated account's private data in one transaction, clears its actor and owner references on shared data, logs role removals and consent withdrawals, ends every session, and returns a count summary; the Auth user stays (see [`user-profiles.md`](user-profiles.md#account-data-deletion)) |
| `replace_food_nutrients`                               | Replaces normalized nutrient rows for exactly one food parent; never edits a known nutrient definition, and adds one, unreviewed (`label_reviewed` false), only for a stored USDA or Open Food Facts observation                                                                                               |
| `apply_food_nutrient_uncertainty`                      | Trigger helper that retains exact source status, standard error, mapping, and derivation metadata without changing the accepted amount                                                                                                                                                                         |
| `replace_food_servings`                                | Replaces normalized serving rows for exactly one food parent; parent triggers call it after relevant writes                                                                                                                                                                                                    |
| `normalize_food_nutrient_lineage`                      | Links normalized nutrients to exact selected observations; a list value takes its linked active product's lineage only when its amount and unit equal that product's row, a personal food never takes catalog lineage, and unsupported lineage stays unknown                                                   |
| `normalize_food_serving_lineage`                       | Links normalized servings to exact selected observations; a list serving takes its linked active product's lineage only when it equals one of that product's servings, a personal food never takes catalog lineage, and unsupported lineage stays unknown                                                      |
| `confirm_food_nutrient_measurement_lineage`            | Trigger helper that stores a request-written exact measurement at a verified level only when it equals the linked active shared product's value                                                                                                                                                                |
| `enforce_shared_product_mass_volume_policy_evidence`   | Rejects a reviewed mass-volume policy when its source observation belongs to another product barcode                                                                                                                                                                                                           |
| `enforce_shared_product_serving_mass_volume_policy`    | Rejects calculated shared-product mass-volume conversions unless one active reviewed product/observation policy supports the exact ratio                                                                                                                                                                       |
| `shared_product_has_exact_primary_serving`             | Reports whether a shared product has a primary serving on an exact positive mass, volume, or recognized amount basis                                                                                                                                                                                           |
| `food_list_item_identity_key`                          | Produces the canonical barcode-or-FDC identity used to prevent cross-list duplicates                                                                                                                                                                                                                           |
| `place_user_food_list_item`                            | Atomically adds an ingredient, reports a required cross-list move, or completes a confirmed move                                                                                                                                                                                                               |
| `move_user_food_list_items`                            | Atomically moves a checked ingredient set between Fridge and Shopping List, rejecting stale or partial sets                                                                                                                                                                                                    |
| `save_mix_preferences`                                 | Saves only the versioned active Mix draft; normalized goals use their dedicated functions                                                                                                                                                                                                                      |
| `save_mix_goal_configuration`                          | Atomically validates and replaces one user's normalized active goals and copied preset provenance                                                                                                                                                                                                              |
| `apply_mix_goal_template`                              | Copies one enabled current reviewed system-preset version into the user's active goals, optionally retaining extra goals                                                                                                                                                                                       |
| `save_user_mix_goal_template`                          | Creates or updates one private reusable user preset after validating every goal rule                                                                                                                                                                                                                           |
| `apply_user_mix_goal_template`                         | Copies one owner-scoped personal preset into active goals, optionally retaining extra goals                                                                                                                                                                                                                    |
| `delete_user_mix_goal_template`                        | Deletes one owner-scoped personal preset without deleting the already copied active goal values                                                                                                                                                                                                                |
| `publish_shared_product_submission`                    | Publishes an approved submission into the shared catalog and revisions/evidence tables                                                                                                                                                                                                                         |
| `compatibility_normalize_text`                         | Normalizes compatibility labels/values for matching                                                                                                                                                                                                                                                            |
| `active_food_compatibility_policy_version_id`          | Returns the sole active compatibility policy version used by active-only policy views and new facts                                                                                                                                                                                                            |
| `create_food_compatibility_policy_draft`               | Creates a reviewed draft shell and clones the complete active extraction, conflict, terminology, exemption, and regional-profile bundle                                                                                                                                                                        |
| `activate_food_compatibility_policy_version`           | Atomically snapshots and activates or rolls back an immutable policy bundle, then refreshes every compatibility fact and preference option                                                                                                                                                                     |
| `sync_product_ingredient_evidence`                     | Rebuilds the lossless relational ingredient statement/tree projection for one product, observation, or submission without parsing unstructured text or inventing percentages                                                                                                                                   |
| `sync_product_precautionary_statements`                | Rebuilds exact package precautionary statements and normalized statement metadata for one product, observation, or submission                                                                                                                                                                                  |
| `extract_product_compatibility_facts`                  | Extracts active policy-versioned compatibility facts from food/product JSON and relational evidence, preferring exact precautionary statements over duplicate flat trace facts                                                                                                                                 |
| `rebuild_shared_product_compatibility_summary`         | Rebuilds denormalized compatibility summary JSON on shared products                                                                                                                                                                                                                                            |
| `refresh_shared_product_compatibility_match_facts`     | Re-extracts one canonical shared product with the current reviewed compatibility policy                                                                                                                                                                                                                        |
| `sync_shared_product_compatibility_summary`            | Trigger helper that refreshes a canonical summary after fact changes, with a bulk-backfill guard                                                                                                                                                                                                               |
| `sync_user_compatibility_rules`                        | Resolves exact saved preferences against the active reviewed policy and keeps unmatched text explicitly unresolved                                                                                                                                                                                             |
| `refresh_food_compatibility_preference_mapping_bundle` | Snapshots and hashes reviewed preference-term mappings into one policy version                                                                                                                                                                                                                                 |
| `rebuild_food_preference_option_catalog`               | Rebuilds allergen/dietary/ingredient option catalog from product facts, one transaction at a time under the catalog advisory lock                                                                                                                                                                              |
| `sync_nutrient_manual_entry_fields`                    | Rebuilds manual-entry nutrient groups/fields from observations                                                                                                                                                                                                                                                 |
| `rebuild_custom_food_category_options`                 | Rebuilds manual custom-food category options from observations                                                                                                                                                                                                                                                 |
| `normalize_food_category_value`                        | Normalizes category text for option and mapping lookup                                                                                                                                                                                                                                                         |
| `resolve_custom_food_category_option`                  | Resolves raw API category values to one enabled canonical category option                                                                                                                                                                                                                                      |
| `search_generic_food_records`                          | Security-definer wrapper around the private indexed search; excludes nutrient-empty shells while returning exact identifiers plus lossless measured, trace, missing, and mapping-review nutrient facts                                                                                                         |
| `apply_shared_product_external_enrichment`             | Atomically fills legally reusable missing canonical fields, including structured package metadata, while recording observations, provenance, normalized projections, and a revision                                                                                                                            |
| `apply_shared_product_supplemental_enrichment`         | Atomically fills a missing product identity field or exact package precautionary statement from a legally reusable exact source while recording observations, provenance, projections, and a revision                                                                                                          |
| `blendcalc_api_v1_source_is_eligible`                  | Tests a stored source against the DB-owned API redistribution, licence, attribution, and policy-review gate                                                                                                                                                                                                    |
| `blendcalc_api_v1_source_attribution_is_complete`      | Tests a represented source/reference pair for complete provider attribution and, when applicable, an exact active imported dataset release; service role only                                                                                                                                                  |
| `blendcalc_api_v1_source_has_active_hold`              | Tests whether an exact provider or imported dataset release has an unreleased public-API hold; service role only                                                                                                                                                                                               |
| `blendcalc_api_v1_product_readiness_reasons`           | Applies the enabled DB-backed profile and returns the service-only reasons an active shared product is withheld from blendCalcAPI v1                                                                                                                                                                           |
| `get_blendcalc_api_product_v1`                         | Service-role-only raw reader for one active, publication-ready shared product and its latest revision by GTIN-14                                                                                                                                                                                               |
| `get_blendcalc_api_product_revision_history_v1`        | Service-role-only raw reader for bounded immutable revision metadata and evidence-backed field changes for one publication-ready GTIN-14                                                                                                                                                                       |
| `search_blendcalc_api_products_v1`                     | Service-role-only partial metadata search for active, publication-ready shared products with bounded pagination and name → brand → category → supporting-metadata relevance                                                                                                                                    |
| `get_blendcalc_api_catalog_product_readiness_passport` | Authenticated AAL2 catalog-review or data-operations passport with canonical blendCalcAPI status naming                                                                                                                                                                                                        |
| `finish_catalog_health_product_review`                 | Records an AAL2 accepted-withheld outcome for the exact current product issue fingerprint after every available safe repair is inconclusive; never changes catalog or API publication data                                                                                                                     |
| `finish_catalog_health_product_diagnostic_review`      | Records an AAL2 accepted-evidence-gap outcome for one inconclusive nonpublication diagnostic snapshot without changing catalog or API data                                                                                                                                                                     |
| `get_catalog_data_operations_health`                   | Returns bounded admin/developer catalog, source, dataset, policy, mapping, revision, and publication-readiness summaries after exact AAL2 data-operations authorization                                                                                                                                        |
| `get_dataset_import_evidence_workspace`                | Returns one bounded dataset release, current import/checksum evidence, missing artifacts, and latest apply receipt after exact AAL2 data-repair authorization                                                                                                                                                  |
| `preview_dataset_import_evidence`                      | Validates one release-bound UTC import time, SHA-256, and HTTPS evidence reference and records an append-only preview without changing canonical dataset state                                                                                                                                                 |
| `apply_dataset_import_evidence`                        | Applies one current same-operator preview, fills only missing canonical dataset evidence, records the private audit decision, and rolls back unless the owning health finding clears                                                                                                                           |
| `get_catalog_data_operations_monitor_summary`          | Returns bounded admin/developer monitor configuration, queue counts, recent run state, and each recall feed's health after exact AAL2 data-operations authorization                                                                                                                                            |
| `get_catalog_review_work_summary`                      | Returns bounded conflicts with competing values, provider changes with old/new values and correction state, possible recall matches, and exact queue totals after AAL2 catalog-review authorization                                                                                                            |
| `get_catalog_product_api_withholding_reasons`          | Returns the exact current public-API withholding reasons for one product after AAL2 catalog-review or Data Operations authorization                                                                                                                                                                            |
| `finish_catalog_conflict_review`                       | Atomically records one evidence-backed outcome for every actionable conflict and creates at most one pending correction submission containing all selected replacements                                                                                                                                        |
| `get_moderator_data_health`                            | Temporary compatibility wrapper for the previous combined data-health interface                                                                                                                                                                                                                                |
| `get_pending_profile_image_review_count`               | Service-role-only count of distinct exact profile images with one or more pending reports                                                                                                                                                                                                                      |
| `get_privileged_tool_action_summary`                   | Returns exact live-role-aware actionable Profile counts after AAL2 verification, deduplicating data-operations work by affected subject and excluding search-only access plus nonblocking historical revision-audit diagnostics                                                                                |
| `claim_catalog_revalidation_jobs`                      | Service-only bounded claim of due product/provider jobs using expiring claim tokens                                                                                                                                                                                                                            |
| `complete_catalog_revalidation_job`                    | Service-only completion and retry scheduling for one claimed product check                                                                                                                                                                                                                                     |
| `record_catalog_provider_snapshot`                     | Service-only immutable observation/snapshot write that creates a review for material changes                                                                                                                                                                                                                   |
| `confirm_catalog_provider_metadata_unchanged`          | Service-only metadata short-circuit that reschedules an unchanged provider record without downloading its full payload                                                                                                                                                                                         |
| `claim_safety_alert_ingestion_sources`                 | Service-only bounded claim of due official recall feeds                                                                                                                                                                                                                                                        |
| `complete_safety_alert_ingestion_source`               | Service-only success or retry scheduling for one recall source, timed from the minute its run claimed it so the next check falls due as a later hourly run starts                                                                                                                                              |
| `record_official_food_safety_alert`                    | Service-only versioned alert upsert, identifier refresh, and conservative product matching; returns how many exact matches became active and how many probable matches entered review                                                                                                                          |
| `propose_food_safety_alert_probable_matches`           | Service-only proposal of products added or changed after a stored active alert was recorded, under the same rule as a recording, through `queue_probable_food_safety_alert_matches`; returns how many entered review                                                                                           |
| `match_changed_shared_product_food_safety_alerts`      | Trigger helper that matches a shared product against active recalls by exact barcode when it is added or its status or barcode changes, through `sync_exact_food_safety_alert_matches`, and supersedes exact matches that no longer hold                                                                       |
| `enqueue_linked_product_safety_alert_notifications`    | Trigger helper that queues one recall notification per visible match, through `enqueue_product_safety_alert_notifications_for_user`, when a person's list item is linked to a shared product                                                                                                                   |
| `request_catalog_monitor_run`                          | Requests the secret-authenticated monitor Edge Function through the configured Vault values                                                                                                                                                                                                                    |
| `get_catalog_monitor_moderation_summary`               | Temporary compatibility wrapper for the previous combined monitor/review interface                                                                                                                                                                                                                             |
| `review_official_food_safety_alert_match`              | Confirms or dismisses one probable recall match after an AAL2 permission check                                                                                                                                                                                                                                 |
| `resolve_catalog_conflict_without_correction`          | Keeps canonical values unchanged while recording one exact unlinked catalog conflict and its waiting correction origin as resolved after an AAL2 permission check                                                                                                                                              |
| `review_catalog_provider_change`                       | Rejects/supersedes an unlinked provider change and its exact-snapshot conflicts, or links acceptance to an approved catalog revision, after an AAL2 permission check                                                                                                                                           |
| `mark_product_safety_alert_notification_read`          | Lets an authenticated owner mark exactly one of their alert notifications as read                                                                                                                                                                                                                              |
| `save_current_user_marketing_email_preferences`        | Atomically validates and saves every enabled optional promotional-email category for the authenticated account                                                                                                                                                                                                 |
| `get_current_user_marketing_email_preferences`         | Returns the active marketing-email topic catalog with missing owner choices safely treated as off                                                                                                                                                                                                              |
| `catalog_change_summary_is_valid`                      | Validates unique structured old/new field changes before a catalog product update can be accepted                                                                                                                                                                                                              |
| `consume_request_rate_limit`                           | Atomically consumes one private server-side request quota unit; service role only                                                                                                                                                                                                                              |
| `consume_request_rate_limits`                          | Atomically consumes bounded endpoint, IP, account, API-key, burst, and sustained quota layers; service role only                                                                                                                                                                                               |
| `replace_app_interaction_daily_metrics`                | Atomically replaces a bounded production date range of private Vercel interaction aggregates; service role only                                                                                                                                                                                                |
| `reject_blocked_signup`                                | Supabase Auth hook for hashed email signup blocks                                                                                                                                                                                                                                                              |
| `custom_access_token_hook`                             | Supabase Auth hook that adds the current database-owned `user`, `moderator`, `admin`, or `developer` role to newly issued JWTs as `app_role`                                                                                                                                                                   |
| `authorize_app_permission`                             | Requires an AAL2 session, then checks the signed `app_role` claim against database-owned role permissions for protected RLS policies                                                                                                                                                                           |
| `set_app_user_role`                                    | Service-only atomic role assignment/revocation with a matching moderation audit action                                                                                                                                                                                                                         |

## Rehearsal Export Boundary

Migration `20260912143000_rehearsal_export_boundary.sql` defines the additive local
Rehearsal extraction surface. The schema is not exposed through the Supabase Data API.
It contains 126 explicit versioned `security_barrier` table views generated from the
reviewed sanitization manifest plus `migration_history_v1`, which exposes only migration
version, name, ordered statement count, and SHA-256—not migration SQL. A locked
`source_scopes` registry binds each provisioned login to one approved owner UUID and the
SHA-256 of that account's lowercased email. `source_scope_v1` exposes only the current
`session_user` receipt; the reader cannot inspect the registry.

`rehearsal_export_owner` and `rehearsal_export_reader` are inert `NOLOGIN` roles. The
owner receives only explicit source-column `SELECT` and one matching forced-RLS policy
per included table. The reader receives only export-schema `USAGE` and view `SELECT`.
Neither role may create databases, roles, schemas, temporary objects, replicate, bypass
RLS, or assume the owner. Excluded secret, enforcement, and ephemeral tables never get
views or grants. A separately provisioned disposable login may inherit the reader with
owner-role `SET` disabled and a read-only session default.

Forward export-view updates temporarily grant the migration role `SET` membership
and the view owner schema `CREATE`, then revoke both. PostgreSQL 17 separately
retains its pre-existing superuser-issued creator `ADMIN` membership for `postgres`,
with `SET` and `INHERIT` disabled. The boundary regression rejects a remaining
migration-issued membership, enabled `SET`/`INHERIT`, or owner schema `CREATE`; it
does not remove that platform-owned administrative baseline. See PostgreSQL's
[role-attribute contract](https://www.postgresql.org/docs/17/role-attributes.html).

`rehearsal_storage_reader` is a separate inert `NOLOGIN` JWT role granted to the local
Supabase Authenticator. It receives Storage schema usage and object/bucket `SELECT`
only. Its RLS policy admits public `food-image-assets` plus `profile-avatars` and
`product-submission-evidence` objects whose first path segment matches the fixed owner
UUID in protected JWT `app_metadata`. It receives no insert, update, delete, source-table,
or application-schema permission. Exported bytes are bounded and checksummed before
they enter an immutable local baseline.

Supabase owns `pg_net` under an internal role and may restore its `PUBLIC` grants during
platform bootstrap. The source database credential is therefore randomly rotated,
expires within 30 minutes, and is accepted only inside the fixed serializable read-only
export transaction. That preflight verifies that every callable `net` function uses
invoker rights, while the export login has no direct source-table access or database
creation privileges. Applying the migration alone must never be treated as permission
to extract hosted data.

## Storage Buckets

| Bucket                          | Public | Purpose                                                     | Access Pattern                                                                     |
| ------------------------------- | ------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `profile-avatars`               | No     | User avatar files                                           | Owner-scoped read; verified server actions write and delete                        |
| `product-submission-evidence`   | No     | Product label/evidence images for shared catalog moderation | Owner-scoped read; verified server submission flow writes and deletes              |
| `nutrition-label-ocr-temporary` | No     | Short-lived normalized nutrition-label OCR crops            | Service-only write/read/delete; owner access only through authenticated app routes |
| `food-image-assets`             | Yes    | Moderator-approved public product images                    | Public read; service-role publication and metadata persistence                     |

Uploaded profile, product-evidence, and temporary OCR images are byte-bounded,
signature-checked, decoded, orientation-normalized, dimension-bounded, metadata-stripped,
and re-encoded as WebP before storage. Moderator publication repeats normalization so
older evidence cannot bypass the public-image boundary. Temporary OCR images never
become moderation evidence or public image assets.

## Update Checklist

When schema changes:

1. Add a migration in `supabase/migrations/`.
2. Add RLS and grants intentionally.
3. Add indexes for expected filtering, sorting, joins, and lookup paths, and for every
   new foreign key under the rule in Schema Rules.
4. Verify the complete migration chain against the resettable local database.
5. Prove the currently deployed `main` application remains compatible with the expanded
   schema, then merge the exact additive migration source, this schema map, generated
   types, and database tests into `staging` without dependent application code;
   `main` fast-forwards to that commit once its checks pass.
6. Inspect `npm run db:push:dry`, apply the promoted migration with the guarded
   `npm run db:push` or `npm run db:push:auto`, and confirm the local/linked migration
   lists match. Never bypass the promotion guard with a direct linked CLI push.
7. Regenerate `src/lib/types/database.types.ts` after migration is applied and verify it
   matches the promoted contract.
8. Backfill applicable existing rows whenever a new accepted field can be recovered
   from canonical data, normalized child rows, or legally reusable exact-source
   observations.
9. Update this document with table purpose, owner scope, key columns, and relationships.
10. Add or update focused tests for migration expectations when practical.
11. Promote application code that requires the new schema only after the production
    migration and current `main` application are verified. Delay destructive contract
    cleanup to a later release.
12. Add or update the applicable QA coverage when the change affects user-visible data,
    privileged review behavior, or data entry.
