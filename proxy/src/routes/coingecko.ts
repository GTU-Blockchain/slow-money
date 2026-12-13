import { Hono } from 'hono'
import type { TtlCache } from '../cache.js'
import type { ProxyConfig } from '../config.js'
import type {
  CgFiatResponse,
  CgMarketChartResponse,
  CgOhlcResponse,
  CgPricesResponse,
  CgSimplePriceEntry,
  CgUsageResponse,
  CgWalletHolding,
  CgWalletPnlResponse,
  CgWalletPnlTokenStat,
  CgWalletResponse,
  OhlcCandle,
  TimestampValuePoint,
} from '../contract.js'
import { ProxyError } from '../errors.js'
import { type FetchLike, fetchUpstreamJson } from '../upstream.js'
import {
  parseCoinGeckoId,
  parseCoinGeckoIdList,
  parseCurrencyList,
  parseMarketChartDays,
  parseOhlcDays,
  parseOptionalIntInRange,
  parseSingleCurrency,
  parseSolanaAddress,
  parseWalletPnlSort,
} from '../validation.js'

type UpstreamSimplePriceResponse = Record<string, Record<string, number> | undefined>

interface UpstreamMarketChartResponse {
  prices?: unknown[]
}

interface UpstreamKeyUsageResponse {
  plan?: unknown
  rate_limit_request_per_minute?: unknown
  monthly_call_credit?: unknown
  current_total_monthly_calls?: unknown
  current_remaining_monthly_calls?: unknown
}

interface UpstreamWalletNetworkSummary {
  network?: unknown
  last_updated_at?: unknown
}

interface UpstreamWalletBalanceItem {
  network?: unknown
  address?: unknown
  token_type?: unknown
  name?: unknown
  symbol?: unknown
  decimals?: unknown
  coingecko_coin_id?: unknown
  balance_raw?: unknown
  balance?: unknown
  price_usd?: unknown
  value_usd?: unknown
  h24_price_change_percentage?: unknown
  total_reserve_in_usd?: unknown
}

interface UpstreamWalletBalancesResponse {
  data?: {
    attributes?: {
      total_value_usd?: unknown
      total_holdings?: unknown
      networks?: unknown
      balances?: unknown
    }
  }
}

interface UpstreamWalletPnlTokenStat {
  network?: unknown
  address?: unknown
  name?: unknown
  symbol?: unknown
  decimals?: unknown
  realized_pnl_usd?: unknown
  unrealized_pnl_usd?: unknown
  average_buy_price_usd?: unknown
  average_sell_price_usd?: unknown
  total_buy_count?: unknown
  total_sell_count?: unknown
  total_buy_usd?: unknown
  total_sell_usd?: unknown
}

interface UpstreamWalletPnlResponse {
  data?: {
    attributes?: {
      total_realized_pnl_usd?: unknown
      total_unrealized_pnl_usd?: unknown
      total_tokens?: unknown
      token_stats?: unknown
    }
  }
}

const USAGE_CACHE_KEY = 'cg:usage'
const USAGE_CACHE_TTL_SECONDS = 60
const WALLET_CACHE_TTL_SECONDS = 60
const WALLET_PNL_CACHE_TTL_SECONDS = 300
const DEMO_USAGE_NOTE =
  'CoinGecko API usage stats require a paid plan. Check the CoinGecko developer dashboard to monitor demo key usage.'

export interface CoinGeckoRouteDeps {
  config: ProxyConfig
  cache: TtlCache
  fetchFn: FetchLike
  now?: () => number
}

function toFiniteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function toFiniteIntOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

function toParsedNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.length === 0) return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function parseHoldingAmount(balance: unknown, balanceRaw: unknown, decimals: number | null): number | null {
  const parsed = toParsedNumberOrNull(balance)
  if (parsed !== null) return parsed
  const raw = toParsedNumberOrNull(balanceRaw)
  if (raw !== null && decimals !== null && decimals >= 0 && decimals <= 30) {
    const scaled = raw / 10 ** decimals
    return Number.isFinite(scaled) ? scaled : null
  }
  return null
}

function toNonEmptyStringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function requireCoinGeckoKey(config: ProxyConfig): string {
  if (!config.coingeckoApiKey) {
    throw new ProxyError(503, 'UPSTREAM_NOT_CONFIGURED', 'COINGECKO_API_KEY is not configured')
  }
  return config.coingeckoApiKey
}

