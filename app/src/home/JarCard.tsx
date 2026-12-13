import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { AssetPill } from '@/src/components/ui/AssetPill'
import { Icon } from '@/src/components/ui/Icon'
import { ProgressRing } from '@/src/components/ui/ProgressRing'
import type { HomeJar } from '@/src/home/useHomeJars'
import { fonts, radius, useTheme } from '@/src/theme'
import { formatTimeLeft, formatTry, formatWait, getProgressPct } from '@/src/utils/format'

interface JarCardProps {
  jar: HomeJar
  /** Current time in unix seconds. */
  now: number
  onPress: () => void
}

export function JarCard({ jar, now, onPress }: JarCardProps) {
  const theme = useTheme()
  const pending = jar.unlocksAt !== null
  const secondsLeft = jar.unlocksAt === null ? 0 : jar.unlocksAt - now
  const value = jar.currentValueTry
  const pct = jar.goalTry === null || value === null ? null : getProgressPct(value, jar.goalTry)
  const waitLabel = !pending
    ? formatWait(jar.delaySeconds)
    : secondsLeft > 0
      ? `Withdrawal unlocks in ${formatTimeLeft(secondsLeft)}`
      : 'Wait is over'

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? theme.surface2 : theme.surface, borderColor: theme.line },
      ]}
    >
      <ProgressRing pct={pct} pending={pending} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text numberOfLines={1} style={[styles.name, { color: theme.ink }]}>
            {jar.name}
          </Text>
          {jar.asset ? <AssetPill asset={jar.asset} /> : null}
        </View>
        <Text style={[styles.amount, { color: theme.ink2 }]}>
          <Text style={{ color: theme.ink }}>{value === null ? jar.balanceLabel : formatTry(value)}</Text>
          {value === null && jar.asset
            ? ' · price unavailable'
            : value === null || jar.goalTry === null
              ? ' saved'
              : ` of ${formatTry(jar.goalTry)}`}
        </Text>
        <View style={styles.waitRow}>
          <Icon color={pending ? theme.waiting : theme.muted} name={pending ? 'clock' : 'lock'} size={14} />
          <Text
            style={[
              styles.wait,
              pending ? { color: theme.waiting, fontFamily: fonts.uiSemiBold } : { color: theme.muted },
            ]}
          >
            {waitLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  amount: {
    fontFamily: fonts.ui,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  body: {
    flex: 1,
    gap: 4,
  },
  card: {
    alignItems: 'center',
    borderRadius: radius.card,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  name: {
    flexShrink: 1,
    fontFamily: fonts.uiSemiBold,
    fontSize: 16,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  wait: {
    flexShrink: 1,
    fontFamily: fonts.ui,
    fontSize: 13,
  },
  waitRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
})
