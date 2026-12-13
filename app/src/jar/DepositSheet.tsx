import React, { useState } from 'react'
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { BottomSheet, BottomSheetBody, BottomSheetFooter } from '@/src/components/ui/BottomSheet'
import { Button } from '@/src/components/ui/Button'
import { Icon } from '@/src/components/ui/Icon'
import { Notice } from '@/src/components/ui/Notice'
import { appRuntimeConfig } from '@/src/config'
import type { DepositController, DepositReceipt } from '@/src/jar/useDeposit'
import type { JarDetail } from '@/src/jar/useJarDetail'
import { formatRawAmount, toRawAmount } from '@/src/solana/slowMoneyProgram'
import { fonts, radius, useTheme } from '@/src/theme'
import { ellipsify } from '@/src/utils/ellipsify'
import { openExplorerTx } from '@/src/utils/explorer'
import { sanitizeAmount } from '@/src/utils/amount'
import { formatTokenAmount, formatTry, formatTryPrice, formatWait, getProgressPct } from '@/src/utils/format'

const STABLE_PRESETS = ['25', '50', '100'] as const
const GOLD_PRESETS = ['0.01', '0.05', '0.1'] as const

/** Raw amount of what was typed so far, e.g. `1.` counts as 1. */
function parseAmount(amount: string, decimals: number): bigint {
  return amount === '' ? 0n : toRawAmount(amount.replace(/\.$/, ''), decimals)
}

interface DepositSheetProps {
  deposit: DepositController
  jar: JarDetail
  onClose: () => void
  price: number | null
  visible: boolean
}

export function DepositSheet({ deposit, jar, onClose, price, visible }: DepositSheetProps) {
  return (
    <BottomSheet onClose={onClose} visible={visible}>
      {deposit.receipt ? (
        <DepositDone jar={jar} onDone={onClose} price={price} receipt={deposit.receipt} />
      ) : (
        <DepositForm deposit={deposit} jar={jar} price={price} />
      )}
    </BottomSheet>
  )
}

