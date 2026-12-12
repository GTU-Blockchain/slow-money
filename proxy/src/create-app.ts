import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { TtlCache } from './cache.js'
import type { ProxyConfig } from './config.js'
import { jsonError, ProxyError } from './errors.js'
import { type ClientIpResolver, createRateLimitMiddleware, defaultClientIpResolver, RateLimiter } from './rate-limit.js'
import { createCoinGeckoRoutes } from './routes/coingecko.js'
import { createHealthRoutes } from './routes/health.js'
import type { FetchLike } from './upstream.js'

export interface AppDependencies {
  app?: Hono
  fetchFn?: FetchLike
  now?: () => number
  cache?: TtlCache
  rateLimiter?: RateLimiter
  getClientIp?: ClientIpResolver
}

export function createApp(config: ProxyConfig, deps: AppDependencies = {}): Hono {
  const fetchFn = deps.fetchFn ?? fetch
  const now = deps.now ?? (() => Date.now())
  const startedAtMs = now()
  const cache = deps.cache ?? new TtlCache({ now })
  const rateLimiter = deps.rateLimiter ?? new RateLimiter({ limitPerMin: config.rateLimitPerMin, now })
  const getClientIp = deps.getClientIp ?? defaultClientIpResolver

  const app = deps.app ?? new Hono()

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (config.allowedOrigins.length === 0) return undefined
        if (config.allowedOrigins.includes('*')) return '*'
        return config.allowedOrigins.includes(origin) ? origin : undefined
      },
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  )

  const rateLimitMiddleware = createRateLimitMiddleware(rateLimiter, getClientIp)
  app.use('/cg/*', rateLimitMiddleware)

  app.route('/', createHealthRoutes(config, startedAtMs, now))
  app.route('/', createCoinGeckoRoutes({ config, cache, fetchFn, now }))

  // TODO(docs/TODO.md): Add uncached /jup/build and allowlisted /rpc routes in follow-up PRs.

  app.notFound((c) => jsonError(c, 404, 'NOT_FOUND', 'Route not found'))

  app.onError((error, c) => {
    if (error instanceof ProxyError) {
      return jsonError(c, error.status, error.code, error.message)
    }
    return jsonError(c, 500, 'INTERNAL_ERROR', 'Internal server error')
  })

  return app
}
