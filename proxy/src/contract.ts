/**
 * Shared API contract between the Slow Money mobile app and the proxy.
 * Any change here MUST be reflected in docs/proxy-api.md in the same PR.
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
    rpcMainnet: boolean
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

/* -------------------------------------------------------------------------- */
/* GET /cg/wallet?address=<solana-address>                                    */
/* Upstream: GET /onchain/wallets/{address}/balances?networks=solana          */
/* -------------------------------------------------------------------------- */

export interface CgWalletQuery {
  /** Solana wallet address (base58, 32-44 chars). */
  address: string
  /** Page number (>= 1). Defaults to 1. */
  page?: number
  /** Results per page (1..100). Defaults to 50. */
  per_page?: number
}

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

/* -------------------------------------------------------------------------- */
/* GET /cg/wallet-pnl?address=<solana-address>                                */
/* Upstream: GET /onchain/wallets/{address}/pnl?networks=solana               */
/* -------------------------------------------------------------------------- */

export const ALLOWED_WALLET_PNL_SORTS = [
  'realized_pnl_usd_desc',
  'unrealized_pnl_usd_desc',
  'total_buy_usd_desc',
  'total_sell_usd_desc',
] as const
export type WalletPnlSort = (typeof ALLOWED_WALLET_PNL_SORTS)[number]

export interface CgWalletPnlQuery {
  /** Solana wallet address (base58, 32-44 chars). */
  address: string
  /** Optional sort order for token stats. */
  sort?: WalletPnlSort
  /** Page number (>= 1). Defaults to 1. */
  page?: number
  /** Results per page (1..300). Defaults to 100. */
  per_page?: number
}

export interface CgWalletPnlTokenStat {
  tokenAddress: string
  symbol: string
  name: string
  decimals: number | null
  realizedPnlUsd: number | null
  unrealizedPnlUsd: number | null
  averageBuyPriceUsd: number | null
  averageSellPriceUsd: number | null
  buyCount: number
  sellCount: number
  totalBuyUsd: number | null
  totalSellUsd: number | null
}

export interface CgWalletPnlResponse {
  address: string
  network: 'solana'
  totalRealizedPnlUsd: number
  totalUnrealizedPnlUsd: number
  totalTokens: number
  page: number
  perPage: number
  tokens: CgWalletPnlTokenStat[]
  cached: boolean
}

/* -------------------------------------------------------------------------- */
/* POST /rpc?cluster=devnet|mainnet                                           */
/* Upstream: POST SOLANA_RPC_URL (devnet) or SOLANA_RPC_URL_MAINNET (mainnet) */
/* -------------------------------------------------------------------------- */

export const ALLOWED_RPC_CLUSTERS = ['devnet', 'mainnet'] as const
export type RpcCluster = (typeof ALLOWED_RPC_CLUSTERS)[number]

export const ALLOWED_RPC_METHODS = [
  'getAccountInfo',
  'getMultipleAccounts',
  'getBalance',
  'getTokenAccountBalance',
  'getTokenAccountsByOwner',
  'getProgramAccounts',
  'getLatestBlockhash',
  'getSignatureStatuses',
  'getSignaturesForAddress',
  'getTransaction',
  'getMinimumBalanceForRentExemption',
  'getFeeForMessage',
  'simulateTransaction',
  'sendTransaction',
] as const
export type AllowedRpcMethod = (typeof ALLOWED_RPC_METHODS)[number]

export type JsonRpcId = string | number | null

export interface RpcQuery {
  /** Target Solana cluster. Defaults to "devnet". */
  cluster?: RpcCluster
}

export interface RpcRequestBody {
  jsonrpc: '2.0'
  id: JsonRpcId
  method: AllowedRpcMethod
  params?: unknown[] | Record<string, unknown>
}

export interface JsonRpcErrorObject {
  code: number
  message: string
  data?: unknown
}

export interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: JsonRpcId
  result?: unknown
  error?: JsonRpcErrorObject
}

/* -------------------------------------------------------------------------- */
/* GET /jup/build                                                             */
/* Upstream: GET {JUPITER_API_BASE}/swap/v2/build (ExactIn only)              */
/* -------------------------------------------------------------------------- */

export interface JupBuildQuery {
  /** Base58 input token mint address. */
  inputMint: string
  /** Base58 output token mint address. */
  outputMint: string
  /** Positive integer input amount in smallest token unit (raw u64/u128 string). */
  amount: string
  /** Base58 taker wallet public key. */
  taker: string
  /** Slippage tolerance in basis points (integer 1..1000). */
  slippageBps?: number
  /** Maximum accounts allowed in the swap route (integer 1..64). */
  maxAccounts?: number
  /** Swap mode; only "ExactIn" is accepted. */
  swapMode?: 'ExactIn'
}

export interface JupInstructionAccount {
  pubkey: string
  isSigner: boolean
  isWritable: boolean
}

export interface JupInstruction {
  programId: string
  accounts: JupInstructionAccount[]
  data: string
}

export interface JupBuildResponse {
  inputMint?: string
  outputMint?: string
  inAmount?: string
  outAmount?: string
  otherAmountThreshold?: string
  swapMode?: string
  slippageBps?: number
  priceImpactPct?: string
  routePlan?: unknown[]
  computeBudgetInstructions?: JupInstruction[]
  setupInstructions?: JupInstruction[]
  swapInstruction?: JupInstruction
  cleanupInstruction?: JupInstruction | null
  otherInstructions?: JupInstruction[]
  tipInstruction?: JupInstruction | null
  addressesByLookupTableAddress?: Record<string, string[]>
  transactionVersion?: number
  computeUnitPrice?: string
  blockhashWithMetadata?: {
    blockhash?: number[] | string
    lastValidBlockHeight?: number
  }
  [key: string]: unknown
}

/* -------------------------------------------------------------------------- */
/* POST /faucet                                                               */
/* Devnet-only test-token faucet (100 USDC, 0.05 XAUt0, 0.05 PAXG, opt SOL)   */
/* -------------------------------------------------------------------------- */

export interface FaucetRequestBody {
  /** Base58 Solana wallet address to fund on devnet. */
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
