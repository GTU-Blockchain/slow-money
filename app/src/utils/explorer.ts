import { Linking } from 'react-native'
import { appRuntimeConfig } from '@/src/config'

const CLUSTER_QUERY = { devnet: '?cluster=devnet', localnet: '?cluster=custom', 'mainnet-beta': '' } as const

export async function openExplorerTx(signature: string): Promise<void> {
  try {
    await Linking.openURL(`https://explorer.solana.com/tx/${signature}${CLUSTER_QUERY[appRuntimeConfig.cluster]}`)
  } catch {
    // No browser available.
  }
}
