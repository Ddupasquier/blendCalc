-- Owner-created public links to one saved recipe. Anyone with the code can read the
-- recipe's display view through the server until the owner turns the link off, which
-- deletes the row; sharing again creates a new code. The row holds no recipe content:
-- the server reads the current saved recipe, so later edits appear and deleting the
-- recipe or the account deletes the link.
create table public.shared_recipe_links (
	code text primary key check (code ~ '^[A-Za-z0-9]{10}$'),
	user_id uuid not null references auth.users(id) on delete cascade,
	recipe_id uuid not null,
	created_at timestamptz not null default now(),
	constraint shared_recipe_links_recipe_key unique (user_id, recipe_id),
	constraint shared_recipe_links_recipe_owner_fkey foreign key (recipe_id, user_id)
		references public.saved_drinks(id, user_id) on delete cascade
);

alter table public.shared_recipe_links enable row level security;
create policy own_shared_recipe_links on public.shared_recipe_links
	for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.shared_recipe_links from public, anon, authenticated;
grant select on public.shared_recipe_links to authenticated;
grant all on public.shared_recipe_links to service_role;

-- Ten characters from 62 symbols (about 59 bits). Rejection sampling keeps every
-- symbol equally likely, so codes cannot be guessed or enumerated.
create function private.generate_shared_recipe_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
	v_alphabet constant text :=
		'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	v_bytes bytea := extensions.gen_random_bytes(32);
	v_code text := '';
	v_index integer := 0;
	v_byte integer;
begin
	while length(v_code) < 10 loop
		if v_index >= length(v_bytes) then
			v_bytes := extensions.gen_random_bytes(32);
			v_index := 0;
		end if;
		v_byte := get_byte(v_bytes, v_index);
		v_index := v_index + 1;
		if v_byte < 248 then
			v_code := v_code || substr(v_alphabet, (v_byte % 62) + 1, 1);
		end if;
	end loop;
	return v_code;
end $$;

-- Returns the recipe's link code, creating it on first use. Null means the recipe is
-- not one of the caller's saved recipes.
create function public.create_shared_recipe_link(p_recipe_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
	v_user uuid := auth.uid();
	v_code text;
begin
	if v_user is null then
		raise exception 'Authentication required' using errcode = '42501';
	end if;
	if p_recipe_id is null then
		raise exception 'Invalid shared recipe' using errcode = '22023';
	end if;
	perform 1 from public.saved_drinks
		where id = p_recipe_id and user_id = v_user for key share;
	if not found then
		return null;
	end if;

	for v_attempt in 1..5 loop
		select code into v_code from public.shared_recipe_links
			where user_id = v_user and recipe_id = p_recipe_id;
		if found then
			return v_code;
		end if;
		begin
			insert into public.shared_recipe_links (code, user_id, recipe_id)
				values (private.generate_shared_recipe_code(), v_user, p_recipe_id)
				returning code into v_code;
			return v_code;
		exception when unique_violation then
			-- A concurrent first share of the same recipe, or a code collision: retry.
			null;
		end;
	end loop;
	raise exception 'Shared recipe link unavailable' using errcode = '55000';
end $$;

-- Turns the caller's link for one recipe off. False means there was no link.
create function public.delete_shared_recipe_link(p_recipe_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
	v_user uuid := auth.uid();
begin
	if v_user is null then
		raise exception 'Authentication required' using errcode = '42501';
	end if;
	if p_recipe_id is null then
		raise exception 'Invalid shared recipe' using errcode = '22023';
	end if;
	delete from public.shared_recipe_links
		where user_id = v_user and recipe_id = p_recipe_id;
	return found;
end $$;

-- The server's public read: the saved recipe document behind a code, or null when the
-- code is unknown or turned off or its owner is blocked. Only the server's service role
-- may call it; it builds the display view and never returns account fields.
create function public.read_shared_recipe(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
	select d.drink
	from public.shared_recipe_links l
	join public.saved_drinks d on d.id = l.recipe_id and d.user_id = l.user_id
	join auth.users u on u.id = l.user_id
	where l.code = p_code
		and (u.banned_until is null or u.banned_until <= now())
		and not exists (
			select 1 from public.account_moderation m
			where m.user_id = l.user_id
				and (m.status = 'banned' or (m.status = 'suspended' and m.expires_at > now()))
		);
$$;

revoke all on function private.generate_shared_recipe_code() from public, anon, authenticated;
revoke all on function public.create_shared_recipe_link(uuid),
	public.delete_shared_recipe_link(uuid), public.read_shared_recipe(text)
	from public, anon, authenticated;
grant execute on function public.create_shared_recipe_link(uuid),
	public.delete_shared_recipe_link(uuid) to authenticated;
grant execute on function public.read_shared_recipe(text) to service_role;
