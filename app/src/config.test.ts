import { describe, expect, it } from 'vitest'
import { DEFAULT_PROXY_URL, readAppConfig } from '@/src/config'

describe('readAppConfig', () => {
  it('uses safe defaults when env vars are unset', () => {
    const config = readAppConfig({})
    expect(config.cluster).toBe('devnet')
    expect(config.programId).toBeNull()
    expect(config.proxyUrl).toBe(DEFAULT_PROXY_URL)
    expect(config.demoMode).toBe(false)
    expect(config.simulateOnly).toBe(true)
    expect(config.useMocks).toBe(true)
    expect(config.mints).toEqual({ USDC: null, XAUt0: null, PAXG: null })
  })

  it('enables demoMode on devnet when EXPO_PUBLIC_DEMO_MODE=true, but never on mainnet-beta', () => {
    const devnet = readAppConfig({
      EXPO_PUBLIC_SOLANA_CLUSTER: 'devnet',
      EXPO_PUBLIC_DEMO_MODE: 'true',
    })
    expect(devnet.demoMode).toBe(true)

    const mainnet = readAppConfig({
      EXPO_PUBLIC_SOLANA_CLUSTER: 'mainnet-beta',
      EXPO_PUBLIC_DEMO_MODE: 'true',
    })
    expect(mainnet.demoMode).toBe(false)
  })
})
