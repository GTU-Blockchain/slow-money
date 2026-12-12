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
  parseSingleCurrency,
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

const USAGE_CACHE_KEY = 'cg:usage'
const USAGE_CACHE_TTL_SECONDS = 60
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
      c.header('Cache-Control', `public, max-age=${config.cacheTtlPrices}`)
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
    c.header('Cache-Control', `public, max-age=${config.cacheTtlPrices}`)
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
      c.header('Cache-Control', `public, max-age=${config.cacheTtlFiat}`)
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
    c.header('Cache-Control', `public, max-age=${config.cacheTtlFiat}`)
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
      c.header('Cache-Control', `public, max-age=${config.cacheTtlMarketChart}`)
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
    c.header('Cache-Control', `public, max-age=${config.cacheTtlMarketChart}`)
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
      c.header('Cache-Control', `public, max-age=${config.cacheTtlOhlc}`)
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
    c.header('Cache-Control', `public, max-age=${config.cacheTtlOhlc}`)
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

  return app
}
