import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Sparkline } from '@/src/components/ui/Sparkline'
import type { Counterfactual } from '@/src/jar/counterfactual'
import { fonts, radius, useTheme } from '@/src/theme'
import { formatDay, formatTry } from '@/src/utils/format'

/** The card in design/v4/screens/Countdown.dc.html. */
export function CounterfactualCard({ assetLabel, comparison }: { assetLabel: string; comparison: Counterfactual }) {
  const theme = useTheme()
  const { kind, series, since, then, today } = comparison
  const change = Math.round(today) - Math.round(then)
  const columns = [
    { label: kind === 'since' ? `Put in since ${formatDay(since)}` : '30 days ago', value: then },
    { label: kind === 'since' ? 'Worth today' : 'Today', value: today },
  ]

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.ink }]}>
        What if you hadn&apos;t touched it?
      </Text>
      <View style={styles.columns}>
        {columns.map((column) => (
          <View key={column.label} style={styles.column}>
            <Text style={[styles.label, { color: theme.muted }]}>{column.label}</Text>
            <Text style={[styles.value, { color: theme.ink }]}>{formatTry(column.value)}</Text>
          </View>
        ))}
      </View>
      {series.length > 1 ? <Sparkline height={56} values={series} /> : null}
      <View style={styles.foot}>
        <Text style={[styles.label, { color: theme.muted }]}>{assetLabel} in lira · CoinGecko</Text>
        <Text style={[styles.change, { color: change < 0 ? theme.waiting : theme.progress }]}>
          {change > 0 ? '+' : ''}
          {formatTry(change)} in lira
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    gap: 10,
    padding: 16,
  },
  change: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  column: {
    flex: 1,
    gap: 2,
  },
  columns: {
    flexDirection: 'row',
    gap: 12,
  },
  foot: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: fonts.ui,
    fontSize: 12,
  },
  title: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
  value: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
    lineHeight: 28,
  },
})
