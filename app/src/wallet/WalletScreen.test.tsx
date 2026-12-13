import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appRuntimeConfig } from '@/src/config'
import { WalletScreen } from '@/src/wallet/WalletScreen'

const ADDRESS = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  fetchOwnerTokenBalance: vi.fn(),
  getBalance: vi.fn(),
  push: vi.fn(),
  setString: vi.fn(),
  wallet: {} as Record<string, unknown>,
}))

vi.mock('expo-router', () => ({
  useRouter: () => ({ back: mocks.back, canGoBack: () => true, push: mocks.push, replace: vi.fn() }),
}))
vi.mock('@react-native-clipboard/clipboard', () => ({ default: { setString: mocks.setString } }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => mocks.wallet }))
vi.mock('@/src/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/src/config')>()
  return { ...original, appRuntimeConfig: { ...original.appRuntimeConfig } }
})
vi.mock('@/src/solana/slowMoneyClient', () => ({
  createSlowMoneyClient: () => ({ fetchOwnerTokenBalance: mocks.fetchOwnerTokenBalance }),
}))

function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <WalletScreen />
    </QueryClientProvider>,
  )
}

describe('WalletScreen', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    Object.assign(appRuntimeConfig, {
      cluster: 'devnet',
      demoMode: true,
      mints: { USDC: ADDRESS, XAUt0: ADDRESS, PAXG: null },
      programId: ADDRESS,
      useMocks: false,
    })
    mocks.getBalance.mockReturnValue({ send: async () => ({ value: 1_420_000_000n }) })
    mocks.fetchOwnerTokenBalance.mockResolvedValue({ raw: 420_500_000n, decimals: 6 })
    mocks.wallet = {
      account: { address: ADDRESS },
      client: { rpc: { getBalance: mocks.getBalance } },
      connect: vi.fn(async () => {}),
      disconnect: vi.fn(async () => {}),
    }
  })

  it('shows the address, network and configured token balances', async () => {
    const screen = await renderScreen()
    expect(await screen.findAllByText('420,5')).toHaveLength(2)
    expect(await screen.findByText('1,42')).toBeTruthy()
    expect(screen.getAllByText('2HZf…y9pu')).toHaveLength(2)
    expect(screen.getByText('Solana devnet')).toBeTruthy()
    expect(screen.queryByText('PAXG')).toBeNull()
    expect(screen.getByText('Not financial advice')).toBeTruthy()
  })

  it('opens the X-Ray', async () => {
    const screen = await renderScreen()
    await fireEvent.press(screen.getByText('Wallet X-Ray'))
    expect(mocks.push).toHaveBeenCalledWith('/xray')
  })

  it('explains a failed connection in plain words', async () => {
    mocks.wallet.account = undefined
    mocks.wallet.connect = vi.fn(async () => {
      throw Object.assign(new Error('raw wallet text'), { code: 'authorization-declined' })
    })
    const screen = await renderScreen()
    await fireEvent.press(screen.getByText('Connect wallet'))
    expect(await screen.findByText('You declined the request in your wallet. Nothing was sent.')).toBeTruthy()
  })

  it('copies the full address', async () => {
    const screen = await renderScreen()
    await fireEvent.press(screen.getByLabelText('Copy address'))
    expect(mocks.setString).toHaveBeenCalledWith(ADDRESS)
    expect(screen.getByText('Address copied')).toBeTruthy()
  })

  it('does not show a failed balance as zero and can retry', async () => {
    mocks.fetchOwnerTokenBalance.mockRejectedValue(new Error('RPC down'))
    const screen = await renderScreen()
    expect(await screen.findByText("Some balances couldn't be loaded.")).toBeTruthy()
    expect(screen.getAllByText('–')).toHaveLength(2)

    mocks.fetchOwnerTokenBalance.mockResolvedValue({ raw: 0n, decimals: 6 })
    await fireEvent.press(screen.getByText('Try again'))
    expect(await screen.findAllByText('0')).toHaveLength(2)
  })

  it('disconnects and leaves the screen', async () => {
    const screen = await renderScreen()
    await fireEvent.press(screen.getByText('Disconnect wallet'))
    expect(mocks.wallet.disconnect).toHaveBeenCalledOnce()
    expect(mocks.back).toHaveBeenCalledOnce()
  })

  it('stays and explains when disconnecting fails', async () => {
    mocks.wallet.disconnect = vi.fn(() => Promise.reject(new Error('Wallet busy')))
    const screen = await renderScreen()
    await fireEvent.press(screen.getByText('Disconnect wallet'))
    expect(await screen.findByText('Wallet busy')).toBeTruthy()
    expect(mocks.back).not.toHaveBeenCalled()
  })

  it('offers to connect and reads no balances without a wallet', async () => {
    mocks.wallet.account = undefined
    const screen = await renderScreen()
    await fireEvent.press(screen.getByText('Connect wallet'))
    expect(mocks.wallet.connect).toHaveBeenCalledOnce()
    expect(mocks.getBalance).not.toHaveBeenCalled()
  })
})
