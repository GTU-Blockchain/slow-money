# Slow Money — Design v3 Implementation Notes (React Native / Seeker)

This document accompanies `design/v3/index.html` and specifies design tokens, typography, and `react-native-svg` + `react-native-reanimated` build blueprints for all three concepts on Solana Mobile Seeker (Android, 412×915 CSS dp reference viewport).

## Shared Engineering Guardrails

- **Tabular numerals**: Apply `fontVariant: ['tabular-nums']` to every TRY total, token balance, percentage, and countdown string.
- **Turkish formatting**: Use `Intl.NumberFormat('tr-TR')` (dot thousands, comma decimals, e.g., `₺142.680`, `0,42 XAUt0`, `1.850 USDC`).
- **Asset dots**: Never use gold/yellow-gold as a brand surface, CTA, or heading color. Asset dot colors are strictly `8×8 dp` circles next to ticker labels:
  - `USDC`: `#2775CA`
  - `XAUt0`: `#B5943C`
  - `PAXG`: `#9A8242`
- **Accessibility**: Minimum `16px` body copy, `48×48 dp` minimum touch targets (`minHeight: 48` / `hitSlop`), WCAG AA ≥ 4.5:1 text contrast (all token pairs verified ≥ 5.15:1), never rely on color alone for lock/withdrawal states.
- **Reduced motion**: Wrap all Reanimated transitions with `useReducedMotion()` from `react-native-reanimated` and swap springs/sweeps for instant state snaps or `120ms` opacity fades.

---

## Concept 01 — Mühür (Sealed Letter & Postal Delay)

> *"Kavanoz, gelecekteki kendine gönderdiğin mühürlü bir zarftır; çekim talebi mührü kırar, geri sayım ise posta süresidir."*

### Tokens (Light Mode)

| Token | Hex | Role |
|---|---|---|
| `bg` | `#F4F0E8` | Warm cotton rag paper canvas |
| `surface` | `#FBF9F5` | Envelope card & form fields |
| `surface2` | `#EAE3D6` | Recessed fold / clause callout / intact seal fill |
| `ink` | `#1F1D1A` | Primary text & default CTA |
| `muted` | `#59534A` | Secondary text & postmarks (7.23:1 on `surface`) |
| `accent` | `#A33627` | Sealing wax terracotta (≤10% surface; broken seal & caution) |
| `pine` | `#265743` | Intact seal stamp, progress fill, re-seal CTA |
| `border` | `#D9D0C1` | Paper crease / envelope hairline |

- **Radius**: `4dp` (stamps/badges), `6dp` (envelopes/buttons), `999dp` (circular seals)
- **Spacing**: `8dp` grid (`8 / 12 / 16 / 20 / 24`)
- **Icons**: `lucide-react-native`, `strokeWidth={1.5}`

### Typography

- **Display / Editorial**: `Newsreader` (`400`, `500`, `600`, full `latin-ext` Turkish glyphs `ş ğ ı İ ç ö ü`)
- **UI Body**: `Source Sans 3` (`400`, `600`, `700`)
- **Postmarks / Tokens / Countdown**: `IBM Plex Mono` (`400`, `500`, `600`)

### Signature Element in React Native: Wax Seal & Envelope Flap

- **Primitives (`react-native-svg`)**:
  - **Envelope flap (Home)**: `<Path d="M0 0 L(w/2) 18 L(w) 0" />` with `strokeDasharray={[4, 3]}` when withdrawal is pending.
  - **Intact seal (Home, Detail)**: Concentric `<Circle>` (outer solid ring + inner dashed ring) + centered `<SvgText>` (`30G` / `MÜHÜRLÜ`).
  - **Broken seal & postal transit waves (Home, Countdown)**: Two `<G>` halves (`leftHalf`, `rightHalf`) each rendered via a semicircular `<Path>` with a jagged vertical fracture seam, flanked by 3 quadratic Bézier `<Path>` postmark wave lines and a horizontal `<Line>` transit rule with a progress `<Circle>` node.
- **Animation Spec (`react-native-reanimated`)**:
  - **Breaking the seal (`request_withdraw`)**: Animate `splitProgress` (`0 → 1`) with `withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })`: `leftHalf` translates `translateX: -6`, rotates `-4deg`; `rightHalf` translates `translateX: +6`, rotates `+4deg`. Trigger `Haptics.notificationAsync(NotificationFeedbackType.Warning)` at `t = 60ms`.
  - **Re-sealing (`cancel_withdraw`)**: Animate `splitProgress` (`1 → 0`) with `withSpring(0, { damping: 18, stiffness: 220 })` followed by a subtle scale press (`1 → 0.94 → 1`, `240ms`) and `Haptics.impactAsync(ImpactFeedbackStyle.Medium)`.
  - **Transit dot (Countdown)**: Updates smoothly on each minute tick (`withTiming`, `300ms`, `Easing.linear`).
