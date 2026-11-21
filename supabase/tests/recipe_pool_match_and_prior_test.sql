-- pgTAP for match_pool_candidates and set_seed_prior.
-- Run this file by path. The older SQL files in this directory are not pgTAP.
-- supabase test db supabase/tests/recipe_pool_match_and_prior_test.sql
-- Everything rolls back, including archiving the pool rows that already exist locally.

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(46);

-- Short id prefixes (91, 92, ...) keep the expected lists readable. Order is preserved.
create function pg_temp.pool_ids(
  p_pantry text[],
  p_mode public.pool_pantry_mode default 'mainly_pantry',
  p_blocked text[] default '{}',
  p_diets text[] default '{}',
  p_excluded uuid[] default '{}',
  p_probation boolean default false,
  p_max integer default null,
  p_limit integer default 150
)
returns text
language sql
as $$
  select coalesce(string_agg(left(m.id::text, 2), ',' order by m.n), '')
  from public.match_pool_candidates(
    p_pantry, p_mode, p_blocked, p_diets, p_excluded, p_probation, p_max, p_limit
  ) with ordinality as m(id, status, core_family_slugs, all_ingredient_slugs, total_minutes, alpha, beta, n)
$$;

create function pg_temp.prior_of(p_id uuid)
returns text
language sql
as $$
  select alpha::text || '/' || beta::text || '/' || prior_alpha::text || '/' || prior_beta::text
  from public.recipe_pool_stats
  where recipe_id = p_id
$$;

-- Start from an empty pool whatever the local database holds.
update public.recipe_pool
set status = 'archived', status_reason = 'pgtap isolation'
where status in ('probation', 'verified');

select lives_ok(
  $$select * from public.match_pool_candidates(
    array['chicken'], 'mainly_pantry', '{}', '{}', '{}', false, null
  )$$,
  'an empty pool does not raise'
);

select is(pg_temp.pool_ids(array['chicken']), '', 'an empty pool returns no rows');

insert into auth.users (id, aud, role, email)
values ('9b111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'pool-match-user@example.com');

-- 91 and 92 verified with a pantry match, 93 has no family in the pantry, 94 has two outside
-- families, 95 is probation. 96 to 99 are drafts, so the candidate filter never sees them.
insert into public.recipe_pool (
  id, lineage_id, status, source, is_private, title, steps, servings, total_minutes,
  core_slugs, core_family_slugs, allergen_groups, diet_tags, content_hash
) values
  (
    '91111111-1111-4111-8111-111111111111', '91111111-1111-4111-8111-111111111111',
    'verified', 'seed', false, 'Chicken rice', '["Cook"]'::jsonb, 2, 30,
    array['chicken_breast', 'rice'], array['chicken', 'rice'],
    array['gluten', 'soy'], array['vegetarian'], repeat('1', 64)
  ),
  (
    '92222222-2222-4222-8222-222222222222', '92222222-2222-4222-8222-222222222222',
    'verified', 'seed', false, 'Chicken broccoli', '["Cook"]'::jsonb, 2, 90,
    array['chicken_breast', 'broccoli'], array['chicken', 'broccoli'],
    '{}', '{}', repeat('2', 64)
  ),
  (
    '93333333-3333-4333-8333-333333333333', '93333333-3333-4333-8333-333333333333',
    'verified', 'seed', false, 'Beef stew', '["Cook"]'::jsonb, 2, 45,
    array['beef', 'onion', 'carrot'], array['beef', 'onion', 'carrot'],
    '{}', '{}', repeat('3', 64)
  ),
  (
    '94444444-4444-4444-8444-444444444444', '94444444-4444-4444-8444-444444444444',
    'verified', 'seed', false, 'Chicken veg', '["Cook"]'::jsonb, 2, 45,
    array['chicken_breast', 'onion', 'carrot'], array['chicken', 'onion', 'carrot'],
    '{}', '{}', repeat('4', 64)
  ),
  (
    '95555555-5555-4555-8555-555555555555', '95555555-5555-4555-8555-555555555555',
    'probation', 'ai_generated', false, 'Chicken rice AI', '["Cook"]'::jsonb, 2, 45,
    array['chicken_breast', 'rice'], array['chicken', 'rice'],
    '{}', '{}', repeat('5', 64)
  ),
  (
    '96666666-6666-4666-8666-666666666666', '96666666-6666-4666-8666-666666666666',
    'draft', 'seed', false, 'Prior target', '["Cook"]'::jsonb, 2, 30,
    '{}', '{}', '{}', '{}', repeat('6', 64)
  ),
  (
    '97777777-7777-4777-8777-777777777777', '97777777-7777-4777-8777-777777777777',
    'draft', 'seed', false, 'Prior has interactions', '["Cook"]'::jsonb, 2, 30,
    '{}', '{}', '{}', '{}', repeat('7', 64)
  ),
  (
    '98888888-8888-4888-8888-888888888888', '98888888-8888-4888-8888-888888888888',
    'draft', 'seed', false, 'Prior without stats', '["Cook"]'::jsonb, 2, 30,
    '{}', '{}', '{}', '{}', repeat('8', 64)
  ),
  (
    '99999999-9999-4999-8999-999999999999', '99999999-9999-4999-8999-999999999999',
    'draft', 'ai_generated', false, 'Prior not seed', '["Cook"]'::jsonb, 2, 30,
    '{}', '{}', '{}', '{}', repeat('9', 64)
  );

insert into public.recipe_pool_stats (recipe_id, prior_alpha, prior_beta, alpha, beta)
values
  ('91111111-1111-4111-8111-111111111111', 4, 1, 4, 1),
  ('92222222-2222-4222-8222-222222222222', 3, 2, 3, 2),
  ('93333333-3333-4333-8333-333333333333', 2, 3, 2, 3),
  ('94444444-4444-4444-8444-444444444444', 2, 3, 2, 3),
  ('95555555-5555-4555-8555-555555555555', 2, 3, 2, 3),
  ('96666666-6666-4666-8666-666666666666', 2, 3, 2, 3),
  ('97777777-7777-4777-8777-777777777777', 2, 3, 2, 3),
  ('99999999-9999-4999-8999-999999999999', 2, 3, 2, 3);

insert into public.user_recipe_interactions (user_id, recipe_id, event, client_event_id)
values (
  '9b111111-1111-4111-8111-111111111111',
  '97777777-7777-4777-8777-777777777777',
  'impression',
  '9c111111-1111-4111-8111-111111111111'
);

-- match_pool_candidates

select is(
  pg_temp.pool_ids(array['chicken', 'rice']),
  '91,92',
  'mainly_pantry returns verified recipes with at most one outside family, best match first'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], 'pantry_only'),
  '91',
  'pantry_only returns only recipes fully inside the pantry'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], 'shopping_trip'),
  '91,92,94,93',
  'shopping_trip ignores the pantry filter and orders by match, then posterior mean'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], p_blocked => array['gluten']),
  '92',
  'a blocked allergen group excludes the recipe that has it'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], p_blocked => array['dairy']),
  '91,92',
  'an allergen group no recipe has excludes nothing'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], p_excluded => array['91111111-1111-4111-8111-111111111111']::uuid[]),
  '92',
  'an excluded id is not returned'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], p_probation => true),
  '91,95,92',
  'probation recipes are returned when p_include_probation is true'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], p_diets => array['vegetarian']),
  '91',
  'a required diet tag keeps only recipes that have it'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], p_max => 25),
  '91',
  'p_max_minutes allows 20 percent slack: 25 minutes admits a 30 minute recipe'
);

