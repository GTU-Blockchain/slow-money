import { useLocalSearchParams } from 'expo-router'
import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AppFooter } from '@/src/components/AppFooter'
import { findMockJar } from '@/src/mocks/jars'

/**
 * Withdraw Countdown screen skeleton:
 * - Countdown timer placeholder (`withdraw_requested_at + delay_seconds - now`).
 * - "What if you hadn't?" counterfactual comparison placeholder (CoinGecko market_chart).
 * TODO(docs/TODO.md): Wire on-chain request_withdraw / cancel_withdraw / withdraw + local notifications.
 */
export default function WithdrawCountdownScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const [notice, setNotice] = useState<string | null>(null)
  const jar = findMockJar(id)

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Withdrawal Countdown</Text>
          <Text style={styles.jarLabel}>{jar ? `${jar.name} (${jar.asset})` : `Jar ${id ?? ''}`}</Text>
          <Text style={styles.countdownPlaceholder}>-- : -- : --</Text>
          <Text style={styles.helperText}>
            Placeholder countdown. On-chain withdraw unlocks once now &gt;= withdraw_requested_at + delay_seconds.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>What if you hadn&apos;t withdrawn?</Text>
          <Text style={styles.helperText}>
            Placeholder counterfactual view. Will plot CoinGecko historical prices (/cg/market-chart) comparing holding
            this asset vs withdrawing early.
          </Text>
        </View>

        <Pressable
          onPress={() => setNotice('Stub only: cancel_withdraw keeps funds locked in the vault.')}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>Keep Saving (Cancel Withdraw)</Text>
        </Pressable>

        <Pressable
          onPress={() => setNotice('Stub only: withdraw executes once the on-chain delay has elapsed.')}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Complete Withdraw (Locked Placeholder)</Text>
        </Pressable>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <AppFooter />
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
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
  countdownPlaceholder: {
    color: '#111827',
    fontSize: 32,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    marginVertical: 6,
  },
  helperText: {
    color: '#6b7280',
    fontSize: 13,
  },
  jarLabel: {
    color: '#374151',
    fontSize: 14,
    fontWeight: '500',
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
    color: '#6b7280',
    fontSize: 15,
    fontWeight: '600',
  },
  sectionTitle: {
    color: '#111827',
    fontSize: 17,
    fontWeight: '600',
  },
})
