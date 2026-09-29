-- Re-assert the dinner-share RPC with the exact named arguments used by the
-- Edge Function. This is intentionally a new migration: 20260807000000 may
-- already be applied on remote projects.
--
-- PostgREST resolves RPC calls from its schema cache. Recreating the exact
-- signature and notifying PostgREST makes the function visible after a
-- stale/partially refreshed cache without opening the RPC to client roles.

create or replace function public.create_dinner_share_atomic(
  p_host_user_id uuid,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share_id uuid;
  v_code text;
begin
  if p_host_user_id is null or p_expires_at is null or p_expires_at <= now() then
    raise exception 'invalid_share_request' using errcode = '22023';
  end if;

  for i in 1..10 loop
    v_code := lpad(floor(random() * 1000000)::int::text, 6, '0');
    begin
      insert into public.dinner_shares(host_user_id, invite_code, status, expires_at)
      values (p_host_user_id, v_code, 'active', p_expires_at)
      returning id into v_share_id;

      insert into public.dinner_share_members(share_id, user_id)
      values (v_share_id, p_host_user_id);
      return v_share_id;
    exception when unique_violation then
      if i = 10 then raise; end if;
    end;
  end loop;

  raise exception 'invite_code_generation_failed';
end;
$$;

revoke all on function public.create_dinner_share_atomic(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.create_dinner_share_atomic(uuid, timestamptz)
  to service_role;

-- Ask PostgREST to rebuild its schema cache immediately after migration.
notify pgrst, 'reload schema';
