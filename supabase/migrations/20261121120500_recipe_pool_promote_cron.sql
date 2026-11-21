-- Hourly, UTC. pg_cron and its grants come from 20261024211000.
-- Promotion needs a creator signal, so an hour of delay costs nothing.

select cron.schedule(
  'promote-ai-pool-drafts',
  '5 * * * *',
  $$select public.promote_ai_drafts()$$
);
