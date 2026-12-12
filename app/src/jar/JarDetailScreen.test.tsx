import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appRuntimeConfig } from '@/src/config'
import { JarDetailScreen } from '@/src/jar/JarDetailScreen'

const ADDRESS = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const mocks = vi.hoisted(() => ({
  deposit: vi.fn(),
  fetchJar: vi.fn(),
  fetchOwnerTokenBalance: vi.fn(),
  getPrices: vi.fn(),
  params: { id: '' } as { id: string; tx?: string },
  push: vi.fn(),
}))

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => mocks.params,
  useRouter: () => ({ back: vi.fn(), canGoBack: () => true, push: mocks.push, replace: vi.fn() }),
}))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: { address: ADDRESS }, chain: 'solana:devnet', client: { rpc: {} } }),
}))
vi.mock('@/src/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/src/config')>()
  return { ...original, appRuntimeConfig: { ...original.appRuntimeConfig } }
})
vi.mock('@/src/services/proxyClient', async () => {
  const { getMockMarketChart } = await import('@/src/mocks/proxyFixtures')
  return { proxyClient: { getMarketChart: async (id: string) => getMockMarketChart(id), getPrices: mocks.getPrices } }
})
vi.mock('@/src/solana/slowMoneyClient', () => ({
  createSlowMoneyClient: () => ({
    deposit: mocks.deposit,
    fetchJar: mocks.fetchJar,
    fetchOwnerTokenBalance: mocks.fetchOwnerTokenBalance,
  }),
}))
vi.mock('@/src/storage/jarMeta', () => ({ getJarMeta: async () => ({ name: 'Rent', goalTry: 50_000 }) }))

function onChainJar(overrides = {}) {
  return {
    address: ADDRESS,
    vaultBalanceRaw: 1_000_000_000n,
    decimals: 6,
    account: {
      mint: ADDRESS,
      delaySeconds: 604_800n,
      createdAt: 1_796_000_000n,
      pendingWithdrawAmount: 0n,
      withdrawRequestedAt: 0n,
      ...overrides,
    },
  }
}

async function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <JarDetailScreen />
    </QueryClientProvider>,
  )
}

async function openDeposit() {
  const screen = await renderScreen()
  await fireEvent.press(await screen.findByText('Deposit'))
  await screen.findByText('In wallet: 420 USDC')
  return screen
}

