import { useQuery } from '@tanstack/react-query'
import { ASSET_COINGECKO_IDS, type SupportedAssetSymbol } from '@/src/config'
import { computeDcaVsPanic, type DcaVsPanicResult, resolveDcaTotalTry } from '@/src/jar/dcaVsPanic'
import { proxyClient } from '@/src/services/proxyClient'

export const DCA_LOOKBACK_DAYS = 90
const STALE_TIME_MS = 30 * 60_000

export interface DcaVsPanicState {
  isLoading: boolean
  result: DcaVsPanicResult | null
}

/** Fetches 90-day TRY OHLC candles for a supported jar asset and computes the steady-vs-panic comparison. */
export function useDcaVsPanic(asset: SupportedAssetSymbol | null, goalTry: number | null): DcaVsPanicState {
  const id = asset ? ASSET_COINGECKO_IDS[asset] : null
  const query = useQuery({
    queryKey: ['ohlc-try', id, String(DCA_LOOKBACK_DAYS)],
    enabled: id !== null,
    queryFn: () => proxyClient.getOhlc(id!, 'try', '90'),
    staleTime: STALE_TIME_MS,
  })

  if (id === null || query.isError) {
    return { isLoading: false, result: null }
  }

  if (query.isLoading) {
    return { isLoading: true, result: null }
  }

  const candles = query.data?.candles ?? []
  return {
    isLoading: false,
    result: computeDcaVsPanic(candles, resolveDcaTotalTry(goalTry)),
  }
}
