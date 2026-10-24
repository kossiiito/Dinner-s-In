import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useShoppingList } from '@/features/shopping/hooks/useShoppingList';

const USER = 'user-1';

type ShoppingRow = {
  id: string;
  user_id: string;
  name: string;
  checked: boolean;
  sort_order: number;
  name_key: string;
};

type ShoppingInsert = {
  user_id: string;
  name: string;
  checked: boolean;
  sort_order: number;
};

const rows: ShoppingRow[] = [];
const updates: { ids: string[]; checked: boolean }[] = [];
const inserts: { name: string; checked: boolean; sort_order: number }[] = [];

function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

function mockCreateShoppingClient() {
  return {
    from: (table: string) => {
      if (table !== 'shopping_items') throw new Error(`unexpected table ${table}`);
      const eqs: Record<string, string> = {};
      const ins: Record<string, string[]> = {};
      let patch: { checked?: boolean } | null = null;
      let pendingInsert: ShoppingInsert[] | null = null;

      const execute = () => {
        if (pendingInsert) {
          for (const row of pendingInsert) {
            inserts.push({ name: row.name, checked: row.checked, sort_order: row.sort_order });
            rows.push({
              id: `inserted-${rows.length + 1}`,
              ...row,
              name_key: nameKey(row.name),
            });
          }
          return { data: null, error: null };
        }

        if (patch) {
          const ids = ins.id ?? [];
          updates.push({ ids: [...ids], checked: patch.checked === true });
          for (const row of rows) {
            if (eqs.user_id && row.user_id !== eqs.user_id) continue;
            if (!ids.includes(row.id)) continue;
            if (patch.checked != null) row.checked = patch.checked;
          }
          return { data: null, error: null };
        }

        let data = rows.filter((row) => !eqs.user_id || row.user_id === eqs.user_id);
        if (ins.name_key) {
          const keys = new Set(ins.name_key);
          data = data.filter((row) => keys.has(row.name_key));
        }
        return { data, error: null };
      };

      const builder = {
        select: () => builder,
        update: (next: { checked?: boolean }) => {
          patch = next;
          return builder;
        },
        insert: (next: ShoppingInsert[]) => {
          pendingInsert = next;
          return builder;
        },
        eq: (column: string, value: string) => {
          eqs[column] = value;
          return builder;
        },
        in: (column: string, value: string[]) => {
          ins[column] = value;
          return builder;
        },
        order: () => builder,
        then: (
          onFulfilled?: (value: { data: unknown; error: null }) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) => Promise.resolve(execute()).then(onFulfilled, onRejected),
      };
      return builder;
    },
  };
}

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => ({ userId: 'user-1', isLoading: false }),
}));

jest.mock('@/shared/api/supabase', () => ({
  getSupabase: () => mockCreateShoppingClient(),
}));

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function seed(row: Omit<ShoppingRow, 'user_id' | 'name_key'> & { name: string }): void {
  rows.push({ ...row, user_id: USER, name_key: nameKey(row.name) });
}

beforeAll(() => {
  notifyManager.setScheduler((callback) => {
    callback();
  });
});

beforeEach(() => {
  rows.length = 0;
  updates.length = 0;
  inserts.length = 0;
});

describe('useShoppingList addManyItems', () => {
  test('reopens a checked row in place and counts it as added', async () => {
    seed({ id: 'egg-1', name: 'Eggs', checked: true, sort_order: 1 });

    const { result } = await renderHook(() => useShoppingList(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    let count = -1;
    await act(async () => {
      count = await result.current.addManyItems(['eggs']);
    });

    expect(count).toBe(1);
    expect(updates).toEqual([{ ids: ['egg-1'], checked: false }]);
    expect(inserts).toEqual([]);
    expect(rows[0]).toMatchObject({ name: 'Eggs', checked: false, sort_order: 1 });
  });

  test('leaves an unchecked row unchanged', async () => {
    seed({ id: 'egg-1', name: 'Eggs', checked: false, sort_order: 1 });

    const { result } = await renderHook(() => useShoppingList(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    let count = -1;
    await act(async () => {
      count = await result.current.addManyItems(['eggs']);
    });

    expect(count).toBe(0);
    expect(updates).toEqual([]);
    expect(inserts).toEqual([]);
    expect(rows[0]).toMatchObject({ name: 'Eggs', checked: false, sort_order: 1 });
  });

  test('inserts a name that is not on the list', async () => {
    const { result } = await renderHook(() => useShoppingList(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let count = -1;
    await act(async () => {
      count = await result.current.addManyItems(['Bread']);
    });

    expect(count).toBe(1);
    expect(updates).toEqual([]);
    expect(inserts).toEqual([{ name: 'Bread', checked: false, sort_order: 1 }]);
  });

  test('counts reopened and inserted rows in one batch', async () => {
    seed({ id: 'egg-1', name: 'Eggs', checked: false, sort_order: 1 });
    seed({ id: 'milk-1', name: 'Milk', checked: true, sort_order: 2 });

    const { result } = await renderHook(() => useShoppingList(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    let count = -1;
    await act(async () => {
      count = await result.current.addManyItems(['eggs', 'milk', 'Bread']);
    });

    expect(count).toBe(2);
    expect(updates).toEqual([{ ids: ['milk-1'], checked: false }]);
    expect(inserts).toEqual([{ name: 'Bread', checked: false, sort_order: 3 }]);
    expect(rows.find((row) => row.id === 'egg-1')).toMatchObject({ checked: false, sort_order: 1 });
    expect(rows.find((row) => row.id === 'milk-1')).toMatchObject({ checked: false, sort_order: 2 });
  });
});
