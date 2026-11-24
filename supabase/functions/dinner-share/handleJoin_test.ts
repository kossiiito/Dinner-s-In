import { assertEquals } from 'jsr:@std/assert@1';

import { handleJoin, type Admin } from './handleJoin.ts';

const userId = 'guest-1';
const inviteCode = '654321';

type RpcCall = { name: string; args: Record<string, unknown> };

function adminWith(
  attempt: boolean | { message: string },
  calls: RpcCall[],
  joinError: { message: string } | null = null,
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
        if (joinError) return Promise.resolve({ data: null, error: joinError });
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
    { user_id: 'host-1', display_name: 'Host' },
  ],
  profiles: [] as Array<{ id: string }>,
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

Deno.test('an 8-character code is trimmed and uppercased before join', async () => {
  const calls: RpcCall[] = [];
  const response = await handleJoin(
    adminWith(true, calls),
    userId,
    'premium',
    ' k7m2p9qx ',
    () => Promise.resolve(structuredClone(summary)),
  );

  assertEquals(response.status, 200);
  assertEquals(calls[1].args.p_invite_code, 'K7M2P9QX');
});

for (const malformed of ['12345', '1234567', 'K7M2P9Q', 'K7M2P9QO', '12345A', 'K7M2-P9QX']) {
  Deno.test(`a malformed code (${malformed}) is 400 and records no attempt`, async () => {
    const calls: RpcCall[] = [];
    const response = await handleJoin(adminWith(true, calls), userId, 'free', malformed, () => {
      throw new Error('summary must not be built');
    });

    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: 'invalid_invite_code' });
    assertEquals(calls, []);
  });
}

Deno.test('a full share is 409 share_full', async () => {
  const calls: RpcCall[] = [];
  const response = await handleJoin(
    adminWith(true, calls, { message: 'share_full' }),
    userId,
    'free',
    'K7M2P9QX',
    () => {
      throw new Error('summary must not be built');
    },
  );

  assertEquals(response.status, 409);
  assertEquals(await response.json(), { error: 'share_full' });
});

const known: Array<[string, number]> = [
  ['invite_not_found', 404],
  ['share_ended', 410],
  ['invite_expired', 410],
  ['share_full', 409],
  ['cannot_join_own_share', 400],
  ['invalid_invite_code', 400],
];
for (const [code, status] of known) {
  Deno.test(`the ${code} refusal keeps its code and is ${status}`, async () => {
    const response = await handleJoin(adminWith(true, [], { message: code }), userId, 'free', 'K7M2P9QX', () => {
      throw new Error('summary must not be built');
    });
    assertEquals(response.status, status);
    assertEquals(await response.json(), { error: code });
  });
}

Deno.test('an unknown RPC failure is thrown for the caller to log, never returned', async () => {
  const leak = Object.assign(new Error('relation "dinner_share_members" does not exist'), {
    code: '42P01',
    details: 'Key (user_id)=(guest-1)',
  });
  let thrown: unknown = null;
  let response: Response | null = null;
  try {
    response = await handleJoin(adminWith(true, [], leak), userId, 'free', 'K7M2P9QX', () => {
      throw new Error('summary must not be built');
    });
  } catch (error) {
    thrown = error;
  }
  assertEquals(response, null);
  assertEquals(thrown, leak);
});

Deno.test('a message that merely contains a known code is not treated as that code', async () => {
  let thrown: unknown = null;
  try {
    await handleJoin(adminWith(true, [], { message: 'wrapper: share_full (extra detail)' }), userId, 'free', 'K7M2P9QX', () => {
      throw new Error('summary must not be built');
    });
  } catch (error) {
    thrown = error;
  }
  assertEquals(thrown !== null, true);
});

Deno.test('a join that returns no share and no error is 404 invite_not_found', async () => {
  const admin = {
    rpc: (name: string) =>
      Promise.resolve({ data: name === 'record_dinner_share_join_attempt' ? true : null, error: null }),
  } as unknown as Admin;
  const response = await handleJoin(admin, userId, 'free', 'K7M2P9QX', () => {
    throw new Error('summary must not be built');
  });
  assertEquals(response.status, 404);
  assertEquals(await response.json(), { error: 'invite_not_found' });
});
