import { hasEmailIdentity, oauthProviderIds, signInMethodSummary } from '@/features/auth/accountSignInMethods';

describe('accountSignInMethods', () => {
  test('treats an email identity as a password account', () => {
    const user = {
      identities: [{ provider: 'email' }],
      app_metadata: { providers: ['email'] },
    };
    expect(hasEmailIdentity(user)).toBe(true);
    expect(oauthProviderIds(user)).toEqual([]);
    expect(signInMethodSummary(user)).toBe('Email');
  });

  test('treats Google, Apple, and Facebook alone as OAuth', () => {
    const google = { identities: [{ provider: 'google' }], app_metadata: { providers: ['google'] } };
    const apple = { identities: [{ provider: 'apple' }] };
    const facebook = { identities: [{ provider: 'facebook' }] };

    expect(hasEmailIdentity(google)).toBe(false);
    expect(hasEmailIdentity(apple)).toBe(false);
    expect(hasEmailIdentity(facebook)).toBe(false);
    expect(signInMethodSummary(google)).toBe('Google');
    expect(signInMethodSummary(apple)).toBe('Apple');
    expect(signInMethodSummary(facebook)).toBe('Facebook');
  });

  test('lists email and Google together when both identities exist', () => {
    const user = {
      identities: [{ provider: 'google' }, { provider: 'email' }],
      app_metadata: { providers: ['google', 'email'] },
    };
    expect(hasEmailIdentity(user)).toBe(true);
    expect(oauthProviderIds(user)).toEqual(['google']);
    expect(signInMethodSummary(user)).toBe('Email and Google');
  });

  test('uses app_metadata when the email identity row is missing', () => {
    const user = {
      identities: [{ provider: 'google' }],
      app_metadata: { providers: ['google', 'email'] },
    };
    expect(hasEmailIdentity(user)).toBe(true);
    expect(signInMethodSummary(user)).toBe('Email and Google');
  });

  test('lists linked providers in a stable order', () => {
    const user = {
      identities: [
        { provider: 'facebook' },
        { provider: 'apple' },
        { provider: 'google' },
        { provider: 'email' },
      ],
    };
    expect(oauthProviderIds(user)).toEqual(['google', 'apple', 'facebook']);
    expect(signInMethodSummary(user)).toBe('Email, Google, Apple, and Facebook');
  });

  test('ignores a missing user', () => {
    expect(hasEmailIdentity(null)).toBe(false);
    expect(oauthProviderIds(undefined)).toEqual([]);
    expect(signInMethodSummary(null)).toBe('');
  });
});
