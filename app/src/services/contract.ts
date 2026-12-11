/**
 * Client-side mirror of proxy/src/contract.ts.
 * Keep in sync with proxy/src/contract.ts and docs/proxy-api.md.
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

export interface HealthResponse {
  status: 'ok'
  uptimeSeconds: number
  services: {
    coingecko: boolean
    jupiter: boolean
    rpc: boolean
  }
}

export interface CgSimplePriceEntry {
  prices: Record<string, number>
  change24hPct: Record<string, number>
  lastUpdatedAt: number | null
}

export interface CgPricesResponse {
  ids: string[]
  vs: string[]
  prices: Record<string, CgSimplePriceEntry>
  cached: boolean
}

export interface CgFiatResponse {
  base: 'usd-coin'
  rates: Record<string, number>
  lastUpdatedAt: number | null
  cached: boolean
}

export type TimestampValuePoint = [timestampMs: number, value: number]

export interface CgMarketChartResponse {
  id: string
  vs: string
  days: string
  prices: TimestampValuePoint[]
  cached: boolean
}

export type OhlcDays = '1' | '7' | '14' | '30' | '90' | '180' | '365'
export type OhlcCandle = [timestampMs: number, open: number, high: number, low: number, close: number]

export interface CgOhlcResponse {
  id: string
  vs: string
  days: OhlcDays
  candles: OhlcCandle[]
  cached: boolean
}