- **Reduced-Motion Fallback**:
  - Skip horizontal split/rotation spring; render intact vs. split seal geometry immediately with a `120ms` opacity crossfade. Keep haptic confirmation.

---

## Concept 02 — Halka (Concentric Growth Rings)

> *"Kavanoz büyüyen bir ağaç gövdesidir; dokunmadığın her dönem yeni bir yaş halkası ekler, çekim talebi ise dış halkayı yavaşça çözer."*

### Tokens (Light Mode)

| Token | Hex | Role |
|---|---|---|
| `bg` | `#F1F4EE` | Pale oat-limestone canvas |
| `surface` | `#FAFCF8` | Birch-white cards & hero medallion |
| `surface2` | `#E4EAE0` | Soft lichen tint / lock pill / inner core |
| `ink` | `#17231C` | Deep pine-charcoal text |
| `muted` | `#495B4F` | Sage-slate secondary text (7.03:1 on `surface`) |
| `accent` | `#23573E` | Deep cedar-moss primary CTA & intact rings |
| `clay` | `#A84129` | Redwood clay for active unwinding withdrawal arc |
| `border` | `#CED8CB` | Botanical card hairline |

- **Radius**: `14dp` (inputs/chips), `20dp` (cards), `24dp` (hero medallion), `999dp` (pills/CTAs)
- **Spacing**: `8dp` grid (`8 / 12 / 16 / 20 / 24`)
- **Icons**: `phosphor-react-native`, `weight="regular"` (`1.5px` rounded stroke)

### Typography

- **Display / Balances**: `Bitter` (`500`, `600`, `700`, full `latin-ext` Turkish glyphs)
- **UI Body**: `Figtree` (`400`, `500`, `600`, `700`)
- **Token Amounts & Day Counts**: `Fira Code` (`400`, `500`, `600`)

### Signature Element in React Native: Growth Rings & Unwinding Arc

- **Primitives (`react-native-svg`)**:
  - **Core patience rings (Home, Detail, Countdown)**: 3–4 concentric `<Circle>` elements inside the medallion, each mapped to untouched milestones (e.g., 1d, 7d, 30d, 60d) with progressive opacity (`0.25 → 0.40 → 0.58 → 0.80`).
  - **Outer progress / unwinding arc**: `<AnimatedCircle>` (`Animated.createAnimatedComponent(Circle)`) rotated `-90deg`, driven by `strokeDasharray={[circumference, circumference]}` and animated `strokeDashoffset`.
  - **Unwinding endpoint node (Countdown)**: Single `<AnimatedCircle r={6} />` positioned via `(cx + r * cos(theta), cy + r * sin(theta))` on the unwinding tip.
- **Animation Spec (`react-native-reanimated`)**:
  - **Screen mount / deposit**: Goal progress `strokeDashoffset` eases in over `650ms` (`Easing.out(Easing.cubic)`). Inner rings stagger opacity in `90ms` steps (`260ms` each).
  - **Countdown tick**: Outer `clay` arc smoothly recedes clockwise (`strokeDashoffset` updates via `withTiming(..., { duration: 400, easing: Easing.out(Easing.quad) })`); in devnet demo mode (minute countdowns), update every second for visible calm motion.
  - **Cancel withdrawal ("Halkayı koru")**: Outer `clay` arc rewinds back to full circle (`520ms`, `Easing.inOut(Easing.cubic)`) and crossfades stroke color from `#A84129` to `#23573E` via `interpolateColor`.
- **Reduced-Motion Fallback**:
  - Disable ring stagger and arc sweep; set `strokeDashoffset` directly to target progress and snap state color on cancel/request.

---

## Concept 03 — Kadran (Mechanical Time-Lock Dial) — Recommended

> *"Kavanoz, mekanik bir zaman kilidi kadranıdır; kilit pimini kurarsın, geri çevrilemez, çekim ise kadranın adım adım sıfıra dönmesidir."*

### Tokens (Light Aluminum + Dark Seeker OLED Variant)

