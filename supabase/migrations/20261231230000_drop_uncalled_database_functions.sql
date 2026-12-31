-- Drops database functions that nothing calls: not the app, Edge Functions,
-- scripts or the API, and no trigger, policy, view, cron job or other function.
-- Each was superseded by a function the app does call, or never gained a caller:
--   blendcalc_api_v1_source_is_eligible: blendcalc_api_v1_source_attribution_is_complete
--     applies the same source policy to API publication.
--   get_catalog_monitor_moderation_summary and get_moderator_data_health: wrappers kept
--     for the earlier combined moderator dashboard. The data-operations functions read
--     the same summary builders.
--   get_catalog_review_work_summary: replaced by get_catalog_review_page.
--   get_pending_profile_image_review_count: the moderator summary and the review page
--     read profile_image_reports directly.
--   get_product_api_cache_health and resolve_food_symbol_key: never called;
--     resolve_food_symbol_key_for_food and resolve_food_symbol_key_for_category resolve
--     food symbols.
-- It also drops food_image_placement_eligible_history_idx, which served only the photo
-- placement contributor check that 20261231220000 removed.

drop function public.blendcalc_api_v1_source_is_eligible(text);
drop function public.get_catalog_monitor_moderation_summary(integer);
drop function public.get_catalog_review_work_summary(integer);
drop function public.get_moderator_data_health(integer, integer);
drop function public.get_pending_profile_image_review_count();
drop function public.get_product_api_cache_health();
drop function public.resolve_food_symbol_key(text);

drop index public.food_image_placement_eligible_history_idx;
