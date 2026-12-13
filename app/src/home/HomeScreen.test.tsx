import { fireEvent, render } from '@testing-library/react-native'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HomeScreen } from '@/src/home/HomeScreen'
import type { HomeJar, HomeJarsState } from '@/src/home/useHomeJars'

const mocks = vi.hoisted(() => ({ push: vi.fn(), state: null as unknown }))

vi.mock('expo-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/src/home/useHomeJars', () => ({ useHomeJars: () => mocks.state }))

function setState(state: HomeJarsState) {
  mocks.state = state
}

const jar: HomeJar = {
  id: 'a',
  name: 'Rent',
  asset: 'USDC',
  currentValueTry: 41_580,
  goalTry: 50_000,
  delaySeconds: 604_800,
  unlocksAt: null,
}
const nowSeconds = () => Math.floor(Date.now() / 1000)

describe('HomeScreen', () => {
  beforeEach(() => {
    mocks.push.mockClear()
  })

  it('shows the total, progress and wait, and opens the jar', async () => {
    setState({ status: 'ready', jars: [jar, { ...jar, id: 'b', name: 'Trip', currentValueTry: 10_000 }] })
    const screen = await render(<HomeScreen />)

    expect(screen.getByText('₺51.580')).toBeTruthy()
    expect(screen.getByText('2 jars')).toBeTruthy()
    expect(screen.getByText('83%')).toBeTruthy()
    expect(screen.getAllByText('7-day wait')).toHaveLength(2)

    await fireEvent.press(screen.getByText('Rent'))
    expect(mocks.push).toHaveBeenCalledWith({ pathname: '/jars/[id]', params: { id: 'a' } })
  })

  it('counts down a pending withdrawal and opens its countdown', async () => {
    setState({ status: 'ready', jars: [{ ...jar, unlocksAt: nowSeconds() + 2 * 86_400 + 14 * 3_600 + 60 }] })
    const screen = await render(<HomeScreen />)

    await fireEvent.press(screen.getByText('Withdrawal unlocks in 2d 14h'))
    expect(mocks.push).toHaveBeenCalledWith({ pathname: '/jars/[id]/withdraw', params: { id: 'a' } })
  })

  it('says when the wait is over', async () => {
    setState({ status: 'ready', jars: [{ ...jar, unlocksAt: nowSeconds() - 1 }] })
    const screen = await render(<HomeScreen />)
    expect(screen.getByText('Wait is over')).toBeTruthy()
  })

  it('handles a jar without a goal', async () => {
    setState({ status: 'ready', jars: [{ ...jar, goalTry: null }] })
    const screen = await render(<HomeScreen />)
    expect(screen.getByText(/₺41\.580 saved/)).toBeTruthy()
  })

  it('invites the user to create a first jar when there are none', async () => {
    setState({ status: 'ready', jars: [] })
    const screen = await render(<HomeScreen />)

    expect(screen.getByText('No jars yet')).toBeTruthy()
    await fireEvent.press(screen.getByText('Create your first jar'))
    expect(mocks.push).toHaveBeenCalledWith('/jars/create')
  })

  it('never presents a load failure as zero savings', async () => {
    const retry = vi.fn()
    setState({ status: 'error', message: 'Network down', retry })
    const screen = await render(<HomeScreen />)

    expect(screen.getByText('Network down')).toBeTruthy()
    expect(screen.queryByText('₺0')).toBeNull()
    await fireEvent.press(screen.getByText('Try again'))
    expect(retry).toHaveBeenCalledOnce()
  })

  it.each<HomeJarsState>([
    { status: 'loading' },
    { status: 'error', message: 'x' },
    { status: 'ready', jars: [] },
    { status: 'ready', jars: [jar] },
  ])('always shows attribution and the disclaimer ($status)', async (state) => {
    setState(state)
    const screen = await render(<HomeScreen />)
    expect(screen.getByText('Data provided by CoinGecko')).toBeTruthy()
    expect(screen.getByText('Not financial advice')).toBeTruthy()
  })
})
