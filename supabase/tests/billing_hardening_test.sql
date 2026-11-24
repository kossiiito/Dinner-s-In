-- pgTAP for billing hardening: one subscriptions row per (user_id, provider),
-- no client inserts into meal_generations or analytics_events, and a size
-- bound on favorites.recipe_snapshot.
-- supabase test db supabase/tests/billing_hardening_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(14);

insert into auth.users (id, aud, role, email)
values
  ('a4111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'billing-a@example.com'),
  ('b4222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'billing-b@example.com');

insert into public.recipes (id, cache_key, title, body_json)
values ('a4000001-0000-4000-8000-000000000001', 'billing-hardening-test-recipe', 'Test plate', '{"title":"Test plate"}');

-- subscriptions --------------------------------------------------------------

insert into public.subscriptions (user_id, provider, status, last_event_at)
values ('a4111111-1111-4111-8111-111111111111', 'revenuecat', 'active', '2026-11-01T00:00:00Z');

select throws_ok(
  $$ insert into public.subscriptions (user_id, provider, status)
     values ('a4111111-1111-4111-8111-111111111111', 'revenuecat', 'expired') $$,
  '23505',
  null,
  'a second revenuecat row for the same user is rejected'
);

select lives_ok(
  $$ insert into public.subscriptions (user_id, provider, status)
     values ('a4111111-1111-4111-8111-111111111111', 'other_store', 'active') $$,
  'another provider for the same user is allowed'
);

select lives_ok(
  $$ insert into public.subscriptions (user_id, provider, status)
     values ('b4222222-2222-4222-8222-222222222222', 'revenuecat', 'active') $$,
  'another user gets their own revenuecat row'
);

select is(
  (select count(*)::int from public.subscriptions
   where user_id = 'a4111111-1111-4111-8111-111111111111' and provider = 'revenuecat'),
  1,
  'exactly one revenuecat row remains for user A'
);

-- What the webhook sends on its first write: conflict leaves the row alone.
select lives_ok(
  $$ insert into public.subscriptions (user_id, provider, status, last_event_at)
     values ('a4111111-1111-4111-8111-111111111111', 'revenuecat', 'expired', '2026-10-01T00:00:00Z')
     on conflict (user_id, provider) do nothing $$,
  'insert on conflict (user_id, provider) do nothing resolves against the constraint'
);

select is(
  (select status from public.subscriptions
   where user_id = 'a4111111-1111-4111-8111-111111111111' and provider = 'revenuecat'),
  'active',
  'the conflicting older write did not overwrite the stored row'
);

-- insert policies -------------------------------------------------------------

select is(
  (select count(*)::int from pg_policies
   where schemaname = 'public'
     and policyname in ('meal_gen_insert_own', 'analytics_insert_own')),
  0,
  'client insert policies on meal_generations and analytics_events are gone'
);

insert into public.meal_generations (user_id, prompt_hash)
values ('a4111111-1111-4111-8111-111111111111', 'billing-hardening-test');

select set_config('request.jwt.claims', '{"sub":"a4111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$ insert into public.meal_generations (user_id, prompt_hash)
     values ('a4111111-1111-4111-8111-111111111111', 'client-insert') $$,
  '42501',
  null,
  'a signed-in user cannot insert their own meal_generations row'
);

select throws_ok(
  $$ insert into public.analytics_events (user_id, event_name)
     values ('a4111111-1111-4111-8111-111111111111', 'client_event') $$,
  '42501',
  null,
  'a signed-in user cannot insert their own analytics_events row'
);

select is(
  (select count(*)::int from public.meal_generations where prompt_hash = 'billing-hardening-test'),
  1,
  'a signed-in user still reads their own meal_generations rows'
);

-- favorites.recipe_snapshot size ------------------------------------------------

select lives_ok(
  $$ insert into public.favorites (user_id, recipe_id, recipe_snapshot)
     values ('a4111111-1111-4111-8111-111111111111', 'a4000001-0000-4000-8000-000000000001',
             jsonb_build_object('title', 'Big but fine', 'notes', repeat('x', 200000))) $$,
  'a 200 KB snapshot is accepted'
);

delete from public.favorites where user_id = 'a4111111-1111-4111-8111-111111111111';

select throws_ok(
  $$ insert into public.favorites (user_id, recipe_id, recipe_snapshot)
     values ('a4111111-1111-4111-8111-111111111111', 'a4000001-0000-4000-8000-000000000001',
             jsonb_build_object('title', 'Too big', 'notes', repeat('x', 270000))) $$,
  '23514',
  null,
  'a snapshot over 256 KiB is rejected'
);

select lives_ok(
  $$ insert into public.favorites (user_id, recipe_id)
     values ('a4111111-1111-4111-8111-111111111111', 'a4000001-0000-4000-8000-000000000001') $$,
  'a favorite without a snapshot is still accepted'
);

reset role;

select is(
  (select count(*)::int from public.favorites where user_id = 'a4111111-1111-4111-8111-111111111111'),
  1,
  'only the accepted favorite rows exist for user A'
);

select * from finish();
rollback;
