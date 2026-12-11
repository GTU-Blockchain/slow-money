import { address, isAddress } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import React, { useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AppFooter } from '@/src/components/AppFooter'
import { appRuntimeConfig, type SolanaClusterName, type SupportedAssetSymbol } from '@/src/config'
import { findMockJar } from '@/src/mocks/jars'
import { createSlowMoneyClient } from '@/src/solana/slowMoneyClient'
import { formatRawAmount, parseProgramError } from '@/src/solana/slowMoneyProgram'
import { getJarMeta } from '@/src/storage/jarMeta'

function resolveAssetLabel(mint: string): string {
  const entries = Object.entries(appRuntimeConfig.mints) as [SupportedAssetSymbol, string | null][]
  for (const [symbol, configuredMint] of entries) {
    if (configuredMint && configuredMint === mint) {
      return symbol
    }
  }
  return `${mint.slice(0, 4)}...${mint.slice(-4)}`
}

function getExplorerTxUrl(signature: string, cluster: SolanaClusterName): string {
  if (cluster === 'mainnet-beta') {
    return `https://explorer.solana.com/tx/${signature}`
  }
  return `https://explorer.solana.com/tx/${signature}?cluster=${cluster === 'devnet' ? 'devnet' : 'custom'}`
}

/**
 * Jar Detail screen.
 * - Mock mode: renders mock jar fixture and placeholder deposit notice.
 * - Live mode: loads on-chain Jar PDA + vault balance via `@solana/kit` RPC and submits `deposit` via Seeker Wallet.
 */
