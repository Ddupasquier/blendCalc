-- Each food table copies its food JSON into child rows through four triggers, which
-- run in name order: nutrients, servings, native measurements (zz_), then qualitative
-- statements (zz_). On four tables the nutrient and serving copies also fire on
-- provenance or status columns that the other two ignore. An update naming only
-- those columns rewrote the nutrient rows, which deleted the per-100-gram values the
-- native-measurement copy derives, and left qualitative statements on the old
-- source. No production row is affected today.
--
-- Give every copy trigger on a table the same columns as its nutrient copy, so the
-- four always run together in the same order. Trigger names, functions and order
-- are unchanged.

create or replace trigger sync_shared_product_servings
	after insert or update of food, source, source_reference, confidence, canonical_provenance
	on public.shared_products
	for each row execute function public.sync_food_servings_from_parent();

create or replace trigger zz_sync_shared_product_native_measurements
	after insert or update of food, source, source_reference, confidence, canonical_provenance
	on public.shared_products
	for each row execute function public.sync_native_food_measurements_from_parent();

create or replace trigger zz_sync_shared_product_qualitative_nutrients
	after insert or update of food, source, source_reference, confidence, canonical_provenance
	on public.shared_products
	for each row execute function public.sync_food_nutrient_qualitative_evidence_from_parent();

create or replace trigger zz_sync_shared_product_submission_native_measurements
	after insert or update of food, matched_source, matched_reference, verification_status
	on public.shared_product_submissions
	for each row execute function public.sync_native_food_measurements_from_parent();

create or replace trigger zz_sync_shared_product_submission_qualitative_nutrients
	after insert or update of food, matched_source, matched_reference, verification_status
	on public.shared_product_submissions
	for each row execute function public.sync_food_nutrient_qualitative_evidence_from_parent();

create or replace trigger zz_sync_shared_product_revision_native_measurements
	after insert or update of food, source, source_reference
	on public.shared_product_revisions
	for each row execute function public.sync_native_food_measurements_from_parent();

create or replace trigger zz_sync_shared_product_revision_qualitative_nutrients
	after insert or update of food, source, source_reference
	on public.shared_product_revisions
	for each row execute function public.sync_food_nutrient_qualitative_evidence_from_parent();

create or replace trigger zz_sync_shared_product_observation_native_measurements
	after insert or update of normalized_food, source, source_reference
	on public.shared_product_observations
	for each row execute function public.sync_native_food_measurements_from_parent();

create or replace trigger zz_sync_shared_product_observation_qualitative_nutrients
	after insert or update of normalized_food, source, source_reference
	on public.shared_product_observations
	for each row execute function public.sync_food_nutrient_qualitative_evidence_from_parent();
