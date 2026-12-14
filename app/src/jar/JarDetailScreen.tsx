import { useLocalSearchParams, useRouter } from 'expo-router'
import React, { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Button } from '@/src/components/ui/Button'
import { EnvironmentPill } from '@/src/components/ui/EnvironmentPill'
import { Icon } from '@/src/components/ui/Icon'
import { Notice } from '@/src/components/ui/Notice'
import { ProgressRing } from '@/src/components/ui/ProgressRing'
import { ScreenHeader } from '@/src/components/ui/ScreenHeader'
import { DcaVsPanicCard } from '@/src/jar/DcaVsPanicCard'
import { DepositSheet } from '@/src/jar/DepositSheet'
import { PriceCard } from '@/src/jar/PriceCard'
import { DCA_LOOKBACK_DAYS, useDcaVsPanic } from '@/src/jar/useDcaVsPanic'
import { useDeposit } from '@/src/jar/useDeposit'
import { useJarActivity } from '@/src/jar/useJarActivity'
import { type JarDetail, useJarDetail } from '@/src/jar/useJarDetail'
import { useAssetPriceTry } from '@/src/services/useAssetPriceTry'
import { formatRawAmount } from '@/src/solana/slowMoneyProgram'
import { fonts, radius, useTheme } from '@/src/theme'
import { openExplorerTx } from '@/src/utils/explorer'
import { formatDay, formatTokenAmount, formatTry, formatWait, getProgressPct } from '@/src/utils/format'
import { useWithdrawReminder } from '@/src/notifications/useWithdrawReminder'
import { WeeklyReminderToggle } from '@/src/notifications/WeeklyReminderToggle'
import { appRuntimeConfig } from '@/src/config'

