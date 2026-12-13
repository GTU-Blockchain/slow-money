import type { SupportedAssetSymbol } from '@/src/config'

export interface MockJar {
  id: string
  name: string
  asset: SupportedAssetSymbol
  goalTry: number
  currentValueTry: number
  delaySeconds: number
  pendingWithdrawAmount: number
  withdrawRequestedAt: number | null
}

/** Requested 10 hours ago, so the 3-day jar below always has 2d 14h left when the app starts. */
const MOCK_WITHDRAW_REQUESTED_AT = Math.floor(Date.now() / 1000) - 10 * 3_600

/** Every mock jar was created 40 days before the app starts. */
export const MOCK_JAR_CREATED_AT = Math.floor(Date.now() / 1000) - 40 * 86_400

/** What the pretend wallet holds of each asset. */
export const MOCK_WALLET_BALANCE = { USDC: 420, XAUt0: 1, PAXG: 1 } as const

export const MOCK_WALLET_LAMPORTS = 1_420_000_000n

export const MOCK_ADDED_THIS_MONTH_TRY = 4_210

/**
 * Placeholder jars for UI iteration when EXPO_PUBLIC_USE_MOCKS=true (same values as design/v4).
 * Mock data never feeds live on-chain transactions.
 */
export const MOCK_JARS: readonly MockJar[] = [
  {
    id: 'jar-1',
    name: 'Emergency fund',
    asset: 'USDC',
    goalTry: 50_000,
    currentValueTry: 41_580,
    delaySeconds: 604_800, // 7 days
    pendingWithdrawAmount: 0,
    withdrawRequestedAt: null,
  },
  {
    id: 'jar-2',
    name: 'Laptop',
    asset: 'XAUt0',
    goalTry: 40_000,
    currentValueTry: 25_600,
    delaySeconds: 259_200, // 3 days
    pendingWithdrawAmount: 5_000,
    withdrawRequestedAt: MOCK_WITHDRAW_REQUESTED_AT,
  },
  {
    id: 'jar-3',
    name: 'Summer trip',
    asset: 'PAXG',
    goalTry: 40_000,
    currentValueTry: 11_240,
    delaySeconds: 86_400, // 24 hours
    pendingWithdrawAmount: 0,
    withdrawRequestedAt: null,
  },
] as const

export function findMockJar(id: string | undefined): MockJar | undefined {
  if (!id) return undefined
  return MOCK_JARS.find((jar) => jar.id === id)
}
