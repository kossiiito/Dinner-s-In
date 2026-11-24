// Server codes use 8 symbols without I, O, 0 and 1. Six digits are legacy
// codes that stay joinable until they expire.
const INVITE_CODE_FORMAT = /^(?:[A-HJ-NP-Z2-9]{8}|[0-9]{6})$/;
const INVITE_CODE_MAX_LENGTH = 8;

export function normalizeInviteCodeInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, INVITE_CODE_MAX_LENGTH);
}

export function isInviteCode(value: string): boolean {
  return INVITE_CODE_FORMAT.test(value);
}
