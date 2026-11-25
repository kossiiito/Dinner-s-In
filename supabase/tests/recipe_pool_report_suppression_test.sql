-- pgTAP: user reports suppress a pool recipe at report time.
-- A safety report (allergen, unsafe) suppresses on the first report; any other
-- reason needs 3 distinct reporters. One user's non-safety report never hides
-- the recipe for everyone.
-- supabase test db supabase/tests/recipe_pool_report_suppression_test.sql

begin;

create extension if not exists pgtap with schema extensions;

set local search_path = extensions, public, pg_catalog;

select plan(11);

insert into auth.users (id, aud, role, email)
select
  ('e8e8e8e8-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated',
  'authenticated',
  'pool-report-' || n || '@example.com'
from generate_series(1, 5) as n;

insert into public.recipe_pool (
  id, lineage_id, status, source, creator_id, is_private,
  title, steps, servings, core_slugs, content_hash
)
select
  ('f8f8f8f8-0000-4000-8000-00000000000' || n)::uuid,
  ('f8f8f8f8-0000-4000-8000-00000000000' || n)::uuid,
  'probation', 'ai_generated', 'e8e8e8e8-0000-4000-8000-000000000005', false,
  'Report plate ' || n, '["Cook"]'::jsonb, 2, array['tomato'], repeat(n::text, 64)
from generate_series(1, 4) as n;

insert into public.recipe_pool_stats (recipe_id, prior_alpha, prior_beta, alpha, beta)
select id, 2, 3, 2, 3
from public.recipe_pool
where id::text like 'f8f8f8f8-%';

-- Users 1-4 have seen every recipe.
insert into public.user_recipe_interactions (user_id, recipe_id, event, client_event_id)
select
  ('e8e8e8e8-0000-4000-8000-00000000000' || u)::uuid,
  ('f8f8f8f8-0000-4000-8000-00000000000' || r)::uuid,
  'impression',
  gen_random_uuid()
from generate_series(1, 4) as u, generate_series(1, 4) as r;

create function pg_temp.report(p_user int, p_recipe int, p_reason text)
returns void
language plpgsql
as $$
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', 'e8e8e8e8-0000-4000-8000-00000000000' || p_user, 'role', 'authenticated')::text,
    true
  );
  perform set_config('request.jwt.claim.sub', 'e8e8e8e8-0000-4000-8000-00000000000' || p_user, true);
  perform public.record_recipe_interaction(
    ('f8f8f8f8-0000-4000-8000-00000000000' || p_recipe)::uuid,
    'reported',
    gen_random_uuid(),
    null,
    null,
    p_reason
  );
end;
$$;

create function pg_temp.status_of(p_recipe int)
returns text
language sql
as $$
  select status::text || '/' || coalesce(status_reason, '')
  from public.recipe_pool
  where id = ('f8f8f8f8-0000-4000-8000-00000000000' || p_recipe)::uuid
$$;

-- Recipe 1: allergen safety report suppresses on the first report, without the cron.
select lives_ok($$select pg_temp.report(1, 1, 'allergen')$$, 'a user can report an allergen problem');
select is(pg_temp.status_of(1), 'suppressed/safety_report', 'one allergen report suppresses at once');

-- Recipe 2: unsafe is a safety category too.
select lives_ok($$select pg_temp.report(2, 2, 'unsafe')$$, 'a user can report an unsafe recipe');
select is(pg_temp.status_of(2), 'suppressed/safety_report', 'one unsafe report suppresses at once');

-- Recipe 3: a single user cannot hide a recipe with non-safety reports, even repeated.
select pg_temp.report(1, 3, 'wrong');
select pg_temp.report(1, 3, 'offensive');
select is(pg_temp.status_of(3), 'probation/', 'one user''s non-safety reports do not suppress');

do $$ begin perform public.refresh_recipe_pool_stats(null); end $$;
select is(pg_temp.status_of(3), 'probation/', 'the stats refresh agrees with one reporter');

-- Recipe 4: three distinct reporters suppress.
select pg_temp.report(1, 4, 'wrong');
select pg_temp.report(2, 4, 'other');
select is(pg_temp.status_of(4), 'probation/', 'two reporters are below the threshold');
select pg_temp.report(3, 4, 'offensive');
select is(pg_temp.status_of(4), 'suppressed/report_threshold', 'the third distinct reporter suppresses at once');

select is(
  (select count(*)::int
   from public.recipe_status_log
   where recipe_id = 'f8f8f8f8-0000-4000-8000-000000000004'
     and to_status = 'suppressed'),
  1,
  'the suppression is logged once'
);

-- Suppressed recipes are no longer candidates for anyone; the single-reporter one is.
select results_eq(
  $$select m.id
    from public.match_pool_candidates(
      array['tomato'], 'shopping_trip', '{}', '{}', '{}', true, null, 150
    ) m
    where m.id::text like 'f8f8f8f8-%'$$,
  $$values ('f8f8f8f8-0000-4000-8000-000000000003'::uuid)$$,
  'only the recipe below the threshold is still matched'
);

-- Recipe 3 is still served to others after user 1's reports.
select is(
  (select count(*)::int
   from public.recipe_pool
   where id = 'f8f8f8f8-0000-4000-8000-000000000003'
     and status in ('probation', 'verified')),
  1,
  'a single reporter leaves the recipe open for others'
);

select * from finish();

rollback;
