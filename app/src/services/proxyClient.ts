import { appRuntimeConfig } from '@/src/config'
import {
  getMockFiatRates,
  getMockMarketChart,
  getMockOhlc,
  getMockPrices,
  getMockWallet,
  MOCK_HEALTH,
} from '@/src/mocks/proxyFixtures'
import type {
  ApiErrorCode,
  ApiErrorResponse,
  CgFiatResponse,
  CgMarketChartResponse,
  CgOhlcResponse,
  CgPricesResponse,
  CgWalletResponse,
  FaucetResponse,
  HealthResponse,
  OhlcDays,
} from '@/src/services/contract'
import { DEFAULT_REQUEST_TIMEOUT_MS, RequestTimeoutError, withTimeout } from '@/src/utils/timeout'

export interface ProxyClientOptions {
  /** Proxy base URL without trailing slash. Defaults to EXPO_PUBLIC_PROXY_URL. */
  baseUrl?: string
  /** When true, returns deterministic local fixtures instead of calling the proxy. */
  useMocks?: boolean
  /** Injectable fetch implementation for tests. */
  fetchFn?: typeof fetch
  /** Request timeout in milliseconds. Defaults to 12 s. */
  timeoutMs?: number
}

export class ProxyApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode | 'NETWORK_ERROR'

  constructor(status: number, code: ApiErrorCode | 'NETWORK_ERROR', message: string) {
    super(message)
    this.name = 'ProxyApiError'
    this.status = status
    this.code = code
  }
}

export interface ProxyClient {
  readonly baseUrl: string
  readonly useMocks: boolean
  getHealth: () => Promise<HealthResponse>
  getPrices: (ids: string[], vs?: string[]) => Promise<CgPricesResponse>
  getFiatRates: (vs?: string[]) => Promise<CgFiatResponse>
  getMarketChart: (id: string, vs?: string, days?: string) => Promise<CgMarketChartResponse>
  getOhlc: (id: string, vs?: string, days?: OhlcDays) => Promise<CgOhlcResponse>
  getWallet(address: string, options?: { perPage?: number }): Promise<CgWalletResponse>
  requestFaucet: (address: string) => Promise<FaucetResponse>
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (!value || typeof value !== 'object') return false
  const err = (value as { error?: unknown }).error
  return (
    !!err &&
    typeof err === 'object' &&
    typeof (err as { code?: unknown }).code === 'string' &&
    typeof (err as { message?: unknown }).message === 'string'
  )
}

const FAUCET_REQUEST_TIMEOUT_MS = 30_000

export function createProxyClient(options: ProxyClientOptions = {}): ProxyClient {
  const baseUrl = (options.baseUrl ?? appRuntimeConfig.proxyUrl).replace(/\/+$/, '')
  const useMocks = options.useMocks ?? appRuntimeConfig.useMocks
  const fetchFn = options.fetchFn ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS

  async function requestJson<T>(
    path: string,
    requestOptions?: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number },
  ): Promise<T> {
    const url = `${baseUrl}${path}`
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined
    const method = requestOptions?.method ?? 'GET'
    const headers: Record<string, string> = { Accept: 'application/json' }
    let serializedBody: string | undefined
    if (requestOptions?.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      serializedBody = JSON.stringify(requestOptions.body)
    }

    let response: Response
    try {
      response = await withTimeout(
        fetchFn(url, {
          method,
          headers,
          ...(serializedBody !== undefined ? { body: serializedBody } : {}),
          ...(controller ? { signal: controller.signal } : {}),
        }),
        requestOptions?.timeoutMs ?? timeoutMs,
      )
    } catch (error) {
      if (error instanceof RequestTimeoutError) {
        controller?.abort()
        throw error
      }
      const message = error instanceof Error ? error.message : 'Network request failed'
      throw new ProxyApiError(0, 'NETWORK_ERROR', message)
    }

    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }

    if (!response.ok) {
      if (isApiErrorResponse(body)) {
        throw new ProxyApiError(response.status, body.error.code, body.error.message)
      }
      throw new ProxyApiError(response.status, 'INTERNAL_ERROR', `Proxy request failed with HTTP ${response.status}`)
    }

    return body as T
  }

  return {
    baseUrl,
    useMocks,

    async getHealth() {
      if (useMocks) {
        return { ...MOCK_HEALTH, services: { ...MOCK_HEALTH.services } }
      }
      return requestJson<HealthResponse>('/health')
    },

    async getPrices(ids, vs = ['usd', 'try']) {
      if (useMocks) {
        return getMockPrices(ids, vs)
      }
      const query = new URLSearchParams({ ids: ids.join(','), vs: vs.join(',') }).toString()
      return requestJson<CgPricesResponse>(`/cg/prices?${query}`)
    },

    async getFiatRates(vs = ['try', 'usd', 'eur']) {
      if (useMocks) {
        return getMockFiatRates(vs)
      }
      const query = new URLSearchParams({ vs: vs.join(',') }).toString()
      return requestJson<CgFiatResponse>(`/cg/fiat?${query}`)
    },

    async getMarketChart(id, vs = 'try', days = '30') {
      if (useMocks) {
        return getMockMarketChart(id, vs, days)
      }
      const query = new URLSearchParams({ id, vs, days }).toString()
      return requestJson<CgMarketChartResponse>(`/cg/market-chart?${query}`)
    },

    async getOhlc(id, vs = 'usd', days: OhlcDays = '30') {
      if (useMocks) {
        return getMockOhlc(id, vs, days)
      }
      const query = new URLSearchParams({ id, vs, days }).toString()
      return requestJson<CgOhlcResponse>(`/cg/ohlc?${query}`)
    },

    async getWallet(address, { perPage = 50 } = {}) {
      if (useMocks) {
        return getMockWallet(address)
      }
      const query = new URLSearchParams({ address, per_page: String(perPage) }).toString()
      return requestJson<CgWalletResponse>(`/cg/wallet?${query}`)
    },

    async requestFaucet(address) {
      if (useMocks) {
        throw new ProxyApiError(503, 'FAUCET_DISABLED', 'Devnet faucet is disabled in mock mode.')
      }
      return requestJson<FaucetResponse>('/faucet', {
        method: 'POST',
        body: { address },
        timeoutMs: options.timeoutMs ?? FAUCET_REQUEST_TIMEOUT_MS,
      })
    },
  }
}

export const proxyClient: ProxyClient = createProxyClient()
