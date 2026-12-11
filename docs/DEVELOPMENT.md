# Local Development Guide

Get **Slow Money** running locally across `proxy/`, `app/` (Android emulator + MWA), and `program/` (Anchor on devnet).

> **Architecture overview:** `app/` is an Expo + React Native + TypeScript native Android app (`expo-kit-minimal` template). `program/` is the Anchor vault program enforcing immutable withdrawal delays. `proxy/` is a Hono + TypeScript backend (Vercel-ready) that holds all external API keys — never put API keys in `app/`.

---

## 1. Prerequisites

| Tool | Required Version | Scope |
| --- | --- | --- |
| **Node.js & npm** | Node **24** (see `.nvmrc`, min `>= 22.13`) | Required for `app/` & `proxy/` |
| **Java JDK** | **17** (Temurin / OpenJDK 17) | Required for Android builds |
| **Android Studio & SDK** | Latest stable + Platform-Tools + Emulator (`ANDROID_HOME`) | Required for Android builds & emulator |
| **Rust, Solana CLI, Anchor CLI** | Rust stable, Solana CLI 2.x, Anchor **0.31.1** | Required for `program/` |

Export Android & JDK paths in `~/.zshrc` (macOS) or `~/.bashrc` (Linux):

```bash
# macOS example
export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator"
```

Verify your environment:

```bash
npm run doctor
# Optional deeper Solana Mobile check:
npx solana-mobile@latest doctor
```

---

## 2. Install & Configure Environment Files

```bash
git clone https://github.com/GTU-Blockchain/slow-money.git
cd slow-money
npm run install:all
```

### App (`app/.env`)

```bash
cp app/.env.example app/.env
```

- Start with `EXPO_PUBLIC_SOLANA_CLUSTER=devnet`, `EXPO_PUBLIC_DEMO_MODE=true`, `EXPO_PUBLIC_SIMULATE_ONLY=true`, and `EXPO_PUBLIC_USE_MOCKS=true` for offline UI iteration.
- From an Android emulator, the host machine's `localhost` is reachable at **`http://10.0.2.2:8787`**. On a physical USB device, run `adb reverse tcp:8787 tcp:8787` and use `http://localhost:8787` (or point to the deployed Vercel proxy URL).
- **Security rule:** Every `EXPO_PUBLIC_*` variable is embedded into the APK. Never put `COINGECKO_API_KEY`, `JUPITER_API_KEY`, or `SOLANA_RPC_URL` in `app/.env`.

### Proxy (`proxy/.env`)

```bash
cp proxy/.env.example proxy/.env
```

Fill your own keys in `proxy/.env` (gitignored, never committed):

- `COINGECKO_API_KEY` + `COINGECKO_KEY_TYPE=demo` (or `pro`)
- `JUPITER_API_KEY` (needed later for mainnet Swap V2 `/build`)
- `SOLANA_RPC_URL` (devnet RPC first; mainnet RPC only for guarded live tests)

Run the local proxy on `http://localhost:8787`:

```bash
npm run dev:proxy
curl -sS http://localhost:8787/health
```

---

## 3. Android Emulator & MWA Wallet Setup

> **Important:** Mobile Wallet Adapter (MWA) requires native Android modules. **Expo Go will not work.** Always build and run the development client (`cd app && npm run android`).

### Boot an Emulator

Create/boot an AVD via Android Studio Device Manager (e.g., Pixel 9, API 35+) or via Solana Mobile CLI:

```bash
npx solana-mobile@latest emu create slowmoney_phone --device pixel_9 --start --tune
# Next time:
npx solana-mobile@latest emu start slowmoney_phone --tune
```

### Install Fake Wallet or Phantom

MWA requires at least one compatible wallet installed on the emulator:

- **Fake Wallet (fast MWA & failure-path testing):**
  ```bash
  npx solana-mobile@latest device install fakewallet
  ```
- **Phantom (real wallet UI):** Install Phantom from Play Store on a Google Play emulator image (or on a USB Android device / Seeker).
- **Keep only one wallet active at a time:** Multiple MWA wallets trigger an Android chooser that can cause association timeouts. Temporarily disable the extra wallet:
  ```bash
  adb shell pm disable-user --user 0 app.phantom   # restore with: pm enable
  ```

### Run the App on the Emulator

```bash
# First run (Expo prebuild + Gradle dev client build + install):
cd app && npm run android

# Subsequent JS-only sessions from repo root:
npm run dev:app
```

---

## 4. Devnet SOL, Anchor Program & Test Mints

### Configure Solana CLI for Devnet & Request Devnet SOL

```bash
solana config set --url https://api.devnet.solana.com
solana-keygen new --no-bip39-passphrase   # skip if ~/.config/solana/id.json already exists
solana airdrop 2
solana balance
```

If the CLI faucet is rate-limited, use the web faucet at https://faucet.solana.com.

### Build & Test the Anchor Program

```bash
npm run build:program
npm run test:program
```

> **Note:** On macOS/Linux machines where Solana's bundled `platform-tools` uses an older Cargo version, you can also run `cd program && cargo check --all-targets` for fast syntax/type verification.

### Devnet Test Mints (USDC / XAUt0 / PAXG)

Per `docs/TECHNICAL.md`, devnet does not host official XAUt0 or PAXG liquidity, so Slow Money uses devnet test mints during development while displaying real CoinGecko prices:

1. Create test mints on devnet with `spl-token create-token` (classic SPL for USDC/XAUt0, and `--program-2022` for Token-2022 PAXG testing).
2. Create an Associated Token Account (`spl-token create-account <MINT>`) and mint test tokens (`spl-token mint <MINT> <AMOUNT>`) to your Phantom/Fake Wallet devnet address.
3. Record the devnet test mint addresses in `app/src/config.ts` (`CLUSTER_MINTS.devnet`) and document them in `docs/TECHNICAL.md`.

---

## 5. Root Commands Reference

| Command | Description |
| --- | --- |
| `npm run install:all` | Installs dependencies in `proxy/` and `app/` |
| `npm run doctor` | Checks Node, npm, Java, Android SDK, `adb`, Rust, Solana CLI, Anchor CLI, `.env` keys, and local proxy `/health` |
| `npm run dev:proxy` | Runs local Hono proxy (`tsx watch`) on `http://localhost:8787` |
| `npm run dev:app` | Starts Expo dev client Metro bundler |
| `npm run typecheck` | Typechecks `proxy/` and `app/` |
| `npm run lint` | Lints `proxy/` and `app/` |
| `npm test` | Runs Vitest suites in `proxy/` and `app/` |
| `npm run build:program` | Runs `anchor build` in `program/` |
| `npm run test:program` | Builds the program and runs LiteSVM tests in `program/` (no validator) |
