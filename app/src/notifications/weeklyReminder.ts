import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { Platform } from 'react-native'
import { getReminderPermission } from '@/src/notifications/withdrawReminder'

/**
 * Opt-in weekly "add to your jar" nudge, one per jar. Like the withdrawal reminder it lives only on
 * the phone: the system repeats it every week, even with the app closed. Whether it is on is read
 * from the scheduled notification itself, so there is no separate setting to get out of sync.
 */

const CHANNEL_ID = 'weekly-savings'

/** Sunday evening, local time. expo-notifications counts weekdays from 1 = Sunday. */
export const WEEKLY_REMINDER_WEEKDAY = 1
export const WEEKLY_REMINDER_HOUR = 19
export const WEEKLY_REMINDER_LABEL = 'Sundays at 19:00'

export function getWeeklyReminderId(jarId: string): string {
  return `weekly-savings-${jarId}`
}

/** Where tapping the reminder takes the user: the jar, where Deposit is. */
export function getWeeklyReminderUrl(jarId: string): string {
  return `/jars/${jarId}`
}

export function getWeeklyReminderContent(jarName: string) {
  return {
    title: 'Weekly savings check-in',
    body: `A small deposit into ${jarName} keeps your goal moving. Skip it if this week is tight.`,
  }
}

export async function isWeeklyReminderOn(jarId: string): Promise<boolean> {
  const identifier = getWeeklyReminderId(jarId)
  const scheduled = await Notifications.getAllScheduledNotificationsAsync()
  return scheduled.some((request) => request.identifier === identifier)
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    importance: AndroidImportance.DEFAULT,
    name: 'Weekly savings',
    description: 'A weekly check-in for jars you turned it on for',
  })
}

/** Needs notification permission; returns false without scheduling anything if it isn't granted. */
export async function turnOnWeeklyReminder(jar: { id: string; name: string }): Promise<boolean> {
  if ((await getReminderPermission()) !== 'granted') return false
  const identifier = getWeeklyReminderId(jar.id)
  // Replace rather than stack, e.g. after the jar was renamed.
  await Notifications.cancelScheduledNotificationAsync(identifier)
  await ensureChannel()
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: {
      ...getWeeklyReminderContent(jar.name),
      data: { url: getWeeklyReminderUrl(jar.id) },
    },
    trigger: {
      channelId: CHANNEL_ID,
      hour: WEEKLY_REMINDER_HOUR,
      minute: 0,
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: WEEKLY_REMINDER_WEEKDAY,
    },
  })
  return true
}

export async function turnOffWeeklyReminder(jarId: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(getWeeklyReminderId(jarId))
}
