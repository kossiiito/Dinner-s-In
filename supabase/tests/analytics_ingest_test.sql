-- pgTAP for product analytics ingest: clients write only through track_events,
-- which takes the user from the JWT, honours the per-account opt-in, accepts
-- allowlisted events with exact enum/bool/count props, caps batch and payload
-- size, rate-limits per user, and a pg_cron job purges rows older than 180 days.
-- supabase test db supabase/tests/analytics_ingest_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(25);

insert into auth.users (id, aud, role, email)
values
  ('a5111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'analytics-a@example.com'),
  ('b5222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'analytics-b@example.com');

-- schema -----------------------------------------------------------------------

select col_not_null('public', 'profiles', 'analytics_opt_in', 'profiles.analytics_opt_in is not null');
select col_default_is('public', 'profiles', 'analytics_opt_in', 'false', 'analytics consent is off by default');

select is(
  (select count(*)::int from cron.job where jobname = 'purge-analytics-events'),
  1,
  'a pg_cron job purges old analytics events'
);

-- anon -------------------------------------------------------------------------

set local role anon;

select throws_ok(
  $$ select public.track_events('[{"name":"app_open","props":{}}]'::jsonb) $$,
  '42501',
  null,
  'anon cannot call track_events'
);

reset role;

-- user A, consent off ----------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"a5111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$ insert into public.analytics_events (user_id, event_name)
     values ('a5111111-1111-4111-8111-111111111111', 'app_open') $$,
  '42501',
  null,
  'a signed-in user cannot insert analytics_events directly'
);

select is(
  public.track_events('[{"name":"app_open","props":{}}]'::jsonb),
  0,
  'without consent a valid batch is accepted but nothing is stored'
);

select is(
  (select count(*)::int from public.analytics_events),
  0,
  'no row exists while consent is off'
);

select lives_ok(
  $$ update public.profiles set analytics_opt_in = true
     where id = 'a5111111-1111-4111-8111-111111111111' $$,
  'the user can turn their own consent on'
);

-- user A, consent on -----------------------------------------------------------

select is(
  public.track_events($$[
    {"name":"recipe_generated","props":{"source":"pool"}},
    {"name":"pantry_item_added","props":{"count":3,"via":"receipt"}},
    {"name":"receipt_scanned","props":{"success":false}}
  ]$$::jsonb),
  3,
  'a valid batch of three is stored'
);

select results_eq(
  $$ select user_id, event_name, properties from public.analytics_events order by id $$,
  $$ values
       ('a5111111-1111-4111-8111-111111111111'::uuid, 'recipe_generated', '{"source":"pool"}'::jsonb),
       ('a5111111-1111-4111-8111-111111111111'::uuid, 'pantry_item_added', '{"count":3,"via":"receipt"}'::jsonb),
       ('a5111111-1111-4111-8111-111111111111'::uuid, 'receipt_scanned', '{"success":false}'::jsonb) $$,
  'rows carry the JWT user and the validated props'
);

select throws_ok(
  $$ select public.track_events('[{"name":"app_open","props":{},"user_id":"b5222222-2222-4222-8222-222222222222"}]'::jsonb) $$,
  '22023', 'invalid_event',
  'a user_id in the payload is rejected, never used'
);

select throws_ok(
  $$ select public.track_events('[{"name":"weekly_plan_saved","props":{}}]'::jsonb) $$,
  '22023', 'invalid_event',
  'an event outside the allowlist is rejected'
);

select throws_ok(
  $$ select public.track_events('[{"name":"recipe_generated","props":{"source":"Chicken soup with garlic"}}]'::jsonb) $$,
  '22023', 'invalid_event',
  'free text in an enum prop is rejected'
);

select throws_ok(
  $$ select public.track_events('[{"name":"recipe_generated","props":{"source":"ai","title":"Soup"}}]'::jsonb) $$,
  '22023', 'invalid_event',
  'an undeclared prop key is rejected'
);

select throws_ok(
  $$ select public.track_events('[{"name":"recipe_generated","props":{}}]'::jsonb) $$,
  '22023', 'invalid_event',
  'a missing declared prop is rejected'
);

select throws_ok(
  $$ select public.track_events('[{"name":"pantry_item_added","props":{"count":{"n":1},"via":"manual"}}]'::jsonb) $$,
  '22023', 'invalid_event',
  'a nested value is rejected'
);

select throws_ok(
  $$ select public.track_events('[{"name":"pantry_item_added","props":{"count":1.5,"via":"manual"}}]'::jsonb) $$,
  '22023', 'invalid_event',
  'a non-integer count is rejected'
);

select throws_ok(
  $$ select public.track_events('[{"name":"pantry_item_added","props":{"count":501,"via":"manual"}}]'::jsonb) $$,
  '22023', 'invalid_event',
  'a count above the cap is rejected'
);

select throws_ok(
  $$ select public.track_events((select jsonb_agg('{"name":"app_open","props":{}}'::jsonb) from generate_series(1, 21))) $$,
  '22023', 'batch_too_large',
  'a batch over 20 events is rejected'
);

select throws_ok(
  $$ select public.track_events('[]'::jsonb) $$,
  '22023', 'invalid_batch',
  'an empty batch is rejected'
);

select throws_ok(
  $$ select public.track_events(jsonb_build_array(jsonb_build_object('name', 'app_open', 'props', jsonb_build_object('x', repeat('a', 5000))))) $$,
  '22023', 'payload_too_large',
  'a payload over the size cap is rejected before validation'
);

select is(
  (select count(*)::int from public.analytics_events),
  3,
  'rejected batches stored nothing'
);

-- rate limit -------------------------------------------------------------------

reset role;

insert into public.analytics_events (user_id, event_name)
select 'a5111111-1111-4111-8111-111111111111', 'app_open' from generate_series(1, 116);

set local role authenticated;

select throws_ok(
  $$ select public.track_events((select jsonb_agg('{"name":"app_open","props":{}}'::jsonb) from generate_series(1, 2))) $$,
  'P0001', 'rate_limited',
  'more than 120 events a minute from one user is refused'
);

-- retention --------------------------------------------------------------------

select throws_ok(
  $$ select public.purge_old_analytics_events() $$,
  '42501',
  null,
  'clients cannot run the purge'
);

reset role;

insert into public.analytics_events (user_id, event_name, created_at)
values ('b5222222-2222-4222-8222-222222222222', 'app_open', now() - interval '181 days');

select is(
  public.purge_old_analytics_events(),
  1,
  'the purge deletes only rows older than 180 days'
);

select * from finish();
rollback;
