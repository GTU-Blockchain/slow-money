import { appRuntimeConfig, type SupportedAssetSymbol } from '@/src/config'
import { MOCK_ADDED_THIS_MONTH_TRY, MOCK_JARS } from '@/src/mocks/jars'

/** Everything the home screen needs to draw one jar. */
export interface HomeJar {
  id: string
  name: string
  asset: SupportedAssetSymbol
  currentValueTry: number
  /** `null` when no goal is stored on this device. */
  goalTry: number | null
  delaySeconds: number
  /** Unix seconds at which the pending withdrawal unlocks, or `null` when none is pending. */
  unlocksAt: number | null
}

export type HomeJarsState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry?: () => void }
  | { status: 'ready'; jars: readonly HomeJar[]; addedThisMonthTry?: number }

const MOCK_STATE: HomeJarsState = {
  status: 'ready',
  addedThisMonthTry: MOCK_ADDED_THIS_MONTH_TRY,
  jars: MOCK_JARS.map((jar) => ({
    id: jar.id,
    name: jar.name,
    asset: jar.asset,
    currentValueTry: jar.currentValueTry,
    goalTry: jar.goalTry,
    delaySeconds: jar.delaySeconds,
    unlocksAt:
      jar.pendingWithdrawAmount > 0 && jar.withdrawRequestedAt !== null
        ? jar.withdrawRequestedAt + jar.delaySeconds
        : null,
  })),
}

const MOCK_EMPTY_STATE: HomeJarsState = { status: 'ready', jars: [] }

/**
 * Data source for the home screen.
 * TODO(docs/TODO.md): live mode = `fetchOwnerJars` + `getJarMetas` + CoinGecko TRY prices. Until then live mode
 * says so instead of passing mock jars off as real ones.
 */
export function useHomeJars({ mockEmpty = false }: { mockEmpty?: boolean } = {}): HomeJarsState {
  if (appRuntimeConfig.useMocks) return mockEmpty ? MOCK_EMPTY_STATE : MOCK_STATE
  return { status: 'error', message: "Your on-chain jars can't be listed here yet. Your savings are not affected." }
}
