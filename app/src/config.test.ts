import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CLUSTER_MINTS, DEFAULT_PROXY_URL, readAppConfig } from '@/src/config'

describe('readAppConfig', () => {
  it('uses safe defaults when env vars are unset', () => {
    const config = readAppConfig({})
    expect(config.cluster).toBe('devnet')
    expect(config.programId).toBeNull()
    expect(config.proxyUrl).toBe(DEFAULT_PROXY_URL)
    expect(config.demoMode).toBe(false)
    expect(config.simulateOnly).toBe(true)
    expect(config.useMocks).toBe(true)
    expect(config.mints).toEqual(CLUSTER_MINTS.devnet)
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

describe('EXPO_PUBLIC_* inlining', () => {
  // Release bundles only get values Expo can inline: literal `process.env.EXPO_PUBLIC_X` reads.
  it('reads every variable in .env.example as a literal process.env member', () => {
    const source = readFileSync(join(__dirname, 'config.ts'), 'utf8')
    const example = readFileSync(join(__dirname, '..', '.env.example'), 'utf8')
    const names = [...new Set(example.match(/^EXPO_PUBLIC_[A-Z_]+/gm) ?? [])]
    expect(names.length).toBeGreaterThan(0)
    for (const name of names) {
      expect(source).toContain(`process.env.${name}`)
    }
  })
})
