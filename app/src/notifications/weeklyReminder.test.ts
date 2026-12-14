import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isWeeklyReminderOn, turnOffWeeklyReminder, turnOnWeeklyReminder } from '@/src/notifications/weeklyReminder'

const notify = vi.hoisted(() => ({
  cancelScheduledNotificationAsync: vi.fn(),
  getAllScheduledNotificationsAsync: vi.fn(),
  getPermissionsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
}))

vi.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date', WEEKLY: 'weekly' },
  ...notify,
  setNotificationHandler: vi.fn(),
}))

const JAR = { id: 'jar-1', name: 'Laptop' }

describe('weekly savings reminder', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    notify.getPermissionsAsync.mockResolvedValue({ status: 'granted' })
    notify.getAllScheduledNotificationsAsync.mockResolvedValue([])
  })

  it('repeats every Sunday at 19:00 on its own channel and opens the jar', async () => {
    expect(await turnOnWeeklyReminder(JAR)).toBe(true)
    expect(notify.setNotificationChannelAsync).toHaveBeenCalledWith('weekly-savings', expect.anything())
    expect(notify.cancelScheduledNotificationAsync).toHaveBeenCalledWith('weekly-savings-jar-1')
    expect(notify.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: 'weekly-savings-jar-1',
      content: {
        title: 'Weekly savings check-in',
        body: 'A small deposit into Laptop keeps your goal moving. Skip it if this week is tight.',
        data: { url: '/jars/jar-1' },
      },
      trigger: { channelId: 'weekly-savings', hour: 19, minute: 0, type: 'weekly', weekday: 1 },
    })
  })

  it('schedules nothing without notification permission', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: false })
    expect(await turnOnWeeklyReminder(JAR)).toBe(false)
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('reads whether it is on from the scheduled notifications', async () => {
    expect(await isWeeklyReminderOn('jar-1')).toBe(false)
    notify.getAllScheduledNotificationsAsync.mockResolvedValue([{ identifier: 'weekly-savings-jar-1' }])
    expect(await isWeeklyReminderOn('jar-1')).toBe(true)
    expect(await isWeeklyReminderOn('jar-2')).toBe(false)
  })

  it('turns off by cancelling only this jar', async () => {
    await turnOffWeeklyReminder('jar-1')
    expect(notify.cancelScheduledNotificationAsync).toHaveBeenCalledWith('weekly-savings-jar-1')
  })
})
