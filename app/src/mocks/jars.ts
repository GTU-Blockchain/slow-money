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

/**
 * Placeholder jars for UI skeleton iteration when EXPO_PUBLIC_USE_MOCKS=true.
 * Mock data never feeds live on-chain transactions.
 */
export const MOCK_JARS: readonly MockJar[] = [
  {
    id: 'jar-1',
    name: 'Laptop',
    asset: 'XAUt0',
    goalTry: 40_000,
    currentValueTry: 14_500,
    delaySeconds: 259_200, // 3 days
    pendingWithdrawAmount: 0,
    withdrawRequestedAt: null,
  },
  {
    id: 'jar-2',
    name: 'Emergency Reserve',
    asset: 'USDC',
    goalTry: 25_000,
    currentValueTry: 18_750,
    delaySeconds: 604_800, // 7 days
    pendingWithdrawAmount: 5_000,
    withdrawRequestedAt: 1_733_900_000,
  },
] as const

export function findMockJar(id: string | undefined): MockJar | undefined {
  if (!id) return undefined
  return MOCK_JARS.find((jar) => jar.id === id)
}
