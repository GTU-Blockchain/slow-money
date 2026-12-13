import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import React from 'react'
import { Share } from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupportedAssetSymbol } from '@/src/config'
import { DcaVsPanicCard } from '@/src/jar/DcaVsPanicCard'
import { computeDcaVsPanic } from '@/src/jar/dcaVsPanic'
import { DCA_LOOKBACK_DAYS, useDcaVsPanic } from '@/src/jar/useDcaVsPanic'
import type { OhlcCandle } from '@/src/services/contract'

const mocks = vi.hoisted(() => ({
  getOhlc: vi.fn(),
}))

vi.mock('@/src/services/proxyClient', () => ({
  proxyClient: {
    getOhlc: mocks.getOhlc,
  },
}))

const DAY_MS = 86_400_000
const START_MS = 1_730_000_000_000
const candle = (dayOffset: number, close: number): OhlcCandle => [
  START_MS + dayOffset * DAY_MS,
  close,
  close * 1.01,
  close * 0.99,
  close,
]
const SAMPLE_CANDLES: OhlcCandle[] = [candle(0, 100), candle(7, 120), candle(14, 60), candle(21, 120)]

function ConnectedDcaCard({
  asset,
  assetLabel,
  goalTry,
}: {
  asset: SupportedAssetSymbol | null
  assetLabel: string
  goalTry: number | null
}) {
  const { result } = useDcaVsPanic(asset, goalTry)
  if (!result) return null
  return <DcaVsPanicCard assetLabel={assetLabel} days={DCA_LOOKBACK_DAYS} result={result} />
}

function renderWithQuery(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: 0, retry: false } } })
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
}

describe('DcaVsPanicCard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders both TRY values, difference, disclaimer, attribution, and shares the summary', async () => {
    const shareSpy = vi.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined })
    const result = computeDcaVsPanic(SAMPLE_CANDLES, 10_000)!

    const screen = await render(<DcaVsPanicCard assetLabel="XAUt0" days={90} result={result} />)

    expect(screen.getByText('Steady vs panic, last 90 days')).toBeTruthy()
    expect(screen.getByText('₺10.000 over 90 days · XAUt0')).toBeTruthy()
    expect(screen.getByText('Steady saving')).toBeTruthy()
    expect(screen.getByText('Panic sell')).toBeTruthy()
    expect(screen.getByText('₺13.000')).toBeTruthy()
    expect(screen.getByText('₺6.000')).toBeTruthy()
    expect(screen.getByText('+₺7.000 difference')).toBeTruthy()
    expect(screen.getByText('Past prices, not a prediction.')).toBeTruthy()
    expect(screen.getByText('Data by CoinGecko')).toBeTruthy()
    expect(screen.getByText('Not financial advice')).toBeTruthy()

    await fireEvent.press(screen.getByText('Share'))
    expect(shareSpy).toHaveBeenCalledOnce()
    const payload = shareSpy.mock.calls[0][0]
    expect(payload.message).toContain('Slow Money')
    expect(payload.message).toContain('XAUt0')
    expect(payload.message).toContain('last 90 days')
    expect(payload.message).toContain('₺13.000')
    expect(payload.message).toContain('₺6.000')
    expect(payload.message).toContain('Data by CoinGecko. Not financial advice.')
  })

  it('fetches 90-day TRY OHLC data and uses the jar goal when set', async () => {
    mocks.getOhlc.mockResolvedValue({
      id: 'tether-gold-tokens',
      vs: 'try',
      days: '90',
      candles: SAMPLE_CANDLES,
      cached: true,
    })

    const screen = await renderWithQuery(<ConnectedDcaCard asset="XAUt0" assetLabel="XAUt0" goalTry={50_000} />)

    expect(await screen.findByText('₺50.000 over 90 days · XAUt0')).toBeTruthy()
    expect(screen.getByText('₺65.000')).toBeTruthy()
    expect(screen.getByText('₺30.000')).toBeTruthy()
    expect(mocks.getOhlc).toHaveBeenCalledWith('tether-gold-tokens', 'try', '90')
  })

  it('falls back to ₺10.000 when the jar has no goal', async () => {
    mocks.getOhlc.mockResolvedValue({
      id: 'usd-coin',
      vs: 'try',
      days: '90',
      candles: SAMPLE_CANDLES,
      cached: true,
    })

    const screen = await renderWithQuery(<ConnectedDcaCard asset="USDC" assetLabel="USDC" goalTry={null} />)

    expect(await screen.findByText('₺10.000 over 90 days · USDC')).toBeTruthy()
    expect(mocks.getOhlc).toHaveBeenCalledWith('usd-coin', 'try', '90')
  })

  it('hides gracefully while loading, on error, without an asset id, and with fewer than 2 candles', async () => {
    // Loading
    mocks.getOhlc.mockReturnValue(new Promise(() => {}))
    const loading = await renderWithQuery(<ConnectedDcaCard asset="USDC" assetLabel="USDC" goalTry={null} />)
    expect(loading.queryByText(/Steady vs panic/)).toBeNull()
    await loading.unmount()

    // Error
    mocks.getOhlc.mockRejectedValue(new Error('upstream down'))
    const errored = await renderWithQuery(<ConnectedDcaCard asset="USDC" assetLabel="USDC" goalTry={null} />)
    await waitFor(() => expect(mocks.getOhlc).toHaveBeenCalledTimes(2))
    expect(errored.queryByText(/Steady vs panic/)).toBeNull()
    await errored.unmount()

    // No asset id
    mocks.getOhlc.mockClear()
    const unknownAsset = await renderWithQuery(<ConnectedDcaCard asset={null} assetLabel="abcd…wxyz" goalTry={null} />)
    expect(unknownAsset.queryByText(/Steady vs panic/)).toBeNull()
    expect(mocks.getOhlc).not.toHaveBeenCalled()
    await unknownAsset.unmount()

    // Fewer than 2 candles
    mocks.getOhlc.mockResolvedValue({
      id: 'pax-gold',
      vs: 'try',
      days: '90',
      candles: [candle(0, 100)],
      cached: true,
    })
    const tooShort = await renderWithQuery(<ConnectedDcaCard asset="PAXG" assetLabel="PAXG" goalTry={null} />)
    await waitFor(() => expect(mocks.getOhlc).toHaveBeenCalledOnce())
    expect(tooShort.queryByText(/Steady vs panic/)).toBeNull()
  })
})
