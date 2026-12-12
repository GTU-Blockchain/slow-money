import React, { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { AssetPill } from '@/src/components/ui/AssetPill'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Button } from '@/src/components/ui/Button'
import { Icon } from '@/src/components/ui/Icon'
import { Notice } from '@/src/components/ui/Notice'
import { appRuntimeConfig } from '@/src/config'
import type { JarDraft } from '@/src/create/JarForm'
import { fonts, radius, useTheme } from '@/src/theme'
import { formatDuration, formatTry } from '@/src/utils/format'

const NETWORK_LABELS = {
  devnet: 'Solana devnet',
  localnet: 'Local validator',
  'mainnet-beta': 'Solana mainnet',
} as const

/** Rent-exempt deposit for the Jar (114 bytes) and vault token account (165+ bytes), rounded up. */
const RENT_LABEL = '≈ 0,004 SOL'

interface JarReviewProps {
  draft: JarDraft
  isSubmitting: boolean
  notice: { title: string; body: string } | null
  onSign: () => void
}

/** Step 2: design/v4/screens/ReviewSign.dc.html. */
export function JarReview({ draft, isSubmitting, notice, onSign }: JarReviewProps) {
  const theme = useTheme()
  const [accepted, setAccepted] = useState(false)
  const duration = formatDuration(draft.delaySeconds)
  const rows: readonly { label: string; value: string; warn?: boolean }[] = [
    { label: 'Goal', value: draft.goalTry === null ? 'No goal' : formatTry(draft.goalTry) },
    { label: 'Withdrawal wait', value: duration },
    { label: 'Can it be shortened?', value: 'Never', warn: true },
    { label: 'Who can withdraw', value: 'Only your wallet' },
    { label: 'Where funds sit', value: 'Program vault (PDA)' },
    { label: 'Network', value: NETWORK_LABELS[appRuntimeConfig.cluster] },
    { label: 'One-time account rent', value: RENT_LABEL },
  ]

  return (
    <>
      <View style={styles.intro}>
        <View style={styles.introTop}>
          <AssetPill asset={draft.asset} />
          <Text style={[styles.hint, { color: theme.muted }]}>New jar</Text>
        </View>
        <Text style={[styles.title, { color: theme.ink }]}>{draft.name}</Text>
      </View>

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        {rows.map((row, index) => (
          <View
            key={row.label}
            style={[styles.row, index > 0 && { borderTopColor: theme.line, borderTopWidth: StyleSheet.hairlineWidth }]}
          >
            <Text style={[styles.rowLabel, { color: theme.ink2 }]}>{row.label}</Text>
            <Text
              style={[styles.rowValue, { color: theme.ink }, row.warn && [styles.strong, { color: theme.waiting }]]}
            >
              {row.value}
            </Text>
          </View>
        ))}
      </View>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepted }}
        onPress={() => setAccepted(!accepted)}
        style={[styles.accept, { borderColor: accepted ? theme.ink : theme.line2 }]}
      >
        <View
          style={[
            styles.box,
            { borderColor: accepted ? theme.ink : theme.muted },
            accepted && { backgroundColor: theme.ink },
          ]}
        >
          {accepted ? <Icon color={theme.onInk} name="check" size={16} /> : null}
        </View>
        <Text style={[styles.acceptText, { color: theme.ink2 }]}>
          I understand every withdrawal from <Text style={[styles.strong, { color: theme.ink }]}>{draft.name}</Text>{' '}
          waits {duration.replace(' ', ' full ')}.
        </Text>
      </Pressable>

      <View style={styles.bottom}>
        {notice ? <Notice body={notice.body} title={notice.title} /> : null}
        <Button
          disabled={!accepted || isSubmitting}
          label={isSubmitting ? 'Waiting for your wallet…' : 'Sign and create jar'}
          onPress={onSign}
        />
        <Text style={[styles.caption, { color: theme.muted }]}>Opens your wallet to sign create_jar</Text>
        <AttributionFooter />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  accept: {
    borderRadius: radius.field,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  acceptText: {
    flex: 1,
    fontFamily: fonts.ui,
    fontSize: 15,
    lineHeight: 22,
  },
  bottom: {
    gap: 10,
    marginTop: 'auto',
  },
  box: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1.5,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  caption: {
    fontFamily: fonts.ui,
    fontSize: 12,
    textAlign: 'center',
  },
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  hint: {
    fontFamily: fonts.ui,
    fontSize: 13,
  },
  intro: {
    gap: 8,
    paddingTop: 4,
  },
  introTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  rowLabel: {
    fontFamily: fonts.ui,
    fontSize: 15,
  },
  rowValue: {
    flexShrink: 1,
    fontFamily: fonts.ui,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  strong: {
    fontFamily: fonts.uiSemiBold,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 40,
  },
})
