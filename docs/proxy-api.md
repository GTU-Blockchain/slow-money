# Proxy API Contract

HTTP contract between the Slow Money mobile app (`app/`) and the Hono proxy (`proxy/`).
Every request/response type below MUST stay in sync with [`proxy/src/contract.ts`](../proxy/src/contract.ts) in the same PR.

## General Rules

- **Local base URL:** `http://localhost:8787` (Android emulator: `http://10.0.2.2:8787`).
- **Key isolation:** The mobile app sends no API keys. The proxy reads `COINGECKO_API_KEY`, `JUPITER_API_KEY`, and `SOLANA_RPC_URL` strictly from server environment variables (`proxy/.env` locally or Vercel env vars in production) and never forwards client `Authorization` / `Cookie` headers upstream.
- **Missing keys:** The server still starts when an upstream key is unset; only routes depending on that service return `503 UPSTREAM_NOT_CONFIGURED`.
- **Timeouts:** Upstream requests time out after `UPSTREAM_TIMEOUT_MS` (default `8000` ms) and return `504 UPSTREAM_TIMEOUT`.
- **Rate limiting:** `/cg/*` is rate-limited per IP (`RATE_LIMIT_PER_MIN`, default `60`). Responses include `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`; excess calls return `429 RATE_LIMITED` with `Retry-After`. `/health` is exempt.
- **Caching:** CoinGecko endpoints use an in-memory TTL cache configured via env (`CACHE_TTL_PRICES`, `CACHE_TTL_FIAT`, `CACHE_TTL_MARKET_CHART`, `CACHE_TTL_OHLC`, plus a fixed `60` s TTL for `/cg/usage`) and set `X-Cache: HIT | MISS`. Future `/jup/build` and `/rpc` routes are never cached (`Cache-Control: no-store`).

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
| `400` | `BAD_REQUEST` | Missing or invalid query parameter |
| `400` | `UPSTREAM_BAD_REQUEST` | Upstream rejected the request with HTTP 400 |
| `404` | `NOT_FOUND` | Unknown route |
| `429` | `RATE_LIMITED` | Client exceeded proxy IP rate limit |
| `429` | `UPSTREAM_RATE_LIMITED` | Upstream returned HTTP 429 |
| `500` | `INTERNAL_ERROR` | Unexpected proxy error |
| `502` | `UPSTREAM_ERROR` | Upstream unreachable, auth failed, or HTTP 5xx |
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
    "rpc": false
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

## Planned Endpoints (Follow-Up PRs)

Per `docs/TECHNICAL.md` and `docs/TODO.md`, the following uncached (`Cache-Control: no-store`) routes will be added next:

- `GET /jup/build` — Jupiter Swap V2 `/build` (ExactIn only, mainnet atomic swap + deposit).
- `POST /rpc` — Allowlisted Solana JSON-RPC forwarding.
