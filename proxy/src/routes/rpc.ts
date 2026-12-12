import { Hono } from 'hono'
import type { ProxyConfig } from '../config.js'
import {
  ALLOWED_RPC_METHODS,
  type AllowedRpcMethod,
  type JsonRpcErrorObject,
  type JsonRpcId,
  type JsonRpcResponse,
  type RpcRequestBody,
} from '../contract.js'
import { ProxyError } from '../errors.js'
import { type FetchLike, fetchUpstreamJson, redactSensitiveUrls } from '../upstream.js'
import { parseRpcCluster } from '../validation.js'

export const MAX_RPC_BODY_BYTES = 64 * 1024

const ALLOWED_RPC_METHOD_SET = new Set<string>(ALLOWED_RPC_METHODS)

export interface RpcRouteDeps {
  config: ProxyConfig
  fetchFn: FetchLike
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidJsonRpcId(value: unknown): value is JsonRpcId {
  if (value === null || typeof value === 'string') return true
  return typeof value === 'number' && Number.isFinite(value)
}

async function readTextWithLimit(request: Request, maxBytes: number): Promise<string> {
  const contentLengthHeader = request.headers.get('content-length')
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader)
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new ProxyError(413, 'PAYLOAD_TOO_LARGE', `Request body exceeds ${maxBytes} byte limit`)
    }
  }

  if (!request.body) {
    return ''
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new ProxyError(413, 'PAYLOAD_TOO_LARGE', `Request body exceeds ${maxBytes} byte limit`)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }

  return new TextDecoder().decode(merged)
}

function parseRpcRequestBody(rawText: string): RpcRequestBody {
  if (rawText.trim().length === 0) {
    throw new ProxyError(400, 'BAD_REQUEST', 'JSON-RPC request body is required')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(rawText) as unknown
  } catch {
    throw new ProxyError(400, 'BAD_REQUEST', 'Request body must be valid JSON')
  }

  if (Array.isArray(parsed)) {
    throw new ProxyError(400, 'BAD_REQUEST', 'JSON-RPC batch requests are not supported')
  }

  if (!isPlainObject(parsed)) {
    throw new ProxyError(400, 'BAD_REQUEST', 'JSON-RPC request must be a JSON object')
  }

  if (parsed.jsonrpc !== '2.0') {
    throw new ProxyError(400, 'BAD_REQUEST', 'jsonrpc must be "2.0"')
  }

  if (!isValidJsonRpcId(parsed.id)) {
    throw new ProxyError(400, 'BAD_REQUEST', 'id must be a string, finite number, or null')
  }

  if (typeof parsed.method !== 'string' || !ALLOWED_RPC_METHOD_SET.has(parsed.method)) {
    throw new ProxyError(400, 'BAD_REQUEST', 'RPC method is not allowlisted')
  }

  const { params } = parsed
  if (params !== undefined && !Array.isArray(params) && !isPlainObject(params)) {
    throw new ProxyError(400, 'BAD_REQUEST', 'params must be an array or object when provided')
  }

  const validated: RpcRequestBody = {
    jsonrpc: '2.0',
    id: parsed.id,
    method: parsed.method as AllowedRpcMethod,
  }
  if (params !== undefined) {
    validated.params = params
  }

  return validated
}

function sanitizeJsonRpcError(rawError: unknown, rpcUrl: string): JsonRpcErrorObject | undefined {
  if (!isPlainObject(rawError)) return undefined
  const code = typeof rawError.code === 'number' && Number.isFinite(rawError.code) ? rawError.code : -32000
  const rawMessage = typeof rawError.message === 'string' ? rawError.message : 'RPC error'
  const sanitized: JsonRpcErrorObject = {
    code,
    message: redactSensitiveUrls(rawMessage, rpcUrl),
  }
  if ('data' in rawError && rawError.data !== undefined) {
    sanitized.data = typeof rawError.data === 'string' ? redactSensitiveUrls(rawError.data, rpcUrl) : rawError.data
  }
  return sanitized
}

export function createRpcRoutes({ config, fetchFn }: RpcRouteDeps): Hono {
  const app = new Hono()

  /**
   * POST /rpc?cluster=devnet|mainnet
   * Forwards a single allowlisted JSON-RPC 2.0 request to SOLANA_RPC_URL or SOLANA_RPC_URL_MAINNET.
   */
  app.post('/rpc', async (c) => {
    c.header('Cache-Control', 'no-store')

    const cluster = parseRpcCluster(c.req.query('cluster'))
    const rpcUrl = cluster === 'mainnet' ? config.solanaRpcUrlMainnet : config.solanaRpcUrl
    if (!rpcUrl) {
      const envName = cluster === 'mainnet' ? 'SOLANA_RPC_URL_MAINNET' : 'SOLANA_RPC_URL'
      throw new ProxyError(503, 'UPSTREAM_NOT_CONFIGURED', `${envName} is not configured`)
    }

    const rawBody = await readTextWithLimit(c.req.raw, MAX_RPC_BODY_BYTES)
    const rpcRequest = parseRpcRequestBody(rawBody)

    const upstream = await fetchUpstreamJson<unknown>({
      url: rpcUrl,
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(rpcRequest),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'Solana RPC',
      fetchFn,
    })

    if (!isPlainObject(upstream)) {
      throw new ProxyError(502, 'UPSTREAM_ERROR', 'Solana RPC returned an invalid response')
    }

    const responseBody: JsonRpcResponse = {
      jsonrpc: '2.0',
      id: isValidJsonRpcId(upstream.id) ? upstream.id : rpcRequest.id,
    }
    if ('result' in upstream) {
      responseBody.result = upstream.result
    }
    if ('error' in upstream && upstream.error !== undefined) {
      const safeError = sanitizeJsonRpcError(upstream.error, rpcUrl)
      if (safeError) {
        responseBody.error = safeError
      }
    }

    return c.json<JsonRpcResponse>(responseBody, 200)
  })

  return app
}
