import { describe, expect, it } from 'vitest'
import type { CgWalletHolding, CgWalletResponse } from '@/src/services/contract'
import { getXRay } from '@/src/wallet/xray'

function holding(valueUsd: number | null, overrides: Partial<CgWalletHolding> = {}): CgWalletHolding {
  return {
    tokenAddress: 'mint',
    symbol: 'X',
    name: 'X',
    tokenType: 'spl',
    decimals: 6,
    coingeckoCoinId: null,
    amount: 1,
    priceUsd: valueUsd,
    valueUsd,
    change24hPct: null,
    totalReserveUsd: null,
    ...overrides,
  }
}

function wallet(holdings: CgWalletHolding[], totalValueUsd = 0): CgWalletResponse {
  return {
    address: 'a',
    network: 'solana',
    totalValueUsd,
    totalHoldings: holdings.length,
    lastUpdatedAt: null,
    page: 1,
    perPage: 100,
    holdings,
    cached: false,
  }
}

const usd = (result: ReturnType<typeof getXRay>) => result?.buckets.map((bucket) => bucket.usd)

describe('getXRay', () => {
  it('sorts holdings into stable and gold, majors and speculative', () => {
    const result = getXRay(
      wallet([
        holding(10, { coingeckoCoinId: 'usd-coin' }),
        holding(20, { tokenAddress: 'AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P' }),
        holding(30, { tokenType: 'native', coingeckoCoinId: 'solana' }),
        holding(40, { coingeckoCoinId: 'jupiter-exchange-solana' }),
        holding(50, { coingeckoCoinId: 'official-trump' }),
      ]),
    )
    expect(usd(result)).toEqual([30, 70, 50])
    expect(result?.totalUsd).toBe(150)
  })

  it('never trusts a symbol: a fake ETH without a CoinGecko id is speculative', () => {
    expect(usd(getXRay(wallet([holding(17, { symbol: 'ETH', name: 'Ethereum' })])))).toEqual([0, 0, 17])
  })

  it('counts value beyond the fetched page as speculative', () => {
    const result = getXRay(wallet([holding(60, { coingeckoCoinId: 'usd-coin' })], 100))
    expect(usd(result)).toEqual([60, 0, 40])
  })

  it('rounds percentages so they add up to 100', () => {
    const result = getXRay(
      wallet([holding(1, { coingeckoCoinId: 'usd-coin' }), holding(1, { coingeckoCoinId: 'solana' }), holding(1)]),
    )
    expect(result?.buckets.map((bucket) => bucket.pct)).toEqual([34, 33, 33])
  })

  it('reports tokens without a price and is empty when nothing has a value', () => {
    expect(getXRay(wallet([holding(5), holding(null)]))?.unpricedCount).toBe(1)
    expect(getXRay(wallet([holding(null)]))).toBeNull()
    expect(getXRay(wallet([]))).toBeNull()
  })
})
