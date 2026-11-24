import { assertEquals } from 'jsr:@std/assert@1';

import { canReadSummary, inviteCodeForViewer } from './summaryAccess.ts';

const now = new Date('2026-10-13T12:00:00.000Z');
const inOneHour = '2026-10-13T13:00:00.000Z';
const oneMinuteAgo = '2026-10-13T11:59:00.000Z';

Deno.test('only the host receives the invite code', () => {
  assertEquals(inviteCodeForViewer(true, '781836'), '781836');
  assertEquals(inviteCodeForViewer(false, '781836'), '');
});

Deno.test('host cannot read an ended share', () => {
  assertEquals(
    canReadSummary({
      isHost: true,
      isMember: true,
      status: 'ended',
      expiresAt: inOneHour,
      now,
    }),
    false,
  );
});

Deno.test('host cannot read an active share that expired a minute ago', () => {
  assertEquals(
    canReadSummary({
      isHost: true,
      isMember: true,
      status: 'active',
      expiresAt: oneMinuteAgo,
      now,
    }),
    false,
  );
});

Deno.test('host can read an active share that has not expired', () => {
  assertEquals(
    canReadSummary({
      isHost: true,
      isMember: false,
      status: 'active',
      expiresAt: inOneHour,
      now,
    }),
    true,
  );
});

Deno.test('guest can read an active share that has not expired', () => {
  assertEquals(
    canReadSummary({
      isHost: false,
      isMember: true,
      status: 'active',
      expiresAt: inOneHour,
      now,
    }),
    true,
  );
});

Deno.test('guest cannot read an ended share', () => {
  assertEquals(
    canReadSummary({
      isHost: false,
      isMember: true,
      status: 'ended',
      expiresAt: inOneHour,
      now,
    }),
    false,
  );
});

Deno.test('guest cannot read an active share that expired a minute ago', () => {
  assertEquals(
    canReadSummary({
      isHost: false,
      isMember: true,
      status: 'active',
      expiresAt: oneMinuteAgo,
      now,
    }),
    false,
  );
});

Deno.test('a non-member cannot read an active unexpired share', () => {
  assertEquals(
    canReadSummary({
      isHost: false,
      isMember: false,
      status: 'active',
      expiresAt: inOneHour,
      now,
    }),
    false,
  );
});

Deno.test('guest cannot read a share with no expiry', () => {
  assertEquals(
    canReadSummary({
      isHost: false,
      isMember: true,
      status: 'active',
      expiresAt: null,
      now,
    }),
    false,
  );
});
