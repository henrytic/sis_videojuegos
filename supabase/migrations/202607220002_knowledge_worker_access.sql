-- Service-role-only bridge for workers using Supabase sb_secret_ API keys.
-- New secret keys authorize the database role but do not populate auth.uid()
-- or request.jwt.claim.role, so the self-service RPC cannot impersonate users.

begin;

create or replace function public.get_knowledge_recommendations_for_user(
  target_user_id uuid,
  result_limit integer default 40,
  preference_cutoff timestamptz default null,
  apply_user_exclusions boolean default true
) returns table (
  game_id uuid,
  slug text,
  title text,
  short_description text,
  cover_path text,
  release_date date,
  average_rating numeric,
  amount_minor bigint,
  compare_at_amount_minor bigint,
  currency_code text,
  score numeric,
  source public.recommendation_source,
  reason_code text,
  reason_text text,
  reason_data jsonb
) language plpgsql security definer set search_path = '' as $$
begin
  if target_user_id is null then raise exception 'TARGET_USER_REQUIRED'; end if;
  perform set_config('request.jwt.claim.role', 'service_role', true);
  return query
    select * from public.get_knowledge_recommendations(
      target_user_id,
      result_limit,
      preference_cutoff,
      apply_user_exclusions
    );
end;
$$;

revoke all on function public.get_knowledge_recommendations_for_user(uuid, integer, timestamptz, boolean) from public;
revoke all on function public.get_knowledge_recommendations_for_user(uuid, integer, timestamptz, boolean) from anon, authenticated;
grant execute on function public.get_knowledge_recommendations_for_user(uuid, integer, timestamptz, boolean)
  to service_role;

commit;
