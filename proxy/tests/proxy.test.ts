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
  CgWalletPnlResponse,
  CgWalletResponse,
  HealthResponse,
  JsonRpcResponse,
  JupBuildResponse,
} from '../src/contract.js'
import { createApp } from '../src/create-app.js'
import type { FetchLike } from '../src/upstream.js'

const VALID_SOLANA_WALLET = '11111111111111111111111111111111'
const VALID_INPUT_MINT = 'So11111111111111111111111111111111111111112'
const VALID_OUTPUT_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

function mockJsonFetch(payload: unknown, status = 200): FetchLike {
  return vi.fn(async () => new Response(JSON.stringify(payload), { status })) as unknown as FetchLike
}

describe('Slow Money proxy', () => {
  it('sends the root URL to the static landing page', async () => {
    const app = createApp(loadConfig({}))
    const res = await app.request('/')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/index.html')
  })

  it('returns readiness flags from GET /health without exposing keys', async () => {
    const config = loadConfig({
      COINGECKO_API_KEY: 'test-key-placeholder',
      SOLANA_RPC_URL: 'https://rpc.example.test/devnet?token=placeholder-devnet',
      SOLANA_RPC_URL_MAINNET: 'https://rpc.example.test/mainnet?token=placeholder-mainnet',
    })
    const app = createApp(config, { now: () => 1_700_000_000_000 })

    const res = await app.request('/health')
    expect(res.status).toBe(200)
    const rawText = await res.text()
    expect(rawText).not.toContain('placeholder')
    const body = JSON.parse(rawText) as HealthResponse
    expect(body).toEqual({
      status: 'ok',
      uptimeSeconds: 0,
      services: {
        coingecko: true,
        jupiter: false,
        rpc: true,
        rpcMainnet: true,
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
    // Shared market data: the Vercel CDN may cache it as well (s-maxage).
    expect(first.headers.get('Cache-Control')).toBe('public, max-age=15, s-maxage=15')
    const firstBody = (await first.json()) as CgPricesResponse
    expect(firstBody.cached).toBe(false)
    expect(firstBody.prices['usd-coin']?.prices).toEqual({ try: 35.5, usd: 1 })

    const second = await app.request('/cg/prices?ids=usd-coin&vs=usd,try')
    expect(second.status).toBe(200)
    expect(second.headers.get('X-Cache')).toBe('HIT')
    expect(second.headers.get('Cache-Control')).toBe('public, max-age=15, s-maxage=15')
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

  it('maps GET /cg/wallet, caches for 60s, strips raw fields, and never exposes API keys', async () => {
    let nowMs = 1_700_000_000_000
    const apiKey = 'test-key-placeholder-wallet'
    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(
        `https://pro-api.coingecko.com/api/v3/onchain/wallets/${VALID_SOLANA_WALLET}/balances?networks=solana`,
      )
      expect(init?.headers).toEqual({
        Accept: 'application/json',
        'x-cg-pro-api-key': apiKey,
      })
      return new Response(
        JSON.stringify({
          data: {
            id: VALID_SOLANA_WALLET,
            type: 'wallet_balance',
            attributes: {
              wallet_address: VALID_SOLANA_WALLET,
              total_value_usd: '1425.5',
              total_holdings: 2,
              internal_secret_tag: 'should-not-leak',
              networks: [
                {
                  network: 'solana',
                  value_usd: '1425.5',
                  holdings: 2,
                  last_updated_at: '2026-09-09T04:53:53Z',
                },
              ],
              balances: [
                {
                  network: 'solana',
                  address: VALID_OUTPUT_MINT,
                  token_type: 'spl',
                  name: 'USD Coin',
                  symbol: 'USDC',
                  decimals: 6,
                  coingecko_coin_id: 'usd-coin',
                  balance_raw: '1250000000',
                  balance: '1250',
                  price_usd: '1.0',
                  value_usd: '1250.0',
                  h24_price_change_percentage: '0.01',
                  total_reserve_in_usd: '76309888.57',
                  raw_extra_field: 'strip-me',
                },
                {
                  network: 'solana',
                  address: VALID_INPUT_MINT,
                  token_type: 'native',
                  name: 'Solana',
                  symbol: 'SOL',
                  decimals: 9,
                  coingecko_coin_id: 'solana',
                  balance_raw: '1500000000',
                  balance: null,
                  price_usd: null,
                  value_usd: null,
                  h24_price_change_percentage: null,
                  total_reserve_in_usd: null,
                },
              ],
            },
          },
        }),
        { status: 200 },
      )
    }) as unknown as FetchLike

    const config = loadConfig({
      COINGECKO_KEY_TYPE: 'pro',
      COINGECKO_API_KEY: apiKey,
    })
    const app = createApp(config, { fetchFn, now: () => nowMs })

    const first = await app.request(`/cg/wallet?address=${VALID_SOLANA_WALLET}`)
    expect(first.status).toBe(200)
    expect(first.headers.get('X-Cache')).toBe('MISS')
    expect(first.headers.get('Cache-Control')).toBe('private, max-age=60')

    const firstText = await first.text()
    expect(firstText).not.toContain(apiKey)
    expect(firstText).not.toContain('should-not-leak')
    expect(firstText).not.toContain('strip-me')

    const firstBody = JSON.parse(firstText) as CgWalletResponse
    expect(firstBody).toEqual({
      address: VALID_SOLANA_WALLET,
      network: 'solana',
      totalValueUsd: 1425.5,
      totalHoldings: 2,
      lastUpdatedAt: '2026-09-09T04:53:53Z',
      page: 1,
      perPage: 50,
      holdings: [
        {
          tokenAddress: VALID_OUTPUT_MINT,
          symbol: 'USDC',
          name: 'USD Coin',
          tokenType: 'spl',
          decimals: 6,
          coingeckoCoinId: 'usd-coin',
          amount: 1250,
          priceUsd: 1,
          valueUsd: 1250,
          change24hPct: 0.01,
          totalReserveUsd: 76309888.57,
        },
        {
          tokenAddress: VALID_INPUT_MINT,
          symbol: 'SOL',
          name: 'Solana',
          tokenType: 'native',
          decimals: 9,
          coingeckoCoinId: 'solana',
          amount: 1.5,
          priceUsd: null,
          valueUsd: null,
          change24hPct: null,
          totalReserveUsd: null,
        },
      ],
      cached: false,
    })

    // Cache HIT within 60s
    nowMs += 30_000
    const second = await app.request(`/cg/wallet?address=${VALID_SOLANA_WALLET}`)
    expect(second.status).toBe(200)
    expect(second.headers.get('X-Cache')).toBe('HIT')
    const secondBody = (await second.json()) as CgWalletResponse
    expect(secondBody).toEqual({ ...firstBody, cached: true })
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // Cache MISS after 60s TTL
    nowMs += 31_000
    const third = await app.request(`/cg/wallet?address=${VALID_SOLANA_WALLET}`)
    expect(third.status).toBe(200)
    expect(third.headers.get('X-Cache')).toBe('MISS')
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('validates GET /cg/wallet parameters and returns 503 when key is unset', async () => {
    const fetchFn = vi.fn() as unknown as FetchLike
    const unconfiguredApp = createApp(loadConfig({}), { fetchFn })
    const missingKeyRes = await unconfiguredApp.request(`/cg/wallet?address=${VALID_SOLANA_WALLET}`)
    expect(missingKeyRes.status).toBe(503)
    expect(((await missingKeyRes.json()) as ApiErrorResponse).error.code).toBe('UPSTREAM_NOT_CONFIGURED')

    const app = createApp(loadConfig({ COINGECKO_API_KEY: 'test-key-placeholder-wallet-val' }), { fetchFn })

    const missingAddr = await app.request('/cg/wallet')
    expect(missingAddr.status).toBe(400)

    const badAddrValue = '0x9642b23ed1e01df1092b92641051881a322f5d4e'
    const invalidAddr = await app.request(`/cg/wallet?address=${badAddrValue}`)
    expect(invalidAddr.status).toBe(400)
    const invalidAddrText = await invalidAddr.text()
    expect(invalidAddrText).not.toContain(badAddrValue)

    const invalidPerPage = await app.request(`/cg/wallet?address=${VALID_SOLANA_WALLET}&per_page=101`)
    expect(invalidPerPage.status).toBe(400)

    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('maps GET /cg/wallet-pnl, caches for 300s, validates inputs, and returns 503 when unset', async () => {
    let nowMs = 1_700_000_000_000
    const apiKey = 'test-key-placeholder-pnl'

    const unconfiguredApp = createApp(loadConfig({}))
    const missingKeyRes = await unconfiguredApp.request(`/cg/wallet-pnl?address=${VALID_SOLANA_WALLET}`)
    expect(missingKeyRes.status).toBe(503)
    expect(((await missingKeyRes.json()) as ApiErrorResponse).error.code).toBe('UPSTREAM_NOT_CONFIGURED')

    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe(
        `https://pro-api.coingecko.com/api/v3/onchain/wallets/${VALID_SOLANA_WALLET}/pnl?networks=solana&sort=realized_pnl_usd_desc&page=2&per_page=25`,
      )
      expect(init?.headers).toEqual({
        Accept: 'application/json',
        'x-cg-pro-api-key': apiKey,
      })
      return new Response(
        JSON.stringify({
          data: {
            id: VALID_SOLANA_WALLET,
            type: 'wallet_pnl',
            attributes: {
              wallet_address: VALID_SOLANA_WALLET,
              total_realized_pnl_usd: '-412.75',
              total_unrealized_pnl_usd: '85.2',
              total_tokens: 1,
              extra_debug: 'do-not-expose',
              token_stats: [
                {
                  network: 'solana',
                  address: VALID_INPUT_MINT,
                  name: 'Wrapped SOL',
                  symbol: 'SOL',
                  decimals: 9,
                  realized_pnl_usd: '-412.75',
                  unrealized_pnl_usd: null,
                  average_buy_price_usd: '180.5',
                  average_sell_price_usd: '162.1',
                  total_buy_count: 4,
                  total_sell_count: 3,
                  total_buy_token_amount: '10',
                  total_sell_token_amount: '8.5',
                  total_buy_usd: '1805',
                  total_sell_usd: '1392.25',
                },
              ],
            },
          },
        }),
        { status: 200 },
      )
    }) as unknown as FetchLike

    const app = createApp(
      loadConfig({
        COINGECKO_KEY_TYPE: 'pro',
        COINGECKO_API_KEY: apiKey,
      }),
      { fetchFn, now: () => nowMs },
    )

    // Validation 400s
    expect((await app.request('/cg/wallet-pnl?address=not-valid')).status).toBe(400)
    expect((await app.request(`/cg/wallet-pnl?address=${VALID_SOLANA_WALLET}&sort=bad_sort`)).status).toBe(400)
    expect((await app.request(`/cg/wallet-pnl?address=${VALID_SOLANA_WALLET}&per_page=301`)).status).toBe(400)
    expect(fetchFn).not.toHaveBeenCalled()

    const queryPath = `/cg/wallet-pnl?address=${VALID_SOLANA_WALLET}&sort=realized_pnl_usd_desc&page=2&per_page=25`
    const first = await app.request(queryPath)
    expect(first.status).toBe(200)
    expect(first.headers.get('X-Cache')).toBe('MISS')
    expect(first.headers.get('Cache-Control')).toBe('private, max-age=300')
    const firstText = await first.text()
    expect(firstText).not.toContain(apiKey)
    expect(firstText).not.toContain('do-not-expose')

    const firstBody = JSON.parse(firstText) as CgWalletPnlResponse
    expect(firstBody).toEqual({
      address: VALID_SOLANA_WALLET,
      network: 'solana',
      totalRealizedPnlUsd: -412.75,
      totalUnrealizedPnlUsd: 85.2,
      totalTokens: 1,
      page: 2,
      perPage: 25,
      tokens: [
        {
          tokenAddress: VALID_INPUT_MINT,
          symbol: 'SOL',
          name: 'Wrapped SOL',
          decimals: 9,
          realizedPnlUsd: -412.75,
          unrealizedPnlUsd: null,
          averageBuyPriceUsd: 180.5,
          averageSellPriceUsd: 162.1,
          buyCount: 4,
          sellCount: 3,
          totalBuyUsd: 1805,
          totalSellUsd: 1392.25,
        },
      ],
      cached: false,
    })

    // Cache HIT within 300s
    nowMs += 200_000
    const second = await app.request(queryPath)
    expect(second.headers.get('X-Cache')).toBe('HIT')
    expect(fetchFn).toHaveBeenCalledTimes(1)

    // Cache MISS after 300s
    nowMs += 101_000
    const third = await app.request(queryPath)
    expect(third.headers.get('X-Cache')).toBe('MISS')
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('forwards allowlisted POST /rpc requests to devnet and mainnet without caching or leaking RPC URLs', async () => {
    const devnetUrl = 'https://rpc.example.test/devnet?api-key=test-key-placeholder-devnet'
    const mainnetUrl = 'https://rpc.example.test/mainnet?api-key=test-key-placeholder-mainnet'

    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url)
      const sentBody = JSON.parse(String(init?.body)) as { method: string; id: number }
      if (target === devnetUrl) {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: sentBody.id, result: { value: 42 } }), {
          status: 200,
        })
      }
      if (target === mainnetUrl) {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: sentBody.id, result: { value: 999 } }), {
          status: 200,
        })
      }
      return new Response('{}', { status: 404 })
    }) as unknown as FetchLike

    const app = createApp(
      loadConfig({
        SOLANA_RPC_URL: devnetUrl,
        SOLANA_RPC_URL_MAINNET: mainnetUrl,
        ALLOWED_ORIGINS: 'https://app.slowmoney.test',
      }),
      { fetchFn },
    )

    const devnetRes = await app.request('/rpc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://app.slowmoney.test',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [VALID_SOLANA_WALLET] }),
    })
    expect(devnetRes.status).toBe(200)
    expect(devnetRes.headers.get('Cache-Control')).toBe('no-store')
    expect(devnetRes.headers.get('Access-Control-Allow-Origin')).toBe('https://app.slowmoney.test')
    expect(devnetRes.headers.get('X-RateLimit-Limit')).toBe('300')
    expect(devnetRes.headers.get('X-RateLimit-Remaining')).toBe('299')
    const devnetText = await devnetRes.text()
    expect(devnetText).not.toContain(devnetUrl)
    expect(devnetText).not.toContain('placeholder-devnet')
    expect(JSON.parse(devnetText) as JsonRpcResponse).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: { value: 42 },
    })

    // Repeated call must not be cached
    const devnetRes2 = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'getBalance', params: [VALID_SOLANA_WALLET] }),
    })
    expect(devnetRes2.status).toBe(200)
    expect(fetchFn).toHaveBeenCalledTimes(2)

    // Mainnet routing
    const mainnetRes = await app.request('/rpc?cluster=mainnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'getLatestBlockhash' }),
    })
    expect(mainnetRes.status).toBe(200)
    expect(mainnetRes.headers.get('Cache-Control')).toBe('no-store')
    const mainnetText = await mainnetRes.text()
    expect(mainnetText).not.toContain(mainnetUrl)
    expect(mainnetText).not.toContain('placeholder-mainnet')
    expect(JSON.parse(mainnetText) as JsonRpcResponse).toEqual({
      jsonrpc: '2.0',
      id: 3,
      result: { value: 999 },
    })
    // Jar activity read-only methods (getSignaturesForAddress + getTransaction) are allowlisted
    for (const [id, method] of [
      [4, 'getSignaturesForAddress'],
      [5, 'getTransaction'],
    ] as const) {
      const res = await app.request('/rpc?cluster=devnet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params: [VALID_SOLANA_WALLET] }),
      })
      expect(res.status).toBe(200)
      expect((await res.json()) as JsonRpcResponse).toEqual({
        jsonrpc: '2.0',
        id,
        result: { value: 42 },
      })
    }
    expect(fetchFn).toHaveBeenCalledTimes(5)
  })

  it('rejects disallowed POST /rpc methods, batches, oversized payloads, unconfigured clusters, and redacts RPC URLs in errors', async () => {
    const devnetUrl = 'https://rpc.example.test/devnet?api-key=test-key-placeholder-secret'
    const fetchFn = vi.fn(async () => {
      return new Response(JSON.stringify({ error: `Bad request to ${devnetUrl}` }), { status: 400 })
    }) as unknown as FetchLike

    // Missing devnet & mainnet URLs -> 503
    const unconfiguredApp = createApp(loadConfig({}), { fetchFn })
    const noDevnet = await unconfiguredApp.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance' }),
    })
    expect(noDevnet.status).toBe(503)
    expect(((await noDevnet.json()) as ApiErrorResponse).error.code).toBe('UPSTREAM_NOT_CONFIGURED')

    const noMainnet = await unconfiguredApp.request('/rpc?cluster=mainnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance' }),
    })
    expect(noMainnet.status).toBe(503)
    expect(((await noMainnet.json()) as ApiErrorResponse).error.code).toBe('UPSTREAM_NOT_CONFIGURED')

    const app = createApp(loadConfig({ SOLANA_RPC_URL: devnetUrl }), { fetchFn })

    // Invalid cluster -> 400
    const badCluster = await app.request('/rpc?cluster=testnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance' }),
    })
    expect(badCluster.status).toBe(400)

    // Disallowed method -> 400
    const disallowedMethod = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'requestAirdrop', params: [VALID_SOLANA_WALLET, 1000] }),
    })
    expect(disallowedMethod.status).toBe(400)
    expect(((await disallowedMethod.json()) as ApiErrorResponse).error.code).toBe('BAD_REQUEST')

    // Batch array -> 400
    const batchReq = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'getBalance' }]),
    })
    expect(batchReq.status).toBe(400)

    // Invalid JSON-RPC version -> 400
    const badVersion = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '1.0', id: 1, method: 'getBalance' }),
    })
    expect(badVersion.status).toBe(400)

    // Oversized body (> 64 KB) -> 413
    const hugeBody = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'sendTransaction',
      params: ['a'.repeat(70_000)],
    })
    const oversized = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeBody,
    })
    expect(oversized.status).toBe(413)
    expect(((await oversized.json()) as ApiErrorResponse).error.code).toBe('PAYLOAD_TOO_LARGE')
    expect(fetchFn).not.toHaveBeenCalled()

    // Upstream 400 echoing RPC URL must be redacted
    const upstreamErr = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [VALID_SOLANA_WALLET] }),
    })
    expect(upstreamErr.status).toBe(400)
    const errText = await upstreamErr.text()
    expect(errText).not.toContain(devnetUrl)
    expect(errText).not.toContain('placeholder-secret')
  })

  it('forwards allowlisted GET /jup/build requests with ExactIn, no caching, and never leaks JUPITER_API_KEY', async () => {
    const jupKey = 'test-key-placeholder-jup'
    const mockBuildPayload: JupBuildResponse = {
      inputMint: VALID_INPUT_MINT,
      outputMint: VALID_OUTPUT_MINT,
      inAmount: '1000000000',
      outAmount: '180000000',
      otherAmountThreshold: '179100000',
      swapMode: 'ExactIn',
      slippageBps: 50,
      setupInstructions: [],
      swapInstruction: {
        programId: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
        accounts: [],
        data: 'AQID',
      },
      cleanupInstruction: null,
      addressesByLookupTableAddress: {},
    }

    const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const parsed = new URL(String(url))
      expect(parsed.origin).toBe('https://api.jup.ag')
      expect(parsed.pathname).toBe('/swap/v2/build')
      expect(parsed.searchParams.get('inputMint')).toBe(VALID_INPUT_MINT)
      expect(parsed.searchParams.get('outputMint')).toBe(VALID_OUTPUT_MINT)
      expect(parsed.searchParams.get('amount')).toBe('1000000000')
      expect(parsed.searchParams.get('taker')).toBe(VALID_SOLANA_WALLET)
      expect(parsed.searchParams.get('slippageBps')).toBe('50')
      expect(parsed.searchParams.get('maxAccounts')).toBe('40')
      expect(parsed.searchParams.get('maxBytes')).toBe('1100')
      expect(parsed.searchParams.has('swapMode')).toBe(false)
      expect(init?.headers).toEqual({
        Accept: 'application/json',
        'x-api-key': jupKey,
      })
      return new Response(JSON.stringify(mockBuildPayload), { status: 200 })
    }) as unknown as FetchLike

    const app = createApp(
      loadConfig({
        JUPITER_API_KEY: jupKey,
        ALLOWED_ORIGINS: 'https://app.slowmoney.test',
      }),
      { fetchFn },
    )

    const path = `/jup/build?inputMint=${VALID_INPUT_MINT}&outputMint=${VALID_OUTPUT_MINT}&amount=1000000000&taker=${VALID_SOLANA_WALLET}&slippageBps=50&maxAccounts=40&maxBytes=1100&swapMode=ExactIn`
    const first = await app.request(path, {
      headers: { Origin: 'https://app.slowmoney.test' },
    })
    expect(first.status).toBe(200)
    expect(first.headers.get('Cache-Control')).toBe('no-store')
    expect(first.headers.get('Access-Control-Allow-Origin')).toBe('https://app.slowmoney.test')
    expect(first.headers.get('X-RateLimit-Limit')).toBe('300')
    expect(first.headers.get('X-RateLimit-Remaining')).toBe('299')
    const rawText = await first.text()
    expect(rawText).not.toContain(jupKey)
    expect(JSON.parse(rawText) as JupBuildResponse).toEqual(mockBuildPayload)

    // Must not cache
    const second = await app.request(path)
    expect(second.status).toBe(200)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('validates GET /jup/build query params, returns 503 when unset, and redacts API key on upstream errors', async () => {
    const fetchFn = vi.fn() as unknown as FetchLike
    const unconfiguredApp = createApp(loadConfig({}), { fetchFn })
    const validPath = `/jup/build?inputMint=${VALID_INPUT_MINT}&outputMint=${VALID_OUTPUT_MINT}&amount=1000&taker=${VALID_SOLANA_WALLET}`

    const missingKey = await unconfiguredApp.request(validPath)
    expect(missingKey.status).toBe(503)
    expect(((await missingKey.json()) as ApiErrorResponse).error.code).toBe('UPSTREAM_NOT_CONFIGURED')

    const jupKey = 'test-key-placeholder-jup-err'
    const errorFetch = mockJsonFetch({ error: `Rejected request for key ${jupKey}` }, 400)
    const app = createApp(loadConfig({ JUPITER_API_KEY: jupKey }), { fetchFn: errorFetch })

    // Invalid mints / taker
    expect(
      (
        await app.request(
          `/jup/build?inputMint=bad&outputMint=${VALID_OUTPUT_MINT}&amount=100&taker=${VALID_SOLANA_WALLET}`,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await app.request(
          `/jup/build?inputMint=${VALID_INPUT_MINT}&outputMint=bad&amount=100&taker=${VALID_SOLANA_WALLET}`,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await app.request(
          `/jup/build?inputMint=${VALID_INPUT_MINT}&outputMint=${VALID_OUTPUT_MINT}&amount=100&taker=bad`,
        )
      ).status,
    ).toBe(400)

    // Invalid amount
    expect((await app.request(`${validPath.replace('amount=1000', 'amount=0')}`)).status).toBe(400)
    expect((await app.request(`${validPath.replace('amount=1000', 'amount=-5')}`)).status).toBe(400)
    expect((await app.request(`${validPath.replace('amount=1000', 'amount=12.5')}`)).status).toBe(400)

    // Invalid slippageBps / maxAccounts / swapMode / unknown param
    expect((await app.request(`${validPath}&slippageBps=0`)).status).toBe(400)
    expect((await app.request(`${validPath}&slippageBps=1001`)).status).toBe(400)
    expect((await app.request(`${validPath}&maxAccounts=0`)).status).toBe(400)
    expect((await app.request(`${validPath}&maxAccounts=65`)).status).toBe(400)
    expect((await app.request(`${validPath}&swapMode=ExactOut`)).status).toBe(400)
    expect((await app.request(`${validPath}&platformFeeBps=50`)).status).toBe(400)
    expect(errorFetch).not.toHaveBeenCalled()

    // Upstream 400 error must redact JUPITER_API_KEY
    const upstreamBad = await app.request(validPath)
    expect(upstreamBad.status).toBe(400)
    expect(upstreamBad.headers.get('Cache-Control')).toBe('no-store')
    const errText = await upstreamBad.text()
    expect(errText).not.toContain(jupKey)
  })

  it('enforces per-IP rate limiting across /rpc and /jup/build', async () => {
    const fetchFn = mockJsonFetch({ jsonrpc: '2.0', id: 1, result: 123 })
    const app = createApp(
      loadConfig({
        RATE_LIMIT_PER_MIN: '2',
        SOLANA_RPC_URL: 'https://rpc.example.test/devnet?token=placeholder-rl',
        JUPITER_API_KEY: 'test-key-placeholder-rl',
      }),
      { fetchFn },
    )

    const rpcRes = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [VALID_SOLANA_WALLET] }),
    })
    expect(rpcRes.status).toBe(200)
    expect(rpcRes.headers.get('X-RateLimit-Remaining')).toBe('1')

    const jupRes = await app.request(
      `/jup/build?inputMint=${VALID_INPUT_MINT}&outputMint=${VALID_OUTPUT_MINT}&amount=1000&taker=${VALID_SOLANA_WALLET}`,
      { headers: { 'x-forwarded-for': '203.0.113.10' } },
    )
    expect(jupRes.status).toBe(200)
    expect(jupRes.headers.get('X-RateLimit-Remaining')).toBe('0')

    const blockedRpc = await app.request('/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'getBalance', params: [VALID_SOLANA_WALLET] }),
    })
    expect(blockedRpc.status).toBe(429)
    expect(((await blockedRpc.json()) as ApiErrorResponse).error.code).toBe('RATE_LIMITED')
  })
})
