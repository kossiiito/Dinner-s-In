export type SummaryReadInput = {
  isHost: boolean;
  isMember: boolean;
  status: string;
  expiresAt: string | null;
  now: Date;
};

/** Guests never receive the invite code. An empty string is not a usable code. */
export function inviteCodeForViewer(isHost: boolean, inviteCode: string): string {
  return isHost ? inviteCode : '';
}

/**
 * Host and members may read only while the share is active and its expiry is
 * in the future. An ended share's allergy summary is not kept readable.
 */
export function canReadSummary(input: SummaryReadInput): boolean {
  if (!input.isHost && !input.isMember) return false;
  if (input.status !== 'active') return false;
  if (input.expiresAt == null) return false;
  const expiresAtMs = new Date(input.expiresAt).getTime();
  if (Number.isNaN(expiresAtMs)) return false;
  return expiresAtMs > input.now.getTime();
}
