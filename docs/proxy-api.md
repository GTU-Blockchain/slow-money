# Proxy API Contract

HTTP contract between the Slow Money mobile app (`app/`) and the Hono proxy (`proxy/`).
Every request/response type below MUST stay in sync with [`proxy/src/contract.ts`](../proxy/src/contract.ts) in the same PR.

## General Rules

- **Local base URL:** `http://localhost:8787` (Android emulator: `http://10.0.2.2:8787`).
- **Key isolation:** The mobile app sends no API keys. The proxy reads `COINGECKO_API_KEY`, `JUPITER_API_KEY`, `SOLANA_RPC_URL`, `SOLANA_RPC_URL_MAINNET`, and `FAUCET_SECRET_KEY` strictly from server environment variables (`proxy/.env` locally or Vercel env vars in production) and never forwards client `Authorization` / `Cookie` headers upstream. Upstream RPC URLs (which may embed API keys) and `FAUCET_SECRET_KEY` are never logged or echoed in errors or responses.
- **Privacy:** Wallet addresses passed to `/cg/wallet`, `/cg/wallet-pnl`, `/jup/build`, or `/faucet` are never logged by the proxy and never echoed in validation errors.
- **Missing keys:** The server still starts when an upstream key is unset; only routes depending on that service return `503 UPSTREAM_NOT_CONFIGURED` (or `503 FAUCET_DISABLED` for `/faucet` when `FAUCET_SECRET_KEY` is missing or invalid).
- **Timeouts:** Upstream requests time out after `UPSTREAM_TIMEOUT_MS` (default `8000` ms) and return `504 UPSTREAM_TIMEOUT`.
- **Rate limiting:** `/cg/*`, `/rpc`, and `/jup/*` are rate-limited per IP (`RATE_LIMIT_PER_MIN`, default `300`, sized for mobile RPC bursts on home and jar detail screens). `/faucet` uses a separate in-memory per-IP limiter of `3` requests per hour. Responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`; excess calls return `429 RATE_LIMITED` with `Retry-After`. `/health` is exempt.
- **Caching:** CoinGecko endpoints use an in-memory TTL cache configured via env (`CACHE_TTL_PRICES`, `CACHE_TTL_FIAT`, `CACHE_TTL_MARKET_CHART`, `CACHE_TTL_OHLC`, plus fixed TTLs of `60` s for `/cg/usage` and `/cg/wallet`, and `300` s for `/cg/wallet-pnl`) and set `X-Cache: HIT | MISS`. `/cg/prices`, `/cg/fiat`, `/cg/market-chart` and `/cg/ohlc` also send `Cache-Control: public, max-age=<ttl>, s-maxage=<ttl>`, so the Vercel CDN caches them for all users; on Vercel the in-memory cache alone almost never hits (requests land on different short-lived instances). Wallet routes stay `private` and are never CDN-cached. `/jup/build`, `/rpc`, and `/faucet` are never cached (`Cache-Control: no-store`).

---

## Error Format

All `4xx` / `5xx` errors return `ApiErrorResponse`:

```json
{
  "error": {
    "code": "BAD_REQUEST",
    "message": "ids query parameter is required"
  }
}
```

| HTTP | `error.code` | Meaning |
|---|---|---|
| `400` | `BAD_REQUEST` | Missing or invalid query parameter or request body |
| `400` | `UPSTREAM_BAD_REQUEST` | Upstream rejected the request with HTTP 400 |
| `404` | `NOT_FOUND` | Unknown route |
| `409` | `ALREADY_FUNDED` | Recipient already holds ≥ 50 devnet test USDC (`/faucet`) |
| `413` | `PAYLOAD_TOO_LARGE` | Request body exceeded size limit (64 KB on `/rpc`, 4 KB on `/faucet`) |
| `429` | `RATE_LIMITED` | Client exceeded proxy IP rate limit |
| `429` | `UPSTREAM_RATE_LIMITED` | Upstream returned HTTP 429 |
| `500` | `INTERNAL_ERROR` | Unexpected proxy error |
| `502` | `UPSTREAM_ERROR` | Upstream unreachable, auth failed, or HTTP 5xx |
| `503` | `FAUCET_DISABLED` | Devnet faucet key is missing/invalid or `SOLANA_RPC_URL` is not Solana devnet |
| `503` | `FAUCET_EMPTY` | Devnet faucet wallet is temporarily out of funds |
| `503` | `UPSTREAM_NOT_CONFIGURED` | Required upstream env variable is not configured |
| `504` | `UPSTREAM_TIMEOUT` | Upstream did not respond within timeout |

---

## Endpoints

### 1. `GET /health`

Returns server liveness and boolean readiness flags for upstream services. Never exposes secret values or RPC URLs.

**Response (`200 OK`, `HealthResponse`):**

```json
{
  "status": "ok",
  "uptimeSeconds": 42,
  "services": {
    "coingecko": true,
    "jupiter": false,
    "rpc": false,
    "rpcMainnet": false
  }
}
```

---

### 2. `GET /cg/prices`

Spot prices and 24h change for CoinGecko coin IDs in one or more quote currencies (including `try` and `usd`).

- **Upstream:** `GET /simple/price?ids={ids}&vs_currencies={vs}&include_24hr_change=true&include_last_updated_at=true`
- **Cache TTL:** `CACHE_TTL_PRICES` (default `15` s)

**Query (`CgPricesQuery`):**

| Param | Required | Description |
|---|---|---|
| `ids` | Yes | Comma-separated CoinGecko coin IDs (max 20), e.g. `usd-coin,tether-gold` |
| `vs` | No | Comma-separated quote currencies (max 10). Default: `usd,try` |

**Response (`200 OK`, `CgPricesResponse`):**

```json
{
  "ids": ["tether-gold", "usd-coin"],
  "vs": ["try", "usd"],
  "prices": {
    "usd-coin": {
      "prices": { "try": 35.5, "usd": 1.0 },
      "change24hPct": { "try": 0.1, "usd": 0.0 },
      "lastUpdatedAt": 1733900000
    }
  },
  "cached": false
}
```

---

### 3. `GET /cg/fiat`

Fiat exchange rates relative to `usd-coin` (used for TRY goal display).

- **Upstream:** `GET /simple/price?ids=usd-coin&vs_currencies={vs}&include_last_updated_at=true`
- **Cache TTL:** `CACHE_TTL_FIAT` (default `300` s)

**Query (`CgFiatQuery`):**

| Param | Required | Description |
|---|---|---|
| `vs` | No | Comma-separated fiat currency codes (max 10). Default: `try,usd,eur` |

**Response (`200 OK`, `CgFiatResponse`):**

```json
{
  "base": "usd-coin",
  "rates": { "eur": 0.92, "try": 35.5, "usd": 1.0 },
  "lastUpdatedAt": 1733900000,
  "cached": false
}
```

---

### 4. `GET /cg/market-chart`

Historical price series used by the withdraw countdown screen ("what if you hadn't withdrawn").

- **Upstream:** `GET /coins/{id}/market_chart?vs_currency={vs}&days={days}`
- **Cache TTL:** `CACHE_TTL_MARKET_CHART` (default `1800` s)

**Query (`CgMarketChartQuery`):**

| Param | Required | Description |
|---|---|---|
| `id` | Yes | CoinGecko coin ID |
| `vs` | No | Quote currency code. Default: `try` |
| `days` | No | Lookback window (`1..999` or `max`). Default: `30` |

**Response (`200 OK`, `CgMarketChartResponse`):**

```json
{
  "id": "tether-gold",
  "vs": "try",
  "days": "30",
  "prices": [
    [1731300000000, 95000],
    [1731386400000, 96500]
  ],
  "cached": false
}
```

---

### 5. `GET /cg/ohlc`

OHLC candlestick series used for the optional shareable "DCA vs panic" card.

- **Upstream:** `GET /coins/{id}/ohlc?vs_currency={vs}&days={days}`
- **Cache TTL:** `CACHE_TTL_OHLC` (default `1800` s)

**Query (`CgOhlcQuery`):**

| Param | Required | Description |
|---|---|---|
| `id` | Yes | CoinGecko coin ID |
| `vs` | No | Quote currency code. Default: `usd` |
| `days` | No | One of `1, 7, 14, 30, 90, 180, 365`. Default: `30` |

**Response (`200 OK`, `CgOhlcResponse`):**

```json
{
  "id": "tether-gold",
  "vs": "usd",
  "days": "30",
  "candles": [
    [1731300000000, 2600, 2650, 2580, 2630]
  ],
  "cached": false
}
```

---

### 6. `GET /cg/usage`

Reports the configured CoinGecko API key's plan, rate limit, and monthly call credit budget. Only allowlisted usage fields are returned; the API key, request headers, and any `api_key_*` upstream fields are never exposed.

- **Upstream:** `GET /key` (paid plans only on CoinGecko)
- **Cache TTL:** `60` s (cache key `cg:usage`, sets `X-Cache: HIT | MISS` and `Cache-Control: public, max-age=60`)
- **Missing key:** Returns `503 UPSTREAM_NOT_CONFIGURED` when `COINGECKO_API_KEY` is unset.
- **Demo key fallback:** When `COINGECKO_KEY_TYPE=demo`, the proxy still attempts `GET /key`. If upstream fails, it returns `200 OK` with `null` usage fields and an explanatory `note` directing operators to the CoinGecko developer dashboard (instead of a `5xx`).

**Response (`200 OK`, `CgUsageResponse` — paid plan):**

```json
{
  "keyType": "pro",
  "plan": "Analyst",
  "rateLimitPerMinute": 500,
  "monthlyCredit": 500000,
  "usedThisMonth": 12345,
  "remainingThisMonth": 487655,
  "fetchedAt": "2025-01-01T00:00:00.000Z",
  "cached": false
}
```

**Response (`200 OK`, `CgUsageResponse` — demo key fallback):**

```json
{
  "keyType": "demo",
  "plan": null,
  "rateLimitPerMinute": null,
  "monthlyCredit": null,
  "usedThisMonth": null,
  "remainingThisMonth": null,
  "fetchedAt": "2025-01-01T00:00:00.000Z",
  "cached": false,
  "note": "CoinGecko API usage stats require a paid plan. Check the CoinGecko developer dashboard to monitor demo key usage."
}
```

---

### 7. `GET /cg/wallet`

Mainnet Solana token balances for the Wallet X-Ray screen. Maps only explicit fields from CoinGecko Onchain Wallets (`Analyst+` plan required); never passes raw upstream objects through and never logs wallet addresses.

- **Upstream:** `GET /onchain/wallets/{address}/balances?networks=solana` (plus optional `page`, `per_page`)
- **Cache TTL:** `60` s (keyed by address + pagination; sets `X-Cache: HIT | MISS` and `Cache-Control: private, max-age=60`)
- **Missing key:** Returns `503 UPSTREAM_NOT_CONFIGURED` when `COINGECKO_API_KEY` is unset.

**Query (`CgWalletQuery`):**

| Param | Required | Description |
|---|---|---|
| `address` | Yes | Solana wallet address (base58, 32–44 chars) |
| `page` | No | Page number (`1..1000`). Default: `1` |
| `per_page` | No | Results per page (`1..100`). Default: `50` |

**Response (`200 OK`, `CgWalletResponse`):**

```json
{
  "address": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "network": "solana",
  "totalValueUsd": 1425.5,
  "totalHoldings": 2,
  "lastUpdatedAt": "2026-09-09T04:53:53Z",
  "page": 1,
  "perPage": 50,
  "holdings": [
    {
      "tokenAddress": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      "symbol": "USDC",
      "name": "USD Coin",
      "tokenType": "spl",
      "decimals": 6,
      "coingeckoCoinId": "usd-coin",
      "amount": 1250,
      "priceUsd": 1,
      "valueUsd": 1250,
      "change24hPct": 0.01,
      "totalReserveUsd": 76309888.57
    }
  ],
  "cached": false
}
```

- When CoinGecko returns `balance: null`, `amount` falls back to `balance_raw / 10^decimals`.
- `priceUsd`, `valueUsd`, `change24hPct`, `totalReserveUsd`, and `coingeckoCoinId` may be `null` for unpriced or unrecognized tokens.

---

### 8. `GET /cg/wallet-pnl`

Mainnet Solana realized/unrealized PnL and per-token trading stats for the Wallet X-Ray screen (`Analyst+` plan required). Maps only explicit fields and never logs wallet addresses.

- **Upstream:** `GET /onchain/wallets/{address}/pnl?networks=solana` (plus optional `sort`, `page`, `per_page`)
- **Cache TTL:** `300` s (keyed by address + sort + pagination; sets `X-Cache: HIT | MISS` and `Cache-Control: private, max-age=300`)
- **Missing key:** Returns `503 UPSTREAM_NOT_CONFIGURED` when `COINGECKO_API_KEY` is unset.

**Query (`CgWalletPnlQuery`):**

| Param | Required | Description |
|---|---|---|
| `address` | Yes | Solana wallet address (base58, 32–44 chars) |
| `sort` | No | One of `realized_pnl_usd_desc`, `unrealized_pnl_usd_desc`, `total_buy_usd_desc`, `total_sell_usd_desc` |
| `page` | No | Page number (`1..1000`). Default: `1` |
| `per_page` | No | Results per page (`1..300`). Default: `100` |

**Response (`200 OK`, `CgWalletPnlResponse`):**

```json
{
  "address": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "network": "solana",
  "totalRealizedPnlUsd": -412.75,
  "totalUnrealizedPnlUsd": 85.2,
  "totalTokens": 1,
  "page": 1,
  "perPage": 100,
  "tokens": [
    {
      "tokenAddress": "So11111111111111111111111111111111111111112",
      "symbol": "SOL",
      "name": "Wrapped SOL",
      "decimals": 9,
      "realizedPnlUsd": -412.75,
      "unrealizedPnlUsd": 85.2,
      "averageBuyPriceUsd": 180.5,
      "averageSellPriceUsd": 162.1,
      "buyCount": 4,
      "sellCount": 3,
      "totalBuyUsd": 1805,
      "totalSellUsd": 1392.25
    }
  ],
  "cached": false
}
```

---

### 9. `POST /rpc`

Allowlisted Solana JSON-RPC 2.0 forwarder (single requests only, no batch arrays).

- **Upstream:** `POST SOLANA_RPC_URL` (`cluster=devnet`, default) or `POST SOLANA_RPC_URL_MAINNET` (`cluster=mainnet`)
- **Cache:** None (`Cache-Control: no-store`)
- **Body limit:** `64` KB (`65536` bytes); larger payloads return `413 PAYLOAD_TOO_LARGE`.
- **Missing URL:** Returns `503 UPSTREAM_NOT_CONFIGURED` when the requested cluster's RPC env var is unset.
- **Security:** Upstream RPC URLs (which may include an API key) are never echoed in errors or responses.

**Query (`RpcQuery`):**

| Param | Required | Description |
|---|---|---|
| `cluster` | No | Target Solana cluster: `devnet` or `mainnet`. Default: `devnet` |

**Request Body (`RpcRequestBody`):**

Must be a single JSON-RPC 2.0 object (`jsonrpc: "2.0"`, `id` string/number/null, optional `params` array or object, and an allowlisted `method`).

Allowlisted `method` values (any other method returns `400 BAD_REQUEST`):

- `getAccountInfo`
- `getMultipleAccounts`
- `getBalance`
- `getTokenAccountBalance`
- `getTokenAccountsByOwner`
- `getProgramAccounts`
- `getLatestBlockhash`
- `getSignatureStatuses`
- `getSignaturesForAddress`
- `getTransaction`
- `getMinimumBalanceForRentExemption`
- `getFeeForMessage`
- `simulateTransaction`
- `sendTransaction`

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "getBalance",
  "params": ["11111111111111111111111111111111"]
}
```

