import { address } from '@solana/kit'
import { useRouter } from 'expo-router'
import React, { useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AppFooter } from '@/src/components/AppFooter'
import {
  appRuntimeConfig,
  DEMO_DELAY_OPTIONS,
  PRODUCTION_DELAY_OPTIONS,
  type SolanaClusterName,
  type SupportedAssetSymbol,
} from '@/src/config'
import { createSlowMoneyClient } from '@/src/solana/slowMoneyClient'
import { parseProgramError } from '@/src/solana/slowMoneyProgram'
import { saveJarMeta } from '@/src/storage/jarMeta'

const ASSETS: readonly SupportedAssetSymbol[] = ['USDC', 'XAUt0', 'PAXG']

function getExplorerTxUrl(signature: string, cluster: SolanaClusterName): string {
  if (cluster === 'mainnet-beta') {
    return `https://explorer.solana.com/tx/${signature}`
  }
  return `https://explorer.solana.com/tx/${signature}?cluster=${cluster === 'devnet' ? 'devnet' : 'custom'}`
}

function parseGoalTry(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/**
 * Create Jar screen.
 * - Asset options: USDC, XAUt0, PAXG (chosen by user; no advisory language).
 * - Delay options: 24h / 3d / 7d, plus Demo 1 / 3 / 5 min ONLY when EXPO_PUBLIC_DEMO_MODE=true.
 * - Mock mode keeps the offline placeholder stub; live mode submits `create_jar` via Seeker Wallet.
 */
export default function CreateJarScreen() {
  const router = useRouter()
  const { account, client, sendTransactions } = useSeekerWallet()
  const [name, setName] = useState('')
  const [goalTry, setGoalTry] = useState('')
  const [selectedAsset, setSelectedAsset] = useState<SupportedAssetSymbol>('USDC')
  const [selectedDelaySeconds, setSelectedDelaySeconds] = useState<number>(PRODUCTION_DELAY_OPTIONS[0].seconds)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [txSignature, setTxSignature] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const showDemoDelays = appRuntimeConfig.demoMode
  const isLive = !appRuntimeConfig.useMocks

  function handleStubCreate() {
    setStatusMessage(
      `Stub only: would create "${name || 'Untitled Jar'}" (${selectedAsset}, ${selectedDelaySeconds}s delay, ${goalTry || '0'} TRY goal).`,
    )
  }

  async function handleLiveCreate() {
    setErrorMessage(null)
    setStatusMessage(null)
    setTxSignature(null)

    if (!account) {
      setErrorMessage('Connect a wallet first')
      return
    }

    if (!appRuntimeConfig.programId) {
      setErrorMessage('Program ID is not configured (EXPO_PUBLIC_PROGRAM_ID).')
      return
    }

    const mintAddress = appRuntimeConfig.mints[selectedAsset]
    if (!mintAddress) {
      setErrorMessage(`Mint address for ${selectedAsset} is not configured for ${appRuntimeConfig.cluster}.`)
      return
    }

    setIsSubmitting(true)
    try {
      const slowMoneyClient = createSlowMoneyClient({
        rpc: client.rpc,
        programId: address(appRuntimeConfig.programId),
        owner: account.address,
        sendTransactions,
        cluster: appRuntimeConfig.cluster,
        simulateOnly: appRuntimeConfig.simulateOnly,
        demoMode: appRuntimeConfig.demoMode,
      })

      const result = await slowMoneyClient.createJar({
        mint: address(mintAddress),
        delaySeconds: selectedDelaySeconds,
      })

      await saveJarMeta(result.jar, {
        name: name.trim() || 'Untitled Jar',
        goalTry: parseGoalTry(goalTry),
      })

      setTxSignature(result.signature)
      setStatusMessage(`Jar created: ${result.jar}`)
      router.push({ pathname: '/jars/[id]', params: { id: result.jar, tx: result.signature } })
    } catch (error) {
      const friendly = parseProgramError(error)
      setErrorMessage(friendly ?? (error instanceof Error ? error.message : 'Failed to create jar.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleOpenExplorer(signature: string) {
    try {
      await Linking.openURL(getExplorerTxUrl(signature, appRuntimeConfig.cluster))
    } catch {
      // Ignore in headless/test environments without a browser handler.
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {isLive && !account ? (
          <View style={styles.walletNotice}>
            <Text style={styles.statusText}>Connect a wallet first</Text>
            <Pressable onPress={() => router.push('/wallet')} style={styles.linkButton}>
              <Text style={styles.linkText}>Go to Wallet</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={styles.label}>Jar Name</Text>
          <TextInput onChangeText={setName} placeholder="e.g. Laptop" style={styles.input} value={name} />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Goal (TRY)</Text>
          <TextInput
            keyboardType="numeric"
            onChangeText={setGoalTry}
            placeholder="e.g. 40000"
            style={styles.input}
            value={goalTry}
          />
          <Text style={styles.helperText}>Goal amount is display-only (converted with CoinGecko TRY rate).</Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Asset</Text>
          <View style={styles.chipRow}>
            {ASSETS.map((asset) => {
              const active = selectedAsset === asset
              return (
                <Pressable
                  key={asset}
                  onPress={() => setSelectedAsset(asset)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{asset}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Withdrawal Delay</Text>
          <View style={styles.chipRow}>
            {PRODUCTION_DELAY_OPTIONS.map((option) => {
              const active = selectedDelaySeconds === option.seconds
              return (
                <Pressable
                  key={option.seconds}
                  onPress={() => setSelectedDelaySeconds(option.seconds)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
                </Pressable>
              )
            })}
          </View>
          <Text style={styles.helperText}>Fixed on-chain at creation. The delay cannot be shortened later.</Text>
        </View>

        {showDemoDelays ? (
          <View style={styles.demoBox} testID="demo-delay-section">
            <Text style={styles.demoLabel}>Demo Delays (Devnet Only)</Text>
            <View style={styles.chipRow}>
              {DEMO_DELAY_OPTIONS.map((option) => {
                const active = selectedDelaySeconds === option.seconds
                return (
                  <Pressable
                    key={option.seconds}
                    onPress={() => setSelectedDelaySeconds(option.seconds)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
        ) : null}

        <Pressable
          disabled={isSubmitting}
          onPress={isLive ? handleLiveCreate : handleStubCreate}
          style={[styles.primaryButton, isSubmitting && styles.primaryButtonDisabled]}
        >
          <Text style={styles.primaryButtonText}>
            {isLive ? (isSubmitting ? 'Creating Jar...' : 'Create Jar') : 'Create Jar (Placeholder)'}
          </Text>
        </Pressable>

        {errorMessage ? (
          <View style={styles.feedbackBlock}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            {isLive && !account ? (
              <Pressable onPress={() => router.push('/wallet')} style={styles.linkButton}>
                <Text style={styles.linkText}>Open Wallet</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}

        {txSignature ? (
          <View style={styles.feedbackBlock}>
            <Text style={styles.helperText} numberOfLines={1}>
              Signature: {txSignature}
            </Text>
            <Pressable onPress={() => handleOpenExplorer(txSignature)} style={styles.linkButton}>
              <Text style={styles.linkText}>View on Solana Explorer</Text>
            </Pressable>
          </View>
        ) : null}

        <AppFooter />
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  chip: {
    backgroundColor: '#ffffff',
    borderColor: '#d1d5db',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipActive: {
    backgroundColor: '#111827',
    borderColor: '#111827',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipText: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '500',
  },
  chipTextActive: {
    color: '#ffffff',
  },
  content: {
    flexGrow: 1,
    gap: 16,
    padding: 16,
  },
  demoBox: {
    backgroundColor: '#fef3c7',
    borderColor: '#f59e0b',
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
    padding: 12,
  },
  demoLabel: {
    color: '#92400e',
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 13,
  },
  feedbackBlock: {
    gap: 4,
  },
  field: {
    gap: 6,
  },
  helperText: {
    color: '#6b7280',
    fontSize: 12,
  },
  input: {
    backgroundColor: '#ffffff',
    borderColor: '#d1d5db',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  label: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '600',
  },
  linkButton: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  linkText: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#111827',
    borderRadius: 10,
    paddingVertical: 14,
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
  },
  screen: {
    backgroundColor: '#f9fafb',
    flex: 1,
  },
  statusText: {
    color: '#374151',
    fontSize: 13,
  },
  walletNotice: {
    backgroundColor: '#ffffff',
    borderColor: '#e5e7eb',
    borderRadius: 10,
    borderWidth: 1,
    gap: 6,
    padding: 12,
  },
})
