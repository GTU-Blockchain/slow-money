import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { appRuntimeConfig } from '@/src/config'
import { fonts, radius, useTheme } from '@/src/theme'

const CLUSTER_LABELS = { devnet: 'Devnet', localnet: 'Localnet', 'mainnet-beta': null } as const

/** Says which non-production environment the app runs in. Renders nothing on live mainnet. */
export function EnvironmentPill() {
  const theme = useTheme()
  const { cluster, demoMode, useMocks } = appRuntimeConfig
  const label = [CLUSTER_LABELS[cluster], demoMode && 'Demo', useMocks && 'Mock'].filter(Boolean).join(' · ')
  if (!label) return null

  return (
    <View style={[styles.pill, { borderColor: theme.line2 }]}>
      <View style={[styles.dot, { backgroundColor: theme.waiting }]} />
      <Text style={[styles.label, { color: theme.ink2 }]}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  dot: {
    borderRadius: 3,
    height: 6,
    width: 6,
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 12,
  },
  pill: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
})
