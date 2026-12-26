begin;

-- The evidence number helper from 20261226200000 was labeled immutable, but the
-- to_jsonb call it makes is only stable. It runs only inside
-- resolve_catalog_conflict_queue_admission, never in an index, generated column or
-- default, so the relabel changes no stored value and no result.
alter function private.jsonb_with_double_numbers(jsonb) stable;

commit;