/** design/v4/screens/Deposit.dc.html */
function DepositForm({ deposit, jar, price }: Pick<DepositSheetProps, 'deposit' | 'jar' | 'price'>) {
  const theme = useTheme()
  const { connect, error, isConfirming, isSubmitting, needsWallet, retryWallet, submit, walletRaw } = deposit
  const [amount, setAmount] = useState('')
  const { assetLabel, decimals } = jar
  const raw = parseAmount(amount, decimals)
  const toNumber = (value: bigint) => Number(formatRawAmount(value, decimals))
  const isTooMuch = walletRaw !== null && raw > walletRaw
  const presets = [
    ...(jar.asset === null ? [] : jar.asset === 'USDC' ? STABLE_PRESETS : GOLD_PRESETS).map((value) => ({
      label: value.replace('.', ','),
      value,
    })),
    ...(walletRaw ? [{ label: 'Max', value: formatRawAmount(walletRaw, decimals) }] : []),
  ]
  const goal =
    price !== null && jar.goalTry !== null
      ? {
          before: getProgressPct(toNumber(jar.balanceRaw) * price, jar.goalTry),
          after: getProgressPct(toNumber(jar.balanceRaw + raw) * price, jar.goalTry),
        }
      : null

  return (
    <>
      <BottomSheetBody>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.ink }]}>
            Deposit to {jar.name}
          </Text>
          <Text style={[styles.small, { color: theme.muted }]}>
            Leaves your wallet now, comes back after a {formatWait(jar.delaySeconds)}
          </Text>
        </View>

        <View style={styles.amountBlock}>
          <View style={styles.amountRow}>
            <TextInput
              accessibilityLabel={`Amount in ${assetLabel}`}
              editable={!isSubmitting}
              keyboardType="decimal-pad"
              maxFontSizeMultiplier={1.1}
              onChangeText={(text) => setAmount(sanitizeAmount(text, decimals))}
              placeholder="0"
              placeholderTextColor={theme.muted}
              selectionColor={theme.progress}
              style={[styles.amount, { color: theme.ink }]}
              value={amount.replace('.', ',')}
            />
            <Text style={[styles.amountUnit, { color: theme.ink2 }]}>{assetLabel}</Text>
          </View>
          <Text style={[styles.estimate, { color: theme.muted }]}>
            {price === null
              ? "Lira value isn't available right now"
              : `≈ ${formatTry(toNumber(raw) * price)} · 1 ${assetLabel} ≈ ${formatTryPrice(price)}`}
          </Text>
        </View>

        <View style={styles.presets}>
          {presets.map(({ label, value }) => {
            const selected = value === amount
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected }}
                disabled={isSubmitting}
                key={label}
                onPress={() => setAmount(value)}
                style={[
                  styles.preset,
                  selected ? { backgroundColor: theme.surface2, borderColor: theme.ink } : { borderColor: theme.line2 },
                ]}
              >
                <Text style={[styles.presetText, { color: selected ? theme.ink : theme.ink2 }]}>{label}</Text>
              </Pressable>
            )
          })}
        </View>

        {retryWallet ? (
          <Pressable accessibilityRole="button" onPress={retryWallet} style={styles.retry}>
            <Text style={[styles.wallet, { color: theme.waiting }]}>Couldn&apos;t read your wallet. Try again</Text>
          </Pressable>
        ) : (
          <Text style={[styles.wallet, { color: isTooMuch ? theme.waiting : theme.muted }]}>
            {walletRaw === null
              ? 'In wallet: –'
              : `${isTooMuch ? 'More than your wallet holds: ' : 'In wallet: '}${formatTokenAmount(
                  formatRawAmount(walletRaw, decimals),
                  jar.asset === 'USDC' ? 2 : 4,
                )} ${assetLabel}`}
          </Text>
        )}

        {goal ? (
          <View style={[styles.goal, { backgroundColor: theme.surface2 }]}>
            <View style={styles.goalTop}>
              <Text style={[styles.small, { color: theme.ink2 }]}>Goal after this deposit</Text>
              <Text style={[styles.goalValue, { color: theme.ink }]}>
                {goal.before}% → {goal.after}%
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: theme.line2 }]}>
              <View
                style={[styles.bar, styles.barNext, { backgroundColor: theme.progress, width: `${goal.after}%` }]}
              />
              <View style={[styles.bar, { backgroundColor: theme.progress, width: `${goal.before}%` }]} />
            </View>
          </View>
        ) : null}

        {error ? <Notice body={error} title="Couldn't make the deposit" /> : null}
      </BottomSheetBody>

      {/* Outside the scroll view so the keyboard never hides the button */}
      <BottomSheetFooter>
        {needsWallet ? (
          <Button label="Connect wallet" onPress={() => void connect()} />
        ) : (
          <Button
            disabled={raw === 0n || isTooMuch || isSubmitting}
            label={
              isConfirming
                ? 'Confirming on Solana…'
                : isSubmitting
                  ? 'Waiting for your wallet…'
                  : raw === 0n
                    ? 'Deposit'
                    : `Deposit ${formatTokenAmount(formatRawAmount(raw, decimals))} ${assetLabel}`
            }
            onPress={() => {
              Keyboard.dismiss()
              submit(formatRawAmount(raw, decimals))
            }}
          />
        )}
        <Text style={[styles.caption, { color: theme.muted }]}>
          Network fee ≈ 0,00001 SOL{appRuntimeConfig.cluster === 'devnet' ? ' · devnet test token' : ''}
        </Text>
        <AttributionFooter />
      </BottomSheetFooter>
    </>
  )
}

interface DepositDoneProps {
  jar: JarDetail
  onDone: () => void
  price: number | null
  receipt: DepositReceipt
}

