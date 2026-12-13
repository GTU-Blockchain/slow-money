import { describe, expect, it } from 'vitest'
import {
  formatCountdown,
  formatDateTime,
  formatDuration,
  formatTimeLeft,
  formatTokenAmount,
  formatTokenEstimate,
  formatTry,
  formatTryPrice,
  formatWait,
  getProgressPct,
} from '@/src/utils/format'

describe('formatTry', () => {
  it('groups thousands the Turkish way and drops kuruş', () => {
    expect(formatTry(0)).toBe('₺0')
    expect(formatTry(999.6)).toBe('₺1.000')
    expect(formatTry(1_234_567)).toBe('₺1.234.567')
  })
})

describe('getProgressPct', () => {
  it('never shows 100% before the goal is reached', () => {
    expect(getProgressPct(49_999, 50_000)).toBe(99)
    expect(getProgressPct(50_000, 50_000)).toBe(100)
  })

  it('stays within 0 and 100', () => {
    expect(getProgressPct(90_000, 50_000)).toBe(100)
    expect(getProgressPct(10, 0)).toBe(0)
  })
})

describe('formatWait', () => {
  it('names every delay the app offers', () => {
    expect([60, 180, 300, 86_400, 259_200, 604_800].map(formatWait)).toEqual([
      '1-min wait',
      '3-min wait',
      '5-min wait',
      '24-hour wait',
      '3-day wait',
      '7-day wait',
    ])
  })
})

describe('formatTimeLeft', () => {
  it('shows the two largest units', () => {
    expect(formatTimeLeft(2 * 86_400 + 14 * 3_600 + 59)).toBe('2d 14h')
    expect(formatTimeLeft(3 * 3_600 + 5 * 60)).toBe('3h 5m')
    expect(formatTimeLeft(4 * 60 + 30)).toBe('4m')
    expect(formatTimeLeft(59)).toBe('under 1m')
  })
})

describe('formatDuration', () => {
  it('spells out the wait', () => {
    expect([60, 180, 86_400, 259_200].map(formatDuration)).toEqual(['1 minute', '3 minutes', '24 hours', '3 days'])
  })
})

describe('formatTokenEstimate', () => {
  it('keeps more decimals for smaller amounts', () => {
    expect([1425.4, 12.5, 0.63779, 100].map(formatTokenEstimate)).toEqual(['1.425', '12,5', '0,6378', '100'])
  })
})

describe('formatTryPrice', () => {
  it('always shows kuruş', () => {
    expect([42.1, 94_075].map(formatTryPrice)).toEqual(['₺42,10', '₺94.075,00'])
  })
})

describe('formatTokenAmount', () => {
  it('cuts extra decimals instead of rounding up', () => {
    expect(formatTokenAmount('1234.5')).toBe('1.234,5')
    expect(formatTokenAmount('987.659', 2)).toBe('987,65')
    expect(formatTokenAmount('420', 2)).toBe('420')
  })

  it('does not hide a tiny balance', () => {
    expect(formatTokenAmount('0.000001', 2)).toBe('0,000001')
    expect(formatTokenAmount('0', 2)).toBe('0')
  })
})

describe('formatCountdown', () => {
  it.each([
    [2 * 86_400 + 14 * 3_600 + 38 * 60 + 9, '2d 14h 38m'],
    [14 * 3_600 + 38 * 60 + 5, '14h 38m 05s'],
    [65, '1m 05s'],
    [9, '0m 09s'],
    [-3, '0m 00s'],
  ])('shows %i seconds as %s', (seconds, text) => {
    expect(formatCountdown(seconds)).toBe(text)
  })
})

describe('formatDateTime', () => {
  it('shows the local weekday, day and time', () => {
    const date = new Date(2026, 11, 15, 14, 5)
    expect(formatDateTime(date.getTime() / 1000)).toBe('Tue, Dec 15 · 14:05')
  })
})
