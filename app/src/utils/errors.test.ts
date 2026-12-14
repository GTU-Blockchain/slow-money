import { describe, expect, it } from 'vitest'
import { describeLoadError, describeWalletError } from '@/src/utils/errors'

const walletError = (code: string, message: string) => Object.assign(new Error(message), { code })

describe('describeWalletError', () => {
  it.each([
    [
      walletError(
        'wallet-error',
        'The wallet reported error -2: -2/-2/payloads invalid for signing/validPayloads=[false]',
      ),
      /couldn't send.*about a minute.*check/i,
    ],
    [walletError('wallet-error', 'The wallet reported error -4: not submitted'), /couldn't send/i],
    [new Error('Transaction simulation failed: Blockhash not found'), /couldn't send/i],
    [walletError('request-declined', 'User declined'), /declined.*nothing was sent/i],
    [walletError('authorization-declined', 'x'), /declined.*nothing was sent/i],
    [walletError('cancelled', 'x'), /cancelled.*nothing was sent/i],
    [walletError('session-closed', 'x'), /closed.*check/i],
    [walletError('no-wallet-found', 'x'), /no solana wallet/i],
  ])('explains %s', (error, expected) => {
    expect(describeWalletError(error)).toMatch(expected)
  })

  it('keeps program errors, other messages and a fallback', () => {
    expect(describeWalletError(new Error('custom program error: 0x1775'))).toMatch(/delay/i)
    expect(describeWalletError(new Error('This jar belongs to another wallet.'))).toBe(
      'This jar belongs to another wallet.',
    )
    expect(describeWalletError(undefined)).toBe('Please try again.')
  })
})

describe('describeLoadError', () => {
  it.each([
    'fetch failed: java.net.UnknownHostException: Unable to resolve host "slow-money.vercel.app": No address associated with hostname',
    'Network request failed',
    'TypeError: Failed to fetch',
    'getaddrinfo ENOTFOUND api.devnet.solana.com',
  ])('says the phone is offline for %s', (message) => {
    expect(describeLoadError(new Error(message))).toBe('You seem to be offline. Check your connection and try again.')
  })

  it('keeps program errors, other messages and a fallback', () => {
    expect(describeLoadError(new Error('custom program error: 0x1775'))).toMatch(/delay/i)
    expect(describeLoadError(new Error('Request timed out. Please try again.'))).toBe(
      'Request timed out. Please try again.',
    )
    expect(describeLoadError(new Error(''))).toBe('Please try again.')
    expect(describeLoadError(null)).toBe('Please try again.')
  })
})