**Response (`200 OK`, `JsonRpcResponse`):**

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "context": { "slot": 123456 },
    "value": 50000000
  }
}
```

---

### 10. `GET /jup/build`

Uncached passthrough to Jupiter Swap V2 `/build` for atomic swap + deposit (`ExactIn` only).

- **Upstream:** `GET {JUPITER_API_BASE}/swap/v2/build` with `x-api-key: JUPITER_API_KEY` header (`JUPITER_API_BASE` defaults to `https://api.jup.ag`)
- **Cache:** None (`Cache-Control: no-store`)
- **Missing key:** Returns `503 UPSTREAM_NOT_CONFIGURED` when `JUPITER_API_KEY` is unset.
- **Query allowlist:** Any query parameter outside the table below (or duplicate query parameters) returns `400 BAD_REQUEST`.

**Query (`JupBuildQuery`):**

| Param | Required | Description |
|---|---|---|
| `inputMint` | Yes | Base58 input token mint address (32–44 chars) |
| `outputMint` | Yes | Base58 output token mint address (32–44 chars) |
| `amount` | Yes | Positive integer input amount in smallest token unit |
| `taker` | Yes | Base58 wallet address signing the swap (32–44 chars) |
| `slippageBps` | No | Slippage tolerance in basis points (integer `1..1000`) |
| `maxAccounts` | No | Max accounts in route (integer `1..64`) |
| `maxBytes` | No | Max serialized transaction size for the route (integer `1..1232`) |
| `swapMode` | No | Must be `ExactIn` if present; not forwarded (Jupiter `/build` is ExactIn-only) |

