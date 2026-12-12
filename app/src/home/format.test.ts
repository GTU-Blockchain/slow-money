import { describe, expect, it } from 'vitest'
import { formatTimeLeft, formatTry, formatWait, getProgressPct } from '@/src/home/format'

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
