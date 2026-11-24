-- Dinner Share privacy: invite code format and strength, legacy codes,
-- column-level read access, no direct UPDATE, and the member cap.
\set ON_ERROR_STOP on
begin;
select plan(22);

insert into auth.users (id, aud, role, email)
select
  ('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5' || lpad(n::text, 2, '0'))::uuid,
  'authenticated',
  'authenticated',
  'dinner-share-privacy-' || n || '@example.com'
from generate_series(1, 12) as n;

-- Privileges
select ok(
  not has_column_privilege('authenticated', 'public.dinner_shares', 'invite_code', 'select'),
  'authenticated cannot select invite_code'
);
select ok(
  not has_column_privilege('anon', 'public.dinner_shares', 'invite_code', 'select'),
  'anon cannot select invite_code'
);
select ok(
  has_column_privilege('authenticated', 'public.dinner_shares', 'id', 'select')
  and has_column_privilege('authenticated', 'public.dinner_shares', 'host_user_id', 'select')
  and has_column_privilege('authenticated', 'public.dinner_shares', 'status', 'select')
  and has_column_privilege('authenticated', 'public.dinner_shares', 'expires_at', 'select'),
  'authenticated keeps the columns the client reads'
);
select ok(
  not has_table_privilege('authenticated', 'public.dinner_shares', 'update')
  and not has_table_privilege('authenticated', 'public.dinner_shares', 'insert'),
  'authenticated cannot insert or update dinner_shares'
);
select ok(
  has_table_privilege('authenticated', 'public.dinner_shares', 'delete'),
  'the host can still end a share by deleting it'
);
select ok(
  not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'dinner_shares' and cmd = 'UPDATE'
  ),
  'no UPDATE policy on dinner_shares'
);

-- New codes: 8 symbols from the unambiguous alphabet, from a CSPRNG.
create temporary table created_shares (share_id uuid) on commit drop;
insert into created_shares
select public.create_dinner_share_atomic(
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e501',
  now() + interval '2 hours',
  null,
  null
)
from generate_series(1, 20);

select is(
  (select count(*)::int
   from public.dinner_shares s join created_shares c on c.share_id = s.id
   where s.invite_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  20,
  'every new code is 8 unambiguous uppercase symbols'
);
select is(
  (select count(distinct s.invite_code)::int
   from public.dinner_shares s join created_shares c on c.share_id = s.id),
  20,
  'new codes do not repeat'
);
select ok(
  position('random()' in pg_get_functiondef(
    'public.create_dinner_share_atomic(uuid, timestamptz, timestamptz, integer)'::regprocedure
  )) = 0,
  'code generation does not use random()'
);

-- Join validation
create function pg_temp.first_created_code()
returns text language sql as $$
  select s.invite_code
  from public.dinner_shares s join created_shares c on c.share_id = s.id
  order by s.invite_code
  limit 1;
$$;

select is(
  public.join_dinner_share_atomic(
    'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e502',
    '  ' || lower(pg_temp.first_created_code()) || ' ',
    null,
    null
  ),
  (select s.id from public.dinner_shares s where s.invite_code = pg_temp.first_created_code()),
  'a new code joins, case and spaces ignored'
);

insert into public.dinner_shares (id, host_user_id, status, invite_code, expires_at)
values (
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a1',
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e501',
  'active',
  '907153',
  now() + interval '2 hours'
);
insert into public.dinner_share_members (share_id, user_id)
values ('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a1', 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e501');

select is(
  public.join_dinner_share_atomic('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e503', '907153', null, null),
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a1'::uuid,
  'an unexpired legacy 6-digit code still joins'
);
select throws_ok(
  $$ select public.join_dinner_share_atomic('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e504', 'ABC', null, null) $$,
  '22023',
  'invalid_invite_code',
  'a short code is refused'
);
select throws_ok(
  $$ select public.join_dinner_share_atomic('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e504', 'ABCDEFGO', null, null) $$,
  '22023',
  'invalid_invite_code',
  'a code with an excluded symbol is refused'
);
select throws_ok(
  $$ select public.join_dinner_share_atomic('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e504', '12345A', null, null) $$,
  '22023',
  'invalid_invite_code',
  'a 6-character code that is not all digits is refused'
);

-- Member cap: 8 people including the host.
insert into public.dinner_shares (id, host_user_id, status, invite_code, expires_at)
values (
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a2',
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e501',
  'active',
  'CAPSHARE',
  now() + interval '2 hours'
);
insert into public.dinner_share_members (share_id, user_id)
select
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a2',
  ('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5' || lpad(n::text, 2, '0'))::uuid
from generate_series(1, 7) as n;

select is(
  public.join_dinner_share_atomic('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e508', 'CAPSHARE', null, null),
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a2'::uuid,
  'the eighth person can join'
);
select throws_ok(
  $$ select public.join_dinner_share_atomic('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e509', 'CAPSHARE', null, null) $$,
  'P0001',
  'share_full',
  'the ninth person is refused'
);
select is(
  public.join_dinner_share_atomic('e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e502', 'CAPSHARE', null, null),
  'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a2'::uuid,
  'an existing member can rejoin a full share'
);
select is(
  (select count(*)::int from public.dinner_share_members
   where share_id = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a2'),
  8,
  'the full share has exactly 8 members'
);

-- Client view: a guest reads the share without the code; the host cannot update it.
select set_config(
  'request.jwt.claims',
  '{"sub":"e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e503","role":"authenticated"}',
  true
);
set local role authenticated;

select is(
  (select status from public.dinner_shares where id = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a1'),
  'active',
  'a guest reads status of a share they belong to'
);
select throws_ok(
  $$ select invite_code from public.dinner_shares where id = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a1' $$,
  '42501',
  null,
  'a guest cannot read the invite code'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e501","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$ update public.dinner_shares set expires_at = now() + interval '30 days'
     where id = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a1' $$,
  '42501',
  null,
  'the host cannot extend a share directly'
);
select lives_ok(
  $$ delete from public.dinner_shares
     where id = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5a1'
       and host_user_id = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e501' $$,
  'the host can still end a share'
);

reset role;
select * from finish();
rollback;
