-- ============================================================================
-- 00_core.sql | Auth, usuarios y catálogo
-- Ejecutar primero en un proyecto NUEVO de Supabase.
-- ============================================================================
begin;

create schema if not exists extensions;
create schema if not exists private;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Tipos de la aplicación.
create type public.app_role as enum (
  'customer','support','catalog_manager','marketing','finance',
  'moderator','recommender_operator','admin'
);
create type public.visibility_level as enum ('private','public');
create type public.account_state as enum ('active','suspended','banned','deleted');
create type public.game_status as enum ('draft','in_review','published','delisted','archived');
create type public.company_role as enum ('developer','publisher','support_studio','distributor');
create type public.game_media_type as enum ('cover','background','screenshot','trailer','logo','icon','artwork');
create type public.localization_level as enum ('interface','audio','subtitles');
create type public.product_type as enum ('base_game','edition','dlc','expansion','bundle','soundtrack','upgrade');
create type public.product_status as enum ('draft','active','inactive','retired');
create type public.fulfillment_type as enum ('entitlement','license_key','download','preorder');
create type public.cart_status as enum ('active','converted','abandoned','expired');
create type public.order_status as enum ('draft','pending_payment','paid','fulfilling','completed','cancelled','refunded','partially_refunded');
create type public.payment_status as enum ('created','pending','authorized','succeeded','failed','cancelled','refunded','partially_refunded');
create type public.refund_status as enum ('requested','pending','succeeded','failed','cancelled');
create type public.entitlement_status as enum ('active','revoked','refunded','expired');
create type public.license_key_status as enum ('available','reserved','assigned','revoked','invalid');
create type public.review_status as enum ('pending','published','rejected','hidden');
create type public.report_status as enum ('open','reviewing','resolved','dismissed');
create type public.interaction_type as enum (
  'impression','game_view','search','search_click','trailer_play',
  'wishlist_add','wishlist_remove','cart_add','cart_remove','purchase',
  'download','play_session','review_positive','review_negative','refund',
  'hide_recommendation'
);
create type public.recommendation_surface as enum ('home','game_detail','cart','library','search','email');
create type public.recommendation_source as enum ('collaborative','content','popular','trending','editorial','exploration','hybrid');
create type public.model_status as enum ('training','candidate','champion','retired','failed');
create type public.experiment_status as enum ('draft','running','paused','completed','cancelled');
create type public.notification_type as enum ('order','promotion','wishlist','recommendation','security','system');

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Datos de referencia.
create table public.countries (
  code text primary key check (code ~ '^[A-Z]{2}$'),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  name text not null,
  symbol text not null,
  decimal_digits smallint not null default 2 check (decimal_digits between 0 and 4),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.languages (
  code text primary key check (char_length(code) between 2 and 10),
  name text not null,
  native_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Perfiles. Supabase Auth conserva contraseñas, sesiones e identidades.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text,
  display_name text not null default 'Jugador',
  avatar_path text,
  bio text check (char_length(bio) <= 500),
  visibility public.visibility_level not null default 'public',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username is null or username ~ '^[A-Za-z0-9_]{3,30}$')
);
create unique index profiles_username_lower_uidx on public.profiles(lower(username)) where username is not null;

create table public.user_private_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  country_code text references public.countries(code),
  preferred_language_code text references public.languages(code),
  preferred_currency_code text references public.currencies(code),
  birth_date date,
  timezone text not null default 'America/Lima',
  personalization_enabled boolean not null default true,
  marketing_opt_in boolean not null default false,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_birth_date check (birth_date is null or birth_date <= current_date)
);

create table public.user_account_status (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state public.account_state not null default 'active',
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);

create table public.user_roles (
  id bigint generated by default as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  unique (user_id, role)
);
create index user_roles_user_idx on public.user_roles(user_id);

create table public.user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_type text not null,
  version text not null,
  granted boolean not null,
  ip_hash text,
  user_agent text,
  recorded_at timestamptz not null default now(),
  unique (user_id, consent_type, version)
);

create table public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_name text,
  platform_name text,
  os_name text,
  cpu text,
  gpu text,
  ram_mb integer check (ram_mb is null or ram_mb > 0),
  metadata jsonb not null default '{}'::jsonb,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index user_devices_user_idx on public.user_devices(user_id);
create index user_devices_metadata_gin_idx on public.user_devices using gin(metadata);

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  order_email boolean not null default true,
  promotion_email boolean not null default false,
  wishlist_email boolean not null default true,
  recommendation_email boolean not null default false,
  security_email boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Funciones RBAC en esquema no expuesto.
create or replace function private.has_any_role(required_roles public.app_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = any(required_roles)
  );
$$;

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array[
    'support'::public.app_role,'catalog_manager'::public.app_role,
    'marketing'::public.app_role,'finance'::public.app_role,
    'moderator'::public.app_role,'recommender_operator'::public.app_role,
    'admin'::public.app_role
  ]);
$$;

create or replace function private.can_manage_catalog()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['catalog_manager'::public.app_role,'marketing'::public.app_role,'admin'::public.app_role]);
$$;

create or replace function private.can_manage_orders()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['support'::public.app_role,'finance'::public.app_role,'admin'::public.app_role]);
$$;

create or replace function private.can_moderate_reviews()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['moderator'::public.app_role,'admin'::public.app_role]);
$$;

create or replace function private.can_manage_recommendations()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_any_role(array['recommender_operator'::public.app_role,'admin'::public.app_role]);
$$;

-- Catálogo maestro.
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  website_url text,
  logo_path text,
  country_code text references public.countries(code),
  founded_year integer check (founded_year is null or founded_year between 1800 and 2200),
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index companies_slug_lower_uidx on public.companies(lower(slug));
create index companies_name_trgm_idx on public.companies using gin(name extensions.gin_trgm_ops);

