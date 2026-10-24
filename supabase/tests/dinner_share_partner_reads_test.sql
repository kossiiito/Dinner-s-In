begin;
select plan(6);

insert into auth.users (id, aud, role, email)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'host-share@example.com'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'guest-share@example.com'
  );

insert into public.member_profiles (owner_user_id, display_name, kind, allergies, notes, age_years)
values (
  '11111111-1111-4111-8111-111111111111',
  'Kid',
  'child',
  array['milk'],
  'private note',
  7.5
);

insert into public.preferences (user_id, diet_tags, allergens)
values (
  '11111111-1111-4111-8111-111111111111',
  array['vegetarian'],
  array['peanuts']
);

insert into public.dinner_shares (id, host_user_id, status, invite_code, expires_at)
values (
  '33333333-3333-4333-8333-333333333333',
  '11111111-1111-4111-8111-111111111111',
  'active',
  '847291',
  now() + interval '2 hours'
);

insert into public.dinner_share_members (share_id, user_id)
values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111'),
  ('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222');

create function pg_temp.dinner_share_partner_ids_blocked(target_uid uuid)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  perform public.dinner_share_partner_ids(target_uid);
  return false;
exception
  when undefined_function or insufficient_privilege then
    return true;
end;
$$;

select ok(
  exists (
    select 1
    from public.dinner_share_members guest_member
    join public.dinner_shares share on share.id = guest_member.share_id
    join public.dinner_share_members host_member
      on host_member.share_id = share.id
     and host_member.user_id = '11111111-1111-4111-8111-111111111111'::uuid
    where guest_member.user_id = '22222222-2222-4222-8222-222222222222'::uuid
      and share.host_user_id = '11111111-1111-4111-8111-111111111111'::uuid
      and share.status = 'active'
      and share.expires_at > now()
  ),
  'guest belongs to an active unexpired share hosted by the other account'
);

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
end
$$;

set role authenticated;

select is_empty(
  $$
    select notes, age_years
    from public.member_profiles
    where owner_user_id = '11111111-1111-4111-8111-111111111111'::uuid
  $$,
  'guest in an active share reads zero host member_profiles rows'
);

select is_empty(
  $$
    select allergens
    from public.preferences
    where user_id = '11111111-1111-4111-8111-111111111111'::uuid
  $$,
  'guest in an active share reads zero host preference rows'
);

select ok(
  pg_temp.dinner_share_partner_ids_blocked('11111111-1111-4111-8111-111111111111'::uuid),
  'authenticated guest cannot execute dinner_share_partner_ids'
);

reset role;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
    true
  );
  perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
end
$$;

set role authenticated;

select ok(
  (
    select notes = 'private note' and age_years = 7.5
    from public.member_profiles
    where owner_user_id = '11111111-1111-4111-8111-111111111111'::uuid
  ),
  'host still reads their own member profile, including notes and age'
);

select ok(
  (
    select allergens = array['peanuts']::text[]
    from public.preferences
    where user_id = '11111111-1111-4111-8111-111111111111'::uuid
  ),
  'host still reads their own allergens'
);

select * from finish();
rollback;
