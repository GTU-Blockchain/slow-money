# Design brief v3 — Slow Money (for Gemini)

## Why a third pass

Pass 1 ("Quiet Vault", dark + gold) felt busy, and the owner disliked the gold.
Pass 2 (`design/directions/index.html`, A–D) was clean but felt generic: each direction swapped palette and font on the same layout. None made the owner say "yes, this one". Most fintech apps look like this.

What is missing is an **idea**, not another palette. This pass should produce concepts with a point of view, each built around one signature element that only this app could have.

## The product in one paragraph

Slow Money is a Solana Mobile (Seeker) Android app. The user locks part of their crypto into a real asset (USDC, tokenized gold XAUt0/PAXG) inside an on-chain "jar". Each jar has a **withdrawal delay that cannot be shortened after creation** (e.g. 7 or 30 days; minutes in the devnet demo). To take money out, you request a withdrawal, wait out the delay, then withdraw; you can cancel the request anytime. Goals are shown in Turkish lira (TRY) using CoinGecko prices. The emotional core: **friction on purpose**. The app protects you from your impulsive self. It should feel calm, patient and a little proud, not like a trading app.

Audience: Turkish crypto users in their 20s–30s who have watched lira lose value and who trade meme coins too often. Language in the UI: **Turkish**.

## Deliverable

One self-contained file: `design/v3/index.html` (inline CSS; Google Fonts allowed; no build step, no JS frameworks; small vanilla JS only for a direction switcher). Must render well at **412×915 CSS px phone frames** (Seeker-class Android). Do **not** use `100vh`/`vh` units anywhere (the preview tool rejects them); use fixed px frame heights.

Contents:
1. **Three concepts**, each a distinct idea (not a recolor). For each concept give:
   - Name + a one-sentence idea ("the jar is a ___").
   - Its **signature element**: the single visual/interaction that represents the locked delay (see ideas below). It must appear on Home, Jar detail and Countdown.
   - Palette (6–8 semantic tokens with hex, light mode; a dark variant for one concept is welcome), type pairing (Google Fonts; must have tabular figures and Turkish glyphs ş ğ ı İ ç ö ü), radius, spacing scale, icon set (Lucide or Phosphor, one stroke weight).
   - **Four screens** as phone frames:
     a. **Home**: total saved in TRY (big), 2–3 jars with progress to a TRY goal, one jar in "withdrawal requested" state, CoinGecko attribution, "Not financial advice" line.
     b. **Create jar**: name, asset choice (USDC / XAUt0 / PAXG, shown neutrally, no "buy gold" language), TRY goal, delay picker with a clear **"this cannot be shortened later"** warning, deposit amount, primary CTA.
     c. **Jar detail**: balance in token + TRY, goal progress, small 30-day TRY value chart, deposit / request withdrawal actions, the lock rules explained in one line.
     d. **Withdrawal countdown**: time remaining (e.g. "4 gün 06 sa 12 dk"), the cancel option, what happens when it ends; this is the hero moment of the demo.
2. A short **comparison table** (feel, signature element, RN implementation effort, risk).
3. Your **recommendation** with reasons.

## Signature element ideas (pick or invent; each concept uses a different one)

- **Sand / hourglass**: the delay is grains settling; the countdown drains them.
- **Sealed envelope / wax seal**: a jar is a letter to your future self; the request "breaks the seal"; the countdown is postal time.
- **Growing plant / rings**: time adds growth rings; a tree-ring motif shows how long money has stayed untouched.
- **Analog dial / safe combination**: a physical dial that turns slowly; ticks per day.
- **Calendar tear-off / paper ledger**: days as physical paper squares crossed off.
- **Tide / water level**: the jar fills to the goal line; the delay is the tide going out.

Keep the element **simple enough to build in React Native** with `react-native-svg` + Reanimated (shapes, arcs, masks), not illustrations that need an artist.

## Hard constraints

- **No gold or yellow-gold as a brand color** (#D4AF37-ish, amber, mustard). Gold may appear only as the tiny asset dot for XAUt0/PAXG.
- No purple/pink "AI" gradients, no glassmorphism blur stacks, no neon on black, no emoji as icons.
- Avoid the generic fintech look: navy + trust-blue + green-up/red-down cards.
- Calm, not gamified: no confetti, streak flames or casino-like rewards.
- No investment advice in copy: never "altın al", "kazan", "yatırım fırsatı". The user chooses the asset; the app only manages saving and waiting.
- Every screen showing prices: visible "Fiyat verisi: CoinGecko" attribution. Home and Jar detail: "Yatırım tavsiyesi değildir / Not financial advice".
- Realistic Turkish copy and numbers (e.g. "₺48.250 / ₺120.000", "1.250 USDC", "0,42 XAUt0"); Turkish number formatting (dot thousands, comma decimals).
- Accessibility: body text ≥ 16px, contrast ≥ 4.5:1 for text and ≥ 3:1 for icons/controls, tap targets ≥ 48dp, color is never the only state signal (pair with label/icon), 8dp spacing rhythm, respect status bar and gesture area in frames.
- One primary CTA per screen. Clear hierarchy: one dominant number per screen.

## Quality bar

Think of the craft level of apps like Things, Arc, Teenage Engineering, Linear mobile, Revolut Savings Vaults — **without copying any of them**. Details that matter: optical alignment, tabular numerals for money, consistent icon stroke, restrained use of the accent (≤10% of the surface), empty space doing the work, micro-copy that is warm and short.

Before finishing, check yourself against this list and fix anything failing:
- [ ] Three concepts are clearly different in idea, not just color.
- [ ] Each signature element appears on Home, Detail and Countdown.
- [ ] No gold brand color, no vh units, no emoji icons.
- [ ] Turkish copy is natural (have a native speaker's ear: short, friendly, no literal English).
- [ ] Attribution + not-financial-advice present where required.
- [ ] File opens standalone and looks right at 412px frame width.

Also write `design/v3/NOTES.md`: per concept, the tokens, fonts, and how to build the signature element in React Native (which primitives, rough animation spec with durations/easing, reduced-motion fallback).

Do not modify any other files. Do not commit.
