import { Platform } from 'react-native';

import { COOK_TIMER_NOTIFICATION_PREFIX } from '@/features/cookMode/utils/cookTimers';
import { pantryNameKey, type PantryItem } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { isExpoGo } from '@/shared/platform/expoRuntime';

type NotificationsModule = typeof import('expo-notifications');

let notifications: NotificationsModule | null = null;
let handlerReady = false;
let warnedExpoGo = false;

async function getNotifications(): Promise<NotificationsModule | null> {
  if (isExpoGo()) {
    if (!warnedExpoGo) {
      warnedExpoGo = true;
      if (__DEV__) {
        console.info(
          '[notifications] Skipping expo-notifications in Expo Go (push unsupported on Android SDK 53+). Use a development build for reminders.',
        );
      }
    }
    return null;
  }

  if (!notifications) {
    notifications = await import('expo-notifications');
  }

  if (!handlerReady) {
    handlerReady = true;
    notifications.setNotificationHandler({
      handleNotification: async (notification) => ({
        shouldShowBanner: true,
        shouldShowList: true,
        // A cook-mode timer is an alarm, so it rings even while the app is open.
        shouldPlaySound: notification.request.identifier.startsWith(COOK_TIMER_NOTIFICATION_PREFIX),
        shouldSetBadge: false,
      }),
    });
  }

  return notifications;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  const Notifications = await getNotifications();
  if (!Notifications) return false;

  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;

    const requested = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    return Boolean(requested.granted);
  } catch (error) {
    if (__DEV__) {
      console.warn('[notifications] Permission request failed', error);
    }
    return false;
  }
}

function buildNotificationCopy(item: PantryItem): { title: string; body: string } | null {
  if (!item.reminderAt || !item.reminderType || item.reminderType === 'none') return null;

  if (item.reminderType === 'use_soon') {
    const daysLeft =
      item.estimatedExpiresAt != null
        ? Math.max(
            0,
            Math.ceil(
              (new Date(item.estimatedExpiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
            ),
          )
        : null;
    const body =
      daysLeft != null
        ? bg.receipt.notifyUseSoonBody.replace('{name}', item.name).replace('{days}', String(daysLeft))
        : bg.receipt.notifyUseSoonBodyGeneric.replace('{name}', item.name);
    return { title: bg.receipt.notifyUseSoonTitle, body };
  }

  return {
    title: bg.receipt.notifyForgottenTitle,
    body: bg.receipt.notifyForgottenBody.replace('{name}', item.name),
  };
}

/**
 * One reminder per product. Pantry rows are unique by name key, and the row id changes
 * when a local row syncs to the cloud, so the name key is the stable handle.
 */
export function pantryReminderIdentifier(name: string): string {
  return `pantry-reminder:${pantryNameKey(name)}`;
}

/** Best-effort: a failed cancel must never block removing or consuming an item. */
export async function cancelPantryReminder(name: string): Promise<void> {
  try {
    const Notifications = await getNotifications();
    if (!Notifications) return;
    await Notifications.cancelScheduledNotificationAsync(pantryReminderIdentifier(name));
  } catch (error) {
    if (__DEV__) {
      console.warn('[notifications] Cancel failed', error);
    }
  }
}

/**
 * Schedule local notifications for pantry items that have reminder_at.
 * Each item has a stable identifier: an earlier reminder is cancelled first, and an item
 * without a future reminder loses its old one. Best-effort — failures do not block pantry save.
 * No-op in Expo Go (Android push removed from Expo Go in SDK 53+).
 */
export async function schedulePantryReminders(items: PantryItem[]): Promise<number> {
  const Notifications = await getNotifications();
  if (!Notifications) return 0;

  const permitted = await ensureNotificationPermission();
  if (!permitted) return 0;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('pantry-reminders', {
        name: 'Pantry reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
  } catch (error) {
    if (__DEV__) {
      console.warn('[notifications] Channel setup failed', error);
    }
    return 0;
  }

  let scheduled = 0;
  const now = Date.now();

  for (const item of items) {
    await cancelPantryReminder(item.name);

    if (!item.reminderAt) continue;
    const when = new Date(item.reminderAt).getTime();
    if (Number.isNaN(when) || when <= now + 60_000) continue;

    const copy = buildNotificationCopy(item);
    if (!copy) continue;

    try {
      await Notifications.scheduleNotificationAsync({
        identifier: pantryReminderIdentifier(item.name),
        content: {
          title: copy.title,
          body: copy.body,
          data: { pantryItemId: item.id, reminderType: item.reminderType },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(when),
          channelId: Platform.OS === 'android' ? 'pantry-reminders' : undefined,
        },
      });
      scheduled += 1;
    } catch {
      // Ignore per-item schedule failures.
    }
  }

  return scheduled;
}
