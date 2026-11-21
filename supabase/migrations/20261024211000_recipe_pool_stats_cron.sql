-- pg_cron was approved for this project. Both jobs run in UTC.
-- The 20 minute window overlaps the 15 minute schedule. A null argument recomputes everything.

create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule(
  'refresh-recipe-pool-stats-incremental',
  '*/15 * * * *',
  $$select public.refresh_recipe_pool_stats(now() - interval '20 minutes')$$
);

select cron.schedule(
  'refresh-recipe-pool-stats-nightly',
  '10 8 * * *',
  $$select public.refresh_recipe_pool_stats(null)$$
);
