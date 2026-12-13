import { describe, expect, it } from 'vitest'
import {
  computeDcaVsPanic,
  DEFAULT_DCA_TOTAL_TRY,
  formatDcaShareMessage,
  resolveDcaTotalTry,
} from '@/src/jar/dcaVsPanic'
import type { OhlcCandle } from '@/src/services/contract'

const DAY_MS = 86_400_000
const START_MS = 1_730_000_000_000

function candle(dayOffset: number, close: number): OhlcCandle {
  return [START_MS + dayOffset * DAY_MS, close, close * 1.01, close * 0.99, close]
}

describe('resolveDcaTotalTry', () => {
  it('uses the jar goal when set and positive', () => {
    expect(resolveDcaTotalTry(50_000)).toBe(50_000)
  })

  it.each([null, 0, -500, Number.NaN, Number.POSITIVE_INFINITY])('falls back to ₺10.000 for %s', (goalTry) => {
    expect(resolveDcaTotalTry(goalTry)).toBe(DEFAULT_DCA_TOTAL_TRY)
  })
})

describe('computeDcaVsPanic', () => {
  it('returns null for empty input, a single candle, or non-positive totals', () => {
    expect(computeDcaVsPanic([], 10_000)).toBeNull()
    expect(computeDcaVsPanic([candle(0, 100)], 10_000)).toBeNull()
    expect(computeDcaVsPanic([candle(0, 100), candle(7, 110)], 0)).toBeNull()
    expect(computeDcaVsPanic([candle(0, 100), candle(7, 110)], -100)).toBeNull()
  })

  it('returns equal values and zero difference on a flat series', () => {
    const series = [candle(0, 50), candle(7, 50), candle(14, 50), candle(21, 50)]
    const result = computeDcaVsPanic(series, 10_000)

    expect(result).not.toBeNull()
    expect(result!.steadyEndTry).toBeCloseTo(10_000, 6)
    expect(result!.panicEndTry).toBeCloseTo(10_000, 6)
    expect(result!.differenceTry).toBeCloseTo(0, 6)
    expect(result!.weeklySteps).toBe(4)
    expect(result!.spanDays).toBe(21)
  })

  it('sells at the worst point of the biggest drawdown for panic and averages across weekly steps for steady', () => {
    // Day 0: 100, Day 7: 120 (peak), Day 14: 60 (50% drawdown from 120), Day 21: 120 (recovery)
    const series = [candle(0, 100), candle(7, 120), candle(14, 60), candle(21, 120)]
    const result = computeDcaVsPanic(series, 10_000)!

    // Steady: 4 equal buys of 2.500 at 100, 120, 60, 120 -> units = 25 + 20.8333... + 41.6666... + 20.8333... = 108.3333...
    // Value at last close (120) = 13.000
    expect(result.steadyEndTry).toBeCloseTo(13_000, 6)
    // Panic: all 10.000 in at 100 (100 units), sold at 60 -> 6.000 kept to the end
    expect(result.panicEndTry).toBeCloseTo(6_000, 6)
    expect(result.differenceTry).toBeCloseTo(7_000, 6)
    expect(result.weeklySteps).toBe(4)
  })

  it('picks the largest percentage drawdown when there are multiple drawdowns', () => {
    // Drawdown 1: 120 -> 108 (10%); Drawdown 2: 200 -> 140 (30%)
    const series = [candle(0, 100), candle(4, 120), candle(8, 108), candle(12, 200), candle(16, 140), candle(20, 180)]
    const result = computeDcaVsPanic(series, 10_000)!

    // All 10.000 in at 100 (100 units), sold at 140 -> 14.000
    expect(result.panicEndTry).toBeCloseTo(14_000, 6)
  })

  it('uses the lowest later close for panic when the series only rises', () => {
    // Never drops: lowest close after day 0 is day 7 (110)
    const series = [candle(0, 100), candle(7, 110), candle(14, 125), candle(21, 150)]
    const result = computeDcaVsPanic(series, 10_000)!

    expect(result.panicEndTry).toBeCloseTo(11_000, 6)
    const expectedSteady = (2500 / 100 + 2500 / 110 + 2500 / 125 + 2500 / 150) * 150
    expect(result.steadyEndTry).toBeCloseTo(expectedSteady, 6)
    expect(result.differenceTry).toBeCloseTo(expectedSteady - 11_000, 6)
  })

  it('matches 7-day steps to the nearest 4-day candle close (ties go to the earlier candle)', () => {
    // Candles at days 0, 4, 8, 12, 16:
    // Step t=0 -> day 0 (100)
    // Step t=7 -> nearest is day 8 (distance 1 vs 3) -> 80
    // Step t=14 -> equidistant between day 12 and day 16 (distance 2 each) -> tie picks day 12 -> 100
    const series = [candle(0, 100), candle(4, 120), candle(8, 80), candle(12, 100), candle(16, 200)]
    const result = computeDcaVsPanic(series, 9_000)!

    expect(result.weeklySteps).toBe(3)
    const expectedSteady = (3000 / 100 + 3000 / 80 + 3000 / 100) * 200
    expect(result.steadyEndTry).toBeCloseTo(expectedSteady, 6)
  })

  it('handles unsorted input without mutating the caller array', () => {
    const ordered = [candle(0, 100), candle(7, 120), candle(14, 60), candle(21, 120)]
    const shuffled = [ordered[2], ordered[0], ordered[3], ordered[1]]
    const snapshot = [...shuffled]

    const fromOrdered = computeDcaVsPanic(ordered, 10_000)
    const fromShuffled = computeDcaVsPanic(shuffled, 10_000)

    expect(fromShuffled).toEqual(fromOrdered)
    expect(shuffled).toEqual(snapshot)
  })

  it('ignores candles with non-positive closes and returns null if fewer than 2 remain', () => {
    expect(computeDcaVsPanic([candle(0, 0), candle(7, 100)], 10_000)).toBeNull()
    const result = computeDcaVsPanic([candle(0, -10), candle(7, 100), candle(14, 120)], 10_000)!
    expect(result.spanDays).toBe(7)
    expect(result.panicEndTry).toBeCloseTo(12_000, 6)
  })
})

describe('formatDcaShareMessage', () => {
  it('includes both TRY values, asset, period, Slow Money, attribution, and NFA without addresses', () => {
    const result = computeDcaVsPanic([candle(0, 100), candle(7, 120), candle(14, 60), candle(21, 120)], 10_000)!
    const message = formatDcaShareMessage({ assetLabel: 'XAUt0', days: 90, result })

    expect(message).toContain('Slow Money')
    expect(message).toContain('XAUt0')
    expect(message).toContain('last 90 days')
    expect(message).toContain('₺10.000')
    expect(message).toContain('₺13.000')
    expect(message).toContain('₺6.000')
    expect(message).toContain('+₺7.000')
    expect(message).toContain('Past prices, not a prediction.')
    expect(message).toContain('Data provided by CoinGecko. Not financial advice.')
  })
})
