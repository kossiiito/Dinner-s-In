import type { NonCookingSkipReason } from '@/features/receipt/utils/nonCookingBeverages';

export type PantryCategory =
  | 'dairy'
  | 'meat'
  | 'produce'
  | 'bakery'
  | 'pantry_staple'
  | 'frozen'
  | 'beverage'
  | 'other';

export type ReminderType = 'use_soon' | 'forgotten_check' | 'none';

export type ReceiptPreviewItem = {
  name: string;
  quantity: number | null;
  unit: string | null;
  category: PantryCategory;
  estimated_days_fresh: number | null;
  reminder_type: ReminderType;
  reminder_days_from_purchase: number | null;
  estimated_expires_at: string | null;
  reminder_at: string | null;
  /** Server (or client fallback) flagged this as a non-cooking beverage. */
  skipped?: boolean;
  skip_reason?: NonCookingSkipReason | null;
};

export type ReceiptScanPreview = {
  store_name: string | null;
  purchase_date: string | null;
  disclaimer: string;
  items: ReceiptPreviewItem[];
};

/** Client-editable row in the confirm-before-save preview. */
export type ReceiptEditableItem = ReceiptPreviewItem & {
  localId: string;
  included: boolean;
  skipped: boolean;
  skip_reason: NonCookingSkipReason | null;
};
