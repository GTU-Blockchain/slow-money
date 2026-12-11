# Slow Money — Design Specification ("Quiet Vault")

Source of truth for translating the static HTML gallery (`design/index.html`) and design tokens (`design/tokens.json`) into the Expo / React Native Seeker Android app.

---

## 1. Design Principles

1. **Anti-Casino Calm:** Every surface, color, and animation slows the user's pulse. No flashing green/red tickers, no neon purple gradients, no urgency timers that push trades. The only countdown in the app exists to *protect* the user from impulse.
2. **Tactile Permanence:** Warm obsidian stone surfaces (`#0E0D0B` → `#211E1A`), hairline borders, and sculptural *Fraunces* serif numerals give savings jars physical weight — closer to a horological vault than a speculative DEX.
3. **Neutral Autonomy, Honest Friction:** Never tell the user what to buy. The user chooses USDC, XAUt0, or PAXG; Slow Money enforces only the delay they chose. When a withdrawal wait finishes ("Still want it?"), both **Cancel & keep saving** and **Withdraw** remain clear and respectful — zero dark patterns.
4. **Honest Environment Transparency:** Devnet cluster status, Demo Mode minute delays, Mainnet read-only X-Ray data, CoinGecko attribution, and "Not financial advice" disclosures are first-class UI elements, never hidden in fine print.

---

## 2. Theme, Color & Typography Rationale

### Primary Theme: Dark ("Obsidian Vault")
- **Why dark is primary:** Solana Seeker ships with an AMOLED screen. Deep warm charcoal (`#0E0D0B`) avoids harsh OLED smearing of pure `#000000` while feeling quiet, grounded, and battery-friendly. Burnished bullion gold (`#DFB76C`) reads effortlessly against warm obsidian without neon glare.
- **Secondary Theme ("Warm Limestone"):** Included in `tokens.json` and toggleable in `design/index.html` (`#F5F1E8` canvas, `#FFFDF9` cards, `#1A1714` ink, `#8B6116` AA-safe bronze text) in case the team ships system-theme switching later.

### Semantic Color Highlights (Dark Primary)
| Role | Token | Hex / Value | Contrast Notes |
|---|---|---|---|
| Canvas | `background` | `#0E0D0B` | Warm obsidian base |
| Card surface | `surface` | `#171512` | Subtle elevation + `border` hairline |
| Elevated surface | `surfaceElevated` | `#211E1A` | Active segments, modals, toasts |
| Primary ink | `text` | `#F5F0E6` | ~15.5:1 on `surface` (AAA) |
| Secondary ink | `textSecondary` | `#C8C0B2` | ~10.1:1 on `surface` (AAA) |
| Muted ink | `muted` | `#9A9183` | ~5.2:1 on `surfaceElevated` (AA) |
| Primary CTA / Gold | `primary` / `goldAccent` | `#DFB76C` | Text `#15130F` on gold (~10.0:1 AAA) |
| Positive / Calm | `success` | `#72C291` | ~8.8:1 on `surface` (AAA) |
| Demo / Countdown | `warning` | `#E6A957` | ~8.9:1 on `surface` (AAA) |
| Friction / Error | `danger` | `#E57A6B` | Muted terracotta, ~6.3:1 on `surface` (AA+) |
| Attribution | `coingecko` | `#8DC63F` | Text-only link + dot (no CG logo artwork) |

### Typography Pairing
- **`Fraunces` (Display & Hero Numerals):** Used for TRY balances (`₺78.420`), section headlines (`Move a slice out of reach.`), and emotional checkpoints (`Still want it?`). Always apply `fontVariant: ['tabular-nums']` on numeric values.
- **`Plus Jakarta Sans` (UI & Forms):** Clean geometric sans for labels, buttons, body copy, and helper text (`14px` body, `12px` caption, `11px` uppercase micro labels).
- **`JetBrains Mono` (On-Chain & Timers):** Strictly for shortened addresses (`6acM…pZBb`), countdown clocks (`02d 14h 38m`), raw token amounts (`0.2200 XAUt0`), tx hashes, and Anchor error codes (`6005`).

> **RN Font Setup:** Load via `expo-font` (already installed in `app/package.json`) with `@expo-google-fonts/fraunces`, `@expo-google-fonts/plus-jakarta-sans`, and `@expo-google-fonts/jetbrains-mono` (or bundled `.ttf` assets in `app/assets/fonts/`).

---

## 3. Component Inventory & States

