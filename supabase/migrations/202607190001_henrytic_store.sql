-- HENRYTIC STORE GAME: additive migration for Steam ingestion, knowledge
-- preferences and an atomic academic checkout. Apply after the base schema.

create table if not exists public.steam_import_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'running' check (status in ('running','succeeded','failed','cancelled')),
  requested_limit integer not null check (requested_limit between 1 and 10000),
  cursor_appid bigint,
  discovered_count integer not null default 0,
  imported_count integer not null default 0,
  skipped_count integer not null default 0,
  failed_count integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.steam_game_sources (
  steam_appid bigint primary key check (steam_appid > 0),
  game_id uuid unique references public.games(id) on delete cascade,
  app_type text not null default 'game',
  last_modified bigint,
  price_change_number bigint,
  sync_status text not null default 'pending' check (sync_status in ('pending','synced','skipped','failed')),
  last_synced_at timestamptz,
  last_error text,
  raw_hash text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists steam_game_sources_sync_idx
  on public.steam_game_sources(sync_status, last_synced_at nulls first);

create table if not exists public.user_preferred_modes (
  user_id uuid not null references auth.users(id) on delete cascade,
  mode_id uuid not null references public.game_modes(id) on delete cascade,
  preference_weight numeric(5,2) not null default 1 check (preference_weight between -10 and 10),
  created_at timestamptz not null default now(),
  primary key (user_id, mode_id)
);

create table if not exists public.user_preferred_features (
  user_id uuid not null references auth.users(id) on delete cascade,
  feature_id uuid not null references public.game_features_catalog(id) on delete cascade,
  preference_weight numeric(5,2) not null default 1 check (preference_weight between -10 and 10),
  created_at timestamptz not null default now(),
  primary key (user_id, feature_id)
);

alter table public.steam_import_runs enable row level security;
alter table public.steam_game_sources enable row level security;
alter table public.user_preferred_modes enable row level security;
alter table public.user_preferred_features enable row level security;

create policy steam_import_runs_staff on public.steam_import_runs for all to authenticated
  using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy steam_sources_public_read on public.steam_game_sources for select
  using (game_id is not null and private.game_is_public(game_id));
create policy steam_sources_staff on public.steam_game_sources for all to authenticated
  using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy preferred_modes_own on public.user_preferred_modes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy preferred_features_own on public.user_preferred_features for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create trigger steam_game_sources_set_updated_at before update on public.steam_game_sources
for each row execute function public.set_updated_at();

create or replace function public.apply_henrytic_registration_metadata()
returns trigger language plpgsql security definer set search_path = '' as $$
declare parsed_birth date;
begin
  begin parsed_birth := nullif(new.raw_user_meta_data->>'birth_date','')::date;
  exception when others then parsed_birth := null; end;
  if parsed_birth is not null and parsed_birth <= current_date then
    update public.user_private_profiles set birth_date=parsed_birth where user_id=new.id;
  end if;
  if coalesce((new.raw_user_meta_data->>'terms_accepted')::boolean,false) then
    insert into public.user_consents(user_id,consent_type,version,granted)
    values(new.id,'terms_and_privacy','academic-v1',true) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger on_auth_user_henrytic_metadata after insert on auth.users
for each row execute function public.apply_henrytic_registration_metadata();

-- Adds a product to the authenticated user's active cart without trusting a
-- client-provided cart or price.
create or replace function public.add_product_to_cart(target_product_id uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  current_user_id uuid := (select auth.uid());
  active_cart_id uuid;
begin
  if current_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (select 1 from public.products p where p.id=target_product_id and p.status='active') then
    raise exception 'PRODUCT_NOT_AVAILABLE';
  end if;
  if exists (
    select 1 from public.products p join public.entitlements e on e.game_id=p.primary_game_id
    where p.id=target_product_id and e.user_id=current_user_id and e.status='active'
  ) then raise exception 'ALREADY_OWNED'; end if;

  active_cart_id := public.get_or_create_active_cart('PEN','PE');
  insert into public.cart_items(cart_id,product_id,quantity)
  values(active_cart_id,target_product_id,1)
  on conflict (cart_id,product_id) do update set quantity=1,updated_at=now();
  return active_cart_id;
end;
$$;

create or replace function public.remove_cart_item(target_cart_item_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.cart_items ci using public.carts c
  where ci.id=target_cart_item_id and c.id=ci.cart_id and c.user_id=(select auth.uid()) and c.status='active';
  return found;
end;
$$;

-- Academic checkout. Card data is never accepted by this function; the API
-- maps known fictitious card numbers to one of the controlled outcomes.
create or replace function public.checkout_simulated(
  checkout_idempotency_key text,
  billing_email text,
  billing_name text,
  simulation_outcome text default 'success'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := (select auth.uid());
  active_cart public.carts%rowtype;
  created_order public.orders%rowtype;
  created_payment public.payments%rowtype;
  subtotal bigint;
  item record;
  fake_key text;
begin
  if current_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  if checkout_idempotency_key is null or char_length(checkout_idempotency_key) < 8 then
    raise exception 'INVALID_IDEMPOTENCY_KEY';
  end if;
  if simulation_outcome not in ('success','declined','error') then raise exception 'INVALID_SIMULATION'; end if;

  select * into created_order from public.orders
  where user_id=current_user_id and idempotency_key=checkout_idempotency_key;
  if found then
    return jsonb_build_object('orderId',created_order.id,'orderNumber',created_order.order_number,
      'status',created_order.status,'idempotent',true);
  end if;

  select * into active_cart from public.carts
  where user_id=current_user_id and status='active' for update;
  if not found then raise exception 'CART_NOT_FOUND'; end if;

  select sum(rp.amount_minor * ci.quantity)::bigint into subtotal
  from public.cart_items ci
  join public.products p on p.id=ci.product_id and p.status='active'
  join public.regional_prices rp on rp.product_id=p.id and rp.country_code='PE'
    and rp.currency_code='PEN' and rp.is_active
  where ci.cart_id=active_cart.id;
  if subtotal is null then raise exception 'EMPTY_CART'; end if;

  if exists (
    select 1 from public.cart_items ci join public.products p on p.id=ci.product_id
    join public.entitlements e on e.game_id=p.primary_game_id
    where ci.cart_id=active_cart.id and e.user_id=current_user_id and e.status='active'
  ) then raise exception 'CART_CONTAINS_OWNED_GAME'; end if;

  insert into public.orders(user_id,status,country_code,currency_code,subtotal_minor,total_minor,
    billing_email_snapshot,billing_name_snapshot,idempotency_key,metadata)
  values(current_user_id,'pending_payment','PE','PEN',subtotal,subtotal,billing_email,billing_name,
    checkout_idempotency_key,jsonb_build_object('academic_simulation',true)) returning * into created_order;

  insert into public.order_items(order_id,product_id,primary_game_id,sku_snapshot,product_name_snapshot,
    product_type_snapshot,quantity,unit_price_minor,line_total_minor,metadata)
  select created_order.id,p.id,p.primary_game_id,p.sku,p.name,p.product_type,ci.quantity,
    rp.amount_minor,rp.amount_minor*ci.quantity,jsonb_build_object('academic_simulation',true)
  from public.cart_items ci join public.products p on p.id=ci.product_id
  join public.regional_prices rp on rp.product_id=p.id and rp.country_code='PE'
    and rp.currency_code='PEN' and rp.is_active
  where ci.cart_id=active_cart.id;

  insert into public.payments(order_id,provider,status,amount_minor,currency_code,failure_code,failure_message,
    processed_at,metadata)
  values(created_order.id,'academic_simulator',
    case simulation_outcome when 'success' then 'succeeded'::public.payment_status
      else 'failed'::public.payment_status end,
    subtotal,'PEN',case when simulation_outcome='declined' then 'CARD_DECLINED'
      when simulation_outcome='error' then 'SIMULATOR_ERROR' end,
    case when simulation_outcome='declined' then 'Pago ficticio rechazado'
      when simulation_outcome='error' then 'Error técnico simulado' end,
    now(),jsonb_build_object('academic_simulation',true)) returning * into created_payment;

  if simulation_outcome <> 'success' then
    update public.orders set status='cancelled',cancelled_at=now() where id=created_order.id;
    return jsonb_build_object('orderId',created_order.id,'orderNumber',created_order.order_number,
      'status','cancelled','paymentStatus','failed','failureCode',created_payment.failure_code);
  end if;

  update public.orders set status='completed',paid_at=now(),completed_at=now() where id=created_order.id;
  for item in select oi.* from public.order_items oi where oi.order_id=created_order.id loop
    if item.primary_game_id is not null then
      insert into public.entitlements(user_id,game_id,source_product_id,order_item_id,metadata)
      values(current_user_id,item.primary_game_id,item.product_id,item.id,jsonb_build_object('academic_simulation',true))
      on conflict (user_id,game_id) where status='active' do nothing;
      fake_key := 'HTSG-DEMO-' || upper(substr(replace(item.primary_game_id::text,'-',''),1,8)) || '-' || upper(substr(replace(current_user_id::text,'-',''),1,8));
      update public.entitlements set metadata=metadata || jsonb_build_object('simulated_license',fake_key)
      where user_id=current_user_id and game_id=item.primary_game_id and status='active';
      insert into public.interaction_events(user_id,game_id,product_id,event_type,surface,context)
      values(current_user_id,item.primary_game_id,item.product_id,'purchase','checkout',jsonb_build_object('order_id',created_order.id));
    end if;
  end loop;
  update public.carts set status='converted',converted_order_id=created_order.id where id=active_cart.id;

  return jsonb_build_object('orderId',created_order.id,'orderNumber',created_order.order_number,
    'status','completed','paymentStatus','succeeded','idempotent',false);
end;
$$;

revoke all on function public.checkout_simulated(text,text,text,text) from public;
grant execute on function public.checkout_simulated(text,text,text,text) to authenticated;
grant execute on function public.add_product_to_cart(uuid) to authenticated;
grant execute on function public.remove_cart_item(uuid) to authenticated;

comment on function public.checkout_simulated(text,text,text,text) is
  'Academic-only atomic checkout. Accepts a controlled outcome, never card data.';
