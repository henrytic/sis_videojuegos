-- Canonical knowledge-based recommender over the complete published catalog.
-- This function is shared by online serving, offline training and evaluation.

begin;

create index if not exists interaction_events_hidden_user_game_idx
  on public.interaction_events(user_id, game_id)
  where event_type = 'hide_recommendation';

create or replace function public.get_knowledge_recommendations(
  target_user_id uuid default null,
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
) language plpgsql stable security definer set search_path = '' as $$
declare
  requested_user uuid := coalesce(target_user_id, (select auth.uid()));
  caller_user uuid := (select auth.uid());
  caller_role text := coalesce(current_setting('request.jwt.claim.role', true), '');
  v_country text;
  v_currency text;
  v_language text;
  v_birth_date date;
  v_personalization boolean;
  v_min_price bigint;
  v_max_price bigint;
  v_prefers_discounts boolean;
begin
  if requested_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if requested_user is distinct from caller_user
     and caller_role <> 'service_role'
     and not coalesce(private.can_manage_recommendations(), false) then
    raise exception 'FORBIDDEN';
  end if;

  select coalesce(upp.country_code, 'PE'),
         coalesce(uppp.currency_code, upp.preferred_currency_code, 'PEN'),
         coalesce(upp.preferred_language_code, 'es'),
         upp.birth_date,
         coalesce(upp.personalization_enabled, true),
         uppp.preferred_min_minor,
         nullif(uppp.preferred_max_minor, 0),
         coalesce(uppp.prefers_discounts, false)
    into v_country, v_currency, v_language, v_birth_date, v_personalization,
         v_min_price, v_max_price, v_prefers_discounts
  from public.user_private_profiles upp
  left join public.user_price_preferences uppp on uppp.user_id = upp.user_id
  where upp.user_id = requested_user;

  if not found then raise exception 'USER_PROFILE_NOT_FOUND'; end if;

  return query
  with candidates as (
    select g.id, g.slug, g.default_title, g.short_description, g.cover_path,
           g.release_date, g.average_rating, g.popularity_score,
           offer.amount_minor, offer.compare_at_amount_minor, offer.currency_code,
           offer.discounted
    from public.games g
    join lateral (
      select rp.amount_minor, rp.compare_at_amount_minor, rp.currency_code,
             coalesce(rp.compare_at_amount_minor, rp.amount_minor) > rp.amount_minor discounted
      from public.products p
      join public.regional_prices rp on rp.product_id = p.id
        and rp.country_code = v_country and rp.currency_code = v_currency and rp.is_active
      join public.product_regions pr on pr.product_id = p.id
        and pr.country_code = v_country and pr.is_available
        and (pr.release_at is null or pr.release_at <= now())
      where p.primary_game_id = g.id and p.status = 'active'
        and (p.release_at is null or p.release_at <= now())
      order by rp.amount_minor, p.created_at
      limit 1
    ) offer on true
    where g.status = 'published'
      and not exists (
        select 1 from public.game_regions gr
        where gr.game_id = g.id and gr.country_code = v_country
          and (not gr.is_available or (gr.release_at is not null and gr.release_at > now()))
      )
      and (v_birth_date is null or v_birth_date <= current_date - interval '18 years' or not g.mature_content)
      and (not v_personalization or v_min_price is null or offer.amount_minor >= v_min_price)
      and (not v_personalization or v_max_price is null or offer.amount_minor <= v_max_price)
      and (not v_personalization or v_language is null or not exists (
            select 1 from public.game_languages gl_any where gl_any.game_id = g.id
          ) or exists (
            select 1 from public.game_languages gl
            where gl.game_id = g.id and gl.language_code = v_language
          ))
      and (not v_personalization or not exists (
            select 1 from public.user_platforms up
            where up.user_id = requested_user
              and (preference_cutoff is null or up.created_at <= preference_cutoff)
          ) or exists (
            select 1 from public.game_platforms gp
            join public.user_platforms up on up.platform_id = gp.platform_id
            where gp.game_id = g.id and up.user_id = requested_user
              and (preference_cutoff is null or up.created_at <= preference_cutoff)
          ))
      and (not apply_user_exclusions or not exists (
            select 1 from public.entitlements e
            where e.user_id = requested_user and e.game_id = g.id and e.status = 'active'
              and (e.expires_at is null or e.expires_at > now())
          ))
      and (not apply_user_exclusions or not exists (
            select 1 from public.interaction_events ie
            where ie.user_id = requested_user and ie.game_id = g.id
              and ie.event_type = 'hide_recommendation'
              and (preference_cutoff is null or ie.occurred_at <= preference_cutoff)
          ))
  ), components as (
    select c.*,
      coalesce((select sum(up.preference_weight * gg.weight * 2.2)
        from public.game_genres gg join public.user_preferred_genres up on up.genre_id = gg.genre_id
        where gg.game_id = c.id and up.user_id = requested_user and v_personalization
          and (preference_cutoff is null or up.created_at <= preference_cutoff)), 0)::numeric genre_score,
      coalesce((select sum(up.preference_weight * gt.relevance * 1.6)
        from public.game_tags gt join public.user_preferred_tags up on up.tag_id = gt.tag_id
        where gt.game_id = c.id and up.user_id = requested_user and v_personalization
          and (preference_cutoff is null or up.created_at <= preference_cutoff)), 0)::numeric tag_score,
      coalesce((select sum(case when up.is_primary then 3.0 else 2.0 end)
        from public.game_platforms gp join public.user_platforms up on up.platform_id = gp.platform_id
        where gp.game_id = c.id and up.user_id = requested_user and v_personalization
          and (preference_cutoff is null or up.created_at <= preference_cutoff)), 0)::numeric platform_score,
      coalesce((select sum(up.preference_weight * 1.3)
        from public.game_mode_assignments gm join public.user_preferred_modes up on up.mode_id = gm.mode_id
        where gm.game_id = c.id and up.user_id = requested_user and v_personalization
          and (preference_cutoff is null or up.created_at <= preference_cutoff)), 0)::numeric mode_score,
      coalesce((select sum(up.preference_weight)
        from public.game_feature_assignments gf join public.user_preferred_features up on up.feature_id = gf.feature_id
        where gf.game_id = c.id and up.user_id = requested_user and v_personalization
          and (preference_cutoff is null or up.created_at <= preference_cutoff)), 0)::numeric feature_score,
      case when v_personalization and v_prefers_discounts and c.discounted then 0.75 else 0 end::numeric discount_score
    from candidates c
  ), scored as (
    select cp.*,
      cp.genre_score + cp.tag_score + cp.platform_score + cp.mode_score
        + cp.feature_score + cp.discount_score affinity_score,
      case when max(ln(1 + greatest(cp.popularity_score, 0))) over () > 0
        then ln(1 + greatest(cp.popularity_score, 0))
          / max(ln(1 + greatest(cp.popularity_score, 0))) over ()
        else 0 end::numeric normalized_popularity
    from components cp
  ), ranked as (
    select s.*,
      (s.affinity_score + 0.10 * s.normalized_popularity)::numeric final_score,
      case
        when s.genre_score > 0 and s.genre_score >= greatest(s.tag_score, s.platform_score, s.mode_score, s.feature_score) then 'KNOWLEDGE_GENRE'
        when greatest(s.tag_score, s.platform_score, s.mode_score, s.feature_score) > 0 then 'KNOWLEDGE_MATCH'
        when v_personalization and v_max_price is not null then 'KNOWLEDGE_BUDGET'
        else 'POPULAR_FALLBACK'
      end selected_reason
    from scored s
  ), top_ranked as (
    select r.* from ranked r
    order by r.final_score desc, r.popularity_score desc, r.default_title
    limit least(greatest(result_limit, 1), 10000)
  )
  select r.id, r.slug, r.default_title, r.short_description, r.cover_path,
         r.release_date, r.average_rating, r.amount_minor, r.compare_at_amount_minor,
         r.currency_code, r.final_score,
         case when r.selected_reason = 'POPULAR_FALLBACK'
           then 'popular'::public.recommendation_source
           else 'knowledge_based'::public.recommendation_source end,
         r.selected_reason,
         case
           when r.selected_reason = 'KNOWLEDGE_GENRE' then 'Coincide con tus generos favoritos'
           when r.selected_reason = 'KNOWLEDGE_MATCH' then 'Coincide con tus preferencias de juego'
           when r.selected_reason = 'KNOWLEDGE_BUDGET' then 'Esta dentro de tu presupuesto'
           else 'Popular y disponible para ti'
         end,
         jsonb_build_object(
           'components', jsonb_build_object(
             'genre', r.genre_score, 'tag', r.tag_score, 'platform', r.platform_score,
             'mode', r.mode_score, 'feature', r.feature_score,
             'discount', r.discount_score, 'popularity', r.normalized_popularity
           ),
           'matches', jsonb_build_object(
             'genres', coalesce((select jsonb_agg(distinct ge.name)
               from public.game_genres gg join public.user_preferred_genres up on up.genre_id = gg.genre_id
               join public.genres ge on ge.id = gg.genre_id
               where gg.game_id = r.id and up.user_id = requested_user and up.preference_weight > 0
                 and (preference_cutoff is null or up.created_at <= preference_cutoff)), '[]'::jsonb),
             'tags', coalesce((select jsonb_agg(distinct ta.name)
               from public.game_tags gt join public.user_preferred_tags up on up.tag_id = gt.tag_id
               join public.tags ta on ta.id = gt.tag_id
               where gt.game_id = r.id and up.user_id = requested_user and up.preference_weight > 0
                 and (preference_cutoff is null or up.created_at <= preference_cutoff)), '[]'::jsonb),
             'modes', coalesce((select jsonb_agg(distinct mo.name)
               from public.game_mode_assignments gm join public.user_preferred_modes up on up.mode_id = gm.mode_id
               join public.game_modes mo on mo.id = gm.mode_id
               where gm.game_id = r.id and up.user_id = requested_user and up.preference_weight > 0
                 and (preference_cutoff is null or up.created_at <= preference_cutoff)), '[]'::jsonb),
             'features', coalesce((select jsonb_agg(distinct fe.name)
               from public.game_feature_assignments gf join public.user_preferred_features up on up.feature_id = gf.feature_id
               join public.game_features_catalog fe on fe.id = gf.feature_id
               where gf.game_id = r.id and up.user_id = requested_user and up.preference_weight > 0
                 and (preference_cutoff is null or up.created_at <= preference_cutoff)), '[]'::jsonb)
           ),
           'constraints', jsonb_build_object(
             'country', v_country, 'currency', v_currency, 'language', v_language,
             'min_price_minor', v_min_price, 'max_price_minor', v_max_price,
             'amount_minor', r.amount_minor, 'mature_allowed',
               (v_birth_date is null or v_birth_date <= current_date - interval '18 years')
           )
         )
  from top_ranked r
  order by r.final_score desc, r.popularity_score desc, r.default_title;
end;
$$;

revoke all on function public.get_knowledge_recommendations(uuid, integer, timestamptz, boolean) from public;
grant execute on function public.get_knowledge_recommendations(uuid, integer, timestamptz, boolean)
  to authenticated, service_role;

commit;
