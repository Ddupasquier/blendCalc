# User Profiles

Profile details are optional. Authentication and the rest of the application do not
depend on a `profiles` row existing.

This document owns profile behavior and privacy. Auth configuration belongs in
[`authentication.md`](authentication.md), visual presentation in
[`style-guide.md`](style-guide.md), and profile table/storage shape in
[`supabase-schema.md`](supabase-schema.md).

## Quick Navigation

| Area                         | Sections                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Identity and appearance      | [Identity And Email Privacy](#identity-and-email-privacy) and [Appearance](#appearance)                                             |
| Optional account preferences | [Playful Messages](#playful-messages), [Marketing Email](#marketing-email), and [Food Safety Preferences](#food-safety-preferences) |
| Profile media and policy     | [Profile Images](#profile-images) and [Content Policy And Moderation Boundary](#content-policy-and-moderation-boundary)             |
| Your data                    | [Account Data Download](#account-data-download) and [Account Data Deletion](#account-data-deletion)                                 |
| Verification                 | [Change Verification](#change-verification)                                                                                         |

## Identity And Email Privacy

- The application does not send the authenticated email address to the shared layout UI.
- When no preferred name exists, the UI derives a temporary display fallback from the
  part of the email before `@`.
- Saving profile details requires a preferred name, but profile completion itself
  remains optional.
- Preferred names are not unique, may contain normal spaces and punctuation, and are
  limited to 25 characters by the shared field and server validator.
- Bio and profile image remain optional. The shared field, server validation,
  owner-scoped database function, and table constraint limit bios to 150 characters.

## Appearance

- The profile stores one `appearance_theme` preference: `system`, `light`, or `dark`.
- `system` follows the device color-scheme setting and updates when that setting
  changes.
- The authenticated profile is authoritative across devices. A validated, non-sensitive
  cookie mirrors only the theme key so the server can render the correct theme before
  client hydration.
- Theme changes update the current page immediately and do not reload or reset active
  application state.
- The app-wide semantic theme properties live in `src/styles/_themes.scss`; individual
  views must not maintain separate dark-mode overrides.

## Playful Messages

- `cheeky_messages_enabled` is the retained database field behind the user-facing
  `Playful messages` setting. It defaults on and remains user-disableable.
- Allowing it permits occasional playful secondary food copy after eligible successful
  actions. It does not replace factual outcomes or primary actions.
- The message text and tone are reviewed database reference data. The server filters
  the reference catalog for the authenticated account, and the resolver separately
  enforces eligible trigger contexts.
- Playful copy never appears in allergen, recall, alcohol-safety, medical,
  authentication, validation, warning, error, body-weight, or minor-related contexts.
- Disabling the preference takes effect across devices after the account setting is
  saved.

## Marketing Email

- Marketing email uses global explicit opt-in. Existing accounts and new accounts
  without an explicit choice are not subscribed.
- Email/password registration offers one optional, unchecked choice. An explicit yes
  starts all currently offered categories on; an explicit no records no subscription.
  Google sign-in is intentionally not presented as a registration-only consent moment
  because the same provider button also signs in existing accounts; those accounts use
  the Profile choice after authentication.
- Profile exposes each optional category independently and a master turn-off action.
- Supabase stores the authoritative latest choices and append-only consent history by
  Auth user id. Email addresses remain owned by Supabase Auth rather than copied into
  profile or preference tables.
- Transactional account, security, safety, and required service messages are outside
  the marketing catalog and cannot be disabled from marketing settings.

## Food Safety Preferences

- Food safety and dietary preferences remain optional account data. They include
  allergens, dietary restrictions, nutrient priorities, units, a default serving size,
  and an optional package-label region.
- Package-label region options come from the active versioned regulatory policy in the
  database. The browser may suggest a matching region only when its locale contains an
  explicit region represented by those options; it never invents a country from a
  language alone.
- A device suggestion is not stored until the user saves the form. Once saved, the
  concrete region code persists with the account across refreshes and devices, together
  with whether it began as a device suggestion or an explicit account choice.
- Regional policy adds authority, terminology, declaration, and coverage context. It
  never removes or lowers a warning for an allergen or dietary restriction the user
  selected.
- The selected region shows the DB-provided regulatory authority and active policy
  version so the account setting is understandable rather than a bare region code.
- If a stored region is not supported by the active policy version, evaluation reports
  that no regional profile was checked and continues applying personal settings.
- The account keeps the user's exact allergen and dietary wording. Automated checks use
  a separate server-owned resolution row tied to the active policy version.
- Canonical dropdown values resolve through reviewed compatibility tags. Custom text
  resolves only through one exact reviewed canonical ingredient term or language-tagged
  alias with an active preference mapping. The app does not guess from spelling
  similarity or hard-coded synonyms.
- Unmatched or ambiguous custom text remains saved and visibly marked as waiting for
  review. It is not included in automated warnings until an exact mapping is reviewed
  and activated.
- Activating a reviewed mapping re-resolves existing account settings without changing
  the wording the user entered.
- The Food preferences route presents each configurable setting family in an independent
  animated disclosure. Header summaries distinguish active and pending safety choices
  and show short live values;
  the app does not duplicate the same settings in a second saved-summary block. The
  sensitive-data acknowledgement remains visible as a compact footer above Save because
  it is consent for the form rather than another configurable preference family.
- Reviewed allergen and dietary catalogs use searchable add controls after their
  database-backed options load. Selected values remain visible in removable rows marked
  `Active` or `Waiting for review`; searching never changes durable selections, and
  exact custom wording remains separate from reviewed choices. Each group has a scoped
  clear action.
- Display-unit preference and default Mix starting amount remain separate. The starting
  amount is used only when a food has no exact source serving, and its gram/ounce preview
  is an exact weight conversion rather than an estimated food conversion.
- Nutrient priorities preserve user order. A DB-provided default target includes its
  unit; nutrients without one are identified as display emphasis only. Priorities order
  the default Mix presentation and do not create or rewrite nutrition goals.
- Each disclosure states where it applies: search ranking, warning frames, Nutrition
  details, or Mix. These explanations do not duplicate saved values.

## Profile Images

- Images are stored in the private `profile-avatars` Supabase Storage bucket.
- Row-level storage policies restrict each user to the folder named with their own user
  ID.
- The server accepts JPEG, PNG, and WebP files up to 5 MB and validates the file
  signature instead of trusting the browser-provided MIME type.
- Images are rendered with short-lived signed URLs.
- Profile displays the current image, its user-facing availability state, and editable
  assistive description before presenting replacement controls.
- Changing an image description does not require uploading the image again. Removing
  an image requires a deliberate two-step confirmation.
- Replacing an image uploads the new object first, updates the profile, and then removes
  the old object. A failed profile update removes the newly uploaded object.
- Ordinary profile fields use narrow owner-scoped database functions. Image bytes and
  policy evidence remain trusted-server operations; the database activates an image
  only when exact owner, path, and policy-version evidence already exists.

## Content Policy And Moderation Boundary

The upload form requires the user to confirm that the image contains no explicit nudity,
sexual content, graphic violence, or hate imagery. Each confirmation is appended to
`profile_image_policy_acceptances` with the policy version, exact rules, file hash,
storage path, and acceptance time. This is self-attestation and evidence of agreement,
not automated visual moderation.

`PROFILE_AVATAR_REQUIRE_HUMAN_FACE` in `src/lib/utils/profile/avatarPolicy.ts` controls
whether the form also requires a face confirmation. It does not perform face detection.

An accepted upload is immediately usable as the account's current profile image; it does
not enter a moderator queue merely because the user uploaded it. The Storage object
remains private and is rendered only through intentional short-lived signed URLs.

When social profile-image exposure is introduced, another authenticated user may report
the exact image they can see. That server-owned intake creates a private
`profile_image_reports` row tied to the current Storage path. One report does not hide
the image automatically. A moderator may dismiss the report and keep the image, remove
that exact image, or let an image replacement supersede the stale report. The reporting
control must ship with the social surface that exposes other users' profile images; it
must not be added as an unreachable or speculative form before then.

Account roles, blocks, audit history, and signup blocklists are documented in
`docs/development/moderation.md`.

## Account Data Download

A person downloads a copy of their account data from Profile at
`/profile/download-account-data` without contacting the owner.

- `POST /api/account-data-export` builds the export when the signed-in owner asks and
  returns it directly as one ZIP download. Nothing is stored, cached or emailed (owner
  decision, December 12, 2026).
- The verified session alone decides whose data is read. Every query uses the owner's
  own session and filters on that account, so another account's rows cannot appear.
- One export per account per hour, enforced on the server by the shared request rate
  limit (scope `account-data-export`). A build that fails returns the allowance.
- The flow is `src/lib/server/profile/accountDataExport.server.ts`; the file shapes
  live in `src/lib/utils/profile/accountDataExport.ts`.

The archive holds:

| File                           | Contents                                                         |
| ------------------------------ | ---------------------------------------------------------------- |
| `README.txt`                   | What each file holds                                             |
| `account-data.json`            | Every section below, with `formatVersion` 1 and the export time  |
| `saved-recipe-ingredients.csv` | One row per ingredient in each saved recipe                      |
| `saved-recipe-nutrition.csv`   | One row per nutrition total in each saved recipe                 |
| `profile-image.<extension>`    | The profile image, when there is one and storage could return it |

`account-data.json` contains exactly:

| Section                      | Contents                                                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profile`                    | Display name, bio, appearance theme, playful messages setting, profile image description and status, and when the profile was created and updated                           |
| `emailPreferences`           | Each marketing email topic and whether it is on                                                                                                                             |
| `foodPreferences`            | Allergens, dietary restrictions, prioritized nutrients, unit system, default starting amount, package-label region and its source, and when sensitive data was acknowledged |
| `savedRecipes`               | Name, save time, favorite state, servings, each ingredient with its amount and grams, and the recipe's nutrition totals marked complete, incomplete or unknown as on Saved  |
| `customFoods`                | Name, brand, barcode, category, serving, ingredients, allergens, and each nutrient value with the amount of food it describes                                               |
| `fridge`, `shoppingList`     | Each list item as the same food summary, with the time it was added                                                                                                         |
| `catalogSubmissions`         | Each product the account submitted: name, brand, barcode, kind, intent, review and verification status, and the submitted food summary                                      |
| `mixGoals`, `mixGoalPresets` | Active recipe goals and saved goal presets, with nutrient names and units                                                                                                   |

Never included: moderator notes, validation reports, evidence photos and their paths,
reviewer identities, provenance and image records inside stored food snapshots,
moderation and enforcement history, consent ledgers, favorites of foods (recipe
favorites appear on each recipe), tutorial and image-placement settings, API clients,
and anything belonging to another account.

## Account Data Deletion

A person deletes their account data from Profile at `/profile/delete-account-data`
without contacting the owner. The action is named for what it does: it deletes the
data the account holds, not the sign-in.

Principles (owner decisions, December 8, 2026):

- The Auth account stays: email, password, Google identity and authenticator factors.
  The same sign-in returns to an empty account; a fresh profile row is created on
  demand as for any new account.
- Private records are deleted. Anything other people can see stays, so shared content
  never breaks: catalog submissions, evidence photos, warning reports, observations and
  revisions remain with the account's actor and reviewer references cleared wherever the
  schema allows a null. The profile row is deleted, which removes every public
  attribution (display name, bio, avatar).
- Records that prove compliance or enforcement stay: moderation history about the
  account, hashed signup blocks, submission enforcement state, policy acceptances and
  the marketing consent ledger.
- Every session ends server-side. Other devices lose access immediately.

The flow is `src/lib/server/profile/profileAccountDataDeletion.server.ts`:

1. The typed confirmation word `delete` is required; the two-step button is disabled
   until it matches.
2. The current session must have authenticated within the last 24 hours (newest `amr`
   claim). Older sessions get a `Sign in again` action that ends the session and returns
   to the sheet after sign-in.
3. The account's own folders in the `profile-avatars` and `nutrition-label-ocr-temporary`
   buckets are removed first. A storage failure stops before any database change, so the
   request can simply be repeated.
4. `delete_current_user_account_data()` runs as one transaction bound to the caller's
   `auth.uid()` and returns a count summary. A failure leaves the account intact and
   signed in.
5. The local session is signed out and the person lands on
   `/auth?notice=account_data_deleted`.

Retention table. Every user-owned table and bucket has one outcome; the database test
`supabase/tests/database/account_data_deletion.test.sql` enforces that no other table
still references the account afterwards.

| Store                                                                                                                                 | Outcome   | Reason                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------- |
| `profiles`                                                                                                                            | Delete    | Public identity; reports about its avatar cascade with it                                         |
| `user_food_list_items`, `custom_foods`, `saved_drinks` and their nutrient, serving, measurement and qualitative-evidence rows         | Delete    | Private food data                                                                                 |
| `mix_preferences`, `user_mix_nutrient_goals`, `user_mix_goal_templates` and targets                                                   | Delete    | Private Mix state                                                                                 |
| `user_food_preferences`, `user_compatibility_rules`, `user_tutorial_preferences`, `food_image_placement_preferences`                  | Delete    | Private preferences                                                                               |
| `user_*_favorites` (shared, generic, custom, recipe)                                                                                  | Delete    | Private bookmarks                                                                                 |
| `food_image_placement_suggestions`                                                                                                    | Delete    | Private workflow rows; a published placement lives on the asset and in history                    |
| `product_safety_alert_notifications`, `nutrition_label_ocr_jobs`, `catalog_intake_requests`                                           | Delete    | Private notifications and retry ledgers                                                           |
| `blendcalc_api_clients` owned by the account and their keys                                                                           | Delete    | Private API access                                                                                |
| `user_marketing_email_preferences`                                                                                                    | Delete    | Live choices; an unsubscribe event with source `profile` is appended for each active subscription |
| `app_role_assignments`                                                                                                                | Delete    | Elevated access ends; a `role_revoked` ledger entry with reason `account_data_deleted` is written |
| `profile-avatars/<user>/`, `nutrition-label-ocr-temporary/<user>/`                                                                    | Delete    | Private images                                                                                    |
| `food_nutrients`, `food_servings`, measurements and qualitative evidence attached to catalog submissions                              | Anonymize | Shared food data keeps its values; `owner_user_id` becomes null                                   |
| `shared_product_observations.submitted_by`, `shared_product_revisions.created_by`, `food_image_placement_history.actor_id`            | Anonymize | Shared catalog provenance without the person                                                      |
| `food_compatibility_feedback.reported_by`, `profile_image_reports.reported_by`, `blendcalc_api_publication_concerns.reporter_user_id` | Anonymize | Reports stay reviewable without naming the reporter                                               |
| Reviewer, approver and actor columns across moderation and catalog tables (`reviewed_by`, `approved_by`, `actor_user_id`, …)          | Anonymize | Operator audit rows keep the decision, not the person                                             |
| `shared_product_submissions.submitted_by` and evidence in `product-submission-evidence/<user>/`                                       | Keep      | A submission requires exactly one immutable actor; the profile removal ends public attribution    |
| `food_compatibility_feedback.reviewed_by` on decided reports; restrict-rule operator columns                                          | Keep      | Decisions and audited runs are immutable by contract                                              |
| `account_moderation`, `moderation_actions` (as target), `moderation_email_deliveries`, `blocked_signup_emails`                        | Keep      | Moderation evidence and ban enforcement                                                           |
| `product_submission_blocks`, `user_catalog_submission_enforcement`, `food_image_placement_contributors`                               | Keep      | Enforcement and trust state follow the sign-in                                                    |
| `user_ad_free_access`, `profile_image_policy_acceptances`, `marketing_email_preference_events`                                        | Keep      | Entitlement and consent evidence                                                                  |
| `auth.users`, identities, MFA factors                                                                                                 | Keep      | Owner decision: the sign-in survives; `auth.sessions` are deleted                                 |

## Change Verification

Profile schema and Storage changes follow
[`database-testing.md`](database-testing.md) and the
[`schema update checklist`](supabase-schema.md#update-checklist). Profile UI changes
follow the Profile behavior contract in
[`ui-functionality/profile.md`](ui-functionality/profile.md).
