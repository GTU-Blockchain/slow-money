import React from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { COINGECKO_ATTRIBUTION_URL } from '@/src/components/AppFooter'
import { fonts, useTheme } from '@/src/theme'

/**
 * v4 footer: CoinGecko attribution and the "Not financial advice" notice (both required, see CLAUDE.md).
 * Replaces AppFooter screen by screen as each one moves to the v4 design.
 */
export function AttributionFooter({ label = 'Data provided by CoinGecko' }: { label?: string }) {
  const theme = useTheme()

  async function handlePress() {
    try {
      await Linking.openURL(COINGECKO_ATTRIBUTION_URL)
    } catch {
      // No browser available; the attribution text itself stays visible.
    }
  }

  return (
    <View style={[styles.container, { borderTopColor: theme.line }]}>
      <Pressable
        accessibilityHint="Opens CoinGecko website"
        accessibilityRole="link"
        hitSlop={10}
        onPress={handlePress}
        style={styles.link}
      >
        <View style={[styles.dot, { backgroundColor: theme.coingecko }]} />
        <Text style={[styles.text, { color: theme.muted }]}>{label}</Text>
      </Pressable>
      <Text style={[styles.text, { color: theme.muted }]}>Not financial advice</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    borderTopWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingTop: 12,
  },
  dot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  link: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 24,
  },
  text: {
    fontFamily: fonts.ui,
    fontSize: 12,
  },
})
