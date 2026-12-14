/**
 * Client-side mirror of proxy/src/contract.ts.
 * Keep in sync with proxy/src/contract.ts and docs/proxy-api.md.
 */

export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'ALREADY_FUNDED'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'FAUCET_DISABLED'
  | 'FAUCET_EMPTY'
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

/* GET /cg/wallet?address=<solana-address> */
export interface CgWalletHolding {
  /** Token mint address on Solana (or CoinGecko native placeholder address). */
  tokenAddress: string
  symbol: string
  name: string
  /** Token type reported by CoinGecko (e.g. "native", "spl"). */
  tokenType: string
  decimals: number | null
  /** CoinGecko coin ID when matched (useful for stable / gold / major classification). */
  coingeckoCoinId: string | null
  /** Human-readable token amount (falls back to balance_raw / 10^decimals when balance is null). */
  amount: number | null
  priceUsd: number | null
  valueUsd: number | null
  change24hPct: number | null
  /** Total liquidity reserve in USD across pools (helps classify liquid vs speculative holdings). */
  totalReserveUsd: number | null
}

export interface CgWalletResponse {
  address: string
  network: 'solana'
  totalValueUsd: number
  totalHoldings: number
  lastUpdatedAt: string | null
  page: number
  perPage: number
  holdings: CgWalletHolding[]
  cached: boolean
}

/* POST /faucet */
export interface FaucetRequestBody {
  address: string
}

export interface FaucetSentAmounts {
  usdc: string
  xaut0: string
  paxg: string
  sol: '0.03' | '0'
}

export interface FaucetResponse {
  signature: string
  sent: FaucetSentAmounts
}