select is(
  pg_temp.pool_ids(array['chicken', 'rice'], p_max => 24),
  '',
  'p_max_minutes rejects a recipe just past the slack'
);

select lives_ok(
  $$select * from public.match_pool_candidates(
    null, 'mainly_pantry', null, null, null, null, null, null
  )$$,
  'null arrays, flag, and limit are treated as empty'
);

select throws_ok(
  $$select * from public.match_pool_candidates(
    array['chicken'], 'mainly_pantry', array['milk'], '{}', '{}', false, null
  )$$,
  'P0001',
  'invalid allergen groups',
  'an unknown allergen group raises'
);

select throws_ok(
  $$select * from public.match_pool_candidates(
    array['chicken'], 'mainly_pantry', '{}', array['paleo'], '{}', false, null
  )$$,
  'P0001',
  'invalid diet tags',
  'an unknown diet tag raises'
);

select throws_ok(
  $$select * from public.match_pool_candidates(
    array['chicken'], null, '{}', '{}', '{}', false, null
  )$$,
  'P0001',
  'pantry mode is required',
  'a null pantry mode raises'
);

-- p_limit clamp: needs more matching rows than the 300 cap.
insert into public.recipe_pool (
  id, lineage_id, status, source, is_private, title, steps, servings, total_minutes,
  core_slugs, core_family_slugs, content_hash
)
select
  s.id, s.id, 'verified', 'seed', false, 'Bulk ' || s.n, '["Cook"]'::jsonb, 2, 20,
  array['bulk'], array['bulkfam'], md5(s.n::text) || md5('bulk' || s.n::text)
from (
  select gen_random_uuid() as id, n from generate_series(1, 305) as n
) s;

insert into public.recipe_pool_stats (recipe_id, prior_alpha, prior_beta, alpha, beta)
select id, 2, 3, 2, 3 from public.recipe_pool where title like 'Bulk %';

select is(
  (select count(*)::int from public.match_pool_candidates(
    array['bulkfam'], 'mainly_pantry', '{}', '{}', '{}', false, null, null)),
  150,
  'a null limit defaults to 150'
);

select is(
  (select count(*)::int from public.match_pool_candidates(
    array['bulkfam'], 'mainly_pantry', '{}', '{}', '{}', false, null, 0)),
  1,
  'a limit of 0 is raised to 1'
);

select is(
  (select count(*)::int from public.match_pool_candidates(
    array['bulkfam'], 'mainly_pantry', '{}', '{}', '{}', false, null, -5)),
  1,
  'a negative limit is raised to 1'
);

