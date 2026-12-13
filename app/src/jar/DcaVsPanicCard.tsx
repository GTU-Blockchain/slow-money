import React from 'react'
import { Pressable, Share, StyleSheet, Text, View } from 'react-native'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Icon } from '@/src/components/ui/Icon'
import { type DcaVsPanicResult, formatDcaShareMessage } from '@/src/jar/dcaVsPanic'
import { fonts, radius, useTheme } from '@/src/theme'
import { formatTry } from '@/src/utils/format'

interface DcaVsPanicCardProps {
  assetLabel: string
  days: number
  result: DcaVsPanicResult
}

/** Shareable historical comparison card rendered below PriceCard on JarDetailScreen. */
export function DcaVsPanicCard({ assetLabel, days, result }: DcaVsPanicCardProps) {
  const theme = useTheme()
  const steady = Math.round(result.steadyEndTry)
  const panic = Math.round(result.panicEndTry)
  const diff = steady - panic
  const diffColor = diff > 0 ? theme.progress : diff < 0 ? theme.waiting : theme.muted

  async function handleShare() {
    try {
      await Share.share({
        message: formatDcaShareMessage({ assetLabel, days, result }),
      })
    } catch {
      // User dismissed the sheet or sharing isn't available on this device.
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <View style={styles.top}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.ink }]}>
            Steady vs panic, last {days} days
          </Text>
          <Text style={[styles.subtitle, { color: theme.muted }]}>
            {formatTry(result.totalTry)} over {days} days · {assetLabel}
          </Text>
        </View>
        <Pressable
          accessibilityLabel={`Share ${assetLabel} steady vs panic comparison`}
          accessibilityRole="button"
          onPress={() => void handleShare()}
          style={({ pressed }) => [styles.shareTarget, pressed && styles.pressed]}
        >
          <View style={[styles.shareChip, { borderColor: theme.line2 }]}>
            <Icon color={theme.ink} name="share" size={14} />
            <Text style={[styles.shareText, { color: theme.ink }]}>Share</Text>
          </View>
        </Pressable>
      </View>

      <View style={styles.columns}>
        <View style={styles.column}>
          <Text style={[styles.label, { color: theme.muted }]}>Steady saving</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.value, { color: theme.ink }]}>
            {formatTry(steady)}
          </Text>
        </View>
        <View style={styles.column}>
          <Text style={[styles.label, { color: theme.muted }]}>Panic sell</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.value, { color: theme.ink }]}>
            {formatTry(panic)}
          </Text>
        </View>
      </View>

      <View style={styles.foot}>
        <Text style={[styles.label, { color: theme.muted }]}>Past prices, not a prediction.</Text>
        <Text style={[styles.diff, { color: diffColor }]}>
          {diff > 0 ? '+' : ''}
          {formatTry(diff)} difference
        </Text>
      </View>

      <AttributionFooter />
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
  column: {
    flex: 1,
    gap: 2,
  },
  columns: {
    flexDirection: 'row',
    gap: 12,
  },
  diff: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  foot: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  heading: {
    flex: 1,
    gap: 2,
  },
  label: {
    fontFamily: fonts.ui,
    fontSize: 12,
  },
  pressed: {
    opacity: 0.75,
  },
  shareChip: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
  },
  shareTarget: {
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
  },
  shareText: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  subtitle: {
    fontFamily: fonts.ui,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  title: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
  top: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
  },
  value: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
    lineHeight: 28,
  },
})
