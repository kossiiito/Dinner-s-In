-- Share partners must not read each other's preferences or member profiles.
-- The dinner-share summary is the only cross-account view, and it runs with
-- the service role after checking membership, status, and expiry.
-- dinner_share_partner_ids is security definer and accepts any uid, so it
-- goes away with the policies that called it.

drop policy if exists preferences_select_share_partners on public.preferences;

drop policy if exists member_profiles_select on public.member_profiles;
create policy member_profiles_select on public.member_profiles
  for select using (owner_user_id = auth.uid());

drop function if exists public.dinner_share_partner_ids(uuid);

notify pgrst, 'reload schema';
