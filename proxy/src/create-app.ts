import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { TtlCache } from './cache.js'
import type { ProxyConfig } from './config.js'
import { jsonError, ProxyError } from './errors.js'
import { type ClientIpResolver, createRateLimitMiddleware, defaultClientIpResolver, RateLimiter } from './rate-limit.js'
import { createCoinGeckoRoutes } from './routes/coingecko.js'
import { createFaucetRoutes, FAUCET_RATE_LIMIT_PER_HOUR, FAUCET_RATE_LIMIT_WINDOW_MS } from './routes/faucet.js'
import { createHealthRoutes } from './routes/health.js'
import { createJupiterRoutes } from './routes/jupiter.js'
import { createRpcRoutes } from './routes/rpc.js'
import type { FetchLike } from './upstream.js'

export interface AppDependencies {
  app?: Hono
  fetchFn?: FetchLike
  now?: () => number
  cache?: TtlCache
  rateLimiter?: RateLimiter
  faucetRateLimiter?: RateLimiter
  getClientIp?: ClientIpResolver
  sleep?: (ms: number) => Promise<void>
  faucetConfirmTimeoutMs?: number
  faucetConfirmPollIntervalMs?: number
}

export function createApp(config: ProxyConfig, deps: AppDependencies = {}): Hono {
  const fetchFn = deps.fetchFn ?? fetch
  const now = deps.now ?? (() => Date.now())
  const startedAtMs = now()
  const cache = deps.cache ?? new TtlCache({ now })
  const rateLimiter = deps.rateLimiter ?? new RateLimiter({ limitPerMin: config.rateLimitPerMin, now })
  const faucetRateLimiter =
    deps.faucetRateLimiter ??
    new RateLimiter({ limitPerMin: FAUCET_RATE_LIMIT_PER_HOUR, windowMs: FAUCET_RATE_LIMIT_WINDOW_MS, now })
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
  const faucetRateLimitMiddleware = createRateLimitMiddleware(faucetRateLimiter, getClientIp)
  app.use('/cg/*', rateLimitMiddleware)
  app.use('/rpc', rateLimitMiddleware)
  app.use('/jup/*', rateLimitMiddleware)
  app.use('/faucet', faucetRateLimitMiddleware)

  // The landing page is a static file in public/; on Vercel the root URL reaches this app instead.
  app.get('/', (c) => c.redirect('/index.html', 302))

  app.route('/', createHealthRoutes(config, startedAtMs, now))
  app.route('/', createCoinGeckoRoutes({ config, cache, fetchFn, now }))
  app.route('/', createRpcRoutes({ config, fetchFn }))
  app.route('/', createJupiterRoutes({ config, fetchFn }))
  app.route(
    '/',
    createFaucetRoutes({
      config,
      fetchFn,
      now,
      sleep: deps.sleep,
      confirmTimeoutMs: deps.faucetConfirmTimeoutMs,
      confirmPollIntervalMs: deps.faucetConfirmPollIntervalMs,
    }),
  )

  app.notFound((c) => jsonError(c, 404, 'NOT_FOUND', 'Route not found'))

  app.onError((error, c) => {
    if (error instanceof ProxyError) {
      return jsonError(c, error.status, error.code, error.message)
    }
    return jsonError(c, 500, 'INTERNAL_ERROR', 'Internal server error')
  })

  return app
}
