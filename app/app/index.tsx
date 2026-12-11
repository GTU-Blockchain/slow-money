import { useRouter } from 'expo-router'
import React from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AppFooter } from '@/src/components/AppFooter'
import { appRuntimeConfig } from '@/src/config'
import { MOCK_JARS } from '@/src/mocks/jars'

function formatDelayLabel(seconds: number): string {
  if (seconds < 3600) {
    return `${Math.round(seconds / 60)} min delay`
  }
  if (seconds < 86_400) {
    return `${Math.round(seconds / 3600)}h delay`
  }
  return `${Math.round(seconds / 86_400)}d delay`
}

/**
 * Home screen skeleton: jars list with progress ring placeholder.
 * TODO(docs/TODO.md): Wire on-chain jar accounts and live CoinGecko TRY valuation.
 */
export default function HomeScreen() {
  const router = useRouter()

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Slow Money</Text>
            <Text style={styles.subtitle}>
              Cluster: {appRuntimeConfig.cluster}
              {appRuntimeConfig.useMocks ? ' · Mock Data' : ''}
              {appRuntimeConfig.demoMode ? ' · Demo Mode' : ''}
            </Text>
          </View>
          <Pressable onPress={() => router.push('/wallet')} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Wallet</Text>
          </Pressable>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Your Jars</Text>
          <Pressable onPress={() => router.push('/jars/create')} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>+ New Jar</Text>
          </Pressable>
        </View>

        <View style={styles.list}>
          {MOCK_JARS.map((jar) => {
            const pct = Math.min(100, Math.round((jar.currentValueTry / jar.goalTry) * 100))
            return (
              <Pressable
                key={jar.id}
                onPress={() => router.push({ pathname: '/jars/[id]', params: { id: jar.id } })}
                style={styles.jarCard}
              >
                <View style={styles.progressRingPlaceholder}>
                  <Text style={styles.progressRingPct}>{pct}%</Text>
                </View>
                <View style={styles.jarMeta}>
                  <Text style={styles.jarName}>{jar.name}</Text>
                  <Text style={styles.jarAmount}>
                    {jar.currentValueTry.toLocaleString()} / {jar.goalTry.toLocaleString()} TRY
                  </Text>
                  <Text style={styles.jarBadges}>
                    {jar.asset} · {formatDelayLabel(jar.delaySeconds)}
                    {jar.pendingWithdrawAmount > 0 ? ' · Withdraw Pending' : ''}
                  </Text>
                </View>
              </Pressable>
            )
          })}
        </View>

        <AppFooter />
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    gap: 16,
    padding: 16,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  jarAmount: {
    color: '#374151',
    fontSize: 14,
  },
  jarBadges: {
    color: '#6b7280',
    fontSize: 12,
  },
  jarCard: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#e5e7eb',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 14,
    padding: 14,
  },
  jarMeta: {
    flex: 1,
    gap: 4,
  },
  jarName: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '600',
  },
  list: {
    gap: 12,
  },
  primaryButton: {
    backgroundColor: '#111827',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  primaryButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  progressRingPct: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '700',
  },
  progressRingPlaceholder: {
    alignItems: 'center',
    borderColor: '#111827',
    borderRadius: 28,
    borderWidth: 4,
    height: 56,
    justifyContent: 'center',
    width: 56,
  },
  screen: {
    backgroundColor: '#f9fafb',
    flex: 1,
  },
  secondaryButton: {
    borderColor: '#d1d5db',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  secondaryButtonText: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '500',
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    color: '#111827',
    fontSize: 18,
    fontWeight: '600',
  },
  subtitle: {
    color: '#6b7280',
    fontSize: 12,
    marginTop: 2,
  },
  title: {
    color: '#111827',
    fontSize: 24,
    fontWeight: '700',
  },
})
