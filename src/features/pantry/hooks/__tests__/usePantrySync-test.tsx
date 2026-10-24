import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import React from 'react';

import { resetPantrySyncSessionForTests, usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import { usePantryStore, type PantryTombstone } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';

const USER = 'user-1';
const id1 = '11111111-1111-4111-8111-111111111111';
const id2 = '22222222-2222-4222-8222-222222222222';
const idBread = '33333333-3333-4333-8333-333333333333';

type QueryResult = { data: unknown; error: { message: string; code?: string } | null };

type PantryWrite = {
  id?: string;
  name?: string;
  quantity?: number | null;
  unit?: string | null;
  estimated_expires_at?: string | null;
};

const mockPantryApi = {
  selectAll: (): Promise<QueryResult> => Promise.resolve({ data: [], error: null }),
  selectByName: (_name: string): Promise<QueryResult> => Promise.resolve({ data: null, error: null }),
  insert: (_row: PantryWrite): Promise<QueryResult> => Promise.resolve({ data: { id: idBread }, error: null }),
  update: (_id: string, _fields?: PantryWrite): Promise<QueryResult> => Promise.resolve({ data: null, error: null }),
  delete: (_id: string): Promise<{ error: { message: string } | null }> => Promise.resolve({ error: null }),
};

function mockCreatePantryClient() {
  return {
    from: (table: string) => {
      if (table !== 'pantry_items') throw new Error(`unexpected table ${table}`);
      return {
        select: () => {
          const filters: Record<string, string> = {};
          const builder = {
            eq: (column: string, value: string) => {
              filters[column] = value;
              return builder;
            },
            ilike: (column: string, value: string) => {
              filters[column] = value;
              return builder;
            },
            order: () => mockPantryApi.selectAll(),
            maybeSingle: () => mockPantryApi.selectByName(filters.name ?? ''),
          };
          return builder;
        },
        insert: (row: PantryWrite) => ({
          select: () => ({
            single: () => mockPantryApi.insert(row),
          }),
        }),
        update: (fields: PantryWrite) => {
          const filters: Record<string, string> = {};
          const builder = {
            eq: (column: string, value: string) => {
              filters[column] = value;
              return builder;
            },
            then: (onFulfilled?: (value: QueryResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
              mockPantryApi.update(filters.id ?? '', fields).then(onFulfilled, onRejected),
          };
          return builder;
        },
        delete: () => {
          const filters: Record<string, string> = {};
          const builder = {
            eq: (column: string, value: string) => {
              filters[column] = value;
              return builder;
            },
            then: (
              onFulfilled?: (value: { error: { message: string } | null }) => unknown,
              onRejected?: (reason: unknown) => unknown,
            ) => mockPantryApi.delete(filters.id ?? '').then(onFulfilled, onRejected),
          };
          return builder;
        },
      };
    },
  };
}

jest.mock('@/features/auth/hooks/useAuthSession', () => ({
  useAuthSession: () => ({ userId: 'user-1', isLoading: false }),
}));

jest.mock('@/shared/api/supabase', () => ({
  getSupabase: () => mockCreatePantryClient(),
  formatSupabaseNetworkError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
}));

const deletes: string[] = [];
const upserts: string[] = [];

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

beforeAll(() => {
  notifyManager.setScheduler((callback) => {
    callback();
  });
});

beforeEach(() => {
  deletes.length = 0;
  upserts.length = 0;
  resetPantrySyncSessionForTests();
  usePantryStore.getState().reset();
  mockPantryApi.selectAll = () => Promise.resolve({ data: [], error: null });
  mockPantryApi.selectByName = () => Promise.resolve({ data: null, error: null });
  mockPantryApi.insert = async (row) => {
    upserts.push(row.name ?? '');
    return { data: { id: idBread }, error: null };
  };
  mockPantryApi.update = async (id) => {
    upserts.push(id);
    return { data: null, error: null };
  };
  mockPantryApi.delete = async (id) => {
    deletes.push(id);
    return { error: null };
  };
});

describe('usePantrySyncController', () => {
  test('keeps a local add until pull finishes, then upserts only that item', async () => {
    let resolvePull: (value: QueryResult) => void = () => undefined;
    const gate = new Promise<QueryResult>((resolve) => {
      resolvePull = resolve;
    });
    mockPantryApi.selectAll = () => gate;

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await waitFor(() => {
      expect(usePantryStore.getState().pullReadyUserId).toBeNull();
    });

    let pending: Promise<void> = Promise.resolve();
    await act(async () => {
      pending = result.current.addItemAndSync({ name: 'Bread' });
      await Promise.resolve();
    });

    expect(deletes).toEqual([]);
    expect(upserts).toEqual([]);
    expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Bread']);
    expect(result.current.lastError).toBeTruthy();

    await act(async () => {
      resolvePull({
        data: [
          { id: id1, name: 'Milk' },
          { id: id2, name: 'Eggs' },
        ],
        error: null,
      });
      await pending;
    });

    expect(deletes).toEqual([]);
    expect(upserts).toEqual(['Bread']);
    expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Milk', 'Eggs', 'Bread']);
  });

  test('sums a manual add into the cloud row that arrives on the same pull', async () => {
    const expiresAt = '2026-05-20';
    let resolvePull: (value: QueryResult) => void = () => undefined;
    const gate = new Promise<QueryResult>((resolve) => {
      resolvePull = resolve;
    });
    mockPantryApi.selectAll = () => gate;
    const updates: PantryWrite[] = [];
    mockPantryApi.update = async (id, fields) => {
      updates.push({
        id,
        quantity: fields?.quantity,
        unit: fields?.unit,
        estimated_expires_at: fields?.estimated_expires_at,
      });
      return { data: null, error: null };
    };

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await waitFor(() => {
      expect(usePantryStore.getState().pullReadyUserId).toBeNull();
    });

    let pending: Promise<void> = Promise.resolve();
    await act(async () => {
      pending = result.current.addItemAndSync({ name: 'Milk', quantity: 500, unit: 'ml' });
      await Promise.resolve();
    });

    await act(async () => {
      resolvePull({
        data: [
          {
            id: id1,
            name: 'milk',
            quantity: 200,
            unit: 'ml',
            estimated_expires_at: expiresAt,
          },
        ],
        error: null,
      });
      await pending;
    });

    expect(deletes).toEqual([]);
    expect(upserts).toEqual([]);
    expect(updates).toEqual([{ id: id1, quantity: 700, unit: 'ml', estimated_expires_at: expiresAt }]);
    expect(usePantryStore.getState().items).toHaveLength(1);
    expect(usePantryStore.getState().items[0]).toMatchObject({
      id: id1,
      name: 'milk',
      quantity: 700,
      unit: 'ml',
      estimatedExpiresAt: expiresAt,
    });
  });

  test('keeps the local item and skips network writes when pull fails', async () => {
    let rejectPull: (error: Error) => void = () => undefined;
    const gate = new Promise<QueryResult>((_resolve, reject) => {
      rejectPull = reject;
    });
    mockPantryApi.selectAll = () => gate;

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });

    let pending: Promise<void> = Promise.resolve();
    await act(async () => {
      pending = result.current.addItemAndSync({ name: 'Bread' });
      await Promise.resolve();
    });

    await act(async () => {
      rejectPull(new Error('network down'));
      await pending;
    });

    expect(deletes).toEqual([]);
    expect(upserts).toEqual([]);
    expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Bread']);
    expect(result.current.lastError).toBe('network down');
  });

  test('does not delete a remote row that has no tombstone', async () => {
    mockPantryApi.selectAll = async () => ({
      data: [{ id: idBread, name: 'Bread' }],
      error: null,
    });
    usePantryStore.setState({
      items: [{ id: id2, name: 'Eggs' }],
      tombstones: [],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await result.current.syncNow();
    });

    expect(deletes).toEqual([]);
    expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Eggs']);
  });

  test('writes a tombstone before deleting and clears it after success', async () => {
    let tombstonesAtDelete: PantryTombstone[] = [];
    mockPantryApi.delete = async (id) => {
      tombstonesAtDelete = usePantryStore.getState().tombstones;
      deletes.push(id);
      return { error: null };
    };
    usePantryStore.setState({
      items: [
        { id: id1, name: 'Milk' },
        { id: id2, name: 'Eggs' },
      ],
      tombstones: [],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await result.current.removeItemAndSync(id2);
    });

    expect(tombstonesAtDelete).toEqual([{ id: id2, name: 'Eggs' }]);
    expect(deletes).toEqual([id2]);
    expect(usePantryStore.getState().tombstones).toEqual([]);
    expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Milk']);
  });

  test('deletes only a persisted tombstone on the next sync', async () => {
    usePantryStore.setState({
      items: [{ id: id1, name: 'Milk' }],
      tombstones: [{ id: id2, name: 'Eggs' }],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await result.current.syncNow();
    });

    expect(deletes).toEqual([id2]);
    expect(upserts).toEqual([]);
    expect(usePantryStore.getState().tombstones).toEqual([]);
    expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Milk']);
  });

  test('restores the item when the delete request fails', async () => {
    mockPantryApi.delete = async (id) => {
      deletes.push(id);
      return { error: { message: 'delete failed' } };
    };
    usePantryStore.setState({
      items: [{ id: id2, name: 'Eggs' }],
      tombstones: [],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await expect(result.current.removeItemAndSync(id2)).rejects.toEqual({ message: 'delete failed' });
    });

    expect(deletes).toEqual([id2]);
    expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Eggs']);
    expect(usePantryStore.getState().tombstones).toEqual([]);
    expect(result.current.lastError).toBeTruthy();
  });

  test('merges two local rows with the same name into one summed update', async () => {
    const lookups: string[] = [];
    const updates: PantryWrite[] = [];
    mockPantryApi.selectByName = async (name) => {
      lookups.push(name);
      return { data: { id: id1 }, error: null };
    };
    mockPantryApi.update = async (id, fields) => {
      updates.push({ id, quantity: fields?.quantity, unit: fields?.unit });
      return { data: null, error: null };
    };
    usePantryStore.setState({
      items: [
        {
          id: 'local-a',
          name: 'Milk',
          quantity: 1,
          unit: 'l',
          purchasedAt: '2026-05-01',
          reminderAt: '2026-05-02',
        },
        { id: 'local-b', name: 'milk', quantity: 2, unit: 'l' },
      ],
      tombstones: [],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await result.current.syncNow();
    });

    const items = usePantryStore.getState().items;
    expect(lookups).toEqual(['milk']);
    expect(updates).toEqual([{ id: id1, quantity: 3, unit: 'l' }]);
    expect(upserts).toEqual([]);
    expect(items).toEqual([
      {
        id: id1,
        name: 'Milk',
        quantity: 3,
        unit: 'l',
        purchasedAt: '2026-05-01',
        reminderAt: '2026-05-02',
      },
    ]);
  });

  test('merges quantity when an insert hits an existing normalized name', async () => {
    let lookups = 0;
    const updates: PantryWrite[] = [];
    mockPantryApi.selectByName = async () => {
      lookups += 1;
      if (lookups === 1) return { data: null, error: null };
      return { data: { id: id1, quantity: 2, unit: 'l' }, error: null };
    };
    mockPantryApi.insert = async () => ({
      data: null,
      error: { message: 'duplicate key value violates unique constraint', code: '23505' },
    });
    mockPantryApi.update = async (id, fields) => {
      updates.push({ id, quantity: fields?.quantity, unit: fields?.unit });
      return { data: null, error: null };
    };
    usePantryStore.setState({
      items: [{ id: 'local-a', name: 'Milk', quantity: 1, unit: 'l' }],
      tombstones: [],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await result.current.syncNow();
    });

    expect(updates).toEqual([{ id: id1, quantity: 3, unit: 'l' }]);
    expect(usePantryStore.getState().items).toEqual([
      { id: id1, name: 'Milk', quantity: 3, unit: 'l' },
    ]);
  });

  test('reverts a rename when that name is already in the pantry', async () => {
    const updates: PantryWrite[] = [];
    mockPantryApi.update = async (id, fields) => {
      updates.push({ id, name: fields?.name, quantity: fields?.quantity, unit: fields?.unit });
      return {
        data: null,
        error: { message: 'duplicate key value violates unique constraint', code: '23505' },
      };
    };
    usePantryStore.setState({
      items: [
        { id: id1, name: 'Milk', quantity: 2, unit: 'l' },
        { id: id2, name: 'Eggs', quantity: 6, unit: 'pcs' },
      ],
      tombstones: [],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await expect(result.current.updateItemAndSync(id2, { name: 'milk' })).rejects.toEqual({
        code: '23505',
        message: 'duplicate key value violates unique constraint',
      });
    });

    expect(updates).toEqual([{ id: id2, name: 'milk', quantity: 6, unit: 'pcs' }]);
    expect(usePantryStore.getState().items).toEqual([
      { id: id1, name: 'Milk', quantity: 2, unit: 'l' },
      { id: id2, name: 'Eggs', quantity: 6, unit: 'pcs' },
    ]);
    expect(result.current.lastError).toBe(bg.pantry.renameConflict);
  });

  test('escapes ilike wildcards when looking up a pantry name', async () => {
    const lookups: string[] = [];
    mockPantryApi.selectByName = async (name) => {
      lookups.push(name);
      return { data: null, error: null };
    };
    usePantryStore.setState({
      items: [{ id: 'local-a', name: '100%_milk' }],
      tombstones: [],
      ownerUserId: USER,
      pullReadyUserId: USER,
    });

    const { result } = await renderHook(() => usePantrySyncController(), { wrapper: createWrapper() });
    await act(async () => {
      await result.current.syncNow();
    });

    expect(lookups).toEqual(['100\\%\\_milk']);
  });
});
