begin;

-- PostgreSQL grants EXECUTE on every new function to PUBLIC, and a per-schema default
-- privilege cannot remove that global default, so each function revokes it itself.
-- These seven never did. Trigger functions fire without an EXECUTE grant, and only the
-- service role and owner-run functions write the shared product rows whose CHECK
-- constraints call food_alcohol_disclosure_is_valid; both keep their grants.
revoke execute on function
	public.attach_catalog_correction_origins(),
	public.attach_precautionary_statements_to_revision(),
	public.resolve_catalog_correction_origins(),
	public.validate_catalog_correction_origin(),
	public.validate_food_regulatory_disclosure_profile(),
	public.compatibility_normalize_label_value(text),
	public.food_alcohol_disclosure_is_valid(jsonb)
from public, anon, authenticated;

commit;
