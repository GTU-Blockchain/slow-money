export type SolanaClusterName = 'devnet' | 'mainnet-beta' | 'localnet'

export type SupportedAssetSymbol = 'USDC' | 'XAUt0' | 'PAXG'

export interface DelayOption {
  label: string
  seconds: number
  isDemo: boolean
}

export interface ClusterMints {
  /** Verified mainnet USDC SPL mint (Circle) or devnet stand-in test mint. */
  USDC: string | null
  /** Verified mainnet XAUt0 SPL mint (USDT0 / Tether Gold OFT) or devnet stand-in test mint. */
  XAUt0: string | null
  /** Verified mainnet PAXG Token-2022 mint (Paxos) or devnet stand-in test mint. */
  PAXG: string | null
}

/**
 * Per-cluster mint addresses.
 * Rule (CLAUDE.md): Never invent or hardcode unverified mint addresses.
 * Populate each cluster entry after verifying official sources or creating devnet test mints.
 */
export const CLUSTER_MINTS: Record<SolanaClusterName, ClusterMints> = {
  // Slow Money devnet stand-in mints (not the real assets), 6 decimals each.
  // Source of truth: program/scripts/devnet-mints.json (`cd program && npm run mints:devnet`).
  devnet: {
    USDC: 'HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu', // classic SPL
    XAUt0: '2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6', // classic SPL
    PAXG: 'CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz', // Token-2022
  },
  // Verified against official issuer docs and cross-checked with CoinGecko (see docs/TECHNICAL.md).
  'mainnet-beta': {
    USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // classic SPL (Circle)
    XAUt0: 'AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P', // classic SPL (USDT0 / Tether Gold OFT)
    PAXG: '5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW', // Token-2022 (Paxos)
  },
  localnet: {
    USDC: null, // TODO: populate from localnet setup script
    XAUt0: null,
    PAXG: null,
  },
}

/**
 * CoinGecko coin IDs used for price & historical queries (verified in docs/TECHNICAL.md).
 * Note: CoinGecko lists Solana XAUt0 under `tether-gold-tokens` (not `tether-gold`,
 * which has no Solana platform entry); `tether-gold-tokens` returns spot, 365d chart, and OHLC data.
 */
export const ASSET_COINGECKO_IDS: Record<SupportedAssetSymbol, string> = {
  USDC: 'usd-coin',
  XAUt0: 'tether-gold-tokens',
  PAXG: 'pax-gold',
}

export const PRODUCTION_DELAY_OPTIONS: readonly DelayOption[] = [
  { label: '24 hours', seconds: 86_400, isDemo: false },
  { label: '3 days', seconds: 259_200, isDemo: false },
  { label: '7 days', seconds: 604_800, isDemo: false },
] as const

export const DEMO_DELAY_OPTIONS: readonly DelayOption[] = [
  { label: '1 min (Demo)', seconds: 60, isDemo: true },
  { label: '3 min (Demo)', seconds: 180, isDemo: true },
  { label: '5 min (Demo)', seconds: 300, isDemo: true },
] as const

export const DEFAULT_PROXY_URL = 'http://10.0.2.2:8787'
export const FALLBACK_DEVNET_RPC_URL = 'https://api.devnet.solana.com'

export function buildDevnetRpcUrl(proxyUrl: string | null | undefined): string {
  const trimmed = proxyUrl?.trim().replace(/\/+$/, '')
  return trimmed ? `${trimmed}/rpc?cluster=devnet` : FALLBACK_DEVNET_RPC_URL
}

export interface AppRuntimeConfig {
  cluster: SolanaClusterName
  programId: string | null
  proxyUrl: string
  demoMode: boolean
  simulateOnly: boolean
  maxLiveUsdc: number
  useMocks: boolean
  mints: ClusterMints
}

function parseCluster(raw: string | undefined): SolanaClusterName {
  const normalized = raw?.trim().toLowerCase()
  if (normalized === 'mainnet-beta' || normalized === 'localnet' || normalized === 'devnet') {
    return normalized
  }
  return 'devnet'
}

function parseBool(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue
  return raw.trim().toLowerCase() === 'true'
}

function parsePositiveNumber(raw: string | undefined, defaultValue: number): number {
  if (!raw) return defaultValue
  const parsed = Number(raw.trim())
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue
}

/**
 * Expo inlines `EXPO_PUBLIC_*` values into release bundles only where the code reads them as literal
 * `process.env.EXPO_PUBLIC_X` member accesses. Reading them through an `env` parameter leaves them
 * undefined at runtime in a release APK, so each value is read literally here.
 */
const EXPO_PUBLIC_ENV: Record<string, string | undefined> = {
  EXPO_PUBLIC_SOLANA_CLUSTER: process.env.EXPO_PUBLIC_SOLANA_CLUSTER,
  EXPO_PUBLIC_PROGRAM_ID: process.env.EXPO_PUBLIC_PROGRAM_ID,
  EXPO_PUBLIC_PROXY_URL: process.env.EXPO_PUBLIC_PROXY_URL,
  EXPO_PUBLIC_DEMO_MODE: process.env.EXPO_PUBLIC_DEMO_MODE,
  EXPO_PUBLIC_SIMULATE_ONLY: process.env.EXPO_PUBLIC_SIMULATE_ONLY,
  EXPO_PUBLIC_MAX_LIVE_USDC: process.env.EXPO_PUBLIC_MAX_LIVE_USDC,
  EXPO_PUBLIC_USE_MOCKS: process.env.EXPO_PUBLIC_USE_MOCKS,
}

export function readAppConfig(env: Record<string, string | undefined> = EXPO_PUBLIC_ENV): AppRuntimeConfig {
  const cluster = parseCluster(env.EXPO_PUBLIC_SOLANA_CLUSTER)
  const rawProgramId = env.EXPO_PUBLIC_PROGRAM_ID?.trim()
  const rawProxyUrl = env.EXPO_PUBLIC_PROXY_URL?.trim()

  // Demo mode is strictly disabled on mainnet-beta (CLAUDE.md & docs/TECHNICAL.md).
  const demoMode = cluster !== 'mainnet-beta' && parseBool(env.EXPO_PUBLIC_DEMO_MODE, false)

  return {
    cluster,
    programId: rawProgramId && rawProgramId.length > 0 ? rawProgramId : null,
    proxyUrl: rawProxyUrl && rawProxyUrl.length > 0 ? rawProxyUrl.replace(/\/+$/, '') : DEFAULT_PROXY_URL,
    demoMode,
    simulateOnly: parseBool(env.EXPO_PUBLIC_SIMULATE_ONLY, true),
    maxLiveUsdc: parsePositiveNumber(env.EXPO_PUBLIC_MAX_LIVE_USDC, 1.0),
    useMocks: parseBool(env.EXPO_PUBLIC_USE_MOCKS, true),
    mints: CLUSTER_MINTS[cluster],
  }
}

export const appRuntimeConfig: AppRuntimeConfig = readAppConfig()
