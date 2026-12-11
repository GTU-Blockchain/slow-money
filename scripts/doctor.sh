#!/usr/bin/env bash
# Local environment doctor for Slow Money (macOS and Linux).
# Checks Node, npm, Java/Android SDK, adb, Solana CLI, Anchor CLI, Rust,
# env files (variable names only — never reads or prints values), and local proxy /health.
# Optional role-specific tools warn instead of failing.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

LOCAL_PROXY_URL="http://localhost:8787"
EMULATOR_PROXY_URL="http://10.0.2.2:8787"

PASS_COUNT=0
WARN_COUNT=0
FAIL_COUNT=0

OS_NAME="$(uname -s)"
if [ "$OS_NAME" = "Darwin" ]; then
  DEFAULT_ANDROID_SDK="\$HOME/Library/Android/sdk"
  JAVA_FIX="brew install openjdk@17 && export JAVA_HOME=\$(/usr/libexec/java_home -v 17)"
else
  DEFAULT_ANDROID_SDK="\$HOME/Android/Sdk"
  JAVA_FIX="Install OpenJDK 17 (e.g. sudo apt install openjdk-17-jdk) and set JAVA_HOME"
fi

pass() {
  PASS_COUNT=$((PASS_COUNT + 1))
  printf '[PASS] %s\n' "$1"
}

warn() {
  WARN_COUNT=$((WARN_COUNT + 1))
  printf '[WARN] %s\n' "$1"
  if [ -n "${2:-}" ]; then
    printf '       Fix: %s\n' "$2"
  fi
}

fail() {
  FAIL_COUNT=$((FAIL_COUNT + 1))
  printf '[FAIL] %s\n' "$1"
  if [ -n "${2:-}" ]; then
    printf '       Fix: %s\n' "$2"
  fi
}

extract_env_var_names() {
  local example_file="$1"
  awk -F= '/^[[:space:]]*[A-Za-z_][A-Za-z0-9_]*=/ { gsub(/^[[:space:]]+/, "", $1); print $1 }' "$example_file"
}

env_var_is_set() {
  local env_file="$1"
  local var_name="$2"
  grep -Eq "^[[:space:]]*${var_name}=[^[:space:]#]" "$env_file"
}

printf 'Slow Money — Environment Doctor\n'
printf '===============================\n\n'

# 1. Node.js vs .nvmrc (required)
EXPECTED_NODE=""
if [ -f "$ROOT_DIR/.nvmrc" ]; then
  EXPECTED_NODE="$(tr -d '[:space:]' < "$ROOT_DIR/.nvmrc" | sed 's/^v//')"
fi

if command -v node >/dev/null 2>&1; then
  NODE_VERSION="$(node -v | sed 's/^v//')"
  NODE_MAJOR="$(printf '%s\n' "$NODE_VERSION" | awk -F. '{ print $1 }')"
  if [ -n "$EXPECTED_NODE" ] && [ "$NODE_MAJOR" = "$EXPECTED_NODE" ]; then
    pass "Node.js v${NODE_VERSION} (matches .nvmrc: ${EXPECTED_NODE})"
  elif [ "$NODE_MAJOR" -ge 22 ] 2>/dev/null; then
    warn "Node.js v${NODE_VERSION} (project .nvmrc expects ${EXPECTED_NODE:-24})" \
      "nvm install ${EXPECTED_NODE:-24} && nvm use ${EXPECTED_NODE:-24}"
  else
    fail "Node.js v${NODE_VERSION} is too old (RN Testing Library needs >=22.13, .nvmrc expects ${EXPECTED_NODE:-24})" \
      "nvm install ${EXPECTED_NODE:-24} && nvm use ${EXPECTED_NODE:-24}"
  fi
else
  fail "Node.js not found" \
    "Install Node ${EXPECTED_NODE:-24} via nvm (https://github.com/nvm-sh/nvm) and run: nvm use"
fi

# 2. npm (required)
if command -v npm >/dev/null 2>&1; then
  pass "npm v$(npm -v)"
else
  fail "npm not found" "Install Node.js (which bundles npm)"
fi

