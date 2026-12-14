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
      /couldn't send.*sol.*about a minute/i,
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
  const offline = /you seem to be offline/i
  it.each([
    [new Error('fetch failed: java.net.UnknownHostException: Unable to resolve host "slow-money.vercel.app"'), offline],
    [new Error('Network request failed'), offline],
    [new Error('TypeError: Failed to fetch'), offline],
    [new Error('getaddrinfo ENOTFOUND api.devnet.solana.com'), offline],
    [new Error('java.net.ConnectException: Network is unreachable'), offline],
    [Object.assign(new Error('anything'), { code: 'NETWORK_ERROR' }), offline],
    [
      Object.assign(new Error('Request timed out. Please try again.'), { name: 'RequestTimeoutError' }),
      /took too long/i,
    ],
    [new Error('Something specific'), /something specific/i],
    [null, /please try again/i],
  ])('explains %s', (error, expected) => {
    expect(describeLoadError(error)).toMatch(expected)
  })

  it('never shows the raw transport error', () => {
    const text = describeLoadError(new Error('fetch failed: java.net.UnknownHostException: x'))
    expect(text).not.toMatch(/java|UnknownHost/)
  })
})
