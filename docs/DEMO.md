# Slow Money — Demo Video Script (≤ 3 Minutes)

Shot list and narration script for the **CoinGecko × Superteam "Long Tail" (Seeker Mobile Apps)** hackathon demo video.

- **Target length:** **2:45** (2:55 with the optional Wallet X-Ray shot) — strictly under **3:00**.
- **Language:** English (matching the v1 app UI; monetary amounts display in `₺` with Turkish formatting per `design/DESIGN.md`).
- **Mode:** Live on **Solana devnet** with `EXPO_PUBLIC_DEMO_MODE=true` (`1 min (Demo)` withdrawal wait so the entire lock → countdown → unlock cycle happens live inside the video, with a brief optional cut to Wallet X-Ray during the wait).
- **Copy rule:** Neutral, non-advisory voiceover. Never say "buy gold" or "buy stocks"; emphasize that the user chooses the asset and Slow Money enforces the wait.

---

## Pre-Recording Checklist

Run through every item before hitting record:

- [ ] **Environment flags (`app/.env` or release APK config):**
  - `EXPO_PUBLIC_SOLANA_CLUSTER=devnet`
  - `EXPO_PUBLIC_DEMO_MODE=true`
  - `EXPO_PUBLIC_USE_MOCKS=false` *(live CoinGecko prices & charts via proxy)*
  - `EXPO_PUBLIC_SIMULATE_ONLY=false` *(broadcast real devnet transactions)*
  - `EXPO_PUBLIC_PROXY_URL=https://slow-money.vercel.app` *(or local `http://10.0.2.2:8787`)*
  - `EXPO_PUBLIC_PROGRAM_ID=2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu`
