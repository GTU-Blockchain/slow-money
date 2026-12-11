import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AppFooter } from '@/src/components/AppFooter'
import { appRuntimeConfig } from '@/src/config'

/**
 * Wallet screen skeleton: connects/disconnects a Solana Mobile wallet via MWA.
 */
export default function WalletScreen() {
  const { account, connect, disconnect } = useSeekerWallet()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleConnect() {
    setErrorMessage(null)
    try {
      await connect()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Wallet connection failed')
    }
  }

  async function handleDisconnect() {
    setErrorMessage(null)
    try {
      await disconnect()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Wallet disconnect failed')
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>Solana Mobile Wallet</Text>
          <Text style={styles.meta}>Cluster: {appRuntimeConfig.cluster}</Text>
          <Text style={styles.meta}>
            Simulate only: {appRuntimeConfig.simulateOnly ? 'true' : 'false'} · Demo mode:{' '}
            {appRuntimeConfig.demoMode ? 'true' : 'false'}
          </Text>
          {account ? (
            <Text style={styles.address} numberOfLines={1}>
              Connected: {String(account.address)}
            </Text>
          ) : (
            <Text style={styles.meta}>Not connected. Install Fake Wallet or Phantom on the emulator.</Text>
          )}
          {errorMessage ? <Text style={styles.error}>{errorMessage}</Text> : null}
        </View>

        {account ? (
          <Pressable onPress={handleDisconnect} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Disconnect Wallet</Text>
          </Pressable>
        ) : (
          <SeekerConnectButton enabled onPress={handleConnect} style={styles.connectButton} testID="wallet-connect" />
        )}

        <AppFooter />
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  address: {
    color: '#111827',
    fontSize: 13,
    fontWeight: '500',
  },
  card: {
    backgroundColor: '#ffffff',
    borderColor: '#e5e7eb',
    borderRadius: 12,
    borderWidth: 1,
    gap: 6,
    padding: 16,
  },
  connectButton: {
    height: 56,
  },
  content: {
    flexGrow: 1,
    gap: 14,
    padding: 16,
  },
  error: {
    color: '#b91c1c',
    fontSize: 13,
  },
  meta: {
    color: '#6b7280',
    fontSize: 13,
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
    fontSize: 18,
    fontWeight: '600',
  },
})
