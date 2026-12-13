import { describe, expect, it } from 'vitest'
import { sanitizeAmount } from '@/src/utils/amount'

describe('sanitizeAmount', () => {
  it.each([
    ['100,5', '100.5'],
    ['1.', '1.'],
    ['0.001', '0.001'],
    ['.5', '0.5'],
    ['007', '7'],
    ['1,5.', '1.5'],
    ['1.000', '1000'],
    ['12.345.678', '12345678'],
    ['1.000,50', '1000.50'],
    ['1,000.50', '1000.50'],
    ['abc', ''],
  ])('reads %s as %s', (typed, amount) => {
    expect(sanitizeAmount(typed, 6)).toBe(amount)
  })

  it('drops decimals the token cannot hold', () => {
    expect(sanitizeAmount('1,1234567', 6)).toBe('1.123456')
  })
})
