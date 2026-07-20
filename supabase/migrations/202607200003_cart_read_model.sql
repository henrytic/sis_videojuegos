-- Stable cart read model. Avoids ambiguous PostgREST relationship embedding.
create or replace function public.get_my_active_cart()
returns table(
  cart_id uuid, cart_item_id uuid, product_id uuid, game_id uuid, product_name text,
  game_slug text, cover_path text, quantity integer, unit_price_minor bigint, currency_code text
) language sql stable security invoker set search_path = '' as $$
  select c.id,ci.id,p.id,p.primary_game_id,p.name,g.slug,g.cover_path,ci.quantity,rp.amount_minor,c.currency_code
  from public.carts c
  join public.cart_items ci on ci.cart_id=c.id
  join public.products p on p.id=ci.product_id and p.status='active'
  left join public.games g on g.id=p.primary_game_id
  join public.regional_prices rp on rp.product_id=p.id and rp.country_code=coalesce(c.country_code,'PE')
    and rp.currency_code=c.currency_code and rp.is_active
  where c.user_id=(select auth.uid()) and c.status='active'
  order by ci.added_at;
$$;
revoke all on function public.get_my_active_cart() from public;
grant execute on function public.get_my_active_cart() to authenticated;
