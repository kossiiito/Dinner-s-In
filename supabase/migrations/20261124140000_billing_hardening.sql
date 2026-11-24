-- Billing hardening.
-- 1. One subscriptions row per (user_id, provider). The webhook's load-then-insert
--    could race into two rows, after which maybeSingle() failed every later event.
-- 2. Clients never insert meal_generations or analytics_events; Edge Functions and
--    reserve_metered_usage write them with the service role or as definer.
-- 3. favorites.recipe_snapshot is client-written, so its size is bounded.

-- One statement, so the lock, dedupe and constraint share a transaction even
-- where the CLI runs migration statements outside one. The lock blocks webhook
-- writes until the constraint exists, so no duplicate slips in between.
-- The kept row has the newest webhook event (last_event_at is the
-- event_timestamp_ms clock the webhook orders by); updated_at, created_at and id
-- only break ties between rows that never saw an event.
do $$
declare
  v_deleted integer;
begin
  lock table public.subscriptions in share row exclusive mode;

  delete from public.subscriptions as s
  using (
    select
      id,
      row_number() over (
        partition by user_id, provider
        order by last_event_at desc nulls last, updated_at desc, created_at desc, id desc
      ) as rank
    from public.subscriptions
  ) as ranked
  where ranked.id = s.id
    and ranked.rank > 1;
  get diagnostics v_deleted = row_count;
  raise notice 'billing_hardening: deleted % duplicate subscriptions rows', v_deleted;

  alter table public.subscriptions
    add constraint subscriptions_user_provider_unique unique (user_id, provider);
end
$$;

drop policy if exists meal_gen_insert_own on public.meal_generations;
drop policy if exists analytics_insert_own on public.analytics_events;

-- 256 KiB of jsonb text. A snapshot is one recipe: AI output is capped at 8000
-- completion tokens (roughly 32-48 KB of JSON) and the largest stored recipe body
-- is under 2 KB. NOT VALID: enforced for new writes; existing rows are not
-- rescanned, so an outlier saved earlier cannot block this migration.
alter table public.favorites
  add constraint favorites_recipe_snapshot_size
  check (recipe_snapshot is null or octet_length(recipe_snapshot::text) <= 262144)
  not valid;
