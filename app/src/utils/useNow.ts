import { useCallback, useSyncExternalStore } from 'react'

const read = () => Math.floor(Date.now() / 1000)

/** The current unix time in seconds, re-rendering every `intervalMs` while `active`. */
export function useNow(active: boolean, intervalMs: number): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!active) return () => {}
      const timer = setInterval(onChange, intervalMs)
      return () => clearInterval(timer)
    },
    [active, intervalMs],
  )
  return useSyncExternalStore(subscribe, read)
}
