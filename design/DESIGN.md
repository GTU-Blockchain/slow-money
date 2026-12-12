# Slow Money — UI Design v4 Implementation Spec

Implementation spec for **UI design v4** ("Quiet Vault, calmer, no gold") on Expo / React Native (Solana Seeker Android). Older design passes live in `design/archive/` and are no longer valid.

---

## 1. Source of Truth

- **Live interactive canvas (open in browser):** <https://claude.ai/artifact/HAy2d4J1h8hx685eYafSJU>
- **Board index & token notes:** [`design/v4/canvas.json`](v4/canvas.json) (13 screens × Dark and Light pages, `390 × 844` reference frame)
- **React Native tokens (copy directly into the app):** [`design/v4/theme.ts`](v4/theme.ts)
- **Machine-readable tokens:** [`design/tokens.json`](tokens.json)
- **Screen HTML sources:** `design/v4/screens/*.dc.html` (dark) and `*Light.dc.html` (light)

> **Note on `.dc.html` files:** These files depend on the Design Canvas runtime (`support.js` and `<x-dc>`) and are **not standalone HTML pages**. Preview them through the live canvas link above, or read their markup/inline CSS directly in the repo for exact measurements and copy.

---

## 2. Theme

- The app ships both `dark` and `light` palettes from `design/v4/theme.ts` and follows the phone's OS setting via React Native's `useColorScheme()`:
  ```ts
  export function useTheme(): Theme {
    return useColorScheme() === "light" ? light : dark;
  }
  ```
- **No in-app theme toggle in v1.**

---

## 3. Color Roles

Exact hex values come from `design/v4/theme.ts` and `design/tokens.json` (never alter a hex value):

| Token | Dark | Light | Role |
|---|---|---|---|
| `bg` | `#0F0E0C` | `#F4F0E8` | Screen canvas |
| `surface` | `#181613` | `#FFFDF9` | Cards, inputs, bottom sheet, segmented control track |
| `surface2` | `#211E1A` | `#ECE6DA` | Raised callouts, active segments/presets, pills, wallet icon button |
| `line` | `#2C2823` | `#E2DACC` | Card borders, row dividers, footer top divider |
| `line2` | `#3A352E` | `#D3C9B8` | Input/secondary button borders, progress tracks, elapsed dial ticks, sheet handle |
| `ink` | `#F3EEE4` | `#1C1915` | Primary text, primary button fill, selected asset card border |
| `ink2` | `#C4BCAE` | `#4A443B` | Secondary text, icon strokes, sparkline path, X-Ray core segment |
| `muted` | `#958C7E` | `#6B6356` | Labels, helper text, footer, disabled withdraw button |
| `dim` | `#4A443B` | `#CFC5B3` | Decorative idle lock dial ticks (Welcome & Home empty) |
| `onInk` | `#14120F` | `#FFFDF9` | Text/icons inside primary (`ink`-filled) buttons |
| `progress` | `#9DC7A4` | `#3F7A55` | Sage — goal progress arcs, connected dot, deposit check, unlocked dial, positive lira delta |
| `waiting` | `#E08A6C` | `#B4502F` | Clay — active countdown dial ticks, pending withdrawal ring/status, `Devnet · Demo` dot, `Never` warning, Disconnect text |
| `coingecko` | `#8DC63F` | `#5E9A1F` | CoinGecko attribution dot only (no logo artwork) |
| `asset.USDC` | `#7FA6DB` | `#3F72B8` | Asset dot only (never tinted card backgrounds) |
| `asset.XAUt0` | `#C9A85E` | `#A88838` | Asset dot only |
| `asset.PAXG` | `#B39470` | `#8E7350` | Asset dot only |

---

## 4. Typography Roles

Load via `expo-font` (installed in `app/package.json`) with tabular numerals (`fontVariant: ['tabular-nums']`) on all numeric strings.

