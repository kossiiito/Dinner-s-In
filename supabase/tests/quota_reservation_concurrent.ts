// @ts-nocheck
/**
 * Deno script (the app tsconfig has no Deno lib). Two real Postgres sessions.
 * Proves a reservation held inside BEGIN is
 * visible to the next caller as soon as the lock is released, and that five
 * parallel reserves from 4/5 produce one pending row and four quota errors.
 *
 * Run after the reserve_usage_quota migration:
 *   deno run --allow-run --allow-env supabase/tests/quota_reservation_concurrent.ts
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

const USERS = {
  parallel: 'c4110000-0000-4000-8000-000000000001',
  hold: 'c4110000-0000-4000-8000-000000000002',
  idem: 'c4110000-0000-4000-8000-000000000003',
  family: 'c4110000-0000-4000-8000-000000000004',
} as const;

function reserveSql(userId: string, options: {
  daily?: number;
  monthly?: number;
  family?: number | null;
  familyContext?: boolean;
  key?: string | null;
}): string {
  const family = options.family === undefined ? 'null' : options.family === null ? 'null' : String(options.family);
  const key = options.key ? `'${options.key}'` : 'null';
  return `select public.reserve_metered_usage(
    '${userId}'::uuid,
    'meal_generation',
    'free',
    now() - interval '2 days',
    null,
    now() - interval '40 days',
    ${options.daily ?? 5},
    null,
    ${options.monthly ?? 60},
    ${family},
    ${options.familyContext ? 'true' : 'false'},
    ${key}
  );`;
}

async function runSql(sql: string): Promise<string> {
  const command = new Deno.Command(PSQL, {
    args: [...BASE_ARGS, '-c', sql],
    env: { ...Deno.env.toObject(), PGPASSWORD: 'postgres' },
    stdout: 'piped',
    stderr: 'piped',
  });
  const output = await command.output();
  const stdout = new TextDecoder().decode(output.stdout).trim();
  const stderr = new TextDecoder().decode(output.stderr).trim();
  if (!output.success) {
    throw new Error(stderr || stdout || `psql exited ${output.code}`);
  }
  return stdout;
}

async function spawnSql(sql: string): Promise<string> {
  const command = new Deno.Command(PSQL, {
    args: BASE_ARGS,
    env: { ...Deno.env.toObject(), PGPASSWORD: 'postgres' },
    stdin: 'piped',
    stdout: 'piped',
    stderr: 'piped',
  });
  const child = command.spawn();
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
    if (count.split('\n').some((line) => line.trim() === '1' || line.trim() === '2')) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out waiting for ${marker}`);
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function parseOutcome(raw: string): Record<string, unknown> {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error(`no reservation json in: ${raw}`);
  return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
}

async function seed(userId: string, email: string, rows: number, family = false): Promise<void> {
  await runSql(`
    delete from auth.users where id = '${userId}';
    insert into auth.users (id, aud, role, email)
    values ('${userId}', 'authenticated', 'authenticated', '${email}');
    insert into public.meal_generations (user_id, plan_tier, status, uses_family_context)
    select '${userId}', 'free', 'succeeded', ${family ? 'true' : 'false'}
    from generate_series(1, ${rows});
  `);
}

async function cleanup(): Promise<void> {
  const ids = Object.values(USERS).map((id) => `'${id}'`).join(', ');
  await runSql(`delete from auth.users where id in (${ids});`);
}

const parallelResults = { reserved: 0, exceeded: 0 };
let holdResult = '';
let idemResult = '';
let familyReserved = 0;
let familyExceeded = 0;

try {
  await seed(USERS.parallel, 'quota-parallel@example.com', 4);
  const parallel = await Promise.all(
    Array.from({ length: 5 }, () => runSql(reserveSql(USERS.parallel, {}))),
  );
  for (const result of parallel) {
    const outcome = parseOutcome(result);
    if (outcome.outcome === 'reserved') parallelResults.reserved += 1;
    if (outcome.outcome === 'quota_exceeded') parallelResults.exceeded += 1;
  }
  const parallelCount = Number(await runSql(
    `select count(*) from public.meal_generations where user_id = '${USERS.parallel}'`,
  ));
  assert(parallelResults.reserved === 1 && parallelResults.exceeded === 4 && parallelCount === 5,
    `five parallel calls from 4/5 should reserve once, got ${JSON.stringify(parallelResults)} count ${parallelCount}: ${parallel.join(' | ')}`);

  await seed(USERS.hold, 'quota-hold@example.com', 4);
  const hold = spawnSql(`
    begin;
    ${reserveSql(USERS.hold, {})}
    select pg_sleep(8) /* quota-hold-begin */;
    commit;
  `);
  await waitForQuery('quota-hold-begin');
  holdResult = await runSql(`set statement_timeout = '20s'; ${reserveSql(USERS.hold, {})}`);
  await hold;
  const holdCount = Number(await runSql(
    `select count(*) from public.meal_generations where user_id = '${USERS.hold}'`,
  ));
  const holdOutcome = parseOutcome(holdResult);
  assert(
    holdOutcome.outcome === 'quota_exceeded' && holdOutcome.error === 'daily_quota_exceeded' && holdOutcome.daily === 5 && holdCount === 5,
    `second session should see 5 and exceed while the first transaction held the reservation, got ${holdResult} count ${holdCount}`,
  );

  await seed(USERS.idem, 'quota-idem-parallel@example.com', 0);
  const idemHold = spawnSql(`
    begin;
    ${reserveSql(USERS.idem, { key: 'same-key' })}
    select pg_sleep(8) /* quota-hold-idem */;
    commit;
  `);
  await waitForQuery('quota-hold-idem');
  idemResult = await runSql(`set statement_timeout = '20s'; ${reserveSql(USERS.idem, { key: 'same-key' })}`);
  await idemHold;
  const idemCount = Number(await runSql(
    `select count(*) from public.meal_generations where user_id = '${USERS.idem}'`,
  ));
  const idemOutcome = parseOutcome(idemResult);
  assert(
    idemOutcome.outcome === 'in_progress' && idemCount === 1,
    `parallel same key should return in progress and keep one row, got ${idemResult} count ${idemCount}`,
  );

  await seed(USERS.family, 'quota-family-parallel@example.com', 14, true);
  const family = await Promise.all(
    Array.from({ length: 3 }, () =>
      runSql(reserveSql(USERS.family, { daily: 40, monthly: 600, family: 15, familyContext: true })),
    ),
  );
  for (const result of family) {
    const outcome = parseOutcome(result);
    if (outcome.outcome === 'reserved') familyReserved += 1;
    if (outcome.error === 'family_filtered_quota_exceeded') familyExceeded += 1;
  }
  const familyFlag = await runSql(
    `select uses_family_context::text from public.meal_generations where user_id = '${USERS.family}' and status = 'pending'`,
  );
  assert(familyReserved === 1 && familyExceeded === 2 && familyFlag.trim() === 'true',
    `three parallel family calls at 14/15 should reserve one with the flag already true, got reserved ${familyReserved} exceeded ${familyExceeded} flag ${familyFlag}: ${family.join(' | ')}`);

  console.log('quota reservation concurrent checks passed');
} finally {
  await cleanup();
}
