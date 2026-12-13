import { Fraunces_400Regular } from '@expo-google-fonts/fraunces/400Regular'
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular'
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium'
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular'
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { NotificationRouter } from '@/src/notifications/NotificationRouter'
import { useTheme } from '@/src/theme'

SplashScreen.preventAutoHideAsync().catch(() => {
  // The splash screen may already be hidden after a reload.
})

export default function RootLayout() {
  const theme = useTheme()
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_400Regular,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_600SemiBold,
  })
  // A font failure falls back to system fonts rather than blocking the app.
  const isReady = fontsLoaded || fontError !== null

  useEffect(() => {
    if (isReady) SplashScreen.hide()
  }, [isReady])

  if (!isReady) return null

  return (
    <AppProviders>
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: theme.bg },
          headerShadowVisible: false,
          headerStyle: { backgroundColor: theme.bg },
          headerTintColor: theme.ink,
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="jars/create" options={{ headerShown: false }} />
        <Stack.Screen name="jars/[id]/index" options={{ headerShown: false }} />
        <Stack.Screen name="jars/[id]/withdraw" options={{ headerShown: false }} />
        <Stack.Screen name="wallet" options={{ headerShown: false }} />
        <Stack.Screen name="xray" options={{ headerShown: false }} />
      </Stack>
      <NotificationRouter />
      <StatusBar style="auto" />
    </AppProviders>
  )
}
