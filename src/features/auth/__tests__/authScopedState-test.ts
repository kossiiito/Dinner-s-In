import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@supabase/supabase-js';
import { act } from '@testing-library/react-native';

import { resetAuthScopedObservationForTests } from '@/features/auth/authScopedState';
import { reconcileAuthScopedState } from '@/features/auth/hooks/useAuthSession';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useNutritionProfileStore } from '@/features/nutrition/state/nutritionProfileStore';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { useProfileAvatarStore } from '@/features/family/state/profileAvatarStore';
import type { NutritionProfileInput, MacroTargets } from '@/features/nutrition/types';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

const profile: NutritionProfileInput = {
  heightCm: 170,
  weightKg: 70,
  sex: 'female',
  age: 30,
  goal: 'maintain',
  activityLevel: 'light',
};

const targets: MacroTargets = {
  calories: 2000,
  proteinG: 100,
  carbsG: 200,
  fatG: 70,
};

const milk = { id: 'local-milk', name: 'Milk' };

function account(id: string): User {
  return { id, created_at: '2020-01-01T00:00:00.000Z' } as User;
}

async function waitForAccountHydration(): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const ready =
      useOnboardingStore.getState().hasHydrated &&
      usePantryStore.persist.hasHydrated() &&
      useFamilySelectionStore.persist.hasHydrated() &&
      useProfileAvatarStore.persist.hasHydrated() &&
      useNutritionProfileStore.persist.hasHydrated();
    if (ready) return;
    await act(async () => {
      await Promise.resolve();
    });
  }
  throw new Error('account stores did not hydrate');
}

function seed(ownerUserId: string | null): void {
  usePantryStore.setState({ items: [milk], ownerUserId, tombstones: [] });
  useFamilySelectionStore.setState({
    activeProfileIds: ['child-1'],
    activeShareId: 'share-1',
    ownerUserId,
  });
  useProfileAvatarStore.setState({ avatars: { 'child-1': 'sun' }, ownerUserId });
  useNutritionProfileStore.setState({ profile, targets, ownerUserId });
}

function expectPreserved(ownerUserId: string): void {
  expect(usePantryStore.getState().items).toEqual([milk]);
  expect(usePantryStore.getState().ownerUserId).toBe(ownerUserId);
  expect(useFamilySelectionStore.getState().activeProfileIds).toEqual(['child-1']);
  expect(useFamilySelectionStore.getState().activeShareId).toBe('share-1');
  expect(useFamilySelectionStore.getState().ownerUserId).toBe(ownerUserId);
  expect(useProfileAvatarStore.getState().avatars).toEqual({ 'child-1': 'sun' });
  expect(useProfileAvatarStore.getState().ownerUserId).toBe(ownerUserId);
  expect(useNutritionProfileStore.getState().profile).toEqual(profile);
  expect(useNutritionProfileStore.getState().targets).toEqual(targets);
  expect(useNutritionProfileStore.getState().ownerUserId).toBe(ownerUserId);
}

function expectCleared(ownerUserId: string | null): void {
  expect(usePantryStore.getState().items).toEqual([]);
  expect(usePantryStore.getState().tombstones).toEqual([]);
  expect(usePantryStore.getState().ownerUserId).toBe(ownerUserId);
  expect(useFamilySelectionStore.getState().activeProfileIds).toEqual([]);
  expect(useFamilySelectionStore.getState().activeShareId).toBeNull();
  expect(useFamilySelectionStore.getState().ownerUserId).toBe(ownerUserId);
  expect(useProfileAvatarStore.getState().avatars).toEqual({});
  expect(useProfileAvatarStore.getState().ownerUserId).toBe(ownerUserId);
  expect(useNutritionProfileStore.getState().profile).toBeNull();
  expect(useNutritionProfileStore.getState().targets).toBeNull();
  expect(useNutritionProfileStore.getState().ownerUserId).toBe(ownerUserId);
}

beforeEach(async () => {
  await waitForAccountHydration();
  resetAuthScopedObservationForTests();
  usePantryStore.getState().reset();
  useFamilySelectionStore.getState().reset();
  useProfileAvatarStore.getState().reset();
  useNutritionProfileStore.getState().reset();
});

describe('reconcileAuthScopedState', () => {
  test('keeps all four stores on a cold start for the same owner', async () => {
    seed('A');
    reconcileAuthScopedState(account('A'));
    expectPreserved('A');
  });

  test('clears all four stores when a cold start resolves a different owner', async () => {
    seed('A');
    reconcileAuthScopedState(account('B'));
    expectCleared('B');
  });

  test('adopts legacy rows with no owner on the first restored session', async () => {
    seed(null);
    reconcileAuthScopedState(account('A'));
    expectPreserved('A');
  });

  test('clears legacy rows when sign-in follows a signed-out resolve', async () => {
    seed(null);
    reconcileAuthScopedState(null);
    reconcileAuthScopedState(account('A'));
    expectCleared('A');
  });

  test('clears all four stores when the session resolves to signed out', async () => {
    seed('A');
    reconcileAuthScopedState(null);
    expectCleared(null);
  });

  test('waits for hydration and uses the stored owner', async () => {
    const stored = JSON.stringify({
      state: {
        items: [{ id: 'milk', name: 'Milk' }],
        ownerUserId: 'A',
        tombstones: [],
      },
      version: 0,
    });
    let release: (value: string | null) => void = () => undefined;
    const gate = new Promise<string | null>((resolve) => {
      release = resolve;
    });
    const getItem = AsyncStorage.getItem as jest.Mock;
    const original = getItem.getMockImplementation();
    getItem.mockImplementation(async (key: string, callback?: (error: null, value: string | null) => void) => {
      if (key === 'pantry-state') {
        const value = await gate;
        callback?.(null, value);
        return value;
      }
      if (!original) return null;
      return original(key, callback);
    });

    let rehydrate: Promise<void> | void = undefined;
    try {
      usePantryStore.setState({
        items: [{ id: 'secret', name: 'Secret' }],
        ownerUserId: null,
        tombstones: [],
      });
      rehydrate = Promise.resolve(usePantryStore.persist.rehydrate());
      expect(usePantryStore.persist.hasHydrated()).toBe(false);

      reconcileAuthScopedState(account('B'));

      expect(usePantryStore.persist.hasHydrated()).toBe(false);
      expect(usePantryStore.getState().ownerUserId).toBeNull();
      expect(usePantryStore.getState().items.map((item) => item.name)).toEqual(['Secret']);

      release(stored);
      await act(async () => {
        await rehydrate;
      });

      expect(usePantryStore.persist.hasHydrated()).toBe(true);
      expect(usePantryStore.getState().items).toEqual([]);
      expect(usePantryStore.getState().ownerUserId).toBe('B');
    } finally {
      release(stored);
      if (original) getItem.mockImplementation(original);
      await act(async () => {
        await rehydrate;
      });
    }
  });
});
