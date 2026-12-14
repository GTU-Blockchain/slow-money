<img src="assets/icon.svg" width="64" height="64" alt="">

# Slow Money

> Your wallet is full of gambles. Slow Money moves a slice of it into real-world assets, and makes it hard to take back.

- **Hackathon:** CoinGecko × Superteam "Long Tail" — **Seeker Mobile Apps with CoinGecko Data**
- **Submission deadline:** 15 Dec 2026, 23:59 UTC
- **Status:** Active hackathon build (UI v4 and withdrawal UI flows in progress; on-chain program deployed on devnet and live proxy deployed on Vercel). See [docs/idea.md](docs/idea.md), [docs/TECHNICAL.md](docs/TECHNICAL.md), [design/DESIGN.md](design/DESIGN.md), and [docs/TODO.md](docs/TODO.md).

---

## What It Is

Slow Money is a native Android savings-jar app for **Solana Seeker** paired with an on-chain Anchor vault program. Users move a slice of their wallet into user-selected assets — **USDC** or tokenized gold (**XAUt0**, with **PAXG** verified on-chain) — and track goals and progress in their local currency (**TRY / ₺**) powered by CoinGecko market data.

**Core rule:** every jar's withdrawal delay (`delay_seconds`) is **fixed at creation on-chain and cannot be shortened** — there is no instruction, admin backdoor, or UI path to reduce it. Funds sit in a program-derived `Vault` PDA controlled only by the jar owner (`owner`), and `withdraw` succeeds strictly when `now >= withdraw_requested_at + delay_seconds`.

---

## Features

### Built & Verified
- **On-chain Anchor vault (`program/`):** Deployed on Solana devnet (`2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu`). Supports all 5 owner-signed instructions — `create_jar`, `deposit`, `request_withdraw`, `cancel_withdraw`, and `withdraw` — using `anchor-spl::token_interface` + `transfer_checked` for both classic SPL (USDC, XAUt0) and Token-2022 (PAXG). Verified with 41 program tests on LiteSVM (including real mainnet mint account fixtures) and a live devnet smoke test.
- **Native Android app + Seeker Connect / MWA (`app/`):** Built with Expo + React Native + TypeScript (`expo-kit-minimal`), `@solana-mobile/seeker-connect-react-native`, and `@solana/kit`. Wallet connection, `create_jar`, and direct `deposit` are wired and verified end-to-end on Android emulator + Fake Wallet (devnet).
- **Devnet demo mode & test faucet:** Minute-scale delay presets (`1 / 3 / 5 min`) on devnet alongside production presets (`24 hours / 3 days / 7 days`), plus stand-in devnet test mints and a one-command faucet script.
- **Cached CoinGecko proxy (`proxy/`):** Hono + TypeScript server deployed on Vercel (`https://slow-money.vercel.app`) with TTL caching, per-IP rate limiting, and strict API-key isolation. Live endpoints: `/health`, `/cg/prices`, `/cg/fiat`, `/cg/market-chart`, `/cg/ohlc`, and `/cg/usage`. The allowlisted devnet `/rpc` (Helius) is live and used by the app; Wallet Onchain (`/cg/wallet`, `/cg/wallet-pnl`) and `/jup/build` routes are implemented too.
- **UI Design v4 (`design/v4/`, `design/DESIGN.md`):** Complete 13-screen Dark + Light design system ("Quiet Vault") with radial-tick Lock Dial, tabular TRY typography, and mandatory CoinGecko attribution & NFA footers.
- **Jar screens on live devnet data:** Home with TRY progress rings, Create Jar / Review, Jar Detail and Wallet screens read jars from the chain and prices from the proxy.
- **Withdrawal countdown and "What if you hadn't touched it?":** `request_withdraw`, the 36-tick Lock Dial countdown, a CoinGecko historical comparison, and `withdraw` / `cancel_withdraw`, all signed through MWA.
- **"Still want it?" reminder:** A local Android notification fires exactly when the delay ends, even with the app closed, and opens the withdraw screen.
- **Weekly savings reminder:** Opt-in per jar; a local notification every Sunday at 19:00 that opens the jar.
- **Wallet X-Ray (`app/app/xray.tsx`):** Read-only wallet breakdown (stable/gold vs core vs speculative) via CoinGecko Onchain data, with a prompt to start a jar.
- **Shareable "DCA vs panic" card:** 90-day CoinGecko OHLC comparison of steady weekly buying vs selling at the bottom, shared with the Android share sheet.
- **Signed release APK, tested end to end:** Clean install on an Android emulator: create → deposit → request → notification with the app closed → cancel → withdraw, 10 devnet transactions.