/** design/v4/screens/DepositDone.dc.html */
function DepositDone({ jar, onDone, price, receipt }: DepositDoneProps) {
  const theme = useTheme()
  const { assetLabel, decimals } = jar
  const { isConfirmed, signature } = receipt
  const lira = (raw: bigint) => Number(formatRawAmount(raw, decimals)) * (price ?? 0)
  const amountLabel = `${formatTokenAmount(formatRawAmount(receipt.amountRaw, decimals))} ${assetLabel}`
  const newValue = lira(receipt.newBalanceRaw)
  const balanceRows = [
    {
      label: 'New balance',
      value: `${formatTokenAmount(formatRawAmount(receipt.newBalanceRaw, decimals), jar.asset === 'USDC' ? 2 : 4)} ${assetLabel}`,
    },
    ...(price === null ? [] : [{ label: 'Value', value: formatTry(newValue) }]),
    ...(price === null || jar.goalTry === null
      ? []
      : [{ label: 'Goal', value: `${getProgressPct(newValue, jar.goalTry)}% of ${formatTry(jar.goalTry)}` }]),
  ]
  // An unconfirmed deposit has no new balance to report yet.
  const rows = isConfirmed ? balanceRows : []

  return (
    <>
      <BottomSheetBody>
        <View accessibilityLiveRegion="polite" style={styles.done}>
          {isConfirmed ? (
            <View style={[styles.check, { borderColor: theme.progress }]}>
              <Icon color={theme.progress} name="check" size={30} />
            </View>
          ) : null}
          <Text style={[styles.doneTitle, { color: theme.ink }]}>
            {isConfirmed ? `${amountLabel} saved` : 'Sent, not confirmed yet'}
          </Text>
          <Text style={[styles.doneBody, { color: theme.ink2 }]}>
            {!isConfirmed
              ? `Check Solana Explorer before depositing ${amountLabel} again.`
              : price === null
                ? `Added to ${jar.name}`
                : `≈ ${formatTry(lira(receipt.amountRaw))} added to ${jar.name}`}
          </Text>
        </View>

        <View style={[styles.receipt, { backgroundColor: theme.surface2, borderColor: theme.line }]}>
          {rows.map((row) => (
            <View key={row.label} style={[styles.receiptRow, { borderBottomColor: theme.line }]}>
              <Text style={[styles.receiptText, { color: theme.ink2 }]}>{row.label}</Text>
              <Text style={[styles.receiptText, { color: theme.ink }]}>{row.value}</Text>
            </View>
          ))}
          {signature ? (
            <Pressable
              accessibilityHint="Opens Solana Explorer"
              accessibilityRole="link"
              onPress={() => void openExplorerTx(signature)}
              style={[styles.receiptRow, styles.receiptLast, styles.receiptLink]}
            >
              <Text style={[styles.receiptText, { color: theme.ink2 }]}>Signature</Text>
              <View style={styles.signature}>
                <Text style={[styles.mono, { color: theme.ink }]}>{ellipsify(signature)}</Text>
                <Icon color={theme.ink} name="external" size={14} />
              </View>
            </Pressable>
          ) : (
            <View style={[styles.receiptRow, styles.receiptLast]}>
              <Text style={[styles.receiptText, { color: theme.waiting }]}>Mock build, nothing was sent</Text>
            </View>
          )}
        </View>
      </BottomSheetBody>

      <BottomSheetFooter>
        <Button label="Done" onPress={onDone} />
        <AttributionFooter />
      </BottomSheetFooter>
    </>
  )
}

const styles = StyleSheet.create({
  amount: {
    fontFamily: fonts.display,
    fontSize: 52,
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
    minWidth: 48,
    padding: 0,
    textAlign: 'right',
  },
  amountBlock: {
    gap: 2,
  },
  amountRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
  },
  amountUnit: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 18,
    paddingTop: 12,
  },
  bar: {
    borderRadius: 3,
    bottom: 0,
    left: 0,
    position: 'absolute',
    top: 0,
  },
  barNext: {
    opacity: 0.45,
  },
  caption: {
    fontFamily: fonts.ui,
    fontSize: 12,
    textAlign: 'center',
  },
  check: {
    alignItems: 'center',
    borderRadius: 32,
    borderWidth: 2,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  done: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
  },
  doneBody: {
    fontFamily: fonts.ui,
    fontSize: 15,
    textAlign: 'center',
  },
  doneTitle: {
    fontFamily: fonts.display,
    fontSize: 32,
    lineHeight: 38,
    textAlign: 'center',
  },
  estimate: {
    fontFamily: fonts.ui,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  goal: {
    borderRadius: radius.field,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  goalTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  goalValue: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  heading: {
    gap: 2,
  },
  mono: {
    fontFamily: fonts.mono,
    fontSize: 14,
  },
  preset: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  presetText: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 14,
  },
  presets: {
    flexDirection: 'row',
    gap: 8,
  },
  receipt: {
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  receiptLast: {
    borderBottomWidth: 0,
  },
  receiptLink: {
    minHeight: 44,
  },
  receiptRow: {
    alignItems: 'center',
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 40,
  },
  receiptText: {
    fontFamily: fonts.ui,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  retry: {
    justifyContent: 'center',
    minHeight: 44,
  },
  signature: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  small: {
    fontFamily: fonts.ui,
    fontSize: 13,
  },
  title: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 18,
  },
  track: {
    borderRadius: 3,
    height: 6,
  },
  wallet: {
    fontFamily: fonts.ui,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
})
