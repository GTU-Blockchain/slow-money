import { z } from 'zod'

export const COINGECKO_DEMO_BASE = 'https://api.coingecko.com/api/v3'
export const COINGECKO_PRO_BASE = 'https://pro-api.coingecko.com/api/v3'
export const DEFAULT_JUPITER_BASE = 'https://api.jup.ag'
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 8_000

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

const optionalTrimmedString = z.preprocess(emptyToUndefined, z.string().min(1).optional())

const optionalHttpUrl = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .url()
    .refine((url) => url.startsWith('http://') || url.startsWith('https://'), {
      message: 'must use http:// or https://',
    })
    .optional(),
)

const positiveInt = (defaultValue: number, max?: number) => {
  let schema = z.coerce.number().int().min(1)
  if (max !== undefined) {
    schema = schema.max(max)
  }
  return z.preprocess(emptyToUndefined, schema.default(defaultValue))
}

const envSchema = z.object({
  PORT: positiveInt(8787, 65535),
  ALLOWED_ORIGINS: z.string().optional().default(''),
  RATE_LIMIT_PER_MIN: positiveInt(300),
  COINGECKO_KEY_TYPE: z.preprocess(emptyToUndefined, z.enum(['demo', 'pro']).default('demo')),
  COINGECKO_API_BASE: optionalHttpUrl,
  COINGECKO_API_KEY: optionalTrimmedString,
  JUPITER_API_BASE: optionalHttpUrl,
  JUPITER_API_KEY: optionalTrimmedString,
  SOLANA_RPC_URL: optionalHttpUrl,
  SOLANA_RPC_URL_MAINNET: optionalHttpUrl,
  FAUCET_SECRET_KEY: optionalTrimmedString,
  CACHE_TTL_PRICES: positiveInt(15),
  CACHE_TTL_FIAT: positiveInt(300),
  CACHE_TTL_MARKET_CHART: positiveInt(1800),
  CACHE_TTL_OHLC: positiveInt(1800),
  UPSTREAM_TIMEOUT_MS: positiveInt(DEFAULT_UPSTREAM_TIMEOUT_MS),
})

export type CoinGeckoKeyType = 'demo' | 'pro'
export type CoinGeckoAuthHeader = 'x-cg-demo-api-key' | 'x-cg-pro-api-key'

export interface ProxyConfig {
  port: number
  allowedOrigins: string[]
  rateLimitPerMin: number
  coingeckoKeyType: CoinGeckoKeyType
  coingeckoApiBase: string
  coingeckoAuthHeader: CoinGeckoAuthHeader
  coingeckoApiKey: string | undefined
  jupiterApiBase: string
  jupiterApiKey: string | undefined
  solanaRpcUrl: string | undefined
  solanaRpcUrlMainnet: string | undefined
  /** Parsed 64-byte Ed25519 keypair for the devnet-only test-token faucet, or undefined if unset/invalid. */
  faucetSecretKey: Uint8Array | undefined
  cacheTtlPrices: number
  cacheTtlFiat: number
  cacheTtlMarketChart: number
  cacheTtlOhlc: number
  upstreamTimeoutMs: number
}

function stripTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, '')
}

function parseOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)
}

/**
 * Parses a solana-keygen 64-byte JSON array without ever throwing or echoing secret bytes.
 * Returns undefined when unset or malformed so the server still starts and POST /faucet returns 503.
 */
function parseFaucetSecretKey(raw: string | undefined): Uint8Array | undefined {
  if (!raw) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length !== 64 ||
    !parsed.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 255)
  ) {
    return undefined
  }
  return Uint8Array.from(parsed)
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ProxyConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    // Only include field names and validation reasons; never echo env values/secrets.
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`).join('; ')
    throw new Error(`Invalid proxy configuration: ${details}`)
  }

  const data = parsed.data
  const defaultCgBase = data.COINGECKO_KEY_TYPE === 'pro' ? COINGECKO_PRO_BASE : COINGECKO_DEMO_BASE
  const coingeckoApiBase = stripTrailingSlashes(data.COINGECKO_API_BASE ?? defaultCgBase)
  const coingeckoAuthHeader: CoinGeckoAuthHeader =
    data.COINGECKO_KEY_TYPE === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'

  return {
    port: data.PORT,
    allowedOrigins: parseOrigins(data.ALLOWED_ORIGINS),
    rateLimitPerMin: data.RATE_LIMIT_PER_MIN,
    coingeckoKeyType: data.COINGECKO_KEY_TYPE,
    coingeckoApiBase,
    coingeckoAuthHeader,
    coingeckoApiKey: data.COINGECKO_API_KEY,
    jupiterApiBase: stripTrailingSlashes(data.JUPITER_API_BASE ?? DEFAULT_JUPITER_BASE),
    jupiterApiKey: data.JUPITER_API_KEY,
    solanaRpcUrl: data.SOLANA_RPC_URL,
    solanaRpcUrlMainnet: data.SOLANA_RPC_URL_MAINNET,
    faucetSecretKey: parseFaucetSecretKey(data.FAUCET_SECRET_KEY),
    cacheTtlPrices: data.CACHE_TTL_PRICES,
    cacheTtlFiat: data.CACHE_TTL_FIAT,
    cacheTtlMarketChart: data.CACHE_TTL_MARKET_CHART,
    cacheTtlOhlc: data.CACHE_TTL_OHLC,
    upstreamTimeoutMs: data.UPSTREAM_TIMEOUT_MS,
  }
}
