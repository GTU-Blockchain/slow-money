import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render } from '@testing-library/react-native'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appRuntimeConfig } from '@/src/config'
import { WithdrawScreen } from '@/src/jar/WithdrawScreen'

const ADDRESS = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const WAIT = 259_200
const mocks = vi.hoisted(() => ({
  account: undefined as { address: string } | undefined,
  back: vi.fn(),
  cancelWithdraw: vi.fn(),
  confirmSignature: vi.fn(),
  connect: vi.fn(),
  fetchJar: vi.fn(),
  fetchJarActivity: vi.fn(),
  getPrices: vi.fn(),
  params: { id: '' },
  requestWithdraw: vi.fn(),
  withdraw: vi.fn(),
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
  AndroidImportance: { HIGH: 4 },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  SchedulableTriggerInputTypes: { DATE: 'date' },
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
  useRouter: () => ({ back: mocks.back, canGoBack: () => true, push: vi.fn(), replace: vi.fn() }),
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
  return { proxyClient: { getMarketChart: async (id: string) => getMockMarketChart(id), getPrices: mocks.getPrices } }
})
vi.mock('@/src/solana/slowMoneyClient', () => ({
  createSlowMoneyClient: () => ({
    cancelWithdraw: mocks.cancelWithdraw,
    confirmSignature: mocks.confirmSignature,
    fetchJar: mocks.fetchJar,
    fetchJarActivity: mocks.fetchJarActivity,
    requestWithdraw: mocks.requestWithdraw,
    withdraw: mocks.withdraw,
  }),
}))
vi.mock('@/src/storage/jarMeta', () => ({ getJarMeta: async () => ({ name: 'Rent', goalTry: 50_000 }) }))

const now = () => Math.floor(Date.now() / 1000)

function jar(overrides = {}) {
  return {
    address: ADDRESS,
    vaultBalanceRaw: 1_000_000_000n,
    decimals: 6,
    account: {
      owner: ADDRESS,
      mint: ADDRESS,
      delaySeconds: BigInt(WAIT),
      createdAt: 1_796_000_000n,
      pendingWithdrawAmount: 0n,
      withdrawRequestedAt: 0n,
      ...overrides,
    },
  }
}
const waiting = () => jar({ pendingWithdrawAmount: 250_000_000n, withdrawRequestedAt: BigInt(now() - 3_600) })
const unlocked = () => jar({ pendingWithdrawAmount: 250_000_000n, withdrawRequestedAt: BigInt(now() - WAIT - 5) })

async function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <WithdrawScreen />
    </QueryClientProvider>,
  )
}

