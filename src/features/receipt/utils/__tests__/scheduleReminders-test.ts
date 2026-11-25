import type { PantryItem } from '@/features/pantry/state/pantryStore';

const mockSchedule = jest.fn();
const mockCancel = jest.fn();
let mockExpoGo = false;

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/shared/platform/expoRuntime', () => ({ isExpoGo: () => mockExpoGo }));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  scheduleNotificationAsync: (...args: unknown[]) => mockSchedule(...args),
  cancelScheduledNotificationAsync: (...args: unknown[]) => mockCancel(...args),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

import {
  cancelPantryReminder,
  pantryReminderIdentifier,
  schedulePantryReminders,
} from '@/features/receipt/utils/scheduleReminders';

const DAY = 24 * 60 * 60 * 1000;

function item(overrides: Partial<PantryItem> & Pick<PantryItem, 'id' | 'name'>): PantryItem {
  return {
    reminderAt: new Date(Date.now() + 3 * DAY).toISOString(),
    reminderType: 'use_soon',
    estimatedExpiresAt: new Date(Date.now() + 5 * DAY).toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  mockSchedule.mockReset().mockResolvedValue('scheduled');
  mockCancel.mockReset().mockResolvedValue(undefined);
  mockExpoGo = false;
});

describe('pantryReminderIdentifier', () => {
  test('is the same for the same product however it is spelled', () => {
    expect(pantryReminderIdentifier('Milk')).toBe(pantryReminderIdentifier('  milk '));
    expect(pantryReminderIdentifier('Cherry  tomatoes')).toBe(
      pantryReminderIdentifier('cherry tomatoes'),
    );
  });

  test('differs between products', () => {
    expect(pantryReminderIdentifier('Milk')).not.toBe(pantryReminderIdentifier('Eggs'));
  });
});

describe('schedulePantryReminders', () => {
  test('schedules with a stable identifier', async () => {
    await schedulePantryReminders([item({ id: 'local-1', name: 'Milk' })]);

    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(mockSchedule.mock.calls[0][0].identifier).toBe(pantryReminderIdentifier('Milk'));
  });

  test('a rescan cancels the earlier reminder first and reuses the identifier', async () => {
    await schedulePantryReminders([item({ id: 'local-1', name: 'Milk' })]);
    await schedulePantryReminders([item({ id: 'remote-1', name: 'Milk' })]);

    const identifier = pantryReminderIdentifier('Milk');
    expect(mockSchedule.mock.calls.map((call) => call[0].identifier)).toEqual([identifier, identifier]);
    expect(mockCancel).toHaveBeenCalledTimes(2);
    expect(mockCancel).toHaveBeenCalledWith(identifier);
    expect(mockCancel.mock.invocationCallOrder[1]).toBeLessThan(mockSchedule.mock.invocationCallOrder[1]);
  });

  test('cancels a stale reminder when the item no longer has a future reminder', async () => {
    await schedulePantryReminders([
      item({ id: 'a', name: 'Milk', reminderAt: new Date(Date.now() - DAY).toISOString() }),
      item({ id: 'b', name: 'Eggs', reminderType: 'none' }),
      item({ id: 'c', name: 'Rice', reminderAt: undefined }),
    ]);

    expect(mockSchedule).not.toHaveBeenCalled();
    expect(mockCancel).toHaveBeenCalledWith(pantryReminderIdentifier('Milk'));
    expect(mockCancel).toHaveBeenCalledWith(pantryReminderIdentifier('Eggs'));
    expect(mockCancel).toHaveBeenCalledWith(pantryReminderIdentifier('Rice'));
  });

  test('returns the number of reminders scheduled', async () => {
    const count = await schedulePantryReminders([
      item({ id: 'a', name: 'Milk' }),
      item({ id: 'b', name: 'Eggs', reminderType: 'none' }),
    ]);

    expect(count).toBe(1);
  });

  test('a cancel failure does not stop the item from being scheduled', async () => {
    mockCancel.mockRejectedValue(new Error('native'));
    const count = await schedulePantryReminders([item({ id: 'a', name: 'Milk' })]);

    expect(count).toBe(1);
  });

  test('does nothing in Expo Go', async () => {
    mockExpoGo = true;
    jest.resetModules();
    const fresh = require('@/features/receipt/utils/scheduleReminders') as typeof import('@/features/receipt/utils/scheduleReminders');

    expect(await fresh.schedulePantryReminders([item({ id: 'a', name: 'Milk' })])).toBe(0);
    await fresh.cancelPantryReminder('Milk');
    expect(mockSchedule).not.toHaveBeenCalled();
    expect(mockCancel).not.toHaveBeenCalled();
  });
});

describe('cancelPantryReminder', () => {
  test('cancels the identifier of the product', async () => {
    await cancelPantryReminder(' Milk ');

    expect(mockCancel).toHaveBeenCalledWith(pantryReminderIdentifier('milk'));
  });

  test('never throws when the native cancel fails', async () => {
    mockCancel.mockRejectedValue(new Error('native'));

    await expect(cancelPantryReminder('Milk')).resolves.toBeUndefined();
  });
});

describe('foreground notification handler', () => {
  test('rings for a cook-mode timer and stays silent for pantry reminders', async () => {
    const { setNotificationHandler } = jest.requireMock('expo-notifications') as {
      setNotificationHandler: jest.Mock;
    };
    setNotificationHandler.mockClear();
    // The handler is installed once per module load, so load a fresh copy.
    await jest.isolateModulesAsync(async () => {
      const fresh = await import('@/features/receipt/utils/scheduleReminders');
      await fresh.ensureNotificationPermission();
    });
    const handler = setNotificationHandler.mock.calls[0]?.[0] as {
      handleNotification: (n: { request: { identifier: string } }) => Promise<{ shouldPlaySound: boolean }>;
    };

    const timer = await handler.handleNotification({ request: { identifier: 'cook-timer:abc:0:0:5000' } });
    const reminder = await handler.handleNotification({
      request: { identifier: pantryReminderIdentifier('Milk') },
    });

    expect(timer.shouldPlaySound).toBe(true);
    expect(reminder.shouldPlaySound).toBe(false);
  });
});
