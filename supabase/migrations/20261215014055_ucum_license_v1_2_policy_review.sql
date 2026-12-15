-- Record the source-policy review of UCUM License v1.2 (December 2026). The licensor's
-- release note says the version makes no substantive change to the licence; the
-- copyright notice drops its year range. The bounded reviewed unit subset stays
-- approved for canonical storage, and direct API redistribution stays blocked.
-- Existing conversion rows keep the licence named in their recorded review.

update public.product_data_sources
set
	attribution_text = 'Copyright © Regenstrief Institute, Inc. All rights reserved. Licensed under the UCUM License, Version 1.2. Provided AS IS without warranties or conditions of any kind. https://ucum.org/license',
	canonical_license_name = 'UCUM License v1.2',
	canonical_policy_reviewed_at = '2026-12-15T00:00:00Z'::timestamptz,
	provenance = coalesce(provenance, '{}'::jsonb) || jsonb_build_object(
		'licenseVersion', '1.2',
		'licenseUrl', 'https://ucum.org/license',
		'licenseReviewedAt', '2026-12-15T00:00:00Z',
		'previousLicenseVersion', '1.1'
	)
where key = 'ucum-standard';

-- Mark the exact licence text the review covered. The production catalog monitor
-- recorded this hash as its first observation of Version 1.2 on December 14, 2026.
-- Any other observed version stays open for its own review.
update public.source_policy_documents
set
	reviewed_content_sha256 = current_content_sha256,
	reviewed_at = now(),
	review_basis = 'policy_review',
	review_note = 'UCUM License v1.2 (December 2026). The licensor states it makes no substantive licence change; the copyright notice drops its year range. Storage of the bounded reviewed unit subset stays approved and API redistribution stays blocked. Attribution now cites Version 1.2.'
where source_key = 'ucum-standard'
	and document_kind = 'license'
	and url = 'https://ucum.org/license'
	and current_content_sha256 = '257f017477a262f75e4e8126d1b2122c6e06732a3ec43169c708b821c890f69e';
