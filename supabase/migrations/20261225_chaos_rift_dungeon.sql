-- =============================================================================
-- Migration: 20261225_chaos_rift_dungeon.sql
-- Feature: Chaos Rift Dungeon (Solo/Party Instanced Wave Dungeon)
-- Safe & non-destructive: adds `rift_runs` and `audit_logs` tables without
-- modifying or dropping any existing character/inventory rows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. rift_runs (Player dungeon completion & history)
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

-- -----------------------------------------------------------------------------
-- 2. audit_logs (Server-only economy & Rift reward audit trail)
-- -----------------------------------------------------------------------------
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

-- Strictly server-only (service_role); clients cannot read or write audit_logs.
revoke all on table public.audit_logs from anon;
revoke all on table public.audit_logs from authenticated;
grant all on table public.audit_logs to service_role;
