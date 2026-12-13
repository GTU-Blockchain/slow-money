import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Button } from '@/src/components/ui/Button'
import { EnvironmentPill } from '@/src/components/ui/EnvironmentPill'
import { Icon, type IconName } from '@/src/components/ui/Icon'
import { LockDial } from '@/src/components/ui/LockDial'
import { appRuntimeConfig } from '@/src/config'
import { fonts, radius, useTheme } from '@/src/theme'
import { describeWalletError } from '@/src/utils/errors'

export type MockPreview = 'jars' | 'empty'

const POINTS: readonly { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'lock',
    title: "A wait you can't shorten",
    body: "Pick 24 hours, 3 days or 7 days. It's fixed on-chain.",
  },
  {
    icon: 'shield',
    title: 'Your assets, your keys',
    body: 'Save in USDC, XAUt0 or PAXG. Only your wallet can withdraw.',
  },
  {
    icon: 'info',
    title: 'Goals in Turkish lira',
    body: 'Progress shown in ₺ with live CoinGecko prices.',
  },
]

/** Welcome screen shown while no wallet is connected: design/v4/screens/Onboarding.dc.html. */
export function OnboardingScreen({ onPreview }: { onPreview: (preview: MockPreview) => void }) {
  const theme = useTheme()
  const { connect } = useSeekerWallet()
  const [isConnecting, setIsConnecting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleConnect() {
    setErrorMessage(null)
    setIsConnecting(true)
    try {
      await connect()
    } catch (error) {
      setErrorMessage(describeWalletError(error))
    } finally {
      setIsConnecting(false)
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <Text maxFontSizeMultiplier={1.2} style={[styles.wordmark, { color: theme.ink }]}>
            Slow Money
          </Text>
          <EnvironmentPill />
        </View>

        <View style={styles.dial}>
          <LockDial color={theme.dim} count={24} rInner={72} rOuter={84} size={176}>
            <Icon color={theme.ink2} name="lock" size={26} />
            <Text maxFontSizeMultiplier={1.1} style={[styles.dialValue, { color: theme.ink }]}>
              3 days
            </Text>
            <Text maxFontSizeMultiplier={1.1} style={[styles.caption, { color: theme.muted }]}>
              until it comes back
            </Text>
          </LockDial>
        </View>

        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.ink }]}>
            {'Move a slice\nout of reach.'}
          </Text>
          <Text style={[styles.lead, { color: theme.ink2 }]}>
            Lock part of your crypto into a savings jar. Getting it back takes a wait you choose today.
          </Text>
        </View>

        <View style={styles.points}>
          {POINTS.map((point) => (
            <View key={point.title} style={styles.point}>
              <View style={styles.pointIcon}>
                <Icon color={theme.ink2} name={point.icon} size={20} />
              </View>
              <View style={styles.pointText}>
                <Text style={[styles.pointTitle, { color: theme.ink }]}>{point.title}</Text>
                <Text style={[styles.pointBody, { color: theme.muted }]}>{point.body}</Text>
              </View>
            </View>
          ))}
        </View>

        {appRuntimeConfig.useMocks ? (
          <View style={styles.previews}>
            <PreviewLink label="Preview sample jars" onPress={() => onPreview('jars')} />
            <PreviewLink label="Preview empty home" onPress={() => onPreview('empty')} />
          </View>
        ) : null}
      </ScrollView>
      <View style={styles.bottom}>
        {errorMessage ? (
          <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: theme.surface2 }]}>
            <Text style={[styles.pointTitle, { color: theme.ink }]}>{"Couldn't connect your wallet"}</Text>
            <Text style={[styles.pointBody, { color: theme.ink2 }]}>{errorMessage}</Text>
          </View>
        ) : null}
        <Button
          disabled={isConnecting}
          label={isConnecting ? 'Waiting for your wallet…' : 'Connect wallet'}
          onPress={handleConnect}
        />
        <Text style={[styles.caption, { color: theme.muted }]}>Mobile Wallet Adapter · Not financial advice</Text>
      </View>
    </SafeAreaView>
  )
}

/** Mock builds only: opens the home screen without a wallet. */
function PreviewLink({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.previewLink}>
      <Text style={[styles.previewText, { color: theme.ink2 }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  bottom: {
    gap: 10,
    paddingBottom: 16,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  caption: {
    fontFamily: fonts.ui,
    fontSize: 12,
    textAlign: 'center',
  },
  content: {
    flexGrow: 1,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  dial: {
    alignItems: 'center',
    paddingTop: 8,
  },
  dialValue: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 40,
    marginTop: 6,
  },
  intro: {
    gap: 10,
  },
  lead: {
    fontFamily: fonts.ui,
    fontSize: 16,
    lineHeight: 24,
  },
  notice: {
    borderRadius: radius.field,
    gap: 2,
    padding: 16,
  },
  point: {
    flexDirection: 'row',
    gap: 14,
  },
  pointBody: {
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 20,
  },
  pointIcon: {
    paddingTop: 2,
  },
  pointText: {
    flex: 1,
    gap: 2,
  },
  pointTitle: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 15,
  },
  points: {
    gap: 14,
  },
  previewLink: {
    justifyContent: 'center',
    minHeight: 44,
  },
  previewText: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
  previews: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
  },
  screen: {
    flex: 1,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 36,
    letterSpacing: -0.5,
    lineHeight: 42,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  wordmark: {
    fontFamily: fonts.display,
    fontSize: 20,
    letterSpacing: -0.2,
  },
})
