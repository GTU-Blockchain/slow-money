import { address } from '@solana/kit'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { appRuntimeConfig } from '@/src/config'
import type { JarDetail } from '@/src/jar/useJarDetail'
import { useSlowMoneyClient } from '@/src/jar/useSlowMoneyClient'
import { parseProgramError } from '@/src/solana/slowMoneyProgram'

type Action = { type: 'request'; amountUi: string } | { type: 'cancel' } | { type: 'withdraw' }

export interface SentTransaction {
  type: Action['type']
  signature: string
  /** Raw amount moved or requested; `0n` for a cancel. */
  amount: bigint
  isConfirmed: boolean
}

/** `request_withdraw`, `cancel_withdraw` and `withdraw` for one jar, each shown done only once confirmed. */
export function useWithdraw(jar: JarDetail, { onCancelled }: { onCancelled: () => void }) {
  const { account, connect } = useSeekerWallet()
  const { useMocks } = appRuntimeConfig
  const createClient = useSlowMoneyClient()
  const queryClient = useQueryClient()
  const [isConfirming, setIsConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<SentTransaction | null>(null)
  const [isPretend, setIsPretend] = useState(false)
  const isMounted = useRef(true)
  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
    }
  }, [])

  // Shared with the deposit, so one jar has one transaction in flight at a time.
  const mutationKey = ['jar-tx', jar.id]
  const isSubmitting = useIsMutating({ mutationKey }) > 0
  const mutation = useMutation({
    mutationKey,
    mutationFn: async (action: Action): Promise<SentTransaction> => {
      const client = createClient()
      const target = address(jar.id)
      const result =
        action.type === 'request'
          ? await client.requestWithdraw({ jar: target, amountUi: action.amountUi })
          : action.type === 'cancel'
            ? { ...(await client.cancelWithdraw({ jar: target })), amount: 0n }
            : await client.withdraw({ jar: target })
      setIsConfirming(true)
      const isConfirmed = (await client.confirmSignature(result.signature)) === 'confirmed'
      return { type: action.type, signature: result.signature, amount: result.amount, isConfirmed }
    },
    onSuccess: (transaction) => {
      setSent(transaction)
      if (transaction.type === 'cancel' && transaction.isConfirmed && isMounted.current) onCancelled()
    },
    onError: (cause) => setError(parseProgramError(cause) ?? (cause.message || 'Please try again.')),
    // Also after a failure: a dropped wallet connection can hide a transaction that went through.
    onSettled: () => {
      setIsConfirming(false)
      for (const key of ['jar-detail', 'jar-activity', 'wallet-token-balance']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
  })

  function run(action: Action) {
    setError(null)
    setSent(null)
    if (useMocks) return setIsPretend(true)
    if (!account || isSubmitting) return
    mutation.mutate(action)
  }

  async function connectWallet() {
    setError(null)
    try {
      await connect()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Please try again.')
    }
  }

  return {
    cancel: () => run({ type: 'cancel' }),
    connect: connectWallet,
    error,
    isConfirming,
    isPretend,
    isSubmitting,
    needsWallet: !useMocks && !account,
    request: (amountUi: string) => run({ type: 'request', amountUi }),
    sent,
    withdraw: () => run({ type: 'withdraw' }),
  }
}

export type WithdrawController = ReturnType<typeof useWithdraw>
