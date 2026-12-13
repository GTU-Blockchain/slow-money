import Clipboard from '@react-native-clipboard/clipboard'
import { useRouter } from 'expo-router'
import React, { type ReactNode, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Button } from '@/src/components/ui/Button'
import { EnvironmentPill } from '@/src/components/ui/EnvironmentPill'
import { Icon } from '@/src/components/ui/Icon'
import { Notice } from '@/src/components/ui/Notice'
import { ScreenHeader } from '@/src/components/ui/ScreenHeader'
import { appRuntimeConfig, type SupportedAssetSymbol } from '@/src/config'
import { fonts, radius, useTheme } from '@/src/theme'
import { ellipsify } from '@/src/utils/ellipsify'
import { formatTokenAmount } from '@/src/utils/format'
import { useWalletBalances } from '@/src/wallet/useWalletBalances'
import { describeWalletError } from '@/src/utils/errors'

const NETWORK_LABELS = {
  devnet: 'Solana devnet',
  localnet: 'Local validator',
  'mainnet-beta': 'Solana mainnet',
} as const
const COPIED_MS = 2_000

/** Wallet screen: design/v4/screens/Wallet.dc.html. */
export function WalletScreen() {
  const router = useRouter()
  const theme = useTheme()
  const { account, connect, disconnect } = useSeekerWallet()
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<{ title: string; body: string } | null>(null)
  const { cluster, demoMode, programId } = appRuntimeConfig

  function goBack() {
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }

  async function run(action: () => Promise<unknown>, title: string): Promise<boolean> {
    setError(null)
    setIsBusy(true)
    try {
      await action()
      return true
    } catch (cause) {
      setError({ title, body: describeWalletError(cause) })
      return false
    } finally {
      setIsBusy(false)
    }
  }

  async function handleDisconnect() {
    if (await run(disconnect, "Couldn't disconnect your wallet")) goBack()
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader onBack={goBack} right={<EnvironmentPill />} title="Wallet" />

        {account ? (
          <ConnectedCard address={String(account.address)} />
        ) : (
          <Card>
            <Text style={[styles.status, { color: theme.muted }]}>Not connected</Text>
            <Text style={[styles.body, { color: theme.ink2 }]}>
              Connect a wallet to create jars, deposit and withdraw.
            </Text>
          </Card>
        )}

        <Card>
          <Row label="Network" value={NETWORK_LABELS[cluster]} />
          {demoMode ? <Row color={theme.waiting} divided label="Demo mode" value="On · waits in minutes" /> : null}
          <Row divided label="Program" mono value={programId ? ellipsify(programId) : 'Not configured'} />
        </Card>

        {account ? <BalancesCard /> : null}

        <Pressable accessibilityRole="link" onPress={() => router.push('/xray')}>
          <Card>
            <View style={styles.row}>
              <Text style={[styles.rowText, { color: theme.ink }]}>Wallet X-Ray</Text>
              <Text style={[styles.rowText, { color: theme.muted }]}>mainnet, read-only</Text>
            </View>
          </Card>
        </Pressable>

        <View style={styles.bottom}>
          {error ? <Notice body={error.body} title={error.title} /> : null}
          {account ? (
            <Pressable
              accessibilityRole="button"
              disabled={isBusy}
              onPress={handleDisconnect}
              style={[styles.disconnect, isBusy && styles.busy]}
            >
              <Text style={[styles.disconnectText, { color: theme.waiting }]}>Disconnect wallet</Text>
            </Pressable>
          ) : (
            <Button
              disabled={isBusy}
              label={isBusy ? 'Waiting for your wallet…' : 'Connect wallet'}
              onPress={() => void run(connect, "Couldn't connect your wallet")}
            />
          )}
          <AttributionFooter />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

function ConnectedCard({ address }: { address: string }) {
  const theme = useTheme()
  const [isCopied, setIsCopied] = useState(false)

  useEffect(() => {
    if (!isCopied) return
    const timer = setTimeout(() => setIsCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [isCopied])

  return (
    <Card>
      <View style={styles.statusRow}>
        <View style={[styles.dot, { backgroundColor: theme.progress }]} />
        <Text accessibilityLiveRegion="polite" style={[styles.status, { color: theme.progress }]}>
          {isCopied ? 'Address copied' : 'Connected'}
        </Text>
      </View>
      <View style={styles.addressRow}>
        <Text accessibilityLabel={address} style={[styles.address, { color: theme.ink }]}>
          {ellipsify(address)}
        </Text>
        <Pressable
          accessibilityLabel="Copy address"
          accessibilityRole="button"
          onPress={() => {
            Clipboard.setString(address)
            setIsCopied(true)
          }}
          style={[styles.copy, { borderColor: theme.line2 }]}
        >
          <Icon color={isCopied ? theme.progress : theme.ink2} name={isCopied ? 'check' : 'copy'} size={18} />
        </Pressable>
      </View>
      <Text style={[styles.body, { color: theme.muted }]}>
        Only this wallet can deposit, request or withdraw from your jars.
      </Text>
    </Card>
  )
}

function BalancesCard() {
  const theme = useTheme()
  const { hasError, isLoading, refetch, sol, tokens } = useWalletBalances()
  const unknown = isLoading ? '…' : '–'

  return (
    <Card>
      <Text accessibilityRole="header" style={[styles.status, styles.cardTitle, { color: theme.muted }]}>
        In wallet{appRuntimeConfig.cluster === 'devnet' ? ' · devnet test tokens' : ''}
      </Text>
      {tokens.map(({ amount, asset }) => (
        <Row
          asset={asset}
          divided
          key={asset}
          label={asset}
          value={amount === null ? unknown : formatTokenAmount(amount, asset === 'USDC' ? 2 : 4)}
        />
      ))}
      <Row divided label="SOL for fees" value={sol === null ? unknown : formatTokenAmount(sol, 4)} />
      {hasError ? (
        <View style={styles.retry}>
          <Text style={[styles.body, { color: theme.ink2 }]}>{"Some balances couldn't be loaded."}</Text>
          <Button label="Try again" onPress={refetch} variant="secondary" />
        </View>
      ) : null}
    </Card>
  )
}

function Card({ children }: { children: ReactNode }) {
  const theme = useTheme()
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.line }]}>{children}</View>
}

interface RowProps {
  asset?: SupportedAssetSymbol
  color?: string
  divided?: boolean
  label: string
  mono?: boolean
  value: string
}

function Row({ asset, color, divided = false, label, mono = false, value }: RowProps) {
  const theme = useTheme()
  return (
    <View style={[styles.row, divided && { borderTopColor: theme.line, borderTopWidth: 1 }]}>
      <View style={styles.rowLabel}>
        {asset ? <View style={[styles.assetDot, { backgroundColor: theme.asset[asset] }]} /> : null}
        <Text style={[styles.rowText, { color: theme.ink2 }]}>{label}</Text>
      </View>
      <Text style={[styles.rowText, mono && styles.mono, { color: color ?? theme.ink }]}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  address: {
    fontFamily: fonts.mono,
    fontSize: 22,
  },
  addressRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  assetDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  body: {
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 20,
  },
  bottom: {
    gap: 12,
    marginTop: 'auto',
  },
  busy: {
    opacity: 0.5,
  },
  card: {
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  cardTitle: {
    paddingBottom: 6,
  },
  content: {
    flexGrow: 1,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  copy: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  disconnect: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  disconnectText: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
  dot: {
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  mono: {
    fontFamily: fonts.mono,
  },
  retry: {
    gap: 8,
    paddingTop: 4,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 38,
  },
  rowLabel: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  rowText: {
    fontFamily: fonts.ui,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  screen: {
    flex: 1,
  },
  status: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  statusRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    paddingTop: 4,
  },
})
