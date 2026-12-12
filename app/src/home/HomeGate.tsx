import React, { useState } from 'react'
import { View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { HomeScreen } from '@/src/home/HomeScreen'
import { type MockPreview, OnboardingScreen } from '@/src/onboarding/OnboardingScreen'
import { useTheme } from '@/src/theme'

/** Shows the welcome screen until a wallet is connected, then the jars. */
export function HomeGate() {
  const theme = useTheme()
  const { account, isRestoring } = useSeekerWallet()
  const [preview, setPreview] = useState<MockPreview | null>(null)

  if (preview !== null) return <HomeScreen mockEmpty={preview === 'empty'} />
  if (account) return <HomeScreen />
  if (isRestoring) return <View style={{ backgroundColor: theme.bg, flex: 1 }} />
  return <OnboardingScreen onPreview={setPreview} />
}
