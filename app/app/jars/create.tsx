import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AppFooter } from '@/src/components/AppFooter'
import { appRuntimeConfig, DEMO_DELAY_OPTIONS, PRODUCTION_DELAY_OPTIONS, type SupportedAssetSymbol } from '@/src/config'

const ASSETS: readonly SupportedAssetSymbol[] = ['USDC', 'XAUt0', 'PAXG']

/**
 * Create Jar screen skeleton.
 * - Asset options: USDC, XAUt0, PAXG (chosen by user; no advisory language).
 * - Delay options: 24h / 3d / 7d, plus Demo 1 / 3 / 5 min ONLY when EXPO_PUBLIC_DEMO_MODE=true.
 * TODO(docs/TODO.md): Wire MWA + Anchor `create_jar` instruction and local metadata storage.
 */
export default function CreateJarScreen() {
  const [name, setName] = useState('')
  const [goalTry, setGoalTry] = useState('')
  const [selectedAsset, setSelectedAsset] = useState<SupportedAssetSymbol>('USDC')
  const [selectedDelaySeconds, setSelectedDelaySeconds] = useState<number>(PRODUCTION_DELAY_OPTIONS[0].seconds)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const showDemoDelays = appRuntimeConfig.demoMode

  function handleStubCreate() {
    // TODO: Build & sign `create_jar(jar_id, selectedDelaySeconds)` via MWA.
    setStatusMessage(
      `Stub only: would create "${name || 'Untitled Jar'}" (${selectedAsset}, ${selectedDelaySeconds}s delay, ${goalTry || '0'} TRY goal).`,
    )
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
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

        <Pressable onPress={handleStubCreate} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Create Jar (Placeholder)</Text>
        </Pressable>

        {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}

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
  statusText: {
    color: '#374151',
    fontSize: 13,
  },
})
