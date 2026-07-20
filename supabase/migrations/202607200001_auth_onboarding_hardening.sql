-- Robust authentication/onboarding state. Apply after 202607190001.

alter table public.profiles add column if not exists onboarding_completed_at timestamptz;

create or replace function public.get_my_account_context()
returns table(account_state public.account_state, onboarding_completed boolean, preference_count integer)
language sql stable security invoker set search_path = '' as $$
  select coalesce(s.state,'active'::public.account_state),
    p.onboarding_completed_at is not null,
    ((select count(*) from public.user_preferred_genres x where x.user_id=(select auth.uid()))
     +(select count(*) from public.user_preferred_tags x where x.user_id=(select auth.uid()))
     +(select count(*) from public.user_platforms x where x.user_id=(select auth.uid()))
     +(select count(*) from public.user_preferred_modes x where x.user_id=(select auth.uid()))
     +(select count(*) from public.user_preferred_features x where x.user_id=(select auth.uid())))::integer
  from public.profiles p left join public.user_account_status s on s.user_id=p.id
  where p.id=(select auth.uid());
$$;

create or replace function public.save_onboarding_preferences(
  genre_ids uuid[] default '{}', tag_ids uuid[] default '{}', platform_ids uuid[] default '{}',
  mode_ids uuid[] default '{}', feature_ids uuid[] default '{}', preferred_max_price_minor bigint default 0,
  preferred_language text default 'es', prefers_discounted_games boolean default true
) returns integer language plpgsql security invoker set search_path = '' as $$
declare current_user_id uuid := (select auth.uid()); signal_count integer;
begin
  if current_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  signal_count := coalesce(cardinality(genre_ids),0)+coalesce(cardinality(tag_ids),0)
    +coalesce(cardinality(platform_ids),0)+coalesce(cardinality(mode_ids),0)+coalesce(cardinality(feature_ids),0);
  if signal_count < 3 then raise exception 'MINIMUM_THREE_SIGNALS'; end if;
  if preferred_max_price_minor < 0 then raise exception 'INVALID_BUDGET'; end if;

  delete from public.user_preferred_genres where user_id=current_user_id;
  delete from public.user_preferred_tags where user_id=current_user_id;
  delete from public.user_platforms where user_id=current_user_id;
  delete from public.user_preferred_modes where user_id=current_user_id;
  delete from public.user_preferred_features where user_id=current_user_id;

  insert into public.user_preferred_genres(user_id,genre_id)
    select current_user_id,g.id from public.genres g where g.is_active and g.id=any(genre_ids);
  insert into public.user_preferred_tags(user_id,tag_id)
    select current_user_id,t.id from public.tags t where t.is_active and t.id=any(tag_ids);
  insert into public.user_platforms(user_id,platform_id,is_primary)
    select current_user_id,p.id,row_number() over(order by p.name)=1 from public.platforms p where p.is_active and p.id=any(platform_ids);
  insert into public.user_preferred_modes(user_id,mode_id)
    select current_user_id,m.id from public.game_modes m where m.is_active and m.id=any(mode_ids);
  insert into public.user_preferred_features(user_id,feature_id)
    select current_user_id,f.id from public.game_features_catalog f where f.is_active and f.id=any(feature_ids);

  select count(*)::integer into signal_count from (
    select genre_id id from public.user_preferred_genres where user_id=current_user_id union all
    select tag_id from public.user_preferred_tags where user_id=current_user_id union all
    select platform_id from public.user_platforms where user_id=current_user_id union all
    select mode_id from public.user_preferred_modes where user_id=current_user_id union all
    select feature_id from public.user_preferred_features where user_id=current_user_id
  ) selected;
  if signal_count < 3 then raise exception 'INVALID_PREFERENCE_SELECTION'; end if;

  insert into public.user_price_preferences(user_id,currency_code,preferred_min_minor,preferred_max_minor,prefers_discounts)
  values(current_user_id,'PEN',0,preferred_max_price_minor,prefers_discounted_games)
  on conflict(user_id) do update set preferred_max_minor=excluded.preferred_max_minor,
    prefers_discounts=excluded.prefers_discounts,updated_at=now();
  update public.user_private_profiles set preferred_language_code=coalesce(
    (select code from public.languages where code=preferred_language and is_active),preferred_language_code),updated_at=now()
    where user_id=current_user_id;
  update public.profiles set onboarding_completed_at=now(),updated_at=now() where id=current_user_id;
  return signal_count;
end;
$$;

revoke all on function public.get_my_account_context() from public;
revoke all on function public.save_onboarding_preferences(uuid[],uuid[],uuid[],uuid[],uuid[],bigint,text,boolean) from public;
grant execute on function public.get_my_account_context() to authenticated;
grant execute on function public.save_onboarding_preferences(uuid[],uuid[],uuid[],uuid[],uuid[],bigint,text,boolean) to authenticated;

-- Existing users who already selected enough valid signals are considered onboarded.
update public.profiles p set onboarding_completed_at=coalesce(p.onboarding_completed_at,now())
where (select count(*) from (
  select genre_id from public.user_preferred_genres where user_id=p.id union all
  select tag_id from public.user_preferred_tags where user_id=p.id union all
  select platform_id from public.user_platforms where user_id=p.id union all
  select mode_id from public.user_preferred_modes where user_id=p.id union all
  select feature_id from public.user_preferred_features where user_id=p.id
) signals) >= 3;
