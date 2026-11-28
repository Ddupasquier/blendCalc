-- Extend the maintained restricted export graph without changing frozen native baselines.
-- Existing views are owned by the inert export role. Assume it only for DDL, using
-- the same temporary membership/schema-create boundary as the original migration.

grant select (guest_actor_id) on table public.shared_product_submissions to rehearsal_export_owner;
grant select (guest_actor_id) on table public.catalog_intake_requests to rehearsal_export_owner;
grant select (id, created_at, barcode_trial_used_at, barcode_trial_claim_token,
	barcode_trial_claim_expires_at, moderator_rejection_count, sharing_suspended_until)
	on table public.guest_product_actors to rehearsal_export_owner;
create policy rehearsal_export_owner_read on public.guest_product_actors
	for select to rehearsal_export_owner using (true);

grant rehearsal_export_owner to postgres with inherit false, set true;
grant create on schema rehearsal_export to rehearsal_export_owner;
set local role rehearsal_export_owner;

create or replace view rehearsal_export."shared_product_submissions_v1"
	with (security_barrier = true, security_invoker = false)
as
	select
		"id",
	"submitted_by",
	"barcode",
	"product_name",
	"brand_owner",
	"food",
	"consent_to_share",
	"status",
	"verification_status",
	"matched_source",
	"matched_reference",
	"validation_report",
	"reviewed_by",
	"reviewed_at",
	"review_note",
	"created_at",
	"updated_at",
	"evidence_paths",
	"evidence_complete",
	"category_option_id",
	"submission_kind",
	"target_shared_product_id",
	"base_revision_id",
	"change_summary",
	"label_observed_at",
	"submission_intent",
	"queue_resolution",
	"guest_actor_id"
	from public."shared_product_submissions";

create or replace view rehearsal_export."catalog_intake_requests_v1"
	with (security_barrier = true, security_invoker = false)
as
	select
		"id",
	"actor_user_id",
	"idempotency_key",
	"request_fingerprint",
	"status",
	"response_status",
	"response_body",
	"created_at",
	"completed_at",
	"updated_at",
	"guest_actor_id"
	from public."catalog_intake_requests";

create view rehearsal_export.guest_product_actors_v1
	with (security_barrier = true, security_invoker = false)
as select id, created_at, barcode_trial_used_at, barcode_trial_claim_token,
	barcode_trial_claim_expires_at, moderator_rejection_count, sharing_suspended_until
	from public.guest_product_actors;
revoke all on rehearsal_export.guest_product_actors_v1 from public;
grant select on rehearsal_export.guest_product_actors_v1 to rehearsal_export_reader;

reset role;
revoke create on schema rehearsal_export from rehearsal_export_owner;
revoke rehearsal_export_owner from postgres;
