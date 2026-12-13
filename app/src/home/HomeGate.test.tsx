import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render } from '@testing-library/react-native'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HomeGate } from '@/src/home/HomeGate'

const mocks = vi.hoisted(() => ({
  config: { cluster: 'devnet', demoMode: true, mints: {}, useMocks: true },
  wallet: {} as Record<string, unknown>,
}))

vi.mock('expo-router', () => ({ useFocusEffect: () => {}, useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/src/services/proxyClient', () => ({ proxyClient: {} }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => mocks.wallet }))
vi.mock('@/src/config', () => ({ appRuntimeConfig: mocks.config, ASSET_COINGECKO_IDS: {} }))

const renderGate = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HomeGate />
    </QueryClientProvider>,
  )

describe('HomeGate', () => {
  beforeEach(() => {
    mocks.config.useMocks = true
    mocks.wallet = { account: undefined, connect: vi.fn(() => Promise.resolve()), isRestoring: false }
  })

  it('welcomes a disconnected user and connects the wallet', async () => {
    const screen = await renderGate()
    expect(screen.getByText(/Move a slice/)).toBeTruthy()
    expect(screen.getByText(/Not financial advice/)).toBeTruthy()

    await fireEvent.press(screen.getByText('Connect wallet'))
    expect(mocks.wallet.connect).toHaveBeenCalledOnce()
  })

  it('explains a failed connection and lets the user try again', async () => {
    mocks.wallet.connect = vi.fn(() => Promise.reject(new Error('No wallet found')))
    const screen = await renderGate()

    await fireEvent.press(screen.getByText('Connect wallet'))
    expect(await screen.findByText('No wallet found')).toBeTruthy()
    expect(screen.getByText('Connect wallet')).toBeTruthy()
  })

  it('goes straight to the jars when a wallet is connected', async () => {
    mocks.wallet.account = { address: 'abc', label: 'Test' }
    const screen = await renderGate()
    expect(screen.getByText('Your jars')).toBeTruthy()
  })

  it('does not flash the welcome screen while restoring a wallet', async () => {
    mocks.wallet.isRestoring = true
    const screen = await renderGate()
    expect(screen.queryByText('Connect wallet')).toBeNull()
  })

  it('previews both home states in mock builds', async () => {
    const empty = await renderGate()
    await fireEvent.press(empty.getByText('Preview empty home'))
    expect(empty.getByText('Your first jar starts small')).toBeTruthy()
    await empty.unmount()

    const jars = await renderGate()
    await fireEvent.press(jars.getByText('Preview sample jars'))
    expect(jars.getByText('Your jars')).toBeTruthy()
  })

  it('hides the previews in live builds', async () => {
    mocks.config.useMocks = false
    const screen = await renderGate()
    expect(screen.queryByText(/Preview/)).toBeNull()
  })
})