create table public.franchises (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  logo_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index franchises_slug_lower_uidx on public.franchises(lower(slug));

create table public.genres (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.genres(id) on delete set null,
  slug text not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint genres_not_self_parent check (parent_id is null or parent_id <> id)
);
create unique index genres_slug_lower_uidx on public.genres(lower(slug));
create index genres_parent_idx on public.genres(parent_id);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tags_slug_lower_uidx on public.tags(lower(slug));
create index tags_name_trgm_idx on public.tags using gin(name extensions.gin_trgm_ops);

create table public.platforms (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  manufacturer text,
  icon_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index platforms_slug_lower_uidx on public.platforms(lower(slug));

create table public.game_modes (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index game_modes_slug_lower_uidx on public.game_modes(lower(slug));

create table public.game_features_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index game_features_catalog_slug_lower_uidx on public.game_features_catalog(lower(slug));

create table public.games (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  default_title text not null,
  short_description text,
  description text,
  franchise_id uuid references public.franchises(id) on delete set null,
  status public.game_status not null default 'draft',
  release_date date,
  early_access boolean not null default false,
  free_to_play boolean not null default false,
  mature_content boolean not null default false,
  cover_path text,
  average_rating numeric(3,2) not null default 0 check (average_rating between 0 and 5),
  review_count integer not null default 0 check (review_count >= 0),
  popularity_score numeric(18,6) not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  search_vector tsvector,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index games_slug_lower_uidx on public.games(lower(slug));
create index games_status_release_idx on public.games(status, release_date desc);
create index games_franchise_idx on public.games(franchise_id);
create index games_search_gin_idx on public.games using gin(search_vector);
create index games_title_trgm_idx on public.games using gin(default_title extensions.gin_trgm_ops);
create index games_metadata_gin_idx on public.games using gin(metadata);
create index games_published_popularity_idx on public.games(popularity_score desc) where status = 'published';

create table public.game_localizations (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  language_code text not null references public.languages(code),
  title text not null,
  short_description text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_id, language_code)
);
create index game_localizations_language_idx on public.game_localizations(language_code);
create index game_localizations_title_trgm_idx on public.game_localizations using gin(title extensions.gin_trgm_ops);

create table public.game_companies (
  game_id uuid not null references public.games(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  role public.company_role not null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (game_id, company_id, role)
);
create index game_companies_company_idx on public.game_companies(company_id, role);

create table public.game_genres (
  game_id uuid not null references public.games(id) on delete cascade,
  genre_id uuid not null references public.genres(id) on delete cascade,
  is_primary boolean not null default false,
  weight numeric(5,2) not null default 1 check (weight >= 0),
  created_at timestamptz not null default now(),
  primary key (game_id, genre_id)
);
create index game_genres_genre_idx on public.game_genres(genre_id, game_id);

create table public.game_tags (
  game_id uuid not null references public.games(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  relevance numeric(5,2) not null default 1 check (relevance >= 0),
  created_at timestamptz not null default now(),
  primary key (game_id, tag_id)
);
create index game_tags_tag_idx on public.game_tags(tag_id, game_id);

create table public.game_platforms (
  game_id uuid not null references public.games(id) on delete cascade,
  platform_id uuid not null references public.platforms(id) on delete cascade,
  release_date date,
  cross_play boolean not null default false,
  cross_save boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (game_id, platform_id)
);
create index game_platforms_platform_idx on public.game_platforms(platform_id, game_id);

create table public.game_languages (
  game_id uuid not null references public.games(id) on delete cascade,
  language_code text not null references public.languages(code),
  localization_level public.localization_level not null,
  created_at timestamptz not null default now(),
  primary key (game_id, language_code, localization_level)
);
create index game_languages_language_idx on public.game_languages(language_code, game_id);

create table public.game_mode_assignments (
  game_id uuid not null references public.games(id) on delete cascade,
  mode_id uuid not null references public.game_modes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (game_id, mode_id)
);

create table public.game_feature_assignments (
  game_id uuid not null references public.games(id) on delete cascade,
  feature_id uuid not null references public.game_features_catalog(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (game_id, feature_id)
);

create table public.game_age_ratings (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  board text not null,
  rating text not null,
  descriptors text[] not null default '{}',
  country_code text references public.countries(code),
  created_at timestamptz not null default now(),
  unique nulls not distinct (game_id, board, country_code)
);

create table public.game_system_requirements (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  platform_id uuid not null references public.platforms(id) on delete cascade,
  requirement_level text not null check (requirement_level in ('minimum','recommended')),
  os text,
  processor text,
  memory_mb integer check (memory_mb is null or memory_mb > 0),
  graphics text,
  storage_mb integer check (storage_mb is null or storage_mb > 0),
  directx text,
  network text,
  additional_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (game_id, platform_id, requirement_level)
);

create table public.game_media (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  media_type public.game_media_type not null,
  storage_path text,
  external_url text,
  thumbnail_path text,
  language_code text references public.languages(code),
  title text,
  alt_text text,
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint game_media_has_source check (storage_path is not null or external_url is not null)
);
create index game_media_game_sort_idx on public.game_media(game_id, media_type, sort_order);

create table public.game_links (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  link_type text not null,
  url text not null,
  label text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.game_regions (
  game_id uuid not null references public.games(id) on delete cascade,
  country_code text not null references public.countries(code),
  is_available boolean not null default true,
  release_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (game_id, country_code)
);
create index game_regions_country_idx on public.game_regions(country_code, is_available);

commit;
-- ============================================================================
-- 01_commerce.sql | Productos, ventas, biblioteca y comunidad
-- Ejecutar después de 00_core.sql.
-- ============================================================================
begin;

-- Productos vendibles. Un juego puede tener varias ediciones/SKU y un bundle
-- puede incluir varios juegos.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null,
  slug text not null,
  name text not null,
  description text,
  primary_game_id uuid references public.games(id) on delete set null,
  requires_product_id uuid references public.products(id) on delete set null,
  product_type public.product_type not null,
  status public.product_status not null default 'draft',
  fulfillment_type public.fulfillment_type not null default 'entitlement',
  is_preorder boolean not null default false,
  release_at timestamptz,
  max_purchase_quantity integer not null default 1 check (max_purchase_quantity between 1 and 100),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_not_require_itself check (requires_product_id is null or requires_product_id <> id)
);
create unique index products_sku_lower_uidx on public.products(lower(sku));
create unique index products_slug_lower_uidx on public.products(lower(slug));
create index products_primary_game_idx on public.products(primary_game_id);
create index products_status_idx on public.products(status, release_at);
create index products_metadata_gin_idx on public.products using gin(metadata);

create table public.product_games (
  product_id uuid not null references public.products(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  quantity integer not null default 1 check (quantity > 0),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (product_id, game_id)
);
create index product_games_game_idx on public.product_games(game_id, product_id);

create table public.product_platforms (
  product_id uuid not null references public.products(id) on delete cascade,
  platform_id uuid not null references public.platforms(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (product_id, platform_id)
);
create index product_platforms_platform_idx on public.product_platforms(platform_id, product_id);

create table public.product_regions (
  product_id uuid not null references public.products(id) on delete cascade,
  country_code text not null references public.countries(code),
  is_available boolean not null default true,
  release_at timestamptz,
  purchase_limit integer check (purchase_limit is null or purchase_limit > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (product_id, country_code)
);
create index product_regions_country_idx on public.product_regions(country_code, is_available);

-- Importes siempre en unidad mínima: 1499 = 14.99 para monedas de 2 decimales.
create table public.regional_prices (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  country_code text not null references public.countries(code),
  currency_code text not null references public.currencies(code),
  amount_minor bigint not null check (amount_minor >= 0),
  compare_at_amount_minor bigint check (compare_at_amount_minor is null or compare_at_amount_minor >= amount_minor),
  tax_included boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, country_code, currency_code)
);
create index regional_prices_lookup_idx on public.regional_prices(country_code, currency_code, is_active);
create index regional_prices_product_idx on public.regional_prices(product_id);

create table public.price_history (
  id bigint generated by default as identity primary key,
  regional_price_id uuid not null references public.regional_prices(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  country_code text not null,
  currency_code text not null,
  amount_minor bigint not null,
  compare_at_amount_minor bigint,
  changed_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now()
);
create index price_history_product_time_idx on public.price_history(product_id, recorded_at desc);

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  country_code text references public.countries(code),
  currency_code text references public.currencies(code),
  percent_off numeric(5,2) check (percent_off is null or (percent_off > 0 and percent_off <= 100)),
  amount_off_minor bigint check (amount_off_minor is null or amount_off_minor > 0),
  is_active boolean not null default true,
  priority integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotions_valid_dates check (ends_at > starts_at),
  constraint promotions_one_discount check (
    (percent_off is not null and amount_off_minor is null)
    or (percent_off is null and amount_off_minor is not null)
  )
);
create unique index promotions_slug_lower_uidx on public.promotions(lower(slug));
create index promotions_active_dates_idx on public.promotions(is_active, starts_at, ends_at);

create table public.promotion_products (
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (promotion_id, product_id)
);
create index promotion_products_product_idx on public.promotion_products(product_id);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  description text,
  starts_at timestamptz,
  ends_at timestamptz,
  percent_off numeric(5,2) check (percent_off is null or (percent_off > 0 and percent_off <= 100)),
  amount_off_minor bigint check (amount_off_minor is null or amount_off_minor > 0),
  currency_code text references public.currencies(code),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  max_redemptions_per_user integer not null default 1 check (max_redemptions_per_user > 0),
  minimum_order_minor bigint not null default 0 check (minimum_order_minor >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coupons_valid_dates check (ends_at is null or starts_at is null or ends_at > starts_at),
  constraint coupons_one_discount check (
    (percent_off is not null and amount_off_minor is null)
    or (percent_off is null and amount_off_minor is not null)
  )
);
create unique index coupons_code_lower_uidx on public.coupons(lower(code));

create table public.coupon_products (
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (coupon_id, product_id)
);

create table public.catalog_collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  banner_path text,
  is_published boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_collections_valid_dates check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create unique index catalog_collections_slug_lower_uidx on public.catalog_collections(lower(slug));

create table public.collection_games (
  collection_id uuid not null references public.catalog_collections(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (collection_id, game_id)
);

create table public.collection_products (
  collection_id uuid not null references public.catalog_collections(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (collection_id, product_id)
);

-- Preferencias explícitas, útiles para cold start.
create table public.user_preferred_genres (
  user_id uuid not null references auth.users(id) on delete cascade,
  genre_id uuid not null references public.genres(id) on delete cascade,
  preference_weight numeric(5,2) not null default 1 check (preference_weight between -10 and 10),
  created_at timestamptz not null default now(),
  primary key (user_id, genre_id)
);

create table public.user_preferred_tags (
  user_id uuid not null references auth.users(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  preference_weight numeric(5,2) not null default 1 check (preference_weight between -10 and 10),
  created_at timestamptz not null default now(),
  primary key (user_id, tag_id)
);

create table public.user_platforms (
  user_id uuid not null references auth.users(id) on delete cascade,
  platform_id uuid not null references public.platforms(id) on delete cascade,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, platform_id)
);

create table public.user_price_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  currency_code text references public.currencies(code),
  preferred_min_minor bigint check (preferred_min_minor is null or preferred_min_minor >= 0),
  preferred_max_minor bigint check (preferred_max_minor is null or preferred_max_minor >= 0),
  prefers_discounts boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint user_price_preferences_range check (
    preferred_min_minor is null or preferred_max_minor is null or preferred_max_minor >= preferred_min_minor
  )
);

-- Wishlist y carrito. Para invitados conviene habilitar Anonymous Sign-Ins.
create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  notify_on_sale boolean not null default true,
  target_price_minor bigint check (target_price_minor is null or target_price_minor >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, game_id)
);
create index wishlist_items_user_created_idx on public.wishlist_items(user_id, created_at desc);
create index wishlist_items_game_idx on public.wishlist_items(game_id);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status public.cart_status not null default 'active',
  country_code text references public.countries(code),
  currency_code text not null references public.currencies(code),
  expires_at timestamptz,
  converted_order_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index carts_one_active_per_user_uidx on public.carts(user_id) where status = 'active';
create index carts_user_status_idx on public.carts(user_id, status);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null default 1 check (quantity between 1 and 100),
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, product_id)
);
create index cart_items_cart_idx on public.cart_items(cart_id);

-- Pedidos. El navegador NUNCA debe poder cambiar un pedido a paid.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number bigint generated by default as identity unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  status public.order_status not null default 'draft',
  country_code text not null references public.countries(code),
  currency_code text not null references public.currencies(code),
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  coupon_code_snapshot text,
  billing_email_snapshot text,
  billing_name_snapshot text,
  idempotency_key text unique,
  paid_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_total_consistency check (total_minor = greatest(subtotal_minor - discount_minor + tax_minor, 0))
);

alter table public.carts add constraint carts_converted_order_fk
  foreign key (converted_order_id) references public.orders(id) on delete set null;
create index orders_user_created_idx on public.orders(user_id, created_at desc);
create index orders_status_created_idx on public.orders(status, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  primary_game_id uuid references public.games(id) on delete set null,
  sku_snapshot text not null,
  product_name_snapshot text not null,
  product_type_snapshot public.product_type not null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  unit_discount_minor bigint not null default 0 check (unit_discount_minor >= 0),
  unit_tax_minor bigint not null default 0 check (unit_tax_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint order_item_line_consistency check (
    line_total_minor = greatest((unit_price_minor - unit_discount_minor + unit_tax_minor) * quantity, 0)
  )
);
create index order_items_order_idx on public.order_items(order_id);
create index order_items_product_idx on public.order_items(product_id);

-- No guardar PAN/CVV/datos de tarjeta. Solo identificadores del proveedor.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  provider text not null,
  status public.payment_status not null default 'created',
  amount_minor bigint not null check (amount_minor >= 0),
  currency_code text not null references public.currencies(code),
  provider_payment_id text,
  provider_checkout_id text,
  provider_customer_id text,
  failure_code text,
  failure_message text,
  processed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payments_provider_payment_uidx on public.payments(provider, provider_payment_id)
  where provider_payment_id is not null;
create index payments_order_idx on public.payments(order_id);
create index payments_status_idx on public.payments(status, created_at desc);

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  payment_id uuid references public.payments(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  signature_valid boolean,
  payload jsonb not null,
  processed_at timestamptz,
  processing_error text,
  received_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);
create index payment_events_unprocessed_idx on public.payment_events(received_at) where processed_at is null;

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  payment_id uuid references public.payments(id) on delete set null,
  requested_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  status public.refund_status not null default 'requested',
  reason text,
  amount_minor bigint not null check (amount_minor > 0),
  currency_code text not null references public.currencies(code),
  provider_refund_id text unique,
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);
create index refunds_order_idx on public.refunds(order_id);

create table public.refund_items (
  refund_id uuid not null references public.refunds(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now(),
  primary key (refund_id, order_item_id)
);

create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  discount_minor bigint not null check (discount_minor >= 0),
  redeemed_at timestamptz not null default now(),
  unique (coupon_id, order_id)
);
create index coupon_redemptions_user_coupon_idx on public.coupon_redemptions(user_id, coupon_id);

-- Biblioteca y fulfillment.
create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  game_id uuid not null references public.games(id) on delete restrict,
  source_product_id uuid references public.products(id) on delete set null,
  order_item_id uuid references public.order_items(id) on delete set null,
  status public.entitlement_status not null default 'active',
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);
create unique index entitlements_one_active_game_per_user_uidx
  on public.entitlements(user_id, game_id) where status = 'active';
create index entitlements_user_status_idx on public.entitlements(user_id, status);
create index entitlements_game_idx on public.entitlements(game_id);

-- encrypted_key debe ser ciphertext creado por backend/Edge Function.
create table public.license_keys (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  platform_id uuid references public.platforms(id) on delete set null,
  country_code text references public.countries(code),
  encrypted_key text not null,
  key_fingerprint text not null unique,
  status public.license_key_status not null default 'available',
  imported_at timestamptz not null default now(),
  reserved_at timestamptz,
  assigned_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);
create index license_keys_available_idx on public.license_keys(product_id, platform_id) where status = 'available';

create table public.license_allocations (
  id uuid primary key default gen_random_uuid(),
  license_key_id uuid not null unique references public.license_keys(id) on delete restrict,
  entitlement_id uuid not null unique references public.entitlements(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  allocated_at timestamptz not null default now(),
  revealed_at timestamptz,
  reveal_count integer not null default 0 check (reveal_count >= 0)
);

create table public.download_assets (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  version text not null,
  storage_path text not null unique,
  file_name text not null,
  content_type text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  checksum_sha256 text,
  is_active boolean not null default true,
  release_notes text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index download_assets_game_idx on public.download_assets(game_id, is_active);

create table public.download_asset_platforms (
  download_asset_id uuid not null references public.download_assets(id) on delete cascade,
  platform_id uuid not null references public.platforms(id) on delete cascade,
  primary key (download_asset_id, platform_id)
);

create table public.download_events (
  id bigint generated by default as identity primary key,
  user_id uuid not null references auth.users(id) on delete restrict,
  entitlement_id uuid not null references public.entitlements(id) on delete restrict,
  download_asset_id uuid not null references public.download_assets(id) on delete restrict,
  ip_hash text,
  user_agent text,
  downloaded_at timestamptz not null default now()
);
create index download_events_user_time_idx on public.download_events(user_id, downloaded_at desc);

-- Comunidad.
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  title text check (char_length(title) <= 150),
  body text check (char_length(body) <= 10000),
  status public.review_status not null default 'pending',
  verified_purchase boolean not null default false,
  helpful_count integer not null default 0 check (helpful_count >= 0),
  unhelpful_count integer not null default 0 check (unhelpful_count >= 0),
  moderation_note text,
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, game_id)
);
create index reviews_game_status_idx on public.reviews(game_id, status, created_at desc);

create table public.review_votes (
  review_id uuid not null references public.reviews(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_helpful boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (review_id, user_id)
);

create table public.review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  reported_by uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  details text,
  status public.report_status not null default 'open',
  resolved_by uuid references auth.users(id) on delete set null,
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (review_id, reported_by)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_type public.notification_type not null,
  title text not null,
  body text,
  action_url text,
  metadata jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_unread_idx on public.notifications(user_id, created_at desc) where read_at is null;

-- Auditoría y patrón outbox para tareas/eventos confiables.
create table public.audit_log (
  id bigint generated by default as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  request_id uuid,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index audit_log_entity_idx on public.audit_log(entity_type, entity_id, created_at desc);

create table public.outbox_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  aggregate_type text not null,
  aggregate_id text not null,
  payload jsonb not null,
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  processed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index outbox_events_pending_idx on public.outbox_events(available_at, created_at) where processed_at is null;

commit;
-- ============================================================================
-- 02_recommendations.sql | Eventos, modelos, embeddings, RPC y triggers
-- Ejecutar después de 01_commerce.sql.
-- Los vectores usan 384 dimensiones (p. ej. gte-small).
-- ============================================================================
begin;

-- Solicitudes e impresiones: permiten medir qué se mostró, posición y modelo.
create table public.recommendation_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  session_id uuid,
  surface public.recommendation_surface not null,
  model_version text,
  experiment_id uuid,
  variant_key text,
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index recommendation_requests_user_time_idx on public.recommendation_requests(user_id, created_at desc);

create table public.recommendation_impressions (
  id bigint generated by default as identity primary key,
  request_id uuid not null references public.recommendation_requests(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  game_id uuid not null references public.games(id) on delete cascade,
  rank integer not null check (rank > 0),
  score numeric(18,8),
  source public.recommendation_source not null,
  reason_code text,
  displayed_at timestamptz not null default now(),
  unique (request_id, game_id)
);
create index recommendation_impressions_user_time_idx on public.recommendation_impressions(user_id, displayed_at desc);
create index recommendation_impressions_game_time_idx on public.recommendation_impressions(game_id, displayed_at desc);

create table public.interaction_events (
  id bigint generated by default as identity primary key,
  event_id uuid not null default gen_random_uuid() unique,
  user_id uuid references auth.users(id) on delete set null,
  session_id uuid,
  anonymous_id uuid,
  game_id uuid references public.games(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  event_type public.interaction_type not null,
  event_value numeric(18,6),
  surface text,
  position integer check (position is null or position > 0),
  recommendation_request_id uuid references public.recommendation_requests(id) on delete set null,
  model_version text,
  experiment_id uuid,
  context jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  constraint interaction_has_subject check (
    game_id is not null or product_id is not null or event_type = 'search'
  )
);
create index interaction_events_user_time_idx on public.interaction_events(user_id, occurred_at desc);
create index interaction_events_game_time_idx on public.interaction_events(game_id, occurred_at desc);
create index interaction_events_type_time_idx on public.interaction_events(event_type, occurred_at desc);
create index interaction_events_request_idx on public.interaction_events(recommendation_request_id);
create index interaction_events_context_gin_idx on public.interaction_events using gin(context);

-- Agregado preparado para exportar una matriz usuario-item a Implicit ALS/BPR.
create table public.user_game_interaction_scores (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  implicit_score numeric(18,6) not null default 0,
  event_count integer not null default 0 check (event_count >= 0),
  view_count integer not null default 0 check (view_count >= 0),
  purchase_count integer not null default 0 check (purchase_count >= 0),
  play_minutes bigint not null default 0 check (play_minutes >= 0),
  last_event_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
create index user_game_scores_user_idx on public.user_game_interaction_scores(user_id, implicit_score desc);
create index user_game_scores_game_idx on public.user_game_interaction_scores(game_id, implicit_score desc);

create table public.game_play_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id uuid not null references public.games(id) on delete cascade,
  platform_id uuid references public.platforms(id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_minutes integer generated always as (
    case when ended_at is null then null
    else greatest(floor(extract(epoch from (ended_at - started_at)) / 60)::integer, 0) end
  ) stored,
  metadata jsonb not null default '{}'::jsonb,
  constraint game_play_sessions_valid_time check (ended_at is null or ended_at >= started_at)
);
create index game_play_sessions_user_game_idx on public.game_play_sessions(user_id, game_id, started_at desc);

-- Embeddings de contenido y de usuario. No mezclar modelos/versiones.
create table public.game_embeddings (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  model_name text not null,
  model_version text not null,
  embedding extensions.vector(384) not null,
  source_text text,
  content_hash text,
  generated_at timestamptz not null default now(),
  unique (game_id, model_name, model_version)
);
create index game_embeddings_game_idx on public.game_embeddings(game_id);
create index game_embeddings_hnsw_cosine_idx on public.game_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

create table public.user_embeddings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  model_name text not null,
  model_version text not null,
  embedding extensions.vector(384) not null,
  source_event_count integer not null default 0 check (source_event_count >= 0),
  generated_at timestamptz not null default now(),
  unique (user_id, model_name, model_version)
);
create index user_embeddings_user_idx on public.user_embeddings(user_id);
create index user_embeddings_hnsw_cosine_idx on public.user_embeddings
  using hnsw (embedding extensions.vector_cosine_ops);

create table public.game_popularity_daily (
  id bigint generated by default as identity primary key,
  day date not null,
  game_id uuid not null references public.games(id) on delete cascade,
  country_code text references public.countries(code),
  platform_id uuid references public.platforms(id) on delete set null,
  impressions bigint not null default 0 check (impressions >= 0),
  views bigint not null default 0 check (views >= 0),
  wishlists bigint not null default 0 check (wishlists >= 0),
  carts bigint not null default 0 check (carts >= 0),
  purchases bigint not null default 0 check (purchases >= 0),
  refunds bigint not null default 0 check (refunds >= 0),
  play_minutes bigint not null default 0 check (play_minutes >= 0),
  popularity_score numeric(18,8) not null default 0,
  unique nulls not distinct (day, game_id, country_code, platform_id)
);
create index game_popularity_daily_lookup_idx
  on public.game_popularity_daily(country_code, platform_id, day desc, popularity_score desc);

create table public.recommendation_models (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  version text not null,
  model_type text not null,
  status public.model_status not null default 'training',
  parameters jsonb not null default '{}'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  artifact_uri text,
  trained_from timestamptz,
  trained_to timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  promoted_at timestamptz,
  unique (name, version)
);

create table public.recommendation_runs (
  id uuid primary key default gen_random_uuid(),
  model_id uuid references public.recommendation_models(id) on delete set null,
  run_type text not null,
  status text not null check (status in ('queued','running','succeeded','failed','cancelled')),
  started_at timestamptz,
  finished_at timestamptz,
  parameters jsonb not null default '{}'::jsonb,
  metrics jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now()
);

create table public.user_recommendations (
  id bigint generated by default as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  surface public.recommendation_surface not null,
  game_id uuid not null references public.games(id) on delete cascade,
  rank integer not null check (rank > 0),
  final_score numeric(18,8) not null,
  collaborative_score numeric(18,8),
  content_score numeric(18,8),
  popularity_score numeric(18,8),
  business_score numeric(18,8),
  source public.recommendation_source not null default 'hybrid',
  reason_code text,
  reason_data jsonb not null default '{}'::jsonb,
  model_id uuid references public.recommendation_models(id) on delete set null,
  run_id uuid references public.recommendation_runs(id) on delete set null,
  generated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (user_id, surface, game_id, generated_at)
);
create index user_recommendations_serving_idx
  on public.user_recommendations(user_id, surface, expires_at, rank);

-- Experimentos A/B.
create table public.experiments (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  status public.experiment_status not null default 'draft',
  starts_at timestamptz,
  ends_at timestamptz,
  allocation_percent numeric(5,2) not null default 100 check (allocation_percent > 0 and allocation_percent <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint experiments_valid_dates check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table public.experiment_variants (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  variant_key text not null,
  name text not null,
  weight numeric(8,4) not null check (weight > 0),
  configuration jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (experiment_id, variant_key)
);

create table public.experiment_assignments (
  experiment_id uuid not null references public.experiments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  variant_id uuid not null references public.experiment_variants(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (experiment_id, user_id)
);

alter table public.recommendation_requests add constraint recommendation_requests_experiment_fk
  foreign key (experiment_id) references public.experiments(id) on delete set null;
alter table public.interaction_events add constraint interaction_events_experiment_fk
  foreign key (experiment_id) references public.experiments(id) on delete set null;

-- ---------------------------------------------------------------------------
-- TRIGGERS DE updated_at
-- ---------------------------------------------------------------------------
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles','user_private_profiles','user_devices','notification_preferences',
    'companies','franchises','genres','tags','platforms','game_modes',
    'game_features_catalog','games','game_localizations','game_system_requirements',
    'game_regions','products','product_regions','regional_prices','promotions',
    'coupons','catalog_collections','user_price_preferences','carts','cart_items',
    'orders','payments','download_assets','reviews','review_votes','experiments'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      table_name || '_set_updated_at', table_name
    );
  end loop;
end;
$$;

-- Auth -> perfil. Los códigos inválidos no bloquean el registro.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  selected_country text;
  selected_language text;
  selected_currency text;
begin
  select c.code into selected_country from public.countries c
  where c.code = upper(new.raw_user_meta_data ->> 'country_code') and c.is_active limit 1;
  if selected_country is null then
    select c.code into selected_country from public.countries c where c.code = 'PE' limit 1;
  end if;

  select l.code into selected_language from public.languages l
  where lower(l.code) = lower(new.raw_user_meta_data ->> 'language_code') and l.is_active limit 1;
  if selected_language is null then
    select l.code into selected_language from public.languages l where l.code = 'es' limit 1;
  end if;

  select c.code into selected_currency from public.currencies c
  where c.code = upper(new.raw_user_meta_data ->> 'currency_code') and c.is_active limit 1;
  if selected_currency is null then
    select c.code into selected_currency from public.currencies c where c.code = 'PEN' limit 1;
  end if;

  insert into public.profiles(id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name',''),
      nullif(new.raw_user_meta_data ->> 'full_name',''),
      nullif(split_part(coalesce(new.email,''),'@',1),''),
      'Jugador'
    )
  ) on conflict (id) do nothing;

  insert into public.user_private_profiles(
    user_id,country_code,preferred_language_code,preferred_currency_code
  ) values (new.id,selected_country,selected_language,selected_currency)
  on conflict (user_id) do nothing;

  insert into public.user_roles(user_id,role) values (new.id,'customer')
  on conflict (user_id,role) do nothing;
  insert into public.user_account_status(user_id) values (new.id)
  on conflict (user_id) do nothing;
  insert into public.notification_preferences(user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Búsqueda FTS.
create or replace function public.update_game_search_vector()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.search_vector :=
      setweight(to_tsvector('simple',extensions.unaccent(coalesce(new.default_title,''))),'A')
    || setweight(to_tsvector('simple',extensions.unaccent(coalesce(new.short_description,''))),'B')
    || setweight(to_tsvector('simple',extensions.unaccent(coalesce(new.description,''))),'C');
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end;
$$;
create trigger games_update_search_vector before insert or update of default_title,short_description,description,status
on public.games for each row execute function public.update_game_search_vector();

-- Historial de precios.
create or replace function public.log_regional_price_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT'
     or new.amount_minor is distinct from old.amount_minor
     or new.compare_at_amount_minor is distinct from old.compare_at_amount_minor then
    insert into public.price_history(
      regional_price_id,product_id,country_code,currency_code,
      amount_minor,compare_at_amount_minor,changed_by
    ) values (
      new.id,new.product_id,new.country_code,new.currency_code,
      new.amount_minor,new.compare_at_amount_minor,(select auth.uid())
    );
  end if;
  return new;
end;
$$;
create trigger regional_prices_log_history after insert or update on public.regional_prices
for each row execute function public.log_regional_price_history();

-- Protege columnas de moderación y calcula compra verificada.
create or replace function public.enforce_review_integrity()
returns trigger language plpgsql set search_path = '' as $$
declare
  privileged boolean := coalesce((select private.can_moderate_reviews()),false)
    or current_user in ('postgres','service_role');
begin
  if tg_op = 'INSERT' then
    new.verified_purchase := exists (
      select 1 from public.entitlements e
      where e.user_id = new.user_id and e.game_id = new.game_id and e.status = 'active'
    );
    if not privileged then
      new.user_id := (select auth.uid());
      new.status := 'pending';
      new.moderation_note := null;
      new.moderated_by := null;
      new.moderated_at := null;
    end if;
  elsif not privileged then
    new.user_id := old.user_id;
    new.game_id := old.game_id;
    new.status := old.status;
    new.verified_purchase := old.verified_purchase;
    new.moderation_note := old.moderation_note;
    new.moderated_by := old.moderated_by;
    new.moderated_at := old.moderated_at;
  end if;
  return new;
end;
$$;
create trigger reviews_enforce_integrity before insert or update on public.reviews
for each row execute function public.enforce_review_integrity();

create or replace function public.refresh_game_review_stats()
returns trigger language plpgsql security definer set search_path = '' as $$
declare affected_game_id uuid;
begin
  if tg_op = 'DELETE' then affected_game_id := old.game_id; else affected_game_id := new.game_id; end if;
  update public.games g set
    average_rating = coalesce((select round(avg(r.rating)::numeric,2) from public.reviews r
      where r.game_id = affected_game_id and r.status = 'published'),0),
    review_count = (select count(*)::integer from public.reviews r
      where r.game_id = affected_game_id and r.status = 'published')
  where g.id = affected_game_id;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
create trigger reviews_refresh_game_stats after insert or update or delete on public.reviews
for each row execute function public.refresh_game_review_stats();

create or replace function public.refresh_review_vote_counts()
returns trigger language plpgsql security definer set search_path = '' as $$
declare affected_review_id uuid;
begin
  if tg_op = 'DELETE' then affected_review_id := old.review_id; else affected_review_id := new.review_id; end if;
  update public.reviews r set
    helpful_count = (select count(*)::integer from public.review_votes v where v.review_id=affected_review_id and v.is_helpful),
    unhelpful_count = (select count(*)::integer from public.review_votes v where v.review_id=affected_review_id and not v.is_helpful)
  where r.id = affected_review_id;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
create trigger review_votes_refresh_counts after insert or update or delete on public.review_votes
for each row execute function public.refresh_review_vote_counts();

-- Solo estos eventos son aceptables desde un cliente normal.
create or replace function private.is_client_interaction(event_kind public.interaction_type)
returns boolean language sql immutable set search_path = '' as $$
  select event_kind = any(array[
    'impression'::public.interaction_type,'game_view'::public.interaction_type,
    'search'::public.interaction_type,'search_click'::public.interaction_type,
    'trailer_play'::public.interaction_type,'wishlist_add'::public.interaction_type,
    'wishlist_remove'::public.interaction_type,'cart_add'::public.interaction_type,
    'cart_remove'::public.interaction_type,'play_session'::public.interaction_type,
    'hide_recommendation'::public.interaction_type
  ]);
$$;

-- Baseline colaborativo online. A gran escala, reemplazar por un pipeline batch.
create or replace function public.apply_interaction_score()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  delta numeric(18,6);
  view_inc integer := 0;
  purchase_inc integer := 0;
  minutes_inc bigint := 0;
begin
  if new.user_id is null or new.game_id is null then return new; end if;
  delta := case new.event_type
    when 'impression' then 0.05 when 'game_view' then 0.50
    when 'search_click' then 0.75 when 'trailer_play' then 1.00
    when 'wishlist_add' then 3.00 when 'wishlist_remove' then -2.00
    when 'cart_add' then 5.00 when 'cart_remove' then -2.00
    when 'purchase' then 10.00 when 'download' then 6.00
    when 'play_session' then 6.00 when 'review_positive' then 8.00
    when 'review_negative' then -5.00 when 'refund' then -10.00
    when 'hide_recommendation' then -8.00 else 0 end;
  view_inc := case when new.event_type='game_view' then 1 else 0 end;
  purchase_inc := case when new.event_type='purchase' then 1 else 0 end;
  minutes_inc := case when new.event_type='play_session' then greatest(coalesce(new.event_value,0)::bigint,0) else 0 end;

  insert into public.user_game_interaction_scores(
    user_id,game_id,implicit_score,event_count,view_count,purchase_count,
    play_minutes,last_event_at,updated_at
  ) values (
    new.user_id,new.game_id,delta,1,view_inc,purchase_inc,minutes_inc,new.occurred_at,now()
  ) on conflict (user_id,game_id) do update set
    implicit_score = public.user_game_interaction_scores.implicit_score + excluded.implicit_score,
    event_count = public.user_game_interaction_scores.event_count + 1,
    view_count = public.user_game_interaction_scores.view_count + excluded.view_count,
    purchase_count = public.user_game_interaction_scores.purchase_count + excluded.purchase_count,
    play_minutes = public.user_game_interaction_scores.play_minutes + excluded.play_minutes,
    last_event_at = greatest(public.user_game_interaction_scores.last_event_at,excluded.last_event_at),
    updated_at = now();
  return new;
end;
$$;
create trigger interaction_events_apply_score after insert on public.interaction_events
for each row execute function public.apply_interaction_score();

-- Eventos confiables para workers.
create or replace function public.order_status_to_outbox()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.outbox_events(event_type,aggregate_type,aggregate_id,payload)
    values (
      case new.status
        when 'paid' then 'ORDER_PAID'
        when 'completed' then 'ORDER_COMPLETED'
        when 'cancelled' then 'ORDER_CANCELLED'
        when 'refunded' then 'ORDER_REFUNDED'
        else 'ORDER_STATUS_CHANGED'
      end,
      'order',new.id::text,
      jsonb_build_object('order_id',new.id,'user_id',new.user_id,'old_status',old.status,'new_status',new.status)
    );
  end if;
  return new;
end;
$$;
create trigger orders_to_outbox after update of status on public.orders
for each row execute function public.order_status_to_outbox();

-- ---------------------------------------------------------------------------
-- RPC PÚBLICAS
-- ---------------------------------------------------------------------------
create or replace function public.search_games(
  search_text text,result_limit integer default 20,result_offset integer default 0
) returns table (
  game_id uuid,slug text,title text,short_description text,cover_path text,
  release_date date,average_rating numeric,score real
) language sql stable security invoker set search_path = '' as $$
  with q as (
    select websearch_to_tsquery('simple',extensions.unaccent(trim(search_text))) tsq,
           extensions.unaccent(trim(search_text)) clean
  )
  select g.id,g.slug,g.default_title,g.short_description,g.cover_path,g.release_date,g.average_rating,
    (ts_rank_cd(g.search_vector,q.tsq)*0.75
      + extensions.similarity(extensions.unaccent(g.default_title),q.clean)*0.25)::real
  from public.games g cross join q
  where g.status='published' and nullif(q.clean,'') is not null
    and (g.search_vector @@ q.tsq
      or extensions.similarity(extensions.unaccent(g.default_title),q.clean)>0.15)
  order by 8 desc,g.popularity_score desc,g.default_title
  limit least(greatest(result_limit,1),100) offset greatest(result_offset,0);
$$;

create or replace function public.get_or_create_active_cart(
  requested_currency text default 'PEN',requested_country text default 'PE'
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare current_user_id uuid := (select auth.uid()); cart_id uuid;
begin
  if current_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  select c.id into cart_id from public.carts c
    where c.user_id=current_user_id and c.status='active' limit 1;
  if cart_id is not null then return cart_id; end if;
  begin
    insert into public.carts(user_id,currency_code,country_code)
    values(current_user_id,upper(requested_currency),upper(requested_country)) returning id into cart_id;
  exception when unique_violation then
    select c.id into cart_id from public.carts c
      where c.user_id=current_user_id and c.status='active' limit 1;
  end;
  return cart_id;
end;
$$;

create or replace function public.record_interaction(
  interaction public.interaction_type,target_game_id uuid default null,
  target_product_id uuid default null,interaction_session_id uuid default null,
  interaction_value numeric default null,interaction_surface text default null,
  interaction_position integer default null,rec_request_id uuid default null,
  interaction_context jsonb default '{}'::jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare current_user_id uuid := (select auth.uid()); new_event_id uuid;
begin
  if current_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  if not private.is_client_interaction(interaction) and not coalesce(private.is_staff(),false) then
    raise exception 'SERVER_EVENT_REQUIRED';
  end if;
  insert into public.interaction_events(
    user_id,session_id,game_id,product_id,event_type,event_value,
    surface,position,recommendation_request_id,context
  ) values (
    current_user_id,interaction_session_id,target_game_id,target_product_id,interaction,
    interaction_value,interaction_surface,interaction_position,rec_request_id,
    coalesce(interaction_context,'{}'::jsonb)
  ) returning event_id into new_event_id;
  return new_event_id;
end;
$$;

-- Implementaciones privadas para no exponer las tablas de embeddings.
create or replace function private.match_games_impl(
  query_embedding extensions.vector(384),embedding_model_name text default 'gte-small',
  embedding_model_version text default '1',match_threshold real default 0.30,
  match_count integer default 20,filter_platform_id uuid default null,
  filter_country_code text default null,exclude_owned boolean default true
) returns table (
  game_id uuid,slug text,title text,cover_path text,release_date date,
  average_rating numeric,similarity real
) language sql stable security definer set search_path = '' as $$
  select g.id,g.slug,g.default_title,g.cover_path,g.release_date,g.average_rating,
         (1-(ge.embedding OPERATOR(extensions.<=>) query_embedding))::real
  from public.game_embeddings ge join public.games g on g.id=ge.game_id
  where ge.model_name=embedding_model_name and ge.model_version=embedding_model_version
    and g.status='published'
    and 1-(ge.embedding OPERATOR(extensions.<=>) query_embedding)>=match_threshold
    and (filter_platform_id is null or exists (
      select 1 from public.game_platforms gp where gp.game_id=g.id and gp.platform_id=filter_platform_id))
    and (filter_country_code is null or not exists (
      select 1 from public.game_regions gr where gr.game_id=g.id
        and gr.country_code=upper(filter_country_code) and not gr.is_available))
    and (not exclude_owned or (select auth.uid()) is null or not exists (
      select 1 from public.entitlements e where e.user_id=(select auth.uid())
        and e.game_id=g.id and e.status='active'))
  order by ge.embedding OPERATOR(extensions.<=>) query_embedding
  limit least(greatest(match_count,1),100);
$$;

create or replace function public.match_games(
  query_embedding extensions.vector(384),embedding_model_name text default 'gte-small',
  embedding_model_version text default '1',match_threshold real default 0.30,
  match_count integer default 20,filter_platform_id uuid default null,
  filter_country_code text default null,exclude_owned boolean default true
) returns table (
  game_id uuid,slug text,title text,cover_path text,release_date date,
  average_rating numeric,similarity real
) language sql stable security invoker set search_path = '' as $$
  select * from private.match_games_impl(query_embedding,embedding_model_name,
    embedding_model_version,match_threshold,match_count,filter_platform_id,
    filter_country_code,exclude_owned);
$$;

create or replace function private.similar_games_impl(
  source_game_id uuid,embedding_model_name text default 'gte-small',
  embedding_model_version text default '1',match_count integer default 20
) returns table (
  game_id uuid,slug text,title text,cover_path text,average_rating numeric,similarity real
) language sql stable security definer set search_path = '' as $$
  with source_embedding as (
    select ge.embedding from public.game_embeddings ge
    where ge.game_id=source_game_id and ge.model_name=embedding_model_name
      and ge.model_version=embedding_model_version limit 1
  )
  select g.id,g.slug,g.default_title,g.cover_path,g.average_rating,
         (1-(ge.embedding OPERATOR(extensions.<=>) se.embedding))::real
  from source_embedding se join public.game_embeddings ge
    on ge.model_name=embedding_model_name and ge.model_version=embedding_model_version
  join public.games g on g.id=ge.game_id
  where g.status='published' and g.id<>source_game_id
  order by ge.embedding OPERATOR(extensions.<=>) se.embedding
  limit least(greatest(match_count,1),100);
$$;

create or replace function public.similar_games(
  source_game_id uuid,embedding_model_name text default 'gte-small',
  embedding_model_version text default '1',match_count integer default 20
) returns table (
  game_id uuid,slug text,title text,cover_path text,average_rating numeric,similarity real
) language sql stable security invoker set search_path = '' as $$
  select * from private.similar_games_impl(source_game_id,embedding_model_name,
    embedding_model_version,match_count);
$$;

create or replace function public.get_recommendations(
  requested_surface public.recommendation_surface default 'home',result_limit integer default 20
) returns table (
  game_id uuid,slug text,title text,cover_path text,score numeric,
  source public.recommendation_source,reason_code text
) language sql stable security invoker set search_path = '' as $$
  with personal as (
    select ur.game_id,g.slug,g.default_title title,g.cover_path,ur.final_score score,
      ur.source,ur.reason_code,ur.rank
    from public.user_recommendations ur join public.games g on g.id=ur.game_id
    where ur.user_id=(select auth.uid()) and ur.surface=requested_surface
      and ur.expires_at>now() and g.status='published'
      and not exists (select 1 from public.entitlements e
        where e.user_id=(select auth.uid()) and e.game_id=ur.game_id and e.status='active')
    order by ur.rank limit least(greatest(result_limit,1),100)
  ), fallback as (
    select g.id,g.slug,g.default_title,g.cover_path,g.popularity_score,
      'popular'::public.recommendation_source,'POPULAR_FALLBACK'::text,
      row_number() over(order by g.popularity_score desc,g.release_date desc nulls last)
    from public.games g where g.status='published'
      and not exists(select 1 from personal p where p.game_id=g.id)
      and ((select auth.uid()) is null or not exists(select 1 from public.entitlements e
        where e.user_id=(select auth.uid()) and e.game_id=g.id and e.status='active'))
  ), combined as (
    select * from personal union all select * from fallback
  )
  select c.game_id,c.slug,c.title,c.cover_path,c.score,c.source,c.reason_code
  from combined c
  order by case when c.reason_code='POPULAR_FALLBACK' then 1 else 0 end,c.rank
  limit least(greatest(result_limit,1),100);
$$;

create or replace function private.can_download_storage_object(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.download_assets da
    join public.entitlements e on e.game_id=da.game_id
    where da.storage_path=object_name and da.is_active
      and e.user_id=(select auth.uid()) and e.status='active'
      and (e.expires_at is null or e.expires_at>now())
  );
$$;

commit;
-- ============================================================================
-- 03_security.sql | Row Level Security, permisos y endurecimiento de API
-- Ejecutar después de 02_recommendations.sql.
-- ============================================================================
begin;

-- Helpers SECURITY DEFINER sin tablas expuestas ni parámetros controlables en SQL dinámico.
create or replace function private.game_is_public(p_game_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.games g where g.id=p_game_id and g.status='published');
$$;

create or replace function private.product_is_public(p_product_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.products p where p.id=p_product_id and p.status='active'
    and (p.release_at is null or p.release_at<=now()));
$$;

create or replace function private.collection_is_public(p_collection_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.catalog_collections c where c.id=p_collection_id
    and c.is_published and (c.starts_at is null or c.starts_at<=now())
    and (c.ends_at is null or c.ends_at>now()));
$$;

create or replace function private.cart_is_owned(p_cart_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.carts c where c.id=p_cart_id and c.user_id=(select auth.uid()));
$$;

create or replace function private.order_is_owned(p_order_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.orders o where o.id=p_order_id and o.user_id=(select auth.uid()));
$$;

create or replace function private.review_is_visible(p_review_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.reviews r where r.id=p_review_id
    and (r.status='published' or r.user_id=(select auth.uid()) or private.can_moderate_reviews()));
$$;

-- Habilitar RLS en TODAS las tablas de public creadas por este esquema.
do $$
declare t text;
begin
  foreach t in array array[
'countries','currencies','languages','profiles','user_private_profiles','user_account_status','user_roles','user_consents','user_devices','notification_preferences','companies','franchises','genres','tags','platforms','game_modes','game_features_catalog','games','game_localizations','game_companies','game_genres','game_tags','game_platforms','game_languages','game_mode_assignments','game_feature_assignments','game_age_ratings','game_system_requirements','game_media','game_links','game_regions','products','product_games','product_platforms','product_regions','regional_prices','price_history','promotions','promotion_products','coupons','coupon_products','catalog_collections','collection_games','collection_products','user_preferred_genres','user_preferred_tags','user_platforms','user_price_preferences','wishlist_items','carts','cart_items','orders','order_items','payments','payment_events','refunds','refund_items','coupon_redemptions','entitlements','license_keys','license_allocations','download_assets','download_asset_platforms','download_events','reviews','review_votes','review_reports','notifications','audit_log','outbox_events','recommendation_requests','recommendation_impressions','interaction_events','user_game_interaction_scores','game_play_sessions','game_embeddings','user_embeddings','game_popularity_daily','recommendation_models','recommendation_runs','user_recommendations','experiments','experiment_variants','experiment_assignments'
] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- Usuarios y RBAC.
create policy profiles_read on public.profiles for select using (
  visibility='public' or id=(select auth.uid()) or private.is_staff()
);
create policy profiles_insert_own on public.profiles for insert to authenticated with check (id=(select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id=(select auth.uid()) or private.is_staff()) with check (id=(select auth.uid()) or private.is_staff());
create policy profiles_delete_own on public.profiles for delete to authenticated using (id=(select auth.uid()) or private.has_any_role(array['admin'::public.app_role]));

create policy private_profiles_own on public.user_private_profiles for all to authenticated
  using (user_id=(select auth.uid()) or private.is_staff())
  with check (user_id=(select auth.uid()) or private.is_staff());
create policy account_status_read on public.user_account_status for select to authenticated
  using (user_id=(select auth.uid()) or private.is_staff());
create policy account_status_staff on public.user_account_status for all to authenticated
  using (private.has_any_role(array['support'::public.app_role,'admin'::public.app_role]))
  with check (private.has_any_role(array['support'::public.app_role,'admin'::public.app_role]));
create policy roles_read on public.user_roles for select to authenticated
  using (user_id=(select auth.uid()) or private.has_any_role(array['admin'::public.app_role]));
create policy roles_admin on public.user_roles for all to authenticated
  using (private.has_any_role(array['admin'::public.app_role]))
  with check (private.has_any_role(array['admin'::public.app_role]));

create policy user_consents_own on public.user_consents for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy user_devices_own on public.user_devices for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy notification_preferences_own on public.notification_preferences for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy user_preferred_genres_own on public.user_preferred_genres for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy user_preferred_tags_own on public.user_preferred_tags for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy user_platforms_own on public.user_platforms for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy user_price_preferences_own on public.user_price_preferences for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy wishlist_items_own on public.wishlist_items for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());
create policy game_play_sessions_own on public.game_play_sessions for all to authenticated using (user_id=(select auth.uid()) or private.is_staff()) with check (user_id=(select auth.uid()) or private.is_staff());

-- Catálogo maestro: lectura pública de registros activos, escritura por responsables de catálogo.

create policy countries_public_read on public.countries for select using (is_active or private.can_manage_catalog());
create policy countries_catalog_manage on public.countries for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy currencies_public_read on public.currencies for select using (is_active or private.can_manage_catalog());
create policy currencies_catalog_manage on public.currencies for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy languages_public_read on public.languages for select using (is_active or private.can_manage_catalog());
create policy languages_catalog_manage on public.languages for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy companies_public_read on public.companies for select using (is_active or private.can_manage_catalog());
create policy companies_catalog_manage on public.companies for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy franchises_public_read on public.franchises for select using (is_active or private.can_manage_catalog());
create policy franchises_catalog_manage on public.franchises for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy genres_public_read on public.genres for select using (is_active or private.can_manage_catalog());
create policy genres_catalog_manage on public.genres for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy tags_public_read on public.tags for select using (is_active or private.can_manage_catalog());
create policy tags_catalog_manage on public.tags for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy platforms_public_read on public.platforms for select using (is_active or private.can_manage_catalog());
create policy platforms_catalog_manage on public.platforms for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_modes_public_read on public.game_modes for select using (is_active or private.can_manage_catalog());
create policy game_modes_catalog_manage on public.game_modes for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_features_catalog_public_read on public.game_features_catalog for select using (is_active or private.can_manage_catalog());
create policy game_features_catalog_catalog_manage on public.game_features_catalog for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy games_public_read on public.games for select using (status='published' or private.can_manage_catalog());
create policy games_catalog_manage on public.games for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy game_localizations_public_read on public.game_localizations for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_localizations_catalog_manage on public.game_localizations for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_companies_public_read on public.game_companies for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_companies_catalog_manage on public.game_companies for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_genres_public_read on public.game_genres for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_genres_catalog_manage on public.game_genres for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_tags_public_read on public.game_tags for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_tags_catalog_manage on public.game_tags for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_platforms_public_read on public.game_platforms for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_platforms_catalog_manage on public.game_platforms for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_languages_public_read on public.game_languages for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_languages_catalog_manage on public.game_languages for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_mode_assignments_public_read on public.game_mode_assignments for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_mode_assignments_catalog_manage on public.game_mode_assignments for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_feature_assignments_public_read on public.game_feature_assignments for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_feature_assignments_catalog_manage on public.game_feature_assignments for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_age_ratings_public_read on public.game_age_ratings for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_age_ratings_catalog_manage on public.game_age_ratings for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_system_requirements_public_read on public.game_system_requirements for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_system_requirements_catalog_manage on public.game_system_requirements for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_media_public_read on public.game_media for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_media_catalog_manage on public.game_media for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_links_public_read on public.game_links for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_links_catalog_manage on public.game_links for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy game_regions_public_read on public.game_regions for select using (private.game_is_public(game_id) or private.can_manage_catalog());
create policy game_regions_catalog_manage on public.game_regions for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

-- Productos, precios, campañas y colecciones.
create policy products_public_read on public.products for select using (private.product_is_public(id) or private.can_manage_catalog());
create policy products_catalog_manage on public.products for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy product_games_public_read on public.product_games for select using (private.product_is_public(product_id) or private.can_manage_catalog());
create policy product_games_catalog_manage on public.product_games for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy product_platforms_public_read on public.product_platforms for select using (private.product_is_public(product_id) or private.can_manage_catalog());
create policy product_platforms_catalog_manage on public.product_platforms for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy product_regions_public_read on public.product_regions for select using (private.product_is_public(product_id) or private.can_manage_catalog());
create policy product_regions_catalog_manage on public.product_regions for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy regional_prices_public_read on public.regional_prices for select using (
  (is_active and private.product_is_public(product_id)) or private.can_manage_catalog()
);
create policy regional_prices_catalog_manage on public.regional_prices for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy price_history_catalog_read on public.price_history for select to authenticated using (private.can_manage_catalog());
create policy price_history_catalog_write on public.price_history for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy promotions_public_read on public.promotions for select using (
  (is_active and starts_at<=now() and ends_at>now()) or private.can_manage_catalog()
);
create policy promotions_catalog_manage on public.promotions for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy promotion_products_public_read on public.promotion_products for select using (
  (private.product_is_public(product_id) and exists(select 1 from public.promotions p where p.id=promotion_id and p.is_active and p.starts_at<=now() and p.ends_at>now()))
  or private.can_manage_catalog()
);
create policy promotion_products_catalog_manage on public.promotion_products for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

create policy coupons_staff_only on public.coupons for all to authenticated using (private.can_manage_catalog() or private.can_manage_orders()) with check (private.can_manage_catalog() or private.can_manage_orders());
create policy coupon_products_staff_only on public.coupon_products for all to authenticated using (private.can_manage_catalog() or private.can_manage_orders()) with check (private.can_manage_catalog() or private.can_manage_orders());

create policy collections_public_read on public.catalog_collections for select using (private.collection_is_public(id) or private.can_manage_catalog());
create policy collections_catalog_manage on public.catalog_collections for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy collection_games_public_read on public.collection_games for select using ((private.collection_is_public(collection_id) and private.game_is_public(game_id)) or private.can_manage_catalog());
create policy collection_games_catalog_manage on public.collection_games for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy collection_products_public_read on public.collection_products for select using ((private.collection_is_public(collection_id) and private.product_is_public(product_id)) or private.can_manage_catalog());
create policy collection_products_catalog_manage on public.collection_products for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());

-- Carrito y wishlist.
create policy carts_own on public.carts for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy carts_staff_read on public.carts for select to authenticated using (private.can_manage_orders());
create policy cart_items_own on public.cart_items for all to authenticated using (private.cart_is_owned(cart_id)) with check (private.cart_is_owned(cart_id));
create policy cart_items_staff_read on public.cart_items for select to authenticated using (private.can_manage_orders());

-- Pedidos: el cliente solo lee. Creación/cambio de estado ocurre en backend/Edge Function con service_role.
create policy orders_own_read on public.orders for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_orders());
create policy orders_staff_manage on public.orders for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy order_items_own_read on public.order_items for select to authenticated using (private.order_is_owned(order_id) or private.can_manage_orders());
create policy order_items_staff_manage on public.order_items for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy payments_own_read on public.payments for select to authenticated using (private.order_is_owned(order_id) or private.can_manage_orders());
create policy payments_staff_manage on public.payments for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy payment_events_staff_only on public.payment_events for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy refunds_own_read on public.refunds for select to authenticated using (private.order_is_owned(order_id) or private.can_manage_orders());
create policy refunds_staff_manage on public.refunds for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy refund_items_own_read on public.refund_items for select to authenticated using (
  exists(select 1 from public.refunds r where r.id=refund_id and (private.order_is_owned(r.order_id) or private.can_manage_orders()))
);
create policy refund_items_staff_manage on public.refund_items for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy coupon_redemptions_own_read on public.coupon_redemptions for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_orders());
create policy coupon_redemptions_staff_manage on public.coupon_redemptions for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());

-- Biblioteca, claves y descargas.
create policy entitlements_own_read on public.entitlements for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_orders());
create policy entitlements_staff_manage on public.entitlements for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy license_keys_staff_only on public.license_keys for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy license_allocations_own_read on public.license_allocations for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_orders());
create policy license_allocations_staff_manage on public.license_allocations for all to authenticated using (private.can_manage_orders()) with check (private.can_manage_orders());
create policy download_assets_owned_read on public.download_assets for select to authenticated using (
  private.can_manage_catalog() or exists(select 1 from public.entitlements e where e.user_id=(select auth.uid()) and e.game_id=game_id and e.status='active' and (e.expires_at is null or e.expires_at>now()))
);
create policy download_assets_catalog_manage on public.download_assets for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy download_asset_platforms_owned_read on public.download_asset_platforms for select to authenticated using (
  private.can_manage_catalog() or exists(select 1 from public.download_assets da join public.entitlements e on e.game_id=da.game_id where da.id=download_asset_id and e.user_id=(select auth.uid()) and e.status='active')
);
create policy download_asset_platforms_catalog_manage on public.download_asset_platforms for all to authenticated using (private.can_manage_catalog()) with check (private.can_manage_catalog());
create policy download_events_own_read on public.download_events for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_orders());
create policy download_events_own_insert on public.download_events for insert to authenticated with check (
  user_id=(select auth.uid()) and exists(
    select 1 from public.entitlements e join public.download_assets da on da.game_id=e.game_id
    where e.id=entitlement_id and da.id=download_asset_id and e.user_id=(select auth.uid()) and e.status='active'
  )
);

-- Reseñas y notificaciones.
create policy reviews_read on public.reviews for select using (status='published' or user_id=(select auth.uid()) or private.can_moderate_reviews());
create policy reviews_insert_own on public.reviews for insert to authenticated with check (user_id=(select auth.uid()));
create policy reviews_update_own on public.reviews for update to authenticated using (user_id=(select auth.uid()) or private.can_moderate_reviews()) with check (user_id=(select auth.uid()) or private.can_moderate_reviews());
create policy reviews_delete_own on public.reviews for delete to authenticated using (user_id=(select auth.uid()) or private.can_moderate_reviews());
create policy review_votes_read on public.review_votes for select using (private.review_is_visible(review_id));
create policy review_votes_own on public.review_votes for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy review_reports_read on public.review_reports for select to authenticated using (reported_by=(select auth.uid()) or private.can_moderate_reviews());
create policy review_reports_insert on public.review_reports for insert to authenticated with check (
  reported_by=(select auth.uid()) and status='open' and resolved_by is null and resolved_at is null
);
create policy review_reports_moderate on public.review_reports for all to authenticated using (private.can_moderate_reviews()) with check (private.can_moderate_reviews());
create policy notifications_own_read on public.notifications for select to authenticated using (user_id=(select auth.uid()) or private.is_staff());
create policy notifications_own_update on public.notifications for update to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy notifications_staff_manage on public.notifications for all to authenticated using (private.is_staff()) with check (private.is_staff());

-- Auditoría y outbox: solo personal autorizado; procesos normales usan service_role.
create policy audit_staff_read on public.audit_log for select to authenticated using (private.is_staff());
create policy audit_admin_write on public.audit_log for all to authenticated using (private.has_any_role(array['admin'::public.app_role])) with check (private.has_any_role(array['admin'::public.app_role]));
create policy outbox_staff_read on public.outbox_events for select to authenticated using (private.has_any_role(array['admin'::public.app_role,'recommender_operator'::public.app_role]));
create policy outbox_admin_manage on public.outbox_events for all to authenticated using (private.has_any_role(array['admin'::public.app_role])) with check (private.has_any_role(array['admin'::public.app_role]));

-- Datos de recomendación y experimentos.
create policy recommendation_requests_own_read on public.recommendation_requests for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_recommendations());
create policy recommendation_requests_own_insert on public.recommendation_requests for insert to authenticated with check (user_id=(select auth.uid()));
create policy recommendation_requests_ml_manage on public.recommendation_requests for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy recommendation_impressions_own_read on public.recommendation_impressions for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_recommendations());
create policy recommendation_impressions_own_insert on public.recommendation_impressions for insert to authenticated with check (
  user_id=(select auth.uid()) and exists(select 1 from public.recommendation_requests rr where rr.id=request_id and rr.user_id=(select auth.uid()))
);
create policy recommendation_impressions_ml_manage on public.recommendation_impressions for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy interaction_events_own_read on public.interaction_events for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_recommendations());
create policy interaction_events_client_insert on public.interaction_events for insert to authenticated with check (
  user_id=(select auth.uid()) and private.is_client_interaction(event_type)
);
create policy interaction_events_ml_manage on public.interaction_events for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy user_game_scores_own_read on public.user_game_interaction_scores for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_recommendations());
create policy user_game_scores_ml_manage on public.user_game_interaction_scores for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy game_embeddings_ml_only on public.game_embeddings for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy user_embeddings_own_read on public.user_embeddings for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_recommendations());
create policy user_embeddings_ml_manage on public.user_embeddings for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy popularity_public_read on public.game_popularity_daily for select using (private.game_is_public(game_id) or private.can_manage_recommendations());
create policy popularity_ml_manage on public.game_popularity_daily for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy recommendation_models_ml_only on public.recommendation_models for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy recommendation_runs_ml_only on public.recommendation_runs for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy user_recommendations_own_read on public.user_recommendations for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_recommendations());
create policy user_recommendations_ml_manage on public.user_recommendations for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy experiments_read_running on public.experiments for select to authenticated using (status='running' or private.can_manage_recommendations());
create policy experiments_ml_manage on public.experiments for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy experiment_variants_read on public.experiment_variants for select to authenticated using (
  exists(select 1 from public.experiments e where e.id=experiment_id and (e.status='running' or private.can_manage_recommendations()))
);
create policy experiment_variants_ml_manage on public.experiment_variants for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());
create policy experiment_assignments_own_read on public.experiment_assignments for select to authenticated using (user_id=(select auth.uid()) or private.can_manage_recommendations());
create policy experiment_assignments_ml_manage on public.experiment_assignments for all to authenticated using (private.can_manage_recommendations()) with check (private.can_manage_recommendations());

