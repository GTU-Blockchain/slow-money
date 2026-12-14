import { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import {
  createSolanaDevnet,
  createSolanaLocalnet,
  createSolanaTestnet,
  SolanaCluster,
} from '@wallet-ui/react-native-kit'
import { appRuntimeConfig, buildDevnetRpcUrl } from '@/src/config'

export class AppConfig {
  static identity: DappIdentity = { name: 'Slow Money', uri: 'https://slow-money.vercel.app', icon: 'icon.png' }
  static networks: SolanaCluster[] = [
    createSolanaDevnet({ url: buildDevnetRpcUrl(appRuntimeConfig.proxyUrl) }),
    createSolanaLocalnet({ url: 'http://localhost:8899' }),
    createSolanaTestnet({ url: 'https://api.testnet.solana.com' }),
  ]
}
