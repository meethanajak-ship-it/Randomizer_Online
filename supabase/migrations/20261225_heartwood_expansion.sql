-- =============================================================================
-- Migration: 20261225_heartwood_expansion.sql
-- Feature: Heartwood Online Expansion
--   1. Life Skills (`life_skills`) & Active Mount (`active_mount`) on characters
--   2. Player-Driven Marketplace (`market_listings`)
--   3. Town Bank Storage (`bank_storage`)
-- Safe & idempotent: does not modify or drop any existing saves.
-- =============================================================================

-- 1. Character columns for Life Skills & Mount
alter table public.characters
  add column if not exists life_skills jsonb not null
    default '{"mining":1,"woodcutting":1,"herbalism":1,"crafting":1}'::jsonb
    check (jsonb_typeof(life_skills) = 'object');

alter table public.characters
  add column if not exists active_mount text null;

-- 2. Player-Driven Marketplace (`market_listings`)
create table if not exists public.market_listings (
  id                  uuid primary key default gen_random_uuid(),
  seller_user_id      uuid not null references auth.users (id) on delete cascade,
  seller_character_id uuid not null references public.characters (id) on delete cascade,
  seller_name         text not null,
  item_id             text not null check (item_id ~ '^[a-z0-9_]{2,48}$'),
  quantity            integer not null check (quantity > 0 and quantity <= 999),
  upgrade_level       smallint not null default 0 check (upgrade_level between 0 and 10),
  price_gold          bigint not null check (price_gold > 0 and price_gold <= 1000000000),
  status              text not null default 'active' check (status in ('active', 'sold', 'cancelled')),
  buyer_character_id  uuid null references public.characters (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists market_listings_active_idx
  on public.market_listings (status, created_at desc);
create index if not exists market_listings_seller_idx
  on public.market_listings (seller_character_id, status);

drop trigger if exists market_listings_set_updated_at on public.market_listings;
create trigger market_listings_set_updated_at
  before update on public.market_listings
  for each row execute function public.set_updated_at();

alter table public.market_listings enable row level security;
alter table public.market_listings force row level security;

drop policy if exists "market_listings_select_active" on public.market_listings;
create policy "market_listings_select_active"
  on public.market_listings
  for select
  to authenticated
  using (status = 'active' or seller_user_id = (select auth.uid()));

revoke all on table public.market_listings from anon;
revoke insert, update, delete, truncate on table public.market_listings from authenticated;
grant select on table public.market_listings to authenticated;
grant all on table public.market_listings to service_role;

-- 3. Town Bank Storage (`bank_storage`)
create table if not exists public.bank_storage (
  id             uuid primary key default gen_random_uuid(),
  character_id   uuid not null references public.characters (id) on delete cascade,
  item_id        text not null check (item_id ~ '^[a-z0-9_]{2,48}$'),
  quantity       integer not null check (quantity > 0 and quantity <= 999),
  upgrade_level  smallint not null default 0 check (upgrade_level between 0 and 10),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint bank_storage_character_item_key unique (character_id, item_id)
);

create index if not exists bank_storage_character_id_idx
  on public.bank_storage (character_id);

drop trigger if exists bank_storage_set_updated_at on public.bank_storage;
create trigger bank_storage_set_updated_at
  before update on public.bank_storage
  for each row execute function public.set_updated_at();

alter table public.bank_storage enable row level security;
alter table public.bank_storage force row level security;

drop policy if exists "bank_storage_select_own" on public.bank_storage;
create policy "bank_storage_select_own"
  on public.bank_storage
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.characters c
      where c.id = bank_storage.character_id
        and c.user_id = (select auth.uid())
    )
  );

revoke all on table public.bank_storage from anon;
revoke insert, update, delete, truncate on table public.bank_storage from authenticated;
grant select on table public.bank_storage to authenticated;
grant all on table public.bank_storage to service_role;
