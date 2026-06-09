-- Cooking assistant: initial schema (Postgres + Supabase Auth)
-- Apply with: supabase db push / supabase migration up

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_onboarding_idx on public.profiles (onboarding_completed_at);

-- ---------------------------------------------------------------------------
-- preferences
-- ---------------------------------------------------------------------------
create table public.preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  diet_tags text[] not null default '{}',
  allergens text[] not null default '{}',
  household_size int not null default 2 check (household_size between 1 and 12),
  locale text not null default 'en',
  prefs_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint preferences_user_unique unique (user_id)
);

create index preferences_user_id_idx on public.preferences (user_id);

-- ---------------------------------------------------------------------------
-- pantry_items
-- ---------------------------------------------------------------------------
create table public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  quantity numeric,
  unit text,
  expires_at date,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index pantry_items_user_id_idx on public.pantry_items (user_id);

-- ---------------------------------------------------------------------------
-- shopping_items
-- ---------------------------------------------------------------------------
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  checked boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index shopping_items_user_id_idx on public.shopping_items (user_id);

-- ---------------------------------------------------------------------------
-- recipes (cached deterministic AI output; global dedupe by cache_key)
-- ---------------------------------------------------------------------------
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  cache_key text not null,
  title text not null,
  body_json jsonb not null,
  model text,
  created_at timestamptz not null default now(),
  constraint recipes_cache_key_unique unique (cache_key)
);

create index recipes_created_at_idx on public.recipes (created_at desc);

-- ---------------------------------------------------------------------------
-- meal_generations (usage / metering log)
-- ---------------------------------------------------------------------------
create table public.meal_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  prompt_hash text,
  recipe_id uuid references public.recipes (id) on delete set null,
  tokens_prompt int,
  tokens_completion int,
  plan_tier text not null default 'free',
  idempotency_key text,
  created_at timestamptz not null default now()
);

create index meal_generations_user_created_idx
  on public.meal_generations (user_id, created_at desc);

create unique index meal_generations_idempotency_unique
  on public.meal_generations (user_id, idempotency_key)
  where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- subscriptions (mirror RevenueCat / store receipts)
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null,
  status text not null,
  product_id text,
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index subscriptions_user_id_idx on public.subscriptions (user_id);
create index subscriptions_status_idx on public.subscriptions (status);

-- ---------------------------------------------------------------------------
-- favorites
-- ---------------------------------------------------------------------------
create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint favorites_user_recipe_unique unique (user_id, recipe_id)
);

create index favorites_user_id_idx on public.favorites (user_id);

-- ---------------------------------------------------------------------------
-- weekly_plans
-- ---------------------------------------------------------------------------
create table public.weekly_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  plan_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint weekly_plans_user_week_unique unique (user_id, week_start)
);

create index weekly_plans_user_id_idx on public.weekly_plans (user_id);

-- ---------------------------------------------------------------------------
-- analytics_events (server-side truth; mobile also uses vendor SDKs)
-- ---------------------------------------------------------------------------
create table public.analytics_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete set null,
  event_name text not null,
  properties jsonb not null default '{}'::jsonb,
  session_id text,
  created_at timestamptz not null default now()
);

create index analytics_events_user_created_idx
  on public.analytics_events (user_id, created_at desc);

create index analytics_events_name_created_idx
  on public.analytics_events (event_name, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger preferences_set_updated_at
before update on public.preferences
for each row execute function public.set_updated_at();

create trigger pantry_items_set_updated_at
before update on public.pantry_items
for each row execute function public.set_updated_at();

create trigger shopping_items_set_updated_at
before update on public.shopping_items
for each row execute function public.set_updated_at();

create trigger subscriptions_set_updated_at
before update on public.subscriptions
for each row execute function public.set_updated_at();

create trigger weekly_plans_set_updated_at
before update on public.weekly_plans
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- auth.users -> profiles bootstrap
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.preferences enable row level security;
alter table public.pantry_items enable row level security;
alter table public.shopping_items enable row level security;
alter table public.recipes enable row level security;
alter table public.meal_generations enable row level security;
alter table public.subscriptions enable row level security;
alter table public.favorites enable row level security;
alter table public.weekly_plans enable row level security;
alter table public.analytics_events enable row level security;

-- profiles: user owns row
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id);

-- preferences
create policy preferences_select_own on public.preferences
  for select using (auth.uid() = user_id);
create policy preferences_insert_own on public.preferences
  for insert with check (auth.uid() = user_id);
create policy preferences_update_own on public.preferences
  for update using (auth.uid() = user_id);
create policy preferences_delete_own on public.preferences
  for delete using (auth.uid() = user_id);

-- pantry
create policy pantry_select_own on public.pantry_items
  for select using (auth.uid() = user_id);
create policy pantry_insert_own on public.pantry_items
  for insert with check (auth.uid() = user_id);
create policy pantry_update_own on public.pantry_items
  for update using (auth.uid() = user_id);
create policy pantry_delete_own on public.pantry_items
  for delete using (auth.uid() = user_id);

-- shopping
create policy shopping_select_own on public.shopping_items
  for select using (auth.uid() = user_id);
create policy shopping_insert_own on public.shopping_items
  for insert with check (auth.uid() = user_id);
create policy shopping_update_own on public.shopping_items
  for update using (auth.uid() = user_id);
create policy shopping_delete_own on public.shopping_items
  for delete using (auth.uid() = user_id);

-- recipes: global read for authenticated users (cached content); writes via service role / edge only
create policy recipes_select_authenticated on public.recipes
  for select to authenticated using (true);

-- meal_generations: own rows
create policy meal_gen_select_own on public.meal_generations
  for select using (auth.uid() = user_id);
create policy meal_gen_insert_own on public.meal_generations
  for insert with check (auth.uid() = user_id);

-- subscriptions: own rows (client read; server webhook upserts with service role)
create policy subscriptions_select_own on public.subscriptions
  for select using (auth.uid() = user_id);

-- favorites
create policy favorites_select_own on public.favorites
  for select using (auth.uid() = user_id);
create policy favorites_insert_own on public.favorites
  for insert with check (auth.uid() = user_id);
create policy favorites_delete_own on public.favorites
  for delete using (auth.uid() = user_id);

-- weekly_plans
create policy weekly_select_own on public.weekly_plans
  for select using (auth.uid() = user_id);
create policy weekly_insert_own on public.weekly_plans
  for insert with check (auth.uid() = user_id);
create policy weekly_update_own on public.weekly_plans
  for update using (auth.uid() = user_id);
create policy weekly_delete_own on public.weekly_plans
  for delete using (auth.uid() = user_id);

-- analytics: insert own; select own (optional; often blocked on client — prefer edge ingest)
create policy analytics_insert_own on public.analytics_events
  for insert with check (auth.uid() = user_id);
create policy analytics_select_own on public.analytics_events
  for select using (auth.uid() = user_id);

-- Note: Inserts into recipes / meal_generations from clients should be disabled in production;
-- perform via Edge Functions using service role after quota checks. Additional hardening:
-- revoke insert on recipes from authenticated; grant to service_role only.

comment on table public.profiles is 'App profile linked 1:1 to auth.users';
comment on table public.meal_generations is 'AI usage log; enforce caps in Edge Function before insert';
comment on table public.recipes is 'Deterministic cache of AI recipe JSON by cache_key';