**Response (`200 OK`, `JupBuildResponse`):**

Returns the Jupiter Swap V2 `/build` JSON payload (including `inAmount`, `outAmount`, `otherAmountThreshold`, `computeBudgetInstructions`, `setupInstructions`, `swapInstruction`, `cleanupInstruction`, `otherInstructions`, `tipInstruction`, and `addressesByLookupTableAddress`).

---

### 11. `POST /faucet`

Devnet-only test-token faucet so evaluators with a fresh devnet wallet (e.g. Fake Wallet) can test Slow Money end to end. This is the single documented exception where the proxy signs transactions; it uses a dedicated faucet wallet holding worthless devnet test tokens, never touches user funds, and refuses to run on any non-devnet cluster.

- **Upstream:** `POST SOLANA_RPC_URL` (must match Solana devnet genesis hash `EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`, cached per instance; otherwise returns `503 FAUCET_DISABLED`)
- **Cache:** None (`Cache-Control: no-store`)
- **Rate limit:** Dedicated in-memory per-IP limiter: `3` requests per hour (separate from `RATE_LIMIT_PER_MIN`)
- **Disabled:** Returns `503 FAUCET_DISABLED` when `FAUCET_SECRET_KEY` is missing or invalid; `503 UPSTREAM_NOT_CONFIGURED` when `SOLANA_RPC_URL` is unset.
- **Already funded guard:** If the recipient already holds ≥ `50` devnet test USDC, returns `409 ALREADY_FUNDED` without sending.
- **Transaction:** Single v0 transaction (fee payer = faucet wallet): create-idempotent ATAs + `transferChecked` of `100` USDC (SPL), `0.05` XAUt0 (SPL), and `0.05` PAXG (Token-2022), plus `0.03` SOL only if the recipient holds `< 0.02` SOL. Confirmed at `confirmed` commitment before responding.

**Request Body (`FaucetRequestBody`):**

```json
{
  "address": "2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu"
}
```

**Response (`200 OK`, `FaucetResponse`):**

```json
{
  "signature": "5mockFaucetSignature...",
  "sent": {
    "usdc": "100",
    "xaut0": "0.05",
    "paxg": "0.05",
    "sol": "0.03"
  }
}
```

- `sent.sol` is `"0.03"` when SOL was sent and `"0"` when the recipient already held ≥ `0.02` SOL.
