export const DEFAULT_REQUEST_TIMEOUT_MS = 12_000

export class RequestTimeoutError extends Error {
  constructor(message = 'Request timed out. Please try again.') {
    super(message)
    this.name = 'RequestTimeoutError'
  }
}

/** Rejects with `RequestTimeoutError` if `promise` does not settle within `ms` milliseconds. */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number = DEFAULT_REQUEST_TIMEOUT_MS,
  message?: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new RequestTimeoutError(message)), ms)
  })
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer)
  })
}
