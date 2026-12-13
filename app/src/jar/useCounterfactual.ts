import { useQuery } from '@tanstack/react-query'
import { ASSET_COINGECKO_IDS } from '@/src/config'
import { getCounterfactual, getHoldingStart, priceAt } from '@/src/jar/counterfactual'
import { useJarActivity } from '@/src/jar/useJarActivity'
import type { JarDetail } from '@/src/jar/useJarDetail'
import { proxyClient } from '@/src/services/proxyClient'
import { useAssetPriceTry } from '@/src/services/useAssetPriceTry'

const DAY = 86_400

/** Price now, price when the withdrawal was requested, and the "if you hadn't touched it" comparison. */
export function useCounterfactual(jar: JarDetail, now: number) {
  const { price } = useAssetPriceTry(jar.asset)
  const { activity } = useJarActivity(jar.id)
  const start = getHoldingStart(activity, jar.balanceRaw)
  // At least 30 days, which CoinGecko still serves hourly, and far enough back for the first deposit.
  const days = String(Math.min(999, Math.max(30, start === null ? 0 : Math.ceil((now - start) / DAY) + 1)))
  const id = jar.asset ? ASSET_COINGECKO_IDS[jar.asset] : null
  const chart = useQuery({
    queryKey: ['market-chart-try', id, days],
    enabled: id !== null,
    queryFn: () => proxyClient.getMarketChart(id!, 'try', days),
    staleTime: 10 * 60_000,
  })
  const history = chart.data?.prices ?? []

  return {
    price,
    priceWhenRequested: jar.withdrawRequestedAt === null ? null : priceAt(history, jar.withdrawRequestedAt),
    comparison:
      price === null
        ? null
        : getCounterfactual({
            activity,
            balanceRaw: jar.balanceRaw,
            decimals: jar.decimals,
            history,
            priceNow: price,
            now,
          }),
  }
}