| Component | Purpose | Variants & States |
|---|---|---|
| **`Button`** | Primary & secondary actions (min height `48dp`, touch target ≥ `44dp`) | `primary` (gold fill), `secondary` (elevated outline), `dangerCalm` (terracotta tint for starting countdown / disconnect), `ghost`, `disabled` (locked withdraw), `loading` (inline spinner), `pressed` (scale `0.97`) |
| **`Card`** | Structural container (`20dp` radius, 1px warm hairline border) | `default`, `elevated`, `recessed` (nested summary rows), `heroSpotlight` (top hairline gold sheen + radial glow) |
| **`JarCard`** | Home list row combining `ProgressRing`, TRY balance vs goal, `AssetChip`, lock duration | `default`, `pendingWithdraw` (amber border tint + `Countdown · 2d 14h` badge with clock icon), `goalReached` (100% sage ring), `pressed` |
| **`ProgressRing`** | Circular SVG goal progress indicator (`58dp` on Home, `92dp` on Jar Detail) | `active` (gold/asset stroke), `pending` (warning amber stroke), `complete` (sage success stroke); animated `strokeDashoffset` |
| **`AssetChip`** | Neutral token identifier (`USDC`, `XAUt0`, `PAXG`) | `usdc` (slate blue), `xaut0` (bullion gold), `paxg` (champagne bronze); includes colored indicator dot + ticker label |
| **`DelayPicker`** | Segmented selector for withdrawal delay | Production group (`24h` · `3d` · `7d`) with spring-sliding active pill; conditionally renders dashed `Demo (devnet only)` box (`1 min` · `3 min` · `5 min`) **only** when `EXPO_PUBLIC_DEMO_MODE=true` |
| **`BottomSheet`** | Modal sheet for Deposit input, wallet signing, and confirmation | `open` (spring slide-up + scrim), `dragging` (gesture dismiss), `signing` (non-dismissible while MWA active), `confirmed` |
| **`NumberTicker`** | Smooth numeric count-up for TRY totals (`₺78.420`) | `idle`, `animating` (680ms ease-out), `stale` (paired with cached-price toast); always tabular numerals |
| **`CountdownRing`** | Large `176dp` SVG timer on Withdraw screen | `counting` (amber draining arc + live seconds), `ready` (sage full ring + unlocked padlock icon) |
| **`Toast`** | Floating bottom feedback banner (`role="alert"`) | `info`, `success`, `error` (terracotta border + warning triangle + optional `Retry` action); auto-dismiss or swipe-down |
| **`Skeleton`** | Shimmering placeholder matching `JarCard` & hero geometry | `shimmering` (warm stone sweep `#1E1B17 → #2D2923`, 1600ms cycle) |
| **`AttributionFooter`** | Compliance footer on every CoinGecko-backed screen | Left: CoinGecko-green dot + `Data by CoinGecko` (or `Data by CoinGecko Onchain`) link (`expo-web-browser`); Right: `Not financial advice` |
| **`Badge`** | Compact semantic pills (always icon/dot + text, never color-only) | `demo` (amber), `success` (sage), `danger` (terracotta), `gold`, `neutral` (`Devnet`, `Mainnet · RO`, `3d lock`) |

---

## 4. Screen-by-Screen Notes & Expo Router Mapping

Existing routes in `app/app/_layout.tsx` are mapped directly; new routes are proposed where needed:

