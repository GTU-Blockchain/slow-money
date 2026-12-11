import { useLocalSearchParams, useRouter } from 'expo-router'
import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AppFooter } from '@/src/components/AppFooter'
import { findMockJar } from '@/src/mocks/jars'

/**
 * Jar Detail screen skeleton: balance & progress placeholder, deposit stub, request withdraw link.
 * TODO(docs/TODO.md): Load live Jar PDA + Vault balance and wire direct deposit / request_withdraw.
 */
export default function JarDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const [notice, setNotice] = useState<string | null>(null)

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
