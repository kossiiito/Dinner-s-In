-- pgTAP for pool image attempts, claiming and finishing.
-- supabase test db supabase/tests/recipe_pool_images_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(47);

insert into auth.users (id, aud, role, email)
values ('a8111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'pool-image@example.com');

-- The local database may hold other public rows. Give each three failed attempts from two days
-- ago so the claim ignores them and they do not count against today's cap.
insert into public.recipe_pool_image_attempts (recipe_id, status, created_at, finished_at)
select r.id, 'failed', now() - interval '2 days', now() - interval '2 days'
from public.recipe_pool r, generate_series(1, 3)
where r.status in ('probation', 'verified') and not r.is_private and r.image_path is null;

-- Rows that must never be claimed: draft, private, suppressed, blocked, archived.
-- Rows that may be claimed: the verified seed (first) and probation rows (oldest first).
insert into public.recipe_pool (
  id, lineage_id, status, source, creator_id, is_private, privacy_reasons,
  title, steps, servings, core_slugs, content_hash, created_at
) values
  ('e8000001-0000-4000-8000-000000000001', 'e8000001-0000-4000-8000-000000000001',
   'probation', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', false, '{}',
   'Old probation plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('1', 64), now() - interval '3 days'),
  ('e8000002-0000-4000-8000-000000000002', 'e8000002-0000-4000-8000-000000000002',
   'draft', 'seed', null, false, '{}',
   'Verified seed plate', '["Boil it.", "Serve it."]'::jsonb, 2, array['tomato'], repeat('2', 64), now() - interval '1 day'),
  ('e8000003-0000-4000-8000-000000000003', 'e8000003-0000-4000-8000-000000000003',
   'draft', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', false, '{}',
   'Draft plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('3', 64), now() - interval '4 days'),
  ('e8000004-0000-4000-8000-000000000004', 'e8000004-0000-4000-8000-000000000004',
   'private', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', true, array['custom_text'],
   'Private plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('4', 64), now() - interval '4 days'),
  ('e8000005-0000-4000-8000-000000000005', 'e8000005-0000-4000-8000-000000000005',
   'probation', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', false, '{}',
   'Suppressed plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('5', 64), now() - interval '4 days'),
  ('e8000006-0000-4000-8000-000000000006', 'e8000006-0000-4000-8000-000000000006',
   'probation', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', false, '{}',
   'Blocked plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('6', 64), now() - interval '4 days'),
  ('e8000007-0000-4000-8000-000000000007', 'e8000007-0000-4000-8000-000000000007',
   'probation', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', false, '{}',
   'Archived plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('7', 64), now() - interval '4 days');

-- Lines can only be written while a row is a draft; the seed is verified afterwards.
insert into public.recipe_ingredients (
  recipe_id, position, raw_text, display_name, ingredient_slug, role, amount, unit,
  is_to_taste, mapping_method, mapping_confidence
) values
  ('e8000002-0000-4000-8000-000000000002', 0, '2 tomatoes', 'Tomato', 'tomato', 'core', 2, 'piece', false, 'exact', 0.95),
  ('e8000002-0000-4000-8000-000000000002', 1, 'salt to taste', 'Salt', 'salt', 'staple', null, null, true, 'exact', 0.9);

update public.recipe_pool set status = 'verified' where id = 'e8000002-0000-4000-8000-000000000002';
update public.recipe_pool set status = 'suppressed' where id = 'e8000005-0000-4000-8000-000000000005';
update public.recipe_pool set status = 'blocked' where id = 'e8000006-0000-4000-8000-000000000006';
update public.recipe_pool set status = 'archived' where id = 'e8000007-0000-4000-8000-000000000007';

-- Five failed attempts from two days ago must not count against today's cap.
insert into public.recipe_pool_image_attempts (recipe_id, status, created_at, finished_at)
select 'e8000003-0000-4000-8000-000000000003', 'failed', now() - interval '2 days', now() - interval '2 days'
from generate_series(1, 5);

select has_table('public', 'recipe_pool_image_attempts', 'attempts table exists');

select is(
  (select relrowsecurity from pg_class where oid = 'public.recipe_pool_image_attempts'::regclass),
  true,
  'attempts table has RLS on'
);

select throws_ok($$select * from public.claim_pool_image_jobs(0, 3)$$, null, null, 'a cap of 0 is rejected');
select throws_ok($$select * from public.claim_pool_image_jobs(null, 3)$$, null, null, 'a null cap is rejected');
select throws_ok($$select * from public.claim_pool_image_jobs(10, 0)$$, null, null, 'a batch of 0 is rejected');
select throws_ok($$select * from public.claim_pool_image_jobs(10, 11)$$, null, null, 'a batch above 10 is rejected');

-- Verified comes before probation, whatever the age.
create temp table c1 on commit drop as select * from public.claim_pool_image_jobs(5, 1);

select is((select count(*)::int from c1), 1, 'a batch of 1 claims one row');
select is(
  (select recipe_id from c1),
  'e8000002-0000-4000-8000-000000000002'::uuid,
  'the verified seed is claimed before older probation rows'
);
select results_eq(
  $$select title, steps from c1$$,
  $$values ('Verified seed plate'::text, '["Boil it.", "Serve it."]'::jsonb)$$,
  'the claim returns title and steps'
);
select results_eq(
  $$select ingredient_names from c1$$,
  $$values (array['Tomato', 'Salt']::text[])$$,
  'the claim returns ingredient names in line order'
);
select is(
  (select status from public.recipe_pool_image_attempts where id = (select attempt_id from c1)),
  'pending',
  'a claimed attempt is pending'
);

create temp table c2 on commit drop as select * from public.claim_pool_image_jobs(5, 1);

select is(
  (select recipe_id from c2),
  'e8000001-0000-4000-8000-000000000001'::uuid,
  'the next claim takes the oldest eligible probation row'
);

select is(
  (select count(*)::int from public.claim_pool_image_jobs(5, 5)),
  0,
  'rows with a fresh pending attempt, and draft, private, suppressed, blocked and archived rows, are skipped'
);

select throws_ok(
  $$insert into public.recipe_pool_image_attempts (recipe_id) values ('e8000001-0000-4000-8000-000000000001')$$,
  '23505', null, 'a second pending attempt for one row is rejected'
);

-- Finish: success sets image_path once.
select is(
  public.finish_pool_image(
    (select attempt_id from c1), true,
    'pool/e8000002-0000-4000-8000-000000000002/11111111-1111-4111-8111-111111111111.jpg'
  ),
  true,
  'finish succeeds for a pending attempt on an eligible row'
);
select is(
  (select image_path from public.recipe_pool where id = 'e8000002-0000-4000-8000-000000000002'),
  'pool/e8000002-0000-4000-8000-000000000002/11111111-1111-4111-8111-111111111111.jpg',
  'finish sets image_path'
);
select is(
  (select status from public.recipe_pool_image_attempts where id = (select attempt_id from c1)),
  'succeeded',
  'the attempt is succeeded'
);
select is(
  public.finish_pool_image(
    (select attempt_id from c1), true,
    'pool/e8000002-0000-4000-8000-000000000002/22222222-2222-4222-8222-222222222222.jpg'
  ),
  false,
  'a second finish of the same attempt is refused'
);
select is(
  (select image_path from public.recipe_pool where id = 'e8000002-0000-4000-8000-000000000002'),
  'pool/e8000002-0000-4000-8000-000000000002/11111111-1111-4111-8111-111111111111.jpg',
  'image_path is not replaced'
);

-- A path under another row is refused and fails the attempt.
select is(
  public.finish_pool_image(
    (select attempt_id from c2), true,
    'pool/e8000003-0000-4000-8000-000000000003/33333333-3333-4333-8333-333333333333.jpg'
  ),
  false,
  'a path under another recipe is refused'
);
select is(
  (select image_path from public.recipe_pool where id = 'e8000001-0000-4000-8000-000000000001'),
  null::text,
  'a refused path leaves image_path null'
);
select is(
  (select status from public.recipe_pool_image_attempts where id = (select attempt_id from c2)),
  'failed',
  'a refused path marks the attempt failed'
);

-- Backoff and three strikes.
select is(
  (select count(*)::int from public.claim_pool_image_jobs(5, 5)),
  0,
  'a row that just failed waits out the backoff'
);

update public.recipe_pool_image_attempts
set finished_at = now() - interval '1 hour'
where recipe_id = 'e8000001-0000-4000-8000-000000000001';

create temp table c3 on commit drop as select * from public.claim_pool_image_jobs(5, 5);
select is((select recipe_id from c3), 'e8000001-0000-4000-8000-000000000001'::uuid, 'a failed row is retried after the backoff');
select is(public.finish_pool_image((select attempt_id from c3), false, null), true, 'a reported failure is recorded');

update public.recipe_pool_image_attempts
set finished_at = now() - interval '1 hour'
where recipe_id = 'e8000001-0000-4000-8000-000000000001';

create temp table c4 on commit drop as select * from public.claim_pool_image_jobs(5, 5);
select is((select count(*)::int from c4), 1, 'a second retry is claimed');
select is(public.finish_pool_image((select attempt_id from c4), false, null), true, 'the second failure is recorded');

update public.recipe_pool_image_attempts
set finished_at = now() - interval '1 hour'
where recipe_id = 'e8000001-0000-4000-8000-000000000001';

select is(
  (select count(*)::int from public.claim_pool_image_jobs(5, 5)),
  0,
  'a row with three failed attempts is not claimed again'
);

-- Cap: today holds 4 attempts (1 succeeded, 3 failed). Failures count; old days do not.
insert into public.recipe_pool (
  id, lineage_id, status, source, creator_id, is_private, privacy_reasons,
  title, steps, servings, core_slugs, content_hash, created_at
) values
  ('e8000008-0000-4000-8000-000000000008', 'e8000008-0000-4000-8000-000000000008',
   'probation', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', false, '{}',
   'Cap plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('8', 64), now() - interval '2 days'),
  ('e8000009-0000-4000-8000-000000000009', 'e8000009-0000-4000-8000-000000000009',
   'probation', 'ai_generated', 'a8111111-1111-4111-8111-111111111111', false, '{}',
   'Suppress race plate', '["Cook"]'::jsonb, 2, array['tomato'], repeat('9', 64), now() - interval '2 days');

select is(
  (select count(*)::int from public.claim_pool_image_jobs(4, 5)),
  0,
  'a reached daily cap claims nothing'
);

create temp table c5 on commit drop as select * from public.claim_pool_image_jobs(5, 5);
select is(
  (select count(*)::int from c5),
  1,
  'the batch is cut to the remaining cap, and attempts from earlier days do not count'
);

select is(
  (select count(*)::int from public.claim_pool_image_jobs(5, 5)),
  0,
  'pending attempts count toward the cap'
);

-- Stale pending attempts are failed by the next claim, and a late finish is refused.
update public.recipe_pool_image_attempts
set created_at = now() - interval '10 minutes'
where id = (select attempt_id from c5 limit 1);

create temp table c5b on commit drop as select * from public.claim_pool_image_jobs(100, 5);
select is(
  (select recipe_id from c5b),
  'e8000009-0000-4000-8000-000000000009'::uuid,
  'a stale attempt is failed, its row waits out the backoff, and only the other row is claimed'
);
select is(
  (select status from public.recipe_pool_image_attempts where id = (select attempt_id from c5 limit 1)),
  'failed',
  'the stale attempt is marked failed'
);
select is(
  public.finish_pool_image(
    (select attempt_id from c5 limit 1), true,
    'pool/' || (select recipe_id from c5 limit 1) || '/44444444-4444-4444-8444-444444444444.jpg'
  ),
  false,
  'a late finish from a stale attempt is refused'
);

-- A row suppressed, or blocked, while its image was being made gets no path.
update public.recipe_pool_image_attempts
set finished_at = now() - interval '1 hour'
where recipe_id = (select recipe_id from c5 limit 1);

create temp table c6 on commit drop as select * from public.claim_pool_image_jobs(100, 5);
update public.recipe_pool set status = 'suppressed', status_reason = 'report_threshold'
where id = (select recipe_id from c6 limit 1);

select is(
  public.finish_pool_image(
    (select attempt_id from c6 limit 1), true,
    'pool/' || (select recipe_id from c6 limit 1) || '/55555555-5555-4555-8555-555555555555.jpg'
  ),
  false,
  'finish refuses a row that was suppressed meanwhile'
);
select is(
  (select image_path from public.recipe_pool where id = (select recipe_id from c6 limit 1)),
  null::text,
  'a suppressed row gets no image_path'
);

-- Defense in depth: attempts written by hand for private, draft and already-imaged rows.
insert into public.recipe_pool_image_attempts (id, recipe_id) values
  ('a1000000-0000-4000-8000-000000000004', 'e8000004-0000-4000-8000-000000000004'),
  ('a1000000-0000-4000-8000-000000000003', 'e8000003-0000-4000-8000-000000000003'),
  ('a1000000-0000-4000-8000-000000000002', 'e8000002-0000-4000-8000-000000000002');

select is(
  public.finish_pool_image(
    'a1000000-0000-4000-8000-000000000004', true,
    'pool/e8000004-0000-4000-8000-000000000004/66666666-6666-4666-8666-666666666666.jpg'
  ),
  false,
  'finish refuses a private row'
);
select is(
  public.finish_pool_image(
    'a1000000-0000-4000-8000-000000000003', true,
    'pool/e8000003-0000-4000-8000-000000000003/77777777-7777-4777-8777-777777777777.jpg'
  ),
  false,
  'finish refuses a draft row'
);
select is(
  public.finish_pool_image(
    'a1000000-0000-4000-8000-000000000002', true,
    'pool/e8000002-0000-4000-8000-000000000002/88888888-8888-4888-8888-888888888888.jpg'
  ),
  false,
  'finish refuses a row that already has an image'
);
select is(
  (select count(*)::int from public.recipe_pool
   where image_path is not null
     and id::text like 'e800000%'
     and id <> 'e8000002-0000-4000-8000-000000000002'),
  0,
  'no other test row received an image_path'
);

-- Grants and cron.
select is(
  has_function_privilege('authenticated', 'public.claim_pool_image_jobs(int, int)', 'execute')
    or has_function_privilege('anon', 'public.claim_pool_image_jobs(int, int)', 'execute'),
  false,
  'clients cannot claim'
);
select is(
  has_function_privilege('authenticated', 'public.finish_pool_image(uuid, boolean, text)', 'execute')
    or has_function_privilege('anon', 'public.finish_pool_image(uuid, boolean, text)', 'execute'),
  false,
  'clients cannot finish'
);
select is(
  has_function_privilege('service_role', 'public.claim_pool_image_jobs(int, int)', 'execute')
    and has_function_privilege('service_role', 'public.finish_pool_image(uuid, boolean, text)', 'execute'),
  true,
  'service_role can claim and finish'
);
select is(
  has_function_privilege('authenticated', 'public.kick_pool_image_worker()', 'execute')
    or has_function_privilege('anon', 'public.kick_pool_image_worker()', 'execute'),
  false,
  'clients cannot kick the worker'
);
select is(
  has_table_privilege('authenticated', 'public.recipe_pool_image_attempts', 'select')
    or has_table_privilege('anon', 'public.recipe_pool_image_attempts', 'select'),
  false,
  'clients cannot read attempts'
);
select is(public.kick_pool_image_worker(), false, 'kick does nothing without Vault secrets');
select is(
  (select count(*)::int from cron.job where jobname = 'pool-image-worker'),
  1,
  'the worker cron job is scheduled'
);

select * from finish();

rollback;
