export type SummaryReadInput = {
  isHost: boolean;
  isMember: boolean;
  status: string;
  expiresAt: string | null;
  now: Date;
};

/**
 * Host may read a share in any state. Anyone else may read only while they
 * are a member of an active share whose expiry is still in the future.
 */
/** Guests never receive the invite code. An empty string is not a usable code. */
export function inviteCodeForViewer(isHost: boolean, inviteCode: string): string {
  return isHost ? inviteCode : '';
}

export function canReadSummary(input: SummaryReadInput): boolean {
  if (input.isHost) return true;
  if (!input.isMember) return false;
  if (input.status !== 'active') return false;
  if (input.expiresAt == null) return false;
  const expiresAtMs = new Date(input.expiresAt).getTime();
  if (Number.isNaN(expiresAtMs)) return false;
  return expiresAtMs > input.now.getTime();
}
