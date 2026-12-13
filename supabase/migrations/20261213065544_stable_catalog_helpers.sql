begin;

-- These SQL helpers were labeled immutable, but to_jsonb, jsonb_build_object, jsonb_agg
-- and concat are only stable, so an immutable label let the planner fold calls whose
-- results can depend on session settings. No index, generated column or default uses
-- them, so the relabel changes no stored value.
alter function public.catalog_health_field_value(jsonb, text, text, text) stable;
alter function private.catalog_revision_snapshot_change_summary(jsonb, jsonb) stable;
alter function private.catalog_revision_field_label(text) stable;

commit;
