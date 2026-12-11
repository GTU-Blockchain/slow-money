# Contributing to Slow Money

Welcome! For local setup, Android emulator / MWA wallet configuration, and devnet tooling, see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Claiming a Task

1. Pick an unchecked item in [docs/TODO.md](docs/TODO.md).
2. Replace `(@?)` with your name/handle to claim it, and check the box once your PR merges.
3. Read the relevant sections of [docs/TECHNICAL.md](docs/TECHNICAL.md) before coding.
4. Whenever an `[Açık]` decision is resolved or an architecture/contract change is made, update `docs/TECHNICAL.md` (and `docs/proxy-api.md` + `proxy/src/contract.ts` together when changing proxy routes) in the same PR.

## Branches, Commits, and Pull Requests

- **Branch naming:** `feat/<short-name>`, `fix/<short-name>`, `docs/<short-name>`, `chore/<short-name>`.
- **Language:** Write commit messages, PR titles, and PR descriptions in **English**.
- **Protected `main`:** Never push directly to `main` and never force-push to `main`. Every change lands through a small, focused Pull Request with a green `ci` check.
- **Local verification before pushing:**
  ```bash
  npm run typecheck && npm run lint && npm test
  ```

## `CLAUDE.md`

[CLAUDE.md](CLAUDE.md) documents the binding project rules and product invariants (including the immutable withdrawal delay, non-advisory copy, CoinGecko attribution, and "Not financial advice" notice). Read it before making changes and keep it up to date when decisions change.

## Secrets and Keys Policy

- **Never commit secrets.** Never place API keys, RPC URLs with keys, private keys, seed phrases, or real `.env` files in code, commits, logs, test fixtures, issues, or PRs.
- Real API keys belong strictly in gitignored `proxy/.env` (local) and Vercel environment variables (production) — **never** in `app/` (`EXPO_PUBLIC_*` values are embedded into the compiled APK).
- If a key is committed by accident, revoke and rotate it immediately in the provider dashboard, notify the team, and then clean up git history.

## Releases

Signed release APKs are cut only by the repository admin near submission. See [docs/RELEASE.md](docs/RELEASE.md).
