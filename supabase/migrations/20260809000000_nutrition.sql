-- Nutrition / macro planner: user profile (height/weight/sex/age/goal) with
-- computed daily macro targets, plus a food/macro log (from favorites or
-- free text) used to track progress against those targets.
-- Apply with: supabase db push / supabase migration up

-- ---------------------------------------------------------------------------
-- nutrition_profiles: one row per user; targets_json stores the last
-- client-computed Mifflin-St Jeor result so the UI has an instant value
-- without recomputing before the day's first log.
-- ---------------------------------------------------------------------------
create table public.nutrition_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  height_cm numeric(5, 1) not null,
  weight_kg numeric(5, 1) not null,
  sex text not null check (sex in ('male', 'female')),
  age int not null check (age between 10 and 100),
  goal text not null check (goal in ('lose_weight', 'maintain', 'gain_muscle')),
  activity_level text not null default 'moderate'
    check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  targets_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint nutrition_profiles_user_unique unique (user_id)
);

create index nutrition_profiles_user_id_idx on public.nutrition_profiles (user_id);

comment on table public.nutrition_profiles is
  'Per-user body stats + goal used to compute daily calorie/macro targets (Mifflin-St Jeor formula, computed client-side and mirrored in targets_json).';

-- ---------------------------------------------------------------------------
-- nutrition_logs: a single logged food entry (from a saved/favorite recipe
-- scaled by grams, or free-text with manually entered macros).
-- ---------------------------------------------------------------------------
create table public.nutrition_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  logged_date date not null default current_date,
  source text not null check (source in ('favorite', 'free_text')),
  recipe_id uuid references public.recipes (id) on delete set null,
  label text not null,
  grams numeric(7, 1),
  calories numeric(7, 1) not null default 0,
  protein_g numeric(6, 1) not null default 0,
  carbs_g numeric(6, 1) not null default 0,
  fat_g numeric(6, 1) not null default 0,
  created_at timestamptz not null default now()
);

create index nutrition_logs_user_date_idx on public.nutrition_logs (user_id, logged_date desc);

comment on table public.nutrition_logs is
  'A single logged food entry (from a favorite recipe scaled by grams, or free-text with manual macros) counted toward a day''s progress.';

-- ---------------------------------------------------------------------------
-- updated_at trigger (reuses public.set_updated_at from initial schema)
-- ---------------------------------------------------------------------------
create trigger nutrition_profiles_set_updated_at
before update on public.nutrition_profiles
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security — owner-only
-- ---------------------------------------------------------------------------
alter table public.nutrition_profiles enable row level security;
alter table public.nutrition_logs enable row level security;

create policy nutrition_profiles_select_own on public.nutrition_profiles
  for select using (auth.uid() = user_id);
create policy nutrition_profiles_insert_own on public.nutrition_profiles
  for insert with check (auth.uid() = user_id);
create policy nutrition_profiles_update_own on public.nutrition_profiles
  for update using (auth.uid() = user_id);
create policy nutrition_profiles_delete_own on public.nutrition_profiles
  for delete using (auth.uid() = user_id);

create policy nutrition_logs_select_own on public.nutrition_logs
  for select using (auth.uid() = user_id);
create policy nutrition_logs_insert_own on public.nutrition_logs
  for insert with check (auth.uid() = user_id);
create policy nutrition_logs_update_own on public.nutrition_logs
  for update using (auth.uid() = user_id);
create policy nutrition_logs_delete_own on public.nutrition_logs
  for delete using (auth.uid() = user_id);
