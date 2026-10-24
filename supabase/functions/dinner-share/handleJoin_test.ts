import { assertEquals } from 'jsr:@std/assert@1';

import { handleJoin, type Admin } from './handleJoin.ts';

const userId = 'guest-1';
const inviteCode = '654321';

type RpcCall = { name: string; args: Record<string, unknown> };

function adminWith(
  attempt: boolean | { message: string },
  calls: RpcCall[],
): Admin {
  return {
    rpc: (name: string, args: Record<string, unknown> = {}) => {
      calls.push({ name, args });
      if (name === 'record_dinner_share_join_attempt') {
        if (typeof attempt !== 'boolean') {
          return Promise.resolve({ data: null, error: attempt });
        }
        return Promise.resolve({ data: attempt, error: null });
      }
      if (name === 'join_dinner_share_atomic') {
        return Promise.resolve({ data: 'share-1', error: null });
      }
      return Promise.reject(new Error(`unexpected rpc ${name}`));
    },
  } as unknown as Admin;
}

const summary = {
  share: {
    id: 'share-1',
    status: 'active',
    invite_code: inviteCode,
    host_user_id: 'host-1',
    expires_at: '2026-10-16T12:00:00.000Z',
    created_at: '2026-10-15T12:00:00.000Z',
  },
  members: [
    { user_id: 'host-1', email: 'host@example.com', diet_tags: [] as string[], allergens: ['peanuts'] },
  ],
  profiles: [] as Array<{ allergies: string[] }>,
  merged: { allergens: ['peanuts'], diet_tags: [] as string[], dislikes: [] as string[], likes: [] as string[] },
};

Deno.test('a refused attempt is 429 and does not join or build a summary', async () => {
  const calls: RpcCall[] = [];
  let summaries = 0;
  const response = await handleJoin(
    adminWith(false, calls),
    userId,
    'premium',
    inviteCode,
    () => {
      summaries += 1;
      return Promise.reject(new Error('summary must not be built'));
    },
  );

  assertEquals(response.status, 429);
  assertEquals(await response.json(), { error: 'join_rate_limited' });
  assertEquals(calls.map((call) => call.name), ['record_dinner_share_join_attempt']);
  assertEquals(calls[0].args, { p_user_id: userId });
  assertEquals(summaries, 0);
});

Deno.test('a join under the limit returns the summary without the guest invite code', async () => {
  const calls: RpcCall[] = [];
  const response = await handleJoin(
    adminWith(true, calls),
    userId,
    'free',
    `  ${inviteCode}  `,
    (_admin, shareId) => {
      assertEquals(shareId, 'share-1');
      return Promise.resolve(structuredClone(summary));
    },
  );

  assertEquals(response.status, 200);
  const body = await response.json();
  assertEquals(body.share.invite_code, '');
  assertEquals(body.share.id, 'share-1');
  assertEquals(body.merged.allergens, ['peanuts']);
  assertEquals(JSON.stringify(body).includes(inviteCode), false);
  assertEquals(calls.map((call) => call.name), [
    'record_dinner_share_join_attempt',
    'join_dinner_share_atomic',
  ]);
  assertEquals(calls[1].args.p_guest_user_id, userId);
  assertEquals(calls[1].args.p_invite_code, inviteCode);
  assertEquals(calls[1].args.p_monthly_limit, 2);
  assertEquals(typeof calls[1].args.p_month_start, 'string');
});

Deno.test('a failed attempt check does not call join', async () => {
  const calls: RpcCall[] = [];
  const dbDown = new Error('db down');
  let thrown: unknown = null;
  try {
    await handleJoin(adminWith(dbDown, calls), userId, 'free', inviteCode, () => {
      throw new Error('summary must not be built');
    });
  } catch (error) {
    thrown = error;
  }
  assertEquals(thrown, dbDown);
  assertEquals(calls.map((call) => call.name), ['record_dinner_share_join_attempt']);
});
