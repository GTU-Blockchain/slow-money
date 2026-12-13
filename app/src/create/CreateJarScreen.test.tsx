import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appRuntimeConfig } from '@/src/config'
import { CreateJarScreen } from '@/src/create/CreateJarScreen'

const PROGRAM_ID = '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
const mocks = vi.hoisted(() => ({
  back: vi.fn(),
  confirmSignature: vi.fn(),
  createJar: vi.fn(),
  params: {} as { goal?: string },
  replace: vi.fn(),
  saveJarMeta: vi.fn(),
}))

vi.mock('expo-router', () => ({
  useFocusEffect: () => {},
  useLocalSearchParams: () => mocks.params,
  useRouter: () => ({ back: mocks.back, replace: mocks.replace }),
}))
vi.mock('@/components/seeker-wallet-provider', () => ({
  useSeekerWallet: () => ({ account: { address: PROGRAM_ID }, client: { rpc: {} }, sendTransactions: vi.fn() }),
}))
vi.mock('@/src/config', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/src/config')>()
  return { ...original, appRuntimeConfig: { ...original.appRuntimeConfig } }
})
vi.mock('@/src/services/proxyClient', async () => {
  const { getMockPrices } = await import('@/src/mocks/proxyFixtures')
  return { proxyClient: { getPrices: async (ids: string[], vs: string[]) => getMockPrices(ids, vs) } }
})
vi.mock('@/src/solana/slowMoneyClient', () => ({
  createSlowMoneyClient: () => ({ confirmSignature: mocks.confirmSignature, createJar: mocks.createJar }),
}))
vi.mock('@/src/storage/jarMeta', () => ({ saveJarMeta: mocks.saveJarMeta }))

function renderScreen() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <CreateJarScreen />
    </QueryClientProvider>,
  )
}

async function renderReview() {
  const screen = await renderScreen()
  await fireEvent.changeText(screen.getByLabelText('Name'), 'New phone')
  await fireEvent.changeText(screen.getByLabelText('Goal in lira'), '60000')
  await fireEvent.press(screen.getByText('Review'))
  return screen
}

describe('CreateJarScreen', () => {
  it.each([
    ['3680', '₺3.680'],
    ['1160524638', '₺1.160.524.638'],
    ['-5', ''],
    ['abc', ''],
  ])('starts with the goal it was opened with (%s)', async (goal, shown) => {
    mocks.params = { goal }
    const screen = await renderScreen()
    expect(screen.getByLabelText('Goal in lira').props.value).toBe(shown)
    mocks.params = {}
  })

  beforeEach(() => {
    vi.resetAllMocks()
    Object.assign(appRuntimeConfig, {
      cluster: 'devnet',
      demoMode: true,
      mints: { USDC: PROGRAM_ID, XAUt0: PROGRAM_ID, PAXG: PROGRAM_ID },
      programId: PROGRAM_ID,
      useMocks: false,
    })
    mocks.createJar.mockResolvedValue({ jar: 'JarAddress', signature: 'Signature' })
    mocks.confirmSignature.mockResolvedValue('confirmed')
  })

  it('formats the goal in lira and converts it at the CoinGecko price', async () => {
    const screen = await renderScreen()
    await fireEvent.changeText(screen.getByLabelText('Goal in lira'), '35500')

    expect(screen.getByDisplayValue('₺35.500')).toBeTruthy()
    expect(await screen.findByText("≈ 1.000 USDC at today's price")).toBeTruthy()
  })

  it('asks for a name before the review', async () => {
    const screen = await renderScreen()
    await fireEvent.press(screen.getByText('Review'))

    expect(screen.getByText('Give your jar a name.')).toBeTruthy()
    expect(screen.getByText('Step 1 of 2')).toBeTruthy()
  })

  it('offers demo waits only in demo mode', async () => {
    const demo = await renderScreen()
    await fireEvent.press(demo.getByText('1 min'))
    expect(demo.getByText(/waits the full 1 minute, even for you/)).toBeTruthy()
    await demo.unmount()

    appRuntimeConfig.demoMode = false
    const production = await renderScreen()
    expect(production.queryByText('1 min')).toBeNull()
  })

  it('requires accepting the wait, then creates the jar and opens it', async () => {
    const screen = await renderReview()
    expect(screen.getByText('Never')).toBeTruthy()

    await fireEvent.press(screen.getByText('Sign and create jar'))
    expect(mocks.createJar).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByRole('checkbox'))
    await fireEvent.press(screen.getByText('Sign and create jar'))
    expect(mocks.createJar).toHaveBeenCalledWith({ mint: PROGRAM_ID, delaySeconds: 259_200 })
    expect(mocks.saveJarMeta).toHaveBeenCalledWith('JarAddress', { name: 'New phone', goalTry: 60_000 })
    expect(mocks.replace).toHaveBeenCalledWith({
      pathname: '/jars/[id]',
      params: { id: 'JarAddress', tx: 'Signature' },
    })
  })

  it('opens the created jar even when its name could not be stored', async () => {
    mocks.saveJarMeta.mockRejectedValue(new Error('disk full'))
    const screen = await renderReview()
    await fireEvent.press(screen.getByRole('checkbox'))
    await fireEvent.press(screen.getByText('Sign and create jar'))
    expect(mocks.replace).toHaveBeenCalledOnce()
  })

  it('does not open a jar whose transaction failed on-chain', async () => {
    mocks.confirmSignature.mockRejectedValue(new Error('The transaction failed on-chain. Nothing was moved.'))
    const screen = await renderReview()
    await fireEvent.press(screen.getByRole('checkbox'))
    await fireEvent.press(screen.getByText('Sign and create jar'))

    expect(await screen.findByText('The transaction failed on-chain. Nothing was moved.')).toBeTruthy()
    expect(mocks.confirmSignature).toHaveBeenCalledWith('Signature')
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('opens the jar when confirmation only timed out', async () => {
    mocks.confirmSignature.mockResolvedValue('unconfirmed')
    const screen = await renderReview()
    await fireEvent.press(screen.getByRole('checkbox'))
    await fireEvent.press(screen.getByText('Sign and create jar'))
    expect(mocks.replace).toHaveBeenCalledOnce()
  })

  it('reports a rejected transaction and stays on the review', async () => {
    mocks.createJar.mockRejectedValue(new Error('User declined'))
    const screen = await renderReview()
    await fireEvent.press(screen.getByRole('checkbox'))
    await fireEvent.press(screen.getByText('Sign and create jar'))

    expect(screen.getByText('User declined')).toBeTruthy()
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('keeps the form when going back from the review', async () => {
    const screen = await renderReview()
    await fireEvent.press(screen.getByLabelText('Back'))
    expect(screen.getByDisplayValue('New phone')).toBeTruthy()
    expect(mocks.back).not.toHaveBeenCalled()
  })

  it('never reaches the wallet in mock mode', async () => {
    appRuntimeConfig.useMocks = true
    const screen = await renderReview()
    await fireEvent.press(screen.getByRole('checkbox'))
    await fireEvent.press(screen.getByText('Sign and create jar'))

    expect(screen.getByText('Mock build')).toBeTruthy()
    expect(mocks.createJar).not.toHaveBeenCalled()
  })
})
