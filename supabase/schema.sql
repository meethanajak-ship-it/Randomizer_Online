-- =============================================================================
-- RANDOMIZER ONLINE - Supabase schema
-- Run in Supabase SQL Editor. Safe to re-run (idempotent).
--
-- Security model:
--   * Client (anon key + user JWT) can only SELECT its own rows (RLS).
--   * ALL writes go through the authoritative game server using the
--     service_role key, which bypasses RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- characters
-- -----------------------------------------------------------------------------
create table if not exists public.characters (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  slot           smallint not null check (slot between 1 and 3),
  name           text not null,
  job            text not null constraint characters_job_check check (job in (
                   'drifter', 'samurai', 'cybermage', 'gunner', 'assassin', 'acolyte',
                   'super_novice', 'rune_knight', 'arch_wizard', 'sniper', 'assassin_cross', 'high_priest',
                   'hyper_novice', 'dragon_knight', 'warlock', 'windhawk', 'guillotine_cross', 'arch_bishop'
                 )),

  base_level     smallint not null default 1 check (base_level between 1 and 99),
  job_level      smallint not null default 1 check (job_level between 1 and 50),
  base_exp       bigint   not null default 0 check (base_exp >= 0),
  job_exp        bigint   not null default 0 check (job_exp >= 0),
  status_points  integer  not null default 5 check (status_points >= 0),
  skill_points   integer  not null default 0 check (skill_points >= 0),

  str            smallint not null default 1 check (str between 1 and 99),
  agi            smallint not null default 1 check (agi between 1 and 99),
  vit            smallint not null default 1 check (vit between 1 and 99),
  "int"          smallint not null default 1 check ("int" between 1 and 99),
  dex            smallint not null default 1 check (dex between 1 and 99),
  luk            smallint not null default 1 check (luk between 1 and 99),

  hp             integer not null default 1 check (hp >= 0),
  sp             integer not null default 0 check (sp >= 0),

  gold           bigint not null default 50 check (gold >= 0),
  chaos_affix    jsonb  null check (chaos_affix is null or jsonb_typeof(chaos_affix) = 'object'),
  -- Rolled affix awaiting keep/replace; persisted so refreshing cannot reroll for free.
  pending_affix  jsonb  null check (pending_affix is null or jsonb_typeof(pending_affix) = 'object'),
  -- Hotbar layout (4 slots), owned by the server.
  hotbar         jsonb  null check (hotbar is null or jsonb_typeof(hotbar) = 'array'),
  -- Skill Tree levels per node (Phase 8), owned by the server.
  skill_levels   jsonb  not null default '{}'::jsonb check (jsonb_typeof(skill_levels) = 'object'),
  -- Quest progress & claim state, owned by the server.
  quest_progress jsonb  not null default '{}'::jsonb check (jsonb_typeof(quest_progress) = 'object'),

  map_id         text not null default 'starter_town_00',
  pos_x          real not null default 0,
  pos_z          real not null default 0,

  last_login_at  timestamptz null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint characters_user_slot_key unique (user_id, slot),
  -- Must match CHARACTER_NAME_PATTERN in @game/shared (EN letters, digits, _, Thai block).
  constraint characters_name_format check (name ~ '^[A-Za-z0-9_\u0E00-\u0E7F]{3,16}$')
);

-- Case-insensitive unique names.
create unique index if not exists characters_name_lower_key on public.characters (lower(name));
create index if not exists characters_user_id_idx on public.characters (user_id);

drop trigger if exists characters_set_updated_at on public.characters;
create trigger characters_set_updated_at
  before update on public.characters
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- inventories
-- -----------------------------------------------------------------------------
create table if not exists public.inventories (
  id             uuid primary key default gen_random_uuid(),
  character_id   uuid not null references public.characters (id) on delete cascade,
  item_id        text not null constraint inventories_item_id_check check (item_id ~ '^[a-z0-9_]{2,48}$'),
  quantity       integer  not null check (quantity > 0 and quantity <= 999),
  equipped       boolean  not null default false,
  upgrade_level  smallint not null default 0 check (upgrade_level between 0 and 10),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint inventories_character_item_key unique (character_id, item_id)
);

-- Safe idempotent migration for databases created before Phase 6.
alter table public.inventories
  add column if not exists upgrade_level smallint not null default 0 check (upgrade_level between 0 and 10);
alter table public.inventories drop constraint if exists inventories_item_id_check;
alter table public.inventories add constraint inventories_item_id_check check (item_id ~ '^[a-z0-9_]{2,48}$');

create index if not exists inventories_character_id_idx on public.inventories (character_id);

drop trigger if exists inventories_set_updated_at on public.inventories;
create trigger inventories_set_updated_at
  before update on public.inventories
  for each row execute function public.set_updated_at();

-- Safe idempotent migration for databases created before Phase 8 / Quest expansion.
alter table public.characters
  add column if not exists skill_levels jsonb not null default '{}'::jsonb check (jsonb_typeof(skill_levels) = 'object');
