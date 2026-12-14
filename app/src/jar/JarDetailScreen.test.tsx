import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appRuntimeConfig } from '@/src/config'
import { JarDetailScreen } from '@/src/jar/JarDetailScreen'

const ADDRESS = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const mocks = vi.hoisted(() => ({
  account: undefined as { address: string } | undefined,
  confirmSignature: vi.fn(),
  connect: vi.fn(),
  deposit: vi.fn(),
  fetchJarActivity: vi.fn(),
  fetchJar: vi.fn(),
  fetchOwnerTokenBalance: vi.fn(),
  getOhlc: vi.fn(),
  getPrices: vi.fn(),
  params: { id: '' } as { id: string; tx?: string },
  push: vi.fn(),
}))

// The notification module is native; these stand in for it.
const notify = vi.hoisted(() => ({
  cancelScheduledNotificationAsync: vi.fn(),
  getAllScheduledNotificationsAsync: vi.fn(),
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
}))

vi.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  SchedulableTriggerInputTypes: { DATE: 'date', WEEKLY: 'weekly' },
  cancelScheduledNotificationAsync: notify.cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync: notify.getAllScheduledNotificationsAsync,
  getPermissionsAsync: notify.getPermissionsAsync,
  requestPermissionsAsync: notify.requestPermissionsAsync,
  scheduleNotificationAsync: notify.scheduleNotificationAsync,
  setNotificationChannelAsync: notify.setNotificationChannelAsync,
  setNotificationHandler: vi.fn(),
}))
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => mocks.params,
  useRouter: () => ({ back: vi.fn(), canGoBack: () => true, push: mocks.push, replace: vi.fn() }),
}))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({
    account: mocks.account,
    chain: 'solana:devnet',
    client: { rpc: {} },
    connect: mocks.connect,
  }),
}))
vi.mock('@/src/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/src/config')>()
  return { ...original, appRuntimeConfig: { ...original.appRuntimeConfig } }
})
vi.mock('@/src/services/proxyClient', async () => {
  const { getMockMarketChart } = await import('@/src/mocks/proxyFixtures')
  return {
    proxyClient: {
      getMarketChart: async (id: string) => getMockMarketChart(id),
      getOhlc: mocks.getOhlc,
      getPrices: mocks.getPrices,
    },
  }
})
vi.mock('@/src/solana/slowMoneyClient', () => ({
  createSlowMoneyClient: () => ({
    confirmSignature: mocks.confirmSignature,
    deposit: mocks.deposit,
    fetchJarActivity: mocks.fetchJarActivity,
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
      owner: ADDRESS,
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
    notify.getPermissionsAsync.mockResolvedValue({ status: 'granted' })
    notify.requestPermissionsAsync.mockResolvedValue({ status: 'granted' })
    notify.getAllScheduledNotificationsAsync.mockResolvedValue([])
    mocks.account = { address: ADDRESS }
    mocks.confirmSignature.mockResolvedValue('confirmed')
    mocks.fetchJarActivity.mockResolvedValue([])
    mocks.params = { id: ADDRESS }
    Object.assign(appRuntimeConfig, {
      cluster: 'devnet',
      mints: { USDC: ADDRESS, XAUt0: null, PAXG: null },
      programId: ADDRESS,
      useMocks: false,
    })
    const { getMockOhlc, getMockPrices } = await import('@/src/mocks/proxyFixtures')
    mocks.getOhlc.mockImplementation(async (id: string, vs?: string, days?: '90') => getMockOhlc(id, vs, days))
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
    expect(await screen.findByText('Steady vs panic, last 90 days')).toBeTruthy()
    expect(screen.getByText('₺50.000 over 90 days · USDC')).toBeTruthy()
    expect(screen.getByText('Powered by CoinGecko API')).toBeTruthy()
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

  async function deposit25(screen: Awaited<ReturnType<typeof openDeposit>>) {
    await fireEvent.press(screen.getByText('25'))
    await fireEvent.press(screen.getByText('Deposit 25 USDC'))
  }
  const sent = { amount: 25_000_000n, decimals: 6, signature: 'abcd5678901234wxyz' }

  it('does not say saved until the transaction is confirmed, then rereads the jar', async () => {
    let confirm: (value: unknown) => void = () => {}
    mocks.deposit.mockResolvedValue(sent)
    mocks.confirmSignature.mockReturnValue(new Promise((resolve) => (confirm = resolve)))
    const screen = await openDeposit()
    await deposit25(screen)
    expect(await screen.findByText('Confirming on Solana…')).toBeTruthy()
    expect(screen.queryByText('25 USDC saved')).toBeNull()
    const readsBefore = mocks.fetchJar.mock.calls.length

    await act(async () => confirm('confirmed'))
    expect(await screen.findByText('25 USDC saved')).toBeTruthy()
    expect(mocks.fetchJar.mock.calls.length).toBeGreaterThan(readsBefore)
  })

  it('says sent but not confirmed when confirmation times out', async () => {
    mocks.deposit.mockResolvedValue(sent)
    mocks.confirmSignature.mockResolvedValue('unconfirmed')
    const screen = await openDeposit()
    await deposit25(screen)
    expect(await screen.findByText('Sent, not confirmed yet')).toBeTruthy()
    expect(screen.queryByText('25 USDC saved')).toBeNull()
    expect(screen.getByText('abcd…wxyz')).toBeTruthy()
  })

  it('shows an error when the transaction fails on-chain', async () => {
    mocks.deposit.mockResolvedValue(sent)
    mocks.confirmSignature.mockRejectedValue(new Error('The transaction failed on-chain.'))
    const screen = await openDeposit()
    await deposit25(screen)
    expect(await screen.findByText('The transaction failed on-chain.')).toBeTruthy()
    expect(screen.queryByText('25 USDC saved')).toBeNull()
  })

  it('still blocks a second deposit after the screen is left and opened again', async () => {
    mocks.deposit.mockReturnValue(new Promise(() => {}))
    const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
    const tree = (visit: string) => (
      <QueryClientProvider client={queryClient}>
        <JarDetailScreen key={visit} />
      </QueryClientProvider>
    )
    const screen = await render(tree('first'))
    await fireEvent.press(await screen.findByText('Deposit'))
    await screen.findByText('In wallet: 420 USDC')
    await deposit25(screen)

    await screen.rerender(tree('second'))
    await fireEvent.press(await screen.findByText('Deposit'))
    await fireEvent.press(await screen.findByText('Waiting for your wallet…'))
    expect(mocks.deposit).toHaveBeenCalledOnce()
  })

  it('offers to connect a wallet when none is connected', async () => {
    mocks.account = undefined
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Deposit'))
    await fireEvent.press(await screen.findByText('Connect wallet'))
    expect(mocks.connect).toHaveBeenCalledOnce()
    expect(mocks.deposit).not.toHaveBeenCalled()
  })

  it('turns on a weekly reminder for the owner and asks for permission first', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: true })
    notify.requestPermissionsAsync.mockImplementation(async () => {
      notify.getPermissionsAsync.mockResolvedValue({ status: 'granted' })
      return { status: 'granted' }
    })
    const screen = await renderScreen()
    const toggle = await screen.findByLabelText('Weekly reminder')
    await waitFor(() => expect(toggle.props.disabled).toBeFalsy())
    await fireEvent(toggle, 'valueChange', true)
    await waitFor(() =>
      expect(notify.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          identifier: `weekly-savings-${ADDRESS}`,
          trigger: expect.objectContaining({ type: 'weekly', weekday: 1, hour: 19, minute: 0 }),
        }),
      ),
    )
    expect(notify.requestPermissionsAsync).toHaveBeenCalled()
  })

  it('says so when notifications are blocked and leaves the weekly reminder off', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ status: 'denied', canAskAgain: false })
    const screen = await renderScreen()
    const toggle = await screen.findByLabelText('Weekly reminder')
    await waitFor(() => expect(toggle.props.disabled).toBeFalsy())
    await fireEvent(toggle, 'valueChange', true)
    expect(await screen.findByText(/Notifications are off for Slow Money/)).toBeTruthy()
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalledWith(
      expect.objectContaining({ identifier: `weekly-savings-${ADDRESS}` }),
    )
  })

  it("offers no actions on another wallet's jar", async () => {
    mocks.fetchJar.mockResolvedValue(onChainJar({ owner: 'someone-else' }))
    const screen = await renderScreen()
    expect(await screen.findByText('Another wallet owns this jar')).toBeTruthy()
    expect(screen.queryByText('Deposit')).toBeNull()
    expect(screen.queryByText('Request withdrawal')).toBeNull()
    expect(screen.queryByLabelText('Weekly reminder')).toBeNull()
  })

  it('keeps looking for a jar that was just created', async () => {
    mocks.params = { id: ADDRESS, tx: 'sig' }
    mocks.fetchJar.mockResolvedValue({ ...onChainJar(), vaultBalanceRaw: 0n })
    mocks.fetchJar.mockResolvedValueOnce(null)
    const screen = await renderScreen()
    await act(async () => new Promise((resolve) => setTimeout(resolve, 300)))
    expect(screen.queryByText("We couldn't find this jar on-chain.")).toBeNull()
    expect(await screen.findByText('0 USDC', {}, { timeout: 4000 })).toBeTruthy()
    expect(screen.getByText('Jar created')).toBeTruthy()
  })

  it('drops the new-jar notice once the jar has been used', async () => {
    mocks.params = { id: ADDRESS, tx: 'sig' }
    const funded = await renderScreen()
    expect(await funded.findByText('1.000 USDC')).toBeTruthy()
    expect(funded.queryByText('Jar created')).toBeNull()
    await funded.unmount()

    // Emptied again: the balance is zero, but the history is not.
    mocks.fetchJar.mockResolvedValue({ ...onChainJar(), vaultBalanceRaw: 0n })
    mocks.fetchJarActivity.mockResolvedValue([{ signature: 'a', kind: 'withdraw', amountRaw: 5n, at: 1_796_100_000 }])
    const emptied = await renderScreen()
    expect(await emptied.findByText(/Withdrawal ·/)).toBeTruthy()
    expect(emptied.queryByText('Jar created')).toBeNull()
  })

  it('lists past deposits and withdrawals', async () => {
    mocks.fetchJarActivity.mockResolvedValue([
      { signature: 'a', kind: 'withdraw', amountRaw: 5_000_000n, at: 1_796_100_000 },
      { signature: 'b', kind: 'deposit', amountRaw: 100_000_000n, at: 1_796_000_000 },
    ])
    const screen = await renderScreen()
    expect(await screen.findByText('+100 USDC')).toBeTruthy()
    expect(screen.getByText('−5 USDC')).toBeTruthy()
  })

  it('says so when past transactions cannot be loaded', async () => {
    mocks.fetchJarActivity.mockRejectedValue(new Error('429'))
    const screen = await renderScreen()
    expect(await screen.findByText("Past transactions couldn't be loaded.")).toBeTruthy()
  })

  it('hides the steady vs panic card when OHLC history fails to load', async () => {
    mocks.getOhlc.mockRejectedValue(new Error('429'))
    const screen = await renderScreen()
    expect(await screen.findByText('₺35.500')).toBeTruthy()
    expect(screen.queryByText(/Steady vs panic/)).toBeNull()
  })

  it('offers a retry when the wallet balance cannot be read', async () => {
    mocks.fetchOwnerTokenBalance.mockRejectedValueOnce(new Error('429'))
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Deposit'))
    await fireEvent.press(await screen.findByText("Couldn't read your wallet. Try again"))
    expect(await screen.findByText('In wallet: 420 USDC')).toBeTruthy()
  })
})
