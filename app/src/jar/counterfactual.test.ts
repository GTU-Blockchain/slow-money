import { describe, expect, it } from 'vitest'
import { getCounterfactual, priceAt } from '@/src/jar/counterfactual'

const DAY = 86_400
const NOW = 1_800_000_000
const point = (daysAgo: number, price: number): [number, number] => [(NOW - daysAgo * DAY) * 1000, price]
const history = [point(30, 10), point(10, 20), point(5, 40), point(0, 50)]
const entry = (kind: 'deposit' | 'withdraw', amount: bigint, daysAgo: number) => ({
  signature: `${kind}${daysAgo}`,
  kind,
  amountRaw: amount,
  at: NOW - daysAgo * DAY,
})
const base = { decimals: 0, history, priceNow: 50, now: NOW }

describe('priceAt', () => {
  it('takes the last point at or before the time, else the first', () => {
    expect(priceAt(history, NOW - 7 * DAY)).toBe(20)
    expect(priceAt(history, NOW - 100 * DAY)).toBe(10)
    expect(priceAt([], NOW)).toBeNull()
  })
})

describe('getCounterfactual', () => {
  it('compares what was put in with what it is worth today', () => {
    const activity = [entry('deposit', 1n, 5), entry('deposit', 3n, 10)]
    expect(getCounterfactual({ ...base, activity, balanceRaw: 4n })).toMatchObject({
      kind: 'since',
      since: NOW - 10 * DAY,
      then: 3 * 20 + 1 * 40,
      today: 200,
      series: [20, 40, 50],
    })
  })

  it('lowers the cost in proportion after a withdrawal', () => {
    const activity = [entry('withdraw', 2n, 5), entry('deposit', 4n, 10)]
    expect(getCounterfactual({ ...base, activity, balanceRaw: 2n })).toMatchObject({ then: 40, today: 100 })
  })

  it.each([
    ['the money is less than a day old', [entry('deposit', 4n, 0)]],
    ['the history does not add up to the balance', [entry('deposit', 1n, 10)]],
    ['there is no history', []],
  ])('looks 30 days back when %s', (_, activity) => {
    expect(getCounterfactual({ ...base, activity, balanceRaw: 4n })).toMatchObject({
      kind: 'month',
      then: 40,
      today: 200,
      series: [10, 20, 40, 50],
    })
  })

  it('is empty without a price history or for an empty jar', () => {
    expect(getCounterfactual({ ...base, history: [], activity: [], balanceRaw: 4n })).toBeNull()
    expect(getCounterfactual({ ...base, activity: [], balanceRaw: 0n })).toBeNull()
  })
})