export default function JarDetailScreen() {
  const { id, tx } = useLocalSearchParams<{ id: string; tx?: string }>()
  const router = useRouter()
  const { account, chain, client, sendTransactions } = useSeekerWallet()
  const [notice, setNotice] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [depositAmount, setDepositAmount] = useState('')
  const [isDepositing, setIsDepositing] = useState(false)
  const [txSignature, setTxSignature] = useState<string | null>(typeof tx === 'string' && tx.length > 0 ? tx : null)

  const isLive = !appRuntimeConfig.useMocks
  const hasValidJarId = Boolean(id && isAddress(id))
  const configuredProgramId = appRuntimeConfig.programId

  const jarQuery = useQuery({
    queryKey: ['jar-detail', chain, configuredProgramId, id],
    enabled: isLive && hasValidJarId && Boolean(configuredProgramId),
    queryFn: async () => {
      const slowMoneyClient = createSlowMoneyClient({
        rpc: client.rpc,
        programId: address(configuredProgramId!),
        owner: account?.address,
        sendTransactions,
        cluster: appRuntimeConfig.cluster,
        simulateOnly: appRuntimeConfig.simulateOnly,
        demoMode: appRuntimeConfig.demoMode,
      })

      const [jar, meta] = await Promise.all([slowMoneyClient.fetchJar(address(id!)), getJarMeta(id!)])
      return { jar, meta }
    },
  })

  async function handleOpenExplorer(signature: string) {
    try {
      await Linking.openURL(getExplorerTxUrl(signature, appRuntimeConfig.cluster))
    } catch {
      // Ignore in headless/test environments without a browser handler.
    }
  }

  async function handleLiveDeposit() {
    setErrorMessage(null)
    setNotice(null)

    if (!account) {
      setErrorMessage('Connect a wallet first')
      return
    }
    if (!id || !isAddress(id)) {
      setErrorMessage('Invalid jar address.')
      return
    }
    if (!configuredProgramId) {
      setErrorMessage('Program ID is not configured (EXPO_PUBLIC_PROGRAM_ID).')
      return
    }

    setIsDepositing(true)
    try {
      const slowMoneyClient = createSlowMoneyClient({
        rpc: client.rpc,
        programId: address(configuredProgramId),
        owner: account.address,
        sendTransactions,
        cluster: appRuntimeConfig.cluster,
        simulateOnly: appRuntimeConfig.simulateOnly,
        demoMode: appRuntimeConfig.demoMode,
      })

      const result = await slowMoneyClient.deposit({
        jar: address(id),
        amountUi: depositAmount,
      })

      setDepositAmount('')
      setTxSignature(result.signature)
      setNotice(`Deposited ${formatRawAmount(result.amount, result.decimals)}.`)
      await jarQuery.refetch()
    } catch (error) {
      const friendly = parseProgramError(error)
      setErrorMessage(friendly ?? (error instanceof Error ? error.message : 'Deposit failed.'))
    } finally {
      setIsDepositing(false)
    }
  }

  if (!isLive) {
    const jar = findMockJar(id)

    if (!jar) {
      return (
        <SafeAreaView style={styles.screen}>
          <View style={styles.content}>
            <Text style={styles.title}>Jar not found</Text>
            <AppFooter />
          </View>
        </SafeAreaView>
      )
    }

    const pct = Math.min(100, Math.round((jar.currentValueTry / jar.goalTry) * 100))

    function handleStubDeposit() {
      // TODO: Direct `deposit` via MWA on devnet (and Jupiter Swap V2 `/build` + `deposit` on mainnet).
      setNotice('Stub only: deposit flow will sign an on-chain deposit instruction via MWA.')
    }

    return (
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <Text style={styles.title}>{jar.name}</Text>
            <Text style={styles.meta}>
              Asset: {jar.asset} · Progress: {pct}%
            </Text>
            <Text style={styles.balance}>
              {jar.currentValueTry.toLocaleString()} / {jar.goalTry.toLocaleString()} TRY
            </Text>
            <Text style={styles.meta}>Immutable withdrawal delay: {jar.delaySeconds}s</Text>
          </View>

          <Pressable onPress={handleStubDeposit} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Deposit (Placeholder)</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push({ pathname: '/jars/[id]/withdraw', params: { id: jar.id } })}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Request Withdraw</Text>
          </Pressable>

          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          <AppFooter />
        </ScrollView>
      </SafeAreaView>
    )
  }

  const configError = !hasValidJarId
    ? 'Invalid jar address.'
    : !configuredProgramId
      ? 'Program ID is not configured (EXPO_PUBLIC_PROGRAM_ID).'
      : null

  const loadError = jarQuery.error
    ? (parseProgramError(jarQuery.error) ??
      (jarQuery.error instanceof Error ? jarQuery.error.message : 'Failed to load jar.'))
    : null

  if (!configError && jarQuery.isLoading) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.content}>
          <Text style={styles.meta}>Loading jar...</Text>
          <AppFooter />
        </View>
      </SafeAreaView>
    )
  }

  const liveJar = jarQuery.data?.jar ?? null
  const jarMeta = jarQuery.data?.meta ?? null

  if (configError || !liveJar) {
    const displayedError = configError ?? loadError ?? errorMessage
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.content}>
          <Text style={styles.title}>Jar not found</Text>
          {displayedError ? <Text style={styles.errorText}>{displayedError}</Text> : null}
          <AppFooter />
        </View>
      </SafeAreaView>
    )
  }

  const assetLabel = resolveAssetLabel(liveJar.account.mint)

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>{jarMeta?.name || 'Savings Jar'}</Text>
          <Text style={styles.meta}>Asset: {assetLabel}</Text>
          <Text style={styles.balance}>
            {liveJar.vaultBalanceUi} {assetLabel}
          </Text>
          {jarMeta?.goalTry ? <Text style={styles.meta}>Goal: {jarMeta.goalTry.toLocaleString()} TRY</Text> : null}
          <Text style={styles.meta}>Immutable withdrawal delay: {liveJar.account.delaySeconds.toString()}s</Text>
          {liveJar.account.pendingWithdrawAmount > 0n ? (
            <Text style={styles.meta}>
              Pending withdraw: {formatRawAmount(liveJar.account.pendingWithdrawAmount, liveJar.decimals)} {assetLabel}
            </Text>
          ) : null}
        </View>

        <View style={styles.depositBox}>
          <Text style={styles.label}>Deposit Amount ({assetLabel})</Text>
          <TextInput
            keyboardType="decimal-pad"
            onChangeText={setDepositAmount}
            placeholder="e.g. 1.5"
            style={styles.input}
            value={depositAmount}
          />
          <Pressable
            disabled={isDepositing}
            onPress={handleLiveDeposit}
            style={[styles.primaryButton, isDepositing && styles.primaryButtonDisabled]}
          >
            <Text style={styles.primaryButtonText}>{isDepositing ? 'Depositing...' : 'Deposit'}</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push({ pathname: '/jars/[id]/withdraw', params: { id: liveJar.address } })}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Request Withdraw</Text>
        </Pressable>

        {errorMessage ? (
          <View style={styles.feedbackBlock}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            {!account ? (
              <Pressable onPress={() => router.push('/wallet')} style={styles.linkButton}>
                <Text style={styles.linkText}>Go to Wallet</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        {txSignature ? (
          <View style={styles.feedbackBlock}>
            <Text style={styles.meta} numberOfLines={1}>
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
  balance: {
    color: '#111827',
    fontSize: 20,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#ffffff',
    borderColor: '#e5e7eb',
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    padding: 16,
  },
  content: {
    flexGrow: 1,
    gap: 14,
    padding: 16,
  },
  depositBox: {
    gap: 8,
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 13,
  },
  feedbackBlock: {
    gap: 4,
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
  meta: {
    color: '#6b7280',
    fontSize: 13,
  },
  notice: {
    color: '#374151',
    fontSize: 13,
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
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#d1d5db',
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 14,
  },
  secondaryButtonText: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '600',
  },
  title: {
    color: '#111827',
    fontSize: 22,
    fontWeight: '700',
  },
})
