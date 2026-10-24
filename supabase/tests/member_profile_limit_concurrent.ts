// @ts-nocheck
/**
 * Deno script (the app tsconfig has no Deno lib). Two real Postgres sessions.
 * The first stays in BEGIN after inserting the only free profile. The second
 * waits on that lock and then receives profile_limit_exceeded.
 *
 * Run after 20261016004200_member_profile_limit_lock_and_share_helper_uid.sql:
 *   deno run --allow-run --allow-env supabase/tests/member_profile_limit_concurrent.ts
 */
const PSQL = 'C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe';
const BASE_ARGS = [
  '-h',
  '127.0.0.1',
  '-p',
  '54322',
  '-U',
  'postgres',
  '-d',
  'postgres',
  '-v',
  'ON_ERROR_STOP=1',
  '-t',
  '-A',
  '-q',
];

const FREE = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f601';
const ACTIVE = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f602';
const GRACE = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f603';

function psqlCommand(args: string[]) {
  return new Deno.Command(PSQL, {
    args,
    env: { ...Deno.env.toObject(), PGPASSWORD: 'postgres' },
    stdout: 'piped',
    stderr: 'piped',
  });
}

async function runSql(sql: string): Promise<string> {
  const output = await psqlCommand([...BASE_ARGS, '-c', sql]).output();
  const stdout = new TextDecoder().decode(output.stdout).trim();
  const stderr = new TextDecoder().decode(output.stderr).trim();
  if (!output.success) throw new Error(stderr || stdout || `psql exited ${output.code}`);
  return stdout;
}

async function runSqlCapture(sql: string): Promise<{ ok: boolean; text: string }> {
  const output = await psqlCommand([...BASE_ARGS, '-c', sql]).output();
  const stdout = new TextDecoder().decode(output.stdout).trim();
  const stderr = new TextDecoder().decode(output.stderr).trim();
  return { ok: output.success, text: `${stderr}\n${stdout}`.trim() };
}

async function spawnSql(sql: string): Promise<string> {
  const child = psqlCommand(BASE_ARGS).spawn();
  const writer = child.stdin.getWriter();
  await writer.write(new TextEncoder().encode(sql));
  await writer.close();
  const [stdout, stderr, status] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.status,
  ]);
  if (!status.success) throw new Error(stderr.trim() || stdout.trim() || `psql exited ${status.code}`);
  return stdout.trim();
}

async function waitForQuery(marker: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const count = await runSql(
      `select count(*) from pg_stat_activity where state = 'active' and query like '%${marker}%'`,
    );
    if (count.split('\n').some((line) => line.trim() === '1')) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out waiting for ${marker}`);
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

async function seedUser(id: string, email: string): Promise<void> {
  await runSql(`
    delete from auth.users where id = '${id}';
    insert into auth.users (id, aud, role, email)
    values ('${id}', 'authenticated', 'authenticated', '${email}');
  `);
}

async function insertProfile(ownerId: string, name: string): Promise<void> {
  await runSql(`
    insert into public.member_profiles (owner_user_id, display_name, kind)
    values ('${ownerId}', '${name}', 'child');
  `);
}

const IDS = [FREE, ACTIVE, GRACE].map((id) => `'${id}'`).join(', ');

try {
  await seedUser(FREE, 'profile-limit-free@example.com');
  const hold = spawnSql(`
    begin;
    insert into public.member_profiles (owner_user_id, display_name, kind)
    values ('${FREE}', 'First', 'child');
    select pg_sleep(8) /* profile-limit-hold */;
    commit;
  `);
  await waitForQuery('profile-limit-hold');
  const second = await runSqlCapture(`
    set statement_timeout = '20s';
    insert into public.member_profiles (owner_user_id, display_name, kind)
    values ('${FREE}', 'Second', 'child');
  `);
  await hold;
  const freeCount = Number(await runSql(
    `select count(*) from public.member_profiles where owner_user_id = '${FREE}'`,
  ));
  assert(
    !second.ok && second.text.includes('profile_limit_exceeded') && freeCount === 1,
    `second free insert should wait and then hit profile_limit_exceeded with one row left, got ${second.text} count ${freeCount}`,
  );

  await seedUser(ACTIVE, 'profile-limit-active@example.com');
  await runSql(`
    insert into public.subscriptions (user_id, provider, status, expires_at)
    values ('${ACTIVE}', 'app_store', 'active', now() + interval '30 days');
  `);
  await insertProfile(ACTIVE, 'Active one');
  await insertProfile(ACTIVE, 'Active two');

  await seedUser(GRACE, 'profile-limit-grace@example.com');
  await runSql(`
    insert into public.subscriptions (user_id, provider, status, expires_at)
    values ('${GRACE}', 'app_store', 'grace', now() + interval '7 days');
  `);
  await insertProfile(GRACE, 'Grace one');
  await insertProfile(GRACE, 'Grace two');

  const premiumCounts = await runSql(`
    select owner_user_id::text || ':' || count(*)::text
    from public.member_profiles
    where owner_user_id in ('${ACTIVE}', '${GRACE}')
    group by owner_user_id
    order by owner_user_id;
  `);
  assert(
    premiumCounts.includes(`${ACTIVE}:2`) && premiumCounts.includes(`${GRACE}:2`),
    `active and grace with a future expiry should keep two profiles, got ${premiumCounts}`,
  );

  console.log('member profile limit concurrent checks passed');
} finally {
  await runSql(`delete from auth.users where id in (${IDS});`).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
  });
}
