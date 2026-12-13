import type { JarActivity } from '@/src/solana/slowMoneyClient'
import { formatRawAmount } from '@/src/solana/slowMoneyProgram'

const DAY = 86_400

/** `[milliseconds, lira per token]`, oldest first. */
export type PriceHistory = readonly (readonly [number, number])[]

export interface Counterfactual {
  /** `since`: against what was put in. `month`: the same amount 30 days ago. */
  kind: 'since' | 'month'
  /** Unix seconds of the first deposit still in the jar, or of the first price point. */
  since: number
  /** Lira. */
  then: number
  today: number
  series: number[]
}

export function priceAt(history: PriceHistory, unixSeconds: number): number | null {
  let price = history[0]?.[1] ?? null
  for (const [ms, value] of history) {
    if (ms > unixSeconds * 1000) break
    price = value
  }
  return price
}

/** When the oldest money still in the jar went in, or `null` when the history doesn't explain the balance. */
export function getHoldingStart(activity: readonly JarActivity[], balanceRaw: bigint): number | null {
  let held = 0n
  let start: number | null = null
  for (const entry of [...activity].sort((a, b) => a.at - b.at)) {
    if (entry.kind === 'deposit') {
      if (held === 0n) start = entry.at
      held += entry.amountRaw
    } else {
      held -= entry.amountRaw
    }
  }
  return held === balanceRaw && held > 0n ? start : null
}

interface CounterfactualInput {
  activity: readonly JarActivity[]
  balanceRaw: bigint
  decimals: number
  history: PriceHistory
  priceNow: number
  now: number
}

export function getCounterfactual({
  activity,
  balanceRaw,
  decimals,
  history,
  priceNow,
  now,
}: CounterfactualInput): Counterfactual | null {
  if (history.length === 0 || balanceRaw <= 0n) return null
  const tokens = (raw: bigint) => Number(formatRawAmount(raw, decimals))
  const today = tokens(balanceRaw) * priceNow
  const start = getHoldingStart(activity, balanceRaw)

  // Money that went in today has had no time to move, so look at the same amount a month back instead.
  if (start === null || now - start < DAY) {
    const [ms, price] = history[0]
    return {
      kind: 'month',
      since: Math.floor(ms / 1000),
      then: tokens(balanceRaw) * price,
      today,
      series: history.map(([, value]) => value),
    }
  }

  // Average cost: a withdrawal takes the same share of the cost as of the tokens.
  let held = 0n
  let cost = 0
  for (const entry of [...activity].sort((a, b) => a.at - b.at)) {
    if (entry.kind === 'deposit') {
      held += entry.amountRaw
      cost += tokens(entry.amountRaw) * priceAt(history, entry.at)!
    } else {
      cost -= cost * (Number(entry.amountRaw) / Number(held))
      held -= entry.amountRaw
    }
  }
  const series = history.filter(([ms]) => ms > start * 1000).map(([, value]) => value)
  const firstPrice = priceAt(history, start)!
  return { kind: 'since', since: start, then: cost, today, series: [firstPrice, ...series] }
}
