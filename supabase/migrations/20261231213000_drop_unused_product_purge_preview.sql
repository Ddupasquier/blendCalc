-- Drop the unused signed-in product purge preview.
-- The product page's delete dialog calls purge_catalog_product_by_barcode alone, and the
-- maintained operations script previews through the service-only
-- service_preview_catalog_product_purge. Nothing calls preview_catalog_product_purge any
-- more, so it stops being a signed-in function that has to be secured and documented.
-- The private helpers it called stay: the purge and the service preview use them.
drop function public.preview_catalog_product_purge(text);
