/** True when an edge function or DB trigger rejected the request due to plan quota limits. */
export function isQuotaExceededError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('daily_quota_exceeded') ||
    lower.includes('weekly_quota_exceeded') ||
    lower.includes('monthly_quota_exceeded') ||
    lower.includes('family_filtered_quota_exceeded') ||
    lower.includes('dinner_share_quota_exceeded') ||
    lower.includes('profile_limit_exceeded') ||
    lower.includes('profile_edit_premium_required') ||
    lower.includes('quota_exceeded') ||
    (lower.includes('quota') && lower.includes('exceeded'))
  );
}
