import {
  ALLOWED_OHLC_DAYS,
  ALLOWED_RPC_CLUSTERS,
  ALLOWED_WALLET_PNL_SORTS,
  type OhlcDays,
  type RpcCluster,
  type WalletPnlSort,
} from './contract.js'
import { ProxyError } from './errors.js'

const COINGECKO_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/
const CURRENCY_CODE_RE = /^[a-z]{2,10}$/
const MARKET_CHART_DAYS_RE = /^([1-9]\d{0,2}|max)$/
const SOLANA_BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const POSITIVE_INT_STRING_RE = /^[1-9]\d{0,38}$/
const STRICT_UINT_RE = /^\d+$/

export function parseCoinGeckoId(raw: string | undefined, fieldName = 'id'): string {
  const id = raw?.trim().toLowerCase()
  if (!id) {
    throw new ProxyError(400, 'BAD_REQUEST', `${fieldName} query parameter is required`)
  }
  if (!COINGECKO_ID_RE.test(id)) {
    throw new ProxyError(400, 'BAD_REQUEST', `Invalid CoinGecko coin ID: ${id.slice(0, 64)}`)
  }
  return id
}

export function parseCoinGeckoIdList(raw: string | undefined, maxCount = 20): string[] {
  if (!raw || raw.trim().length === 0) {
    throw new ProxyError(400, 'BAD_REQUEST', 'ids query parameter is required')
  }

  const seen = new Set<string>()
  const ids: string[] = []

  for (const part of raw.split(',')) {
    const id = part.trim().toLowerCase()
    if (!id) continue
    if (!COINGECKO_ID_RE.test(id)) {
      throw new ProxyError(400, 'BAD_REQUEST', `Invalid CoinGecko coin ID: ${id.slice(0, 64)}`)
    }
    if (!seen.has(id)) {
      seen.add(id)
      ids.push(id)
    }
  }

  if (ids.length === 0) {
    throw new ProxyError(400, 'BAD_REQUEST', 'ids query parameter must contain at least one coin ID')
  }

  if (ids.length > maxCount) {
    throw new ProxyError(400, 'BAD_REQUEST', `Too many coin IDs (maximum ${maxCount} per request)`)
  }

  return ids
}

export function parseCurrencyList(raw: string | undefined, defaultCsv = 'usd,try'): string[] {
  const effective = raw && raw.trim().length > 0 ? raw : defaultCsv
  const seen = new Set<string>()
  const currencies: string[] = []

  for (const part of effective.split(',')) {
    const code = part.trim().toLowerCase()
    if (!code) continue
    if (!CURRENCY_CODE_RE.test(code)) {
      throw new ProxyError(400, 'BAD_REQUEST', `Invalid currency code: ${code.slice(0, 16)}`)
    }
    if (!seen.has(code)) {
      seen.add(code)
      currencies.push(code)
    }
  }

  if (currencies.length === 0) {
    throw new ProxyError(400, 'BAD_REQUEST', 'vs query parameter must contain at least one currency code')
  }

  if (currencies.length > 10) {
    throw new ProxyError(400, 'BAD_REQUEST', 'Too many currencies (maximum 10 per request)')
  }

  return currencies
}

export function parseSingleCurrency(raw: string | undefined, defaultCurrency: string): string {
  const code = (raw && raw.trim().length > 0 ? raw : defaultCurrency).trim().toLowerCase()
  if (!CURRENCY_CODE_RE.test(code)) {
    throw new ProxyError(400, 'BAD_REQUEST', `Invalid currency code: ${code.slice(0, 16)}`)
  }
  return code
}

export function parseMarketChartDays(raw: string | undefined, defaultDays = '30'): string {
  const days = (raw && raw.trim().length > 0 ? raw : defaultDays).trim().toLowerCase()
  if (!MARKET_CHART_DAYS_RE.test(days)) {
    throw new ProxyError(400, 'BAD_REQUEST', 'days must be a positive integer (1..999) or "max"')
  }
  return days
}

export function parseOhlcDays(raw: string | undefined, defaultDays: OhlcDays = '30'): OhlcDays {
  const days = (raw && raw.trim().length > 0 ? raw : defaultDays).trim()
  if (!(ALLOWED_OHLC_DAYS as readonly string[]).includes(days)) {
    throw new ProxyError(400, 'BAD_REQUEST', `days must be one of: ${ALLOWED_OHLC_DAYS.join(', ')}`)
  }
  return days as OhlcDays
}

export function parseSolanaAddress(raw: string | undefined, fieldName = 'address'): string {
  const value = raw?.trim()
  if (!value) {
    throw new ProxyError(400, 'BAD_REQUEST', `${fieldName} query parameter is required`)
  }
  if (!SOLANA_BASE58_RE.test(value)) {
    // Never echo wallet addresses or user-supplied address values in error messages.
    throw new ProxyError(400, 'BAD_REQUEST', `${fieldName} must be a valid Solana base58 address (32-44 chars)`)
  }
  return value
}

export function parsePositiveIntegerString(raw: string | undefined, fieldName: string): string {
  const value = raw?.trim()
  if (!value) {
    throw new ProxyError(400, 'BAD_REQUEST', `${fieldName} query parameter is required`)
  }
  if (!POSITIVE_INT_STRING_RE.test(value)) {
    throw new ProxyError(400, 'BAD_REQUEST', `${fieldName} must be a positive integer string`)
  }
  return value
}

export function parseOptionalIntInRange(
  raw: string | undefined,
  fieldName: string,
  min: number,
  max: number,
): number | undefined {
  if (raw === undefined) return undefined
  const value = raw.trim()
  if (value.length === 0) return undefined
  if (!STRICT_UINT_RE.test(value)) {
    throw new ProxyError(400, 'BAD_REQUEST', `${fieldName} must be an integer between ${min} and ${max}`)
  }
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new ProxyError(400, 'BAD_REQUEST', `${fieldName} must be an integer between ${min} and ${max}`)
  }
  return parsed
}

export function parseWalletPnlSort(raw: string | undefined): WalletPnlSort | undefined {
  if (raw === undefined) return undefined
  const value = raw.trim()
  if (value.length === 0) return undefined
  if (!(ALLOWED_WALLET_PNL_SORTS as readonly string[]).includes(value)) {
    throw new ProxyError(400, 'BAD_REQUEST', `sort must be one of: ${ALLOWED_WALLET_PNL_SORTS.join(', ')}`)
  }
  return value as WalletPnlSort
}

export function parseRpcCluster(raw: string | undefined): RpcCluster {
  if (raw === undefined || raw.trim().length === 0) return 'devnet'
  const cluster = raw.trim().toLowerCase()
  if (!(ALLOWED_RPC_CLUSTERS as readonly string[]).includes(cluster)) {
    throw new ProxyError(400, 'BAD_REQUEST', `cluster must be one of: ${ALLOWED_RPC_CLUSTERS.join(', ')}`)
  }
  return cluster as RpcCluster
}
