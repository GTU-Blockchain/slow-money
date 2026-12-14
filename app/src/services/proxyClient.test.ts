import { describe, expect, it, vi } from 'vitest'
import { createProxyClient } from '@/src/services/proxyClient'

describe('proxyClient', () => {
  it('returns mock data without calling fetch when useMocks=true', async () => {
    const fetchFn = vi.fn()
    const client = createProxyClient({ useMocks: true, fetchFn: fetchFn as unknown as typeof fetch })

    const health = await client.getHealth()
    expect(health.status).toBe('ok')

    const prices = await client.getPrices(['usd-coin', 'tether-gold'], ['usd', 'try'])
    expect(prices.cached).toBe(true)
    expect(prices.prices['usd-coin']?.prices.try).toBeGreaterThan(0)

    const chart = await client.getMarketChart('tether-gold', 'try', '30')
    expect(chart.prices.length).toBeGreaterThan(0)

    const ohlc = await client.getOhlc('tether-gold-tokens', 'try', '90')
    expect(ohlc.vs).toBe('try')
    expect(ohlc.days).toBe('90')
    expect(ohlc.candles.length).toBeGreaterThan(2)
    expect(ohlc.candles[ohlc.candles.length - 1][4]).toBeGreaterThan(1_000)

    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('calls the configured proxy URL when useMocks=false', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ status: 'ok', uptimeSeconds: 5, services: { coingecko: true, jupiter: false, rpc: false } }),
          {
            status: 200,
          },
        ),
    ) as unknown as typeof fetch

    const client = createProxyClient({
      baseUrl: 'http://10.0.2.2:8787/',
      useMocks: false,
      fetchFn,
    })

    const health = await client.getHealth()
    expect(health.uptimeSeconds).toBe(5)
    expect(fetchFn).toHaveBeenCalledWith('http://10.0.2.2:8787/health', expect.any(Object))
  })

  it('reads wallet holdings from /cg/wallet, or from the fixture in mock mode', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ holdings: [] }), { status: 200 }))
    const client = createProxyClient({ baseUrl: 'https://proxy.test', useMocks: false, fetchFn })
    await client.getWallet('abc', { perPage: 100 })
    expect(fetchFn).toHaveBeenCalledWith('https://proxy.test/cg/wallet?address=abc&per_page=100', expect.anything())

    const mock = await createProxyClient({ useMocks: true, fetchFn }).getWallet('abc')
    expect(mock.holdings.length).toBeGreaterThan(0)
    expect(fetchFn).toHaveBeenCalledOnce()
  })

  it('requests devnet test tokens from POST /faucet and refuses in mock mode', async () => {
    const payload = {
      signature: '5mockSig',
      sent: { usdc: '100', xaut0: '0.05', paxg: '0.05', sol: '0.03' },
    }
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })) as unknown as typeof fetch

    const client = createProxyClient({ baseUrl: 'https://proxy.test', useMocks: false, fetchFn })
    const res = await client.requestFaucet('2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu')
    expect(res).toEqual(payload)
    expect(fetchFn).toHaveBeenCalledWith(
      'https://proxy.test/faucet',
      expect.objectContaining({
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu' }),
      }),
    )

    await expect(
      createProxyClient({ useMocks: true, fetchFn }).requestFaucet('2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'),
    ).rejects.toMatchObject({ status: 503, code: 'FAUCET_DISABLED' })
  })

  it('rejects with a network timeout error and aborts when fetch hangs', async () => {
    vi.useFakeTimers()
    try {
      let capturedSignal: AbortSignal | null | undefined
      const fetchFn = vi.fn((_url: string | URL | Request, init?: RequestInit) => {
        capturedSignal = init?.signal
        return new Promise<Response>(() => {})
      }) as unknown as typeof fetch

      const client = createProxyClient({
        baseUrl: 'https://proxy.test',
        useMocks: false,
        fetchFn,
        timeoutMs: 12_000,
      })

      const handled = client.getPrices(['usd-coin'], ['try']).catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(12_000)

      const error = await handled
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toContain('timed out')
      expect(capturedSignal?.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})
