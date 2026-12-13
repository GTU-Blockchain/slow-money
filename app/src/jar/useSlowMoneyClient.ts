import { type Address, address } from '@solana/kit'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig, ASSET_COINGECKO_IDS, type SupportedAssetSymbol } from '@/src/config'
import { proxyClient } from '@/src/services/proxyClient'
import { createSlowMoneyClient } from '@/src/solana/slowMoneyClient'

export function findAsset(mint: string): SupportedAssetSymbol | null {
  const entries = Object.entries(appRuntimeConfig.mints) as [SupportedAssetSymbol, string | null][]
  return entries.find(([, configured]) => configured === mint)?.[0] ?? null
}

async function fetchUsdPrice(mint: Address): Promise<number> {
  const asset = findAsset(mint)
  if (!asset) return Number.NaN
  const id = ASSET_COINGECKO_IDS[asset]
  return (await proxyClient.getPrices([id], ['usd'])).prices[id]?.prices.usd ?? Number.NaN
}

/** Returns a factory for the program client bound to the connected wallet. Needs `programId`. */
export function useSlowMoneyClient() {
  const { account, client, sendTransactions } = useSeekerWallet()
  const { cluster, demoMode, maxLiveUsdc, programId, simulateOnly } = appRuntimeConfig

  return () =>
    createSlowMoneyClient({
      rpc: client.rpc,
      programId: address(programId!),
      owner: account?.address,
      sendTransactions,
      cluster,
      simulateOnly,
      demoMode,
      maxLiveUsdc,
      fetchUsdPrice,
    })
}
