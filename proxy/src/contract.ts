/**
 * Shared API contract between the Slow Money mobile app and the proxy.
 * Any change here MUST be reflected in docs/proxy-api.md in the same PR.
 */

export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UPSTREAM_NOT_CONFIGURED'
  | 'UPSTREAM_BAD_REQUEST'
  | 'UPSTREAM_RATE_LIMITED'
  | 'UPSTREAM_ERROR'
  | 'UPSTREAM_TIMEOUT'
  | 'INTERNAL_ERROR'

export interface ApiErrorResponse {
  error: {
    code: ApiErrorCode
    message: string
  }
}

/* -------------------------------------------------------------------------- */
/* GET /health                                                                */
/* -------------------------------------------------------------------------- */

export interface HealthResponse {
  status: 'ok'
  uptimeSeconds: number
  services: {
    coingecko: boolean
    jupiter: boolean
    rpc: boolean
  }
}

/* -------------------------------------------------------------------------- */
/* GET /cg/prices?ids=usd-coin,tether-gold&vs=usd,try                         */
/* Upstream: GET /simple/price?ids=...&vs_currencies=...                      */
/* -------------------------------------------------------------------------- */

export interface CgPricesQuery {
  /** Comma-separated CoinGecko coin IDs (e.g. "usd-coin,tether-gold,pax-gold"). */
  ids: string
  /** Comma-separated quote currencies (defaults to "usd,try"). */
  vs?: string
}

export interface CgSimplePriceEntry {
  /** Map of quote currency code (e.g. "usd", "try") to spot price. */
  prices: Record<string, number>
  /** Map of quote currency code to 24h percentage change when available. */
  change24hPct: Record<string, number>
  /** Unix timestamp (seconds) reported by CoinGecko, or null. */
  lastUpdatedAt: number | null
}

export interface CgPricesResponse {
  ids: string[]
  vs: string[]
  prices: Record<string, CgSimplePriceEntry>
  cached: boolean
}

/* -------------------------------------------------------------------------- */
/* GET /cg/fiat?vs=try,usd,eur                                                */
/* Upstream: GET /simple/price?ids=usd-coin&vs_currencies={vs}                */
/* -------------------------------------------------------------------------- */

export interface CgFiatQuery {
  /** Comma-separated fiat currency codes (defaults to "try,usd,eur"). */
  vs?: string
}

export interface CgFiatResponse {
  base: 'usd-coin'
  rates: Record<string, number>
  lastUpdatedAt: number | null
  cached: boolean
}

/* -------------------------------------------------------------------------- */
/* GET /cg/market-chart?id=tether-gold&vs=try&days=30                         */
/* Upstream: GET /coins/{id}/market_chart?vs_currency={vs}&days={days}        */
/* -------------------------------------------------------------------------- */

export interface CgMarketChartQuery {
  /** CoinGecko coin ID (e.g. "tether-gold", "usd-coin"). */
  id: string
  /** Quote currency code (defaults to "try"). */
  vs?: string
  /** Lookback window in days (e.g. "1", "7", "30", "90", "365"). Defaults to "30". */
  days?: string
}

export type TimestampValuePoint = [timestampMs: number, value: number]

export interface CgMarketChartResponse {
  id: string
  vs: string
  days: string
  prices: TimestampValuePoint[]
  cached: boolean
}

/* -------------------------------------------------------------------------- */
/* GET /cg/ohlc?id=tether-gold&vs=usd&days=30                                 */
/* Upstream: GET /coins/{id}/ohlc?vs_currency={vs}&days={days}                */
/* -------------------------------------------------------------------------- */

export const ALLOWED_OHLC_DAYS = ['1', '7', '14', '30', '90', '180', '365'] as const
export type OhlcDays = (typeof ALLOWED_OHLC_DAYS)[number]

export interface CgOhlcQuery {
  /** CoinGecko coin ID. */
  id: string
  /** Quote currency code (defaults to "usd"). */
  vs?: string
  /** Allowed CoinGecko OHLC windows: 1, 7, 14, 30, 90, 180, 365. Defaults to "30". */
  days?: OhlcDays
}

export type OhlcCandle = [timestampMs: number, open: number, high: number, low: number, close: number]

export interface CgOhlcResponse {
  id: string
  vs: string
  days: OhlcDays
  candles: OhlcCandle[]
  cached: boolean
}

/* -------------------------------------------------------------------------- */
/* GET /cg/usage                                                              */
/* Upstream: GET /key                                                         */
/* -------------------------------------------------------------------------- */

export interface CgUsageResponse {
  keyType: 'demo' | 'pro'
  plan: string | null
  rateLimitPerMinute: number | null
  monthlyCredit: number | null
  usedThisMonth: number | null
  remainingThisMonth: number | null
  fetchedAt: string
  cached: boolean
  note?: string
}
