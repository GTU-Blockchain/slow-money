import { parseProgramError } from '@/src/solana/slowMoneyProgram'

const NOT_SENT =
  "Your wallet couldn't send the transaction. An approval expires after about a minute. Check the jar, then try again."
const DECLINED = 'You declined the request in your wallet. Nothing was sent.'

/** Messages by `SeekerConnectError.code`. */
const BY_CODE: Record<string, string> = {
  'authorization-declined': DECLINED,
  'request-declined': DECLINED,
  cancelled: 'The request was cancelled. Nothing was sent.',
  'no-wallet-found': 'No Solana wallet was found on this phone.',
  'session-closed': 'The wallet closed before answering. Check before trying again.',
}

/** Wallet and RPC wording for a transaction that was not submitted: MWA errors -2 and -4, or a stale blockhash. */
const NOT_SUBMITTED = /payloads invalid|wallet reported error -[24]\b|not submitted|blockhash not found/i

/** A short English explanation of why a wallet request did not go through. */
export function describeWalletError(error: unknown): string {
  const programError = parseProgramError(error)
  if (programError) return programError

  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (typeof code === 'string' && Object.hasOwn(BY_CODE, code)) return BY_CODE[code]
  if (typeof message !== 'string' || !message) return 'Please try again.'
  return NOT_SUBMITTED.test(message) ? NOT_SENT : message
}

const OFFLINE = 'You seem to be offline. Check your connection and try again.'

/** Android, iOS and fetch wording for a request that never reached the server. */
const NO_CONNECTION =
  /fetch failed|network request failed|failed to fetch|unknownhostexception|unable to resolve host|no address associated|enotfound|econnrefused|connectexception|failed to connect|network is unreachable/i

/** A short English explanation of why reading from the chain or the proxy failed. */
export function describeLoadError(error: unknown): string {
  const programError = parseProgramError(error)
  if (programError) return programError

  const { message } = (error ?? {}) as { message?: unknown }
  if (typeof message !== 'string' || !message) return 'Please try again.'
  return NO_CONNECTION.test(message) ? OFFLINE : message
}