| # | Screen | Route | Status | Implementation Notes |
|---|---|---|---|---|
| **01** | Onboarding / Welcome | `app/app/index.tsx` (when disconnected) *or* proposed `app/app/onboarding.tsx` | Existing / Gate | Show when MWA wallet is not connected. Single `"Connect wallet"` CTA via `@solana-mobile/seeker-connect-react-native` / MWA. |
| **02** | Wallet & Network | `app/app/wallet.tsx` | Existing | Displays shortened address (`6acM…pZBb`), copy-to-clipboard, `Devnet` + `Demo Mode` badges, program ID, devnet test balances, link to Wallet X-Ray, and `"Disconnect wallet"`. |
| **03A** | Home (Active Jars) | `app/app/index.tsx` | Existing | Hero TRY `NumberTicker`, jar list (`JarCard` with `ProgressRing`, `AssetChip`, pending countdown badge), floating `+ New jar` FAB, `AttributionFooter`. |
| **03B** | Home (Empty State) | `app/app/index.tsx` (when `jars.length === 0`) | Existing | Serene empty vault card (`₺0`), neutral preview chips (`USDC · XAUt0 · PAXG`), primary `"Create your first jar"` CTA. |
| **04A** | Create Jar — Configure | `app/app/jars/create.tsx` (Step 1) | Existing | Jar name (local storage), TRY goal + live CoinGecko conversion hint, neutral 3-card `AssetPicker`, `DelayPicker` + separated `Demo (devnet only)` box, calm immutability callout. |
| **04B** | Create Jar — Review & Sign | `app/app/jars/create.tsx` (Step 2) | Existing | Summary ledger (immutable delay, PDA custody, `"Can delay be shortened? Never"`, est. rent), explicit checkbox affirmation, `"Sign & create jar"` MWA CTA. |
| **05** | Jar Detail | `app/app/jars/[id]/index.tsx` | Existing | `92dp` `ProgressRing` + TRY & raw token balance, CoinGecko `7D / 30D` mini SVG chart, `"Immutable delay: 3 days"` badge, primary `"Deposit"` + secondary `"Request withdraw"`, recent activity list. |
| **06A** | Deposit Sheet (Amount) | Bottom sheet modal inside `app/app/jars/[id]/index.tsx` | Modal | Shows wallet balance, `MAX` + quick presets, live TRY conversion, projected goal bar (`83% → 100%`), direct deposit confirm. |
| **06B** | Deposit Sheet (Sign → Done) | Same modal states inside `app/app/jars/[id]/index.tsx` | Modal | Non-dismissible MWA signing state → confirmed state with Explorer link (`?cluster=devnet`) & updated jar balance. |
| **07** | Request Withdrawal | `app/app/jars/[id]/withdraw.tsx` (when `pendingWithdrawAmount === 0`) | Existing | Amount selector + calm friction callout (`"This starts a 3-day countdown you can't skip"`), exact unlock timestamp, local Android notification notice, `"Start 3-day countdown"` + `"Keep saving instead"`. |
| **08** | Countdown & Counterfactual | `app/app/jars/[id]/withdraw.tsx` (when pending & `now < unlockAt`) | Existing | `CountdownRing` with live clock, **"What if you hadn't touched it?"** CoinGecko 30d counterfactual bento card + dual-line SVG chart, encouraging primary `"Cancel withdrawal & keep saving"` CTA, disabled locked withdraw button. |
| **09** | Withdrawal Ready ("Still want it?") | `app/app/jars/[id]/withdraw.tsx` (when pending & `now >= unlockAt`) | Existing | Completed sage ring, `"Still want it?"` reflection copy, TRY delta since request, primary `"Cancel & keep saving"` + clear secondary `"Withdraw X to wallet"`. |
| **10** | Wallet X-Ray *(nice-to-have)* | Proposed: `app/app/xray.tsx` | Proposed | Mainnet read-only breakdown via CoinGecko Onchain Wallets (`Stable & Gold`, `Core`, `Speculative`), 3-segment stacked bar, `"Move 10% of speculative into a jar"` CTA (routes to `/jars/create` pre-filled on devnet demo with clear disclosure). |
| **11** | Share Card ("DCA vs Panic") *(nice-to-have)* | Proposed: `app/app/share.tsx` (or modal sheet) | Proposed | 4:5 collector print card driven by CoinGecko OHLCV (`/coins/{id}/ohlc`), with attribution & NFA baked into the exported image via `react-native-view-shot`. |
| **12** | System States & Notification | Global components (`Toast`, `Skeleton`, tx banner) + local Android notification | Global | Android `AlarmManager` / `expo-notifications` local banner (`"Still want it?"` with `Cancel & keep` / `Open jar`), `Skeleton` card, tx pending/success/failed rows (mapping `SlowMoneyError` 6000–6007), and cached-price fallback `Toast`. |

---

## 5. Motion Spec & Reference Library Inspiration

All motion is intentionally unhurried (`standard: 320ms`, `deliberate: 520ms`, `ringDraw: 780ms`) and built exclusively with primitives supported by **`react-native-reanimated` 4.7** (already installed) + **`react-native-svg`** + **`expo-linear-gradient`** + **`expo-haptics`**.

