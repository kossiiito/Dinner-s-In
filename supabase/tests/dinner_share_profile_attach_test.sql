-- Guest attach/detach of their own child profile, and the cases that must fail.
begin;
select plan(9);

insert into auth.users (id, aud, role, email)
values
  (
    '11111111-1111-4111-8111-111111111101',
    'authenticated',
    'authenticated',
    'host-profile-attach@example.com'
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    'authenticated',
    'authenticated',
    'guest-profile-attach@example.com'
  );

insert into public.member_profiles (id, owner_user_id, display_name, kind)
values
  (
    '44444444-4444-4444-8444-444444444404',
    '11111111-1111-4111-8111-111111111101',
    'Host kid',
    'child'
  ),
  (
    '55555555-5555-4555-8555-555555555505',
    '22222222-2222-4222-8222-222222222202',
    'Guest kid',
    'child'
  );

insert into public.dinner_shares (id, host_user_id, status, invite_code, expires_at)
values (
  '33333333-3333-4333-8333-333333333303',
  '11111111-1111-4111-8111-111111111101',
  'active',
  '120984',
  now() + interval '2 hours'
);

insert into public.dinner_share_members (share_id, user_id)
values
  ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111101'),
  ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222202');

create function pg_temp.attach_profile(target_profile uuid)
returns text
language plpgsql
as $$
begin
  insert into public.dinner_share_profiles (share_id, profile_id, added_by)
  values ('33333333-3333-4333-8333-333333333303', target_profile, auth.uid());
  return 'ok';
exception
  when insufficient_privilege then
    return 'denied';
end;
$$;

create function pg_temp.detach_profile(target_profile uuid)
returns integer
language plpgsql
as $$
declare
  removed integer;
begin
  delete from public.dinner_share_profiles
  where share_id = '33333333-3333-4333-8333-333333333303'
    and profile_id = target_profile;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);
end
$$;

set role authenticated;

select is(
  pg_temp.attach_profile('55555555-5555-4555-8555-555555555505'),
  'ok',
  'guest in an active share attaches their own profile'
);

select is(
  pg_temp.attach_profile('44444444-4444-4444-8444-444444444404'),
  'denied',
  'guest cannot attach a profile owned by the host'
);

select is(
  pg_temp.detach_profile('55555555-5555-4555-8555-555555555505'),
  1,
  'guest deletes their own attached profile'
);

reset role;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);
end
$$;

set role authenticated;

select is(
  pg_temp.attach_profile('44444444-4444-4444-8444-444444444404'),
  'ok',
  'host attaches their own profile'
);

reset role;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);
end
$$;

set role authenticated;

select is(
  pg_temp.detach_profile('44444444-4444-4444-8444-444444444404'),
  0,
  'guest cannot delete a profile row added by the host'
);

select ok(
  exists (
    select 1
    from public.dinner_share_profiles
    where profile_id = '44444444-4444-4444-8444-444444444404'
  ),
  'host profile row remains after the guest delete'
);

reset role;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"11111111-1111-4111-8111-111111111101","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111101', true);
end
$$;

set role authenticated;

select is(
  pg_temp.detach_profile('44444444-4444-4444-8444-444444444404'),
  1,
  'host deletes any profile row on the share'
);

reset role;

update public.dinner_shares
set status = 'ended'
where id = '33333333-3333-4333-8333-333333333303';

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);
end
$$;

set role authenticated;

select is(
  pg_temp.attach_profile('55555555-5555-4555-8555-555555555505'),
  'denied',
  'guest cannot attach after the share status is ended'
);

reset role;

update public.dinner_shares
set status = 'active',
    expires_at = now() - interval '1 minute'
where id = '33333333-3333-4333-8333-333333333303';

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"22222222-2222-4222-8222-222222222202","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222202', true);
end
$$;

set role authenticated;

select is(
  pg_temp.attach_profile('55555555-5555-4555-8555-555555555505'),
  'denied',
  'guest cannot attach after the share expires, even though membership remains'
);

select * from finish();
rollback;
