begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(39);

create function pg_temp.uid(n integer) returns uuid language sql immutable as $$
  select ('13000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
$$;
create function pg_temp.image(n integer) returns uuid language sql immutable as $$
  select ('13010000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
$$;
create function pg_temp.actor(n integer, aal text default 'aal1', app_role text default 'user')
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.uid(n),'role','authenticated','aal',aal,'app_role',app_role)::text,true);
end;
$$;

insert into auth.users(id,aud,role,email,email_confirmed_at,created_at)
select pg_temp.uid(n),'authenticated','authenticated','placement-'||n||'@blendcalc.local',now(),now()
from (values (1),(99)) as account(n);
insert into public.app_role_permissions(role,permission) values('moderator','moderation.catalog.review') on conflict do nothing;
insert into public.app_role_assignments(user_id,role) values(pg_temp.uid(99),'moderator');
insert into public.food_image_assets(id,source,source_reference,image_role,image_url,license_name,
  crop_x,crop_y,crop_zoom,rotation_degrees,fit_mode,placement_version,placement_method,crop_source,
  placement_suggestion_version,placement_suggestion_confidence)
select pg_temp.image(n),'open-food-facts','placement-'||n,'generic','https://example.com/placement-'||n||'.png',
  'Test image licence',50,50,1,0,'custom',2,'automatic-ocr','auto','test-placement-v1',90 from generate_series(1,2) n;

-- The retired personal adjustments and placement suggestions are gone.
select hasnt_table('public','food_image_placement_preferences','personal photo adjustments are dropped');
select hasnt_table('public','food_image_placement_suggestions','photo placement suggestions are dropped');
select hasnt_table('public','food_image_placement_history','suggestion-era placement history is dropped');
select hasnt_table('public','food_image_placement_contributors','contributor trust controls are dropped');
select hasnt_table('public','food_image_placement_policy','the suggestion automation switch is dropped');
select hasnt_function('public','save_food_image_placement','the personal and suggestion save function is dropped');
select hasnt_function('public','read_food_image_placement_preferences','the personal adjustment reader is dropped');
select hasnt_function('public','get_food_image_placement_workspace','the suggestion workspace is dropped');
select hasnt_function('public','review_food_image_placement','the suggestion review function is dropped');
select hasnt_function('private','food_image_placement_contributor_eligible','the contributor eligibility helper is dropped');
select hasnt_function('private','food_image_placement_value','the history value helper is dropped');
select hasnt_column('public','food_image_assets','community_placement_locked','the suggestion lock column is dropped');
select hasnt_column('public','food_image_assets','community_placement_anchor','the suggestion drift anchor is dropped');
select ok(not (select prosecdef from pg_proc where oid='private.record_food_image_placement_change()'::regprocedure),
  'the revision trigger runs with the caller''s rights');

-- Only a verified moderator publishes a shared placement.
select ok(not has_table_privilege('authenticated','public.food_image_assets','update'),'users cannot directly overwrite a shared placement');
select ok(not has_function_privilege('anon','public.publish_food_image_placement(uuid,text,bigint,jsonb)','execute'),'anonymous placement publishing denied');
set local role authenticated;
select pg_temp.actor(1);
select throws_ok($$select public.publish_food_image_placement(pg_temp.image(1),'https://example.com/placement-1.png',0,
  '{"cropX":60,"cropY":60,"cropZoom":1.5,"rotationDegrees":90,"fitMode":"custom"}')$$,'42501','Moderator verification required','ordinary account cannot publish a placement');
select pg_temp.actor(99,'aal1','moderator');
select throws_ok($$select public.publish_food_image_placement(pg_temp.image(1),'https://example.com/placement-1.png',0,
  '{"cropX":60,"cropY":60,"cropZoom":1.5,"rotationDegrees":90,"fitMode":"custom"}')$$,'42501','Moderator verification required','publishing requires AAL2');
select pg_temp.actor(1,'aal2','moderator');
select throws_ok($$select public.publish_food_image_placement(pg_temp.image(1),'https://example.com/placement-1.png',0,
  '{"cropX":60,"cropY":60,"cropZoom":1.5,"rotationDegrees":90,"fitMode":"custom"}')$$,'42501','Moderator verification required','a forged moderator claim needs a real role assignment');