| Animated Element | Inspiration Source | RN Implementation Note |
|---|---|---|
| **Onboarding Vault Rings** | Magic UI (Orbiting Circles) + Aceternity (Text Reveal) | `withRepeat(withTiming(1.06, {duration: 3600}), -1, true)` on outer SVG `<Circle>` scale; staggered `FadeInDown.delay(i * 70).springify()` on the 3 value-prop rows. |
| **Hero TRY Balance (`NumberTicker`)** | Magic UI (`NumberTicker`) + React Bits (`CountUp`) | `useSharedValue` animated with `withTiming(target, {duration: 680, easing: Easing.out(Easing.cubic)})`, formatted via `useDerivedValue` into an `AnimatedTextInput` (`editable={false}`). |
| **Jar & Detail `ProgressRing`** | Magic UI (`AnimatedCircularProgressBar`) | `Animated.createAnimatedComponent(Circle)` from `react-native-svg`, animating `strokeDashoffset` via `useAnimatedProps` + `withTiming(targetOffset, {duration: 780})`. |
| **Hero Card Top Edge & Spotlight** | Aceternity (`Spotlight Card` / `Moving Border`) + Cult UI (`TextureCard`) | Static subtle radial SVG gradient + 1px `expo-linear-gradient` gold top hairline inside card wrapper (no GPU-heavy blur animations on Android). |
| **`DelayPicker` Active Segment** | Motion Primitives (`Sliding Tab`) + shadcn/ui | Sliding highlight `Animated.View` using `withSpring(index * segmentWidth, {damping: 22, stiffness: 300})` + `Haptics.selectionAsync()`. |
| **Review Affirmation Checkmark** | Animate UI (Animated Checkbox) | SVG checkmark `<Path>` animating `strokeDashoffset` (`24 → 0`, `180ms`) + subtle scale spring `0.9 → 1`. |
| **7D / 30D Price Sparkline Switch** | 21st.dev / Affect UI (Clean Financial Sparkline) | Crossfade `opacity` (`180ms`) on SVG `<Path>` group when switching CoinGecko 7d/30d series; avoid morphing mismatched point arrays. |
| **Deposit `BottomSheet`** | Motion Primitives (`SpringModal`) | `translateY` animated via `withSpring(0, {damping: 24, stiffness: 240})` paired with `Gesture.Pan()` from `react-native-gesture-handler` for swipe-to-dismiss; backdrop scrim opacity synced `0 → 1`. |
| **Button & FAB Press Feedback** | React Bits + libraries.dev | `Pressable` driving `scale` via `withSpring(0.97, {damping: 20, stiffness: 380})` on `onPressIn` and `1` on `onPressOut` + `Haptics.impactAsync(Light)`. |
| **Live `CountdownRing` & Seconds** | Magic UI + Motion Primitives (`SlidingNumber`) | `1s` interval updates `remainingSeconds` shared value; SVG arc `strokeDashoffset` updates smoothly; seconds text does a subtle `translateY 4 → 0` fade (`160ms`). |
| **Deposit Success Confirmation** | Animate UI + Haptics | Success circle springs `scale 0.7 → 1` (`damping: 18, stiffness: 260`) on tx finalization + `Haptics.notificationAsync(Success)`. |
| **Wallet X-Ray Stacked Bar** | Cult UI (Bento Progress) | Three `Animated.View` bars animate `width` (`0% → target%`) with `withDelay(i * 90, withTiming(..., {duration: 520}))`. |
| **Loading `Skeleton` Shimmer** | Motion Primitives (`TextShimmer`) | Translate an `expo-linear-gradient` highlight strip across masked `skelBase` blocks via `withRepeat(withTiming(width, {duration: 1600, easing: Easing.linear}), -1)`. |
| **Error `Toast` Entrance** | shadcn/ui (Sonner) | Slides up from bottom safe-area via `withSpring(0, {damping: 24, stiffness: 280})`; swipe-down gesture dismisses cleanly. |

> **Recommended Packages to Add When Implementing UI:** `react-native-svg` (rings, charts, crisp icons) and `expo-linear-gradient` (skeleton shimmer, subtle gold hairlines). `react-native-reanimated`, `react-native-gesture-handler`, and `expo-haptics` are already installed in `app/package.json`.

---

## 6. Accessibility & Compliance Checklist

- **Contrast (WCAG AA+):** All body text, captions, muted helper copy (`#9A9183` on `#171512` = 5.8:1; `#696054` on `#FFFDF9` = 6.1:1), and button labels exceed 4.5:1 in both dark and light themes.
- **Touch Targets:** Every primary button (`48dp`), icon button (`44×44dp`), quick chip, and interactive list item meets or exceeds `44dp` (use `hitSlop` on compact inline links such as `Data by CoinGecko` or `MAX`).
- **No Color-Only Status:** Every state pairs a distinct icon + text label + color tint (e.g., `Countdown · 2d 14h` with clock icon; `3d lock` with padlock; `DelayNotElapsed` with alert icon; `Connected` with status dot + label).
- **Reduced Motion:** Respect `useReducedMotion()` from `react-native-reanimated` — disable breathing rings and shimmer sweeps, and snap tickers/progress rings immediately when enabled.
- **Copy & Legal Hard Rules:**
  - All UI copy is English and strictly non-advisory (never "buy gold", "invest now", etc.).
  - Every screen showing CoinGecko prices, TRY conversions, charts, or wallet balances displays `Data by CoinGecko` (text + green accent dot, linked to `coingecko.com`, no CoinGecko logo artwork) and `Not financial advice`.
  - `Demo · Devnet` badge remains visible whenever `EXPO_PUBLIC_SOLANA_CLUSTER=devnet` / `EXPO_PUBLIC_DEMO_MODE=true`.
  - Never expose any UI path to shorten or edit `delay_seconds` after jar creation.