-- Privilegios SQL. RLS sigue siendo la segunda barrera.
grant usage on schema public, private, extensions to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Defensa en profundidad: el cliente no escribe estados financieros ni secretos.
revoke insert, update, delete on public.orders, public.order_items, public.payments, public.payment_events,
  public.refunds, public.refund_items, public.coupon_redemptions, public.entitlements,
  public.license_keys, public.license_allocations, public.audit_log, public.outbox_events,
  public.price_history, public.recommendation_models, public.recommendation_runs,
  public.user_recommendations, public.game_embeddings, public.user_embeddings,
  public.game_popularity_daily, public.user_game_interaction_scores
from authenticated;

-- Un usuario puede marcar una notificación como leída, no cambiar su contenido.
revoke update on public.notifications from authenticated;
grant update(read_at) on public.notifications to authenticated;
-- Un usuario no puede convertir un carrito ni asociarlo a un pedido desde el cliente.
revoke update on public.carts from authenticated;
grant update(country_code, currency_code, expires_at) on public.carts to authenticated;

-- Ejecución de helpers y RPC autorizadas.
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.has_any_role(public.app_role[]) to anon, authenticated, service_role;
grant execute on function private.is_staff() to anon, authenticated, service_role;
grant execute on function private.can_manage_catalog() to anon, authenticated, service_role;
grant execute on function private.can_manage_orders() to anon, authenticated, service_role;
grant execute on function private.can_moderate_reviews() to anon, authenticated, service_role;
grant execute on function private.can_manage_recommendations() to anon, authenticated, service_role;
grant execute on function private.game_is_public(uuid), private.product_is_public(uuid),
  private.collection_is_public(uuid), private.cart_is_owned(uuid), private.order_is_owned(uuid),
  private.review_is_visible(uuid), private.is_client_interaction(public.interaction_type),
  private.can_download_storage_object(text) to anon, authenticated, service_role;