| Role | Family (`theme.ts`) | Weights | Sizes seen in v4 | Usage |
|---|---|---|---|---|
| **Display** | `Fraunces` (`display`) | `400`, `500` | `56/64` (Home total), `52/58` (Deposit/Withdraw amount), `40/46` (Jar Detail value), `38/44` (`Still want it?`), `36/42` (Onboarding H1), `34/40` (Review jar name / Onboarding `3 days`), `32/38` (Deposit done), `30/36` (X-Ray H1), `26/32` (Empty title), `24` (X-Ray total), `22` (Price / counterfactual), `20` (Wordmark / small dial `3d`) | Hero TRY totals, headlines, emotional checkpoints |
| **UI** | `PlusJakartaSans` (`ui`) | `400`, `500`, `600`, `700` | `18` (Section/sheet titles), `17` (Text inputs), `16` (Header titles, card titles, primary buttons, lead body), `15` (Review rows, asset titles, segment labels, X-Ray rows), `14` (Body, helper, wallet/activity rows, preset buttons), `13` (Field/section labels, progress %, subtitles), `12` (Pills, badges, captions, attribution footer) | All chrome, forms, lists, buttons, helper copy |
| **Mono** | `JetBrainsMono` (`mono`) | `400`, `500` | `28` `500` (Countdown clock `2d 14h 38m`), `22` (Wallet address `6acM…pZBb`), `14` (Program ID `2HZf…y9pu`, tx signature `4kP9…x8Rm`), `13` (Raw token balance `987,65 USDC`) | On-chain IDs, raw token balances, live countdown clock |

### Spacing, Radius & Touch Targets

All layout values are read from the v4 screen CSS and mirrored in `design/tokens.json`:

- **Screen frame:** `paddingHorizontal: 20`, `paddingVertical: 16`, vertical stack `gap: 16` (wrap in `SafeAreaView` + `ScrollView` where forms or smaller screens need scroll).
- **Radii (`theme.ts`):** `field: 14` (inputs, buttons, callouts, asset cards, segmented containers), `card: 18` (cards, jar cards), `sheet: 24` (bottom sheet top corners). Component-level radii from CSS: `pill: 999`, `preset: 12`, `segment: 11`, `timeframe: 9`.
- **Card & list rhythm:** standard card `padding: 16` (`12` vertical on key-value ledger cards, `20` on empty vault card); jar cards `padding: 14px 16px` with `10px` list gap; CTA stacks `gap: 10`.
- **Touch targets:** primary/secondary buttons and text inputs are `52px` tall; header bar, back button, wallet button, copy button, and preset chips are `44px` (`≥ 44dp`). Add `hitSlop` on the `24px`-tall `Data by CoinGecko` footer link so its touch target reaches `44dp`.

---

## 5. Signature Component: Lock Dial

The lock dial is the visual signature of Slow Money: radial ticks around a circle representing slices of the wait. As time passes, ticks fade clockwise from 12 o'clock.

### Exact Specs from the v4 Screens