alter table public.characters
  add column if not exists quest_progress jsonb not null default '{}'::jsonb check (jsonb_typeof(quest_progress) = 'object');
alter table public.characters drop constraint if exists characters_job_check;
alter table public.characters add constraint characters_job_check check (job in (
  'drifter', 'samurai', 'cybermage', 'gunner', 'assassin', 'acolyte',
  'super_novice', 'rune_knight', 'arch_wizard', 'sniper', 'assassin_cross', 'high_priest',
  'hyper_novice', 'dragon_knight', 'warlock', 'windhawk', 'guillotine_cross', 'arch_bishop'
));

-- -----------------------------------------------------------------------------
-- account_roles (Phase 8: GM permissions & ban enforcement)
-- -----------------------------------------------------------------------------
create table if not exists public.account_roles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  role        text not null default 'player' check (role in ('player', 'gm')),
  is_banned   boolean not null default false,
  ban_reason  text null,
  banned_at   timestamptz null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists account_roles_set_updated_at on public.account_roles;
create trigger account_roles_set_updated_at
  before update on public.account_roles
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Row Level Security: clients are READ-ONLY on their own rows
-- -----------------------------------------------------------------------------
alter table public.characters    enable row level security;
alter table public.characters    force  row level security;
alter table public.inventories   enable row level security;
alter table public.inventories   force  row level security;
alter table public.account_roles enable row level security;
alter table public.account_roles force  row level security;

drop policy if exists "characters_select_own" on public.characters;
create policy "characters_select_own"
  on public.characters
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "inventories_select_own" on public.inventories;
create policy "inventories_select_own"
  on public.inventories
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.characters c
      where c.id = inventories.character_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "account_roles_select_own" on public.account_roles;
create policy "account_roles_select_own"
  on public.account_roles
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Defense in depth: no INSERT/UPDATE/DELETE policies exist, and the privileges
-- are revoked too. Only service_role (game server) can write.
revoke all on table public.characters    from anon;
revoke all on table public.inventories   from anon;
revoke all on table public.account_roles from anon;
revoke insert, update, delete, truncate on table public.characters    from authenticated;
revoke insert, update, delete, truncate on table public.inventories   from authenticated;
revoke insert, update, delete, truncate on table public.account_roles from authenticated;
grant select on table public.characters    to authenticated;
grant select on table public.inventories   to authenticated;
grant select on table public.account_roles to authenticated;
grant all    on table public.characters    to service_role;
grant all    on table public.inventories   to service_role;
grant all    on table public.account_roles to service_role;

-- Trigger helper must not be callable through the API.
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- rift_runs & audit_logs (Chaos Rift Dungeon — 20261225)
-- -----------------------------------------------------------------------------
create table if not exists public.rift_runs (
  id             uuid primary key default gen_random_uuid(),
  instance_id    uuid not null,
  user_id        uuid not null references auth.users (id) on delete cascade,
  character_id   uuid not null references public.characters (id) on delete cascade,
  tier           text not null check (tier in ('tier_1', 'tier_2', 'tier_3')),
  anomaly        text not null,
  party_size     smallint not null default 1 check (party_size between 1 and 4),
  waves_cleared  smallint not null default 0 check (waves_cleared between 0 and 5),
  cleared        boolean not null default false,
  duration_sec   integer not null default 0 check (duration_sec >= 0),
  gold_spent     bigint not null default 0 check (gold_spent >= 0),
  gold_earned    bigint not null default 0 check (gold_earned >= 0),
  created_at     timestamptz not null default now()
);

create index if not exists rift_runs_user_id_idx on public.rift_runs (user_id, created_at desc);
create index if not exists rift_runs_character_id_idx on public.rift_runs (character_id, created_at desc);

alter table public.rift_runs enable row level security;
alter table public.rift_runs force row level security;

drop policy if exists "rift_runs_select_own" on public.rift_runs;
create policy "rift_runs_select_own"
  on public.rift_runs
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.rift_runs from anon;
revoke insert, update, delete, truncate on table public.rift_runs from authenticated;
grant select on table public.rift_runs to authenticated;
grant all on table public.rift_runs to service_role;

create table if not exists public.audit_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  character_id   uuid null references public.characters (id) on delete set null,
  action         text not null,
  gold_delta     bigint not null default 0,
  metadata       jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at     timestamptz not null default now()
);

create index if not exists audit_logs_user_id_idx on public.audit_logs (user_id, created_at desc);
create index if not exists audit_logs_action_idx on public.audit_logs (action, created_at desc);

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

revoke all on table public.audit_logs from anon;
revoke all on table public.audit_logs from authenticated;
grant all on table public.audit_logs to service_role;

-- -----------------------------------------------------------------------------
-- Heartwood Expansion: life_skills, active_mount, market_listings, bank_storage
-- -----------------------------------------------------------------------------
alter table public.characters
  add column if not exists life_skills jsonb not null
    default '{"mining":1,"woodcutting":1,"herbalism":1,"crafting":1}'::jsonb
    check (jsonb_typeof(life_skills) = 'object');

alter table public.characters
  add column if not exists active_mount text null;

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
