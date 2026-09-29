import type { PantryItem } from '@/features/pantry/state/pantryStore';

/** Same window as Home `UseSoonCard` — items estimated to expire within this many days. */
export const USE_SOON_DAYS = 3;

export function getUseSoonItems(items: PantryItem[]): PantryItem[] {
  const now = new Date();
  now.setHours(23, 59, 59, 999);
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() + USE_SOON_DAYS);

  return items
    .filter((item) => {
      if (!item.estimatedExpiresAt) return false;
      const expiry = new Date(item.estimatedExpiresAt);
      return expiry.getTime() <= cutoff.getTime();
    })
    .sort((a, b) => {
      const aTime = a.estimatedExpiresAt ? new Date(a.estimatedExpiresAt).getTime() : 0;
      const bTime = b.estimatedExpiresAt ? new Date(b.estimatedExpiresAt).getTime() : 0;
      return aTime - bTime;
    });
}
