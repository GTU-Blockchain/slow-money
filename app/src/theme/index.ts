// Slow Money theme tokens. Source of truth: design/v4/theme.ts and design/DESIGN.md (never alter a hex value here).
// The app follows the phone's setting: light or dark via useColorScheme().
import { useColorScheme } from 'react-native'
import type { SupportedAssetSymbol } from '@/src/config'

export interface Theme {
  bg: string
  surface: string
  surface2: string
  line: string
  line2: string
  ink: string
  ink2: string
  muted: string
  dim: string
  /** Text and icons on the primary (ink-filled) button. */
  onInk: string
  progress: string
  waiting: string
  coingecko: string
  /** Asset dots only, never tinted backgrounds. */
  asset: Record<SupportedAssetSymbol, string>
}

export const dark: Theme = {
  bg: '#0F0E0C',
  surface: '#181613',
  surface2: '#211E1A',
  line: '#2C2823',
  line2: '#3A352E',
  ink: '#F3EEE4',
  ink2: '#C4BCAE',
  muted: '#958C7E',
  dim: '#4A443B',
  onInk: '#14120F',
  progress: '#9DC7A4',
  waiting: '#E08A6C',
  coingecko: '#8DC63F',
  asset: { USDC: '#7FA6DB', XAUt0: '#C9A85E', PAXG: '#B39470' },
}

export const light: Theme = {
  bg: '#F4F0E8',
  surface: '#FFFDF9',
  surface2: '#ECE6DA',
  line: '#E2DACC',
  line2: '#D3C9B8',
  ink: '#1C1915',
  ink2: '#4A443B',
  muted: '#6B6356',
  dim: '#CFC5B3',
  onInk: '#FFFDF9',
  progress: '#3F7A55',
  waiting: '#B4502F',
  coingecko: '#5E9A1F',
  asset: { USDC: '#3F72B8', XAUt0: '#A88838', PAXG: '#8E7350' },
}

/**
 * Font family names as registered in app/_layout.tsx. Android needs one family per weight,
 * so pick a family here instead of setting `fontWeight`.
 */
export const fonts = {
  display: 'Fraunces_400Regular',
  ui: 'PlusJakartaSans_400Regular',
  uiSemiBold: 'PlusJakartaSans_600SemiBold',
  /** On-chain ids and raw token balances. */
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
} as const

export const radius = { field: 14, card: 18, sheet: 24, pill: 999 } as const

export function useTheme(): Theme {
  return useColorScheme() === 'light' ? light : dark
}
