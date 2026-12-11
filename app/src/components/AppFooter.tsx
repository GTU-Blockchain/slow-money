import React from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'

export const COINGECKO_ATTRIBUTION_URL = 'https://www.coingecko.com?utm_source=slow-money&utm_medium=referral'

/**
 * Shared footer rendered on Slow Money screens.
 * Invariants (CLAUDE.md):
 * - Visible CoinGecko attribution wherever CoinGecko data is shown.
 * - "Not financial advice" notice on screens.
 */
export function AppFooter() {
  async function handleCoinGeckoPress() {
    try {
      await Linking.openURL(COINGECKO_ATTRIBUTION_URL)
    } catch {
      // Ignore in headless/test environments without a browser handler.
    }
  }

  return (
    <View style={styles.container} testID="app-footer">
      <Pressable
        accessibilityHint="Opens CoinGecko website"
        accessibilityRole="link"
        onPress={handleCoinGeckoPress}
        style={styles.linkButton}
        testID="coingecko-attribution"
      >
        <Text style={styles.attributionText}>
          Market data by <Text style={styles.linkText}>CoinGecko</Text>
        </Text>
      </Pressable>
      <Text style={styles.disclaimerText} testID="nfa-disclaimer">
        Not financial advice. You choose your own assets and lock delay.
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  attributionText: {
    color: '#4b5563',
    fontSize: 12,
  },
  container: {
    alignItems: 'center',
    borderTopColor: '#e5e7eb',
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 4,
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  disclaimerText: {
    color: '#6b7280',
    fontSize: 11,
    textAlign: 'center',
  },
  linkButton: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  linkText: {
    color: '#1b6b30',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
})