# 3. Java / JDK 17 (optional for proxy/program-only work; required for Android builds)
if command -v java >/dev/null 2>&1 && JAVA_OUT="$(java -version 2>&1)"; then
  JAVA_LINE="$(printf '%s\n' "$JAVA_OUT" | head -n 1)"
  JAVA_VER="$(printf '%s\n' "$JAVA_LINE" | sed -n 's/.*"\([^"]*\)".*/\1/p')"
  JAVA_MAJOR="$(printf '%s\n' "$JAVA_VER" | awk -F. '{ if ($1 == "1") print $2; else print $1 }')"
  if [ "$JAVA_MAJOR" = "17" ]; then
    pass "Java JDK ${JAVA_VER} (matches React Native / Gradle toolchain JDK 17)"
  else
    warn "Java JDK ${JAVA_VER:-unknown} detected (Android Gradle toolchain expects JDK 17)" "$JAVA_FIX"
  fi
else
  warn "Java JDK 17 not found (optional unless building Android APK)" "$JAVA_FIX"
fi

# 4. ANDROID_HOME / Android SDK (optional unless building Android APK)
if [ -n "${ANDROID_HOME:-}" ]; then
  if [ -d "$ANDROID_HOME" ]; then
    if [ -d "$ANDROID_HOME/platform-tools" ]; then
      pass "ANDROID_HOME is set and valid ($ANDROID_HOME)"
    else
      warn "ANDROID_HOME exists ($ANDROID_HOME) but platform-tools is missing" \
        "Open Android Studio -> SDK Manager -> SDK Tools -> install Android SDK Platform-Tools"
    fi
  else
    warn "ANDROID_HOME points to a missing directory ($ANDROID_HOME)" \
      "Install Android SDK in Android Studio and export ANDROID_HOME=\"${DEFAULT_ANDROID_SDK}\""
  fi
elif [ -n "${ANDROID_SDK_ROOT:-}" ] && [ -d "$ANDROID_SDK_ROOT" ]; then
  warn "ANDROID_SDK_ROOT is set ($ANDROID_SDK_ROOT) but ANDROID_HOME is unset (Gradle expects ANDROID_HOME)" \
    "export ANDROID_HOME=\"$ANDROID_SDK_ROOT\""
else
  warn "ANDROID_HOME is not set (optional unless building Android APK)" \
    "Install Android Studio SDK, then export ANDROID_HOME=\"${DEFAULT_ANDROID_SDK}\""
fi

# 5. adb + running emulator/device (optional unless testing on Android)
ADB_BIN=""
if command -v adb >/dev/null 2>&1; then
  ADB_BIN="$(command -v adb)"
elif [ -n "${ANDROID_HOME:-}" ] && [ -x "$ANDROID_HOME/platform-tools/adb" ]; then
  ADB_BIN="$ANDROID_HOME/platform-tools/adb"
fi

if [ -z "$ADB_BIN" ]; then
  warn "adb not found (optional unless running on an Android emulator or device)" \
    "export PATH=\"\$PATH:\$ANDROID_HOME/platform-tools\""
else
  pass "adb available ($ADB_BIN)"
  ADB_OUT="$("$ADB_BIN" devices 2>/dev/null || true)"
  READY_DEVICES="$(printf '%s\n' "$ADB_OUT" | awk 'NR > 1 && $2 == "device" { count++ } END { print count + 0 }')"
  UNAUTH_DEVICES="$(printf '%s\n' "$ADB_OUT" | awk 'NR > 1 && $2 == "unauthorized" { count++ } END { print count + 0 }')"

  if [ "$READY_DEVICES" -ge 1 ]; then
    pass "Android emulator/device connected (${READY_DEVICES} ready)"
  elif [ "$UNAUTH_DEVICES" -ge 1 ]; then
    warn "Android device detected but unauthorized" \
      "Accept the USB debugging prompt on the device, then re-run adb devices"
  else
    warn "No running Android emulator or connected device" \
      "Start an emulator via Android Studio or run: npx solana-mobile@latest emu start <avd_name> --tune"
  fi
fi

# 6. Rust / Cargo (optional unless working on program/)
if command -v rustc >/dev/null 2>&1 && command -v cargo >/dev/null 2>&1; then
  pass "Rust $(rustc --version | awk '{ print $2 }') / Cargo $(cargo --version | awk '{ print $2 }')"
else
  warn "Rust/Cargo not found (optional unless working on program/)" \
    "Install via rustup: https://rustup.rs"
fi

# 7. Solana CLI (optional unless working on program/)
if command -v solana >/dev/null 2>&1; then
  pass "Solana CLI ($(solana --version | head -n 1))"
else
  warn "Solana CLI not found (optional unless working on program/)" \
    "Install Agave/Solana CLI: https://solana.com/docs/intro/installation"
fi

# 8. Anchor CLI (optional unless working on program/)
if command -v anchor >/dev/null 2>&1; then
  ANCHOR_VER="$(anchor --version 2>/dev/null | grep -E 'anchor-cli' | tail -n 1 || true)"
  pass "Anchor CLI (${ANCHOR_VER:-available})"
else
  warn "Anchor CLI not found (optional unless working on program/)" \
    "Install via AVM: cargo install --git https://github.com/coral-xyz/anchor avm --force && avm install 0.31.1 && avm use 0.31.1"
fi

# 9. app/.env (warn only; variable names checked without reading/printing values)
APP_ENV="$ROOT_DIR/app/.env"
APP_ENV_EXAMPLE="$ROOT_DIR/app/.env.example"
if [ ! -f "$APP_ENV_EXAMPLE" ]; then
  warn "app/.env.example is missing from repository" "Restore app/.env.example from git"
elif [ ! -f "$APP_ENV" ]; then
  warn "app/.env does not exist (app falls back to safe devnet/mock defaults)" \
    "cp app/.env.example app/.env"
else
  APP_MISSING=""
  while IFS= read -r var_name; do
    [ -z "$var_name" ] && continue
    # EXPO_PUBLIC_PROGRAM_ID may remain empty until the Anchor program is deployed to devnet.
    if [ "$var_name" = "EXPO_PUBLIC_PROGRAM_ID" ]; then
      continue
    fi
    if ! env_var_is_set "$APP_ENV" "$var_name"; then
      APP_MISSING="${APP_MISSING:+${APP_MISSING}, }${var_name}"
    fi
  done < <(extract_env_var_names "$APP_ENV_EXAMPLE")

  if [ -z "$APP_MISSING" ]; then
    pass "app/.env exists and required variables from app/.env.example are set"
  else
    warn "app/.env is missing non-empty values for: ${APP_MISSING}" \
      "Set these variable names in app/.env (never put API keys in app/.env)"
  fi
fi

# 10. proxy/.env (warn only; never reads/prints values)
PROXY_ENV="$ROOT_DIR/proxy/.env"
PROXY_ENV_EXAMPLE="$ROOT_DIR/proxy/.env.example"
if [ ! -f "$PROXY_ENV_EXAMPLE" ]; then
  warn "proxy/.env.example is missing from repository" "Restore proxy/.env.example from git"
elif [ ! -f "$PROXY_ENV" ]; then
  warn "proxy/.env does not exist (optional for app-only mock work)" \
    "cp proxy/.env.example proxy/.env and add your own keys (see docs/DEVELOPMENT.md)"
else
  PROXY_MISSING=""
  while IFS= read -r var_name; do
    [ -z "$var_name" ] && continue
    if [ "$var_name" = "ALLOWED_ORIGINS" ] || [ "$var_name" = "JUPITER_API_KEY" ] || [ "$var_name" = "SOLANA_RPC_URL" ]; then
      continue
    fi
    if ! env_var_is_set "$PROXY_ENV" "$var_name"; then
      PROXY_MISSING="${PROXY_MISSING:+${PROXY_MISSING}, }${var_name}"
    fi
  done < <(extract_env_var_names "$PROXY_ENV_EXAMPLE")

  if [ -z "$PROXY_MISSING" ]; then
    pass "proxy/.env exists and core CoinGecko/server variables are set"
  else
    warn "proxy/.env is missing non-empty values for: ${PROXY_MISSING}" \
      "Fill these variable names in proxy/.env (see docs/DEVELOPMENT.md)"
  fi
fi

# 11. Local proxy /health reachability
if command -v curl >/dev/null 2>&1; then
  if curl -fsS --max-time 2 "${LOCAL_PROXY_URL}/health" >/dev/null 2>&1; then
    pass "Local proxy /health is OK (${LOCAL_PROXY_URL}/health; from emulator use ${EMULATOR_PROXY_URL})"
  else
    warn "Local proxy (${LOCAL_PROXY_URL}/health) is not running" \
      "Run 'npm run dev:proxy' locally or keep EXPO_PUBLIC_USE_MOCKS=true for offline UI work"
  fi
else
  warn "curl not found; skipping local proxy /health check"
fi

printf '\nNotes:\n'
printf '  - Emulator -> local host proxy URL: %s\n' "$EMULATOR_PROXY_URL"
printf '  - Extra Solana Mobile diagnostics: npx solana-mobile@latest doctor\n'
printf '\nSummary: %d passed, %d warnings, %d failures\n' "$PASS_COUNT" "$WARN_COUNT" "$FAIL_COUNT"

if [ "$FAIL_COUNT" -gt 0 ]; then
  exit 1
fi
exit 0
