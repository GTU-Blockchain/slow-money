import { fireEvent, render } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HomeGate } from '@/src/home/HomeGate'

const mocks = vi.hoisted(() => ({
  config: { cluster: 'devnet', demoMode: true, useMocks: true },
  wallet: {} as Record<string, unknown>,
}))

vi.mock('expo-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => mocks.wallet }))
vi.mock('@/src/config', () => ({ appRuntimeConfig: mocks.config }))

describe('HomeGate', () => {
  beforeEach(() => {
    mocks.config.useMocks = true
    mocks.wallet = { account: undefined, connect: vi.fn(() => Promise.resolve()), isRestoring: false }
  })

  it('welcomes a disconnected user and connects the wallet', async () => {
    const screen = await render(<HomeGate />)
    expect(screen.getByText(/Move a slice/)).toBeTruthy()
    expect(screen.getByText(/Not financial advice/)).toBeTruthy()

    await fireEvent.press(screen.getByText('Connect wallet'))
    expect(mocks.wallet.connect).toHaveBeenCalledOnce()
  })

  it('explains a failed connection and lets the user try again', async () => {
    mocks.wallet.connect = vi.fn(() => Promise.reject(new Error('No wallet found')))
    const screen = await render(<HomeGate />)

    await fireEvent.press(screen.getByText('Connect wallet'))
    expect(await screen.findByText('No wallet found')).toBeTruthy()
    expect(screen.getByText('Connect wallet')).toBeTruthy()
  })

  it('goes straight to the jars when a wallet is connected', async () => {
    mocks.wallet.account = { address: 'abc', label: 'Test' }
    const screen = await render(<HomeGate />)
    expect(screen.getByText('Your jars')).toBeTruthy()
  })

  it('does not flash the welcome screen while restoring a wallet', async () => {
    mocks.wallet.isRestoring = true
    const screen = await render(<HomeGate />)
    expect(screen.queryByText('Connect wallet')).toBeNull()
  })

  it('previews both home states in mock builds', async () => {
    const empty = await render(<HomeGate />)
    await fireEvent.press(empty.getByText('Preview empty home'))
    expect(empty.getByText('Your first jar starts small')).toBeTruthy()
    await empty.unmount()

    const jars = await render(<HomeGate />)
    await fireEvent.press(jars.getByText('Preview sample jars'))
    expect(jars.getByText('Your jars')).toBeTruthy()
  })

  it('hides the previews in live builds', async () => {
    mocks.config.useMocks = false
    const screen = await render(<HomeGate />)
    expect(screen.queryByText(/Preview/)).toBeNull()
  })
})
