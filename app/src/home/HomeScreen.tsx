import { useRouter } from 'expo-router'
import React from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { AttributionFooter } from '@/src/components/ui/AttributionFooter'
import { Button } from '@/src/components/ui/Button'
import { EnvironmentPill } from '@/src/components/ui/EnvironmentPill'
import { Icon } from '@/src/components/ui/Icon'
import { HomeEmptyCard } from '@/src/home/HomeEmptyCard'
import { JarCard } from '@/src/home/JarCard'
import { type HomeJar, type HomeJarsState, useHomeJars } from '@/src/home/useHomeJars'
import { fonts, radius, useTheme } from '@/src/theme'
import { formatTry } from '@/src/utils/format'
import { useNow } from '@/src/utils/useNow'

const CLOCK_INTERVAL_MS = 5_000

function getTotalCaption(state: Extract<HomeJarsState, { status: 'ready' }>): string {
  const count = state.jars.length
  if (count === 0) return 'No jars yet'
  const jarsLabel = `${count} ${count === 1 ? 'jar' : 'jars'}`
  return state.addedThisMonthTry ? `${jarsLabel} · ${formatTry(state.addedThisMonthTry)} added this month` : jarsLabel
}

/** Sum of the jars that have a lira value. Unknown rather than too small while a known asset has no price. */
function getTotal(jars: readonly HomeJar[]): number | null {
  const priced = jars.filter((jar) => jar.currentValueTry !== null)
  const isMissingPrice = jars.some((jar) => jar.asset !== null && jar.currentValueTry === null)
  if (isMissingPrice || (jars.length > 0 && priced.length === 0)) return null
  return priced.reduce((sum, jar) => sum + jar.currentValueTry!, 0)
}

/** Home screen: design/v4/screens/Main.dc.html and HomeEmpty.dc.html. */
export function HomeScreen({ mockEmpty = false }: { mockEmpty?: boolean }) {
  const router = useRouter()
  const theme = useTheme()
  const state = useHomeJars({ mockEmpty })
  const jars = state.status === 'ready' ? state.jars : []
  const now = useNow(
    jars.some((jar) => jar.unlocksAt !== null),
    CLOCK_INTERVAL_MS,
  )
  const isEmpty = state.status === 'ready' && jars.length === 0
  const total = getTotal(jars)

  function openJar(jar: HomeJar) {
    router.push({
      pathname: jar.unlocksAt === null ? '/jars/[id]' : '/jars/[id]/withdraw',
      params: { id: jar.id },
    })
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <Text maxFontSizeMultiplier={1.2} style={[styles.wordmark, { color: theme.ink }]}>
            Slow Money
          </Text>
          <View style={styles.topBarActions}>
            <EnvironmentPill />
            <Pressable
              accessibilityLabel="Wallet"
              accessibilityRole="button"
              onPress={() => router.push('/wallet')}
              style={[styles.walletButton, { backgroundColor: theme.surface2 }]}
            >
              <Icon color={theme.ink2} name="wallet" size={18} />
            </Pressable>
          </View>
        </View>

        {state.status === 'loading' ? (
          <View style={styles.loading}>
            <ActivityIndicator accessibilityLabel="Loading your jars" color={theme.muted} />
          </View>
        ) : null}

        {state.status === 'error' ? (
          <View style={[styles.notice, { backgroundColor: theme.surface2 }]}>
            <Text style={[styles.noticeTitle, { color: theme.ink }]}>{"Couldn't show your jars"}</Text>
            <Text style={[styles.noticeBody, { color: theme.ink2 }]}>{state.message}</Text>
            {state.retry ? <Button label="Try again" onPress={state.retry} variant="secondary" /> : null}
          </View>
        ) : null}

        {state.status === 'ready' ? (
          <View style={styles.total}>
            <Text style={[styles.totalLabel, { color: theme.muted }]}>Total saved</Text>
            <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.totalValue, { color: theme.ink }]}>
              {total === null ? '₺–' : formatTry(total)}
            </Text>
            <Text style={[styles.totalCaption, { color: theme.muted }]}>{getTotalCaption(state)}</Text>
          </View>
        ) : null}

        {isEmpty ? <HomeEmptyCard /> : null}

        {jars.length > 0 ? (
          <>
            <View style={styles.sectionHeader}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.ink }]}>
                Your jars
              </Text>
              <Text style={[styles.sectionHint, { color: theme.muted }]}>Goals in ₺</Text>
            </View>
            <View style={styles.list}>
              {jars.map((jar) => (
                <JarCard jar={jar} key={jar.id} now={now} onPress={() => openJar(jar)} />
              ))}
            </View>
          </>
        ) : null}

        <View style={styles.bottom}>
          <Button
            icon={isEmpty ? undefined : 'plus'}
            label={isEmpty ? 'Create your first jar' : 'New jar'}
            onPress={() => router.push('/jars/create')}
          />
          <AttributionFooter />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  bottom: {
    gap: 16,
    marginTop: 'auto',
  },
  content: {
    flexGrow: 1,
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  list: {
    gap: 10,
  },
  loading: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  notice: {
    borderRadius: radius.field,
    gap: 8,
    padding: 16,
  },
  noticeBody: {
    fontFamily: fonts.ui,
    fontSize: 14,
    lineHeight: 20,
  },
  noticeTitle: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 16,
  },
  screen: {
    flex: 1,
  },
  sectionHeader: {
    alignItems: 'baseline',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  sectionHint: {
    fontFamily: fonts.ui,
    fontSize: 13,
  },
  sectionTitle: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 18,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  topBarActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  total: {
    paddingBottom: 4,
    paddingTop: 8,
  },
  totalCaption: {
    fontFamily: fonts.ui,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  totalLabel: {
    fontFamily: fonts.uiSemiBold,
    fontSize: 13,
  },
  totalValue: {
    fontFamily: fonts.display,
    fontSize: 56,
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
    lineHeight: 64,
    marginTop: 4,
  },
  walletButton: {
    alignItems: 'center',
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  wordmark: {
    fontFamily: fonts.display,
    fontSize: 20,
    letterSpacing: -0.2,
  },
})
