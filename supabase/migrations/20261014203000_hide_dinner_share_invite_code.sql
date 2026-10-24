-- Guests can read a share they belong to, but the invite code is host-only.
-- The dinner-share function still returns it to the host via the service role.

revoke select (invite_code) on table public.dinner_shares from anon, authenticated;
