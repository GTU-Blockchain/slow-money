import { useQuery } from '@tanstack/react-query'
import { proxyClient } from '@/src/services/proxyClient'
import { getXRay, type XRay } from '@/src/wallet/xray'
import { describeLoadError } from '@/src/utils/errors'

export type XRayState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'empty' }
  | { status: 'ready'; xray: XRay; lirasPerUsd: number }

/** What a mainnet wallet holds, read through the proxy. Nothing is signed. */
export function useXRay(address: string | null): XRayState | null {
  const holdings = useQuery({
    queryKey: ['xray', address],
    enabled: address !== null,
    queryFn: () => proxyClient.getWallet(address!, { perPage: 100 }),
    staleTime: 60_000,
  })
  const fiat = useQuery({
    queryKey: ['fiat-try'],
    enabled: address !== null,
    queryFn: () => proxyClient.getFiatRates(['try', 'usd']),
    staleTime: 5 * 60_000,
  })

  if (address === null) return null
  const lirasPerUsd = fiat.data ? fiat.data.rates.try / fiat.data.rates.usd : Number.NaN
  if (holdings.data && lirasPerUsd > 0) {
    const xray = getXRay(holdings.data)
    return xray ? { status: 'ready', xray, lirasPerUsd } : { status: 'empty' }
  }
  if (holdings.isFetching || fiat.isFetching) return { status: 'loading' }
  return {
    status: 'error',
    message:
      holdings.error || fiat.error
        ? describeLoadError(holdings.error ?? fiat.error)
        : "The lira rate isn't available right now.",
    retry: () => {
      void holdings.refetch()
      void fiat.refetch()
    },
  }
}
