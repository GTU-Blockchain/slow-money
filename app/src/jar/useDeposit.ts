import { address } from '@solana/kit'
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig } from '@/src/config'
import type { JarDetail } from '@/src/jar/useJarDetail'
import { useSlowMoneyClient } from '@/src/jar/useSlowMoneyClient'
import { MOCK_WALLET_BALANCE } from '@/src/mocks/jars'
import { toRawAmount } from '@/src/solana/slowMoneyProgram'
import { describeWalletError } from '@/src/utils/errors'
import { DEFAULT_REQUEST_TIMEOUT_MS, withTimeout } from '@/src/utils/timeout'

export interface DepositReceipt {
  amountRaw: bigint
  newBalanceRaw: bigint
  /** `null` for a pretend deposit in a mock build. */
  signature: string | null
  /** `false` when the transaction was sent but the cluster hasn't confirmed it. */
  isConfirmed: boolean
}

export interface DepositController {
  connect: () => Promise<void>
  error: string | null
  isConfirming: boolean
  isSubmitting: boolean
  needsWallet: boolean
  receipt: DepositReceipt | null
  reset: () => void
  retryWallet: (() => void) | null
  submit: (amountUi: string) => void
  /** Raw token amount in the wallet, `null` while unknown. */
  walletRaw: bigint | null
}

/** Wallet balance and `deposit` for one jar. */
export function useDeposit(jar: JarDetail, { isOpen }: { isOpen: boolean }) {
  const { account, connect } = useSeekerWallet()
  const { cluster, programId, useMocks } = appRuntimeConfig
  const createClient = useSlowMoneyClient()
  const queryClient = useQueryClient()
  const [isConfirming, setIsConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<DepositReceipt | null>(null)

  const walletQuery = useQuery({
    queryKey: ['wallet-token-balance', cluster, account?.address, jar.mint],
    enabled: isOpen && !useMocks && Boolean(account && jar.mint && programId),
    queryFn: () => withTimeout(createClient().fetchOwnerTokenBalance(address(jar.mint!)), DEFAULT_REQUEST_TIMEOUT_MS),
  })
  const walletRaw = useMocks
    ? toRawAmount(String(jar.asset ? MOCK_WALLET_BALANCE[jar.asset] : 0), jar.decimals)
    : (walletQuery.data?.raw ?? null)

  // Keyed per jar and counted across screens, so leaving and reopening the jar can't send a second transaction.
  const mutationKey = ['jar-tx', jar.id]
  const isSubmitting = useIsMutating({ mutationKey }) > 0
  const mutation = useMutation({
    mutationKey,
    mutationFn: async (amountUi: string): Promise<DepositReceipt> => {
      const balanceBefore = jar.balanceRaw
      const client = createClient()
      const { amount, signature } = await client.deposit({ jar: address(jar.id), amountUi })
      setIsConfirming(true)
      const isConfirmed = (await client.confirmSignature(signature)) === 'confirmed'
      return { amountRaw: amount, newBalanceRaw: balanceBefore + amount, signature, isConfirmed }
    },
    onSuccess: setReceipt,
    onError: (cause) => setError(describeWalletError(cause)),
    // Also after a failure: a dropped wallet connection can hide a deposit that went through.
    onSettled: () => {
      setIsConfirming(false)
      for (const key of ['jar-detail', 'jar-activity', 'wallet-token-balance']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
  })

  function submit(amountUi: string) {
    setError(null)
    if (useMocks) {
      const amountRaw = toRawAmount(amountUi, jar.decimals)
      setReceipt({ amountRaw, newBalanceRaw: jar.balanceRaw + amountRaw, signature: null, isConfirmed: true })
      return
    }
    if (!account || isSubmitting) return
    mutation.mutate(amountUi)
  }

  async function connectWallet() {
    setError(null)
    try {
      await connect()
    } catch (cause) {
      setError(describeWalletError(cause))
    }
  }

  function reset() {
    setError(null)
    setReceipt(null)
  }

  return {
    connect: connectWallet,
    error,
    isConfirming,
    isSubmitting,
    needsWallet: !useMocks && !account,
    receipt,
    reset,
    retryWallet: walletQuery.isError ? () => void walletQuery.refetch() : null,
    submit,
    walletRaw,
  } satisfies DepositController
}
