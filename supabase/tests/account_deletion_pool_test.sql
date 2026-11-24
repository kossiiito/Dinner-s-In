-- pgTAP for account deletion of private and draft pool rows, private favorite
-- illustrations, and the recipe_pool column grant that hides creator_id.
-- supabase test db supabase/tests/account_deletion_pool_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(38);

-- A deletes their account, B is another user, C has no pool rows.
insert into auth.users (id, aud, role, email)
values
  ('a3111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'acct-del-a@example.com'),
  ('b3222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'acct-del-b@example.com'),
  ('c3333333-3333-4333-8333-333333333333', 'authenticated', 'authenticated', 'acct-del-c@example.com');

create function pg_temp.hash(p_seed text)
returns text
language sql
as $$ select md5('acct-del-' || p_seed) || md5('acct-del-b-' || p_seed) $$;

-- Drafts first: recipe_ingredients only accept rows while the parent is a draft.
insert into public.recipe_pool (id, status, source, creator_id, is_private, privacy_reasons, title, steps, servings, content_hash)
values
  ('a3000001-0000-4000-8000-000000000001', 'draft', 'ai_generated', 'a3111111-1111-4111-8111-111111111111', true, '{custom_text}', 'Private plate', '["Cook"]', 2, pg_temp.hash('p1')),
  ('a3000002-0000-4000-8000-000000000002', 'draft', 'ai_generated', 'a3111111-1111-4111-8111-111111111111', true, '{child_profile}', 'Archived plate', '["Cook"]', 2, pg_temp.hash('p2')),
  ('a3000003-0000-4000-8000-000000000003', 'blocked', 'ai_generated', 'a3111111-1111-4111-8111-111111111111', true, '{family_share}', 'Blocked plate', '["Cook"]', 2, pg_temp.hash('p3')),
  ('a3000004-0000-4000-8000-000000000004', 'draft', 'ai_generated', 'a3111111-1111-4111-8111-111111111111', false, '{}', 'Draft plate', '["Cook"]', 2, pg_temp.hash('d1')),
  ('a3000006-0000-4000-8000-000000000006', 'draft', 'ai_generated', 'a3111111-1111-4111-8111-111111111111', false, '{}', 'Parent draft', '["Cook"]', 2, pg_temp.hash('d2')),
  ('b3000001-0000-4000-8000-000000000001', 'private', 'ai_generated', 'b3222222-2222-4222-8222-222222222222', true, '{custom_text}', 'Other private', '["Cook"]', 2, pg_temp.hash('bp')),
  ('b3000002-0000-4000-8000-000000000002', 'draft', 'ai_generated', 'b3222222-2222-4222-8222-222222222222', false, '{}', 'Other draft', '["Cook"]', 2, pg_temp.hash('bd')),
  ('b3000003-0000-4000-8000-000000000003', 'blocked', 'ai_generated', 'b3222222-2222-4222-8222-222222222222', true, '{custom_text}', 'Other blocked', '["Cook"]', 2, pg_temp.hash('bb'));

insert into public.recipe_pool (id, status, source, creator_id, is_private, title, steps, servings, core_slugs, content_hash)
values ('a3000005-0000-4000-8000-000000000005', 'probation', 'ai_generated', 'a3111111-1111-4111-8111-111111111111', false, 'Public plate', '["Cook"]', 2, '{tomato}', pg_temp.hash('pub'));

-- A public version 2 forked from A's draft: the draft must survive as its parent.
insert into public.recipe_pool (id, lineage_id, version, parent_version_id, status, source, creator_id, is_private, title, steps, servings, core_slugs, content_hash)
values (
  'a3000007-0000-4000-8000-000000000007', 'a3000006-0000-4000-8000-000000000006', 2,
  'a3000006-0000-4000-8000-000000000006', 'probation', 'ai_generated',
  'a3111111-1111-4111-8111-111111111111', false, 'Public child', '["Cook"]', 2, '{tomato}', pg_temp.hash('child')
);

insert into public.recipe_ingredients (recipe_id, position, raw_text, display_name, ingredient_slug, role, amount, unit, mapping_method, mapping_confidence)
values
  ('a3000001-0000-4000-8000-000000000001', 0, '2 tomatoes', 'Tomato', 'tomato', 'core', 2, 'piece', 'exact', 0.95),
  ('a3000002-0000-4000-8000-000000000002', 0, '2 tomatoes', 'Tomato', 'tomato', 'core', 2, 'piece', 'exact', 0.95),
  ('a3000004-0000-4000-8000-000000000004', 0, '2 tomatoes', 'Tomato', 'tomato', 'core', 2, 'piece', 'exact', 0.95),
  ('b3000002-0000-4000-8000-000000000002', 0, '2 tomatoes', 'Tomato', 'tomato', 'core', 2, 'piece', 'exact', 0.95);

update public.recipe_pool set status = 'private'
where id in ('a3000001-0000-4000-8000-000000000001', 'a3000002-0000-4000-8000-000000000002');
update public.recipe_pool set status = 'archived'
where id = 'a3000002-0000-4000-8000-000000000002';

insert into public.recipe_pool_qa (recipe_id, passed, reasons) values
  ('a3000001-0000-4000-8000-000000000001', true, '{}'),
  ('a3000004-0000-4000-8000-000000000004', true, '{}'),
  ('b3000002-0000-4000-8000-000000000002', true, '{}');

insert into public.recipe_pool_image_attempts (recipe_id, status) values
  ('a3000004-0000-4000-8000-000000000004', 'failed');

insert into public.user_recipe_interactions (user_id, recipe_id, event, client_event_id) values
  ('a3111111-1111-4111-8111-111111111111', 'a3000001-0000-4000-8000-000000000001', 'cooked', '1a300000-0000-4000-8000-000000000001'),
  ('a3111111-1111-4111-8111-111111111111', 'a3000004-0000-4000-8000-000000000004', 'favorited', '1a300000-0000-4000-8000-000000000002'),
  ('b3222222-2222-4222-8222-222222222222', 'a3000005-0000-4000-8000-000000000005', 'cooked', '1a300000-0000-4000-8000-000000000003');

insert into public.recipes (id, cache_key, title, body_json) values
  ('a3100001-0000-4000-8000-000000000001', 'acct-del-r1', 'Shared', jsonb_build_object(
    'title', 'Shared',
    'illustration_url', 'http://127.0.0.1:54321/storage/v1/object/public/recipe-illustrations/a3100001-0000-4000-8000-000000000001/a3200001-0000-4000-8000-000000000001.jpg'
  )),
  ('a3100002-0000-4000-8000-000000000002', 'acct-del-r2', 'Private', '{"title":"Private"}'),
  ('a3100003-0000-4000-8000-000000000003', 'acct-del-r3', 'Copied', '{"title":"Copied"}'),
  ('a3100004-0000-4000-8000-000000000004', 'acct-del-r4', 'Foreign', '{"title":"Foreign"}'),
  ('a3100005-0000-4000-8000-000000000005', 'acct-del-r5', 'Plain', '{"title":"Plain"}');

insert into public.recommendation_sessions (id, user_id, context_hash, pantry_mode, exploration_eligible, algorithm_version)
values ('a3400001-0000-4000-8000-000000000001', 'a3111111-1111-4111-8111-111111111111', repeat('a', 64), 'shopping_trip', false, 'test');
insert into public.recommendation_serves (user_id, idempotency_key, session_id, recipe_id, was_exploration, recipes_row_id)
values
  ('a3111111-1111-4111-8111-111111111111', 'acct-del-serve-1', 'a3400001-0000-4000-8000-000000000001',
   'a3000001-0000-4000-8000-000000000001', false, 'a3100005-0000-4000-8000-000000000005'),
  ('a3111111-1111-4111-8111-111111111111', 'acct-del-serve-2', 'a3400001-0000-4000-8000-000000000001',
   'a3000005-0000-4000-8000-000000000005', false, 'a3100005-0000-4000-8000-000000000005');

create function pg_temp.url(p_recipe text, p_object text)
returns text
language sql
as $$
  select 'http://127.0.0.1:54321/storage/v1/object/public/recipe-illustrations/' || p_recipe || '/' || p_object || '.jpg'
$$;

insert into public.favorites (user_id, recipe_id, recipe_snapshot) values
  -- Shared: the recipe row holds the same URL.
  ('a3111111-1111-4111-8111-111111111111', 'a3100001-0000-4000-8000-000000000001',
   jsonb_build_object('title', 'Shared', 'illustration_url', pg_temp.url('a3100001-0000-4000-8000-000000000001', 'a3200001-0000-4000-8000-000000000001'))),
  -- Private: only A references it.
  ('a3111111-1111-4111-8111-111111111111', 'a3100002-0000-4000-8000-000000000002',
   jsonb_build_object('title', 'Mine', 'illustration_url', pg_temp.url('a3100002-0000-4000-8000-000000000002', 'a3200002-0000-4000-8000-000000000002'))),
  -- Copied: B's favorite holds the same URL.
  ('a3111111-1111-4111-8111-111111111111', 'a3100003-0000-4000-8000-000000000003',
   jsonb_build_object('title', 'Copied', 'illustration_url', pg_temp.url('a3100003-0000-4000-8000-000000000003', 'a3200003-0000-4000-8000-000000000003'))),
  ('b3222222-2222-4222-8222-222222222222', 'a3100003-0000-4000-8000-000000000003',
   jsonb_build_object('title', 'Copied', 'illustration_url', pg_temp.url('a3100003-0000-4000-8000-000000000003', 'a3200003-0000-4000-8000-000000000003'))),
  -- Not in the bucket: never a storage path.
  ('a3111111-1111-4111-8111-111111111111', 'a3100004-0000-4000-8000-000000000004',
   '{"title":"Foreign","illustration_url":"https://example.com/a3100004-0000-4000-8000-000000000004/x.jpg"}'),
  -- No snapshot URL at all.
  ('a3111111-1111-4111-8111-111111111111', 'a3100005-0000-4000-8000-000000000005', '{"title":"Plain"}'),
  -- B's own private picture.
  ('b3222222-2222-4222-8222-222222222222', 'a3100002-0000-4000-8000-000000000002',
   jsonb_build_object('title', 'Theirs', 'illustration_url', pg_temp.url('a3100002-0000-4000-8000-000000000002', 'b3200002-0000-4000-8000-000000000002')));

-- Privileges: service role only.
select ok(
  not has_function_privilege('authenticated', 'public.delete_account_pool_rows(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.delete_account_pool_rows(uuid)', 'execute'),
  'clients cannot purge pool rows'
);
select ok(
  has_function_privilege('service_role', 'public.delete_account_pool_rows(uuid)', 'execute'),
  'the service role can purge pool rows'
);
select ok(
  not has_function_privilege('authenticated', 'public.account_private_illustration_paths(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.account_private_illustration_paths(uuid)', 'execute'),
  'clients cannot list illustration paths'
);
select ok(
  has_function_privilege('service_role', 'public.account_private_illustration_paths(uuid)', 'execute'),
  'the service role can list illustration paths'
);

-- Illustration paths.
select is(
  public.account_private_illustration_paths('a3111111-1111-4111-8111-111111111111'),
  array['a3100002-0000-4000-8000-000000000002/a3200002-0000-4000-8000-000000000002.jpg']::text[],
  'only the picture no recipe and no other user references is private'
);
select is(
  public.account_private_illustration_paths('c3333333-3333-4333-8333-333333333333'),
  '{}'::text[],
  'a user without favorites has no paths'
);
select throws_ok(
  $$ select public.account_private_illustration_paths(null) $$,
  'P0001',
  null,
  'a null user is refused'
);

-- Column grants, read as a client.
select set_config('request.jwt.claims', '{"sub":"b3222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select title from public.recipe_pool where id = 'a3000005-0000-4000-8000-000000000005'),
  'Public plate',
  'a client still reads public pool columns'
);
select throws_ok(
  $$ select creator_id from public.recipe_pool where id = 'a3000005-0000-4000-8000-000000000005' $$,
  '42501',
  null,
  'a client cannot read creator_id'
);
select throws_ok(
  $$ select * from public.recipe_pool where id = 'a3000005-0000-4000-8000-000000000005' $$,
  '42501',
  null,
  'select * no longer reaches creator_id'
);
select is(
  (select count(*)::int from public.recipe_pool where id = 'b3000001-0000-4000-8000-000000000001'),
  1,
  'the owner still sees their private row through the policy'
);
select is(
  (select count(*)::int from public.recipe_pool where id = 'a3000001-0000-4000-8000-000000000001'),
  0,
  'another user still cannot see a private row'
);
select is(
  (select count(*)::int from public.recipe_ingredients where recipe_id = 'b3000002-0000-4000-8000-000000000002'),
  1,
  'recipe_ingredients policy still resolves through recipe_pool'
);

reset role;

select ok(
  not has_table_privilege('anon', 'public.recipe_pool', 'select')
  and not has_column_privilege('anon', 'public.recipe_pool', 'title', 'select'),
  'anon has no recipe_pool select'
);

-- The guard still protects private rows outside account deletion.
select throws_ok(
  $$ delete from public.recipe_pool where id = 'a3000002-0000-4000-8000-000000000002' $$,
  'P0001',
  null,
  'an archived private row cannot be deleted directly'
);

-- Purge.
select is(
  public.delete_account_pool_rows('a3111111-1111-4111-8111-111111111111'),
  '{"recipe_pool": 4, "recommendation_serves": 1}'::jsonb,
  'four rows and their one serve are purged'
);
select is(
  (select count(*)::int from public.recipe_pool where id in (
    'a3000001-0000-4000-8000-000000000001', 'a3000002-0000-4000-8000-000000000002',
    'a3000003-0000-4000-8000-000000000003', 'a3000004-0000-4000-8000-000000000004')),
  0,
  'private (private, archived, blocked) and draft rows are gone'
);
select is(
  (select count(*)::int from public.recipe_ingredients where recipe_id in (
    'a3000001-0000-4000-8000-000000000001', 'a3000002-0000-4000-8000-000000000002',
    'a3000004-0000-4000-8000-000000000004')),
  0,
  'their ingredient lines are gone'
);
select is(
  (select count(*)::int from public.recipe_pool_qa where recipe_id in (
    'a3000001-0000-4000-8000-000000000001', 'a3000004-0000-4000-8000-000000000004')),
  0,
  'their QA rows are gone'
);
select is(
  (select count(*)::int from public.recipe_pool_image_attempts where recipe_id = 'a3000004-0000-4000-8000-000000000004'),
  0,
  'their image attempts are gone'
);
select is(
  (select count(*)::int from public.user_recipe_interactions where recipe_id in (
    'a3000001-0000-4000-8000-000000000001', 'a3000004-0000-4000-8000-000000000004')),
  0,
  'their interactions are gone'
);
select is(
  (select count(*)::int from public.recipe_status_log where recipe_id in (
    'a3000001-0000-4000-8000-000000000001', 'a3000002-0000-4000-8000-000000000002')),
  0,
  'their status log is gone'
);
select is(
  (select count(*)::int from public.recommendation_serves where idempotency_key = 'acct-del-serve-1'),
  0,
  'the serve of a purged row is gone'
);
select is(
  (select count(*)::int from public.recommendation_serves where idempotency_key = 'acct-del-serve-2'),
  1,
  'the serve of a public row stays until the profile cascade'
);
select is(
  (select creator_id from public.recipe_pool where id = 'a3000005-0000-4000-8000-000000000005'),
  'a3111111-1111-4111-8111-111111111111'::uuid,
  'the public row stays (creator_id is cleared later by the profile delete)'
);
select is(
  (select count(*)::int from public.user_recipe_interactions where recipe_id = 'a3000005-0000-4000-8000-000000000005'),
  1,
  'other users keep their interactions on the public row'
);
select is(
  (select count(*)::int from public.recipe_pool where id in (
    'a3000006-0000-4000-8000-000000000006', 'a3000007-0000-4000-8000-000000000007')),
  2,
  'a draft with a newer public version stays with that version'
);
select is(
  (select count(*)::int from public.recipe_pool where id in (
    'b3000001-0000-4000-8000-000000000001', 'b3000002-0000-4000-8000-000000000002',
    'b3000003-0000-4000-8000-000000000003')),
  3,
  'another user''s private, blocked and draft rows stay'
);
select is(
  (select count(*)::int from public.recipe_ingredients where recipe_id = 'b3000002-0000-4000-8000-000000000002'),
  1,
  'another user''s ingredient lines stay'
);
select ok(
  current_setting('mealbuddy.account_delete', true) is distinct from 'on',
  'the guard bypass is switched off again'
);
select throws_ok(
  $$ delete from public.recipe_pool where id = 'b3000003-0000-4000-8000-000000000003' $$,
  'P0001',
  null,
  'after the purge the guard still refuses other private deletes'
);
select is(
  (select count(*)::int from public.recipe_pool where id = 'b3000003-0000-4000-8000-000000000003'),
  1,
  'the refused delete changed nothing'
);

-- Repeat and empty users.
select is(
  public.delete_account_pool_rows('a3111111-1111-4111-8111-111111111111'),
  '{"recipe_pool": 0, "recommendation_serves": 0}'::jsonb,
  'a repeated purge is a no-op'
);
select is(
  public.delete_account_pool_rows('c3333333-3333-4333-8333-333333333333'),
  '{"recipe_pool": 0, "recommendation_serves": 0}'::jsonb,
  'a user with no pool rows purges nothing'
);
select throws_ok(
  $$ select public.delete_account_pool_rows(null) $$,
  'P0001',
  null,
  'a null user is refused'
);

-- The profile delete then anonymizes the kept public rows.
delete from public.profiles where id = 'a3111111-1111-4111-8111-111111111111';
select is(
  (select count(*)::int from public.recipe_pool where id in (
    'a3000005-0000-4000-8000-000000000005', 'a3000006-0000-4000-8000-000000000006',
    'a3000007-0000-4000-8000-000000000007') and creator_id is null),
  3,
  'the profile delete keeps the kept rows and clears their creator'
);
select is(
  (select count(*)::int from public.recipe_pool where id = 'a3000005-0000-4000-8000-000000000005'),
  1,
  'the public row survives the account'
);
select is(
  (select count(*)::int from public.favorites where user_id = 'b3222222-2222-4222-8222-222222222222'),
  2,
  'another user''s favorites stay'
);

select * from finish();
rollback;
