import { Platform } from 'react-native';

import { ensureNotificationPermission } from '@/features/receipt/utils/scheduleReminders';
import { bg } from '@/shared/i18n/strings';
import { isExpoGo } from '@/shared/platform/expoRuntime';

const CHANNEL_ID = 'cook-timers';

/**
 * Best-effort: false when notifications are unavailable (Expo Go, denied, or a failed call).
 * The in-app countdown keeps working either way.
 */
export async function scheduleCookTimerNotification(input: {
  identifier: string;
  endsAt: number;
  title: string;
  body: string;
}): Promise<boolean> {
  if (isExpoGo()) return false;
  try {
    const Notifications = await import('expo-notifications');
    // Android 13+ shows the permission prompt only once the app has a channel, so create it first.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: bg.cookMode.notifyChannel,
        // A finished timer is time-sensitive: HIGH makes Android play the sound and show a heads-up.
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    // Also installs the shared foreground handler.
    if (!(await ensureNotificationPermission())) return false;
    await Notifications.scheduleNotificationAsync({
      identifier: input.identifier,
      content: { title: input.title, body: input.body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(input.endsAt),
        channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
      },
    });
    return true;
  } catch (error) {
    if (__DEV__) console.warn('[cook-mode] Timer notification failed', error);
    return false;
  }
}

/** Best-effort: leaving cook mode must never fail because a cancel did. */
export async function cancelCookTimerNotification(identifier: string): Promise<void> {
  if (isExpoGo()) return;
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.cancelScheduledNotificationAsync(identifier);
  } catch (error) {
    if (__DEV__) console.warn('[cook-mode] Timer cancel failed', error);
  }
}
