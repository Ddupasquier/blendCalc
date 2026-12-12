-- tk-92: database lint reported two warnings on community image placement functions.
--
-- private.normalize_food_image_placement and private.food_image_placement_value were
-- declared immutable, but both build their result with jsonb_build_object, which
-- PostgreSQL marks stable. Only the volatile save, publish and history-trigger
-- functions and the stable moderator workspace call them, and no index, constraint
-- or column default depends on them, so declaring them stable changes no result.
alter function private.normalize_food_image_placement(jsonb) stable;
alter function private.food_image_placement_value(public.food_image_assets) stable;

-- get_food_image_placement_workspace ran its moderator check in the initializer of
-- a variable it never read. The check now runs as the first statement; the rest of
-- the body is the 20261020220000 definition unchanged. Replacing the function keeps
-- its owner and execute grants.
create or replace function public.get_food_image_placement_workspace(p_image_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.assert_food_image_placement_moderator();
  select jsonb_build_object(
    'automationEnabled',(select automation_enabled from public.food_image_placement_policy where singleton),
    'pendingImages',(select count(distinct s.image_id) from public.food_image_placement_suggestions s
      join public.food_image_assets a on a.id=s.image_id and a.status='active' and a.placement_revision=s.base_revision where s.status='pending'),
    'images',coalesce(jsonb_agg(item order by needs_review desc,sort_at), '[]'::jsonb)) into result
  from (
    select a.id,exists(select 1 from public.food_image_placement_suggestions s where s.image_id=a.id and s.status='pending') needs_review,
      coalesce((select min(s.created_at) from public.food_image_placement_suggestions s where s.image_id=a.id and s.status='pending'),a.updated_at) sort_at,
      jsonb_build_object('id',a.id,'imageUrl',a.image_url,'source',a.source,'sourceReference',a.source_reference,
        'name',coalesce((select product_name from public.shared_products where id=a.shared_product_id),a.barcode,'Food image'),
        'licenseName',a.license_name,'licenseUrl',a.license_url,'attributionText',a.attribution_text,
        'revision',a.placement_revision,'locked',a.community_placement_locked,'placement',private.food_image_placement_value(a),
        'suggestions',(select coalesce(jsonb_agg(g.item order by g.oldest),'[]'::jsonb) from (
          select min(s.created_at) oldest,jsonb_build_object('id',(array_agg(s.id order by s.created_at,s.id))[1],
            'placement',s.placement,'votes',count(*),
            'eligibleVotes',count(*) filter(where private.food_image_placement_contributor_eligible(s.user_id)),
            'contributors',(select coalesce(jsonb_agg(c.item),'[]'::jsonb) from (
              select jsonb_build_object('id',v.user_id,'trusted',coalesce(c.trusted,false),'restricted',coalesce(c.restricted,false)) item
                from public.food_image_placement_suggestions v left join public.food_image_placement_contributors c on c.user_id=v.user_id
                where v.image_id=a.id and v.base_revision=a.placement_revision and v.placement=s.placement and v.status='pending'
                order by v.created_at,v.id limit 10) c)) item
            from public.food_image_placement_suggestions s where s.image_id=a.id and s.status='pending' and s.base_revision=a.placement_revision
            group by s.placement order by min(s.created_at) limit 10) g),
        'history',(select coalesce(jsonb_agg(h.item order by h.revision desc),'[]'::jsonb) from (
          select h.revision,jsonb_build_object('revision',h.revision,'previous',h.previous_placement,'next',h.next_placement,
            'createdAt',h.created_at,'canUndo',h.id=(select latest.id from public.food_image_placement_history latest
              where latest.image_id=a.id and latest.image_url=a.image_url
                and latest.previous_placement-'placementMethod'<>latest.next_placement-'placementMethod'
              order by latest.revision desc limit 1)) item
            from public.food_image_placement_history h where h.image_id=a.id order by h.revision desc limit 10) h)) item
      from public.food_image_assets a where a.status='active' and (p_image_id is null or a.id=p_image_id)
        and (p_image_id is not null or exists(select 1 from public.food_image_placement_suggestions s where s.image_id=a.id and s.status='pending')
          or exists(select 1 from public.food_image_placement_history h where h.image_id=a.id))
      order by needs_review desc,sort_at limit 25
  ) images;
  return result;
end $$;
