const OAUTH_PROVIDER_ORDER = ['google', 'apple', 'facebook'] as const;

export type OAuthProviderId = (typeof OAUTH_PROVIDER_ORDER)[number];

type IdentityProviderSource = {
  identities?: ReadonlyArray<{ provider?: string | null }> | null;
  app_metadata?: { providers?: readonly string[] | null } | null;
};

const OAUTH_LABELS: Record<OAuthProviderId, string> = {
  google: 'Google',
  apple: 'Apple',
  facebook: 'Facebook',
};

function isOAuthProviderId(provider: string): provider is OAuthProviderId {
  return provider === 'google' || provider === 'apple' || provider === 'facebook';
}

export function hasEmailIdentity(user: IdentityProviderSource | null | undefined): boolean {
  if (!user) return false;
  if (user.identities?.some((identity) => identity.provider === 'email')) return true;
  return user.app_metadata?.providers?.includes('email') ?? false;
}

export function oauthProviderIds(user: IdentityProviderSource | null | undefined): OAuthProviderId[] {
  if (!user?.identities) return [];
  const present = new Set<OAuthProviderId>();
  for (const identity of user.identities) {
    const provider = identity.provider;
    if (provider && isOAuthProviderId(provider)) present.add(provider);
  }
  return OAUTH_PROVIDER_ORDER.filter((provider) => present.has(provider));
}

export function hasAppleIdentity(user: IdentityProviderSource | null | undefined): boolean {
  return oauthProviderIds(user).includes('apple') || (user?.app_metadata?.providers?.includes('apple') ?? false);
}

export function signInMethodSummary(user: IdentityProviderSource | null | undefined): string {
  const labels: string[] = [];
  if (hasEmailIdentity(user)) labels.push('Email');
  for (const provider of oauthProviderIds(user)) labels.push(OAUTH_LABELS[provider]);
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}
