-- Every 10 minutes pg_cron asks the recipe-pool-images Edge Function to run one batch.
-- The call does nothing until two Vault secrets exist: pool_image_worker_url and
-- pool_image_worker_secret (the same value as the function's POOL_IMAGE_WORKER_SECRET).
-- The function itself stays off until RECIPE_POOL_IMAGE_DAILY_CAP is a positive integer.
-- pg_cron comes from 20261024211000. pg_net was approved for this project.

create extension if not exists pg_net;

create function public.kick_pool_image_worker()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name = 'pool_image_worker_url';

  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'pool_image_worker_secret';

  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return false;
  end if;

  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := pg_catalog.jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    ),
    timeout_milliseconds := 10000
  );
  return true;
end;
$$;

revoke execute on function public.kick_pool_image_worker()
  from public, anon, authenticated, service_role;

select cron.schedule(
  'pool-image-worker',
  '*/10 * * * *',
  $$select public.kick_pool_image_worker()$$
);