| Screen | State | Diameter | Ticks | Inner → Outer `r` (Length) | Stroke | Colors (Dark / Light) | Center Content |
|---|---|---|---|---|---|---|---|
| `Countdown.dc.html` | Active wait | `244 × 244` | **36** (every 10°, clockwise from 12 o'clock) | `102 → 118` (`16px`) | `3px`, round cap | Elapsed: `line2` (`#3A352E` / `#D3C9B8`) · Remaining: `waiting` (`#E08A6C` / `#B4502F`) | `"Unlocks in"` (`13px` `muted`), mono timer (`28px` `500` `ink`), unlock timestamp (`13px` `ink2`) |
| `StillWant.dc.html` | Unlocked | `196 × 196` | **36** | `80 → 94` (`14px`) | `3px`, round cap | All 36: `progress` (`#9DC7A4` / `#3F7A55`) | Unlocked padlock (`30px`) + `"Wait is over"` (`13px` `600`, `progress`) |
| `RequestWithdraw.dc.html` | Preview | `88 × 88` | **12** | `31 → 40` (`9px`) | `2.5px`, round cap | All 12: `waiting` (`#E08A6C` / `#B4502F`) | `"3d"` (`20px` Fraunces `ink`) |
| `Onboarding.dc.html` | Idle hero | `176 × 176` | **24** | `72 → 84` (`12px`) | `2.5px`, round cap | All 24: `dim` (`#4A443B` / `#CFC5B3`) | Padlock (`26px` `ink2`), `"3 days"` (`34px` Fraunces), `"until it comes back"` (`12px` `muted`) |
| `HomeEmpty.dc.html` | Empty motif | `132 × 132` | **18** | `52 → 62` (`10px`) | `2.5px`, round cap | All 18: `dim` (`#4A443B` / `#CFC5B3`) | `+` icon (`28px` `ink2`) |

In `Countdown.dc.html`, the mockup shows 5 elapsed ticks (`line2`) and 31 remaining ticks (`waiting`). Compute `elapsedTicks = Math.min(36, Math.floor((elapsed / totalDelay) * 36))`; ticks `0 .. elapsedTicks - 1` use `line2`, ticks `elapsedTicks .. 35` use `waiting`.

### React Native Build Note

- Install `react-native-svg` (`npx expo install react-native-svg`; `react-native-reanimated` 4.7 is already installed in `app/package.json`).
- Render a single `<Svg width={size} height={size} viewBox="0 0 size size">` with `count` `<Line strokeLinecap="round" />` elements positioned at `angle = (i / count) * 2π - π / 2` from `rInner` to `rOuter`.
- Use `Animated.createAnimatedComponent(Line)` from Reanimated to crossfade a tick's `stroke` (or `opacity`) smoothly with `withTiming` (~300–450ms) when a slice elapses, and transition all 36 ticks to `progress` when `now >= unlockAt`.
- **Reduced motion fallback:** check `useReducedMotion()` from `react-native-reanimated`; when enabled, update tick stroke colors immediately on slice/completion boundaries with no animated transitions.

---

## 6. Screen-by-Screen Map

Every dark file has a matching `*Light.dc.html` sibling with identical structure and light tokens.

| # | Screen file (`design/v4/screens/`) | App route | Status | Key components & states |
|---|---|---|---|---|
| 01 | `Onboarding.dc.html` | `app/app/index.tsx` (disconnected gate) or `app/app/onboarding.tsx` | Existing gate / **new** optional route | Top wordmark + `Devnet · Demo` chip, `LockDial` (176px, 24 ticks), Fraunces headline, 3 icon+copy rows, primary `"Connect wallet"` CTA, MWA + NFA caption |
| 02 | `Main.dc.html` | `app/app/index.tsx` | Existing (jars > 0) | Top bar (`Slow Money`, `Devnet · Demo`, 44px Wallet icon button), Fraunces `56px` `"Total saved"`, `JarCard` list (normal `progress` ring vs pending `waiting` ring + `"Withdrawal unlocks in …"`), primary `"+ New jar"`, `AttributionFooter` |
| 03 | `HomeEmpty.dc.html` | `app/app/index.tsx` | Existing (jars = 0) | Same top bar, `₺0` / `"No jars yet"`, empty card with `LockDial` (132px, 18 ticks, `+`), 3 neutral `AssetPill`s, `"You choose the asset. We only hold the wait."`, primary `"Create your first jar"`, `AttributionFooter` |
| 04 | `Wallet.dc.html` | `app/app/wallet.tsx` | Existing | Back header, connected card (sage dot, mono address, 44px copy button), network/demo/program ledger card, devnet test token balances with asset dots + SOL fees, `"Wallet X-Ray · mainnet, read-only"` link row, `waiting`-colored `"Disconnect wallet"`, `AttributionFooter` |
| 05 | `XRay.dc.html` | `app/app/xray.tsx` | **New** | Back header + `"Mainnet · read-only"` pill, `"What your wallet holds"`, breakdown card (14px 3-segment stacked bar: `progress` / `ink2` / `waiting` + 3 legend rows), raised `surface2` 10%-speculative prompt, primary `"Start a jar with ₺…"`, `AttributionFooter` (`Data by CoinGecko Onchain`) |
| 06 | `CreateJar.dc.html` | `app/app/jars/create.tsx` | Existing (Step 1 of 2) | Back header + `"Step 1 of 2"`, `"Name"` & `"Goal in lira"` fields + live token conversion hint, 3-col `"Save in"` picker (`USDC`, `XAUt0`, `PAXG`; `2px solid ink` + check on selected), `"Withdrawal wait"` segmented control (`24 hours` / `3 days` / `7 days`) + dashed `"Demo / devnet only"` box (`1 min` / `3 min` / `5 min`, demo-mode only), raised immutability callout, primary `"Review"`, `AttributionFooter` |
| 07 | `ReviewSign.dc.html` | `app/app/jars/create.tsx` | Existing (Step 2 of 2) | Back header + `"Step 2 of 2"`, asset pill + Fraunces jar title, 7-row summary card (`Can it be shortened?` -> bold `waiting` **`Never`**, PDA vault, rent), affirmation checkbox (`"I understand every withdrawal…"`), primary `"Sign and create jar"` + `"Opens your wallet to sign create_jar"`, `AttributionFooter` |
| 08 | `JarDetail.dc.html` | `app/app/jars/[id]/index.tsx` | Existing | Back header + jar name + `Devnet · Demo`, `ProgressRing` (`116px`) + TRY value (`40px` Fraunces) + mono token balance + goal remaining, raised fixed-wait banner, CoinGecko price card (`7D`/`30D` toggle + 72px sparkline SVG), primary `"+ Deposit"` + secondary `"Request withdrawal"`, `"Activity"` rows, `AttributionFooter` |
| 09 | `Deposit.dc.html` | `app/app/jars/[id]/index.tsx` | Existing (bottom sheet modal) | Dimmed (`opacity: 0.35`) Jar Detail behind `surface` sheet (`radius.sheet = 24` top, `40×4` handle), wait reminder, Fraunces `52px` amount + TRY estimate, 4 preset buttons (`25`, `50`, `100`, `Max`), wallet balance, raised goal-projection bar (`83% → 92%`), primary `"Deposit …"` + fee note, `AttributionFooter` |
| 10 | `DepositDone.dc.html` | `app/app/jars/[id]/index.tsx` | Existing (bottom sheet confirmed state) | Same dimmed backdrop + sheet, `64px` `progress`-bordered checkmark circle, Fraunces `32px` `"100 USDC saved"` + TRY subtitle, `surface2` receipt card (balance, value, goal, mono Solana Explorer signature link), primary `"Done"`, `AttributionFooter` |
| 11 | `RequestWithdraw.dc.html` | `app/app/jars/[id]/withdraw.tsx` | Existing (no pending request) | Back header + `Devnet · Demo`, compact jar summary bar, `"How much?"` Fraunces `52px` amount + `25%` / `50%` / `All` presets, wait preview card (`88px` 12-tick `LockDial` + unlock date/time + `"You can cancel anytime. You can't skip the wait."`), bell notification note, primary `"Start the 3-day wait"` + ghost `"Keep saving instead"`, `AttributionFooter` |
| 12 | `Countdown.dc.html` | `app/app/jars/[id]/withdraw.tsx` | Existing (pending & `now < unlockAt`) | Back header + jar name + `Devnet · Demo`, `244px` 36-tick `LockDial` + requested amount line, `"What if you hadn't touched it?"` card (`Put in since …` vs `Worth today`, 56px sparkline, `+₺… in lira` in `progress`), primary `"Cancel and keep saving"`, dashed disabled `"Withdraw · locked until …"` with padlock, `AttributionFooter` |
| 13 | `StillWant.dc.html` | `app/app/jars/[id]/withdraw.tsx` | Existing (pending & `now >= unlockAt`) | Back header + jar name + `Devnet · Demo`, `196px` 36-tick `progress` `LockDial` (`"Wait is over"`), centered Fraunces `38px` `"Still want it?"` + calm body, `"Worth when you asked"` vs `"Worth now"` card, primary `"Keep saving"` + secondary `"Withdraw …"` + cancel-resets-wait caption, `AttributionFooter` |

---

## 7. Shared Components to Build Once

- **`ScreenLayout` & `TopBar`:** `paddingHorizontal: 20`, `paddingVertical: 16`, `gap: 16` on `bg`; `44px` header with either wordmark + `StatusPill` + `44×44` circular `surface2` wallet button, or `44×44` back chevron (`marginLeft: -12`) + `16px` semibold title + right slot (`StatusPill` or `"Step X of 2"`).
- **`Button`:** `height: 52`, `borderRadius: 14`, `16px` semibold. Variants: `primary` (`ink` bg, `onInk` text), `secondary` (`1px solid line2`, `ink` text), `ghost` (transparent, `ink2` text), `locked` (`1px dashed line2`, `muted` text, padlock icon, disabled), `destructiveLink` (`height: 48`, transparent, `waiting` text for Disconnect).
- **`TextField`:** `13px` semibold `muted` label (`marginBottom: 6`), `height: 52`, `borderRadius: 14`, `1px solid line2`, `surface` bg, `paddingHorizontal: 16`, `17px` `ink`, optional `13px` `muted` helper below.
- **`Card` & `KeyValueRow`:** `surface` bg, `1px solid line`, `borderRadius: 18`, `padding: 16` (`paddingVertical: 12` for ledger cards); rows separated by `1px solid line` with `ink2` label left and tabular `ink` value right.
- **`JarCard`:** Pressable `Card` (`padding: 14px 16px`, `gap: 14`) combining `ProgressRing` (`56px`), title + `AssetPill`, `₺current of ₺goal`, and lock wait or `waiting`-colored countdown line.
- **`ProgressRing`:** SVG ring (`56px` / `4px` stroke on Home; `116px` / `6px` stroke on Jar Detail), `line2` track, `progress` (or `waiting` when pending) rounded arc rotated `-90°`, centered tabular `%`.
- **`LockDial`:** Configurable radial-tick SVG dial (`244/196/176/132/88px`, `36/24/18/12` ticks) per Section 5.
- **`AssetDot` & `AssetPill`:** Solid circle (`7px` in pills, `8px` in Wallet rows, `10px` in Create picker) using `theme.asset[symbol]`; `AssetPill` wraps dot + `12px` semibold `ink2` ticker in a `surface2` `999px` pill (`padding: 3px 9px`).
- **`StatusPill`:** Outlined `999px` pill (`1px solid line2`, `padding: 5px 10px`, `12px` semibold `ink2`), with `6px` `waiting` dot for `Devnet · Demo` (or text-only `Mainnet · read-only`).
- **`Sparkline`:** `react-native-svg` polyline (`ink2`, `1.6px`), `ink2` `0.06`-opacity area fill, and `3.5px` `progress` dot at the latest point (`72px` tall on Jar Detail, `56px` on Countdown).
- **`BottomSheet`:** Dimmed parent backdrop (`opacity: 0.35`), `surface` container, `1px` `line2` top border, top radius `24`, `40×4` `line2` handle, `padding: 10px 20px 16px`.
- **`AttributionFooter`:** `marginTop: auto`, `paddingTop: 12`, `borderTop: 1px solid line`, `12px` `muted` row — left: `6px` `coingecko` dot + `"Data by CoinGecko"` (or `"Data by CoinGecko Onchain"` on X-Ray) link (`minHeight: 24`, add `hitSlop` to reach `44dp`); right: `"Not financial advice"`.

---

## 8. Product Rules That Must Stay Visible

1. **"Not financial advice"** must remain visible on every screen (`AttributionFooter` on all connected screens; `"Mobile Wallet Adapter · Not financial advice"` on Onboarding).
2. **CoinGecko attribution** (`coingecko` dot + text link to `coingecko.com`, no CoinGecko logo artwork) must appear on every screen showing prices, TRY conversions, charts, or balances — `"Data by CoinGecko"` on app screens and `"Data by CoinGecko Onchain"` on Wallet X-Ray, plus inline chart labels (`"Last 30 days · CoinGecko"`, `"XAUt0 in lira · CoinGecko"`).
3. **Delay cannot be shortened:** keep explicit immutability copy on Create (`"This can't be shortened later. Every withdrawal from this jar waits the full 3 days, even for you."`), Review (`"Can it be shortened? Never"` + checkbox affirmation), Jar Detail (`"7-day wait, fixed when you made this jar"`), and Request Withdraw (`"You can cancel anytime. You can't skip the wait."`). Never add UI to edit or shorten a jar's delay.
4. **No investment-advice wording:** keep asset selection strictly neutral (`USDC`, `XAUt0`, `PAXG` with equal visual weight and `"You choose the asset. We only hold the wait."`), and keep `"Still want it?"` respectful with both `"Keep saving"` and `"Withdraw …"` clearly accessible.
5. **Environment honesty:** keep the `Devnet · Demo` status pill and `"Demo / devnet only"` dashed delay box gated to devnet/demo config, and keep `"Mainnet · read-only"` on Wallet X-Ray.

---

## 9. Open Questions

1. **UI language / i18n:** All v4 screens use English copy while the target audience is Turkish (and numbers already use `₺` with Turkish grouping, e.g., `₺78.420`, `42,10`). Decide whether v1 ships in English, Turkish, or with an i18n layer before hardcoding strings.
2. **Runtime states not mocked in v4:** Loading placeholders, MWA signing-in-progress state (between button press and `DepositDone`/jar creation), stale/cached CoinGecko price notices, and `SlowMoneyError` (6000–6007) error banners do not have dedicated v4 boards — align on lightweight v4-styled patterns (`surface2` notices, disabled spinner buttons).
3. **Onboarding route structure:** Confirm whether `Onboarding` renders as a disconnected gate in `app/app/index.tsx` or as a separate `app/app/onboarding.tsx` route.
4. **Wallet X-Ray v1 scope:** Confirm whether `app/app/xray.tsx` ships in v1 and whether tapping `"Start a jar with ₺…"` pre-fills the goal field on `app/app/jars/create.tsx` (with clear devnet disclosure).
