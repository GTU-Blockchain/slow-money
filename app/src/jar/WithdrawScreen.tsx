import { useLocalSearchParams, useRouter } from 'expo-router'
import React, { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AssetPill } from '@/src/components/ui/AssetPill'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Button } from '@/src/components/ui/Button'
import { EnvironmentPill } from '@/src/components/ui/EnvironmentPill'
import { Icon } from '@/src/components/ui/Icon'
import { LockDial } from '@/src/components/ui/LockDial'
import { Notice } from '@/src/components/ui/Notice'
import { ScreenHeader } from '@/src/components/ui/ScreenHeader'
import { CounterfactualCard } from '@/src/jar/CounterfactualCard'
import { useCounterfactual } from '@/src/jar/useCounterfactual'
import { type JarDetail, useJarDetail } from '@/src/jar/useJarDetail'
import { useWithdraw, type WithdrawController } from '@/src/jar/useWithdraw'
import { useReminderPermission, useWithdrawReminder } from '@/src/notifications/useWithdrawReminder'
import { askReminderPermission } from '@/src/notifications/withdrawReminder'
import { formatRawAmount, toRawAmount } from '@/src/solana/slowMoneyProgram'
import { fonts, radius, useTheme } from '@/src/theme'
import { sanitizeAmount } from '@/src/utils/amount'
import { openExplorerTx } from '@/src/utils/explorer'
import {
  formatCountdown,
  formatDateTime,
  formatDay,
  formatDuration,
  formatTokenAmount,
  formatTry,
  formatWait,
} from '@/src/utils/format'
import { useNow } from '@/src/utils/useNow'

const SHARES = [
  { label: '25%', percent: 25n },
  { label: '50%', percent: 50n },
  { label: 'All', percent: 100n },
] as const

