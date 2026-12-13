import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appRuntimeConfig } from '@/src/config'
import { XRayScreen } from '@/src/wallet/XRayScreen'

const ADDRESS = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const OTHER = 'CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz'
const mocks = vi.hoisted(() => ({
  account: undefined as { address: string } | undefined,
  getFiatRates: vi.fn(),
  getWallet: vi.fn(),
  push: vi.fn(),
}))

vi.mock('expo-router', () => ({ useRouter: () => ({ back: vi.fn(), canGoBack: () => true, push: mocks.push }) }))
vi.mock('@/components/seeker-wallet-provider', () => ({ useSeekerWallet: () => ({ account: mocks.account }) }))
vi.mock('@/src/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/src/config')>()
  return { ...original, appRuntimeConfig: { ...original.appRuntimeConfig } }
})
vi.mock('@/src/services/proxyClient', () => ({
  proxyClient: { getFiatRates: mocks.getFiatRates, getWallet: mocks.getWallet },
}))

function response(entries: [number, string | null][]) {
  return {
    totalValueUsd: entries.reduce((sum, [value]) => sum + value, 0),
    holdings: entries.map(([valueUsd, coingeckoCoinId]) => ({
      tokenAddress: 'mint',
      tokenType: 'spl',
      coingeckoCoinId,
      valueUsd,
    })),
  }
}
// At 40 lira per dollar: ₺4.000 stable, ₺12.000 major, ₺24.000 speculative.
const mixed = response([
  [100, 'usd-coin'],
  [300, 'solana'],
  [600, null],
])

async function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <XRayScreen />
    </QueryClientProvider>,
  )
}

describe('XRayScreen', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    appRuntimeConfig.useMocks = false
    mocks.account = { address: ADDRESS }
    mocks.getFiatRates.mockResolvedValue({ rates: { try: 40, usd: 1 } })
    mocks.getWallet.mockResolvedValue(mixed)
  })

  it('breaks the connected wallet down in lira', async () => {
    const screen = await renderScreen()
    expect(await screen.findByText('₺40.000')).toBeTruthy()
    expect(mocks.getWallet).toHaveBeenCalledWith(ADDRESS, { perPage: 100 })
    for (const text of ['10%', '30%', '60%', '₺4.000', '₺12.000', '₺24.000'])
      expect(screen.getByText(text)).toBeTruthy()
    expect(screen.getByText('Read from 2HZf…y9pu on mainnet. Nothing is moved.')).toBeTruthy()
    expect(screen.getByText('Data provided by CoinGecko')).toBeTruthy()
    expect(screen.getByText('Not financial advice')).toBeTruthy()
  })

  it('offers a jar with a tenth of the speculative part', async () => {
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Start a jar with a ₺2.400 goal'))
    expect(mocks.push).toHaveBeenCalledWith({ pathname: '/jars/create', params: { goal: '2400' } })
  })

  it('suggests nothing when nothing is speculative', async () => {
    mocks.getWallet.mockResolvedValue(response([[100, 'usd-coin']]))
    const screen = await renderScreen()
    expect(await screen.findByText('100%')).toBeTruthy()
    expect(screen.queryByText(/Start a jar with/)).toBeNull()
  })

  it('says when there is nothing to show and can look up another address', async () => {
    mocks.getWallet.mockResolvedValue(response([]))
    const screen = await renderScreen()
    expect(await screen.findByText('Nothing with a price here')).toBeTruthy()

    await fireEvent.changeText(screen.getByLabelText('Wallet address'), 'not-an-address')
    await fireEvent.press(screen.getByText('Read this address'))
    expect(screen.getByText("That isn't a Solana address")).toBeTruthy()

    mocks.getWallet.mockResolvedValue(mixed)
    await fireEvent.changeText(screen.getByLabelText('Wallet address'), ` ${OTHER} `)
    await fireEvent.press(screen.getByText('Read this address'))
    expect(await screen.findByText('₺40.000')).toBeTruthy()
    expect(mocks.getWallet).toHaveBeenLastCalledWith(OTHER, { perPage: 100 })
  })

  it('asks for an address without a wallet', async () => {
    mocks.account = undefined
    const screen = await renderScreen()
    expect(screen.getByLabelText('Wallet address')).toBeTruthy()
    expect(mocks.getWallet).not.toHaveBeenCalled()
  })

  it('never shows a failed read as an empty wallet, and retries', async () => {
    mocks.getWallet.mockRejectedValue(new Error('proxy is down'))
    const screen = await renderScreen()
    expect(await screen.findByText("Couldn't read this wallet")).toBeTruthy()
    expect(screen.queryByText('Nothing with a price here')).toBeNull()

    mocks.getWallet.mockResolvedValue(mixed)
    await fireEvent.press(screen.getByText('Try again'))
    expect(await screen.findByText('₺40.000')).toBeTruthy()
  })

  it('labels mock data as a sample', async () => {
    appRuntimeConfig.useMocks = true
    mocks.account = undefined
    const screen = await renderScreen()
    expect(await screen.findByText('Sample data')).toBeTruthy()
  })
})
