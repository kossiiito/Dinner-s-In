import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type PantryItem = {
  id: string;
  name: string;
  quantity?: number;
  unit?: string;
};

type PantryState = {
  items: PantryItem[];
  addItem: (item: Omit<PantryItem, 'id'>) => void;
  updateItem: (id: string, patch: Partial<Omit<PantryItem, 'id'>>) => void;
  removeItem: (id: string) => void;
  reset: () => void;
};

const genId = () => Math.random().toString(36).slice(2, 10);

export const usePantryStore = create<PantryState>()(
  persist(
    (set, get) => ({
      items: [
        { id: 'demo-1', name: 'Eggs', quantity: 6, unit: 'pcs' },
        { id: 'demo-2', name: 'Greek yogurt', quantity: 500, unit: 'g' },
      ],
      addItem: (item) =>
        set({
          items: [...get().items, { ...item, id: genId() }],
        }),
      updateItem: (id, patch) =>
        set({
          items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
        }),
      removeItem: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
      reset: () => set({ items: [] }),
    }),
    {
      name: 'pantry-state',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
