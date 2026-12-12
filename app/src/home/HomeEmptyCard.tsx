import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { AssetPill } from '@/src/components/ui/AssetPill'
import { Icon } from '@/src/components/ui/Icon'
import { LockDial } from '@/src/components/ui/LockDial'
import { fonts, radius, useTheme } from '@/src/theme'

export function HomeEmptyCard() {
  const theme = useTheme()
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <LockDial color={theme.dim} count={18} rInner={52} rOuter={62} size={132}>
        <Icon color={theme.ink2} name="plus" size={28} />
      </LockDial>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.ink }]}>
        Your first jar starts small
      </Text>
      <Text style={[styles.body, { color: theme.ink2 }]}>
        Set a goal in lira, pick what to save in, and choose how long a withdrawal has to wait.
      </Text>
      <View style={styles.assets}>
        <AssetPill asset="USDC" />
        <AssetPill asset="XAUt0" />
        <AssetPill asset="PAXG" />
      </View>
      <Text style={[styles.caption, { color: theme.muted }]}>You choose the asset. We only hold the wait.</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  assets: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  body: {
    fontFamily: fonts.ui,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  caption: {
    fontFamily: fonts.ui,
    fontSize: 12,
    textAlign: 'center',
  },
  card: {
    alignItems: 'center',
    borderRadius: radius.card,
    borderWidth: 1,
    gap: 14,
    paddingBottom: 24,
    paddingHorizontal: 24,
    paddingTop: 32,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 32,
    textAlign: 'center',
  },
})
