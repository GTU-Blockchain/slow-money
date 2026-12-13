import { useQuery } from '@tanstack/react-query'
import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig, ASSET_COINGECKO_IDS, type SupportedAssetSymbol } from '@/src/config'
import { findAsset, useSlowMoneyClient } from '@/src/jar/useSlowMoneyClient'
import { MOCK_ADDED_THIS_MONTH_TRY, MOCK_JARS } from '@/src/mocks/jars'
import { proxyClient } from '@/src/services/proxyClient'
import type { OnChainJar } from '@/src/solana/slowMoneyClient'
import { formatRawAmount, parseProgramError } from '@/src/solana/slowMoneyProgram'
import { getJarMetas, type JarMeta } from '@/src/storage/jarMeta'
import { ellipsify } from '@/src/utils/ellipsify'
import { formatTokenAmount } from '@/src/utils/format'
import { DEFAULT_REQUEST_TIMEOUT_MS, withTimeout } from '@/src/utils/timeout'

/** Everything the home screen needs to draw one jar. */
export interface HomeJar {
  id: string
  name: string
  /** `null` for a mint this build does not know; such a jar has no lira value. */
  asset: SupportedAssetSymbol | null
  /** Token balance, shown when there is no lira value. */
  balanceLabel?: string
  /** `null` while the price is unavailable, so a balance is never shown as zero lira. */
  currentValueTry: number | null
  /** `null` when no goal is stored on this device. */
  goalTry: number | null
  delaySeconds: number
  /** Unix seconds at which the pending withdrawal unlocks, or `null` when none is pending. */
  unlocksAt: number | null
}

export type HomeJarsState =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry?: () => void }
  | { status: 'ready'; jars: readonly HomeJar[]; addedThisMonthTry?: number }

const MOCK_STATE: HomeJarsState = {
  status: 'ready',
  addedThisMonthTry: MOCK_ADDED_THIS_MONTH_TRY,
  jars: MOCK_JARS.map((jar) => ({
    id: jar.id,
    name: jar.name,
    asset: jar.asset,
    currentValueTry: jar.currentValueTry,
    goalTry: jar.goalTry,
    delaySeconds: jar.delaySeconds,
    unlocksAt:
      jar.pendingWithdrawAmount > 0 && jar.withdrawRequestedAt !== null
        ? jar.withdrawRequestedAt + jar.delaySeconds
        : null,
  })),
}

const MOCK_EMPTY_STATE: HomeJarsState = { status: 'ready', jars: [] }

function toHomeJar(jar: OnChainJar, meta: JarMeta | undefined, prices: Record<string, number>): HomeJar {
  const { account, address, decimals, vaultBalanceRaw } = jar
  const asset = findAsset(account.mint)
  const amount = formatRawAmount(vaultBalanceRaw, decimals)
  const price = asset ? prices[asset] : undefined
  return {
    id: address,
    name: meta?.name || 'Savings jar',
    asset,
    balanceLabel: `${formatTokenAmount(amount, asset === 'USDC' ? 2 : 4)} ${asset ?? ellipsify(account.mint)}`,
    currentValueTry: price === undefined ? null : Number(amount) * price,
    goalTry: meta?.goalTry ?? null,
    delaySeconds: Number(account.delaySeconds),
    unlocksAt:
      account.pendingWithdrawAmount > 0n ? Number(account.withdrawRequestedAt) + Number(account.delaySeconds) : null,
  }
}

/** The connected wallet's jars: on-chain accounts, the names and goals stored on this phone, and lira prices. */
export function useHomeJars({ mockEmpty = false }: { mockEmpty?: boolean } = {}): HomeJarsState {
  const { account, chain } = useSeekerWallet()
  const { mints, programId, useMocks } = appRuntimeConfig
  const createClient = useSlowMoneyClient()
  const enabled = !useMocks && Boolean(account) && Boolean(programId)

  const jarsQuery = useQuery({
    queryKey: ['home-jars', chain, programId, account?.address],
    enabled,
    retry: 1,
    queryFn: async () => {
      const jars = await withTimeout(createClient().fetchOwnerJars(), DEFAULT_REQUEST_TIMEOUT_MS)
      const metas = await getJarMetas(jars.map((jar) => jar.address))
      const oldestFirst = [...jars].sort((a, b) => Number(a.account.createdAt - b.account.createdAt))
      return { jars: oldestFirst, metas }
    },
  })

  // One request for every asset this build knows, to spare the CoinGecko budget.
  const assets = (Object.keys(mints) as SupportedAssetSymbol[]).filter((asset) => mints[asset])
  const ids = assets.map((asset) => ASSET_COINGECKO_IDS[asset])
  const pricesQuery = useQuery({
    queryKey: ['home-prices', ids],
    enabled: enabled && ids.length > 0,
    retry: 1,
    queryFn: () => withTimeout(proxyClient.getPrices(ids, ['try']), DEFAULT_REQUEST_TIMEOUT_MS),
    refetchInterval: 60_000,
    staleTime: 60_000,
  })

  // Another screen may have created, funded or emptied a jar since this one was last shown.
  const { refetch } = jarsQuery
  useFocusEffect(
    useCallback(() => {
      if (enabled) void refetch({ cancelRefetch: false })
    }, [enabled, refetch]),
  )

  if (useMocks) return mockEmpty ? MOCK_EMPTY_STATE : MOCK_STATE
  if (!programId) return { status: 'error', message: 'Program ID is not configured (EXPO_PUBLIC_PROGRAM_ID).' }
  if (!account) return { status: 'error', message: 'Connect a wallet to see your jars.' }

  if (!jarsQuery.data) {
    if (jarsQuery.isFetching || !jarsQuery.error) return { status: 'loading' }
    const message = parseProgramError(jarsQuery.error) ?? (jarsQuery.error.message || 'Please try again.')
    return { status: 'error', message, retry: () => void refetch() }
  }
  if (pricesQuery.isLoading) return { status: 'loading' }

  const prices: Record<string, number> = {}
  for (const asset of assets) {
    const price = pricesQuery.data?.prices[ASSET_COINGECKO_IDS[asset]]?.prices.try
    if (price && price > 0) prices[asset] = price
  }
  const { jars, metas } = jarsQuery.data
  return { status: 'ready', jars: jars.map((jar) => toHomeJar(jar, metas[jar.address], prices)) }
}
