import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ReminderType = 'use_soon' | 'forgotten_check' | 'none';

export type PantryUnit = 'g' | 'kg' | 'ml' | 'pcs';

export type PantryItem = {
  id: string;
  name: string;
  quantity?: number;
  unit?: string;
  purchasedAt?: string;
  estimatedExpiresAt?: string;
  reminderAt?: string;
  reminderType?: ReminderType;
  category?: string;
  source?: 'manual' | 'receipt' | 'app';
};

export type PantryTombstone = {
  id: string;
  name: string;
};

type PantryState = {
  items: PantryItem[];
  ownerUserId: string | null;
  tombstones: PantryTombstone[];
  /** Set after a successful pull for this account in the current app session. */
  pullReadyUserId: string | null;
  /** Bumped on reset so an in-flight pull cannot mark the next account ready. */
  syncGeneration: number;
  addItem: (item: Omit<PantryItem, 'id'>) => void;
  acceptReceiptItems: (items: Omit<PantryItem, 'id'>[]) => string[];
  updateItem: (id: string, patch: Partial<Omit<PantryItem, 'id'>>) => void;
  removeItem: (id: string) => void;
  restoreItem: (item: PantryItem) => void;
  addTombstone: (tombstone: PantryTombstone) => void;
  removeTombstone: (id: string) => void;
  reset: (ownerUserId?: string | null) => void;
};

/** trim + lowercase + collapsed whitespace. Receipt merges and pantry rows share this key. */
export function pantryNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

const MASS_IN_GRAMS: Record<string, number> = { g: 1, kg: 1000 };
const VOLUME_IN_ML: Record<string, number> = { ml: 1, l: 1000 };

function canonicalUnit(unit?: string): string | undefined {
  const normalized = unit?.trim().toLowerCase();
  return normalized || undefined;
}

function unitScale(left: string, right: string): Record<string, number> | null {
  if (left === right) return { [left]: 1 };
  if (left in MASS_IN_GRAMS && right in MASS_IN_GRAMS) return MASS_IN_GRAMS;
  if (left in VOLUME_IN_ML && right in VOLUME_IN_ML) return VOLUME_IN_ML;
  return null;
}

function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

const genId = () => Math.random().toString(36).slice(2, 10);

/**
 * Sum only when the units match or convert (g/kg, ml/l), or when both are unitless. When
 * the existing row has no quantity or no unit, the incoming amount replaces it, so a receipt
 * "milk 1 l" is not lost on a bare "milk". Two real but incompatible units keep the existing amount.
 */
export function mergePantryQuantity(
  existing: Pick<PantryItem, 'quantity' | 'unit'>,
  incoming: Pick<PantryItem, 'quantity' | 'unit'>,
): Pick<PantryItem, 'quantity' | 'unit'> {
  const kept = { quantity: existing.quantity, unit: existing.unit };
  const existingUnit = canonicalUnit(existing.unit);
  const incomingUnit = canonicalUnit(incoming.unit);
  if (incoming.quantity == null) return kept;
  if (existing.quantity != null && !existingUnit && !incomingUnit) {
    return { quantity: roundQuantity(existing.quantity + incoming.quantity), unit: existing.unit };
  }
  if (existing.quantity == null || !existingUnit) {
    return { quantity: incoming.quantity, unit: incoming.unit };
  }
  if (!incomingUnit) return kept;

  const scale = unitScale(existingUnit, incomingUnit);
  if (!scale) return kept;

  const total = existing.quantity * scale[existingUnit] + incoming.quantity * scale[incomingUnit];
  return { quantity: roundQuantity(total / scale[existingUnit]), unit: existing.unit };
}

/**
 * Manual add merges into the row with the same pantryNameKey.
 * The existing id, purchase date, expiry, and reminder stay; the form has no dates.
 */
export function mergeManualPantryAdd(
  pantry: readonly PantryItem[],
  incoming: Omit<PantryItem, 'id'>,
  createId: () => string = genId,
): PantryItem[] {
  const items = pantry.map((item) => ({ ...item }));
  const key = pantryNameKey(incoming.name);
  if (!key) return items;

  const index = items.findIndex((item) => pantryNameKey(item.name) === key);
  if (index < 0) {
    items.push({
      ...incoming,
      name: incoming.name.trim().replace(/\s+/g, ' '),
      id: createId(),
    });
    return items;
  }

  const existing = items[index];
  const quantity = mergePantryQuantity(existing, incoming);
  items[index] = {
    ...existing,
    quantity: quantity.quantity,
    unit: quantity.unit,
  };
  return items;
}

export function mergeReceiptIntoPantry(
  pantry: readonly PantryItem[],
  incoming: readonly Omit<PantryItem, 'id'>[],
  createId: () => string = genId,
): { items: PantryItem[]; touchedIds: string[] } {
  const items = pantry.map((item) => ({ ...item }));
  const touchedIds: string[] = [];

  for (const entry of incoming) {
    const key = pantryNameKey(entry.name);
    if (!key) continue;

    const index = items.findIndex((item) => pantryNameKey(item.name) === key);
    if (index < 0) {
      const id = createId();
      items.push({
        ...entry,
        name: entry.name.trim().replace(/\s+/g, ' '),
        id,
      });
      touchedIds.push(id);
      continue;
    }

    const existing = items[index];
    const quantity = mergePantryQuantity(existing, entry);
    items[index] = {
      ...existing,
      quantity: quantity.quantity,
      unit: quantity.unit,
      purchasedAt: entry.purchasedAt,
      estimatedExpiresAt: entry.estimatedExpiresAt,
      reminderAt: entry.reminderAt,
      reminderType: entry.reminderType,
    };
    if (!touchedIds.includes(existing.id)) touchedIds.push(existing.id);
  }

  return { items, touchedIds };
}

export const usePantryStore = create<PantryState>()(
  persist(
    (set, get) => ({
      items: [],
      ownerUserId: null,
      tombstones: [],
      pullReadyUserId: null,
      syncGeneration: 0,
      addItem: (item) =>
        set({
          items: [...get().items, { ...item, id: genId() }],
        }),
      acceptReceiptItems: (incoming) => {
        const merged = mergeReceiptIntoPantry(get().items, incoming);
        set({ items: merged.items });
        return merged.touchedIds;
      },
      updateItem: (id, patch) =>
        set({
          items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
        }),
      removeItem: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
      restoreItem: (item) => set({ items: [...get().items, item] }),
      addTombstone: (tombstone) =>
        set((state) => {
          if (state.tombstones.some((entry) => entry.id === tombstone.id)) return {};
          return { tombstones: [...state.tombstones, tombstone] };
        }),
      removeTombstone: (id) =>
        set((state) => ({ tombstones: state.tombstones.filter((entry) => entry.id !== id) })),
      reset: (ownerUserId = null) =>
        set((state) => ({
          items: [],
          tombstones: [],
          ownerUserId,
          pullReadyUserId: null,
          syncGeneration: state.syncGeneration + 1,
        })),
    }),
    {
      name: 'pantry-state',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        items: state.items,
        tombstones: state.tombstones,
        ownerUserId: state.ownerUserId,
      }),
    },
  ),
);
