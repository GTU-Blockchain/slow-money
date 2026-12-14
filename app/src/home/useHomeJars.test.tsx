import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render } from '@testing-library/react-native'
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appRuntimeConfig } from '@/src/config'
import { HomeScreen } from '@/src/home/HomeScreen'
import { DEFAULT_REQUEST_TIMEOUT_MS } from '@/src/utils/timeout'

// The home screen against the chain: the real hook, with the RPC client, storage and proxy replaced.

const OWNER = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const USDC = 'HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu'
const XAUT = '2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6'
const UNKNOWN = 'CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz'
const mocks = vi.hoisted(() => ({
  fetchOwnerJars: vi.fn(),
  focus: () => {},
  getPrices: vi.fn(),
  push: vi.fn(),
}))

vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => {
    mocks.focus = effect
  },
  useRouter: () => ({ push: mocks.push }),
}))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: { address: OWNER }, chain: 'solana:devnet', client: { rpc: {} } }),
}))
vi.mock('@/src/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/src/config')>()
  return { ...original, appRuntimeConfig: { ...original.appRuntimeConfig } }
})
vi.mock('@/src/services/proxyClient', () => ({ proxyClient: { getPrices: mocks.getPrices } }))
vi.mock('@/src/solana/slowMoneyClient', () => ({
  createSlowMoneyClient: () => ({ fetchOwnerJars: mocks.fetchOwnerJars }),
}))
vi.mock('@/src/storage/jarMeta', () => ({
  getJarMetas: async () => ({ rent: { name: 'Rent', goalTry: 50_000 } }),
}))

function jar(address: string, { mint = USDC, createdAt = 1_000, raw = 1_000_000_000n, pending = 0n } = {}) {
  return {
    address,
    vaultBalanceRaw: raw,
    decimals: 6,
    account: {
      mint,
      delaySeconds: 604_800n,
      createdAt: BigInt(createdAt),
      pendingWithdrawAmount: pending,
      withdrawRequestedAt: pending > 0n ? BigInt(Math.floor(Date.now() / 1000)) : 0n,
    },
  }
}

function prices(values: Record<string, number>) {
  return { prices: Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { prices: { try: value } }])) }
}

async function renderHome(retryDelay: number | undefined = 0) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: 0, retry: false, ...(retryDelay !== undefined ? { retryDelay } : {}) } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <HomeScreen />
    </QueryClientProvider>,
  )
}

describe('HomeScreen on-chain', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  beforeEach(() => {
    vi.resetAllMocks()
    Object.assign(appRuntimeConfig, {
      mints: { USDC, XAUt0: XAUT, PAXG: null },
      programId: OWNER,
      useMocks: false,
    })
    mocks.getPrices.mockResolvedValue(prices({ 'usd-coin': 35, 'tether-gold-tokens': 100_000 }))
    mocks.fetchOwnerJars.mockResolvedValue([])
  })

  it('lists the jars oldest first with their lira value and total', async () => {
    mocks.fetchOwnerJars.mockResolvedValue([
      jar('gold', { mint: XAUT, createdAt: 2_000, raw: 500_000n }),
      jar('rent', { createdAt: 1_000 }),
    ])
    const screen = await renderHome()

    expect(await screen.findByText('₺85.000')).toBeTruthy()
    expect(screen.getByText('2 jars')).toBeTruthy()
    expect(screen.getByText('70%')).toBeTruthy()
    expect(screen.getAllByText(/^(Rent|Savings jar)$/).map((node) => node.props.children)).toEqual([
      'Rent',
      'Savings jar',
    ])
  })

  it('opens the countdown of a pending jar', async () => {
    mocks.fetchOwnerJars.mockResolvedValue([jar('rent', { pending: 1n })])
    const screen = await renderHome()
    await fireEvent.press(await screen.findByText(/Withdrawal unlocks in/))
    expect(mocks.push).toHaveBeenCalledWith({ pathname: '/jars/[id]/withdraw', params: { id: 'rent' } })
  })

  it('invites a wallet without jars to create one', async () => {
    const screen = await renderHome()
    expect(await screen.findByText('Create your first jar')).toBeTruthy()
  })

  it('offers a retry when the jars cannot be read', async () => {
    mocks.fetchOwnerJars.mockRejectedValue(new Error('RPC is down'))
    const screen = await renderHome()
    expect(await screen.findByText('RPC is down')).toBeTruthy()
    expect(screen.queryByText('₺0')).toBeNull()

    mocks.fetchOwnerJars.mockResolvedValue([jar('rent')])
    await fireEvent.press(screen.getByText('Try again'))
    expect(await screen.findByText('Rent')).toBeTruthy()
  })

  it('shows token amounts, not zero lira, when prices are unavailable', async () => {
    mocks.fetchOwnerJars.mockResolvedValue([jar('rent')])
    mocks.getPrices.mockRejectedValue(new Error('proxy is down'))
    const screen = await renderHome()
    expect(await screen.findByText('1.000 USDC')).toBeTruthy()
    expect(screen.getByText('₺–')).toBeTruthy()
    expect(screen.queryByText('₺0')).toBeNull()
  })

  it('still lists a jar in a token this build does not know', async () => {
    mocks.fetchOwnerJars.mockResolvedValue([jar('rent'), jar('other', { mint: UNKNOWN })])
    const screen = await renderHome()
    expect(await screen.findByText('2 jars')).toBeTruthy()
    expect(screen.getByText('1.000 CQNY…bYAz')).toBeTruthy()
    // Only the jar with a price is counted: in the total and on its own card.
    expect(screen.getAllByText('₺35.000')).toHaveLength(2)
  })

  it('reads the jars again when the screen comes back into focus', async () => {
    const screen = await renderHome()
    await screen.findByText('Create your first jar')
    mocks.fetchOwnerJars.mockResolvedValue([jar('rent')])
    await act(async () => mocks.focus())
    expect(await screen.findByText('Rent')).toBeTruthy()
  })

  it('shows an error with retry within 30 s when the jars fetch hangs', async () => {
    vi.useFakeTimers()
    mocks.fetchOwnerJars.mockReturnValue(new Promise(() => {}))

    const screen = await renderHome(undefined)
    expect(screen.getByLabelText('Loading your jars')).toBeTruthy()

    // Attempt 1 times out at 12 s, React Query waits 1 s to retry once, attempt 2 times out at 12 s (< 30 s total).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS + 1_000 + DEFAULT_REQUEST_TIMEOUT_MS + 500)
    })

    expect(mocks.fetchOwnerJars).toHaveBeenCalledTimes(2)
    expect(screen.queryByLabelText('Loading your jars')).toBeNull()
    expect(screen.getByText(/took too long/i)).toBeTruthy()
    expect(screen.getByText('Try again')).toBeTruthy()
  })

  it('still shows jars with ₺– when the prices fetch hangs', async () => {
    vi.useFakeTimers()
    mocks.fetchOwnerJars.mockResolvedValue([jar('rent')])
    mocks.getPrices.mockReturnValue(new Promise(() => {}))

    const screen = await renderHome(undefined)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS + 1_000 + DEFAULT_REQUEST_TIMEOUT_MS + 500)
    })

    expect(screen.queryByLabelText('Loading your jars')).toBeNull()
    expect(screen.getByText('1.000 USDC')).toBeTruthy()
    expect(screen.getByText('₺–')).toBeTruthy()
    expect(screen.queryByText('₺0')).toBeNull()
  })
})