select is(
  (select count(*)::int from public.match_pool_candidates(
    array['bulkfam'], 'mainly_pantry', '{}', '{}', '{}', false, null, 99999)),
  300,
  'a huge limit is capped at 300'
);

select is(
  (select count(*)::int from public.match_pool_candidates(
    array['bulkfam'], 'mainly_pantry', '{}', '{}', '{}', false, null, 7)),
  7,
  'a limit inside the range is kept'
);

-- set_seed_prior

select throws_ok(
  $$select public.set_seed_prior(null, 4, 10)$$,
  'P0001',
  'set_seed_prior requires an id, a rating, and a count',
  'a null id is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', null, 10)$$,
  'P0001',
  'set_seed_prior requires an id, a rating, and a count',
  'a null rating is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 4, null)$$,
  'P0001',
  'set_seed_prior requires an id, a rating, and a count',
  'a null count is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 0.99, 10)$$,
  'P0001',
  'set_seed_prior rating must be between 1 and 5',
  'a rating below 1 is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 5.01, 10)$$,
  'P0001',
  'set_seed_prior rating must be between 1 and 5',
  'a rating above 5 is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 4, 0)$$,
  'P0001',
  'set_seed_prior rating count must be positive',
  'a zero rating count is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('99999999-9999-4999-8999-999999999999', 4, 10)$$,
  'P0001',
  'recipe_pool 99999999-9999-4999-8999-999999999999 is not a seed recipe',
  'a non-seed recipe is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('9a000000-0000-4000-8000-000000000000', 4, 10)$$,
  'P0001',
  'recipe_pool 9a000000-0000-4000-8000-000000000000 not found',
  'a missing recipe is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('98888888-8888-4888-8888-888888888888', 4, 10)$$,
  'P0001',
  'recipe_pool 98888888-8888-4888-8888-888888888888 has no stats row',
  'a seed recipe without a stats row is rejected'
);

select throws_ok(
  $$select public.set_seed_prior('97777777-7777-4777-8777-777777777777', 4, 10)$$,
  'P0001',
  'recipe_pool 97777777-7777-4777-8777-777777777777 already has interactions',
  'a recipe that already has interactions is rejected'
);

select is(
  pg_temp.prior_of('97777777-7777-4777-8777-777777777777'),
  '2.000/3.000/2.000/3.000',
  'a rejected call leaves the stats as they were'
);

-- mean = (rating - 1) / 4 clamped to 0.05..0.95, strength = count / 5 clamped to 2..20.
select lives_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 5, 50)$$,
  'a seed recipe with stats and no interactions accepts a prior'
);

select is(
  pg_temp.prior_of('96666666-6666-4666-8666-666666666666'),
  '9.500/0.500/9.500/0.500',
  'rating 5 clamps the mean to 0.95: strength 10 gives alpha 9.5, beta 0.5'
);

select lives_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 1, 50)$$,
  'a second prior replaces the first'
);

select is(
  pg_temp.prior_of('96666666-6666-4666-8666-666666666666'),
  '0.500/9.500/0.500/9.500',
  'rating 1 clamps the mean to 0.05'
);

select lives_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 3, 5)$$,
  'a rating of 3 with a count of 5 is accepted'
);

select is(
  pg_temp.prior_of('96666666-6666-4666-8666-666666666666'),
  '1.000/1.000/1.000/1.000',
  'a small rating count raises the strength to the floor of 2'
);

select lives_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 4, 1000)$$,
  'a rating of 4 with a count of 1000 is accepted'
);

select is(
  pg_temp.prior_of('96666666-6666-4666-8666-666666666666'),
  '15.000/5.000/15.000/5.000',
  'a large rating count lowers the strength to the cap of 20'
);

select lives_ok(
  $$select public.set_seed_prior('96666666-6666-4666-8666-666666666666', 3.33, 77)$$,
  'a rating of 3.33 with a count of 77 is accepted'
);

select is(
  pg_temp.prior_of('96666666-6666-4666-8666-666666666666'),
  '8.971/6.430/8.971/6.430',
  'alpha and beta are rounded to 3 decimals (8.9705 and 6.4295 round up)'
);

-- Both are security definer. A grant to authenticated (or to public, which authenticated
-- inherits) would let any signed-in user read the pool filter or rewrite priors.
select is(
  has_function_privilege('authenticated',
    'public.match_pool_candidates(text[], public.pool_pantry_mode, text[], text[], uuid[], boolean, integer, integer)',
    'execute'),
  false,
  'authenticated cannot execute match_pool_candidates'
);

select is(
  has_function_privilege('authenticated', 'public.set_seed_prior(uuid, numeric, int)', 'execute'),
  false,
  'authenticated cannot execute set_seed_prior'
);

select is(
  has_function_privilege('service_role',
    'public.match_pool_candidates(text[], public.pool_pantry_mode, text[], text[], uuid[], boolean, integer, integer)',
    'execute'),
  true,
  'service_role can execute match_pool_candidates'
);

select is(
  has_function_privilege('service_role', 'public.set_seed_prior(uuid, numeric, int)', 'execute'),
  true,
  'service_role can execute set_seed_prior'
);

select * from finish();

rollback;