function buildCoinGeckoHeaders(config: ProxyConfig, apiKey: string): Record<string, string> {
  return {
    Accept: 'application/json',
    [config.coingeckoAuthHeader]: apiKey,
  }
}

/**
 * Market data is the same for every user, so the Vercel CDN may cache it too (`s-maxage`).
 * The in-memory cache alone is not enough on Vercel: requests are spread over many short-lived
 * instances, and in a Dec 14 production check every request missed it.
 */
function sharedCacheControl(ttlSeconds: number): string {
  return `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`
}

export function createCoinGeckoRoutes({ config, cache, fetchFn, now = () => Date.now() }: CoinGeckoRouteDeps): Hono {
  const app = new Hono()

  /**
   * GET /cg/prices?ids=usd-coin,tether-gold&vs=usd,try
   * Upstream: GET /simple/price?ids=...&vs_currencies=...&include_24hr_change=true&include_last_updated_at=true
   */
  app.get('/cg/prices', async (c) => {
    const apiKey = requireCoinGeckoKey(config)
    const ids = [...parseCoinGeckoIdList(c.req.query('ids'))].sort()
    const vs = [...parseCurrencyList(c.req.query('vs'), 'usd,try')].sort()
    const cacheKey = `cg:prices:${ids.join(',')}:${vs.join(',')}`

    const cachedPayload = cache.get(cacheKey) as Omit<CgPricesResponse, 'cached'> | undefined
    if (cachedPayload) {
      c.header('X-Cache', 'HIT')
      c.header('Cache-Control', sharedCacheControl(config.cacheTtlPrices))
      return c.json<CgPricesResponse>({ ...cachedPayload, cached: true }, 200)
    }

    const searchParams = new URLSearchParams({
      ids: ids.join(','),
      vs_currencies: vs.join(','),
      include_24hr_change: 'true',
      include_last_updated_at: 'true',
    })
    const url = `${config.coingeckoApiBase}/simple/price?${searchParams.toString()}`

    const upstream = await fetchUpstreamJson<UpstreamSimplePriceResponse>({
      url,
      method: 'GET',
      headers: buildCoinGeckoHeaders(config, apiKey),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'CoinGecko',
      fetchFn,
    })

    const prices: Record<string, CgSimplePriceEntry> = {}
    for (const id of ids) {
      const rawEntry = upstream[id] ?? {}
      const entryPrices: Record<string, number> = {}
      const change24hPct: Record<string, number> = {}

      for (const code of vs) {
        const spot = rawEntry[code]
        if (typeof spot === 'number' && Number.isFinite(spot)) {
          entryPrices[code] = spot
        }
        const change = rawEntry[`${code}_24h_change`]
        if (typeof change === 'number' && Number.isFinite(change)) {
          change24hPct[code] = change
        }
      }

      const lastUpdatedAt =
        typeof rawEntry.last_updated_at === 'number' && Number.isFinite(rawEntry.last_updated_at)
          ? rawEntry.last_updated_at
          : null

      prices[id] = {
        prices: entryPrices,
        change24hPct,
        lastUpdatedAt,
      }
    }

    const payload: Omit<CgPricesResponse, 'cached'> = { ids, vs, prices }
    cache.set(cacheKey, payload, config.cacheTtlPrices)

    c.header('X-Cache', 'MISS')
    c.header('Cache-Control', sharedCacheControl(config.cacheTtlPrices))
    return c.json<CgPricesResponse>({ ...payload, cached: false }, 200)
  })

  /**
   * GET /cg/fiat?vs=try,usd,eur
   * Upstream: GET /simple/price?ids=usd-coin&vs_currencies={vs}&include_last_updated_at=true
   */
  app.get('/cg/fiat', async (c) => {
    const apiKey = requireCoinGeckoKey(config)
    const currencies = [...parseCurrencyList(c.req.query('vs'), 'try,usd,eur')].sort()
    const cacheKey = `cg:fiat:${currencies.join(',')}`

    const cachedPayload = cache.get(cacheKey) as Omit<CgFiatResponse, 'cached'> | undefined
    if (cachedPayload) {
      c.header('X-Cache', 'HIT')
      c.header('Cache-Control', sharedCacheControl(config.cacheTtlFiat))
      return c.json<CgFiatResponse>({ ...cachedPayload, cached: true }, 200)
    }

    const searchParams = new URLSearchParams({
      ids: 'usd-coin',
      vs_currencies: currencies.join(','),
      include_last_updated_at: 'true',
    })
    const url = `${config.coingeckoApiBase}/simple/price?${searchParams.toString()}`

    const upstream = await fetchUpstreamJson<UpstreamSimplePriceResponse>({
      url,
      method: 'GET',
      headers: buildCoinGeckoHeaders(config, apiKey),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'CoinGecko',
      fetchFn,
    })

    const usdcEntry = upstream['usd-coin'] ?? {}
    const rates: Record<string, number> = {}
    for (const code of currencies) {
      const rate = usdcEntry[code]
      if (typeof rate === 'number' && Number.isFinite(rate)) {
        rates[code] = rate
      }
    }
    const lastUpdatedAt =
      typeof usdcEntry.last_updated_at === 'number' && Number.isFinite(usdcEntry.last_updated_at)
        ? usdcEntry.last_updated_at
        : null

    const payload: Omit<CgFiatResponse, 'cached'> = {
      base: 'usd-coin',
      rates,
      lastUpdatedAt,
    }
    cache.set(cacheKey, payload, config.cacheTtlFiat)

    c.header('X-Cache', 'MISS')
    c.header('Cache-Control', sharedCacheControl(config.cacheTtlFiat))
    return c.json<CgFiatResponse>({ ...payload, cached: false }, 200)
  })

  /**
   * GET /cg/market-chart?id=tether-gold&vs=try&days=30
   * Upstream: GET /coins/{id}/market_chart?vs_currency={vs}&days={days}
   */
  app.get('/cg/market-chart', async (c) => {
    const apiKey = requireCoinGeckoKey(config)
    const id = parseCoinGeckoId(c.req.query('id'))
    const vs = parseSingleCurrency(c.req.query('vs'), 'try')
    const days = parseMarketChartDays(c.req.query('days'), '30')
    const cacheKey = `cg:market-chart:${id}:${vs}:${days}`

    const cachedPayload = cache.get(cacheKey) as Omit<CgMarketChartResponse, 'cached'> | undefined
    if (cachedPayload) {
      c.header('X-Cache', 'HIT')
      c.header('Cache-Control', sharedCacheControl(config.cacheTtlMarketChart))
      return c.json<CgMarketChartResponse>({ ...cachedPayload, cached: true }, 200)
    }

    const searchParams = new URLSearchParams({
      vs_currency: vs,
      days,
    })
    const url = `${config.coingeckoApiBase}/coins/${encodeURIComponent(id)}/market_chart?${searchParams.toString()}`

    const upstream = await fetchUpstreamJson<UpstreamMarketChartResponse>({
      url,
      method: 'GET',
      headers: buildCoinGeckoHeaders(config, apiKey),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'CoinGecko',
      fetchFn,
    })

    const prices: TimestampValuePoint[] = []
    for (const point of upstream.prices ?? []) {
      if (
        Array.isArray(point) &&
        point.length >= 2 &&
        typeof point[0] === 'number' &&
        typeof point[1] === 'number' &&
        Number.isFinite(point[0]) &&
        Number.isFinite(point[1])
      ) {
        prices.push([point[0], point[1]])
      }
    }

    const payload: Omit<CgMarketChartResponse, 'cached'> = { id, vs, days, prices }
    cache.set(cacheKey, payload, config.cacheTtlMarketChart)

    c.header('X-Cache', 'MISS')
    c.header('Cache-Control', sharedCacheControl(config.cacheTtlMarketChart))
    return c.json<CgMarketChartResponse>({ ...payload, cached: false }, 200)
  })

  /**
   * GET /cg/ohlc?id=tether-gold&vs=usd&days=30
   * Upstream: GET /coins/{id}/ohlc?vs_currency={vs}&days={days}
   */
  app.get('/cg/ohlc', async (c) => {
    const apiKey = requireCoinGeckoKey(config)
    const id = parseCoinGeckoId(c.req.query('id'))
    const vs = parseSingleCurrency(c.req.query('vs'), 'usd')
    const days = parseOhlcDays(c.req.query('days'), '30')
    const cacheKey = `cg:ohlc:${id}:${vs}:${days}`

    const cachedPayload = cache.get(cacheKey) as Omit<CgOhlcResponse, 'cached'> | undefined
    if (cachedPayload) {
      c.header('X-Cache', 'HIT')
      c.header('Cache-Control', sharedCacheControl(config.cacheTtlOhlc))
      return c.json<CgOhlcResponse>({ ...cachedPayload, cached: true }, 200)
    }

    const searchParams = new URLSearchParams({
      vs_currency: vs,
      days,
    })
    const url = `${config.coingeckoApiBase}/coins/${encodeURIComponent(id)}/ohlc?${searchParams.toString()}`

    const upstream = await fetchUpstreamJson<unknown[]>({
      url,
      method: 'GET',
      headers: buildCoinGeckoHeaders(config, apiKey),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'CoinGecko',
      fetchFn,
    })

    const candles: OhlcCandle[] = []
    if (Array.isArray(upstream)) {
      for (const row of upstream) {
        if (
          Array.isArray(row) &&
          row.length >= 5 &&
          row.slice(0, 5).every((v) => typeof v === 'number' && Number.isFinite(v))
        ) {
          candles.push([row[0] as number, row[1] as number, row[2] as number, row[3] as number, row[4] as number])
        }
      }
    }

    const payload: Omit<CgOhlcResponse, 'cached'> = { id, vs, days, candles }
    cache.set(cacheKey, payload, config.cacheTtlOhlc)

    c.header('X-Cache', 'MISS')
    c.header('Cache-Control', sharedCacheControl(config.cacheTtlOhlc))
    return c.json<CgOhlcResponse>({ ...payload, cached: false }, 200)
  })

  /**
   * GET /cg/usage
   * Upstream: GET /key
   */
  app.get('/cg/usage', async (c) => {
    const apiKey = requireCoinGeckoKey(config)

    const cachedPayload = cache.get(USAGE_CACHE_KEY) as Omit<CgUsageResponse, 'cached'> | undefined
    if (cachedPayload) {
      c.header('X-Cache', 'HIT')
      c.header('Cache-Control', `public, max-age=${USAGE_CACHE_TTL_SECONDS}`)
      return c.json<CgUsageResponse>({ ...cachedPayload, cached: true }, 200)
    }

    const url = `${config.coingeckoApiBase}/key`
    let payload: Omit<CgUsageResponse, 'cached'>

    try {
      const upstream = await fetchUpstreamJson<UpstreamKeyUsageResponse>({
        url,
        method: 'GET',
        headers: buildCoinGeckoHeaders(config, apiKey),
        timeoutMs: config.upstreamTimeoutMs,
        serviceName: 'CoinGecko',
        fetchFn,
      })

      const record: UpstreamKeyUsageResponse = upstream && typeof upstream === 'object' ? upstream : {}
      payload = {
        keyType: config.coingeckoKeyType,
        plan: toNonEmptyStringOrNull(record.plan),
        rateLimitPerMinute: toFiniteNumberOrNull(record.rate_limit_request_per_minute),
        monthlyCredit: toFiniteNumberOrNull(record.monthly_call_credit),
        usedThisMonth: toFiniteNumberOrNull(record.current_total_monthly_calls),
        remainingThisMonth: toFiniteNumberOrNull(record.current_remaining_monthly_calls),
        fetchedAt: new Date(now()).toISOString(),
      }
    } catch (error) {
      if (config.coingeckoKeyType !== 'demo') {
        throw error
      }
      payload = {
        keyType: 'demo',
        plan: null,
        rateLimitPerMinute: null,
        monthlyCredit: null,
        usedThisMonth: null,
        remainingThisMonth: null,
        fetchedAt: new Date(now()).toISOString(),
        note: DEMO_USAGE_NOTE,
      }
    }

    cache.set(USAGE_CACHE_KEY, payload, USAGE_CACHE_TTL_SECONDS)

    c.header('X-Cache', 'MISS')
    c.header('Cache-Control', `public, max-age=${USAGE_CACHE_TTL_SECONDS}`)
    return c.json<CgUsageResponse>({ ...payload, cached: false }, 200)
  })

  /**
   * GET /cg/wallet?address=<solana-address>&page=1&per_page=50
   * Upstream: GET /onchain/wallets/{address}/balances?networks=solana
   */
  app.get('/cg/wallet', async (c) => {
    const apiKey = requireCoinGeckoKey(config)
    const address = parseSolanaAddress(c.req.query('address'), 'address')
    const rawPage = c.req.query('page')
    const rawPerPage = c.req.query('per_page')
    const page = parseOptionalIntInRange(rawPage, 'page', 1, 1000) ?? 1
    const perPage = parseOptionalIntInRange(rawPerPage, 'per_page', 1, 100) ?? 50
    const cacheKey = `cg:wallet:${address}:${page}:${perPage}`

    const cachedPayload = cache.get(cacheKey) as Omit<CgWalletResponse, 'cached'> | undefined
    if (cachedPayload) {
      c.header('X-Cache', 'HIT')
      c.header('Cache-Control', `private, max-age=${WALLET_CACHE_TTL_SECONDS}`)
      return c.json<CgWalletResponse>({ ...cachedPayload, cached: true }, 200)
    }

    const searchParams = new URLSearchParams({ networks: 'solana' })
    if (rawPage !== undefined && rawPage.trim().length > 0) {
      searchParams.set('page', String(page))
    }
    if (rawPerPage !== undefined && rawPerPage.trim().length > 0) {
      searchParams.set('per_page', String(perPage))
    }

    const url = `${config.coingeckoApiBase}/onchain/wallets/${encodeURIComponent(address)}/balances?${searchParams.toString()}`
    const upstream = await fetchUpstreamJson<UpstreamWalletBalancesResponse>({
      url,
      method: 'GET',
      headers: buildCoinGeckoHeaders(config, apiKey),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'CoinGecko',
      fetchFn,
    })

    const attributes = upstream?.data?.attributes ?? {}
    const networks = Array.isArray(attributes.networks) ? (attributes.networks as UpstreamWalletNetworkSummary[]) : []
    const solanaNetwork = networks.find((item) => item && typeof item === 'object' && item.network === 'solana')
    const firstNetwork = networks[0]
    const lastUpdatedAt =
      toNonEmptyStringOrNull(solanaNetwork?.last_updated_at) ?? toNonEmptyStringOrNull(firstNetwork?.last_updated_at)

    const rawBalances = Array.isArray(attributes.balances) ? (attributes.balances as UpstreamWalletBalanceItem[]) : []
    const holdings: CgWalletHolding[] = []
    for (const item of rawBalances) {
      if (!item || typeof item !== 'object') continue
      const decimals = toFiniteIntOrNull(item.decimals)
      holdings.push({
        tokenAddress: toNonEmptyStringOrNull(item.address) ?? '',
        symbol: toNonEmptyStringOrNull(item.symbol) ?? '',
        name: toNonEmptyStringOrNull(item.name) ?? '',
        tokenType: toNonEmptyStringOrNull(item.token_type) ?? 'unknown',
        decimals,
        coingeckoCoinId: toNonEmptyStringOrNull(item.coingecko_coin_id),
        amount: parseHoldingAmount(item.balance, item.balance_raw, decimals),
        priceUsd: toParsedNumberOrNull(item.price_usd),
        valueUsd: toParsedNumberOrNull(item.value_usd),
        change24hPct: toParsedNumberOrNull(item.h24_price_change_percentage),
        totalReserveUsd: toParsedNumberOrNull(item.total_reserve_in_usd),
      })
    }

    const payload: Omit<CgWalletResponse, 'cached'> = {
      address,
      network: 'solana',
      totalValueUsd: toParsedNumberOrNull(attributes.total_value_usd) ?? 0,
      totalHoldings: toFiniteIntOrNull(attributes.total_holdings) ?? holdings.length,
      lastUpdatedAt,
      page,
      perPage,
      holdings,
    }
    cache.set(cacheKey, payload, WALLET_CACHE_TTL_SECONDS)

    c.header('X-Cache', 'MISS')
    c.header('Cache-Control', `private, max-age=${WALLET_CACHE_TTL_SECONDS}`)
    return c.json<CgWalletResponse>({ ...payload, cached: false }, 200)
  })

  /**
   * GET /cg/wallet-pnl?address=<solana-address>&sort=...&page=1&per_page=100
   * Upstream: GET /onchain/wallets/{address}/pnl?networks=solana
   */
  app.get('/cg/wallet-pnl', async (c) => {
    const apiKey = requireCoinGeckoKey(config)
    const address = parseSolanaAddress(c.req.query('address'), 'address')
    const sort = parseWalletPnlSort(c.req.query('sort'))
    const rawPage = c.req.query('page')
    const rawPerPage = c.req.query('per_page')
    const page = parseOptionalIntInRange(rawPage, 'page', 1, 1000) ?? 1
    const perPage = parseOptionalIntInRange(rawPerPage, 'per_page', 1, 300) ?? 100
    const cacheKey = `cg:wallet-pnl:${address}:${sort ?? 'default'}:${page}:${perPage}`

    const cachedPayload = cache.get(cacheKey) as Omit<CgWalletPnlResponse, 'cached'> | undefined
    if (cachedPayload) {
      c.header('X-Cache', 'HIT')
      c.header('Cache-Control', `private, max-age=${WALLET_PNL_CACHE_TTL_SECONDS}`)
      return c.json<CgWalletPnlResponse>({ ...cachedPayload, cached: true }, 200)
    }

    const searchParams = new URLSearchParams({ networks: 'solana' })
    if (sort) {
      searchParams.set('sort', sort)
    }
    if (rawPage !== undefined && rawPage.trim().length > 0) {
      searchParams.set('page', String(page))
    }
    if (rawPerPage !== undefined && rawPerPage.trim().length > 0) {
      searchParams.set('per_page', String(perPage))
    }

    const url = `${config.coingeckoApiBase}/onchain/wallets/${encodeURIComponent(address)}/pnl?${searchParams.toString()}`
    const upstream = await fetchUpstreamJson<UpstreamWalletPnlResponse>({
      url,
      method: 'GET',
      headers: buildCoinGeckoHeaders(config, apiKey),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'CoinGecko',
      fetchFn,
    })

    const attributes = upstream?.data?.attributes ?? {}
    const rawStats = Array.isArray(attributes.token_stats)
      ? (attributes.token_stats as UpstreamWalletPnlTokenStat[])
      : []
    const tokens: CgWalletPnlTokenStat[] = []
    for (const item of rawStats) {
      if (!item || typeof item !== 'object') continue
      tokens.push({
        tokenAddress: toNonEmptyStringOrNull(item.address) ?? '',
        symbol: toNonEmptyStringOrNull(item.symbol) ?? '',
        name: toNonEmptyStringOrNull(item.name) ?? '',
        decimals: toFiniteIntOrNull(item.decimals),
        realizedPnlUsd: toParsedNumberOrNull(item.realized_pnl_usd),
        unrealizedPnlUsd: toParsedNumberOrNull(item.unrealized_pnl_usd),
        averageBuyPriceUsd: toParsedNumberOrNull(item.average_buy_price_usd),
        averageSellPriceUsd: toParsedNumberOrNull(item.average_sell_price_usd),
        buyCount: toFiniteIntOrNull(item.total_buy_count) ?? 0,
        sellCount: toFiniteIntOrNull(item.total_sell_count) ?? 0,
        totalBuyUsd: toParsedNumberOrNull(item.total_buy_usd),
        totalSellUsd: toParsedNumberOrNull(item.total_sell_usd),
      })
    }

    const payload: Omit<CgWalletPnlResponse, 'cached'> = {
      address,
      network: 'solana',
      totalRealizedPnlUsd: toParsedNumberOrNull(attributes.total_realized_pnl_usd) ?? 0,
      totalUnrealizedPnlUsd: toParsedNumberOrNull(attributes.total_unrealized_pnl_usd) ?? 0,
      totalTokens: toFiniteIntOrNull(attributes.total_tokens) ?? tokens.length,
      page,
      perPage,
      tokens,
    }
    cache.set(cacheKey, payload, WALLET_PNL_CACHE_TTL_SECONDS)

    c.header('X-Cache', 'MISS')
    c.header('Cache-Control', `private, max-age=${WALLET_PNL_CACHE_TTL_SECONDS}`)
    return c.json<CgWalletPnlResponse>({ ...payload, cached: false }, 200)
  })

  return app
}