- [ ] **Proxy live & healthy:** Verify `curl -sS https://slow-money.vercel.app/health` returns `"coingecko": true` (and verify `/cg/prices?ids=usd-coin,tether-gold-tokens&vs=usd,try` + `/cg/market-chart?id=tether-gold-tokens&vs=try&days=30` return `200`). If recording the optional Wallet X-Ray shot live, confirm `/cg/wallet` returns `200` for the demo address (requires Analyst+ key in Vercel) — otherwise use a mock/sample mainnet address and disclose it.
- [ ] **Wallet & faucet funded:**
  - Single active MWA wallet on the emulator / Seeker (Phantom or Fake Wallet; disable any second wallet so Android's chooser does not stall MWA).
  - Fund the demo wallet on devnet:
    ```bash
    cd program && npm run faucet:devnet -- <demo-wallet-address> --sol 0.05
    ```
  - Confirm the wallet holds devnet SOL (for rent/fees) and devnet test mint balances (`1000 USDC`, `1 XAUt0`, `1 PAXG`).
- [ ] **Clean starting state:** Disconnect the wallet in-app (or start fresh with 0 jars so `Onboarding` → `HomeEmpty` is clean). Alternatively, if showing an existing jar on `Main`, keep only 1 clean jar and avoid clutter.
- [ ] **Android notifications enabled:** Grant notification permission to Slow Money on the emulator / Seeker, turn off Do Not Disturb, and run a 1-minute dry run first to confirm the `"Still want it?"` local notification fires on time while the app is open or backgrounded.
- [ ] **Visual hygiene:** Set phone/emulator to Dark theme (matches v4 primary board, or Light if preferred — keep consistent), hide debug toasts/overlays, enable "Show taps" if helpful, set clean status bar (full battery, quiet notifications).
- [ ] **Mandatory disclosures visible:** Confirm `Devnet · Demo` pill, `Powered by CoinGecko API` attribution footer, and `Not financial advice` text are clearly legible in the recording frame.
- [ ] **Timing & voiceover:** Record screen cleanly in one continuous flow (speeding up only wallet-approval spinner dead air by 1.5× if needed, never faking the on-chain unlock). Keep total video ≤ 3:00.

---

## Shot List (Total: 2:45 core · 2:55 with optional Wallet X-Ray)

Screen names below match the **UI Design v4** boards in [`design/DESIGN.md`](../design/DESIGN.md).

### Shot 1 — Open App & Core Premise (`0:00 – 0:18`, 18 s)
- **v4 Screen:** `Onboarding` (`Onboarding.dc.html`)
- **What is on screen:** App launches on Android emulator / Seeker showing the Slow Money wordmark, `Devnet · Demo` status pill, the 24-tick idle Lock Dial (`"3 days until it comes back"`), the 3 product value rows, primary `"Connect wallet"` CTA, and `"Mobile Wallet Adapter · Not financial advice"` caption.
- **Narrator:** *"Your crypto wallet makes it easy to gamble and hard to keep savings. Slow Money is an on-chain savings jar for Solana Seeker: you move a slice into assets you choose behind a withdrawal delay that cannot be shortened — not even by you."*
- **Setup beforehand:** Fresh/disconnected app state; `EXPO_PUBLIC_DEMO_MODE=true`, `EXPO_PUBLIC_USE_MOCKS=false`, `EXPO_PUBLIC_SIMULATE_ONLY=false`.

### Shot 2 — Connect Wallet via MWA (`0:18 – 0:32`, 14 s)
- **v4 Screen:** `Onboarding` → MWA wallet sheet → `HomeEmpty` (`HomeEmpty.dc.html`)
- **What is on screen:** User taps `"Connect wallet"`. Seeker Connect / MWA opens Fake Wallet (or Phantom / Seed Vault) for session authorization; user approves. App lands on `HomeEmpty` showing `₺0`, `"No jars yet"`, the 18-tick `+` Lock Dial, neutral `USDC` / `XAUt0` / `PAXG` pills, `"You choose the asset. We only hold the wait."`, and the persistent `Powered by CoinGecko API · Not financial advice` footer.
- **Narrator:** *"Connect through Seeker Connect and Mobile Wallet Adapter — keys never leave your wallet. Goals are tracked in your local currency with CoinGecko data, while our Anchor vault enforces the wait on-chain."*
- **Setup beforehand:** Single active MWA wallet funded via `cd program && npm run faucet:devnet -- <address> --sol 0.05`.

### Shot 3 — Create a Jar with Devnet Demo Delay (`0:32 – 0:58`, 26 s)
- **v4 Screens:** `CreateJar` (`CreateJar.dc.html`, Step 1 of 2) → `ReviewSign` (`ReviewSign.dc.html`, Step 2 of 2)
- **What is on screen:**
  1. Tap `"Create your first jar"` → `CreateJar`. Enter Name: `"Laptop"` and Goal in lira: `"40.000"` (live CoinGecko TRY conversion hint updates beneath the field).
  2. Select `XAUt0` (or `USDC`) in the neutral 3-column `"Save in"` picker.
  3. Point briefly at the production wait presets (`24 hours` / `3 days` / `7 days`), then select **`1 min`** inside the dashed `"Demo / devnet only"` box. Highlight the immutability callout (*"This can't be shortened later."*).
  4. Tap `"Review"` → `ReviewSign`. Briefly linger on the ledger row **`Can it be shortened? Never`**, tick the affirmation checkbox, tap `"Sign and create jar"`, and approve `create_jar` in MWA.
- **Narrator:** *"Let's open a Laptop jar with a 40,000 lira goal in XAUt0. Production jars lock for 24 hours, 3 days, or 7 days. On devnet we enable demo mode with minute-scale delays and test mints so you can watch the full lock live. Once signed, that delay can never be shortened."*
- **Setup beforehand:** Live proxy (`EXPO_PUBLIC_USE_MOCKS=false`) serving `/cg/prices` and `/cg/fiat` so the TRY conversion hint is live; `EXPO_PUBLIC_DEMO_MODE=true` so the `1 min` demo preset appears.

### Shot 4 — Deposit into the Vault (`0:58 – 1:18`, 20 s)
- **v4 Screens:** `JarDetail` (`JarDetail.dc.html`) → `Deposit` (`Deposit.dc.html` sheet) → `DepositDone` (`DepositDone.dc.html` sheet)
- **What is on screen:**
  1. App opens `JarDetail` showing the fixed-wait banner and the CoinGecko price card (`7D`/`30D` sparkline, `"Powered by CoinGecko API"`).
  2. Tap `"+ Deposit"` → `Deposit` bottom sheet slides up. Tap a preset (e.g. `0.25 XAUt0` or `100 USDC`), showing the live TRY estimate and goal-projection bar.
  3. Tap `"Deposit …"` → approve `deposit` in MWA → `DepositDone` receipt confirms with sage checkmark, updated TRY progress, and on-chain Solana Explorer transaction signature. Tap `"Done"`.
- **Narrator:** *"One tap to deposit directly into the jar's program-derived vault PDA. Our Anchor program uses `token_interface` and `transfer_checked`, supporting both SPL and Token-2022 assets. Live progress updates immediately in lira."*
- **Setup beforehand:** Wallet holds devnet test mint balance from `faucet:devnet` and enough devnet SOL for rent + fees.

### Shot 5 — Request Withdrawal (`1:18 – 1:34`, 16 s)
- **v4 Screens:** `JarDetail` → `RequestWithdraw` (`RequestWithdraw.dc.html`)
- **What is on screen:**
  1. From `JarDetail`, tap `"Request withdrawal"` → `RequestWithdraw`.
  2. Select `All` (or `50%`). Show the 12-tick `LockDial` preview, unlock timestamp, `"You can cancel anytime. You can't skip the wait."`, and the bell reminder note.
  3. Tap `"Start the 1-min wait"` and sign `request_withdraw` in MWA.
- **Narrator:** *"Now imagine an impulse hits and I want the money back. Requesting a withdrawal writes a timestamp on-chain and starts the clock. Until it runs out, the program rejects any withdraw attempt."*
- **Setup beforehand:** `EXPO_PUBLIC_SIMULATE_ONLY=false` so `request_withdraw` writes `withdraw_requested_at` on devnet and schedules the local Android notification for `+60s`.

### Shot 6 — Live Countdown & "What If You Hadn't Touched It?" (`1:34 – 2:00`, 26 s)
- **v4 Screen:** `Countdown` (`Countdown.dc.html`)
- **What is on screen:**
  1. App shows `Countdown` with the 244px 36-tick `LockDial` ticking down live (elapsed ticks fading from clay to muted) and the dashed, padlock-disabled `"Withdraw · locked until …"` button at the bottom.
  2. Scroll slightly to highlight the **`"What if you hadn't touched it?"`** card powered by CoinGecko `/cg/market-chart` — comparing value deposited vs. value today with the 56px sparkline and positive/actual lira delta (`"XAUt0 in lira · CoinGecko"`).
  3. Note `"Cancel and keep saving"` is always available.
- **Narrator:** *"While the dial counts down, Slow Money uses CoinGecko historical data to show what happens if you leave the jar alone — turning a cooling-off window into perspective. Notice the Withdraw button is locked both in the UI and on-chain."*
- **Setup beforehand:** Live proxy serving `/cg/market-chart` (`EXPO_PUBLIC_USE_MOCKS=false`). Keep this screen visible long enough to see at least a couple of dial ticks advance.

### Shot 7 *(Optional — fits inside the 1-min wait)* — Wallet X-Ray (`2:00 – 2:14`, 14 s)
- **v4 Screens:** `Wallet` (`Wallet.dc.html`) → `XRay` (`XRay.dc.html`)
- **What is on screen:** Navigate back briefly during the remaining countdown (or show as a short B-roll cut) to `Wallet` → tap `"Wallet X-Ray · mainnet, read-only"` → `XRay` screen with `"Mainnet · read-only"` pill, 3-segment stacked bar (stable/gold vs. core vs. speculative), PnL context, `"Start a jar with ₺…"` CTA, and `"Powered by CoinGecko API"` footer.
- **Narrator:** *"Optional bonus while we wait: Wallet X-Ray calls CoinGecko Onchain Wallets to show a read-only mainnet breakdown of what your wallet actually holds — so you can spot how much is sitting in speculative tokens and move a slice into a jar."*
- **Setup beforehand:** Proxy deployed with PR #13 routes (`/cg/wallet`, `/cg/wallet-pnl`) and CoinGecko Analyst+ key set in Vercel; connected wallet (or demo sample address) has mainnet holdings. **If cutting this shot**, stay on `Countdown` or trim 10–15 s of countdown dead air to finish at ~2:35.

### Shot 8 — Notification: "Still Want It?" (`2:14 – 2:24`, 10 s)
- **v4 Screen:** Android home / notification shade → tap notification → `StillWant` (`StillWant.dc.html`)
- **What is on screen:** Background the app for the last ~5 seconds of the 1-minute timer (or stay on `Countdown` as the timer hits `00:00`). Android's local scheduled notification drops down: **"Still want it? Your Laptop jar wait is over."** Tap the notification to jump straight to `StillWant`.
- **Narrator:** *"When the wait ends, a local Android notification — no push backend required — asks one quiet question: Still want it?"*
- **Setup beforehand:** Android notification permissions granted; local alarm scheduled when `request_withdraw` succeeded in Shot 5.

### Shot 9 — Unlock Decision: Withdraw or Cancel & Close (`2:24 – 2:55`, 31 s)
- **v4 Screen:** `StillWant` (`StillWant.dc.html`) → MWA approval → `JarDetail` / `Main`
- **What is on screen:**
  1. `StillWant` shows all 36 Lock Dial ticks turned sage green (`"Wait is over"`), `"Still want it?"` headline, `"Worth when you asked"` vs. `"Worth now"` comparison card, primary `"Keep saving"` (`cancel_withdraw`), and secondary `"Withdraw …"` (`withdraw`).
  2. Demonstrate the final on-chain action:
     - **Recommended path (proves on-chain unlock):** Tap `"Withdraw …"`, sign `withdraw` in MWA, show the tokens returned from the Vault PDA back to the wallet and updated `Main` balance (mentioning that tapping `"Keep saving"` instead calls `cancel_withdraw` and keeps funds locked).
     - *(Alternative path: tap `"Keep saving"` to call `cancel_withdraw` and show the jar back in locked savings mode — pick whichever best matches the live state, or call out both options clearly.)*
  3. End on `Main` (or title card) with `Powered by CoinGecko API · Not financial advice` and the repo / devnet program ID overlay.
- **Narrator:** *"Now the choice is calm and deliberate: tap 'Keep saving' to cancel the request and keep the jar locked, or tap 'Withdraw' to sign the on-chain release now that the delay has elapsed. Slow Money — your assets, your goals in your currency, and a wait you can't cheat. Not financial advice."*
- **Setup beforehand:** Confirm `now >= withdraw_requested_at + 60` before tapping `"Withdraw …"` so the devnet transaction confirms cleanly on the first try.

---

## Fallback Plan (If Live Network Stalls)

- **Devnet RPC lag:** If devnet confirmation takes > 5 s during recording, trim only the wallet-confirmation spinner in editing and keep the transaction signature / Explorer verification visible.
- **Wallet X-Ray unavailable:** Skip Shot 7 cleanly; the core flow (Shots 1–6, 8–9) stands on its own at ~2:35–2:45.
- **Mock vs. Live rule:** Never record on-chain shots with `EXPO_PUBLIC_USE_MOCKS=true` or `EXPO_PUBLIC_SIMULATE_ONLY=true` unless explicitly labeled as mock mode; the submission video should run live against devnet + the deployed Vercel proxy.
