<img src="assets/icon.svg" width="64" height="64" alt="">

# Slow Money

> Your wallet is full of gambles. Slow Money moves a slice of it into gold and stocks, and makes it hard to take back.

An on-chain savings jar for Solana Seeker: lock part of your crypto into real-world assets (USDC, tokenized gold) behind a withdrawal delay you can't shorten. Goals and progress are shown in your local currency with CoinGecko data.

- **Track:** Seeker Mobile Apps with CoinGecko Data
- **Status:** Work in progress. See [docs/idea.md](docs/idea.md) and [docs/TECHNICAL.md](docs/TECHNICAL.md) for the full concept and architecture.

## Monorepo Layout

```text
app/       Expo + React Native + TypeScript Android app (expo-kit-minimal, MWA)
program/   Anchor program (on-chain Jar & Vault PDA with non-shortenable delay)
proxy/     Node + TypeScript (Hono) proxy (Vercel-ready; API keys live here only)
docs/      idea.md, TECHNICAL.md, TODO.md, DEVELOPMENT.md, proxy-api.md, RELEASE.md
scripts/   doctor.sh local environment checks
```

## Quickstart

```bash
npm run install:all
npm run doctor
npm run typecheck && npm run lint && npm test
```

1. Copy env templates (never commit real `.env` files or put API keys in `app/`):
   ```bash
   cp app/.env.example app/.env
   cp proxy/.env.example proxy/.env
   ```
2. Start the proxy locally (`http://localhost:8787`):
   ```bash
   npm run dev:proxy
   ```
3. Build and run the Android dev client on an emulator with Fake Wallet or Phantom (Expo Go is not supported by MWA):
   ```bash
   cd app && npm run android
   ```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for full emulator, MWA wallet, devnet SOL, and Anchor setup instructions.

## Demo Mode

Production jars enforce **24h / 3d / 7d** withdrawal delays that cannot be shortened on-chain. Because a 3-minute hackathon demo cannot wait days for an unlock, **devnet demo mode** (`EXPO_PUBLIC_DEMO_MODE=true` on `devnet`) exposes **1 / 3 / 5 minute** delay presets (matching the devnet program minimum of 60 seconds). Demo delays are disabled on `mainnet-beta`, and mainnet program builds raise the on-chain minimum via `--features mainnet`.

On devnet, **USDC**, **XAUt0**, and **PAXG** are represented by Slow Money's own devnet test mints (stand-ins for testing deposits and withdrawals; prices still come from CoinGecko for the real assets). To fund a devnet wallet with test tokens (1000 USDC, 1 XAUt0, 1 PAXG, and optionally `--sol 0.05`):

```bash
cd program && npm run faucet:devnet -- <address>
```

## Market Data & Attribution

Live spot prices, TRY conversion rates, historical series ("what if you hadn't withdrawn"), and OHLC data are fetched exclusively through `proxy/` using the CoinGecko API with mandatory TTL caching. Every screen displaying market data shows visible CoinGecko attribution.

## License

[MIT](LICENSE)

---

_Not financial advice. Slow Money does not recommend or advise purchasing any asset; users choose their own assets and withdrawal delays._
