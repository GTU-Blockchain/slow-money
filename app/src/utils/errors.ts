import { parseProgramError } from '@/src/solana/slowMoneyProgram'

const NOT_SENT =
  "Your wallet couldn't send the transaction. It needs a little SOL for network fees, and an approval expires after about a minute. Try again."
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
const TOO_SLOW = 'This took too long. Check your connection and try again.'

/** Transport failures as the phone reports them: no DNS, no route, fetch failed. */
const NETWORK_FAILURE =
  /fetch failed|failed to fetch|network request failed|unknownhost|unable to resolve host|no address associated|failed to connect|connectexception|connection (refused|reset)|network is unreachable|econn|enotfound/i

/** A short English explanation of why data could not be loaded. Never shows raw transport errors. */
export function describeLoadError(error: unknown): string {
  const programError = parseProgramError(error)
  if (programError) return programError

  const { name, code, message } = (error ?? {}) as { name?: unknown; code?: unknown; message?: unknown }
  if (name === 'RequestTimeoutError') return TOO_SLOW
  if (code === 'NETWORK_ERROR') return OFFLINE
  if (typeof message !== 'string' || !message) return 'Please try again.'
  return NETWORK_FAILURE.test(message) ? OFFLINE : message
}
