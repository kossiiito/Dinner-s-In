-- Authenticated caller A may ask the helpers only about A.
-- A foreign uid returns false even when that user is a member, host, or owner.
-- Attaching A's own profile to an active share still succeeds.
begin;
select plan(7);

insert into auth.users (id, aud, role, email)
values
  (
    'a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a601',
    'authenticated',
    'authenticated',
    'helper-uid-guest@example.com'
  ),
  (
    'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602',
    'authenticated',
    'authenticated',
    'helper-uid-host@example.com'
  );

insert into public.member_profiles (id, owner_user_id, display_name, kind)
values
  (
    'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d604',
    'a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a601',
    'Guest kid',
    'child'
  ),
  (
    'e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e605',
    'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602',
    'Host kid',
    'child'
  );

insert into public.dinner_shares (id, host_user_id, status, invite_code, expires_at)
values (
  'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603',
  'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602',
  'active',
  '160842',
  now() + interval '2 hours'
);

insert into public.dinner_share_members (share_id, user_id)
values
  ('c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603', 'a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a601'),
  ('c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603', 'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602');

create function pg_temp.attach_profile(target_profile uuid)
returns text
language plpgsql
as $$
begin
  insert into public.dinner_share_profiles (share_id, profile_id, added_by)
  values ('c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603', target_profile, auth.uid());
  return 'ok';
exception
  when insufficient_privilege then
    return 'denied';
end;
$$;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a601","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', 'a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a601', true);
end
$$;

set role authenticated;

select is(
  public.dinner_share_is_member(
    'a6a6a6a6-a6a6-4a6a-8a6a-a6a6a6a6a601'::uuid,
    'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603'::uuid
  ),
  true,
  'member A asking about A returns true'
);

select is(
  public.dinner_share_is_member(
    'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602'::uuid,
    'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603'::uuid
  ),
  false,
  'member A asking about member B returns false'
);

select is(
  public.dinner_share_profile_owned_by(
    'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602'::uuid,
    'e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e605'::uuid
  ),
  false,
  'A cannot confirm that B owns B''s profile'
);

select is(
  public.dinner_share_is_host(
    'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602'::uuid,
    'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603'::uuid
  ),
  false,
  'A cannot confirm that B hosts the share'
);

select is(
  public.dinner_share_is_active_participant(
    'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602'::uuid,
    'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603'::uuid
  ),
  false,
  'A cannot confirm that B is an active participant'
);

select is(
  pg_temp.attach_profile('d6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d604'),
  'ok',
  'A still attaches their own profile to the active share'
);

reset role;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', 'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602', true);
end
$$;

set role authenticated;

select is(
  public.dinner_share_is_host(
    'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b602'::uuid,
    'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c603'::uuid
  ),
  true,
  'host B asking about B returns true'
);

select * from finish();
rollback;
