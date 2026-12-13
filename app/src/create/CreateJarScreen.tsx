import { address } from '@solana/kit'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import React, { useCallback, useState } from 'react'
import { BackHandler, ScrollView, StyleSheet } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { ScreenHeader } from '@/src/components/ui/ScreenHeader'
import { appRuntimeConfig } from '@/src/config'
import { type JarDraft, JarForm } from '@/src/create/JarForm'
import { JarReview } from '@/src/create/JarReview'
import { createSlowMoneyClient } from '@/src/solana/slowMoneyClient'
import { saveJarMeta } from '@/src/storage/jarMeta'
import { useTheme } from '@/src/theme'
import { describeWalletError } from '@/src/utils/errors'

const INITIAL_DRAFT: JarDraft = { name: '', goalTry: null, asset: 'USDC', delaySeconds: 259_200 }

/** A goal handed over by the X-Ray screen, in whole lira, at most as long as the form accepts. */
function parseGoalParam(goal: string | undefined): number | null {
  return goal && /^[1-9]\d{0,11}$/.test(goal) ? Number(goal) : null
}

/**
 * Create a jar in two steps: fill in the form, then review and sign.
 * Mock mode stops before the wallet; live mode submits `create_jar` via Seeker Wallet.
 */
export function CreateJarScreen() {
  const router = useRouter()
  const theme = useTheme()
  const { account, client, sendTransactions } = useSeekerWallet()
  const { goal } = useLocalSearchParams<{ goal?: string }>()
  const [draft, setDraft] = useState(() => ({ ...INITIAL_DRAFT, goalTry: parseGoalParam(goal) }))
  const [step, setStep] = useState<'form' | 'review'>('form')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [notice, setNotice] = useState<{ title: string; body: string } | null>(null)
  const isReview = step === 'review'

  const backToForm = useCallback(() => {
    setNotice(null)
    setStep('form')
  }, [])

  // The phone's back button returns to the form instead of discarding it.
  useFocusEffect(
    useCallback(() => {
      if (!isReview) return
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        backToForm()
        return true
      })
      return () => subscription.remove()
    }, [backToForm, isReview]),
  )

  function fail(body: string) {
    setNotice({ title: "Couldn't create your jar", body })
  }

  async function handleSign() {
    setNotice(null)
    if (appRuntimeConfig.useMocks) {
      setNotice({ title: 'Mock build', body: 'No jar was created and nothing was sent to your wallet.' })
      return
    }

    const { cluster, demoMode, mints, programId, simulateOnly } = appRuntimeConfig
    const mint = mints[draft.asset]
    if (!account) return fail('Connect a wallet first.')
    if (!programId) return fail('Program ID is not configured (EXPO_PUBLIC_PROGRAM_ID).')
    if (!mint) return fail(`Mint address for ${draft.asset} is not configured for ${cluster}.`)

    setIsSubmitting(true)
    try {
      const slowMoneyClient = createSlowMoneyClient({
        rpc: client.rpc,
        programId: address(programId),
        owner: account.address,
        sendTransactions,
        cluster,
        simulateOnly,
        demoMode,
      })
      const { jar, signature } = await slowMoneyClient.createJar({
        mint: address(mint),
        delaySeconds: draft.delaySeconds,
      })
      try {
        await saveJarMeta(jar, { name: draft.name.trim(), goalTry: draft.goalTry })
      } catch {
        // The transaction is already sent. Reporting a failure here would invite creating a second jar.
      }
      // Throws if it failed on-chain. A timeout is not a failure: the jar screen keeps looking for the account.
      await slowMoneyClient.confirmSignature(signature)
      router.replace({ pathname: '/jars/[id]', params: { id: jar, tx: signature } })
    } catch (error) {
      fail(describeWalletError(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      {/* Keyed by step so each one starts scrolled to the top. */}
      <ScrollView contentContainerStyle={styles.content} key={step} keyboardShouldPersistTaps="handled">
        <ScreenHeader
          onBack={isReview ? backToForm : () => router.back()}
          right={isReview ? 'Step 2 of 2' : 'Step 1 of 2'}
          title={isReview ? 'Review' : 'New jar'}
        />
        {isReview ? (
          <JarReview draft={draft} isSubmitting={isSubmitting} notice={notice} onSign={handleSign} />
        ) : (
          <JarForm draft={draft} onChange={setDraft} onReview={() => setStep('review')} />
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  screen: {
    flex: 1,
  },
})
