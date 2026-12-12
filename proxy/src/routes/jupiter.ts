import { Hono } from 'hono'
import type { ProxyConfig } from '../config.js'
import type { JupBuildResponse } from '../contract.js'
import { ProxyError } from '../errors.js'
import { type FetchLike, fetchUpstreamJson } from '../upstream.js'
import { parseOptionalIntInRange, parsePositiveIntegerString, parseSolanaAddress } from '../validation.js'

// Jupiter Swap API V2 /build path, per https://developers.jup.ag/docs/api-reference/swap/build.
// /build is ExactIn by design and has no swapMode param; the proxy accepts swapMode=ExactIn
// from clients for clarity but never forwards it.
export const JUPITER_SWAP_V2_BUILD_PATH = '/swap/v2/build'

const ALLOWED_JUP_BUILD_PARAMS = new Set([
  'inputMint',
  'outputMint',
  'amount',
  'slippageBps',
  'taker',
  'maxAccounts',
  'maxBytes',
  'swapMode',
])

export interface JupiterRouteDeps {
  config: ProxyConfig
  fetchFn: FetchLike
}

function requireJupiterKey(config: ProxyConfig): string {
  if (!config.jupiterApiKey) {
    throw new ProxyError(503, 'UPSTREAM_NOT_CONFIGURED', 'JUPITER_API_KEY is not configured')
  }
  return config.jupiterApiKey
}

function assertAllowlistedParams(queries: Record<string, string[]>): void {
  for (const [key, values] of Object.entries(queries)) {
    if (!ALLOWED_JUP_BUILD_PARAMS.has(key)) {
      throw new ProxyError(400, 'BAD_REQUEST', `Unsupported query parameter: ${key.slice(0, 32)}`)
    }
    if (values.length > 1) {
      throw new ProxyError(400, 'BAD_REQUEST', `Duplicate query parameter: ${key}`)
    }
  }
}

export function createJupiterRoutes({ config, fetchFn }: JupiterRouteDeps): Hono {
  const app = new Hono()

  /**
   * GET /jup/build
   * ExactIn-only passthrough to Jupiter Swap V2 /build.
   */
  app.get('/jup/build', async (c) => {
    c.header('Cache-Control', 'no-store')

    const apiKey = requireJupiterKey(config)
    assertAllowlistedParams(c.req.queries())

    const inputMint = parseSolanaAddress(c.req.query('inputMint'), 'inputMint')
    const outputMint = parseSolanaAddress(c.req.query('outputMint'), 'outputMint')
    const amount = parsePositiveIntegerString(c.req.query('amount'), 'amount')
    const taker = parseSolanaAddress(c.req.query('taker'), 'taker')
    const slippageBps = parseOptionalIntInRange(c.req.query('slippageBps'), 'slippageBps', 1, 1000)
    const maxAccounts = parseOptionalIntInRange(c.req.query('maxAccounts'), 'maxAccounts', 1, 64)
    const maxBytes = parseOptionalIntInRange(c.req.query('maxBytes'), 'maxBytes', 1, 1232)

    const rawSwapMode = c.req.query('swapMode')
    if (rawSwapMode !== undefined && rawSwapMode.trim().length > 0 && rawSwapMode.trim() !== 'ExactIn') {
      throw new ProxyError(400, 'BAD_REQUEST', 'swapMode must be "ExactIn"')
    }

    const searchParams = new URLSearchParams({
      inputMint,
      outputMint,
      amount,
      taker,
    })
    if (slippageBps !== undefined) {
      searchParams.set('slippageBps', String(slippageBps))
    }
    if (maxAccounts !== undefined) {
      searchParams.set('maxAccounts', String(maxAccounts))
    }
    if (maxBytes !== undefined) {
      searchParams.set('maxBytes', String(maxBytes))
    }

    const url = `${config.jupiterApiBase}${JUPITER_SWAP_V2_BUILD_PATH}?${searchParams.toString()}`
    const upstream = await fetchUpstreamJson<unknown>({
      url,
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-api-key': apiKey,
      },
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'Jupiter',
      fetchFn,
    })

    if (!upstream || typeof upstream !== 'object' || Array.isArray(upstream)) {
      throw new ProxyError(502, 'UPSTREAM_ERROR', 'Jupiter returned an invalid response')
    }

    return c.json<JupBuildResponse>(upstream as JupBuildResponse, 200)
  })

  return app
}