describe('WithdrawScreen', () => {
  beforeEach(async () => {
    vi.resetAllMocks()
    notify.getPermissionsAsync.mockResolvedValue({ status: 'granted' })
    notify.requestPermissionsAsync.mockResolvedValue({ status: 'granted' })
    notify.getAllScheduledNotificationsAsync.mockResolvedValue([])
    mocks.account = { address: ADDRESS }
    mocks.params = { id: ADDRESS }
    Object.assign(appRuntimeConfig, {
      cluster: 'devnet',
      mints: { USDC: ADDRESS, XAUt0: null, PAXG: null },
      programId: ADDRESS,
      useMocks: false,
    })
    const { getMockPrices } = await import('@/src/mocks/proxyFixtures')
    mocks.getPrices.mockImplementation(async (ids: string[], vs: string[]) => getMockPrices(ids, vs))
    mocks.fetchJar.mockResolvedValue(jar())
    mocks.fetchJarActivity.mockResolvedValue([])
    mocks.confirmSignature.mockResolvedValue('confirmed')
    mocks.cancelWithdraw.mockResolvedValue({ signature: 'sig' })
    mocks.requestWithdraw.mockResolvedValue({ signature: 'sig', amount: 250_000_000n })
    mocks.withdraw.mockResolvedValue({ signature: 'abcd5678901234wxyz', amount: 250_000_000n })
  })

  it('requests part of the balance, then shows the countdown', async () => {
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('25%'))
    expect(screen.getByText('This starts a 3-day wait')).toBeTruthy()
    mocks.fetchJar.mockResolvedValue(waiting())
    await fireEvent.press(screen.getByText('Start the 3-day wait'))

    expect(mocks.requestWithdraw).toHaveBeenCalledWith({ jar: ADDRESS, amountUi: '250' })
    expect(await screen.findByText('Unlocks in')).toBeTruthy()
  })

  it('does not let you ask for more than the jar holds', async () => {
    const screen = await renderScreen()
    await fireEvent.changeText(await screen.findByLabelText('Amount in USDC'), '1001')
    await fireEvent.press(screen.getByText('Start the 3-day wait'))
    expect(screen.getByText('More than this jar holds')).toBeTruthy()
    expect(mocks.requestWithdraw).not.toHaveBeenCalled()
  })

  it('keeps saving without sending anything', async () => {
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Keep saving instead'))
    expect(mocks.back).toHaveBeenCalled()
    expect(mocks.requestWithdraw).not.toHaveBeenCalled()
  })

  it('counts down with the withdraw button locked', async () => {
    mocks.fetchJar.mockResolvedValue(waiting())
    const screen = await renderScreen()
    expect(await screen.findByText(/^2d 2[23]h/)).toBeTruthy()
    expect(screen.getByText(/Withdraw · locked until/)).toBeTruthy()
    await fireEvent.press(screen.getByText(/Withdraw · locked until/))
    expect(mocks.withdraw).not.toHaveBeenCalled()
  })

  it('cancels a pending request and goes back', async () => {
    mocks.fetchJar.mockResolvedValue(waiting())
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Cancel and keep saving'))
    await act(async () => {})
    expect(mocks.cancelWithdraw).toHaveBeenCalledWith({ jar: ADDRESS })
    expect(mocks.back).toHaveBeenCalled()
  })

  it('shows what the jar was put in at and what it is worth now', async () => {
    mocks.fetchJar.mockResolvedValue(waiting())
    mocks.fetchJarActivity.mockResolvedValue([
      { signature: 'a', kind: 'deposit', amountRaw: 1_000_000_000n, at: now() - 5 * 86_400 },
    ])
    const screen = await renderScreen()
    expect(await screen.findByText(/^Put in since/)).toBeTruthy()
    expect(screen.getByText('Worth today')).toBeTruthy()
  })

  it('looks 30 days back for money put in today', async () => {
    mocks.fetchJar.mockResolvedValue(waiting())
    const screen = await renderScreen()
    expect(await screen.findByText('30 days ago')).toBeTruthy()
    expect(screen.getByText('Today')).toBeTruthy()
  })

  it('asks "Still want it?" once unlocked and withdraws', async () => {
    mocks.fetchJar.mockResolvedValue(unlocked())
    const screen = await renderScreen()
    expect(await screen.findByText('Still want it?')).toBeTruthy()
    await fireEvent.press(screen.getByText('Withdraw 250 USDC'))
    expect(mocks.withdraw).toHaveBeenCalledWith({ jar: ADDRESS })
    expect(await screen.findByText('250 USDC is back in your wallet')).toBeTruthy()
  })

  it('does not say the money is back before confirmation', async () => {
    mocks.fetchJar.mockResolvedValue(unlocked())
    mocks.confirmSignature.mockResolvedValue('unconfirmed')
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Withdraw 250 USDC'))
    expect(await screen.findByText('Sent, not confirmed yet')).toBeTruthy()
    expect(screen.queryByText('250 USDC is back in your wallet')).toBeNull()
  })

  it('shows why a withdrawal failed', async () => {
    mocks.fetchJar.mockResolvedValue(unlocked())
    mocks.withdraw.mockRejectedValue(new Error('The wallet session ended'))
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Withdraw 250 USDC'))
    expect(await screen.findByText('The wallet session ended')).toBeTruthy()
  })

  it('asks for a wallet before doing anything', async () => {
    mocks.account = undefined
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Connect wallet'))
    expect(mocks.connect).toHaveBeenCalledOnce()
    expect(screen.queryByText('Start the 3-day wait')).toBeNull()
  })

  it("offers no actions on another wallet's jar", async () => {
    mocks.account = { address: 'someone-else' }
    const screen = await renderScreen()
    expect(await screen.findByText('Another wallet owns this jar')).toBeTruthy()
    expect(screen.queryByText('Start the 3-day wait')).toBeNull()
  })

  it('only pretends in mock mode', async () => {
    appRuntimeConfig.useMocks = true
    mocks.params = { id: 'jar-2' }
    const screen = await renderScreen()
    await fireEvent.press(await screen.findByText('Cancel and keep saving'))
    expect(screen.getByText('Mock build, nothing was sent')).toBeTruthy()
    expect(mocks.cancelWithdraw).not.toHaveBeenCalled()
  })

  it('sets a reminder for when the wait is over', async () => {
    const requestedAt = now() - 3_600
    mocks.fetchJar.mockResolvedValue(
      jar({ pendingWithdrawAmount: 250_000_000n, withdrawRequestedAt: BigInt(requestedAt) }),
    )
    const screen = await renderScreen()
    await screen.findByText('Unlocks in')
    await vi.waitFor(() => expect(notify.scheduleNotificationAsync).toHaveBeenCalledTimes(1))
    const [request] = notify.scheduleNotificationAsync.mock.calls[0]
    expect(request.identifier).toBe(`withdraw-ready-${ADDRESS}`)
    expect(request.content.title).toBe('Still want it?')
    expect(request.content.body).toBe('Your 3-day wait for Rent is over. You can withdraw now or keep saving.')
    expect(request.content.data.url).toBe(`/jars/${ADDRESS}/withdraw`)
    expect(request.trigger.date).toEqual(new Date((requestedAt + WAIT) * 1000))
  })

  it('removes the reminder when nothing is pending', async () => {
    const screen = await renderScreen()
    await screen.findByText('How much?')
    await vi.waitFor(() =>
      expect(notify.cancelScheduledNotificationAsync).toHaveBeenCalledWith(`withdraw-ready-${ADDRESS}`),
    )
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('asks for notifications before the wallet opens', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ canAskAgain: true, status: 'denied' })
    const screen = await renderScreen()
    expect(await screen.findByText("We'll remind you when it's ready, even if the app is closed.")).toBeTruthy()
    await fireEvent.press(await screen.findByText('25%'))
    await fireEvent.press(screen.getByText('Start the 3-day wait'))
    await vi.waitFor(() => expect(mocks.requestWithdraw).toHaveBeenCalled())
    expect(notify.requestPermissionsAsync).toHaveBeenCalledTimes(1)
    expect(notify.requestPermissionsAsync.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.requestWithdraw.mock.invocationCallOrder[0],
    )
  })

  it('says so when notifications are off, and still lets you start the wait', async () => {
    notify.getPermissionsAsync.mockResolvedValue({ canAskAgain: false, status: 'denied' })
    const screen = await renderScreen()
    expect(
      await screen.findByText('Notifications are off for Slow Money, so check back when the wait is over.'),
    ).toBeTruthy()
    await fireEvent.press(await screen.findByText('25%'))
    await fireEvent.press(screen.getByText('Start the 3-day wait'))
    await vi.waitFor(() => expect(mocks.requestWithdraw).toHaveBeenCalled())
    expect(notify.requestPermissionsAsync).not.toHaveBeenCalled()
  })

  it("never sets or removes reminders for another wallet's jar", async () => {
    mocks.account = { address: 'So11111111111111111111111111111111111111112' }
    mocks.fetchJar.mockResolvedValue(waiting())
    const screen = await renderScreen()
    await screen.findByText('Another wallet owns this jar')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
    expect(notify.cancelScheduledNotificationAsync).not.toHaveBeenCalled()
  })

  it('sets no reminder before a wallet is connected', async () => {
    mocks.account = undefined
    mocks.fetchJar.mockResolvedValue(waiting())
    const screen = await renderScreen()
    await screen.findByText('Connect wallet')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
  })

  it('never sets reminders for mock jars', async () => {
    appRuntimeConfig.useMocks = true
    mocks.params = { id: 'jar-2' }
    const screen = await renderScreen()
    await screen.findByText('Cancel and keep saving')
    expect(notify.scheduleNotificationAsync).not.toHaveBeenCalled()
    expect(notify.cancelScheduledNotificationAsync).not.toHaveBeenCalled()
  })

  it('shows the required notices', async () => {
    const screen = await renderScreen()
    await screen.findByText('How much?')
    expect(screen.getByText('Data provided by CoinGecko')).toBeTruthy()
    expect(screen.getByText('Not financial advice')).toBeTruthy()
  })
})
