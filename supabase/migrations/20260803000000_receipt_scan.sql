-- Receipt scan: pantry freshness fields + metering table
-- Estimates are category-based windows, NOT exact expiry from the receipt.

alter table public.pantry_items
  add column if not exists purchased_at date,
  add column if not exists estimated_expires_at date,
  add column if not exists reminder_at timestamptz,
  add column if not exists reminder_type text
    check (reminder_type is null or reminder_type in ('use_soon', 'forgotten_check', 'none')),
  add column if not exists category text;

comment on column public.pantry_items.purchased_at is 'Purchase date from receipt when available; else date of accept.';
comment on column public.pantry_items.estimated_expires_at is 'Category-based freshness estimate — not an exact printed expiry.';
comment on column public.pantry_items.reminder_at is 'When to nudge the user (use_soon or forgotten_check).';
comment on column public.pantry_items.reminder_type is 'use_soon | forgotten_check | none';
comment on column public.pantry_items.category is 'dairy|meat|produce|bakery|pantry_staple|frozen|beverage|other';

-- Allow receipt as a source value (existing rows keep manual/app).
-- source remains free text; app writes 'receipt' | 'manual' | 'app'.

create table if not exists public.receipt_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  item_count integer not null default 0,
  plan_tier text not null default 'free',
  cached boolean not null default false
);

create index if not exists receipt_scans_user_id_created_at_idx
  on public.receipt_scans (user_id, created_at desc);

alter table public.receipt_scans enable row level security;

-- Users can read their own metering rows; inserts are done by the edge function (service role).
create policy receipt_scans_select_own on public.receipt_scans
  for select using (auth.uid() = user_id);
