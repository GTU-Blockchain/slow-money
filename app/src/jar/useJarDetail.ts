import { address, isAddress } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig, ASSET_COINGECKO_IDS, type SupportedAssetSymbol } from '@/src/config'
import { findAsset, useSlowMoneyClient } from '@/src/jar/useSlowMoneyClient'
import { findMockJar, MOCK_JAR_CREATED_AT } from '@/src/mocks/jars'
import { getMockPrices } from '@/src/mocks/proxyFixtures'
import { parseProgramError } from '@/src/solana/slowMoneyProgram'
import { getJarMeta } from '@/src/storage/jarMeta'
import { ellipsify } from '@/src/utils/ellipsify'
import { DEFAULT_REQUEST_TIMEOUT_MS, withTimeout } from '@/src/utils/timeout'

export interface JarDetail {
  id: string
  /** Wallet that may deposit and withdraw; `null` for a mock jar. */
  owner: string | null
  name: string
  /** `null` for a mint this build does not know; such a jar has no lira value. */
  asset: SupportedAssetSymbol | null
  assetLabel: string
  mint: string | null
  balanceRaw: bigint
  decimals: number
  goalTry: number | null
  delaySeconds: number
  createdAt: number
  pendingRaw: bigint
  withdrawRequestedAt: number | null
}

export type JarDetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string; refetch?: () => void }
  | { status: 'ready'; jar: JarDetail; refetch: () => void }

const MOCK_DECIMALS = 6
const CREATION_POLL_MS = 1_000
const CREATION_ATTEMPTS = 30

/** A mock jar's token balance, derived from its lira value so both agree on screen. */
export function getMockJarDetail(id: string | undefined): JarDetail | null {
  const jar = findMockJar(id)
  if (!jar) return null
  const coinId = ASSET_COINGECKO_IDS[jar.asset]
  const price = getMockPrices([coinId], ['try']).prices[coinId].prices.try
  // Rounded up so the value never falls just short and shows a lower percentage than the home screen.
  const toRaw = (lira: number) => BigInt(Math.ceil((lira / price) * 10 ** MOCK_DECIMALS))
  return {
    id: jar.id,
    owner: null,
    name: jar.name,
    asset: jar.asset,
    assetLabel: jar.asset,
    mint: null,
    balanceRaw: toRaw(jar.currentValueTry),
    decimals: MOCK_DECIMALS,
    goalTry: jar.goalTry,
    delaySeconds: jar.delaySeconds,
    createdAt: MOCK_JAR_CREATED_AT,
    pendingRaw: toRaw(jar.pendingWithdrawAmount),
    withdrawRequestedAt: jar.withdrawRequestedAt,
  }
}

/** Loads one jar: the mock fixture, or the on-chain account plus the name and goal stored on this phone. */
export function useJarDetail(
  id: string | undefined,
  { awaitCreation = false }: { awaitCreation?: boolean } = {},
): JarDetailState {
  const { chain } = useSeekerWallet()
  const { programId, useMocks } = appRuntimeConfig
  const createClient = useSlowMoneyClient()
  const isValidId = Boolean(id && isAddress(id))

  const query = useQuery({
    queryKey: ['jar-detail', chain, programId, id],
    enabled: !useMocks && isValidId && Boolean(programId),
    queryFn: async (): Promise<JarDetail | null> => {
      const client = createClient()
      let jar = await withTimeout(client.fetchJar(address(id!)), DEFAULT_REQUEST_TIMEOUT_MS)
      // Right after `create_jar` the account may not be visible yet.
      for (let attempt = 1; !jar && awaitCreation && attempt < CREATION_ATTEMPTS; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, CREATION_POLL_MS))
        jar = await withTimeout(client.fetchJar(address(id!)), DEFAULT_REQUEST_TIMEOUT_MS)
      }
      if (!jar) return null
      const meta = await getJarMeta(id!)
      const asset = findAsset(jar.account.mint)
      const isPending = jar.account.pendingWithdrawAmount > 0n
      return {
        id: jar.address,
        owner: jar.account.owner,
        name: meta?.name || 'Savings jar',
        asset,
        assetLabel: asset ?? ellipsify(jar.account.mint),
        mint: jar.account.mint,
        balanceRaw: jar.vaultBalanceRaw,
        decimals: jar.decimals,
        goalTry: meta?.goalTry ?? null,
        delaySeconds: Number(jar.account.delaySeconds),
        createdAt: Number(jar.account.createdAt),
        pendingRaw: jar.account.pendingWithdrawAmount,
        withdrawRequestedAt: isPending ? Number(jar.account.withdrawRequestedAt) : null,
      }
    },
  })
  const refetch = () => void query.refetch()

  if (useMocks) {
    const jar = getMockJarDetail(id)
    return jar ? { status: 'ready', jar, refetch: () => {} } : { status: 'error', message: "This jar doesn't exist." }
  }
  if (!isValidId) return { status: 'error', message: "This jar address isn't valid." }
  if (!programId) return { status: 'error', message: 'Program ID is not configured (EXPO_PUBLIC_PROGRAM_ID).' }
  // A failed refresh keeps showing the last known jar.
  if (query.data) return { status: 'ready', jar: query.data, refetch }
  if (query.isFetching) return { status: 'loading' }
  if (query.error) {
    const message = parseProgramError(query.error) ?? (query.error.message || 'Please try again.')
    return { status: 'error', message, refetch }
  }
  return { status: 'error', message: "We couldn't find this jar on-chain.", refetch }
}
