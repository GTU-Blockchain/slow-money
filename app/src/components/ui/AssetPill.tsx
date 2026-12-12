import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { SupportedAssetSymbol } from '@/src/config'
import { fonts, radius, useTheme } from '@/src/theme'

export function AssetPill({ asset }: { asset: SupportedAssetSymbol }) {
  const theme = useTheme()
  return (
    <View style={[styles.pill, { backgroundColor: theme.surface2 }]}>
      <View style={[styles.dot, { backgroundColor: theme.asset[asset] }]} />
      <Text style={[styles.label, { color: theme.ink2 }]}>{asset}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 12,
  },
  pill: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
})
