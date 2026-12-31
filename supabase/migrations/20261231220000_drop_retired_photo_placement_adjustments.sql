-- Drop the retired personal photo adjustments and photo placement suggestions.
-- The app stopped offering both on December 29, 2026 and no longer reads the pending
-- suggestion count. Moderators still save a photo's placement through
-- publish_food_image_placement, and server placement still guards its writes with
-- placement_revision, so both stay, without the community lock and drift anchor.
-- Automatic placement already skips a moderator's photo through crop_source and
-- approved_at, so the lock protected nothing the approval does not.

-- The moderator summary stops counting the retired suggestion queue. Each edit applies
-- to the current definition and fails unless its target appears exactly once.
do $$
declare
	v_definition text := pg_get_functiondef(
		'public.get_privileged_tool_action_summary()'::regprocedure
	);
	v_edit record;
begin
	for v_edit in
		select edit.step, edit.target, edit.replacement
		from (values
			(1, E'\tv_pending_image_placement_reviews bigint := 0;\n', ''),
			(
				2,
				E'\t\tselect count(distinct suggestion.image_id) into v_pending_image_placement_reviews\n'
				|| E'\t\tfrom public.food_image_placement_suggestions suggestion\n'
				|| E'\t\tjoin public.food_image_assets image on image.id=suggestion.image_id\n'
				|| E'\t\t\tand image.status=''active'' and image.placement_revision=suggestion.base_revision\n'
				|| E'\t\twhere suggestion.status=''pending'';\n\n',
				''
			),
			(3, E'\n\t\t+ v_pending_image_placement_reviews;', ';'),
			(4, E'\t\t''pendingImagePlacementReviews'', v_pending_image_placement_reviews,\n', '')
		) as edit(step, target, replacement)
		order by edit.step
	loop
		if (length(v_definition) - length(replace(v_definition, v_edit.target, '')))
			/ length(v_edit.target) <> 1 then
			raise exception 'Expected exactly one match for privileged summary edit %.', v_edit.step;
		end if;
		v_definition := replace(v_definition, v_edit.target, v_edit.replacement);
	end loop;
	if v_definition like '%image_placement%' then
		raise exception 'The privileged summary still reads photo placement suggestions.';
	end if;
	execute v_definition;
end;
$$;

-- Account deletion stops clearing the dropped tables. Its returned summary never
-- counted them, so the result keeps its shape.
do $$
declare
	v_definition text := pg_get_functiondef(
		'public.delete_current_user_account_data()'::regprocedure
	);
	v_target text;
begin
	foreach v_target in array array[
		E'\tdelete from public.food_image_placement_preferences where user_id = v_user;\n',
		E'\tdelete from public.food_image_placement_suggestions where user_id = v_user;\n',
		E'\tupdate public.food_image_placement_history set actor_id = null where actor_id = v_user;\n',
		E'\tupdate public.food_image_placement_suggestions set reviewed_by = null where reviewed_by = v_user;\n',
		E'\tupdate public.food_image_placement_contributors set reviewed_by = null where reviewed_by = v_user;\n',
		E'\tupdate public.food_image_placement_policy set updated_by = null where updated_by = v_user;\n'
	]
	loop
		if (length(v_definition) - length(replace(v_definition, v_target, '')))
			/ length(v_target) <> 1 then
			raise exception 'Expected exactly one account deletion statement: %', v_target;
		end if;
		v_definition := replace(v_definition, v_target, '');
	end loop;
	if v_definition like '%food_image_placement%' then
		raise exception 'Account deletion still touches the photo placement tables.';
	end if;
	execute v_definition;
end;
$$;

-- The moderator save path keeps its checks and stops setting the lock and anchor.
create or replace function public.publish_food_image_placement(
	p_image_id uuid,
	p_image_url text,
	p_revision bigint,
	p_placement jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
	u uuid := private.assert_food_image_placement_moderator();
	a public.food_image_assets;
	v jsonb;
	method text;
	suggestion_version text;
	v_confidence numeric;
begin
	v := private.normalize_food_image_placement(p_placement);
	method := coalesce(p_placement->>'placementMethod', 'manual');
	if method not in ('default', 'manual', 'automatic-ocr', 'smart-ocr', 'smart-ocr-adjusted') then
		raise exception 'Invalid image placement' using errcode = '22023';
	end if;
	if method in ('automatic-ocr', 'smart-ocr', 'smart-ocr-adjusted') then
		suggestion_version := btrim(p_placement->>'suggestionVersion');
		if coalesce(length(suggestion_version), 0) not between 1 and 200
			or jsonb_typeof(p_placement->'suggestionConfidence') is distinct from 'number' then
			raise exception 'Invalid image placement' using errcode = '22023';
		end if;
		v_confidence := (p_placement->>'suggestionConfidence')::numeric;
		if v_confidence not between 0 and 100 then
			raise exception 'Invalid image placement' using errcode = '22023';
		end if;
	end if;
	select * into a from public.food_image_assets where id = p_image_id and status = 'active' for update;
	if not found then
		raise exception 'Image not found' using errcode = 'P0002';
	end if;
	if p_revision is distinct from a.placement_revision or p_image_url is distinct from a.image_url then
		raise exception 'Image changed; refresh before reviewing' using errcode = '40001';
	end if;
	update public.food_image_assets set
		crop_x = (v->>'cropX')::numeric,
		crop_y = (v->>'cropY')::numeric,
		crop_zoom = (v->>'cropZoom')::numeric,
		rotation_degrees = (v->>'rotationDegrees')::integer,
		fit_mode = v->>'fitMode',
		placement_version = 2,
		placement_method = method,
		crop_source = 'moderator',
		approved_by = u,
		approved_at = now(),
		placement_suggestion_version = suggestion_version,
		placement_suggestion_confidence = v_confidence,
		placement_suggestion_accepted_at = case when suggestion_version is not null then now() end
	where id = a.id;
end;
$$;

-- The trigger keeps the revision bump that server placement writes against and stops
-- writing history and invalidating suggestions. It touches no other table any more,
-- so it runs with the caller's rights.
create or replace function private.record_food_image_placement_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
	if row(new.crop_x, new.crop_y, new.crop_zoom, new.rotation_degrees, new.fit_mode,
		new.placement_version, new.image_url, new.thumbnail_url, new.storage_path, new.status,
		new.crop_source, new.placement_method, new.approved_at)
		is distinct from row(old.crop_x, old.crop_y, old.crop_zoom, old.rotation_degrees, old.fit_mode,
		old.placement_version, old.image_url, old.thumbnail_url, old.storage_path, old.status,
		old.crop_source, old.placement_method, old.approved_at) then
		new.placement_revision := old.placement_revision + 1;
	else
		new.placement_revision := old.placement_revision;
	end if;
	return new;
end;
$$;

-- No cascade: an unexpected dependency fails the migration instead of dropping it.
drop function public.save_food_image_placement(uuid, text, text, jsonb, bigint);
drop function public.read_food_image_placement_preferences(uuid[]);
drop function public.get_food_image_placement_workspace(uuid);
drop function public.review_food_image_placement(text, uuid, bigint, uuid, uuid, boolean, text);
drop function private.food_image_placement_contributor_eligible(uuid);
drop function private.food_image_placement_value(public.food_image_assets);

drop table public.food_image_placement_preferences;
drop table public.food_image_placement_suggestions;
drop table public.food_image_placement_history;
drop table public.food_image_placement_contributors;
drop table public.food_image_placement_policy;

alter table public.food_image_assets
	drop column community_placement_locked,
	drop column community_placement_anchor;
