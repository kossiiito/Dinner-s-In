import { isInviteCode, normalizeInviteCodeInput } from '@/features/family/inviteCode';

describe('normalizeInviteCodeInput', () => {
  test('uppercases and drops spaces and dashes', () => {
    expect(normalizeInviteCodeInput(' k7m2-p9qx ')).toBe('K7M2P9QX');
  });

  test('keeps at most 8 characters', () => {
    expect(normalizeInviteCodeInput('K7M2P9QXZZ')).toBe('K7M2P9QX');
  });

  test('keeps a legacy 6-digit code intact', () => {
    expect(normalizeInviteCodeInput('907 153')).toBe('907153');
  });

  test('empty input stays empty', () => {
    expect(normalizeInviteCodeInput('')).toBe('');
  });
});

describe('isInviteCode', () => {
  test.each(['K7M2P9QX', 'ABCDEFGH', '23456789', '907153'])('accepts %s', (code) => {
    expect(isInviteCode(code)).toBe(true);
  });

  test.each(['', '12345', '1234567', 'K7M2P9Q', 'K7M2P9QO', 'K7M2P9Q1', 'K7M2P9QI', '12345A', 'k7m2p9qx'])(
    'rejects %s',
    (code) => {
      expect(isInviteCode(code)).toBe(false);
    },
  );
});
