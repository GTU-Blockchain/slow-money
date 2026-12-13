import { isAddress } from '@solana/kit'
import { useRouter } from 'expo-router'
import React, { useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Button } from '@/src/components/ui/Button'
import { Notice } from '@/src/components/ui/Notice'
import { ScreenHeader } from '@/src/components/ui/ScreenHeader'
import { appRuntimeConfig } from '@/src/config'
import { fonts, radius, useTheme } from '@/src/theme'
import { ellipsify } from '@/src/utils/ellipsify'
import { formatTry } from '@/src/utils/format'
import { useXRay } from '@/src/wallet/useXRay'
import type { XRay, XRayBucketKey } from '@/src/wallet/xray'

const BUCKETS: Record<XRayBucketKey, { color: 'progress' | 'ink2' | 'waiting'; hint: string; label: string }> = {
  stable: { color: 'progress', label: 'Stable and gold', hint: 'USDC, XAUt0, PAXG and similar' },
  major: { color: 'ink2', label: 'SOL and large caps', hint: 'SOL, JUP and similar' },
  speculative: { color: 'waiting', label: 'Speculative', hint: 'Memecoins and everything else' },
}

/** Read-only look at a mainnet wallet: design/v4/screens/XRay.dc.html. */
export function XRayScreen() {
  const router = useRouter()
  const theme = useTheme()
  const { account } = useSeekerWallet()
  const { useMocks } = appRuntimeConfig
  const [other, setOther] = useState<string | null>(null)
  const address = other ?? (account ? String(account.address) : useMocks ? 'sample' : null)
  const state = useXRay(address)

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          right={
            <Text style={[styles.pill, { borderColor: theme.line2, color: theme.ink2 }]}>Mainnet · read-only</Text>
          }
          title="Wallet X-Ray"
        />
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[styles.headline, { color: theme.ink }]}>
            {other ? 'What this wallet holds' : 'What your wallet holds'}
          </Text>
          <Text style={[styles.body, { color: theme.muted }]}>
            {address === null || useMocks
              ? 'Enter any Solana address. Nothing is moved.'
              : `Read from ${ellipsify(address)} on mainnet. Nothing is moved.`}
          </Text>
        </View>

        {useMocks ? <Notice body="Mock build: these are not real holdings." title="Sample data" /> : null}
        {state?.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel="Reading the wallet" color={theme.muted} />
        ) : null}
        {state?.status === 'error' ? (
          <Notice body={state.message} title="Couldn't read this wallet">
            <Button label="Try again" onPress={state.retry} variant="secondary" />
          </Notice>
        ) : null}
        {state?.status === 'empty' ? (
          <Notice body="It holds no tokens CoinGecko can price on mainnet." title="Nothing with a price here" />
        ) : null}
        {state?.status === 'ready' ? <Breakdown lirasPerUsd={state.lirasPerUsd} xray={state.xray} /> : null}

        <Lookup onRead={setOther} />

        <View style={styles.footer}>
          <AttributionFooter label="Data by CoinGecko Onchain" />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

