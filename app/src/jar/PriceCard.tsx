import { useQuery } from '@tanstack/react-query'
import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Sparkline } from '@/src/components/ui/Sparkline'
import { ASSET_COINGECKO_IDS, type SupportedAssetSymbol } from '@/src/config'
import { proxyClient } from '@/src/services/proxyClient'
import { fonts, radius, useTheme } from '@/src/theme'
import { formatTryPrice } from '@/src/utils/format'

const RANGES = ['7', '30'] as const

export function PriceCard({ asset, price }: { asset: SupportedAssetSymbol; price: number | null }) {
  const theme = useTheme()
  const [days, setDays] = useState<(typeof RANGES)[number]>('30')
  const id = ASSET_COINGECKO_IDS[asset]
  const { data, isLoading } = useQuery({
    queryKey: ['market-chart-try', id, days],
    queryFn: () => proxyClient.getMarketChart(id, 'try', days),
    staleTime: 10 * 60_000,
  })
  const values = data?.prices.map(([, value]) => value) ?? []

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <View style={styles.top}>
        <View style={styles.priceBlock}>
          <Text style={[styles.label, { color: theme.muted }]}>1 {asset} in lira</Text>
          <Text style={[styles.price, { color: theme.ink }]}>{price === null ? '–' : formatTryPrice(price)}</Text>
        </View>
        <View style={styles.ranges}>
          {RANGES.map((range) => {
            const selected = range === days
            return (
              <Pressable
                accessibilityLabel={`Last ${range} days`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                key={range}
                onPress={() => setDays(range)}
                style={styles.rangeTarget}
              >
                <View style={[styles.range, selected && { backgroundColor: theme.surface2 }]}>
                  <Text style={[styles.rangeText, { color: selected ? theme.ink : theme.muted }]}>{range}D</Text>
                </View>
              </Pressable>
            )
          })}
        </View>
      </View>
      {values.length > 1 ? (
        <Sparkline values={values} />
      ) : (
        <View style={styles.placeholder}>
          <Text style={[styles.label, { color: theme.muted }]}>
            {isLoading ? 'Loading price history…' : "Price history isn't available right now."}
          </Text>
        </View>
      )}
      <Text style={[styles.caption, { color: theme.muted }]}>Last {days} days · CoinGecko</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  caption: {
    fontFamily: fonts.ui,
    fontSize: 12,
  },
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    gap: 8,
    padding: 16,
  },
  label: {
    fontFamily: fonts.ui,
    fontSize: 13,
  },
  placeholder: {
    height: 72,
    justifyContent: 'center',
  },
  price: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
    lineHeight: 28,
  },
  priceBlock: {
    flexShrink: 1,
    gap: 2,
  },
  range: {
    borderRadius: 9,
    height: 32,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  rangeTarget: {
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 44,
  },
  rangeText: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  ranges: {
    flexDirection: 'row',
    gap: 2,
  },
  top: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
})
