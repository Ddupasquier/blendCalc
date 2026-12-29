# Moderation And Account Access

This document owns privileged role, account-control, notification, and review
workflows. Profile upload behavior belongs in
[`user-profiles.md`](user-profiles.md), catalog intake in
[`shared-product-catalog.md`](shared-product-catalog.md), and database objects in
[`supabase-schema.md`](supabase-schema.md).

## Guide Navigation

| Area              | Sections                                                                                                                                                                                                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access and setup  | [Security model](#security-model) and [apply and configure](#apply-and-configure)                                                                                                                                                                                                                    |
| Account actions   | [Notification emails](#block-notification-emails), [blocking and restoring](#blocking-and-restoring-accounts), and [future-signup blocking](#enable-future-signup-blocking)                                                                                                                          |
| Data review       | [Food warnings](#food-warning-reports), [preference mappings](#custom-food-preference-mapping-requests), [nutrient mappings](#nutrient-mapping-and-uncertainty-review), [product corrections](#product-correction-reports), and [catalog review and operations](#catalog-review-and-data-operations) |
| Media and privacy | [Profile image moderation](#profile-image-moderation) and [IP addresses](#ip-addresses)                                                                                                                                                                                                              |

## Security Model

- Normal users have no row in `app_role_assignments`.
- `moderator` can block and restore normal user accounts.
- `admin` can block normal users and moderators. Admin accounts cannot be blocked
  through the web moderation page.
- `developer` is a protected operational role with the current admin capability set.
  Its capabilities are explicit permission rows rather than inherited from `admin`.
  Developer accounts cannot be blocked through the web moderation page.
- Supabase Auth copies the database assignment into newly issued access tokens as the
  `app_role` claim, defaulting normal users to `user`. It does not replace the database
  assignment or Supabase's infrastructure `authenticated` role.
- Authenticated browser clients can read only their own role and moderation status. They
  cannot grant roles, block users, edit audit history, or edit the signup blocklist.
- The `/moderation` route and every privileged server/database boundary verify the
  signed-in user's current database role before using server-only capabilities. They do
  not authorize from the JWT claim alone because claims remain valid until token
  refresh.
- Those same boundaries require a current `aal2` session. Elevated users without a
  verified TOTP factor are sent through enrollment; enrolled users complete an
  authenticator challenge before protected pages or actions become available.
- `SUPABASE_SERVICE_ROLE_KEY` must exist only in server environments. Never prefix it
  with `PUBLIC_` or import it into a client component.

## Apply And Configure

Apply moderation migrations and regenerate database types through the shared database
change workflow in [`database-testing.md`](database-testing.md) and
[`supabase-schema.md`](supabase-schema.md#update-checklist). This document adds only the
moderation-specific environment and dashboard configuration below.

`supabase/config.toml` enables `public.custom_access_token_hook` and
`public.reject_blocked_signup` for local Auth. After the database migration is deployed,
run `supabase config push` to apply the same hooks and tracked callback allowlist to the
linked project. Do not use a custom PostgreSQL login role, overwrite the required JWT
`role` claim, or store privileged app-role status in editable user metadata.

`app_role_permissions` owns capability mapping. Moderators receive account, catalog,
and warning-review permissions. Admins and developers receive those capabilities plus
role management and explicit data-operations permissions. The old
`moderation.data_health.read` capability remains only as a temporary rollout boundary;
new application code does not use it.
The `authorize_app_permission` helper is suitable for RLS policy checks and requires
both an allowed signed `app_role` and the JWT `aal2` claim. Sensitive server actions
continue to re-read `app_role_assignments` so revocations apply without waiting for JWT
expiry.

| Capability                         | User | Moderator | Admin | Developer |
| ---------------------------------- | ---- | --------- | ----- | --------- |
| Access moderation                  | No   | Yes       | Yes   | Yes       |
| Manage eligible accounts           | No   | Yes       | Yes   | Yes       |
| Review catalog submissions         | No   | Yes       | Yes   | Yes       |
| Review food warnings               | No   | Yes       | Yes   | Yes       |
| Resolve catalog review work        | No   | Yes       | Yes   | Yes       |
| Read catalog data operations       | No   | No        | Yes   | Yes       |
| Run audited exact-evidence repairs | No   | No        | Yes   | Yes       |
| Review ambiguous nutrient mappings | No   | No        | Yes   | Yes       |
| Grant or revoke application roles  | No   | No        | Yes   | Yes       |

The table describes authorization policy, not UI availability or target eligibility.
Role changes currently use the trusted operator CLI; any future web control must require
the admin capability at its live server boundary. Separate moderation rules still
prevent self-actions, prevent moderators from acting on elevated users, and prevent the
web workflow from blocking administrators or developers.

## Review Interface

Profile links elevated users to a full privileged-tools landing dashboard and then to
the focused right sheets allowed by their current database permission rows. **Review work** includes product submissions, catalog
conflicts/provider changes/possible recalls, food-warning reports, reported profile
images, and account access. **Data operations** includes source, dataset, publication,
mapping, revision, and automated-monitoring health for administrators and developers.
The launcher first names the exact work status and moves nonzero queues into a single
**Needs attention** group in safety-first order. Zero-count queues, account lookup, and
standing workspaces remain visible under secondary headings without appearing to be
waiting work. Cross-workspace diagnostics remain on the landing page only. Data
operators see the active shared catalog, public blendCalcAPI v1, shared-catalog-only
count, publication coverage, monitoring, sources, datasets, policy, and broad diagnostic
matches without treating those signals as queue work. Each focused sheet uses the same review order: concise start guidance
with an explicit completion condition, queue or result status, record identity and key facts,
closed supporting-evidence disclosures, then the decision controls. One shared
information action explains when to use the tool, its steps, completion condition,
effect, and guardrail without mixing permanent instructions into every record.
Consequential choices and public block reasons start unselected. The matching action
remains unavailable until the operator deliberately chooses a valid path and completes
the required evidence or reason fields. Nearby copy explains what changes, what remains
unchanged, and where follow-up work goes.
Every approve/confirm and reject/dismiss path states its immediate effect before save,
including whether it publishes data, notifies users, creates correction work, closes
only the queue item, or deliberately preserves current behavior.

Food-warning reports additionally translate the captured warning and compatibility
facts into a visible user claim and a visible explanation of the current blendCalc
behavior. Evidence source, wording, and confidence are readable before technical IDs or
JSON. Review controls have no preselected outcome, follow-up choices are constrained by
the selected outcome, and Save remains unavailable until all three deliberate steps are
complete.

Product submissions, food-warning reports, and reported profile images share the same
review-list and card shells. Account access remains search-led and keeps account evidence
plus destructive controls behind deliberate disclosures, so it has no action badge and
does not contribute to the Profile aggregate. Catalog review work contains only
decisions a reviewer can make and badges their exact combined total. Data operations
badges distinct affected subjects with open enabled issues assigned to that work group,
rather than summing overlapping dashboard metrics. Its Required work list comes from the
exact same query as its badge count. It groups overlapping findings
into one card per affected subject, names that subject, lists every finding and next
action, and links directly to an available focused workflow. When no in-app workflow
exists, the card names the missing prerequisite and makes clear that nothing was
changed. Broader catalog diagnostics use match wording and direct first-record links on
the landing page, never add to the red operator-work total, and never duplicate review
queues. The
visual consistency never replaces each route's independent server, database, AAL2, and
permission checks.

Add `SUPABASE_SERVICE_ROLE_KEY` to the Vercel project as a sensitive **Production-only**
environment variable, then redeploy. Do not expose this key to arbitrary preview
branches; preview code can change before review and the service role bypasses RLS.

## Community Image Placement

Users may save account-owned placement or return to the shared placement without MFA.
Those preferences apply only to the same asset and image URL. They never become catalog
evidence, image approval or a public API field. Sharing is optional; the original image
and its licensing/admission rules do not change.

The database groups suggestions into two-point X/Y and 0.05-zoom buckets. Each account
gets one vote per asset revision, at most five new suggestions per rolling day and five
pending suggestions. An image accepts at most 200 pending votes to bound consensus work.
Personal preferences are capped at 2,000 per account. Repeated suggestions are idempotent;
unchanged placements do not create queue work. Replacement URLs invalidate old personal
overrides. Shared geometry, image, approval and lock changes invalidate pending proposals.
The next account placement action prunes its own overrides for replaced or retired
images, so stale rows do not consume the saved-placement allowance.

Automatic publication requires three distinct eligible accounts, no competing eligible
proposal, the same fit mode and rotation, version 2, at most ten points of X/Y movement
and 0.15 zoom change from the current placement. The asset must remain source-automatic,
unapproved, unlocked and without a person-accepted OCR placement. Global automation must
be enabled. Account identity is not proof of independent people; this rule does not
claim to eliminate coordinated abuse.

The first automatic community adjustment retains an original geometry anchor. Later
automatic changes must remain within the same position/zoom bounds of that anchor as
well as the current crop; repeated small votes cannot accumulate into a large crop.
Replacing the source image or making an explicit moderator geometry decision resets
that anchor. Moderator-approved placements remain protected regardless.

Eligible contributors have a confirmed email and an unblocked account, plus either
explicit moderator trust or an account at least 30 days old with approved, reviewed
submissions for three distinct product barcodes. Restricted contributors cannot suggest
or count toward consensus, but may still personalize. Trust grants no moderation role
or database permission. This workflow does not ban accounts, send email, introduce an
external reputation service or scheduled worker, or replace image files.

`/profile/privileged-tools/image-placement` requires current catalog-review permission
and AAL2 at both server and database boundaries. The launcher counts pending images,
not individual votes. The workspace shows the first 25 images, ten groups per image
and ten recent history entries. Resolving groups exposes the next oldest work.
Moderators can approve once for a matching group, reject it with a reason, lock or
unlock suggestions, restore the latest prior geometry for the same current image,
grant/revoke trust, restrict/restore contributors, or pause automatic publishing.
Approval and rollback lock the result. Stale revision decisions fail. Locks suppress
new community submissions without blocking personal edits and do not hide prior geometry
from rollback.

The moderator workspace’s closed shared-image editor uses the existing protected
publication RPC with the exact image URL and revision. The personal editor exposes
only a small moderator review link. The privileged crop PATCH remains available to
existing server/API consumers and also records history and checks the image URL and revision.
Enabling automation or changing trust affects future agreement checks; moderators may
directly decide already-pending groups. Contributor controls and history stay private.
Consensus never fabricates a moderator approval. The schema/function map lives in
[Supabase Schema](supabase-schema.md#community-image-placement).

## Block Notification Emails

Blocking through `/moderation` sends the affected user a transactional email that
includes the selected public reason. The message never includes internal moderator
notes.

The implementation uses Resend from server code. Before enabling it:

1. Create a Resend account and API key.
2. Verify the dedicated `noreply.blendcalc.food` transactional sending subdomain in
   Resend. Keep open and click tracking disabled for account and moderation messages.
3. Add these sensitive Production environment variables in Vercel and redeploy:

```dotenv
RESEND_API_KEY=re_...
MODERATION_EMAIL_FROM="blendCalc <moderation@noreply.blendcalc.food>"
MODERATION_SUPPORT_EMAIL=support@blendcalc.food
```

`MODERATION_SUPPORT_EMAIL` is optional. When present, it is used as the reply-to address
and is named in the appeal instructions. `RESEND_API_KEY` and `MODERATION_EMAIL_FROM`
are required for delivery and must never use a `PUBLIC_` prefix. Runtime delivery
rejects a From address outside the verified transactional subdomain before contacting
Resend.

Each attempt is appended to `moderation_email_deliveries` using only a SHA-256 hash of
the recipient address. Provider message IDs and failures are retained for operational
review. The email request uses the moderation action ID as an idempotency key.

An email outage does not reverse an account block. The moderation page instead reports a
warning, and the failed attempt remains in the delivery ledger for review. Apply
`20260614040000_moderation_email_deliveries.sql` before deploying the email-enabled
application code.

For local moderation commands and database pushes, create an ignored
`.env.moderation.local`:

```dotenv
PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_PROJECT_ID=YOUR_PROJECT_REF
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_KEY
SUPABASE_DB_PASSWORD=YOUR_REMOTE_POSTGRES_DATABASE_PASSWORD
```

Start from the tracked template:

```sh
cp config/environments/privileged-operations.example.env .env.moderation.local
```

`SUPABASE_DB_PASSWORD` is the remote Postgres database password used by
`npm run db:push:auto`. It is not your Supabase dashboard login password and not an API
key. If you do not know it, reset it in Supabase’s Database settings, then paste the new
value into `.env.moderation.local`.

Application roles are granted and revoked by a trusted operator from the command line,
and the first administrator is bootstrapped the same way. That procedure is in the
private moderation runbook described in
[`hosted-security.md`](hosted-security.md#private-runbooks).

Role assignment and removal call the service-only `set_app_user_role` function, which
changes the authoritative row and appends the moderation action in one transaction.
Direct service-role writes to `app_role_assignments` are revoked. Newly issued tokens
reflect the change through the Auth hook; privileged requests enforce the database
change immediately.

## Blocking And Restoring Accounts

Use `/moderation` while signed in with a moderator, admin, or developer role. A trusted
operator can also act from the command line when the web workflow is unavailable; that
procedure is in the private moderation runbook described in
[`hosted-security.md`](hosted-security.md#private-runbooks).

A block performs four separate operations:

1. Supabase Auth receives a long-duration account ban.
2. `account_moderation` blocks existing sessions on their next app request.
3. The normalized email hash is added to `blocked_signup_emails` for future signup
   rejection.
4. A reason-specific account-blocked email is sent and recorded in
   `moderation_email_deliveries`.

Every action is appended to `moderation_actions`. Do not delete moderation evidence as
part of normal operations. When a person deletes their account data
([`user-profiles.md`](user-profiles.md#account-data-deletion)), rows about them as the
target stay; rows where they acted as a moderator lose `actor_user_id`; and any
elevated role they held is removed with a `role_revoked` entry whose `reason_code` is
`account_data_deleted` and whose actor is null, because the account owner, not an
operator, caused it.

## Food Warning Reports

Signed-in users can report a food compatibility warning when the match appears
incorrect, relies on outdated source data, or uses the wrong evidence type. They can
also report that a warning is missing for one exact reviewed preference currently
active on their account. Reports preserve the active policy, exact product identity,
current catalog revision when available, package-observation date, bounded explanation,
and optional normalized private label photo. Repeated reports of the same product,
policy, preference, or warning remain idempotent while one is pending.

An incorrect-match report does not enter the human queue when all of the following are
still exact at submission: the active policy version, the current immutable catalog
revision, and every confirmed compatibility fact captured with the warning. The
database dismisses that report with no follow-up and stores an immutable system receipt
containing the rule version, policy, revision, and matched canonical facts. Reports
about stale source data, the wrong evidence type, another problem, missing warnings, a
changed policy or product revision, missing evidence, or any non-confirmed or
non-matching fact always remain pending. The migration introducing this rule applies
the same conservative check to existing pending reports and backfills a missing
revision only when the current revision provably predates the report.

The `/profile/privileged-tools/food-warning-reports` workspace is restricted to
moderators, administrators, and developers. Pending reports, policy/source follow-ups,
and warning-origin product corrections each load ten oldest-first rows. Stable
`(created_at, id)` cursors preserve tied timestamps and avoid offset gaps when work is
resolved. Exact totals remain separate from the number of cards loaded. Each list uses
the shared explicit Load more and Return to top controls; scrolling never fetches work.
Additional reads require the same role permission and AAL2 session as the initial
workspace. Only returned reports receive private evidence URLs.

Loading retains displayed cards, drafts, and the workspace scroll position. Failed
requests time out and offer retry. After a decision, the server refreshes the already
loaded depth rather than shrinking the screen to its first page. A changed total during
Load more also reconciles that depth before exposing new cards, removing work resolved
by another reviewer. An unsuccessful reconciliation retains the cards but disables
report decisions until retry succeeds.
For reports that still require a reviewer:

1. Compare the report with its preserved evidence, source observations, policy version,
   and catalog revision.
2. Choose `The user's report is correct` (`confirmed`) when corrective work is needed,
   or `The current warning is correct` (`dismissed`) when current behavior is supported.
3. Choose rule review, source correction, product correction, duplicate, or no further
   work only when the user's report is correct. Dismissal always records `none` and
   creates no correction-routing field or follow-up.
4. Leave a concise private note naming the evidence checked.

The review card summarizes duplicate facts into one human sentence, such as `Soy is
confirmed by both the package allergen statement and the package ingredient list.` Raw
fact rows, source identifiers, policy parameters, and revision identifiers stay in a
closed evidence-details disclosure.

Resolving feedback does not silently edit a product or compatibility rule. Confirmed
reports create a traceable follow-up owned by the appropriate workflow:

- `product_correction` preserves the exact product, current revision, affected field
  families, and current food snapshot as a correction origin. A later evidence-backed
  catalog-correction submission links automatically when its actual changed fields
  overlap the origin. The report is completed only when that submission creates an
  approved immutable revision.
- `rule_review` opens a food-policy review case. Any rule change still requires a new
  immutable compatibility policy version.
- `source_correction` opens a data-operations case tied to the reported source context.

The follow-up list remains separate from pending reports so a reviewer can distinguish
the decision already made from the corrective work still owed. A dismissed report can
never create correction work. Rejected or automatically declined product corrections
release their linked origins for another evidence-backed correction instead of losing
the report. Private package evidence is viewed through short-lived signed URLs and never
enters public catalog or API responses.

Privileged action counts include both pending reports and every open or deferred
warning follow-up. Reviewing a report therefore cannot make outstanding corrective work
disappear from the launcher. Focused rule and source reviews repeat the human-readable
evidence snapshot and the initial reviewer note. Resolved and dismissed case URLs remain
available as read-only audit receipts and never render another decision form.

## Custom Food Preference Mapping Requests

Custom allergen and dietary text without one exact reviewed match enters
`food_preference_mapping_requests`. The shared queue contains normalized text, rule
type, language, status, and occurrence metadata; it does not contain a user identifier
or copy raw account wording.

Reviewers must:

1. Confirm that the request describes a real allergen or dietary concept rather than
   assuming similar spelling means equivalent meaning.
2. Create or select a reviewed canonical ingredient term and language-tagged alias with
   retained source evidence.
3. Add its preference-tag mapping to a draft compatibility policy with a source
   reference and review time.
4. Activate the complete policy through the standard policy workflow. Activation
   automatically re-resolves existing saved preferences without rewriting them.

Reject requests that cannot be mapped safely. Never edit an active mapping in place or
create a client-side synonym to bypass review.

## Nutrient Mapping And Uncertainty Review

The moderator-only product provenance read contains every accepted normalized nutrient
and the retained source nutrient review trail. Reviewers can compare the normalized
amount with its source value status, source-reported standard error, source nutrient
key/code, mapping status and method, mapping review reference, derivation method, and
exact observation. Trace, present-but-unquantified, missing, invalid, and unmapped facts
remain review evidence rather than numeric values.

This endpoint is role-gated and non-cacheable. Mapping review references and retained
source-review rows never enter ordinary product pages or the public API. A reviewer must
correct an inaccurate mapping through the reviewed mapping workflow; the moderation
read itself cannot rewrite nutrient math or silently approve a source row.

The actionable workflow belongs to administrators and developers at
`/profile/privileged-tools/data-operations/nutrient-mappings/[mappingId]`. It receives
only disabled `pending_review` candidates discovered through semantic taxonomy or
observation matching, and only once a trusted product lookup has reported the exact
provider key and unit. A taxonomy candidate no product uses stays pending outside the
queue. Exact provider IDs, reviewed source keys, and approved dataset identities
continue automatically and never enter the queue.

The focused right sheet shows the source key, source unit, the number of product
lookups that reported the key, and why the candidate is uncertain. It names the
suggested nutrient only when the suggestion is the same identity, either an exact
reviewed provider key or a nutrient with the provider's own name; otherwise it says no
nutrient matches. Stored similarity scores are never shown as confidence. Approval
requires a canonical nutrient selected from the database-filtered compatible-unit set,
an evidence
reference, and an internal note. Exclusion requires a note and keeps the candidate
disabled. Both outcomes create an immutable private decision and immediately remove the
mapping from unresolved data-health work. They do not rewrite older nutrient facts;
safe historical reprocessing remains a separate evidence-preserving operation.

## Product Correction Reports

Explicit product-correction reports are identified separately from ordinary catalog
updates. Reviewers compare the submitted package evidence with the active product and
the exact base revision.

Approval merges only the reviewed changed fields, preserves unsubmitted canonical data
and provenance, and appends the normal immutable revision. If the active product changed
while the report waited, approval stops as stale and the report must be compared again.

## API Publication Concerns And Holds

`POST /api/publication-concerns` is the shared intake for provider, brand, user,
rights-holder, attribution, privacy, source-retirement, and other public-data concerns.
It supplements rather than replaces product corrections: a changed label still enters
the immutable product-update workflow, while a concern records why public output may
need correction or temporary removal.

Moderators, administrators, and developers with AAL2 can read unresolved concerns from
`GET /api/moderation/publication-concerns`. They may link a concern to an ordinary
product/image correction, correct reviewed source policy, place a reversible hold on
the exact subject, dismiss it with evidence, or resolve it when corrective work is
complete.

A hold must include safe public wording and a private internal reason. Product holds
block the existing publication-readiness gate, source/dataset holds block attributed
fields, and image holds remove only the held asset from API output. Releasing a hold
records who released it and why; neither action deletes canonical rows, observations,
revisions, assets, or evidence. Use `node scripts/operations/blendCalcAPI/manage_blendCalcAPI_publication.mjs ...` when a rapid
operator action is needed before a dedicated moderation surface is available.

## Repeated Catalog Rejections

Every transition to the moderator-owned `rejected` submission status atomically
increments `user_catalog_submission_enforcement.moderator_rejection_count`. Historical
`auto_declined` validation outcomes and other deterministic machine rejections never
increase this count. Material same-GTIN changes with complete current-package evidence
now enter correction review rather than being dismissed because their values differ.

The 51st moderator rejection suspends new public catalog submissions for six calendar
months. The user may continue saving private foods, using Ingredients, building Mixes,
and managing Saved Recipes. If another moderator rejection occurs after the suspension
expires, a new six-month suspension begins.

`user_catalog_submission_enforcement` owns current count and suspension state.
`product_submission_blocks` remains append-only suspension history. The account-review
card on `/moderation` displays the cumulative count and active suspension end date so a
reviewer can understand the account's catalog-sharing history without exposing those
details to other users.

## Catalog Review And Data Operations

`/profile/privileged-tools/catalog-review-work` is the catalog-review workspace for
moderators, administrators, and developers. It contains only evidence-backed decisions:
open material conflicts, provider changes, and possible official recall matches.
`get_catalog_review_work_summary` requires current `moderation.catalog.review`
permission and AAL2, and it returns only those bounded review queues.

The application uses `get_catalog_review_page` for progressive review reads. The
landing inbox has one row per product/UPC, with exact outstanding recall, conflict,
and provider counts rather than counts inferred from loaded decisions. The server
then reads the conflicts of products that may hold a Nutrition basis group the way
their product page does, so the row and the inbox heading count each group as one
decision. Product reads
are scoped at the database boundary, so a later product never disappears because it
was absent from a global first page. Every collection uses at most 20 rows, timestamp
and UUID cursors, and explicit shared Load more/Return to top controls.

Counts, rows, and a membership/evidence revision share a database snapshot. If that
revision changes, the browser reconciles its already-loaded depth before appending;
resolved cards leave the list, and equal-count replacements cannot silently skip work.
Refresh failures retain visible cards with a Retry action and disable stale decisions.
Each queue has its own revision, so completing a recall does not clear unchanged
conflict choices. The correction handoff reuses loaded provider pages rather than
loading a second, unbounded provider list.
The conflict workbench still finishes all current fields atomically, never a partial
page. A review supports at most 200 fields and a 2 MiB request; larger products remain
inspectable but cannot be finished through partial submissions. The older summary RPC
remains available during the additive schema rollout.

Privileged queue reads run one conservative admission pass before returning work. The
pass validates current state, removes provider rows superseded by a newer snapshot,
closes provider changes already reflected by the canonical catalog, resolves only
case/punctuation-equivalent product-name or brand conflicts, and routes a
provider-generated conflict through its single owning provider review instead of
displaying both. Every automatic resolution or routing appends an immutable
`privileged_queue_admission_decisions` receipt. Nutrition, serving, provenance,
category, package, policy, and other differences remain visible unless exact stored
evidence proves the outcome.

For Catalog review, the pass also rechecks open nutrient and serving conflicts against
each provider's latest stored record, read through the same provider mappers as a live
lookup. A conflict closes when every provider that disagreed has a record observed
after the conflict opened that now agrees with the stored value within the
product-resolution policy, or when the provider's value cannot be true for the food
(more of one nutrient than the food weighs, or more energy than pure fat holds). A
person's label value, a provider the server cannot re-read, or any remaining
disagreement keeps the conflict for a reviewer. One pass reads at most 10 products,
newest provider evidence first, and
`resolve_catalog_conflict_queue_admission` checks the evidence, product and provider
records again before it closes anything and dismisses waiting correction origins.

Profile layout owns the review-summary snapshot for its request. The tools landing
still independently requires the current role, permission and MFA, then reuses that
snapshot only for the same verified user and matching role/permission set. Missing,
mismatched or identity-verification-pending parent data uses the existing authorized
reader. An unavailable parent summary remains unavailable; it is never a zero-work
claim or an authorization cache.

The same pass rechecks legacy pending product submissions against the active catalog
with the current product-resolution policy. A semantic exact match closes as an
accepted no-op (`queue_resolution = already_available`). A legacy new-product row for
a barcode that has since entered the catalog, or an update based on a noncurrent
revision, closes through the non-punitive `auto_declined` state and directs the author
to submit any remaining difference against the current product. These system outcomes
never increment moderator rejection enforcement.

`/profile/privileged-tools/data-operations` is the operational workspace for
administrators and developers. It contains blendCalc and blendCalcAPI readiness counts, automated
monitor state and runs, source activity, dataset import/licence state, warning-policy
coverage, publication gaps, nutrient-mapping gaps, and revision-history gaps.
`get_catalog_data_operations_health` and
`get_catalog_data_operations_monitor_summary` require current
`data_operations.catalog_health.read` permission and AAL2. Moderators cannot enter this
workspace merely because they can review catalog products.

Each nutrient-mapping gap links by stable mapping UUID to the focused route above.
Rejected candidates and approved mappings are completed outcomes rather than recurring
gaps. The workspace never offers arbitrary free-text nutrient identity or an unreviewed
unit conversion. Source-controlled deterministic rules remove exact, fully evidenced
provider identities from routine review only after their exact unit path is eligible;
confidence and name similarity never do. For remaining work, nutrient search renders
the matching compatible choices and an announced result count directly. A zero-result
query preserves the current selection, explains the missing match, and can be cleared
without disabling or stranding the decision form.

The initial deterministic-rule migration checks every existing pending mapping. Each
mapping receives an immutable backfill result: an exact eligible rule records approval
and removes the mapping from routine work, while an unproven identity or incomplete
unit path records a specific skipped reason and remains available for human review.
Run totals must reconcile the complete pending snapshot; service-role runtime code may
inspect those results but cannot create rules or launch a backfill.

Each `DATASET_IMPORT_EVIDENCE_MISSING` subject links to the focused dataset-release
workflow under `/profile/privileged-tools/data-operations/datasets/[datasetKey]`.
The same exact data-repair permission and AAL2 boundary protect its read, preview, and
apply operations. Preview validates the stored release identity, UTC completion time,
64-character SHA-256, approved licence state, and bounded HTTPS evidence reference
without changing the dataset. Apply requires that current same-operator preview plus a
private note, fills only missing canonical dataset evidence, records append-only
history, and rolls back unless the owning health occurrence disappears. It never
changes the release, licence decision, active/import-enabled flags, imported records,
or public API eligibility by itself.

Both workspaces are bounded to 20 issue rows in the application and database. The
data-operations counts for publication, nutrient-mapping and revision gaps still
include every matching item beyond those rows. They do
not expose raw provider payloads, private evidence paths, user identifiers, secrets,
download URLs, or internal source-evaluation details. Shared private builders assemble
the bounded data, while each public RPC independently enforces its exact permission;
one workspace never relies on the other's permission.

Product links in both workspaces open the same bounded readiness passport through
different permission-checked routes. The passport separates shared-catalog availability
from blendCalcAPI v1 publication, identifies the current revision, summarizes source-backed
nutrition and serving coverage, and routes every open issue to its responsible work
group and supported next step. Reviewers use
`/profile/privileged-tools/catalog-review-work/products/[productId]`; administrators and
developers use `/profile/privileged-tools/data-operations/products/[productId]`.
`get_blendcalc_api_catalog_product_readiness_passport` enforces either exact AAL2 permission before
returning normalized counts and statuses. It never returns raw provider payloads,
private evidence paths, or contributor identity.

Each passport issue presents one literal next action, whether that action is available
on the current screen, and the readiness result that marks the work complete. Eligible
data-operations repairs link to their exact safety check. A zero-candidate dry run ends
that repair attempt instead of encouraging an unchanged retry. After every available
repair check returns no exact candidate, an administrator or developer records a
required private note. Publication blockers use `Finish review — keep out of public
API`; that append-only `accepted_withheld` disposition removes only the exact current
publication snapshot from actionable queues while the product stays available inside
blendCalc and withheld from blendCalcAPI v1. Revision and provenance diagnostics on an
already API-ready product are labeled as nonblocking and use `Finish evidence follow-up`;
the append-only `accepted_evidence_gap` disposition removes only that internal follow-up
without changing product data, revision history, or API availability. Any changed
product/evidence timestamp or issue set automatically reopens the matching work while
preserving earlier review history.

Administrators and developers with `data_operations.catalog_health.repair` may run a
bounded repair from the data-operations product route when the issue code explicitly
allows one. `run_catalog_health_repair` requires AAL2 and records a separate dry-run or
apply run plus every candidate, changed, skipped, unresolved, or failed item. Apply
requires a successful dry run by the same user within one hour. Current handlers only
link unchanged product fields, nutrition, or servings to an exact, redistributable
observation already stored for the same barcode, restore a missing baseline revision
from an exact approved submission or exact source observation, or rebuild change rows
from that revision's existing valid structured summary. Missing or ambiguous evidence
remains unresolved and never creates a guessed value or historical change. A terminal
accepted-withheld disposition acknowledges that exact unresolved state; it is not an
evidence approval or catalog-submission rejection.

Before data-operations work is returned, the shared admission service runs that same
dry-run/apply boundary for up to 25 oldest repairable occurrences, within a five-second
budget per request. Each check is one database round trip, and under concurrent catalog
activity one check can take a second or more, so a request repairs what fits in the
budget and leaves the remaining occurrences, still ordered oldest first, for the next
privileged request instead of stalling the page. It applies only exact candidates
already authorized by the issue-code handler and preserves the ordinary user-attributed
run/item audit. A current zero-candidate dry run suppresses repeat checks until the
occurrence evidence timestamp changes. Unrepairable or ambiguous occurrences remain in
Required work.

Revision history no longer depends on a manually supplied summary when the immutable
predecessor and successor snapshots already prove the distinction. The database stores
their exact leaf-level before/after differences with human-readable labels, backfills
reconstructable legacy gaps, and rejects identical future snapshots. The privileged
passport exposes those bounded stored change rows newest-first without returning the
complete historical food documents. If no retained predecessor can prove a change, the
operator records the existing evidence-unavailable disposition instead of guessing.

Catalog-review decisions follow the same rule. Dismissing a provider change records that
the current canonical revision remains authoritative and closes only open conflicts
whose evidence names that exact provider snapshot. An operator may separately resolve
an unlinked field conflict without a correction when reviewed evidence proves the
stored canonical value is stronger. The review card names the exact field or nutrient,
unit and reporting basis, stored value and source, and every competing observation before
offering that outcome; it withholds the shortcut when the stored value cannot be
identified. The required note, reviewer, and timestamp remain on the terminal conflict.
Linked corrections must be reviewed before either terminal shortcut can run. Accepting a correct provider
change requires completing the existing product-correction workflow and linking the
new approved catalog revision; a monitor result cannot overwrite a canonical product.
`catalog_correction_origins` applies the same origin-to-revision contract to provider
changes, open field conflicts, and confirmed food-warning reports. A real correction
submission links automatically by exact product, base revision, and overlapping changed
fields. Approval then resolves all linked origins atomically; it never fabricates a
change summary or treats an unchanged product snapshot as corrective evidence.
The Product readiness sheets expose that contract through one Correction workflow
handoff. Opening the prefilled correction changes nothing, submitting creates ordinary
pending review work, approval creates a new immutable revision, and rejection preserves
the current canonical product. A pending correction routes to Product submissions
instead of allowing a duplicate. Readiness gaps without a separate origin may use the
same form; publication readiness is recalculated from the resulting reviewed revision.
Probable recall matches can be confirmed or dismissed only by an elevated AAL2 session.
The review card explains the recorded match basis and any required package-code check.
Exact GTIN matches are visible immediately, while title-only similarity never enters the
queue. A confirmed match keeps showing until the official notice closes. A dismissed
match returns to the queue when the monitor proposes the product again after the notice
changed its product, package or code text or after the monitor's evidence for the
product changed.

`resolve_food_warning_policy_review_case` is the AAL2 browser-session boundary for
confirmed warning-rule and source-correction follow-ups. It requires an evidence note;
resolved and dismissed outcomes close the case and originating follow-up, while deferred
keeps both in the work queue with the recorded prerequisite. Source corrections also
require `data_operations.catalog_health.repair`. This decision records review state
only—it never edits a warning rule, source mapping, or product value.
`get_privileged_tool_action_summary` reports pending warning decisions separately from
open warning follow-ups and includes both in its actionable total.

Profile is the privileged navigation gateway. `/profile/privileged-tools` opens the
role-aware permitted tool list, while the following direct routes own focused right sheets:

- `/profile/privileged-tools/product-submissions`;
- `/profile/privileged-tools/food-warning-reports`;
- `/profile/privileged-tools/profile-images`;
- `/profile/privileged-tools/account-access`; and
- `/profile/privileged-tools/catalog-review-work`; and
- `/profile/privileged-tools/data-operations`.

Every direct route repeats the current role, exact database-owned permission, and AAL2
checks on the server. Legacy `/moderation` routes remain compatibility entry points by
redirecting to the Profile privileged-tools gateway; they do not render a second
combined workspace. `/profile/privileged-tools/catalog-data-health` redirects to the
new data-operations route during rollout and owns no business logic.

## Enable Future-Signup Blocking

The migration creates `public.reject_blocked_signup(event jsonb)`, and hosted Auth must
be configured to call it before a user is created. Without that hook, existing-account
bans still work, but a person could register a new account with the same email after
the original account is removed. The hosted configuration steps are in the private
moderation runbook described in
[`hosted-security.md`](hosted-security.md#private-runbooks).

## Profile Image Moderation

Profile uploads retain immutable policy-acceptance evidence and become usable without a
default moderator review. Ordinary uploads therefore do not increase the Profile images
queue count.

`profile_image_reports` stores reports against an exact current private Storage path.
Only trusted server workflows may create, read, or review those reports. The focused
moderator queue groups multiple pending reports about the same image into one action.
The image remains visible while review is pending; a report alone cannot censor an
account. Dismissing a report keeps the image. Removing it clears only the exact reported
current image, preserves the report history, and does not block the account. Replacing
an image supersedes pending reports about the old path.

User-facing report intake belongs to the future social surface that exposes another
user's profile image. The upload, storage, replacement, consent, and future reporting
contract is maintained in [`user-profiles.md`](user-profiles.md).

## IP Addresses

Do not use a permanent application-level IP ban as the primary identity block. Home and
mobile IPs rotate, VPNs bypass them, and shared networks can cause unrelated people to
be blocked. Any network-level response to active abuse is temporary, narrow and
reviewed, and the account and email block remain the durable controls. The response
steps are in the private moderation runbook described in
[`hosted-security.md`](hosted-security.md#private-runbooks).

Profile images remain private and the application does not currently run an automated
image-classification service. Before avatars become publicly visible, keep uploads
pending, scan them through a server-side moderation provider, and expose only approved
images.