/** Request, wait and decide: design/v4/screens/RequestWithdraw, Countdown and StillWant. */
export function WithdrawScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const theme = useTheme()
  const state = useJarDetail(id)

  // Home opens a pending jar straight here, so there may be nothing to go back to.
  function leave() {
    if (router.canGoBack()) router.back()
    else router.replace({ pathname: '/jars/[id]', params: { id } })
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader
          onBack={leave}
          right={<EnvironmentPill />}
          title={state.status === 'ready' ? state.jar.name : 'Withdrawal'}
        />
        {state.status === 'loading' ? (
          <View style={styles.loading}>
            <ActivityIndicator accessibilityLabel="Loading your jar" color={theme.muted} />
          </View>
        ) : null}
        {state.status === 'error' ? (
          <Notice body={state.message} title="Couldn't show this jar">
            {state.refetch ? <Button label="Try again" onPress={state.refetch} variant="secondary" /> : null}
          </Notice>
        ) : null}
        {state.status === 'ready' ? <WithdrawBody jar={state.jar} onLeave={leave} /> : null}
        <View style={styles.footer}>
          <AttributionFooter />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

interface StateProps {
  controller: WithdrawController
  jar: JarDetail
  onLeave: () => void
}

function WithdrawBody({ jar, onLeave }: { jar: JarDetail; onLeave: () => void }) {
  const theme = useTheme()
  const { account } = useSeekerWallet()
  const controller = useWithdraw(jar, { onCancelled: onLeave })
  useWithdrawReminder(jar)
  const { error, isPretend, sent } = controller
  const unlockAt = jar.withdrawRequestedAt === null ? null : jar.withdrawRequestedAt + jar.delaySeconds
  const now = useNow(unlockAt !== null, 1_000)

  if (account && jar.owner && jar.owner !== account.address) {
    return <Notice body="Connect the wallet that made this jar to withdraw." title="Another wallet owns this jar" />
  }
  if (sent?.type === 'withdraw' && sent.isConfirmed) {
    return <Withdrawn jar={jar} onDone={onLeave} signature={sent.signature} amount={sent.amount} />
  }

  return (
    <>
      {sent && !sent.isConfirmed ? (
        <Notice body="Check Solana Explorer before trying again." title="Sent, not confirmed yet">
          <ExplorerLink color={theme.ink} signature={sent.signature} />
        </Notice>
      ) : null}
      {error ? <Notice body={error} title="That didn't go through" /> : null}
      {isPretend ? <Notice body="Mock build, nothing was sent" title="Pretend only" /> : null}
      {unlockAt === null ? (
        <RequestState controller={controller} jar={jar} onLeave={onLeave} />
      ) : now < unlockAt ? (
        <CountdownState controller={controller} jar={jar} now={now} unlockAt={unlockAt} />
      ) : (
        <StillWantState controller={controller} jar={jar} now={now} />
      )}
    </>
  )
}

function getTokens(jar: JarDetail, raw: bigint) {
  return `${formatTokenAmount(formatRawAmount(raw, jar.decimals), jar.asset === 'USDC' ? 2 : 4)} ${jar.assetLabel}`
}

function getLira(jar: JarDetail, raw: bigint, price: number | null) {
  return price === null ? null : Number(formatRawAmount(raw, jar.decimals)) * price
}

/** The main action, or a way to connect the wallet that it needs. */
function ActionButton({
  controller,
  disabled = false,
  label,
  onPress,
  variant,
}: {
  controller: WithdrawController
  disabled?: boolean
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary'
}) {
  const { connect, isConfirming, isSubmitting, needsWallet } = controller
  if (needsWallet) return <Button label="Connect wallet" onPress={() => void connect()} variant={variant} />
  return (
    <Button
      disabled={disabled || isSubmitting}
      label={isConfirming ? 'Confirming on Solana…' : isSubmitting ? 'Waiting for your wallet…' : label}
      onPress={onPress}
      variant={variant}
    />
  )
}

function RequestState({ controller, jar, onLeave }: StateProps) {
  const theme = useTheme()
  const [amount, setAmount] = useState('')
  const openedAt = useNow(true, 60_000)
  const { price } = useCounterfactual(jar, openedAt)
  const raw = amount === '' ? 0n : toRawAmount(amount.replace(/\.$/, ''), jar.decimals)
  const isTooMuch = raw > jar.balanceRaw
  const asked = getLira(jar, raw, price)
  const value = getLira(jar, jar.balanceRaw, price)
  const [permission, setPermission] = useReminderPermission()

  async function start() {
    // Asked here, where the reason is on screen, before the wallet opens.
    const answer = await askReminderPermission().catch(() => null)
    if (answer) setPermission(answer)
    controller.request(formatRawAmount(raw, jar.decimals))
  }

  return (
    <>
      <View style={[styles.summary, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        <View style={styles.grow}>
          <Text style={[styles.strong, { color: theme.ink }]}>{jar.name}</Text>
          <Text style={[styles.small, { color: theme.muted }]}>
            {getTokens(jar, jar.balanceRaw)}
            {value === null ? '' : ` · ${formatTry(value)}`}
          </Text>
        </View>
        {jar.asset ? <AssetPill asset={jar.asset} /> : null}
      </View>

      <View style={styles.centered}>
        <Text style={[styles.small, { color: theme.muted }]}>How much?</Text>
        <View style={styles.amountRow}>
          <TextInput
            accessibilityLabel={`Amount in ${jar.assetLabel}`}
            editable={!controller.isSubmitting}
            keyboardType="decimal-pad"
            maxFontSizeMultiplier={1.1}
            onChangeText={(text) => setAmount(sanitizeAmount(text, jar.decimals))}
            placeholder="0"
            placeholderTextColor={theme.muted}
            selectionColor={theme.progress}
            style={[styles.amount, { color: theme.ink }]}
            value={amount.replace('.', ',')}
          />
          <Text style={[styles.unit, { color: theme.ink2 }]}>{jar.assetLabel}</Text>
        </View>
        <Text style={[styles.small, { color: isTooMuch ? theme.waiting : theme.muted }]}>
          {isTooMuch ? 'More than this jar holds' : asked === null ? ' ' : `≈ ${formatTry(asked)}`}
        </Text>
      </View>

      <View style={styles.shares}>
        {SHARES.map(({ label, percent }) => {
          const share = formatRawAmount((jar.balanceRaw * percent) / 100n, jar.decimals)
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: amount === share }}
              disabled={controller.isSubmitting}
              key={label}
              onPress={() => setAmount(share)}
              style={[
                styles.share,
                amount === share
                  ? { backgroundColor: theme.surface2, borderColor: theme.ink }
                  : { borderColor: theme.line2 },
              ]}
            >
              <Text style={[styles.strong, { color: theme.ink2 }]}>{label}</Text>
            </Pressable>
          )
        })}
      </View>

      <View style={[styles.preview, { backgroundColor: theme.surface2 }]}>
        <LockDial color={theme.waiting} count={12} rInner={31} rOuter={40} size={88}>
          <Text style={[styles.dialShort, { color: theme.ink }]}>{formatShortWait(jar.delaySeconds)}</Text>
        </LockDial>
        <View style={styles.grow}>
          <Text style={[styles.strong, { color: theme.ink }]}>This starts a {formatWait(jar.delaySeconds)}</Text>
          <Text style={[styles.small, { color: theme.ink2 }]}>
            Earliest withdrawal: {formatDateTime(openedAt + jar.delaySeconds)}
          </Text>
          <Text style={[styles.small, { color: theme.muted }]}>
            You can cancel anytime. You can&apos;t skip the wait.
          </Text>
        </View>
      </View>

      <View style={styles.reminder}>
        <Icon color={theme.ink2} name="bell" size={18} />
        <Text style={[styles.small, styles.grow, { color: theme.ink2 }]}>
          {permission === 'denied'
            ? 'Notifications are off for Slow Money, so check back when the wait is over.'
            : "We'll remind you when it's ready, even if the app is closed."}
        </Text>
      </View>

      <ActionButton
        controller={controller}
        disabled={raw === 0n || isTooMuch}
        label={`Start the ${formatWait(jar.delaySeconds)}`}
        onPress={() => void start()}
      />
      <Pressable accessibilityRole="button" onPress={onLeave} style={styles.ghost}>
        <Text style={[styles.strong, { color: theme.ink }]}>Keep saving instead</Text>
      </Pressable>
    </>
  )
}

