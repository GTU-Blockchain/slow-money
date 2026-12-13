import { useEffect, useState } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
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
 * unlock time, and a cancelled or finished one has none. Only the connected wallet's own jars get
 * reminders: opening someone else's jar never schedules or removes anything. Mock jars never do.
 */
export function useWithdrawReminder(
  jar: Pick<JarDetail, 'delaySeconds' | 'id' | 'name' | 'owner' | 'withdrawRequestedAt'>,
) {
  const { account } = useSeekerWallet()
  const { delaySeconds, id, name, withdrawRequestedAt } = jar
  const isOwnJar = Boolean(account && jar.owner && jar.owner === account.address)
  useEffect(() => {
    if (appRuntimeConfig.useMocks || !isOwnJar) return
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
  }, [delaySeconds, id, isOwnJar, name, withdrawRequestedAt])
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