select pg_temp.actor(99,'aal2','moderator');
select lives_ok($$select public.publish_food_image_placement(pg_temp.image(1),'https://example.com/placement-1.png',0,
  '{"cropX":60,"cropY":60,"cropZoom":1.5,"rotationDegrees":90,"fitMode":"custom","placementMethod":"smart-ocr","suggestionVersion":"test-label-v1","suggestionConfidence":88}')$$,'verified moderator publishes a placement with accepted text-recognition provenance');
reset role;
select is((select crop_zoom from public.food_image_assets where id=pg_temp.image(1)),1.5::numeric,'publishing writes the chosen geometry');
select is((select placement_method from public.food_image_assets where id=pg_temp.image(1)),'smart-ocr','the accepted placement method is kept');
select ok((select placement_suggestion_accepted_at is not null from public.food_image_assets where id=pg_temp.image(1)),'accepting a suggestion records when');
select is((select approved_by from public.food_image_assets where id=pg_temp.image(1)),pg_temp.uid(99),'the approving moderator comes from the session');
select is((select crop_source from public.food_image_assets where id=pg_temp.image(1)),'moderator','automatic placement treats the photo as the moderator''s');
select is((select placement_revision from public.food_image_assets where id=pg_temp.image(1)),1::bigint,'publishing advances the placement revision');
set local role authenticated;
select pg_temp.actor(99,'aal2','moderator');
select throws_ok($$select public.publish_food_image_placement(pg_temp.image(1),'https://example.com/placement-1.png',0,
  '{"cropX":60,"cropY":60,"cropZoom":1.5,"rotationDegrees":0,"fitMode":"custom"}')$$,'40001','Image changed; refresh before reviewing','a stale revision cannot overwrite a newer placement');
select throws_ok($$select public.publish_food_image_placement(pg_temp.image(1),'https://example.com/replaced.png',1,
  '{"cropX":60,"cropY":60,"cropZoom":1.5,"rotationDegrees":0,"fitMode":"custom"}')$$,'40001','Image changed; refresh before reviewing','a placement for the old picture cannot reach a replaced one');
select throws_ok($$select public.publish_food_image_placement(pg_temp.image(1),'https://example.com/placement-1.png',1,'{}')$$,
  '22023','Invalid image placement','missing geometry rejected');
select throws_ok($$select public.publish_food_image_placement(pg_temp.image(9),'https://example.com/placement-9.png',0,
  '{"cropX":60,"cropY":60,"cropZoom":1.5,"rotationDegrees":0,"fitMode":"custom"}')$$,'P0002','Image not found','a missing photo is reported');
select ok(not (public.get_privileged_tool_action_summary() ? 'pendingImagePlacementReviews'),'the moderator summary no longer counts photo suggestions');
reset role;

-- Server placement writes as the service role and guards its writes with the revision.
set local role service_role;
select set_config('request.jwt.claims','{"role":"service_role"}',true);
select lives_ok($$update public.food_image_assets set crop_x=60,crop_zoom=1.1 where id=pg_temp.image(2)$$,'service-role placement writes still work');
select is((select placement_revision from public.food_image_assets where id=pg_temp.image(2)),1::bigint,'a placement change advances the revision');
select lives_ok($$update public.food_image_assets set fetched_at=now()-interval '1 day' where id=pg_temp.image(2)$$,'an edit outside the placement still works');
select is((select placement_revision from public.food_image_assets where id=pg_temp.image(2)),1::bigint,'an edit outside the placement keeps the revision');
select lives_ok($$update public.food_image_assets set placement_revision=40 where id=pg_temp.image(2)$$,'a direct revision write is accepted');
select is((select placement_revision from public.food_image_assets where id=pg_temp.image(2)),1::bigint,'the revision cannot be set directly');
select lives_ok($$update public.food_image_assets set image_url='https://example.com/replacement-2.png' where id=pg_temp.image(2)$$,'a replacement picture is accepted');
select is((select placement_revision from public.food_image_assets where id=pg_temp.image(2)),2::bigint,'replacing the picture advances the revision');
reset role;
select * from finish();
rollback;
