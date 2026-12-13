import { useEffect, useState } from 'react'
import { appRuntimeConfig } from '@/src/config'
import type { JarDetail } from '@/src/jar/useJarDetail'
import {
  cancelWithdrawReminder,
  getReminderPermission,
  type ReminderPermission,
  scheduleWithdrawReminder,
} from '@/src/notifications/withdrawReminder'
import { formatWait } from '@/src/utils/format'

/**
 * Keeps this jar's reminder in step with the chain: a pending withdrawal has one reminder at its
 * unlock time, and a cancelled or finished one has none. Mock jars never schedule anything.
 */
export function useWithdrawReminder(jar: Pick<JarDetail, 'delaySeconds' | 'id' | 'name' | 'withdrawRequestedAt'>) {
  const { delaySeconds, id, name, withdrawRequestedAt } = jar
  useEffect(() => {
    if (appRuntimeConfig.useMocks) return
    const work =
      withdrawRequestedAt === null
        ? cancelWithdrawReminder(id)
        : scheduleWithdrawReminder({
            id,
            name,
            unlockAt: withdrawRequestedAt + delaySeconds,
            waitLabel: formatWait(delaySeconds),
          })
    // A reminder is a nice-to-have; failing to set one must never break the screen.
    work.catch(() => undefined)
  }, [delaySeconds, id, name, withdrawRequestedAt])
}

/** `null` until known. */
export function useReminderPermission(): [ReminderPermission | null, (value: ReminderPermission) => void] {
  const [permission, setPermission] = useState<ReminderPermission | null>(null)
  useEffect(() => {
    let isMounted = true
    getReminderPermission()
      .then((value) => isMounted && setPermission(value))
      .catch(() => undefined)
    return () => {
      isMounted = false
    }
  }, [])
  return [permission, setPermission]
}
