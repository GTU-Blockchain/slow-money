<img src="assets/icon.svg" width="64" height="64" alt="">

# Slow Money

> Your wallet is full of gambles. Slow Money moves a slice of it into real-world assets, and makes it hard to take back.

- **Hackathon:** CoinGecko × Superteam "Long Tail" — **Seeker Mobile Apps with CoinGecko Data**
- **Try it:** [signed Android APK (devnet demo)](https://github.com/GTU-Blockchain/slow-money/releases/tag/v0.1.1) · [demo video](https://youtu.be/Hu3xe8EhglM) · [live proxy health](https://slow-money.vercel.app/health)
- **Devnet program:** [`2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu`](https://explorer.solana.com/address/2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu?cluster=devnet)

---

## Why We Built It

The idea came from Reddit. We went through about 12.7k posts across 93 subreddits, and the same problem kept coming up: saving isn't the hard part, keeping it is.

- **r/personalfinance:** one person asked for *"an app that doesn't allow me to dip into savings"*.
- **r/budget:** banking apps put no friction on pulling money out of savings.
- **r/BitcoinBeginners:** worrying about missing the dip pushes people into impulse buys.
- **r/povertyfinance:** influencers push people toward gambling and day trading.

Only the r/personalfinance line is a direct quote. The other three summarize what we saw across many posts.

Slow Money adds the friction those posts asked for. It doesn't lock everything away for good: you choose the wait, and once it's set on-chain, impulse can't shorten it.

---

## What It Is

Slow Money is a native Android savings-jar app for **Solana Seeker** paired with an on-chain Anchor vault program. Users move a slice of their wallet into user-selected assets — **USDC** or tokenized gold (**XAUt0**, with **PAXG** verified on-chain) — and track goals and progress in their local currency (**TRY / ₺**) powered by CoinGecko market data.

**Core rule:** every jar's withdrawal delay (`delay_seconds`) is **fixed at creation on-chain and cannot be shortened** — there is no instruction, admin backdoor, or UI path to reduce it. Funds sit in a program-derived `Vault` PDA controlled only by the jar owner (`owner`), and `withdraw` succeeds strictly when `now >= withdraw_requested_at + delay_seconds`.

---

## Screenshots

| Home | Create & review | Jar detail | Withdrawal countdown | Wait is over |
|---|---|---|---|---|
| <img src="docs/screenshots/01-home.png" width="160" alt="Home: total saved in lira and a jar with its progress ring"> | <img src="docs/screenshots/02-create-review.png" width="160" alt="Review before creating a jar: the wait can never be shortened"> | <img src="docs/screenshots/03-jar-detail.png" width="160" alt="Jar detail: value in lira, CoinGecko price chart and the steady vs panic card"> | <img src="docs/screenshots/04-countdown.png" width="160" alt="Countdown dial with the CoinGecko what-if comparison"> | <img src="docs/screenshots/05-still-want-it.png" width="160" alt="Still want it? screen after the wait"> |

Real captures from the signed release APK on an Android emulator (devnet, demo mode).

---

## Features

- **On-chain vault with a delay that can't be shortened (`program/`):** Anchor program on devnet with 5 owner-signed instructions: `create_jar`, `deposit`, `request_withdraw`, `cancel_withdraw` and `withdraw`. Uses `token_interface` + `transfer_checked`, so it works with classic SPL (USDC, XAUt0) and Token-2022 (PAXG). 41 program tests on LiteSVM, including real mainnet mint account fixtures.
- **Savings jars in lira:** Home, create, jar detail and wallet screens read jars from the chain and value them in TRY with CoinGecko prices. Goals and progress rings are in ₺.
- **Withdraw slowly:** Requesting a withdrawal starts the jar's fixed countdown (36-tick Lock Dial). While waiting, a "What if you hadn't touched it?" card compares the asset's price then and now from CoinGecko history. You can cancel and keep saving at any time.
- **"Still want it?" reminder:** A local Android notification fires exactly when the wait ends, even with the app closed, and opens the decision screen.
- **Weekly savings reminder:** Opt-in per jar, every Sunday at 19:00, opens the jar.
- **Shareable "Steady vs panic" card:** 90-day CoinGecko OHLC comparison of steady weekly saving vs selling at the bottom, shared through the Android share sheet.
- **Wallet X-Ray:** Read-only breakdown of a wallet (stable/gold vs core vs speculative) from CoinGecko Onchain data, with a prompt to start a jar.
- **Cached proxy (`proxy/`):** Hono on Vercel. Holds every API key, caches CoinGecko responses on the Vercel CDN, rate-limits per IP and forwards an allowlist of Solana RPC methods. It never touches user funds (its single signing exception is `POST /faucet` for worthless devnet test tokens).
- **Tested end to end:** Clean install of the signed release APK: create → deposit → request → notification with the app closed → cancel → withdraw, 10 devnet transactions.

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
| `FAUCET_SECRET_KEY` | Optional 64-byte JSON keypair for the devnet-only `POST /faucet` wallet (disabled if unset) |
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

**In the app (easiest — for judges & testers):** connect Fake Wallet (set to devnet), open **Wallet**, and tap **"Get devnet test tokens"**. The devnet faucet sends **100 USDC**, **0.05 XAUt0**, and **0.05 PAXG** (plus **0.03 SOL** for network fees if the wallet has less than `0.02` SOL). If the faucet's SOL runs low, you can top up devnet SOL from <https://faucet.solana.com>.

**CLI faucet (for developers with the mint authority keypair):** to mint **1000 USDC**, **1 XAUt0**, **1 PAXG**, plus optional devnet SOL up to `0.5` directly to any devnet wallet address:

```bash
cd program && npm run faucet:devnet -- <wallet-address> --sol 0.05
```

*(Note: mint authority for the devnet test mints is held by the program deploy CLI wallet; teammates without that keypair can use the in-app devnet faucet or create their own local devnet mints with `cd program && npm run mints:devnet`.)*

---

## Demo Mode

Production jars enforce **24 hours / 3 days / 7 days** withdrawal delays (capped at 365 days on-chain), and the delay can never be shortened after creation. Because a ≤ 3-minute hackathon demo cannot wait days for an unlock:

- **Minute-scale delays on devnet only:** When `EXPO_PUBLIC_DEMO_MODE=true` and `EXPO_PUBLIC_SOLANA_CLUSTER=devnet`, the app shows a dashed **"Demo / devnet only"** delay picker with **1 min / 3 min / 5 min** presets (matching the devnet program floor of `60` seconds). Demo delays are strictly disabled on `mainnet-beta`, and mainnet program builds raise the on-chain minimum to `86,400` seconds (24 hours) via `--features mainnet`.
- **Devnet stand-in test mints:** Official XAUt0 and PAXG do not exist on Solana devnet, and Jupiter does not provide devnet liquidity. On devnet, deposits use **direct `deposit`** with Slow Money's own 6-decimal devnet test mints while spot prices, TRY rates, and historical charts still come from CoinGecko for the real assets (`usd-coin`, `tether-gold-tokens`, `pax-gold`):
  - **USDC (devnet test mint, SPL):** `HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu`
  - **XAUt0 (devnet test mint, SPL):** `2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6`
  - **PAXG (devnet test mint, Token-2022):** `CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz`
- **Read-only mainnet Wallet X-Ray:** CoinGecko Onchain Wallets only indexes mainnet. In devnet demo mode, Wallet X-Ray displays **read-only mainnet** balances for the connected public key (labeled `Mainnet · read-only`), while jar creation and deposits run on devnet test mints.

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

**Attribution rule:** Every screen displaying prices, TRY conversions, charts, or wallet balances renders visible CoinGecko attribution in the persistent footer — `Powered by CoinGecko API` (also on Wallet X-Ray, which uses CoinGecko Onchain data) linking to CoinGecko, plus inline chart labels (`Last 30 days · CoinGecko`).

---

## How Solana Mobile Is Used

- **Native Android app for Seeker:** Built on the Solana Mobile `expo-kit-minimal` template (Expo + React Native + TypeScript), not a wrapped web app.
- **Seeker Connect and Mobile Wallet Adapter:** `@solana-mobile/seeker-connect-react-native`, `@wallet-ui/react-native-kit` and `@solana/kit` authorize the wallet and sign every transaction (Seed Vault on Seeker, Phantom, or Fake Wallet on an emulator). Private keys never reach the app or the proxy.
- **Every program instruction is signed through MWA:** `create_jar` (creates the jar and its vault and fixes `delay_seconds` for good), `deposit`, `request_withdraw` (starts the countdown), `cancel_withdraw` and `withdraw` (only after the delay).
- **On-device notifications:** The "Still want it?" and weekly reminders are scheduled locally with exact alarms. No push server, and no server learns about your jars.

---

## Architecture

```text
Android App (Solana Seeker) ──MWA (Seeker Connect)──> Wallet (Seed Vault / Phantom / Fake Wallet)
        │
        ├──> Proxy (Hono / Vercel; API keys live here only) ──> CoinGecko API (cached)
        │       https://slow-money.vercel.app                └─> Solana RPC allowlist (uncached)
        │
        └──(MWA-signed v0 tx via RPC)──> Anchor Program (Slow Money Vault PDA)
                                         Devnet: 2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu
```

| Component | Path | Responsibility & Stack |
|---|---|---|
| **Mobile App** | `app/` | Native Android UI (Expo + React Native + TypeScript), Seeker Connect / MWA wallet sessions, local jar metadata (`name`, TRY goal), transaction building (`@solana/kit`), local notifications |
| **Anchor Program** | `program/` | Rust + Anchor (`anchor-spl::token_interface`), `Jar` PDA (`["jar", owner, jar_id]`) and `Vault` token PDA (`["vault", jar]`), non-shortenable `delay_seconds`, SPL + Token-2022 `transfer_checked`. **Devnet Program ID:** `2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu` |
| **Proxy** | `proxy/` | Node + TypeScript (Hono), deployed on Vercel (`https://slow-money.vercel.app`). Holds all API keys (`COINGECKO_API_KEY`, `JUPITER_API_KEY`, `SOLANA_RPC_URL`, optional devnet-only `FAUCET_SECRET_KEY`), enforces per-IP rate limits and CoinGecko TTL caching, and never touches user funds (only `POST /faucet` signs devnet test-token transfers). Contract synced in [docs/proxy-api.md](docs/proxy-api.md) and `proxy/src/contract.ts`. |
| **Design & Docs** | `design/`, `docs/` | UI design system ([design/DESIGN.md](design/DESIGN.md)), proxy contract ([docs/proxy-api.md](docs/proxy-api.md)), demo script ([docs/DEMO.md](docs/DEMO.md)), development guide ([docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)) |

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

- **Mainnet atomic swap + deposit:** Single v0 transaction combining Jupiter Swap V2 `/build` (ExactIn, min-out `otherAmountThreshold`) + Anchor `deposit`, so users can move any wallet token into a jar in one MWA signature *(planned after the hackathon: Jupiter has no devnet liquidity and the program is not on mainnet yet. A read-only size test on mainnet routes fits swap + `deposit` in one v0 transaction, largest 1069 of 1232 bytes)*.
- **Turkey:** TRY on-ramp → **BiLira (`TRYB`)** → swap into the jar asset once Solana liquidity for `TRYB` is deep enough *(omitted from MVP because `TRYB` returned no Jupiter routes and low daily volume in Dec 2026)*; until then, TRY → USDC via on-ramp partners or local exchanges.
- **Eurozone:** **EURC** as both funding source and jar asset.
- **Brazil:** **BRZ** (majority of supply on Solana) + PIX-connected on-ramps.
- **Mexico:** **MXNe** as liquidity matures.
- **Local-currency deposit guide:** An in-app, step-by-step guide for getting from local currency to the jar asset: buy USDC with TRY on a local exchange, withdraw it to the Seeker wallet over the Solana network, then deposit into the jar. Shown when the wallet has no balance of the jar asset, with a copy-address button.
- **Embedded on-ramp widgets:** In-app funding via partners (e.g. Sphere, Banxa) so users never leave the app.
- **xStocks jars (`SPYx`, `QQQx`):** Token-2022 tokenized equities with UI-layer Scaled UI Amount support and clear disclosure of issuer controls (permanent delegate, transfer hook, regional eligibility).

---

## Test Environment & APK

- **Signed release APK:** [v0.1.1 on GitHub Releases](https://github.com/GTU-Blockchain/slow-money/releases/tag/v0.1.1) (arm64, 48 MB, devnet + demo mode). Signing certificate SHA-256: `1F:E4:AA:CC:63:27:33:47:98:06:F1:73:10:26:F8:46:3D:33:22:B9:B8:CA:5E:FB:1F:09:01:74:6F:54:1B:D4`
- **To try it:** install an MWA wallet (Seed Vault on Seeker, Phantom, or [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter) on an emulator) set to devnet, connect it in Slow Money, open **Wallet** and tap **"Get devnet test tokens"** (sends test tokens plus a little SOL for fees; if the faucet SOL runs low, use <https://faucet.solana.com>), then create a jar with a 1-minute wait.
- **Tested on:** Android emulator (API 35+, arm64) with Fake Wallet; target device Solana Seeker.
- **Cluster:** Solana devnet, demo mode on (`EXPO_PUBLIC_DEMO_MODE=true`).
- **Devnet program:** [`2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu`](https://explorer.solana.com/address/2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu?cluster=devnet)
- **Live proxy:** <https://slow-money.vercel.app/health>

### Demo video

**[Watch on YouTube](https://youtu.be/Hu3xe8EhglM)** (1:39). It covers the Reddit problem we started from, then the full flow on devnet in demo mode: connect with Mobile Wallet Adapter, create a jar with a 1-minute wait, deposit, request a withdrawal, the countdown and "Still want it?" notification, and withdraw.

---

## Not Financial Advice

Slow Money is a self-custodial savings tool and **not financial advice**. Slow Money does not recommend, endorse, or advise purchasing or holding any asset (including USDC, XAUt0, PAXG, or future assets). Users choose their own assets, goals, and withdrawal delays, and assume all smart-contract, market, and token-issuer risks.

---

## License

[MIT](LICENSE)
