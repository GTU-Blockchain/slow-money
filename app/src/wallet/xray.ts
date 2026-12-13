import { CLUSTER_MINTS } from '@/src/config'
import type { CgWalletHolding, CgWalletResponse } from '@/src/services/contract'

export type XRayBucketKey = 'stable' | 'major' | 'speculative'

export interface XRay {
  totalUsd: number
  /** Always stable, major, speculative. Percentages add up to 100. */
  buckets: { key: XRayBucketKey; usd: number; pct: number }[]
  /** Holdings CoinGecko has no price for; they are not part of the total. */
  unpricedCount: number
}

// Tokens are matched by CoinGecko id or verified mint, never by symbol: anyone can name a token "ETH".
const STABLE_AND_GOLD_IDS = new Set([
  'usd-coin',
  'tether',
  'paypal-usd',
  'usds',
  'usd1-wlfi',
  'pax-gold',
  'tether-gold',
  'tether-gold-tokens',
])
const STABLE_AND_GOLD_MINTS = new Set(Object.values(CLUSTER_MINTS['mainnet-beta']).filter(Boolean))
const MAJOR_IDS = new Set([
  'solana',
  'wrapped-solana',
  'jito-staked-sol',
  'msol',
  'jupiter-staked-sol',
  'binance-staked-sol',
  'jupiter-exchange-solana',
  'bitcoin',
  'wrapped-bitcoin',
  'coinbase-wrapped-btc',
  'ethereum',
])

function classify({ coingeckoCoinId, tokenAddress, tokenType }: CgWalletHolding): XRayBucketKey {
  const id = coingeckoCoinId ?? ''
  if (STABLE_AND_GOLD_MINTS.has(tokenAddress) || STABLE_AND_GOLD_IDS.has(id)) return 'stable'
  if (tokenType === 'native' || MAJOR_IDS.has(id)) return 'major'
  return 'speculative'
}

/** Whole percentages by largest remainder, so that they add up to 100. */
function toPercentages(values: number[], total: number): number[] {
  const exact = values.map((value) => (value / total) * 100)
  const result = exact.map(Math.floor)
  const missing = 100 - result.reduce((sum, value) => sum + value, 0)
  const byRemainder = exact.map((value, i) => ({ i, rest: value - result[i] })).sort((a, b) => b.rest - a.rest)
  for (const { i } of byRemainder.slice(0, missing)) result[i] += 1
  return result
}

/** `null` when the wallet has nothing with a price. */
export function getXRay({ holdings, totalValueUsd }: CgWalletResponse): XRay | null {
  const sums = { stable: 0, major: 0, speculative: 0 }
  let unpricedCount = 0
  for (const holding of holdings) {
    if (holding.valueUsd === null) unpricedCount += 1
    else sums[classify(holding)] += holding.valueUsd
  }
  // Holdings come largest first. Whatever a long wallet has beyond the fetched page is small change.
  const fetched = sums.stable + sums.major + sums.speculative
  const totalUsd = Math.max(totalValueUsd, fetched)
  if (!(totalUsd > 0)) return null
  sums.speculative += totalUsd - fetched

  const keys = ['stable', 'major', 'speculative'] as const
  const percentages = toPercentages(
    keys.map((key) => sums[key]),
    totalUsd,
  )
  return { totalUsd, unpricedCount, buckets: keys.map((key, i) => ({ key, usd: sums[key], pct: percentages[i] })) }
}
