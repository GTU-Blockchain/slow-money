import type {
  CgFiatResponse,
  CgMarketChartResponse,
  CgOhlcResponse,
  CgPricesResponse,
  CgWalletResponse,
  HealthResponse,
  OhlcDays,
} from '@/src/services/contract'

/**
 * Deterministic placeholder fixtures returned when EXPO_PUBLIC_USE_MOCKS=true.
 * Never used for real transactions.
 */
export const MOCK_HEALTH: HealthResponse = {
  status: 'ok',
  uptimeSeconds: 120,
  services: {
    coingecko: true,
    jupiter: false,
    rpc: false,
  },
}

const PLACEHOLDER_PRICES_TRY: Record<string, { usd: number; try: number }> = {
  'usd-coin': { usd: 1, try: 35.5 },
  'tether-gold': { usd: 2650, try: 94_075 },
  'tether-gold-tokens': { usd: 2650, try: 94_075 },
  'pax-gold': { usd: 2655, try: 94_252 },
}

export function getMockPrices(ids: string[], vs: string[] = ['usd', 'try']): CgPricesResponse {
  const prices: CgPricesResponse['prices'] = {}
  for (const id of ids) {
    const base = PLACEHOLDER_PRICES_TRY[id] ?? { usd: 1, try: 35.5 }
    const entryPrices: Record<string, number> = {}
    const change24hPct: Record<string, number> = {}
    for (const currency of vs) {
      if (currency === 'usd') {
        entryPrices.usd = base.usd
        change24hPct.usd = 0.4
      } else if (currency === 'try') {
        entryPrices.try = base.try
        change24hPct.try = 0.6
      }
    }
    prices[id] = {
      prices: entryPrices,
      change24hPct,
      lastUpdatedAt: 1_733_900_000,
    }
  }

  return {
    ids,
    vs,
    prices,
    cached: true,
  }
}

export function getMockFiatRates(vs: string[] = ['try', 'usd', 'eur']): CgFiatResponse {
  const known: Record<string, number> = {
    eur: 0.92,
    try: 35.5,
    usd: 1,
  }
  const rates: Record<string, number> = {}
  for (const code of vs) {
    if (known[code] !== undefined) {
      rates[code] = known[code]
    }
  }

  return {
    base: 'usd-coin',
    rates,
    lastUpdatedAt: 1_733_900_000,
    cached: true,
  }
}

export function getMockMarketChart(id: string, vs = 'try', days = '30'): CgMarketChartResponse {
  const base = PLACEHOLDER_PRICES_TRY[id]?.try ?? 35.5
  const startMs = 1_731_300_000_000
  const dayMs = 86_400_000

  return {
    id,
    vs,
    days,
    prices: [
      [startMs, Number((base * 0.96).toFixed(2))],
      [startMs + dayMs * 10, Number((base * 0.98).toFixed(2))],
      [startMs + dayMs * 20, Number((base * 0.99).toFixed(2))],
      [startMs + dayMs * 30, base],
    ],
    cached: true,
  }
}

const MOCK_OHLC_MULTIPLIERS = [
  0.94, 0.96, 0.98, 0.99, 0.95, 0.91, 0.87, 0.86, 0.89, 0.92, 0.94, 0.95, 0.93, 0.95, 0.97, 0.96, 0.98, 0.99, 1.01,
  0.99, 1.0, 1.01, 1.0,
] as const

export function getMockOhlc(id: string, vs = 'usd', days: OhlcDays = '30'): CgOhlcResponse {
  const entry = PLACEHOLDER_PRICES_TRY[id] ?? { usd: 1, try: 35.5 }
  const base = vs === 'try' ? entry.try : entry.usd
  const totalDays = Number(days)
  const dayMs = 86_400_000
  const endMs = 1_733_900_000_000
  const count = MOCK_OHLC_MULTIPLIERS.length
  const stepMs = Math.round((totalDays * dayMs) / (count - 1))
  const startMs = endMs - stepMs * (count - 1)

  const candles: CgOhlcResponse['candles'] = MOCK_OHLC_MULTIPLIERS.map((mult, index) => {
    const prevMult = index === 0 ? mult * 0.995 : MOCK_OHLC_MULTIPLIERS[index - 1]
    const open = Number((base * prevMult).toFixed(2))
    const close = Number((base * mult).toFixed(2))
    const high = Number((Math.max(open, close) * 1.01).toFixed(2))
    const low = Number((Math.min(open, close) * 0.99).toFixed(2))
    return [startMs + index * stepMs, open, high, low, close]
  })

  return {
    id,
    vs,
    days,
    candles,
    cached: true,
  }
}

/** A made-up wallet for mock builds: about an eighth stable, two fifths SOL, the rest speculative. */
export function getMockWallet(address: string): CgWalletResponse {
  const entry = (symbol: string, coingeckoCoinId: string | null, valueUsd: number, tokenType = 'spl') => ({
    tokenAddress: `mock-${symbol}`,
    symbol,
    name: symbol,
    tokenType,
    decimals: 6,
    coingeckoCoinId,
    amount: null,
    priceUsd: null,
    valueUsd,
    change24hPct: null,
    totalReserveUsd: null,
  })
  const holdings = [entry('BONK', null, 1037), entry('SOL', 'solana', 904, 'native'), entry('USDC', 'usd-coin', 265)]
  return {
    address,
    network: 'solana',
    totalValueUsd: 2206,
    totalHoldings: holdings.length,
    lastUpdatedAt: null,
    page: 1,
    perPage: 100,
    holdings,
    cached: true,
  }
}
