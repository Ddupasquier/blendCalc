-- What a nightly read found printed on the package photos Open Food Facts keeps for
-- products people have looked up: the front, the nutrition label and the ingredient
-- list. A reading is evidence only. A scan offers it for empty fields, for the person
-- to check, and a disagreement with a catalog product goes to the moderators; nothing
-- here changes a person's product or the shared catalog.
create table public.package_photo_readings (
	barcode text not null check (barcode ~ '^[0-9]{14}$'),
	photo_role text not null
		check (photo_role in ('front', 'nutrition', 'ingredient')),
	image_url text not null
		check (image_url ~ '^https://[a-z0-9.-]+/[^[:space:]]*$' and length(image_url) <= 2048),
	reader_version text not null
		check (reader_version ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(reader_version) <= 64),
	status text not null check (status in ('read', 'unreadable')),
	facts jsonb not null default '{}'::jsonb
		check (jsonb_typeof(facts) = 'object' and pg_column_size(facts) <= 32768),
	read_at timestamptz not null default now(),
	primary key (barcode, photo_role),
	check (status = 'read' or facts = '{}'::jsonb)
);

comment on table public.package_photo_readings is
	'The latest reading of each Open Food Facts package photo of a looked-up product. Evidence only: people confirm values before they are saved, and moderators review disagreements.';

alter table public.package_photo_readings enable row level security;
alter table public.package_photo_readings force row level security;

revoke all on table public.package_photo_readings
	from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.package_photo_readings
	to service_role;

insert into public.product_data_sources (
	key,
	display_name,
	source_type,
	homepage_url,
	terms_url,
	attribution_text,
	enabled,
	canonical_storage_allowed,
	api_redistribution_allowed,
	provenance
)
values (
	'package-photo-reading',
	'Package photo reading',
	'internal_catalog',
	'https://world.openfoodfacts.org/',
	'https://world.openfoodfacts.org/terms-of-use',
	'Read from package photos kept by Open Food Facts (CC BY-SA). Values a person confirms remain user-label data.',
	true,
	false,
	false,
	jsonb_build_object(
		'processing_kind', 'hosted_model_reading',
		'photo_source', 'open-food-facts',
		'requires_user_confirmation', true,
		'output_source_key', 'user-label'
	)
)
on conflict (key) do update
set
	display_name = excluded.display_name,
	source_type = excluded.source_type,
	homepage_url = excluded.homepage_url,
	terms_url = excluded.terms_url,
	attribution_text = excluded.attribution_text,
	enabled = excluded.enabled,
	canonical_storage_allowed = excluded.canonical_storage_allowed,
	api_redistribution_allowed = excluded.api_redistribution_allowed,
	provenance = excluded.provenance;