function formatShortWait(seconds: number): string {
  const [count, unit] = formatDuration(seconds).split(' ')
  return `${count}${unit.startsWith('minute') ? 'm' : unit[0]}`
}

function CountdownState({
  controller,
  jar,
  now,
  unlockAt,
}: Omit<StateProps, 'onLeave'> & { now: number; unlockAt: number }) {
  const theme = useTheme()
  const { comparison, price } = useCounterfactual(jar, now)
  const elapsed = Math.min(36, Math.max(0, Math.floor(((now - jar.withdrawRequestedAt!) / jar.delaySeconds) * 36)))
  const asked = getLira(jar, jar.pendingRaw, price)

  return (
    <>
      <Text style={[styles.body, styles.center, { color: theme.ink2 }]}>
        Withdrawal requested:{' '}
        <Text style={[styles.strong, { color: theme.ink }]}>{getTokens(jar, jar.pendingRaw)}</Text>
        {asked === null ? '' : ` (≈ ${formatTry(asked)})`}
      </Text>

      <View style={styles.centered}>
        <LockDial
          color={(index) => (index < elapsed ? theme.line2 : theme.waiting)}
          count={36}
          rInner={102}
          rOuter={118}
          size={244}
          strokeWidth={3}
        >
          <Text style={[styles.small, { color: theme.muted }]}>Unlocks in</Text>
          <Text style={[styles.timer, { color: theme.ink }]}>{formatCountdown(unlockAt - now)}</Text>
          <Text style={[styles.small, { color: theme.ink2 }]}>{formatDateTime(unlockAt)}</Text>
        </LockDial>
      </View>

      {comparison ? <CounterfactualCard assetLabel={jar.assetLabel} comparison={comparison} /> : null}

      <ActionButton controller={controller} label="Cancel and keep saving" onPress={controller.cancel} />
      <View
        accessibilityRole="button"
        accessibilityState={{ disabled: true }}
        accessible
        style={[styles.locked, { borderColor: theme.line2 }]}
      >
        <Icon color={theme.muted} name="lock" size={16} />
        <Text style={[styles.small, { color: theme.muted }]}>Withdraw · locked until {formatDateTime(unlockAt)}</Text>
      </View>
    </>
  )
}