function Breakdown({ lirasPerUsd, xray }: { lirasPerUsd: number; xray: XRay }) {
  const router = useRouter()
  const theme = useTheme()
  const speculative = xray.buckets.find((bucket) => bucket.key === 'speculative')!
  const tenth = Math.round((speculative.usd * lirasPerUsd) / 10)

  return (
    <>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>
        <View style={styles.totalRow}>
          <Text style={[styles.label, { color: theme.muted }]}>Total</Text>
          <Text style={[styles.total, { color: theme.ink }]}>{formatTry(xray.totalUsd * lirasPerUsd)}</Text>
        </View>
        <View style={styles.bar}>
          {xray.buckets.map(({ key, pct }) =>
            pct > 0 ? <View key={key} style={{ backgroundColor: theme[BUCKETS[key].color], flex: pct }} /> : null,
          )}
        </View>
        {xray.buckets.map(({ key, pct, usd }, index) => (
          <View key={key} style={[styles.row, index > 0 && { borderTopColor: theme.line, borderTopWidth: 1 }]}>
            <View style={[styles.swatch, { backgroundColor: theme[BUCKETS[key].color] }]} />
            <View style={styles.grow}>
              <Text style={[styles.rowTitle, { color: theme.ink }]}>{BUCKETS[key].label}</Text>
              <Text style={[styles.hint, { color: theme.muted }]}>{BUCKETS[key].hint}</Text>
            </View>
            <View style={styles.values}>
              <Text style={[styles.rowValue, { color: theme.ink }]}>{pct}%</Text>
              <Text style={[styles.hint, { color: theme.muted }]}>{formatTry(usd * lirasPerUsd)}</Text>
            </View>
          </View>
        ))}
        {xray.unpricedCount > 0 ? (
          <Text style={[styles.hint, { color: theme.muted }]}>
            {xray.unpricedCount === 1
              ? '1 token has no price and isn’t counted.'
              : `${xray.unpricedCount} tokens have no price and aren’t counted.`}
          </Text>
        ) : null}
      </View>

      {tenth > 0 ? (
        <>
          <View style={[styles.prompt, { backgroundColor: theme.surface2 }]}>
            <Text style={[styles.rowValue, { color: theme.ink }]}>Set aside 10% of the speculative part?</Text>
            <Text style={[styles.body, { color: theme.ink2 }]}>
              That&apos;s about {formatTry(tenth)}. You pick the asset and the wait on the next screen.
            </Text>
          </View>
          <Button
            label={`Start a jar with a ${formatTry(tenth)} goal`}
            onPress={() => router.push({ pathname: '/jars/create', params: { goal: String(tenth) } })}
          />
        </>
      ) : null}
    </>
  )
}

function Lookup({ onRead }: { onRead: (address: string) => void }) {
  const theme = useTheme()
  const [text, setText] = useState('')
  const [isInvalid, setIsInvalid] = useState(false)

  function read() {
    const address = text.trim()
    if (!isAddress(address)) return setIsInvalid(true)
    onRead(address)
  }

  return (
    <View style={styles.lookup}>
      <Text style={[styles.label, { color: theme.muted }]}>Check another address</Text>
      <TextInput
        accessibilityLabel="Wallet address"
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={(value) => {
          setText(value)
          setIsInvalid(false)
        }}
        onSubmitEditing={read}
        placeholder="Solana address"
        placeholderTextColor={theme.muted}
        selectionColor={theme.progress}
        style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.line2, color: theme.ink }]}
        value={text}
      />
      {isInvalid ? <Text style={[styles.body, { color: theme.waiting }]}>That isn&apos;t a Solana address</Text> : null}
      <Button label="Read this address" onPress={read} variant="secondary" />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    borderRadius: 7,
    flexDirection: 'row',
    gap: 3,
    height: 14,
    marginBottom: 8,
    marginTop: 12,
    overflow: 'hidden',
  },
  body: {
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    padding: 16,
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
  grow: {
    flex: 1,
  },
  headline: {
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 36,
  },
  hint: {
    fontFamily: fonts.ui,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  input: {
    borderRadius: radius.field,
    borderWidth: 1,
    fontFamily: fonts.mono,
    fontSize: 14,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  intro: {
    gap: 8,
  },
  label: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  lookup: {
    gap: 8,
  },
  pill: {
    borderRadius: radius.pill,
    borderWidth: 1,
    fontFamily: fonts.uiSemiBold,
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  prompt: {
    borderRadius: radius.field,
    gap: 4,
    padding: 16,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 11,
  },
  rowTitle: {
    fontFamily: fonts.ui,
    fontSize: 15,
  },
  rowValue: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  screen: {
    flex: 1,
  },
  swatch: {
    borderRadius: 3,
    height: 10,
    width: 10,
  },
  total: {
    fontFamily: fonts.display,
    fontSize: 24,
    fontVariant: ['tabular-nums'],
  },
  totalRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  values: {
    alignItems: 'flex-end',
  },
})
