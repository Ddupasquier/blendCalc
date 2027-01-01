-- The reviewed product match policy now lives in application code
-- (REVIEWED_PRODUCT_RESOLUTION_POLICY in src/lib/utils/products/productResolutionPolicy.ts).
-- The five product_resolution_* tables held the same version 1 values, which no
-- function, view, route or script reads any longer. The application release that
-- stopped reading them shipped before this migration.
--
-- Provider expiry periods stay in product_source_field_coverage_policies, and lookup
-- rows keep their composite reference to it. That table, the lookup rows and the
-- nutrition completeness profiles keep the policy key as plain text.

-- The inert export role owns the export views. Assume it only to drop the five views,
-- with the same temporary membership boundary as the export migrations. Dropping the
-- tables then removes their export-owner policies and column grants.
grant rehearsal_export_owner to postgres with inherit false, set true;
set local role rehearsal_export_owner;

drop view rehearsal_export."product_resolution_difference_thresholds_v1";
drop view rehearsal_export."product_resolution_ignored_terms_v1";
drop view rehearsal_export."product_resolution_policy_versions_v1";
drop view rehearsal_export."product_resolution_rank_values_v1";
drop view rehearsal_export."product_resolution_scoring_weights_v1";

reset role;
revoke rehearsal_export_owner from postgres;

alter table public.nutrition_completeness_profiles
	drop constraint nutrition_completeness_profiles_assessment_policy_key_fkey;
alter table public.product_source_field_coverage
	drop constraint product_source_field_coverage_policy_key_fkey;
alter table public.product_source_field_coverage_policies
	drop constraint product_source_field_coverage_policies_policy_key_fkey;

-- The four value tables reference the version table, so they go first.
drop table public.product_resolution_difference_thresholds;
drop table public.product_resolution_ignored_terms;
drop table public.product_resolution_rank_values;
drop table public.product_resolution_scoring_weights;
drop table public.product_resolution_policy_versions;