function StillWantState({ controller, jar, now }: Omit<StateProps, 'onLeave'> & { now: number }) {
  const theme = useTheme()
  const { price, priceWhenRequested } = useCounterfactual(jar, now)
  const amount = getTokens(jar, jar.pendingRaw)
  const then = getLira(jar, jar.pendingRaw, priceWhenRequested)
  const today = getLira(jar, jar.pendingRaw, price)
  const rows = [
    { label: `Worth when you asked · ${formatDay(jar.withdrawRequestedAt!)}`, value: then },
    { label: 'Worth now', value: today },
  ]

  return (
    <>
      <View style={styles.centered}>
        <LockDial color={theme.progress} count={36} rInner={80} rOuter={94} size={196} strokeWidth={3}>
          <Icon color={theme.progress} name="check" size={30} />
          <Text style={[styles.strong, { color: theme.progress }]}>Wait is over</Text>
        </LockDial>
        <Text accessibilityRole="header" style={[styles.headline, { color: theme.ink }]}>
          Still want it?
        </Text>
        <Text style={[styles.body, styles.center, { color: theme.ink2 }]}>
          Your {formatWait(jar.delaySeconds)} is up. {amount} can go back to your wallet now, or stay in {jar.name}.
        </Text>
      </View>

      <View style={[styles.table, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        {rows.map((row) => (
          <View key={row.label} style={styles.tableRow}>
            <Text style={[styles.small, styles.grow, { color: theme.ink2 }]}>{row.label}</Text>
            <Text style={[styles.strong, { color: theme.ink }]}>
              {row.value === null ? '₺–' : formatTry(row.value)}
            </Text>
          </View>
        ))}
      </View>

      <ActionButton controller={controller} label="Keep saving" onPress={controller.cancel} />
      {controller.needsWallet ? null : (
        <ActionButton
          controller={controller}
          label={`Withdraw ${amount}`}
          onPress={controller.withdraw}
          variant="secondary"
        />
      )}
      <Text style={[styles.small, styles.center, { color: theme.muted }]}>
        Keeping it cancels this request. A new one waits the full {formatDuration(jar.delaySeconds)}.
      </Text>
    </>
  )
}

function ExplorerLink({ color, signature }: { color: string; signature: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => void openExplorerTx(signature)} style={styles.link}>
      <Text style={[styles.strong, { color }]}>View on Solana Explorer</Text>
      <Icon color={color} name="external" size={14} />
    </Pressable>
  )
}

function Withdrawn({
  amount,
  jar,
  onDone,
  signature,
}: {
  amount: bigint
  jar: JarDetail
  onDone: () => void
  signature: string
}) {
  const theme = useTheme()
  return (
    <>
      <View accessibilityLiveRegion="polite" style={styles.centered}>
        <Icon color={theme.progress} name="check" size={40} />
        <Text style={[styles.headline, { color: theme.ink }]}>{getTokens(jar, amount)} is back in your wallet</Text>
        <ExplorerLink color={theme.ink} signature={signature} />
      </View>
      <Button label="Done" onPress={onDone} />
    </>
  )
}

const styles = StyleSheet.create({
  reminder: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  amount: {
    flexShrink: 1,
    fontFamily: fonts.display,
    fontSize: 52,
    fontVariant: ['tabular-nums'],
    minWidth: 48,
    padding: 0,
    textAlign: 'right',
  },
  amountRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  body: {
    fontFamily: fonts.ui,
    fontSize: 15,
    lineHeight: 22,
  },
  center: {
    textAlign: 'center',
  },
  centered: {
    alignItems: 'center',
    gap: 8,
  },
  content: {
    flexGrow: 1,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  dialShort: {
    fontFamily: fonts.display,
    fontSize: 20,
  },
  footer: {
    marginTop: 'auto',
  },
  ghost: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  grow: {
    flex: 1,
    gap: 2,
  },
  headline: {
    fontFamily: fonts.display,
    fontSize: 38,
    lineHeight: 44,
    textAlign: 'center',
  },
  link: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
  },
  loading: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  locked: {
    alignItems: 'center',
    borderRadius: radius.field,
    borderStyle: 'dashed',
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 16,
  },
  preview: {
    alignItems: 'center',
    borderRadius: radius.card,
    flexDirection: 'row',
    gap: 14,
    padding: 14,
  },
  screen: {
    flex: 1,
  },
  share: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  shares: {
    flexDirection: 'row',
    gap: 8,
  },
  small: {
    fontFamily: fonts.ui,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  strong: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  summary: {
    alignItems: 'center',
    borderRadius: radius.card,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    padding: 14,
  },
  table: {
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  tableRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    minHeight: 40,
  },
  timer: {
    fontFamily: fonts.monoMedium,
    fontSize: 28,
    fontVariant: ['tabular-nums'],
    lineHeight: 36,
  },
  unit: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 18,
    paddingTop: 12,
  },
})