-- RPC públicas. La identidad de argumentos usa vector sin dimensión.
grant execute on function public.search_games(text, integer, integer) to anon, authenticated;
grant execute on function public.get_or_create_active_cart(text, text) to authenticated;
grant execute on function public.record_interaction(public.interaction_type, uuid, uuid, uuid, numeric, text, integer, uuid, jsonb) to authenticated;
grant execute on function public.match_games(extensions.vector, text, text, real, integer, uuid, text, boolean) to anon, authenticated;
grant execute on function public.similar_games(uuid, text, text, integer) to anon, authenticated;
grant execute on function public.get_recommendations(public.recommendation_surface, integer) to anon, authenticated;
grant execute on function private.match_games_impl(extensions.vector, text, text, real, integer, uuid, text, boolean),
  private.similar_games_impl(uuid, text, text, integer) to anon, authenticated, service_role;

grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to service_role;

commit;

-- ============================================================================
-- 04_storage_seed.sql | Buckets, políticas de Storage y datos de referencia
-- Ejecutar al final. Supone un proyecto Supabase con el esquema storage.
-- ============================================================================
begin;

-- ---------------------------------------------------------------------------
-- STORAGE
-- game-media y avatars son públicos para lectura. game-downloads es privado.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('game-media','game-media',true,52428800,array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm']),
  ('avatars','avatars',true,5242880,array['image/jpeg','image/png','image/webp','image/avif']),
  ('game-downloads','game-downloads',false,5368709120,null)
on conflict (id) do update set
  public=excluded.public,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

-- Lectura pública de material promocional y avatares.
create policy game_media_public_read on storage.objects for select
  using (bucket_id='game-media');
create policy avatars_public_read on storage.objects for select
  using (bucket_id='avatars');

-- Cada usuario administra únicamente su carpeta avatars/<uid>/...
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy avatars_update_own on storage.objects for update to authenticated
  using (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text)
  with check (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id='avatars' and (storage.foldername(name))[1]=(select auth.uid())::text);

-- Catálogo administra imágenes y videos promocionales.
create policy game_media_catalog_insert on storage.objects for insert to authenticated
  with check (bucket_id='game-media' and private.can_manage_catalog());
create policy game_media_catalog_update on storage.objects for update to authenticated
  using (bucket_id='game-media' and private.can_manage_catalog())
  with check (bucket_id='game-media' and private.can_manage_catalog());
create policy game_media_catalog_delete on storage.objects for delete to authenticated
  using (bucket_id='game-media' and private.can_manage_catalog());

-- Los binarios privados solo se leen si existe un entitlement activo para el juego.
create policy game_downloads_owned_read on storage.objects for select to authenticated
  using (bucket_id='game-downloads' and private.can_download_storage_object(name));
create policy game_downloads_catalog_insert on storage.objects for insert to authenticated
  with check (bucket_id='game-downloads' and private.can_manage_catalog());
create policy game_downloads_catalog_update on storage.objects for update to authenticated
  using (bucket_id='game-downloads' and private.can_manage_catalog())
  with check (bucket_id='game-downloads' and private.can_manage_catalog());
create policy game_downloads_catalog_delete on storage.objects for delete to authenticated
  using (bucket_id='game-downloads' and private.can_manage_catalog());

-- ---------------------------------------------------------------------------
-- DATOS DE REFERENCIA
-- ---------------------------------------------------------------------------
insert into public.countries(code,name) values
  ('PE','Perú'),('US','Estados Unidos'),('MX','México'),('AR','Argentina'),
  ('CL','Chile'),('CO','Colombia'),('BR','Brasil'),('ES','España'),
  ('EC','Ecuador'),('BO','Bolivia')
on conflict (code) do update set name=excluded.name,is_active=true;

insert into public.currencies(code,name,symbol,decimal_digits) values
  ('PEN','Sol peruano','S/',2),('USD','Dólar estadounidense','$',2),
  ('MXN','Peso mexicano','$',2),('ARS','Peso argentino','$',2),
  ('CLP','Peso chileno','$',0),('COP','Peso colombiano','$',2),
  ('BRL','Real brasileño','R$',2),('EUR','Euro','€',2),
  ('BOB','Boliviano','Bs',2)
on conflict (code) do update set name=excluded.name,symbol=excluded.symbol,
  decimal_digits=excluded.decimal_digits,is_active=true;

insert into public.languages(code,name,native_name) values
  ('es','Español','Español'),('en','Inglés','English'),('pt-BR','Portugués de Brasil','Português do Brasil'),
  ('fr','Francés','Français'),('de','Alemán','Deutsch'),('it','Italiano','Italiano'),
  ('ja','Japonés','日本語'),('ko','Coreano','한국어'),('zh-CN','Chino simplificado','简体中文'),
  ('ru','Ruso','Русский')
on conflict (code) do update set name=excluded.name,native_name=excluded.native_name,is_active=true;

insert into public.platforms(slug,name,manufacturer) values
  ('windows','Windows','Microsoft'),('macos','macOS','Apple'),('linux','Linux',null),
  ('playstation-5','PlayStation 5','Sony'),('xbox-series','Xbox Series X|S','Microsoft'),
  ('nintendo-switch','Nintendo Switch','Nintendo'),('steam-deck','Steam Deck','Valve'),
  ('web','Navegador web',null)
on conflict do nothing;

insert into public.genres(slug,name,sort_order) values
  ('action','Acción',10),('adventure','Aventura',20),('role-playing','RPG',30),
  ('strategy','Estrategia',40),('simulation','Simulación',50),('sports','Deportes',60),
  ('racing','Carreras',70),('puzzle','Puzles',80),('shooter','Disparos',90),
  ('fighting','Lucha',100),('platformer','Plataformas',110),('horror','Terror',120),
  ('survival','Supervivencia',130),('casual','Casual',140),('indie','Indie',150)
on conflict do nothing;

insert into public.tags(slug,name) values
  ('open-world','Mundo abierto'),('co-op','Cooperativo'),('online-co-op','Cooperativo en línea'),
  ('local-co-op','Cooperativo local'),('multiplayer','Multijugador'),('single-player','Un jugador'),
  ('competitive','Competitivo'),('story-rich','Gran historia'),('roguelike','Roguelike'),
  ('roguelite','Roguelite'),('souls-like','Souls-like'),('metroidvania','Metroidvania'),
  ('turn-based','Por turnos'),('real-time','Tiempo real'),('sandbox','Sandbox'),
  ('crafting','Fabricación'),('procedural-generation','Generación procedural'),
  ('pixel-graphics','Gráficos pixelados'),('controller','Compatible con mando'),
  ('early-access','Acceso anticipado'),('free-to-play','Free to play'),
  ('family-friendly','Para toda la familia'),('difficult','Difícil'),('relaxing','Relajante')
on conflict do nothing;

insert into public.game_modes(slug,name) values
  ('single-player','Un jugador'),('multiplayer','Multijugador'),('co-op','Cooperativo'),
  ('online-pvp','JcJ en línea'),('local-multiplayer','Multijugador local'),
  ('massively-multiplayer','Multijugador masivo')
on conflict do nothing;

insert into public.game_features_catalog(slug,name) values
  ('achievements','Logros'),('cloud-saves','Guardado en la nube'),
  ('controller-support','Compatibilidad con mando'),('full-controller-support','Compatibilidad total con mando'),
  ('cross-platform','Juego cruzado'),('remote-play','Remote Play'),
  ('workshop','Contenido de la comunidad'),('trading-cards','Cartas coleccionables'),
  ('vr-support','Compatible con VR'),('hdr','HDR'),('ultrawide','Pantalla ultrapanorámica')
on conflict do nothing;

-- Backfill seguro para usuarios creados antes de ejecutar este archivo.
insert into public.profiles(id,display_name)
select u.id,coalesce(nullif(u.raw_user_meta_data->>'display_name',''),nullif(u.raw_user_meta_data->>'full_name',''),
  nullif(split_part(coalesce(u.email,''),'@',1),''),'Jugador')
from auth.users u on conflict(id) do nothing;

insert into public.user_private_profiles(user_id,country_code,preferred_language_code,preferred_currency_code)
select u.id,'PE','es','PEN' from auth.users u on conflict(user_id) do nothing;
insert into public.user_roles(user_id,role)
select u.id,'customer'::public.app_role from auth.users u on conflict(user_id,role) do nothing;
insert into public.user_account_status(user_id)
select u.id from auth.users u on conflict(user_id) do nothing;
insert into public.notification_preferences(user_id)
select u.id from auth.users u on conflict(user_id) do nothing;

-- ---------------------------------------------------------------------------
-- BOOTSTRAP DEL PRIMER ADMINISTRADOR (ejecutar manualmente después de registrarlo)
-- Sustituye el correo y ejecuta la sentencia por separado:
--
-- insert into public.user_roles(user_id,role)
-- select id,'admin'::public.app_role from auth.users where lower(email)=lower('tu-correo@dominio.com')
-- on conflict(user_id,role) do nothing;
-- ---------------------------------------------------------------------------

commit;
