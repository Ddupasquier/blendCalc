begin;
select plan(26);

select has_table('public', 'guest_product_actors', 'guest product actors are explicit, independent of Auth accounts');
select ok(not has_table_privilege('anon', 'public.guest_product_actors', 'select,insert,update'), 'anonymous database clients cannot inspect or change guest actors');
select ok(not has_table_privilege('authenticated', 'public.guest_product_actors', 'select,insert,update'), 'account database clients cannot inspect or change guest actors');
select ok(has_table_privilege('service_role', 'public.guest_product_actors', 'select,insert,update'), 'trusted server can maintain guest actor metadata');
select ok(not has_function_privilege('anon', 'public.claim_guest_barcode_trial(uuid,uuid)', 'execute') and not has_function_privilege('authenticated', 'public.claim_guest_barcode_trial(uuid,uuid)', 'execute'), 'browser roles cannot claim a trial directly');
select ok(has_function_privilege('service_role', 'public.claim_guest_barcode_trial(uuid,uuid)', 'execute') and has_function_privilege('service_role', 'public.finish_guest_barcode_trial(uuid,uuid,boolean)', 'execute'), 'trusted server owns trial claims and completion');

insert into public.guest_product_actors(id) values
 ('14600000-0000-4000-8000-000000000001'), ('14600000-0000-4000-8000-000000000002');
select is(public.claim_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000011'), 'claimed', 'first request atomically claims the unused trial');
select is(public.claim_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000012'), 'busy', 'concurrent request cannot enter the same browser trial');
select is(public.finish_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000012',true), false, 'another claim cannot spend the active request allowance');
select is(public.finish_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000011',false), true, 'not-found or failed lookup releases its own claim');
select is(public.claim_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000012'), 'claimed', 'failed lookup leaves the trial usable');
select is(public.finish_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000012',true), true, 'successful lookup consumes its own allowance');
select is(public.claim_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000013'), 'used', 'a consumed browser allowance cannot be reclaimed');
select is(public.finish_guest_barcode_trial('14600000-0000-4000-8000-000000000001','14600000-0000-4000-8000-000000000012',false), false, 'releasing an old claim cannot restore a consumed trial');

do $$ begin perform public.claim_guest_barcode_trial('14600000-0000-4000-8000-000000000002','14600000-0000-4000-8000-000000000021'); end $$;
update public.guest_product_actors set barcode_trial_claim_expires_at=now()-interval '1 second' where id='14600000-0000-4000-8000-000000000002';
select is(public.claim_guest_barcode_trial('14600000-0000-4000-8000-000000000002','14600000-0000-4000-8000-000000000022'), 'claimed', 'abandoned request lease expires without consuming the trial');
select is(public.finish_guest_barcode_trial('14600000-0000-4000-8000-000000000002','14600000-0000-4000-8000-000000000021',true), false, 'a stale request cannot finish a replacement claim');
select is((select barcode_trial_used_at from public.guest_product_actors where id='14600000-0000-4000-8000-000000000002'), null::timestamptz, 'stale completion leaves the replacement allowance unspent');

insert into public.shared_product_submissions(id,guest_actor_id,barcode,product_name,food,consent_to_share)
values ('14600000-0000-4000-8000-000000000101','14600000-0000-4000-8000-000000000001','91460000000101','Guest contribution','{"fdcId":-146101,"description":"Guest contribution","foodNutrients":[]}',true);
select is((select count(*)::integer from public.shared_product_submissions where id='14600000-0000-4000-8000-000000000101' and submitted_by is null),1,'a consented guest contribution enters the existing review queue without a private food or fake account');
select throws_ok($$insert into public.shared_product_submissions(barcode,product_name,food,consent_to_share) values ('91460000000102','Missing actor','{"foodNutrients":[]}',true)$$,'23514',null,'contributions cannot omit their actor');
insert into auth.users(id,aud,role,email) values ('14600000-0000-4000-8000-000000000201','authenticated','authenticated','guest-boundary-account@blendcalc.local');
select throws_ok($$insert into public.shared_product_submissions(submitted_by,guest_actor_id,barcode,product_name,food,consent_to_share) values ('14600000-0000-4000-8000-000000000201','14600000-0000-4000-8000-000000000001','91460000000103','Ambiguous actor','{"foodNutrients":[]}',true)$$,'23514',null,'contributions cannot claim both account and guest ownership');
select throws_ok($$update public.shared_product_submissions set guest_actor_id='14600000-0000-4000-8000-000000000002' where id='14600000-0000-4000-8000-000000000101'$$,'P0001','Guest contribution origin is immutable','review history cannot be reassigned to a different guest');

insert into public.shared_product_submissions(guest_actor_id,barcode,product_name,food,consent_to_share)
select '14600000-0000-4000-8000-000000000001','9146'||lpad(n::text,10,'0'),'Guest rejection fixture '||n,jsonb_build_object('fdcId',-n,'description','Guest rejection fixture '||n,'foodNutrients',jsonb_build_array()),true from generate_series(1,51)n;
with first_fifty as (select id from public.shared_product_submissions where guest_actor_id='14600000-0000-4000-8000-000000000001' and product_name like 'Guest rejection fixture %' order by barcode limit 50)
update public.shared_product_submissions s set status='rejected',reviewed_at=now(),review_note='Deterministic guest moderation fixture' from first_fifty where s.id=first_fifty.id;
select is((select moderator_rejection_count from public.guest_product_actors where id='14600000-0000-4000-8000-000000000001'),50,'guest moderator rejections retain the existing fifty-rejection boundary');
select is((select sharing_suspended_until from public.guest_product_actors where id='14600000-0000-4000-8000-000000000001'),null::timestamptz,'fifty guest moderator rejections do not suspend sharing');
update public.shared_product_submissions set status='rejected',reviewed_at=now(),review_note='Guest threshold fixture' where guest_actor_id='14600000-0000-4000-8000-000000000001' and product_name='Guest rejection fixture 51';
select is((select moderator_rejection_count from public.guest_product_actors where id='14600000-0000-4000-8000-000000000001'),51,'the fifty-first guest rejection is counted');
select ok((select sharing_suspended_until>now()+interval '5 months' and sharing_suspended_until<=now()+interval '6 months 1 minute' from public.guest_product_actors where id='14600000-0000-4000-8000-000000000001'),'guest sharing suspension lasts six calendar months');
select is((select count(*)::integer from auth.users where id='14600000-0000-4000-8000-000000000001'),0,'guest contribution processing never creates an Auth account');
select * from finish();
rollback;
