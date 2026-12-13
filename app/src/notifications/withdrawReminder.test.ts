import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  askReminderPermission,
  cancelWithdrawReminder,
  scheduleWithdrawReminder,
} from '@/src/notifications/withdrawReminder'

const notify = vi.hoisted(() => ({
  cancelScheduledNotificationAsync: vi.fn(),
  getAllScheduledNotificationsAsync: vi.fn(),
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
}))

vi.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  ...notify,
  setNotificationHandler: vi.fn(),
}))

const JAR = { id: 'jar-1', name: 'Laptop', unlockAt: 2_000_000_000, waitLabel: '3-day wait' }
const BEFORE_UNLOCK = (JAR.unlockAt - 60) * 1000

describe('withdraw reminders', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    notify.getPermissionsAsync.mockResolvedValue({ status: 'granted' })
    notify.getAllScheduledNotificationsAsync.mockResolvedValue([])
  })

  it('schedules one reminder at the unlock time, on its own channel', async () => {
    await scheduleWithdrawReminder(JAR, BEFORE_UNLOCK)
    expect(notify.setNotificationChannelAsync).toHaveBeenCalledWith('withdrawals', expect.anything())
    expect(notify.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: 'withdraw-ready-jar-1',
      content: {
        title: 'Still want it?',
        body: 'Your 3-day wait for Laptop is over. You can withdraw now or keep saving.',
        data: { unlockAt: JAR.unlockAt, url: '/jars/jar-1/withdraw' },
      },
      trigger: { channelId: 'withdrawals', date: new Date(JAR.unlockAt * 1000), type: 'date' },
    })
  })

  it('leaves an identical reminder alone', async () => {
    notify.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'withdraw-ready-jar-1', content: { data: { unlockAt: JAR.unlockAt } } },
    ])
    await scheduleWithdrawReminder(JAR, BEFORE_UNLOCK)
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
    expect(notify.cancelScheduledNotificationAsync).not.toHaveBeenCalled()
  })

  it('replaces a reminder for an older request', async () => {
    notify.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'withdraw-ready-jar-1', content: { data: { unlockAt: JAR.unlockAt - 500 } } },
    ])
    await scheduleWithdrawReminder(JAR, BEFORE_UNLOCK)
    expect(notify.cancelScheduledNotificationAsync).toHaveBeenCalledWith('withdraw-ready-jar-1')
    expect(notify.scheduleNotificationAsync).toHaveBeenCalledTimes(1)
  })

  it('does nothing once the wait is already over', async () => {
    await scheduleWithdrawReminder(JAR, JAR.unlockAt * 1000)
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('does nothing without permission', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ status: 'denied' })
    await scheduleWithdrawReminder(JAR, BEFORE_UNLOCK)
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('cancels by jar', async () => {
    await cancelWithdrawReminder('jar-1')
    expect(notify.cancelScheduledNotificationAsync).toHaveBeenCalledWith('withdraw-ready-jar-1')
  })

  it('asks when Android has never asked, even though it reports "denied"', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ canAskAgain: true, status: 'denied' })
    notify.requestPermissionsAsync.mockResolvedValue({ status: 'granted' })
    expect(await askReminderPermission()).toBe('granted')
    expect(notify.requestPermissionsAsync).toHaveBeenCalledTimes(1)
  })

  it('asks for permission only once', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ canAskAgain: true, status: 'undetermined' })
    notify.requestPermissionsAsync.mockResolvedValue({ status: 'denied' })
    expect(await askReminderPermission()).toBe('denied')

    notify.getPermissionsAsync.mockResolvedValue({ canAskAgain: false, status: 'denied' })
    expect(await askReminderPermission()).toBe('denied')
    expect(notify.requestPermissionsAsync).toHaveBeenCalledTimes(1)
  })
})
