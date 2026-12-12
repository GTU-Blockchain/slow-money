import { useQuery } from '@tanstack/react-query'
import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Button } from '@/src/components/ui/Button'
import { Icon } from '@/src/components/ui/Icon'
import { SegmentedControl } from '@/src/components/ui/SegmentedControl'
import { TextField } from '@/src/components/ui/TextField'
import {
  appRuntimeConfig,
  ASSET_COINGECKO_IDS,
  DEMO_DELAY_OPTIONS,
  PRODUCTION_DELAY_OPTIONS,
  type SupportedAssetSymbol,
} from '@/src/config'
import { proxyClient } from '@/src/services/proxyClient'
import { fonts, radius, useTheme } from '@/src/theme'
import { formatDuration, formatTokenEstimate, formatTry } from '@/src/utils/format'

export interface JarDraft {
  name: string
  /** Whole lira, or `null` when the jar has no goal. Shown on screen only, never sent on-chain. */
  goalTry: number | null
  asset: SupportedAssetSymbol
  delaySeconds: number
}

const ASSETS: readonly { symbol: SupportedAssetSymbol; kind: string }[] = [
  { symbol: 'USDC', kind: 'Stablecoin' },
  { symbol: 'XAUt0', kind: 'Tokenized gold' },
  { symbol: 'PAXG', kind: 'Tokenized gold' },
]
const MAX_GOAL_DIGITS = 12
const PRODUCTION_DELAYS = PRODUCTION_DELAY_OPTIONS.map(({ seconds }) => ({
  label: formatDuration(seconds),
  value: seconds,
}))
const DEMO_DELAYS = DEMO_DELAY_OPTIONS.map(({ seconds }) => ({ label: `${seconds / 60} min`, value: seconds }))

function parseGoal(text: string): number | null {
  const digits = text.replace(/\D/g, '').slice(0, MAX_GOAL_DIGITS)
  return Number(digits) || null
}

function useGoalHint(goalTry: number | null, asset: SupportedAssetSymbol): string {
  const id = ASSET_COINGECKO_IDS[asset]
  const { data, isError } = useQuery({
    queryKey: ['asset-price-try', id],
    queryFn: () => proxyClient.getPrices([id], ['try']),
    staleTime: 60_000,
  })
  if (goalTry === null) return 'Optional. Only shown on this phone.'
  const price = data?.prices[id]?.prices.try
  if (price) return `≈ ${formatTokenEstimate(goalTry / price)} ${asset} at today's price`
  return isError || data ? "Today's price isn't available right now." : "Getting today's price…"
}

interface JarFormProps {
  draft: JarDraft
  onChange: (draft: JarDraft) => void
  onReview: () => void
}

/** Step 1: design/v4/screens/CreateJar.dc.html. */
export function JarForm({ draft, onChange, onReview }: JarFormProps) {
  const theme = useTheme()
  const [showNameError, setShowNameError] = useState(false)
  const goalHint = useGoalHint(draft.goalTry, draft.asset)
  const isNameMissing = draft.name.trim() === ''

  function handleReview() {
    if (isNameMissing) setShowNameError(true)
    else onReview()
  }

  return (
    <>
      <TextField
        error={showNameError && isNameMissing ? 'Give your jar a name.' : null}
        label="Name"
        maxLength={40}
        onChangeText={(name) => onChange({ ...draft, name })}
        placeholder="e.g. New phone"
        value={draft.name}
      />
      <TextField
        helper={goalHint}
        keyboardType="number-pad"
        label="Goal in lira"
        onChangeText={(text) => onChange({ ...draft, goalTry: parseGoal(text) })}
        placeholder="₺0"
        value={draft.goalTry === null ? '' : formatTry(draft.goalTry)}
      />

      <View style={styles.group}>
        <Text style={[styles.label, { color: theme.muted }]}>Save in</Text>
        <View accessibilityRole="radiogroup" style={styles.assets}>
          {ASSETS.map(({ kind, symbol }) => {
            const selected = draft.asset === symbol
            return (
              <Pressable
                accessibilityLabel={`${symbol}, ${kind}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                key={symbol}
                onPress={() => onChange({ ...draft, asset: symbol })}
                style={[
                  styles.asset,
                  { backgroundColor: theme.surface, borderColor: theme.line2 },
                  selected && [styles.assetSelected, { borderColor: theme.ink }],
                ]}
              >
                <View style={styles.assetTop}>
                  <View style={[styles.assetDot, { backgroundColor: theme.asset[symbol] }]} />
                  {selected ? <Icon color={theme.ink} name="check" size={16} /> : null}
                </View>
                <Text style={[styles.assetName, { color: theme.ink }]}>{symbol}</Text>
                <Text style={[styles.assetKind, { color: theme.muted }]}>{kind}</Text>
              </Pressable>
            )
          })}
        </View>
      </View>

      <View style={styles.group}>
        <Text style={[styles.label, { color: theme.muted }]}>Withdrawal wait</Text>
        <SegmentedControl
          onChange={(delaySeconds) => onChange({ ...draft, delaySeconds })}
          options={PRODUCTION_DELAYS}
          value={draft.delaySeconds}
        />
        {appRuntimeConfig.demoMode ? (
          <View style={[styles.demo, { borderColor: theme.line2 }]} testID="demo-delay-section">
            <Text style={[styles.demoLabel, { color: theme.waiting }]}>{'Demo\ndevnet only'}</Text>
            <View style={styles.demoControl}>
              <SegmentedControl
                compact
                onChange={(delaySeconds) => onChange({ ...draft, delaySeconds })}
                options={DEMO_DELAYS}
                value={draft.delaySeconds}
              />
            </View>
          </View>
        ) : null}
      </View>

      <View style={[styles.callout, { backgroundColor: theme.surface2 }]}>
        <Icon color={theme.waiting} name="lock" size={18} />
        <Text style={[styles.calloutText, { color: theme.ink2 }]}>
          <Text style={[styles.strong, { color: theme.ink }]}>{"This can't be shortened later."}</Text> Every withdrawal
          from this jar waits the full {formatDuration(draft.delaySeconds)}, even for you.
        </Text>
      </View>

      <View style={styles.bottom}>
        <Button label="Review" onPress={handleReview} />
        <AttributionFooter />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  asset: {
    borderRadius: radius.field,
    borderWidth: 1,
    flex: 1,
    gap: 6,
    minHeight: 76,
    padding: 12,
  },
  assetDot: {
    borderRadius: 5,
    height: 10,
    width: 10,
  },
  assetKind: {
    fontFamily: fonts.ui,
    fontSize: 12,
  },
  assetName: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
  // One pixel less padding keeps the content still when the border gets thicker.
  assetSelected: {
    borderWidth: 2,
    padding: 11,
  },
  assetTop: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 16,
    justifyContent: 'space-between',
  },
  assets: {
    flexDirection: 'row',
    gap: 8,
  },
  bottom: {
    gap: 16,
    marginTop: 'auto',
  },
  callout: {
    borderRadius: radius.field,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  calloutText: {
    flex: 1,
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 20,
  },
  demo: {
    alignItems: 'center',
    borderRadius: radius.field,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 10,
  },
  demoControl: {
    flex: 1,
  },
  demoLabel: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 12,
    lineHeight: 16,
  },
  group: {
    gap: 8,
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  strong: {
    fontFamily: fonts.uiSemiBold,
  },
})
