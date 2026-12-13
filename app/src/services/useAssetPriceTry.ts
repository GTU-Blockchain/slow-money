import { useQuery } from '@tanstack/react-query'
import { ASSET_COINGECKO_IDS, type SupportedAssetSymbol } from '@/src/config'
import { proxyClient } from '@/src/services/proxyClient'

/** Latest CoinGecko price of one token in lira. `price` is `null` while loading and when unavailable. */
export function useAssetPriceTry(asset: SupportedAssetSymbol | null): { isLoading: boolean; price: number | null } {
  const id = asset ? ASSET_COINGECKO_IDS[asset] : null
  const { data, isLoading } = useQuery({
    queryKey: ['asset-price-try', id],
    enabled: id !== null,
    queryFn: () => proxyClient.getPrices([id!], ['try']),
    refetchInterval: 60_000,
    staleTime: 60_000,
  })
  const price = id ? data?.prices[id]?.prices.try : undefined
  return { isLoading, price: price && price > 0 ? price : null }
}