### After the hackathon
- Mainnet deploy with Jupiter swap + `deposit` in one transaction, and TRY on-ramp / local-currency deposit guide. Both are described under [Local-Currency Roadmap](#local-currency-roadmap).

---

## Screenshots

> **TODO:** Capture 2–4 screenshots (or GIFs) from the v4 Android build on emulator / Seeker and save them under `docs/screenshots/`. Do not commit mockups here — use real app captures once UI v4 lands.

| Screen | File (TODO) | What it shows |
|---|---|---|
| Home (`Main`) | `docs/screenshots/01-home.png` *(TODO)* | Total saved in ₺, jar cards with TRY progress rings, `Devnet · Demo` pill, CoinGecko attribution & NFA footer |
| Create & Review (`CreateJar` / `ReviewSign`) | `docs/screenshots/02-create-jar.png` *(TODO)* | Asset picker (`USDC` / `XAUt0` / `PAXG`), fixed withdrawal wait (`Can it be shortened? Never`) |
| Countdown (`Countdown`) | `docs/screenshots/03-countdown.png` *(TODO)* | 36-tick Lock Dial, `"What if you hadn't touched it?"` CoinGecko counterfactual card, disabled Withdraw button |
| Unlock (`StillWant`) or X-Ray (`XRay`) | `docs/screenshots/04-still-want.png` *(TODO)* | `"Still want it?"` unlocked dial (`Keep saving` vs `Withdraw`) or read-only mainnet Wallet X-Ray |

---

## Setup

Prerequisites: **Node.js 24** (`.nvmrc`, min `>= 22.13`), **JDK 17**, **Android Studio + SDK + Emulator**, and (for `program/`) **Rust + Solana CLI 2.x + Anchor 0.31.1**. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for detailed OS setup.

### 1. Install dependencies & verify environment

```bash
npm run install:all
npm run doctor
npm run typecheck && npm run lint && npm test
```

### 2. Configure environment files

Copy the templates — never commit real `.env` files and **never put API keys in `app/.env`** (all `EXPO_PUBLIC_*` values are compiled into the APK):

```bash
cp proxy/.env.example proxy/.env
cp app/.env.example app/.env
```

**Proxy (`proxy/.env`, see [proxy/.env.example](proxy/.env.example)):**

| Variable | Purpose |
|---|---|
| `PORT` / `ALLOWED_ORIGINS` / `RATE_LIMIT_PER_MIN` | Server port (`8787`), CORS origins, per-IP rate limit (default `300`/min) |
| `COINGECKO_API_BASE` / `COINGECKO_KEY_TYPE` / `COINGECKO_API_KEY` | CoinGecko `demo` (`api.coingecko.com`) or `pro` (`pro-api.coingecko.com`, required for Analyst+ wallet endpoints) |
| `JUPITER_API_BASE` / `JUPITER_API_KEY` | Jupiter Swap V2 `/build` upstream (`https://api.jup.ag`, used for mainnet swap + deposit) |
| `SOLANA_RPC_URL` / `SOLANA_RPC_URL_MAINNET` | Devnet (and optional mainnet) RPC URLs forwarded via `/rpc` |
| `CACHE_TTL_PRICES` / `CACHE_TTL_FIAT` / `CACHE_TTL_MARKET_CHART` / `CACHE_TTL_OHLC` | CoinGecko cache TTLs in seconds (`15` / `300` / `1800` / `1800`) |

**App (`app/.env`, see [app/.env.example](app/.env.example)):**

| Variable | Default | Purpose |
|---|---|---|
| `EXPO_PUBLIC_PROXY_URL` | `http://10.0.2.2:8787` | Proxy URL (`10.0.2.2` reaches host `localhost` from an Android emulator; live proxy: `https://slow-money.vercel.app`) |
| `EXPO_PUBLIC_SOLANA_CLUSTER` | `devnet` | Target cluster (`devnet` \| `mainnet-beta` \| `localnet`) |
| `EXPO_PUBLIC_PROGRAM_ID` | `2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu` | Deployed Anchor program ID |
| `EXPO_PUBLIC_DEMO_MODE` | `true` | Enables 1 / 3 / 5 min delay presets on non-mainnet clusters (strictly disabled on `mainnet-beta`) |
| `EXPO_PUBLIC_USE_MOCKS` | `true` | When `true`, proxy client returns local mock fixtures for offline UI work; set `false` for live proxy & CoinGecko data |
| `EXPO_PUBLIC_SIMULATE_ONLY` | `true` | Safe default: the app refuses to send mainnet transactions. No effect on devnet |
| `EXPO_PUBLIC_MAX_LIVE_USDC` | `1.00` | Per-transaction cap in USDC equivalent during guarded mainnet tests |

### 3. Run the proxy locally

```bash
npm run dev:proxy
curl -sS http://localhost:8787/health
```

### 4. Run on an Android emulator

Mobile Wallet Adapter requires native Android modules — **Expo Go is not supported**. Always run the dev client with an MWA-compatible wallet (**Fake Wallet** or **Phantom**; keep only one active to avoid Android chooser timeouts):

```bash
# Boot an AVD and install Fake Wallet (first time)
npx solana-mobile@latest emu create slowmoney_phone --device pixel_9 --start --tune
npx solana-mobile@latest device install fakewallet

# Build & install the Android dev client
cd app && npm run android

# Subsequent JS-only reloads from repo root
npm run dev:app
```

### 5. Fund a devnet wallet (faucet)

To mint Slow Money's devnet test tokens (**1000 USDC**, **1 XAUt0**, **1 PAXG**, plus optional devnet SOL up to `0.5`) to your emulator or Seeker devnet wallet address:

```bash
cd program && npm run faucet:devnet -- <wallet-address> --sol 0.05
```

*(Note: mint authority for the devnet test mints is held by the program deploy CLI wallet; teammates without that keypair can request test tokens from the deploy wallet owner or create their own local devnet mints with `cd program && npm run mints:devnet`.)*

---

## Demo Mode

Production jars enforce **24 hours / 3 days / 7 days** withdrawal delays (capped at 365 days on-chain), and the delay can never be shortened after creation. Because a ≤ 3-minute hackathon demo cannot wait days for an unlock:

- **Minute-scale delays on devnet only:** When `EXPO_PUBLIC_DEMO_MODE=true` and `EXPO_PUBLIC_SOLANA_CLUSTER=devnet`, the app shows a dashed **"Demo / devnet only"** delay picker with **1 min / 3 min / 5 min** presets (matching the devnet program floor of `60` seconds). Demo delays are strictly disabled on `mainnet-beta`, and mainnet program builds raise the on-chain minimum to `86,400` seconds (24 hours) via `--features mainnet`.
- **Devnet stand-in test mints:** Official XAUt0 and PAXG do not exist on Solana devnet, and Jupiter does not provide devnet liquidity. On devnet, deposits use **direct `deposit`** with Slow Money's own 6-decimal devnet test mints while spot prices, TRY rates, and historical charts still come from CoinGecko for the real assets (`usd-coin`, `tether-gold-tokens`, `pax-gold`):
  - **USDC (devnet test mint, SPL):** `HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu`
  - **XAUt0 (devnet test mint, SPL):** `2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6`
  - **PAXG (devnet test mint, Token-2022):** `CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz`
- **Read-only mainnet Wallet X-Ray:** CoinGecko Onchain Wallets only indexes mainnet. In devnet demo mode, Wallet X-Ray displays **read-only mainnet** balances/PnL for the connected public key (labeled `Mainnet · read-only`), while jar creation and deposits run on devnet test mints.

---

## How CoinGecko API Is Used

All CoinGecko requests go strictly through `proxy/` (never directly from `app/`). The API key lives only in `proxy/.env` and Vercel environment variables, and wallet addresses sent to `/cg/wallet` and `/cg/wallet-pnl` are never logged.

| Proxy Endpoint | Upstream CoinGecko Endpoint | Screen(s) / Consumer | Cache TTL | Status |
|---|---|---|---|---|
| `GET /cg/prices` | `GET /simple/price?ids={ids}&vs_currencies={vs}&include_24hr_change=true&include_last_updated_at=true` | Home (`Main`), Create Jar (`CreateJar`), Jar Detail (`JarDetail`), Deposit (`Deposit`), Unlock (`StillWant`) — live TRY & USD jar valuations and 24h change | `15 s` (`CACHE_TTL_PRICES`) | Live on Vercel |
| `GET /cg/fiat` | `GET /simple/price?ids=usd-coin&vs_currencies={vs}&include_last_updated_at=true` | Home (`Main`), Create Jar (`CreateJar`) — USD ↔ TRY/EUR conversion for local-currency savings goals | `300 s` (`CACHE_TTL_FIAT`) | Live on Vercel |
| `GET /cg/market-chart` | `GET /coins/{id}/market_chart?vs_currency={vs}&days={days}` | Jar Detail (`JarDetail` 7D/30D sparkline), Withdraw Countdown (`Countdown` — *"What if you hadn't touched it?"* counterfactual) | `1800 s` (`CACHE_TTL_MARKET_CHART`) | Live on Vercel |
| `GET /cg/ohlc` | `GET /coins/{id}/ohlc?vs_currency={vs}&days={days}` | Jar Detail (`JarDetail` — shareable *"Steady vs panic"* 90-day comparison card) | `1800 s` (`CACHE_TTL_OHLC`) | Live on Vercel |
| `GET /cg/wallet` | `GET /onchain/wallets/{address}/balances?networks=solana` *(Analyst+)* | Wallet X-Ray (`XRay` — read-only mainnet holdings breakdown) | `60 s` (fixed, `private`) | Live on Vercel |
| `GET /cg/wallet-pnl` | `GET /onchain/wallets/{address}/pnl?networks=solana` *(Analyst+)* | Not used by the app yet (proxy route only) | `300 s` (fixed, `private`) | Live on Vercel |
| `GET /cg/usage` | `GET /key` *(paid plans; graceful fallback on demo keys)* | Operator / CI credit-budget monitoring (not user-facing) | `60 s` (fixed) | Live on Vercel |

**Verified CoinGecko coin IDs:** `USDC` → `usd-coin`, `XAUt0` → `tether-gold-tokens` (lists Solana mint `AymATz4…`), `PAXG` → `pax-gold`.

**Attribution rule:** Every screen displaying prices, TRY conversions, charts, or wallet balances renders visible CoinGecko attribution in the persistent footer — `Powered by CoinGecko API` (also on Wallet X-Ray, which uses CoinGecko Onchain data) linking to `https://www.coingecko.com`, plus inline chart labels (`Last 30 days · CoinGecko`).

---

## How Solana Mobile Is Used

- **Built for Solana Seeker (native Android):** Slow Money is a native Android app built on the Solana Mobile `expo-kit-minimal` template (Expo + React Native + TypeScript), not a wrapped web app / PWA.
- **Seeker Connect & Mobile Wallet Adapter (MWA):** Uses `@solana-mobile/seeker-connect-react-native`, `@wallet-ui/react-native-kit`, and `@solana/kit` to authorize sessions and sign transactions with Seed Vault on Seeker, Phantom, or Fake Wallet on an emulator. Private keys never touch the app or proxy.
- **On-chain instruction signing via MWA:**
  - `create_jar` — creates the `Jar` PDA and `Vault` PDA and locks `delay_seconds` permanently *(wired & verified on devnet)*.
  - `deposit` — transfers raw token amounts into the `Vault` PDA via `transfer_checked` *(wired & verified on devnet)*.
  - `request_withdraw` — opens a withdrawal request on-chain and starts the immutable countdown *(program live on devnet; app UI/tx wiring in progress)*.
  - `withdraw` — releases funds from `Vault` to the owner's token account once `now >= withdraw_requested_at + delay_seconds` *(program live on devnet; app UI/tx wiring in progress)*.
  - `cancel_withdraw` — cancels the pending request so funds stay locked in the vault *(program live on devnet; app UI/tx wiring in progress)*.
- **Local Android notifications (*in progress*):** Scheduled natively on-device when `request_withdraw` confirms, firing `"Still want it?"` when the delay elapses — no push-notification backend needed.

---

## Architecture

```text
Android App (Solana Seeker) ──MWA (Seeker Connect)──> Wallet (Seed Vault / Phantom / Fake Wallet)
        │
        ├──> Proxy (Hono / Vercel; API keys live here only) ──> CoinGecko API (cached)
        │       https://slow-money.vercel.app                ├─> Jupiter Swap V2 /build (uncached, PR #13)
        │                                                    └─> Solana RPC allowlist (uncached, PR #13)
        │
        └──(MWA-signed v0 tx via RPC)──> Anchor Program (Slow Money Vault PDA)
                                         Devnet: 2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu
```

| Component | Path | Responsibility & Stack |
|---|---|---|
| **Mobile App** | `app/` | Native Android UI (Expo + React Native + TypeScript), Seeker Connect / MWA wallet sessions, local jar metadata (`name`, TRY goal), transaction building (`@solana/kit`), local notifications |
| **Anchor Program** | `program/` | Rust + Anchor (`anchor-spl::token_interface`), `Jar` PDA (`["jar", owner, jar_id]`) and `Vault` token PDA (`["vault", jar]`), non-shortenable `delay_seconds`, SPL + Token-2022 `transfer_checked`. **Devnet Program ID:** `2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu` |
| **Proxy** | `proxy/` | Node + TypeScript (Hono), deployed on Vercel (`https://slow-money.vercel.app`). Holds all API keys (`COINGECKO_API_KEY`, `JUPITER_API_KEY`, `SOLANA_RPC_URL`), enforces per-IP rate limits and CoinGecko TTL caching, never signs transactions or accesses funds. Contract synced in [docs/proxy-api.md](docs/proxy-api.md) and `proxy/src/contract.ts`. |
| **Design & Docs** | `design/`, `docs/` | UI Design v4 (`design/DESIGN.md`, `design/v4/theme.ts`), architecture ([docs/TECHNICAL.md](docs/TECHNICAL.md)), concept ([docs/idea.md](docs/idea.md)), demo script ([docs/DEMO.md](docs/DEMO.md)), dev & release guides |

---

## Asset Risks

Slow Money locks tokens inside a program-controlled Vault PDA without custodying user keys, but each supported mainnet asset retains issuer-level on-chain authorities:

- **USDC** (SPL Token, Circle — mainnet `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`): Circle holds active **mint** and **freeze** authorities and can freeze token accounts (including a jar's vault).
- **XAUt0** (SPL Token, USDT0 / LayerZero OFT — mainnet `AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P`): The operator holds active **mint** and **freeze** authorities and can freeze token accounts.
- **PAXG** (Token-2022, Paxos — mainnet `5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW`): Paxos holds active **mint**, **freeze**, **mint close**, and **permanent delegate** authorities — the permanent delegate can transfer or burn tokens from any account, including a Slow Money vault PDA, independent of the jar delay. PAXG also includes **transfer fee** (currently `0 bps`) and **transfer hook** (currently disabled / null program ID) extensions whose configuration authorities remain active; if Paxos later enables a transfer hook program, withdrawals would require the hook's extra accounts. None of the three mints uses Token-2022 `Pausable` or frozen-by-default accounts.

This information is factual and provided for transparency only; it is not investment advice.

---

## Local-Currency Roadmap

Slow Money already displays savings goals and progress in the user's local currency via CoinGecko. Next, funding itself should move onto local-currency rails and single-transaction swaps:

- **Mainnet atomic swap + deposit:** Single v0 transaction combining Jupiter Swap V2 `/build` (ExactIn, min-out `otherAmountThreshold`) + Anchor `deposit`, so users can move any wallet token into a jar in one MWA signature *(planned after the hackathon: Jupiter has no devnet liquidity and the program is not on mainnet yet. A read-only size test on mainnet routes fits swap + `deposit` in one v0 transaction, largest 1069 of 1232 bytes; see `docs/TECHNICAL.md`)*.
- **Turkey:** TRY on-ramp → **BiLira (`TRYB`)** → swap into the jar asset once Solana liquidity for `TRYB` is deep enough *(omitted from MVP because `TRYB` returned no Jupiter routes and low daily volume in Dec 2026)*; until then, TRY → USDC via on-ramp partners or local exchanges.
- **Eurozone:** **EURC** as both funding source and jar asset.
- **Brazil:** **BRZ** (majority of supply on Solana) + PIX-connected on-ramps.
- **Mexico:** **MXNe** as liquidity matures.
- **Local-currency deposit guide:** An in-app, step-by-step guide for getting from local currency to the jar asset: buy USDC with TRY on a local exchange, withdraw it to the Seeker wallet over the Solana network, then deposit into the jar. Shown when the wallet has no balance of the jar asset, with a copy-address button.
- **Embedded on-ramp widgets:** In-app funding via partners (e.g. Sphere, Banxa) so users never leave the app.
- **xStocks jars (`SPYx`, `QQQx`):** Token-2022 tokenized equities with UI-layer Scaled UI Amount support and clear disclosure of issuer controls (permanent delegate, transfer hook, regional eligibility).

---

## Test Environment & APK

- **Target device:** Solana Seeker (Android) · **Emulator tested:** Android Pixel 9 (API 35+ AVD) with Fake Wallet / Phantom (MWA)
- **Cluster:** Solana **devnet** (`EXPO_PUBLIC_DEMO_MODE=true`)
- **Devnet Program ID:** [`2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu`](https://explorer.solana.com/address/2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu?cluster=devnet)
- **Live Proxy Health:** <https://slow-money.vercel.app/health>
- **Signed Release APK:** `TODO — add GitHub Release / download link after cutting signed release APK (see docs/RELEASE.md)`
- **Demo Video (≤ 3 min):** `TODO — add public demo video link (see shot list in docs/DEMO.md)`

---

## Not Financial Advice

Slow Money is a self-custodial savings tool and **not financial advice**. Slow Money does not recommend, endorse, or advise purchasing or holding any asset (including USDC, XAUt0, PAXG, or future assets). Users choose their own assets, goals, and withdrawal delays, and assume all smart-contract, market, and token-issuer risks.

---

## License

[MIT](LICENSE)