| Token | Light Hex | Dark Hex (Seeker OLED) | Role |
|---|---|---|---|
| `bg` | `#EAECE9` | `#101214` | Matte bead-blasted aluminum / obsidian graphite |
| `surface` | `#F8F9F7` | `#181B1E` | Machined instrument panels |
| `surface2` | `#DDE1DB` | `#22262B` | Recessed dial housing / lock tags |
| `ink` | `#14171A` | `#EFF1EE` | Primary print, active ticks |
| `muted` | `#4E565E` | `#9DA5AD` | Engraved labels (≥6.27:1 light / ≥6.93:1 dark) |
| `accent` | `#BF3B1D` | `#EE6342` | Signal vermilion needle & active countdown only (≤10%) |
| `ctaBg` | `#181E24` | `#EFF1EE` | Primary hardware CTA background |
| `ctaFg` | `#F8F9F7` | `#101214` | Primary hardware CTA text |
| `border` | `#C9CFC7` | `#2C3137` | Machined hairline divider |

- **Radius**: `4dp` (tags/pins), `6dp` (inputs/detents), `8dp` (panels/buttons), `12dp` (sheets)
- **Spacing**: Strict `8dp` grid (`8 / 12 / 16 / 20 / 24`)
- **Icons**: `lucide-react-native`, `strokeWidth={1.75}` (crisp mechanical feel)

### Typography

- **Display / UI**: `Barlow` (`500`, `600`, `700`, full `latin-ext` Turkish glyphs + tabular numerals)
- **Dial Readouts / Ticks / Timestamps**: `Roboto Mono` (`400`, `500`, `600`)

### Signature Element in React Native: Time-Lock Dial & Linear Vernier

- **Primitives (`react-native-svg`)**:
  - **Linear Vernier Ruler (Home)**: 24 memoized `<Rect>` or `<Line>` ticks spaced evenly across card width; every 4th tick is a major tick (`height: 14dp` vs `8dp`), filled ticks in `ink`, active position marked by a `3dp × 16dp` `accent` needle bar.
  - **180° Target Gauge (Jar Detail)**: 37 radial `<Line>` ticks computed from `180° → 0°` in `5°` increments (major every `30°`), plus a single rotating `<G>` vermilion needle (`<Line>`).
  - **360° Time-Lock Dial (Countdown)**: 60 radial `<Line>` ticks computed from `-90°` clockwise in `6°` steps (major every 5th tick), inner remaining `<Path>` arc (`A 78 78`), fixed 12 o'clock stop-pin `<Rect x={106.5} y={4} width={7} height={12} />`, and rotating vermilion pointer `<G>` driven by `remainingRatio`.
- **Animation Spec (`react-native-reanimated`)**:
  - **Delay detent selection (Create Jar)**: Tapping `24 SA / 3 GÜN / 7 GÜN / 30 GÜN` fires `Haptics.selectionAsync()` and snaps an underline pin (`withSpring`, `damping: 22, stiffness: 320` — crisp mechanical click, zero mushy bounce).
  - **180° Gauge mount (Jar Detail)**: Needle sweeps from `180°` to goal angle over `520ms` (`Easing.out(Easing.exp)`).
  - **360° Countdown tick (Countdown)**: Pointer steps clockwise in discrete `1°` or `6°` mechanical ticks using `withTiming(targetDeg, { duration: 180, easing: Easing.out(Easing.cubic) })` so it feels like a precision clockwork escapement rather than a rubbery spinner.
  - **Cancel withdrawal ("Kilidi kapat")**: Needle snaps smoothly back to the 12 o'clock stop-pin (`360ms`, `Easing.inOut(Easing.cubic)`) with `Haptics.impactAsync(ImpactFeedbackStyle.Heavy)` as the mechanical pin locks shut.
- **Reduced-Motion Fallback**:
  - Render all needles, arcs, and vernier markers directly at their current computed angle/index without sweep animations; retain subtle haptic feedback on explicit button taps.

---

## Recommendation Summary

Adopt **03 Kadran** for the Seeker MVP:
1. **Instant comprehension in a 3-minute demo**: The mechanical stop-pin and 60-tick dial visually explain *"delay cannot be shortened"* without a paragraph of copy.
2. **Seeker hardware synergy**: Feels native on a physical Solana Seeker handset in both matte aluminum light mode and Seeker AMOLED dark graphite mode.
3. **Fast, deterministic RN implementation**: Pure polar math in `react-native-svg` (~0.75 engineering days for all 3 dial variants) with zero custom artwork or heavy shaders.
