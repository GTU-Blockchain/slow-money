import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { Platform } from 'react-native'

/**
 * Local "Still want it?" reminders for withdrawals. Everything runs on the phone: the reminder is
 * scheduled with the system when a withdrawal is requested, so it arrives even if the app is closed,
 * and no server ever learns about the jar.
 */

const CHANNEL_ID = 'withdrawals'

export type ReminderPermission = 'granted' | 'denied' | 'undetermined'

export interface ReminderJar {
  id: string
  name: string
  /** Unix seconds when the wait is over. */
  unlockAt: number
  /** e.g. "3-day wait" */
  waitLabel: string
}

// Show the reminder as a banner even when the app happens to be open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

export function getReminderId(jarId: string): string {
  return `withdraw-ready-${jarId}`
}

/** Where tapping the reminder takes the user. */
export function getReminderUrl(jarId: string): string {
  return `/jars/${jarId}/withdraw`
}

export function getReminderContent(jar: Pick<ReminderJar, 'name' | 'waitLabel'>) {
  return {
    title: 'Still want it?',
    body: `Your ${jar.waitLabel} for ${jar.name} is over. You can withdraw now or keep saving.`,
  }
}

export async function getReminderPermission(): Promise<ReminderPermission> {
  const { canAskAgain, status } = await Notifications.getPermissionsAsync()
  if (status === 'granted') return 'granted'
  // Android reports a permission it has never asked for as "denied" that can still be asked.
  return canAskAgain === false ? 'denied' : 'undetermined'
}

/** Asks once; Android won't show the prompt again after the user says no. */
export async function askReminderPermission(): Promise<ReminderPermission> {
  const current = await getReminderPermission()
  if (current !== 'undetermined') return current
  const { status } = await Notifications.requestPermissionsAsync()
  return status === 'granted' ? 'granted' : 'denied'
}

async function ensureChannel() {
  if (Platform.OS !== 'android') return
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    importance: AndroidImportance.HIGH,
    name: 'Withdrawals',
    description: 'Tells you when a withdrawal wait is over',
  })
}

/**
 * Makes sure one reminder is waiting for this jar's unlock time. Safe to call on every render of a
 * jar: an existing reminder for the same time is left alone, one for another time is replaced.
 */
export async function scheduleWithdrawReminder(jar: ReminderJar, nowMs = Date.now()): Promise<void> {
  const identifier = getReminderId(jar.id)
  if (jar.unlockAt * 1000 <= nowMs) return
  if ((await getReminderPermission()) !== 'granted') return

  const scheduled = await Notifications.getAllScheduledNotificationsAsync()
  const existing = scheduled.find((request) => request.identifier === identifier)
  if (existing?.content.data?.unlockAt === jar.unlockAt) return
  if (existing) await Notifications.cancelScheduledNotificationAsync(identifier)

  await ensureChannel()
  await Notifications.scheduleNotificationAsync({
    identifier,
    content: {
      ...getReminderContent(jar),
      data: { unlockAt: jar.unlockAt, url: getReminderUrl(jar.id) },
    },
    trigger: {
      channelId: CHANNEL_ID,
      date: new Date(jar.unlockAt * 1000),
      type: Notifications.SchedulableTriggerInputTypes.DATE,
    },
  })
}

/** After a cancel or a withdrawal, so no stale reminder fires. */
export async function cancelWithdrawReminder(jarId: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(getReminderId(jarId))
}
