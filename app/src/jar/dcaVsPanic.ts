import type { OhlcCandle } from '@/src/services/contract'
import { formatTry } from '@/src/utils/format'

const DAY_MS = 86_400_000
const WEEK_MS = 7 * DAY_MS

/** Default total TRY amount used when the jar has no TRY goal set. */
export const DEFAULT_DCA_TOTAL_TRY = 10_000

export interface DcaVsPanicResult {
  /** Total TRY allocated in both scenarios. */
  totalTry: number
  /** End value in TRY after equal weekly buys held to the last candle close. */
  steadyEndTry: number
  /** End value in TRY after entering at the first close and selling at the worst drawdown (or lowest later close). */
  panicEndTry: number
  /** `steadyEndTry - panicEndTry` (positive when steady saving ended higher). */
  differenceTry: number
  /** Number of 7-day buy steps used in the steady scenario. */
  weeklySteps: number
  /** Whole-day span between the first and last candle timestamps. */
  spanDays: number
}

/** Uses the jar's TRY goal when set and positive; otherwise defaults to ₺10.000. */
export function resolveDcaTotalTry(goalTry: number | null): number {
  return goalTry !== null && Number.isFinite(goalTry) && goalTry > 0 ? goalTry : DEFAULT_DCA_TOTAL_TRY
}

function nearestCandleClose(sorted: readonly OhlcCandle[], targetMs: number): number {
  let bestClose = sorted[0][4]
  let bestDistance = Math.abs(sorted[0][0] - targetMs)
  for (let i = 1; i < sorted.length; i++) {
    const distance = Math.abs(sorted[i][0] - targetMs)
    if (distance < bestDistance) {
      bestDistance = distance
      bestClose = sorted[i][4]
    }
  }
  return bestClose
}

/**
 * Compares two historical scenarios using the same total TRY (`totalTry`) over an OHLC candle series
 * (using each candle's close price, `candle[4]`):
 *
 * 1. **Steady saving (weekly DCA):**
 *    - Sorts valid candles (`close > 0`, finite timestamp and close) ascending by timestamp without mutating input.
 *    - Steps forward from the first candle's timestamp in 7-day (`604_800_000 ms`) increments while `t <= lastTimestamp`.
 *    - At each step, buys with an equal share (`totalTry / weeklySteps`) at the close of the candle nearest `t`
 *      (ties break toward the earlier candle).
 *    - Values all accumulated units at the last candle's close.
 *
 * 2. **Panic:**
 *    - Invests all of `totalTry` at the first candle's close.
 *    - Scans each subsequent candle `i >= 1` while tracking the highest close seen before `i` (`peakClose`).
 *    - Finds the candle with the largest relative drawdown `(peakClose - close) / peakClose` (ties break toward the
 *      lower close, then earlier candle), sells the entire position at that close, and holds that TRY amount to the end.
 *    - If the series never drops (`close >= peakClose` for every later candle, e.g. flat or monotonically rising),
 *      sells at the lowest close among all later candles (`i >= 1`).
 *
 * Returns `null` when `totalTry` is not positive/finite or fewer than 2 valid candles are available.
 */
export function computeDcaVsPanic(candles: readonly OhlcCandle[], totalTry: number): DcaVsPanicResult | null {
  if (!Number.isFinite(totalTry) || totalTry <= 0) return null

  const valid = candles.filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[4]) && c[4] > 0)
  if (valid.length < 2) return null

  const sorted = [...valid].sort((a, b) => a[0] - b[0])
  const firstTime = sorted[0][0]
  const lastTime = sorted[sorted.length - 1][0]
  const firstClose = sorted[0][4]
  const lastClose = sorted[sorted.length - 1][4]

  // 1. Steady saving: equal weekly amounts at the nearest candle close.
  const buyCloses: number[] = []
  for (let t = firstTime; t <= lastTime; t += WEEK_MS) {
    buyCloses.push(nearestCandleClose(sorted, t))
  }
  const perStepTry = totalTry / buyCloses.length
  let steadyUnits = 0
  for (const close of buyCloses) {
    steadyUnits += perStepTry / close
  }
  const steadyEndTry = steadyUnits * lastClose

  // 2. Panic: lump sum at first close, sold at the worst point of the biggest drawdown.
  let peakClose = firstClose
  let maxDrawdown = 0
  let panicSellClose = sorted[1][4]
  let lowestLaterClose = sorted[1][4]

  for (let i = 1; i < sorted.length; i++) {
    const close = sorted[i][4]
    if (close < lowestLaterClose) {
      lowestLaterClose = close
    }
    if (close > peakClose) {
      peakClose = close
    } else if (close < peakClose) {
      const drawdown = (peakClose - close) / peakClose
      if (drawdown > maxDrawdown || (drawdown === maxDrawdown && close < panicSellClose)) {
        maxDrawdown = drawdown
        panicSellClose = close
      }
    }
  }

  const exitClose = maxDrawdown > 0 ? panicSellClose : lowestLaterClose
  const panicEndTry = (totalTry / firstClose) * exitClose

  return {
    totalTry,
    steadyEndTry,
    panicEndTry,
    differenceTry: steadyEndTry - panicEndTry,
    weeklySteps: buyCloses.length,
    spanDays: Math.round((lastTime - firstTime) / DAY_MS),
  }
}

/**
 * Formats a plain-text share message describing past prices without advice or wallet/jar addresses.
 */
export function formatDcaShareMessage({
  assetLabel,
  days,
  result,
}: {
  assetLabel: string
  days: number
  result: DcaVsPanicResult
}): string {
  const steady = Math.round(result.steadyEndTry)
  const panic = Math.round(result.panicEndTry)
  const diff = steady - panic
  const diffText = diff === 0 ? 'Same end value' : `${diff > 0 ? '+' : ''}${formatTry(diff)} difference`

  return [
    `Slow Money — ${assetLabel}, last ${days} days (${formatTry(result.totalTry)} total)`,
    `Steady saving: ${formatTry(steady)}`,
    `Panic sell: ${formatTry(panic)}`,
    `${diffText}. Past prices, not a prediction.`,
    'Data provided by CoinGecko. Not financial advice.',
  ].join('\n')
}
