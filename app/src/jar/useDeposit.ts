import { address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig } from '@/src/config'
import type { JarDetail } from '@/src/jar/useJarDetail'
import { MOCK_WALLET_BALANCE } from '@/src/mocks/jars'
import { createSlowMoneyClient } from '@/src/solana/slowMoneyClient'
import { parseProgramError, toRawAmount } from '@/src/solana/slowMoneyProgram'

export interface DepositReceipt {
  amountRaw: bigint
  newBalanceRaw: bigint
  /** `null` for a pretend deposit in a mock build. */
  signature: string | null
}

export interface DepositController {
  error: string | null
  isSubmitting: boolean
  receipt: DepositReceipt | null
  reset: () => void
  submit: (amountUi: string) => Promise<void>
  /** Raw token amount in the wallet, `null` while unknown. */
  walletRaw: bigint | null
}

/**
 * Wallet balance and `deposit` for one jar. Lives in the screen, not the sheet, so closing the sheet while
 * the wallet is open can't lead to a second deposit.
 */
export function useDeposit(jar: JarDetail, { isOpen, onSettled }: { isOpen: boolean; onSettled: () => void }) {
  const { account, client, sendTransactions } = useSeekerWallet()
  const { cluster, demoMode, programId, simulateOnly, useMocks } = appRuntimeConfig
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<DepositReceipt | null>(null)

  function createClient() {
    return createSlowMoneyClient({
      rpc: client.rpc,
      programId: address(programId!),
      owner: account?.address,
      sendTransactions,
      cluster,
      simulateOnly,
      demoMode,
    })
  }

  const walletQuery = useQuery({
    queryKey: ['wallet-token-balance', cluster, account?.address, jar.mint],
    enabled: isOpen && !useMocks && Boolean(account && jar.mint && programId),
    queryFn: () => createClient().fetchOwnerTokenBalance(address(jar.mint!)),
  })
  const walletRaw = useMocks
    ? toRawAmount(String(jar.asset ? MOCK_WALLET_BALANCE[jar.asset] : 0), jar.decimals)
    : (walletQuery.data?.raw ?? null)

  async function submit(amountUi: string) {
    setError(null)
    const balanceBefore = jar.balanceRaw
    if (useMocks) {
      const amountRaw = toRawAmount(amountUi, jar.decimals)
      setReceipt({ amountRaw, newBalanceRaw: balanceBefore + amountRaw, signature: null })
      return
    }
    if (!account) return setError('Connect a wallet first.')

    setIsSubmitting(true)
    try {
      const { amount, signature } = await createClient().deposit({ jar: address(jar.id), amountUi })
      setReceipt({ amountRaw: amount, newBalanceRaw: balanceBefore + amount, signature })
    } catch (cause) {
      setError(parseProgramError(cause) ?? (cause instanceof Error ? cause.message : 'Please try again.'))
    } finally {
      setIsSubmitting(false)
      // Also after a failure: a dropped wallet connection can hide a deposit that went through.
      void walletQuery.refetch()
      onSettled()
    }
  }

  function reset() {
    setError(null)
    setReceipt(null)
  }

  return { error, isSubmitting, receipt, reset, submit, walletRaw } satisfies DepositController
}