describe('JarDetailScreen', () => {
  beforeEach(async () => {
    vi.resetAllMocks()
    mocks.params = { id: ADDRESS }
    Object.assign(appRuntimeConfig, {
      cluster: 'devnet',
      mints: { USDC: ADDRESS, XAUt0: null, PAXG: null },
      programId: ADDRESS,
      useMocks: false,
    })
    const { getMockPrices } = await import('@/src/mocks/proxyFixtures')
    mocks.getPrices.mockImplementation(async (ids: string[], vs: string[]) => getMockPrices(ids, vs))
    mocks.fetchJar.mockResolvedValue(onChainJar())
    mocks.fetchOwnerTokenBalance.mockResolvedValue({ raw: 420_000_000n, decimals: 6 })
  })

  it('shows the balance, lira value, goal and fixed wait', async () => {
    const screen = await renderScreen()
    expect(await screen.findByText('₺35.500')).toBeTruthy()
    expect(screen.getByText('1.000 USDC')).toBeTruthy()
    expect(screen.getByText('71%')).toBeTruthy()
    expect(screen.getByText('Goal ₺50.000 · ₺14.500 to go')).toBeTruthy()
    expect(screen.getByText('7-day wait, fixed when you made this jar')).toBeTruthy()
    expect(screen.getByText('Data by CoinGecko')).toBeTruthy()
    expect(screen.getByText('Not financial advice')).toBeTruthy()
  })

  it('keeps showing the token balance when the price is unavailable', async () => {
    mocks.getPrices.mockRejectedValue(new Error('down'))
    const screen = await renderScreen()
    expect(await screen.findByText('1.000 USDC')).toBeTruthy()
    expect(await screen.findByText('₺–')).toBeTruthy()
    expect(screen.queryByText('₺0')).toBeNull()
  })

  it('points to a pending withdrawal', async () => {
    mocks.fetchJar.mockResolvedValue(
      onChainJar({ pendingWithdrawAmount: 5_000_000n, withdrawRequestedAt: 1_796_500_000n }),
    )
    const screen = await renderScreen()
    expect(await screen.findByText(/Withdrawal requested/)).toBeTruthy()
    await fireEvent.press(screen.getByText('See your withdrawal'))
    expect(mocks.push).toHaveBeenCalledWith({ pathname: '/jars/[id]/withdraw', params: { id: ADDRESS } })
  })

  it('offers a retry when the jar cannot be loaded', async () => {
    mocks.fetchJar.mockRejectedValueOnce(new Error('RPC down'))
    const screen = await renderScreen()
    expect(await screen.findByText('RPC down')).toBeTruthy()
    await fireEvent.press(screen.getByText('Try again'))
    expect(await screen.findByText('1.000 USDC')).toBeTruthy()
  })

  it('deposits an amount typed with a Turkish decimal comma', async () => {
    mocks.deposit.mockResolvedValue({ amount: 100_500_000n, decimals: 6, signature: 'abcd5678901234wxyz' })
    const screen = await openDeposit()
    await fireEvent.changeText(screen.getByLabelText('Amount in USDC'), '100,5')
    expect(screen.getByText('71% → 78%')).toBeTruthy()
    await fireEvent.press(screen.getByText('Deposit 100,5 USDC'))

    expect(mocks.deposit).toHaveBeenCalledWith({ jar: ADDRESS, amountUi: '100.5' })
    expect(await screen.findByText('100,5 USDC saved')).toBeTruthy()
    expect(screen.getByText('1.100,5 USDC')).toBeTruthy()
    expect(screen.getByText('abcd…wxyz')).toBeTruthy()
  })

  it('does not allow more than the wallet holds', async () => {
    const screen = await openDeposit()
    await fireEvent.changeText(screen.getByLabelText('Amount in USDC'), '421')
    expect(screen.getByText('More than your wallet holds: 420 USDC')).toBeTruthy()
    await fireEvent.press(screen.getByText('Deposit 421 USDC'))
    expect(mocks.deposit).not.toHaveBeenCalled()
  })

  it('fills in the whole wallet balance with Max', async () => {
    const screen = await openDeposit()
    await fireEvent.press(screen.getByText('Max'))
    expect(screen.getByText('Deposit 420 USDC')).toBeTruthy()
  })

  it('reports a failed deposit and rechecks the jar', async () => {
    mocks.deposit.mockRejectedValue(new Error('The wallet session ended'))
    const screen = await openDeposit()
    await fireEvent.press(screen.getByText('25'))
    await fireEvent.press(screen.getByText('Deposit 25 USDC'))
    expect(await screen.findByText('The wallet session ended')).toBeTruthy()
    expect(mocks.fetchJar).toHaveBeenCalledTimes(2)
  })

  it('blocks a second deposit while the first is pending and shows its result on reopening', async () => {
    let finish: (value: unknown) => void = () => {}
    mocks.deposit.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const screen = await openDeposit()
    await fireEvent.press(screen.getByText('25'))
    await fireEvent.press(screen.getByText('Deposit 25 USDC'))
    await fireEvent.press(screen.getByLabelText('Close'))

    await fireEvent.press(screen.getByText('Deposit'))
    await fireEvent.press(screen.getByText('Waiting for your wallet…'))
    expect(mocks.deposit).toHaveBeenCalledOnce()

    await fireEvent.press(screen.getByLabelText('Close'))
    await act(async () => finish({ amount: 25_000_000n, decimals: 6, signature: 'abcd5678901234wxyz' }))
    await fireEvent.press(screen.getByText('Deposit'))
    expect(await screen.findByText('25 USDC saved')).toBeTruthy()
  })

  it('only pretends to deposit in mock mode', async () => {
    appRuntimeConfig.useMocks = true
    mocks.params = { id: 'jar-1' }
    const screen = await openDeposit()
    await fireEvent.press(screen.getByText('100'))
    await fireEvent.press(screen.getByText('Deposit 100 USDC'))
    expect(screen.getByText('Mock build, nothing was sent')).toBeTruthy()
    expect(mocks.deposit).not.toHaveBeenCalled()
  })

  it('agrees with the home screen about mock progress', async () => {
    appRuntimeConfig.useMocks = true
    mocks.params = { id: 'jar-2' }
    const screen = await renderScreen()
    expect(await screen.findByText('64%')).toBeTruthy()
    expect(screen.getByText('₺25.600')).toBeTruthy()
  })
})
