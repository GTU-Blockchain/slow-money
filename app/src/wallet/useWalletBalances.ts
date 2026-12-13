import { address } from '@solana/kit'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig, type SupportedAssetSymbol } from '@/src/config'
import { MOCK_WALLET_BALANCE, MOCK_WALLET_LAMPORTS } from '@/src/mocks/jars'
import { createSlowMoneyClient } from '@/src/solana/slowMoneyClient'
import { formatRawAmount } from '@/src/solana/slowMoneyProgram'
import { DEFAULT_REQUEST_TIMEOUT_MS, withTimeout } from '@/src/utils/timeout'

const ASSETS: readonly SupportedAssetSymbol[] = ['USDC', 'XAUt0', 'PAXG']
const SOL_DECIMALS = 9

export interface WalletBalances {
  isLoading: boolean
  hasError: boolean
  refetch: () => void
  /** Exact decimal strings, `null` while unknown. */
  sol: string | null
  tokens: readonly { asset: SupportedAssetSymbol; amount: string | null }[]
}

/** SOL and savings-token balances of the connected wallet on the app's cluster. */
export function useWalletBalances(): WalletBalances {
  const { account, client, sendTransactions } = useSeekerWallet()
  const { cluster, demoMode, mints, programId, simulateOnly, useMocks } = appRuntimeConfig
  const owner = account?.address
  const isLive = !useMocks && owner !== undefined
  const assets = ASSETS.filter((asset) => useMocks || mints[asset] !== null)

  const solQuery = useQuery({
    queryKey: ['wallet-sol-balance', cluster, owner],
    enabled: isLive,
    queryFn: async () =>
      (await withTimeout(client.rpc.getBalance(owner!).send(), DEFAULT_REQUEST_TIMEOUT_MS)).value as bigint,
  })
  const tokenQueries = useQueries({
    queries: assets.map((asset) => ({
      // Same key as the deposit sheet, so both show one balance.
      queryKey: ['wallet-token-balance', cluster, owner, mints[asset]],
      enabled: isLive && Boolean(programId),
      queryFn: () =>
        withTimeout(
          createSlowMoneyClient({
            rpc: client.rpc,
            programId: address(programId!),
            owner,
            sendTransactions,
            cluster,
            simulateOnly,
            demoMode,
          }).fetchOwnerTokenBalance(address(mints[asset]!)),
          DEFAULT_REQUEST_TIMEOUT_MS,
        ),
    })),
  })

  if (useMocks) {
    return {
      isLoading: false,
      hasError: false,
      refetch: () => {},
      sol: formatRawAmount(MOCK_WALLET_LAMPORTS, SOL_DECIMALS),
      tokens: assets.map((asset) => ({ asset, amount: String(MOCK_WALLET_BALANCE[asset]) })),
    }
  }

  const queries = [solQuery, ...tokenQueries]
  return {
    isLoading: queries.some((query) => query.isLoading),
    hasError: queries.some((query) => query.isError),
    refetch: () => queries.forEach((query) => void query.refetch()),
    sol: solQuery.data === undefined ? null : formatRawAmount(solQuery.data, SOL_DECIMALS),
    tokens: assets.map((asset, index) => {
      const balance = tokenQueries[index].data
      return { asset, amount: balance ? formatRawAmount(balance.raw, balance.decimals) : null }
    }),
  }
}
