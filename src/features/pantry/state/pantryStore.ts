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

type PantryState = {
  items: PantryItem[];
  addItem: (item: Omit<PantryItem, 'id'>) => void;
  updateItem: (id: string, patch: Partial<Omit<PantryItem, 'id'>>) => void;
  removeItem: (id: string) => void;
  restoreItem: (item: PantryItem) => void;
  reset: () => void;
};

const genId = () => Math.random().toString(36).slice(2, 10);

export const usePantryStore = create<PantryState>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (item) =>
        set({
          items: [...get().items, { ...item, id: genId() }],
        }),
      updateItem: (id, patch) =>
        set({
          items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
        }),
      removeItem: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
      restoreItem: (item) => set({ items: [...get().items, item] }),
      reset: () => set({ items: [] }),
    }),
    {
      name: 'pantry-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
