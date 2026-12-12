// Slow Money theme tokens (UI design v4, "Quiet Vault, calmer, no gold").
// The app follows the phone's setting: light or dark via useColorScheme().
import { useColorScheme } from "react-native";

export const dark = {
  bg: "#0F0E0C",
  surface: "#181613",
  surface2: "#211E1A",
  line: "#2C2823",
  line2: "#3A352E",
  ink: "#F3EEE4",
  ink2: "#C4BCAE",
  muted: "#958C7E",
  dim: "#4A443B",
  onInk: "#14120F", // text on the primary (ink-filled) button
  progress: "#9DC7A4", // sage
  waiting: "#E08A6C", // clay
  coingecko: "#8DC63F",
  asset: { USDC: "#7FA6DB", XAUt0: "#C9A85E", PAXG: "#B39470" }, // dots only
} as const;

export const light = {
  bg: "#F4F0E8",
  surface: "#FFFDF9",
  surface2: "#ECE6DA",
  line: "#E2DACC",
  line2: "#D3C9B8",
  ink: "#1C1915",
  ink2: "#4A443B",
  muted: "#6B6356",
  dim: "#CFC5B3",
  onInk: "#FFFDF9",
  progress: "#3F7A55",
  waiting: "#B4502F",
  coingecko: "#5E9A1F",
  asset: { USDC: "#3F72B8", XAUt0: "#A88838", PAXG: "#8E7350" },
} as const;

export type Theme = { [K in keyof typeof dark]: K extends "asset" ? Record<keyof typeof dark.asset, string> : string };

export const fonts = {
  display: "Fraunces", // big numbers, headlines
  ui: "PlusJakartaSans", // everything else
  mono: "JetBrainsMono", // addresses, timer
} as const;

export const radius = { field: 14, card: 18, sheet: 24 } as const;

export function useTheme(): Theme {
  return useColorScheme() === "light" ? light : dark;
}
