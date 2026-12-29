-- Recall matches follow the catalog.
--
-- A recall match was written only when the monitor recorded the recall. A product that
-- joined the shared catalog afterwards never got one, so catalog reads that look up
-- notices by product showed none and the people holding it got no notification. A
-- person who put an already matched product on a list got no notification either. Until
-- the monitor stopped writing unchanged records again, a recall was matched again every
-- hour for about its first two days, which hid most of this.
--
-- A product is now matched against active recalls when it becomes active or its barcode
-- changes, a person is notified when their list item is linked to a product with a
-- visible match, and one pass at the end brings current products and list items in line.

create function private.match_shared_product_food_safety_alerts(p_shared_product_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
	-- An exact match holds only while its recall is active, its product is active and
	-- the recall lists the product's barcode.
	update public.official_food_safety_alert_matches match
	set status = 'superseded'
	where match.shared_product_id = p_shared_product_id
		and match.match_type = 'exact_gtin'
		and match.status = 'active'
		and not exists (
			select 1
			from public.official_food_safety_alerts alert
			join public.shared_products product
				on product.id = match.shared_product_id
			join public.official_food_safety_alert_identifiers identifier
				on identifier.alert_id = alert.id
			where alert.id = match.alert_id
				and alert.is_active
				and product.status = 'active'
				and identifier.identifier_type in ('gtin', 'upc')
				and lpad(identifier.normalized_value, 14, '0') = lpad(product.barcode, 14, '0')
		);

	-- The same pairing, evidence and package check that record_official_food_safety_alert
	-- writes for the products present when a recall is recorded. Barcode evidence
	-- replaces a probable match there too.
	insert into public.official_food_safety_alert_matches (
		alert_id,
		shared_product_id,
		match_type,
		status,
		requires_package_check,
		match_evidence
	)
	select distinct on (alert.id)
		alert.id,
		product.id,
		'exact_gtin',
		'active',
		alert.code_information is not null or alert.package_description is not null,
		jsonb_build_object(
			'providerKey', alert.provider_key,
			'matchedIdentifier', identifier.normalized_value,
			'matchBasis', 'exact_gtin'
		)
	from public.shared_products product
	join public.official_food_safety_alert_identifiers identifier
		on identifier.identifier_type in ('gtin', 'upc')
		and lpad(identifier.normalized_value, 14, '0') = lpad(product.barcode, 14, '0')
	join public.official_food_safety_alerts alert
		on alert.id = identifier.alert_id
		and alert.is_active
	where product.id = p_shared_product_id
		and product.status = 'active'
	order by alert.id, identifier.normalized_value
	on conflict (alert_id, shared_product_id) do update set
		match_type = 'exact_gtin',
		status = 'active',
		requires_package_check = excluded.requires_package_check,
		match_evidence = excluded.match_evidence,
		detected_at = case
			when public.official_food_safety_alert_matches.match_type = 'exact_gtin'
				and public.official_food_safety_alert_matches.status = 'active'
				then public.official_food_safety_alert_matches.detected_at
			else now()
		end,
		reviewed_by = null,
		reviewed_at = null,
		review_note = null
	where public.official_food_safety_alert_matches.match_type <> 'exact_gtin'
		or public.official_food_safety_alert_matches.status <> 'active'
		or public.official_food_safety_alert_matches.requires_package_check
			is distinct from excluded.requires_package_check
		or public.official_food_safety_alert_matches.match_evidence
			is distinct from excluded.match_evidence;
end;
$$;

revoke all on function private.match_shared_product_food_safety_alerts(uuid)
	from public, anon, authenticated, service_role;

comment on function private.match_shared_product_food_safety_alerts(uuid) is
	'Matches one shared product against active official food safety alerts by exact barcode: activates the match for each alert that lists the product''s barcode and supersedes exact matches that no longer hold. Probable matches are left alone unless the product''s own barcode is listed.';

create function private.match_changed_shared_product_food_safety_alerts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if tg_op = 'UPDATE'
		and new.status is not distinct from old.status
		and new.barcode is not distinct from old.barcode then
		return new;
	end if;

	perform private.match_shared_product_food_safety_alerts(new.id);
	return new;
end;
$$;

revoke all on function private.match_changed_shared_product_food_safety_alerts()
	from public, anon, authenticated, service_role;

comment on function private.match_changed_shared_product_food_safety_alerts() is
	'Matches a shared product against active official food safety alerts when it is added, when its status changes and when its barcode changes, so a product stored after a recall is matched like one stored before it.';

create trigger match_changed_shared_product_food_safety_alerts
	after insert or update of status, barcode
	on public.shared_products
	for each row
	execute function private.match_changed_shared_product_food_safety_alerts();

create function private.enqueue_product_safety_alert_notifications_for_user(
	p_shared_product_id uuid,
	p_user_id uuid
)
returns void
language sql
set search_path = ''
as $$
	insert into public.product_safety_alert_notifications (
		user_id,
		alert_match_id,
		channel
	)
	select
		p_user_id,
		match.id,
		'in_app'
	from public.official_food_safety_alert_matches match
	join public.official_food_safety_alerts alert
		on alert.id = match.alert_id
		and alert.is_active
	where match.shared_product_id = p_shared_product_id
		and match.status in ('active', 'confirmed')
	on conflict (user_id, alert_match_id, channel) do nothing;
$$;

revoke all on function private.enqueue_product_safety_alert_notifications_for_user(uuid, uuid)
	from public, anon, authenticated, service_role;

comment on function private.enqueue_product_safety_alert_notifications_for_user(uuid, uuid) is
	'Queues one in-app notification for one person for each visible match of a shared product with an active official food safety alert. A notification that already exists, read or not, is never repeated.';

-- resolve_user_food_list_catalog_state links a list item to its catalog product in a
-- before trigger, so the link is not in the statement's own column list and a trigger
-- limited to that column would never see it.
create function private.enqueue_linked_product_safety_alert_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
	if new.shared_product_id is null
		or (tg_op = 'UPDATE' and new.shared_product_id is not distinct from old.shared_product_id) then
		return new;
	end if;

	perform private.enqueue_product_safety_alert_notifications_for_user(
		new.shared_product_id,
		new.user_id
	);
	return new;
end;
$$;

revoke all on function private.enqueue_linked_product_safety_alert_notifications()
	from public, anon, authenticated, service_role;

comment on function private.enqueue_linked_product_safety_alert_notifications() is
	'Queues recall notifications for a person when their list item is first linked to a shared product, or linked to a different one. enqueue_product_safety_alert_notifications covers the other order, a match that becomes visible for a product people already hold.';

create trigger enqueue_linked_product_safety_alert_notifications
	after insert or update
	on public.user_food_list_items
	for each row
	execute function private.enqueue_linked_product_safety_alert_notifications();

-- Current products and list items follow the same rules.
select private.match_shared_product_food_safety_alerts(product.id)
from public.shared_products product;

select private.enqueue_product_safety_alert_notifications_for_user(
	holder.shared_product_id,
	holder.user_id
)
from (
	select distinct item.shared_product_id, item.user_id
	from public.user_food_list_items item
	where item.shared_product_id is not null
) holder;
