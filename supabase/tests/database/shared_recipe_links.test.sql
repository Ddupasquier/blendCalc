begin;
select plan(30);

insert into auth.users (id, aud, role, email) values
	('12700000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'share-one@blendcalc.local'),
	('12700000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'share-two@blendcalc.local');
insert into public.saved_drinks (id, user_id, name, drink) values
	('12700000-0000-4000-8000-000000000003', '12700000-0000-4000-8000-000000000001', 'Shared recipe fixture',
		'{"name":"Shared recipe fixture","foods":[]}'),
	('12700000-0000-4000-8000-000000000004', '12700000-0000-4000-8000-000000000002', 'Other recipe fixture',
		'{"name":"Other recipe fixture","foods":[]}');

-- The owner creates and reuses one link per recipe.
select set_config('request.jwt.claim.sub', '12700000-0000-4000-8000-000000000001', true);
set local role authenticated;
select set_config('test.share_code',
	public.create_shared_recipe_link('12700000-0000-4000-8000-000000000003'), true);
select matches(current_setting('test.share_code'), '^[A-Za-z0-9]{10}$',
	'a new link gets a ten-character code');
select is(public.create_shared_recipe_link('12700000-0000-4000-8000-000000000003'),
	current_setting('test.share_code'), 'sharing again keeps the code');
select is((select count(*) from public.shared_recipe_links), 1::bigint,
	'the owner reads one link for the recipe');
select is(public.create_shared_recipe_link('12700000-0000-4000-8000-000000000004'), null,
	'another account''s recipe cannot be shared');
select is(public.create_shared_recipe_link('12700000-0000-4000-8000-0000000000ff'), null,
	'an unknown recipe cannot be shared');
select throws_ok($$select public.create_shared_recipe_link(null)$$, '22023', null,
	'a missing recipe is rejected');
select throws_ok(
	$$insert into public.shared_recipe_links (code, user_id, recipe_id)
		values ('AAAAAAAAAA', auth.uid(), '12700000-0000-4000-8000-000000000003')$$,
	'42501', null, 'direct inserts are denied');
select throws_ok($$update public.shared_recipe_links set code = 'BBBBBBBBBB'$$, '42501', null,
	'direct updates are denied');
select throws_ok($$delete from public.shared_recipe_links$$, '42501', null,
	'direct deletes are denied');
select throws_ok($$select public.read_shared_recipe('AAAAAAAAAA')$$, '42501', null,
	'a browser session cannot call the public read');
reset role;

-- Another account sees nothing and cannot turn the link off.
select set_config('request.jwt.claim.sub', '12700000-0000-4000-8000-000000000002', true);
set local role authenticated;
select is((select count(*) from public.shared_recipe_links), 0::bigint,
	'a second account cannot read the link');
select is(public.delete_shared_recipe_link('12700000-0000-4000-8000-000000000003'), false,
	'a second account cannot turn the link off');
reset role;

set local role anon;
select throws_ok($$select count(*) from public.shared_recipe_links$$, '42501', null,
	'anonymous table reads are denied');
reset role;
select ok(not has_function_privilege('anon', 'public.create_shared_recipe_link(uuid)', 'execute'),
	'anonymous link creation is denied');
select ok(not has_function_privilege('anon', 'public.read_shared_recipe(text)', 'execute'),
	'the public read is not an anonymous RPC');
select ok(not has_function_privilege('authenticated', 'private.generate_shared_recipe_code()', 'execute'),
	'the code generator is not a browser RPC');

-- The server's service role reads the current recipe through the code.
set local role service_role;
select is(public.read_shared_recipe(current_setting('test.share_code'))->>'name',
	'Shared recipe fixture', 'the server reads the shared recipe by code');
select is(public.read_shared_recipe('ZZZZZZZZZZ'), null, 'an unknown code reads nothing');
reset role;
update public.saved_drinks set drink = '{"name":"Renamed fixture","foods":[]}'
	where id = '12700000-0000-4000-8000-000000000003';
set local role service_role;
select is(public.read_shared_recipe(current_setting('test.share_code'))->>'name',
	'Renamed fixture', 'the link serves the recipe as it is saved now');
reset role;

-- A blocked owner's links stop resolving; an expired suspension does not block.
update auth.users set banned_until = now() + interval '1 day'
	where id = '12700000-0000-4000-8000-000000000001';
set local role service_role;
select is(public.read_shared_recipe(current_setting('test.share_code')), null,
	'a banned owner''s link reads nothing');
reset role;
update auth.users set banned_until = null where id = '12700000-0000-4000-8000-000000000001';
insert into public.account_moderation (user_id, status, expires_at)
	values ('12700000-0000-4000-8000-000000000001', 'suspended', now() + interval '1 day');
set local role service_role;
select is(public.read_shared_recipe(current_setting('test.share_code')), null,
	'a suspended owner''s link reads nothing');
reset role;
update public.account_moderation set expires_at = now() - interval '1 minute'
	where user_id = '12700000-0000-4000-8000-000000000001';
set local role service_role;
select isnt(public.read_shared_recipe(current_setting('test.share_code')), null,
	'an expired suspension no longer hides the link');
reset role;

select throws_ok(
	$$insert into public.shared_recipe_links (code, user_id, recipe_id)
		values ('short', '12700000-0000-4000-8000-000000000001', '12700000-0000-4000-8000-000000000003')$$,
	'23514', null, 'codes keep the ten-character format');
select throws_ok(
	$$insert into public.shared_recipe_links (code, user_id, recipe_id)
		values ('BBBBBBBBBB', '12700000-0000-4000-8000-000000000002', '12700000-0000-4000-8000-000000000003')$$,
	'23503', null, 'a link must belong to the recipe owner');
select is((select count(distinct private.generate_shared_recipe_code()) from generate_series(1, 200)),
	200::bigint, 'generated codes do not repeat');

-- Turning the link off deletes it; sharing again creates a new code.
select set_config('request.jwt.claim.sub', '12700000-0000-4000-8000-000000000001', true);
set local role authenticated;
select is(public.delete_shared_recipe_link('12700000-0000-4000-8000-000000000003'), true,
	'the owner turns the link off');
select is((select count(*) from public.shared_recipe_links), 0::bigint,
	'turning a link off deletes it');
select isnt(public.create_shared_recipe_link('12700000-0000-4000-8000-000000000003'),
	current_setting('test.share_code'), 'sharing again creates a new code');
reset role;

delete from public.saved_drinks where id = '12700000-0000-4000-8000-000000000003';
select is((select count(*) from public.shared_recipe_links
	where user_id = '12700000-0000-4000-8000-000000000001'), 0::bigint,
	'deleting the recipe deletes its link');

select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select throws_ok($$select public.create_shared_recipe_link('12700000-0000-4000-8000-000000000004')$$,
	'42501', null, 'a missing database identity fails closed');
reset role;

select * from finish();
rollback;
