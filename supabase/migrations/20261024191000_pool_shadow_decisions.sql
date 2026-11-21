-- Shadow log for pool-vs-AI. No pantry names and no allergen text.

create table public.pool_shadow_decisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  algorithm_version text not null check (length(algorithm_version) between 1 and 40),
  pantry_mode public.pool_pantry_mode not null,
  plan_tier text not null check (plan_tier in ('free', 'premium')),
  pantry_size integer not null check (pantry_size >= 0),
  mapped_share numeric(8, 5) not null check (mapped_share >= 0 and mapped_share <= 1),
  candidates integer not null check (candidates >= 0),
  best_recipe_id uuid references public.recipe_pool (id) on delete set null,
  best_match numeric(8, 5) check (best_match is null or (best_match >= 0 and best_match <= 1)),
  best_score numeric(8, 5) check (best_score is null or best_score >= 0),
  threshold numeric(8, 5) check (threshold is null or threshold >= 0),
  decision text not null check (decision in ('pool', 'ai', 'pool_empty', 'skipped_unsafe')),
  served_source text not null check (served_source in ('ai_cache', 'ai_generated')),
  latency_ms integer not null check (latency_ms >= 0)
);

comment on table public.pool_shadow_decisions is
  'Shadow pool-vs-AI decision. No pantry names and no allergen text.';

create index pool_shadow_decisions_mode_tier_idx
  on public.pool_shadow_decisions (pantry_mode, plan_tier, decision);

alter table public.pool_shadow_decisions enable row level security;

revoke all on table public.pool_shadow_decisions from public, anon, authenticated;
grant select, insert on table public.pool_shadow_decisions to service_role;

notify pgrst, 'reload schema';
