import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'

export default function RootLayout() {
  return (
    <AppProviders>
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="jars/create" options={{ title: 'Create Jar' }} />
        <Stack.Screen name="jars/[id]/index" options={{ title: 'Jar Detail' }} />
        <Stack.Screen name="jars/[id]/withdraw" options={{ title: 'Withdraw Countdown' }} />
        <Stack.Screen name="wallet" options={{ title: 'Wallet & Network' }} />
      </Stack>
      <StatusBar style="auto" />
    </AppProviders>
  )
}
