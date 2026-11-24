import { assertEquals } from 'jsr:@std/assert@1';

import { buildSummary } from './buildSummary.ts';

type Rows = Record<string, unknown[]>;

/** Ignores filters: each table returns its fixture rows. */
function fakeAdmin(rows: Rows, emailLookups: string[]) {
  const builder = (table: string) => {
    const data = rows[table] ?? [];
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      update: () => chain,
      single: () => Promise.resolve({ data: data[0] ?? null, error: null }),
      maybeSingle: () => Promise.resolve({ data: data[0] ?? null, error: null }),
      then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
        Promise.resolve({ data, error: null }).then(resolve),
    };
    return chain;
  };
  return {
    from: builder,
    auth: {
      admin: {
        getUserById: (id: string) => {
          emailLookups.push(id);
          return Promise.resolve({ data: { user: { email: `${id}@example.com` } }, error: null });
        },
      },
    },
  } as unknown as Parameters<typeof buildSummary>[0];
}

const rows: Rows = {
  dinner_shares: [{
    id: 'share-1',
    status: 'active',
    invite_code: 'K7M2P9QX',
    host_user_id: 'host-1',
    expires_at: '2099-01-01T00:00:00.000Z',
    created_at: '2026-11-24T10:00:00.000Z',
  }],
  dinner_share_members: [{ user_id: 'host-1' }, { user_id: 'guest-1' }, { user_id: 'guest-2' }],
  preferences: [
    { user_id: 'host-1', diet_tags: ['vegetarian'], allergens: ['peanuts'] },
    { user_id: 'guest-1', diet_tags: [], allergens: ['milk'] },
  ],
  profiles: [
    { id: 'host-1', display_name: '  Maria  ' },
    { id: 'guest-1', display_name: '   ' },
    { id: 'guest-2', display_name: 'x'.repeat(200) },
  ],
  dinner_share_profiles: [{ profile_id: 'kid-1' }],
  member_profiles: [{
    id: 'kid-1',
    display_name: 'Ana',
    kind: 'child',
    allergies: ['egg'],
    dislikes: ['olives'],
    likes: ['pasta'],
    owner_user_id: 'guest-1',
  }],
};

Deno.test('members carry a display name, never an email', async () => {
  const lookups: string[] = [];
  const summary = await buildSummary(fakeAdmin(rows, lookups), 'share-1');

  assertEquals(summary.members, [
    { user_id: 'host-1', display_name: 'Maria' },
    { user_id: 'guest-1', display_name: null },
    { user_id: 'guest-2', display_name: 'x'.repeat(80) },
  ]);
  assertEquals(lookups, []);
  assertEquals(JSON.stringify(summary).includes('@'), false);
});

Deno.test('per-person allergy and diet lists stay out; merged keeps them', async () => {
  const summary = await buildSummary(fakeAdmin(rows, []), 'share-1');

  assertEquals(summary.profiles, [
    { id: 'kid-1', display_name: 'Ana', kind: 'child', owner_user_id: 'guest-1' },
  ]);
  assertEquals(summary.merged, {
    allergens: ['egg', 'milk', 'peanuts'],
    diet_tags: ['vegetarian'],
    dislikes: ['olives'],
    likes: ['pasta'],
  });
});