/** Jar detail and deposit: design/v4/screens/JarDetail.dc.html, Deposit.dc.html and DepositDone.dc.html. */
export function JarDetailScreen() {
  const { id, tx } = useLocalSearchParams<{ id: string; tx?: string }>()
  const router = useRouter()
  const theme = useTheme()
  const state = useJarDetail(id, { awaitCreation: Boolean(tx) })

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      {/* The deposit sheet renders inside this scroll view, so without "handled" the first tap
          on any sheet button only closes the keyboard. */}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          right={<EnvironmentPill />}
          title={state.status === 'ready' ? state.jar.name : 'Jar'}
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
        {state.status === 'ready' ? <JarBody createdTx={tx || null} jar={state.jar} /> : null}
        <View style={styles.footer}>
          <AttributionFooter />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

function JarBody({ createdTx, jar }: { createdTx: string | null; jar: JarDetail }) {
  const router = useRouter()
  const theme = useTheme()
  const { isLoading: isPriceLoading, price } = useAssetPriceTry(jar.asset)
  const dca = useDcaVsPanic(jar.asset, jar.goalTry)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const [isResultSeen, setIsResultSeen] = useState(false)
  const deposit = useDeposit(jar, { isOpen: isSheetOpen })
  // Also here, so a reminder follows a request or cancel made from another device.
  useWithdrawReminder(jar)
  const { account } = useSeekerWallet()
  const { activity, hasFailed: hasActivityFailed } = useJarActivity(jar.id)
  const isOtherWallet = Boolean(account && jar.owner && jar.owner !== account.address)
  const isOwnJar = Boolean(account && jar.owner && jar.owner === account.address)

  const decimalsShown = jar.asset === 'USDC' ? 2 : 4
  const showTokens = (raw: bigint) =>
    `${formatTokenAmount(formatRawAmount(raw, jar.decimals), decimalsShown)} ${jar.assetLabel}`
  const value = price === null ? null : Number(formatRawAmount(jar.balanceRaw, jar.decimals)) * price
  const pct = value === null || jar.goalTry === null ? null : getProgressPct(value, jar.goalTry)
  const isPending = jar.withdrawRequestedAt !== null
  const wait = formatWait(jar.delaySeconds)

  function closeSheet() {
    setIsResultSeen(deposit.receipt !== null || deposit.error !== null)
    setIsSheetOpen(false)
  }

  // Clears only a result the user has already seen: one that arrives while the sheet is closed is shown on reopening.
  function openSheet() {
    if (isResultSeen) deposit.reset()
    setIsResultSeen(false)
    setIsSheetOpen(true)
  }

  return (
    <>
      <View style={styles.summary}>
        <ProgressRing pct={pct} pending={isPending} size={116} strokeWidth={6} />
        <View style={styles.summaryText}>
          <Text style={[styles.label, { color: theme.muted }]}>Current value</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.value, { color: theme.ink }]}>
            {value === null ? (isPriceLoading ? '₺…' : '₺–') : formatTry(value)}
          </Text>
          <Text style={[styles.balance, { color: theme.ink2 }]}>{showTokens(jar.balanceRaw)}</Text>
          <Text style={[styles.goal, { color: theme.muted }]}>{getGoalLabel(jar.goalTry, value)}</Text>
        </View>
      </View>

      {createdTx && jar.balanceRaw === 0n && activity.length === 0 ? (
        <Notice body="Your jar is on-chain and ready for its first deposit." title="Jar created">
          <Pressable accessibilityRole="link" onPress={() => void openExplorerTx(createdTx)} style={styles.link}>
            <Text style={[styles.linkText, { color: theme.ink }]}>View on Solana Explorer</Text>
            <Icon color={theme.ink} name="external" size={14} />
          </Pressable>
        </Notice>
      ) : null}

      <View style={[styles.wait, { backgroundColor: theme.surface2 }]}>
        <Icon color={theme.ink2} name="lock" size={16} />
        <Text style={[styles.waitText, { color: theme.ink2 }]}>{wait}, fixed when you made this jar</Text>
      </View>

      {jar.asset ? <PriceCard asset={jar.asset} price={price} /> : null}

      {dca.result ? <DcaVsPanicCard assetLabel={jar.assetLabel} days={DCA_LOOKBACK_DAYS} result={dca.result} /> : null}

      {isOtherWallet ? (
        <Notice
          body="Connect the wallet that made this jar to deposit or withdraw."
          title="Another wallet owns this jar"
        />
      ) : (
        <View style={styles.actions}>
          <Button icon="plus" label="Deposit" onPress={openSheet} />
          <Button
            label={isPending ? 'See your withdrawal' : 'Request withdrawal'}
            onPress={() => router.push({ pathname: '/jars/[id]/withdraw', params: { id: jar.id } })}
            variant="secondary"
          />
        </View>
      )}

      {isOwnJar && !appRuntimeConfig.useMocks ? <WeeklyReminderToggle jarId={jar.id} jarName={jar.name} /> : null}

      <View>
        <Text accessibilityRole="header" style={[styles.label, { color: theme.muted }]}>
          Activity
        </Text>
        {jar.withdrawRequestedAt !== null ? (
          <View style={[styles.activity, { borderBottomColor: theme.line, borderBottomWidth: 1 }]}>
            <Text style={[styles.activityText, { color: theme.ink2 }]}>
              Withdrawal requested · {formatDay(jar.withdrawRequestedAt)}
            </Text>
            <Text style={[styles.activityText, { color: theme.waiting }]}>{showTokens(jar.pendingRaw)}</Text>
          </View>
        ) : null}
        {activity.map((entry) => (
          <Pressable
            accessibilityHint="Opens Solana Explorer"
            accessibilityRole="link"
            key={entry.signature}
            onPress={() => void openExplorerTx(entry.signature)}
            style={[styles.activity, styles.activityLink, { borderBottomColor: theme.line }]}
          >
            <Text style={[styles.activityText, { color: theme.ink2 }]}>
              {entry.kind === 'deposit' ? 'Deposit' : 'Withdrawal'} · {formatDay(entry.at)}
            </Text>
            <Text style={[styles.activityText, { color: theme.ink }]}>
              {entry.kind === 'deposit' ? '+' : '−'}
              {showTokens(entry.amountRaw)}
            </Text>
          </Pressable>
        ))}
        {hasActivityFailed ? (
          <Text style={[styles.activityText, { color: theme.muted }]}>Past transactions couldn&apos;t be loaded.</Text>
        ) : null}
        <View style={styles.activity}>
          <Text style={[styles.activityText, { color: theme.ink2 }]}>Jar created · {formatDay(jar.createdAt)}</Text>
          <Text style={[styles.activityText, { color: theme.muted }]}>{wait} fixed</Text>
        </View>
      </View>

      <DepositSheet deposit={deposit} jar={jar} onClose={closeSheet} price={price} visible={isSheetOpen} />
    </>
  )
}

function getGoalLabel(goalTry: number | null, value: number | null): string {
  if (goalTry === null) return 'No goal set'
  const goal = `Goal ${formatTry(goalTry)}`
  if (value === null) return goal
  return value >= goalTry ? `${goal} · reached` : `${goal} · ${formatTry(Math.ceil(goalTry - value))} to go`
}

const styles = StyleSheet.create({
  actions: {
    gap: 10,
  },
  activity: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    paddingVertical: 9,
  },
  activityLink: {
    borderBottomWidth: 1,
    minHeight: 44,
  },
  activityText: {
    flexShrink: 1,
    fontFamily: fonts.ui,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  balance: {
    fontFamily: fonts.mono,
    fontSize: 13,
  },
  content: {
    flexGrow: 1,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  footer: {
    marginTop: 'auto',
  },
  goal: {
    fontFamily: fonts.ui,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  link: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
  },
  linkText: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 14,
  },
  loading: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  screen: {
    flex: 1,
  },
  summary: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 20,
    paddingTop: 4,
  },
  summaryText: {
    flex: 1,
    gap: 4,
  },
  value: {
    fontFamily: fonts.display,
    fontSize: 40,
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
    lineHeight: 46,
  },
  wait: {
    alignItems: 'center',
    borderRadius: radius.field,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  waitText: {
    flex: 1,
    fontFamily: fonts.ui,
    fontSize: 14,
  },
})
