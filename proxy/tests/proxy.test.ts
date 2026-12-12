import { describe, expect, it, vi } from 'vitest'
import { TtlCache } from '../src/cache.js'
import { loadConfig } from '../src/config.js'
import type {
  ApiErrorResponse,
  CgFiatResponse,
  CgMarketChartResponse,
  CgOhlcResponse,
  CgPricesResponse,
  CgUsageResponse,
  HealthResponse,
} from '../src/contract.js'
import { createApp } from '../src/create-app.js'
import type { FetchLike } from '../src/upstream.js'

function mockJsonFetch(payload: unknown, status = 200): FetchLike {
  return vi.fn(async () => new Response(JSON.stringify(payload), { status })) as unknown as FetchLike
}

describe('Slow Money proxy', () => {
  it('returns readiness flags from GET /health without exposing keys', async () => {
    const config = loadConfig({ COINGECKO_API_KEY: 'test-key-placeholder' })
    const app = createApp(config, { now: () => 1_700_000_000_000 })

    const res = await app.request('/health')
    expect(res.status).toBe(200)
    const body = (await res.json()) as HealthResponse
    expect(body).toEqual({
      status: 'ok',
      uptimeSeconds: 0,
      services: {
        coingecko: true,
        jupiter: false,
        rpc: false,
      },
    })
  })

  it('returns 503 UPSTREAM_NOT_CONFIGURED when COINGECKO_API_KEY is missing', async () => {
    const config = loadConfig({})
    const app = createApp(config)

    const res = await app.request('/cg/prices?ids=usd-coin&vs=usd,try')
    expect(res.status).toBe(503)
    const body = (await res.json()) as ApiErrorResponse
    expect(body.error.code).toBe('UPSTREAM_NOT_CONFIGURED')
  })

  it('caches GET /cg/prices responses using CACHE_TTL_PRICES', async () => {
    let nowMs = 1_700_000_000_000
    const fetchFn = mockJsonFetch({
      'usd-coin': { usd: 1, try: 35.5, usd_24h_change: 0.01, try_24h_change: 0.2, last_updated_at: 1700000000 },
    })
    const config = loadConfig({
      COINGECKO_API_KEY: 'test-key-placeholder',
      CACHE_TTL_PRICES: '15',
    })
    const app = createApp(config, { fetchFn, now: () => nowMs })

    const first = await app.request('/cg/prices?ids=usd-coin&vs=try,usd')
    expect(first.status).toBe(200)
    expect(first.headers.get('X-Cache')).toBe('MISS')
    const firstBody = (await first.json()) as CgPricesResponse
    expect(firstBody.cached).toBe(false)
    expect(firstBody.prices['usd-coin']?.prices).toEqual({ try: 35.5, usd: 1 })

    const second = await app.request('/cg/prices?ids=usd-coin&vs=usd,try')
    expect(second.status).toBe(200)
    expect(second.headers.get('X-Cache')).toBe('HIT')
    const secondBody = (await second.json()) as CgPricesResponse
    expect(secondBody.cached).toBe(true)
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // Advance past CACHE_TTL_PRICES (15s)
    nowMs += 16_000
    const third = await app.request('/cg/prices?ids=usd-coin&vs=usd,try')
    expect(third.headers.get('X-Cache')).toBe('MISS')
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('serves GET /cg/fiat, /cg/market-chart, and /cg/ohlc with caching', async () => {
    const config = loadConfig({
      COINGECKO_API_KEY: 'test-key-placeholder',
      CACHE_TTL_FIAT: '300',
      CACHE_TTL_MARKET_CHART: '1800',
      CACHE_TTL_OHLC: '1800',
    })

    const fetchFn = vi.fn(async (url: string | URL | Request) => {
      const urlStr = String(url)
      if (urlStr.includes('/simple/price')) {
        return new Response(JSON.stringify({ 'usd-coin': { try: 35.5, usd: 1, last_updated_at: 1700000000 } }), {
          status: 200,
        })
      }
      if (urlStr.includes('/market_chart')) {
        return new Response(
          JSON.stringify({
            prices: [
              [1700000000000, 95000],
              [1700086400000, 96500],
            ],
          }),
          { status: 200 },
        )
      }
      if (urlStr.includes('/ohlc')) {
        return new Response(JSON.stringify([[1700000000000, 2600, 2650, 2580, 2630]]), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    }) as unknown as FetchLike

    const app = createApp(config, { fetchFn })

    const fiatRes = await app.request('/cg/fiat?vs=try,usd')
    expect(fiatRes.status).toBe(200)
    const fiatBody = (await fiatRes.json()) as CgFiatResponse
    expect(fiatBody.rates).toEqual({ try: 35.5, usd: 1 })

    const chartRes = await app.request('/cg/market-chart?id=tether-gold&vs=try&days=30')
    expect(chartRes.status).toBe(200)
    const chartBody = (await chartRes.json()) as CgMarketChartResponse
    expect(chartBody.prices).toHaveLength(2)

    const ohlcRes = await app.request('/cg/ohlc?id=tether-gold&vs=usd&days=30')
    expect(ohlcRes.status).toBe(200)
    const ohlcBody = (await ohlcRes.json()) as CgOhlcResponse
    expect(ohlcBody.candles).toEqual([[1700000000000, 2600, 2650, 2580, 2630]])
  })

  it('expires entries in TtlCache after ttlSeconds', () => {
    let nowMs = 1_000
    const cache = new TtlCache<string>({ now: () => nowMs })
    cache.set('k', 'v', 10)
    expect(cache.get('k')).toBe('v')
    nowMs += 10_000
    expect(cache.get('k')).toBeUndefined()
  })

  it('returns mapped CoinGecko usage on pro plan, caches for 60s, and strips extra fields', async () => {
    let nowMs = 1_700_000_000_000
    const apiKey = 'test-key-placeholder-pro'
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://pro-api.coingecko.com/api/v3/key')
      expect(init?.headers).toEqual({
        Accept: 'application/json',
        'x-cg-pro-api-key': apiKey,
      })
      return new Response(
        JSON.stringify({
          plan: 'Analyst',
          rate_limit_request_per_minute: 500,
          monthly_call_credit: 500_000,
          current_total_monthly_calls: 12_345,
          current_remaining_monthly_calls: 487_655,
          api_key: apiKey,
          api_key_name: 'slowmoney-prod',
          api_key_owner: 'internal-secret',
        }),
        { status: 200 },
      )
    }) as unknown as FetchLike

    const config = loadConfig({
      COINGECKO_KEY_TYPE: 'pro',
      COINGECKO_API_KEY: apiKey,
    })
    const app = createApp(config, { fetchFn, now: () => nowMs })

    const first = await app.request('/cg/usage')
    expect(first.status).toBe(200)
    expect(first.headers.get('X-Cache')).toBe('MISS')
    expect(first.headers.get('Cache-Control')).toBe('public, max-age=60')
    const firstText = await first.text()
    expect(firstText).not.toContain(apiKey)
    expect(firstText).not.toContain('api_key')
    expect(firstText).not.toContain('slowmoney-prod')
    expect(firstText).not.toContain('internal-secret')

    const firstBody = JSON.parse(firstText) as CgUsageResponse
    expect(firstBody).toEqual({
      keyType: 'pro',
      plan: 'Analyst',
      rateLimitPerMinute: 500,
      monthlyCredit: 500_000,
      usedThisMonth: 12_345,
      remainingThisMonth: 487_655,
      fetchedAt: new Date(1_700_000_000_000).toISOString(),
      cached: false,
    })

    // Second call within 60s should hit the cache
    nowMs += 30_000
    const second = await app.request('/cg/usage')
    expect(second.status).toBe(200)
    expect(second.headers.get('X-Cache')).toBe('HIT')
    expect(second.headers.get('Cache-Control')).toBe('public, max-age=60')
    const secondBody = (await second.json()) as CgUsageResponse
    expect(secondBody).toEqual({
      ...firstBody,
      cached: true,
    })
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // Advance past 60s TTL
    nowMs += 31_000
    const third = await app.request('/cg/usage')
    expect(third.status).toBe(200)
    expect(third.headers.get('X-Cache')).toBe('MISS')
    const thirdBody = (await third.json()) as CgUsageResponse
    expect(thirdBody.cached).toBe(false)
    expect(thirdBody.fetchedAt).toBe(new Date(nowMs).toISOString())
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('returns 200 with null fields and a note on demo key when upstream /key fails', async () => {
    let nowMs = 1_700_000_000_000
    const apiKey = 'test-key-placeholder-demo'
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.coingecko.com/api/v3/key')
      expect(init?.headers).toEqual({
        Accept: 'application/json',
        'x-cg-demo-api-key': apiKey,
      })
      return new Response(JSON.stringify({ error: `Unauthorized for key ${apiKey}` }), { status: 403 })
    }) as unknown as FetchLike

    const config = loadConfig({
      COINGECKO_KEY_TYPE: 'demo',
      COINGECKO_API_KEY: apiKey,
    })
    const app = createApp(config, { fetchFn, now: () => nowMs })

    const first = await app.request('/cg/usage')
    expect(first.status).toBe(200)
    expect(first.headers.get('X-Cache')).toBe('MISS')
    expect(first.headers.get('Cache-Control')).toBe('public, max-age=60')
    const firstText = await first.text()
    expect(firstText).not.toContain(apiKey)

    const firstBody = JSON.parse(firstText) as CgUsageResponse
    expect(firstBody).toEqual({
      keyType: 'demo',
      plan: null,
      rateLimitPerMinute: null,
      monthlyCredit: null,
      usedThisMonth: null,
      remainingThisMonth: null,
      fetchedAt: new Date(1_700_000_000_000).toISOString(),
      cached: false,
      note: expect.stringMatching(/paid plan.*developer dashboard/i),
    })
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // Subsequent call within 60s returns cached demo fallback
    nowMs += 15_000
    const second = await app.request('/cg/usage')
    expect(second.status).toBe(200)
    expect(second.headers.get('X-Cache')).toBe('HIT')
    const secondBody = (await second.json()) as CgUsageResponse
    expect(secondBody).toEqual({ ...firstBody, cached: true })
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('returns 503 UPSTREAM_NOT_CONFIGURED on GET /cg/usage when COINGECKO_API_KEY is missing', async () => {
    const fetchFn = vi.fn() as unknown as FetchLike
    const config = loadConfig({})
    const app = createApp(config, { fetchFn })

    const res = await app.request('/cg/usage')
    expect(res.status).toBe(503)
    const body = (await res.json()) as ApiErrorResponse
    expect(body.error.code).toBe('UPSTREAM_NOT_CONFIGURED')
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('propagates upstream error on pro key for GET /cg/usage without exposing the API key', async () => {
    const apiKey = 'test-key-placeholder-fail'
    const fetchFn = mockJsonFetch({ error: `Invalid key ${apiKey}` }, 401)
    const config = loadConfig({
      COINGECKO_KEY_TYPE: 'pro',
      COINGECKO_API_KEY: apiKey,
    })
    const app = createApp(config, { fetchFn })

    const res = await app.request('/cg/usage')
    expect(res.status).toBe(502)
    const rawText = await res.text()
    expect(rawText).not.toContain(apiKey)
    const body = JSON.parse(rawText) as ApiErrorResponse
    expect(body.error.code).toBe('UPSTREAM_ERROR')
  })
})
