import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_REQUEST_TIMEOUT_MS, RequestTimeoutError, withTimeout } from '@/src/utils/timeout'

describe('withTimeout', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('resolves with the underlying value and clears its timer when the promise settles in time', async () => {
    vi.useFakeTimers()
    const promise = new Promise<string>((resolve) => setTimeout(() => resolve('ok'), 500))
    const pending = withTimeout(promise, 2_000)

    await vi.advanceTimersByTimeAsync(500)
    await expect(pending).resolves.toBe('ok')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('propagates the underlying rejection and clears its timer', async () => {
    vi.useFakeTimers()
    const promise = Promise.reject(new Error('RPC failed'))
    await expect(withTimeout(promise, 2_000)).rejects.toThrow('RPC failed')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('rejects with RequestTimeoutError when the promise hangs past the deadline', async () => {
    vi.useFakeTimers()
    const never = new Promise<string>(() => {})
    const pending = withTimeout(never)
    const handled = pending.catch((error: unknown) => error)

    await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS)
    const error = await handled
    expect(error).toBeInstanceOf(RequestTimeoutError)
    expect((error as Error).message).toContain('timed out')
  })

  it('supports a custom timeout message', async () => {
    vi.useFakeTimers()
    const never = new Promise<string>(() => {})
    const pending = withTimeout(never, 500, 'Slow network')
    const handled = pending.catch((error: unknown) => error)

    await vi.advanceTimersByTimeAsync(500)
    const error = await handled
    expect(error).toBeInstanceOf(RequestTimeoutError)
    expect((error as Error).message).toBe('Slow network')
  })
})
