import {
  type Address,
  address,
  appendTransactionMessageInstructions,
  type Blockhash,
  createKeyPairSignerFromBytes,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  type Instruction,
  isAddress,
  type KeyPairSigner,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from '@solana/kit'
import { getTransferSolInstruction } from '@solana-program/system'
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token'
import {
  getCreateAssociatedTokenIdempotentInstruction as getCreateAssociatedToken2022IdempotentInstruction,
  getTransferCheckedInstruction as getTransferChecked2022Instruction,
  TOKEN_2022_PROGRAM_ADDRESS,
} from '@solana-program/token-2022'
import { Hono } from 'hono'
import { z } from 'zod'
import type { ProxyConfig } from '../config.js'
import type { FaucetResponse } from '../contract.js'
import { ProxyError } from '../errors.js'
import { type FetchLike, fetchUpstreamJson } from '../upstream.js'

export const DEVNET_GENESIS_HASH = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'

export const FAUCET_RATE_LIMIT_PER_HOUR = 3
export const FAUCET_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000

const MAX_FAUCET_BODY_BYTES = 4 * 1024
const DEFAULT_CONFIRM_TIMEOUT_MS = 20_000
const DEFAULT_CONFIRM_POLL_INTERVAL_MS = 1_000

/** Devnet test mints from program/scripts/devnet-mints.json (all 6 decimals). */
export const DEVNET_FAUCET_MINTS = {
  USDC: {
    mint: address('HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu'),
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
    decimals: 6,
    rawAmount: 100_000_000n,
    uiAmount: '100',
  },
  XAUt0: {
    mint: address('2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6'),
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
    decimals: 6,
    rawAmount: 50_000n,
    uiAmount: '0.05',
  },
  PAXG: {
    mint: address('CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz'),
    tokenProgram: TOKEN_2022_PROGRAM_ADDRESS,
    decimals: 6,
    rawAmount: 50_000n,
    uiAmount: '0.05',
  },
} as const

/** Skip sending if the recipient already holds at least 50 devnet test USDC (6 decimals). */
export const ALREADY_FUNDED_USDC_RAW = 50_000_000n

/** Send 0.03 SOL only when the recipient holds less than 0.02 SOL. */
export const SOL_TOPUP_THRESHOLD_LAMPORTS = 20_000_000n
export const SOL_TOPUP_AMOUNT_LAMPORTS = 30_000_000n

const faucetBodySchema = z.object({
  address: z
    .string()
    .trim()
    .refine((value) => isAddress(value), {
      message: 'address must be a valid Solana base58 address',
    }),
})

export interface FaucetRouteDeps {
  config: ProxyConfig
  fetchFn: FetchLike
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  confirmTimeoutMs?: number
  confirmPollIntervalMs?: number
}

interface TokenAccountsByOwnerResult {
  value?: Array<{
    account?: {
      data?: {
        parsed?: {
          info?: {
            tokenAmount?: {
              amount?: string
            }
          }
        }
      }
    }
  }>
}

interface BalanceResult {
  value?: number | bigint
}

interface LatestBlockhashResult {
  value?: {
    blockhash?: string
    lastValidBlockHeight?: number | bigint
  }
}

interface SignatureStatusesResult {
  value?: Array<{
    err: unknown
    confirmationStatus?: string | null
  } | null>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const INSUFFICIENT_FUNDS_RE =
  /insufficient funds|insufficient lamports|insufficientfundsforrent|insufficientfundsforfee|no record of a prior credit|custom program error:\s*0x1\b/i

function isInsufficientFundsErrorValue(value: unknown): boolean {
  if (typeof value === 'string') {
    return INSUFFICIENT_FUNDS_RE.test(value)
  }
  if (!isPlainObject(value)) return false

  // Both System Program and SPL Token / Token-2022 use custom error code 1 for insufficient funds.
  if (Array.isArray(value.InstructionError) && value.InstructionError.length === 2) {
    const detail = value.InstructionError[1]
    if (isPlainObject(detail) && detail.Custom === 1) {
      return true
    }
    if (typeof detail === 'string' && INSUFFICIENT_FUNDS_RE.test(detail)) {
      return true
    }
  }

  for (const key of Object.keys(value)) {
    if (INSUFFICIENT_FUNDS_RE.test(key)) return true
  }

  return false
}

function isInsufficientFundsRpcError(rpcError: unknown): boolean {
  if (!isPlainObject(rpcError)) return false
  if (typeof rpcError.message === 'string' && INSUFFICIENT_FUNDS_RE.test(rpcError.message)) {
    return true
  }
  const data = rpcError.data
  if (isPlainObject(data)) {
    if (isInsufficientFundsErrorValue(data.err)) return true
    if (Array.isArray(data.logs)) {
      for (const line of data.logs) {
        if (typeof line === 'string' && INSUFFICIENT_FUNDS_RE.test(line)) {
          return true
        }
      }
    }
  }
  return false
}

async function parseRequestBody(request: Request): Promise<Address> {
  const contentLengthHeader = request.headers.get('content-length')
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader)
    if (Number.isFinite(contentLength) && contentLength > MAX_FAUCET_BODY_BYTES) {
      throw new ProxyError(413, 'PAYLOAD_TOO_LARGE', `Request body exceeds ${MAX_FAUCET_BODY_BYTES} byte limit`)
    }
  }

  let rawText: string
  try {
    rawText = await request.text()
  } catch {
    throw new ProxyError(400, 'BAD_REQUEST', 'Invalid request body')
  }

  if (new TextEncoder().encode(rawText).byteLength > MAX_FAUCET_BODY_BYTES) {
    throw new ProxyError(413, 'PAYLOAD_TOO_LARGE', `Request body exceeds ${MAX_FAUCET_BODY_BYTES} byte limit`)
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText) as unknown
  } catch {
    throw new ProxyError(400, 'BAD_REQUEST', 'Request body must be valid JSON')
  }

  const parsed = faucetBodySchema.safeParse(parsedJson)
  if (!parsed.success) {
    // Never echo user-supplied address values in validation errors.
    throw new ProxyError(400, 'BAD_REQUEST', 'address must be a valid Solana base58 address')
  }

  return address(parsed.data.address)
}

export function createFaucetRoutes({
  config,
  fetchFn,
  now = () => Date.now(),
  sleep = defaultSleep,
  confirmTimeoutMs = DEFAULT_CONFIRM_TIMEOUT_MS,
  confirmPollIntervalMs = DEFAULT_CONFIRM_POLL_INTERVAL_MS,
}: FaucetRouteDeps): Hono {
  const app = new Hono()

  let cachedSignerPromise: Promise<KeyPairSigner> | null = null
  let cachedGenesisHash: string | null = null
  let rpcRequestId = 1

  async function getFaucetSigner(): Promise<KeyPairSigner> {
    if (!config.faucetSecretKey) {
      throw new ProxyError(503, 'FAUCET_DISABLED', 'Devnet faucet is disabled')
    }
    if (!cachedSignerPromise) {
      cachedSignerPromise = createKeyPairSignerFromBytes(config.faucetSecretKey)
    }
    try {
      return await cachedSignerPromise
    } catch {
      cachedSignerPromise = null
      throw new ProxyError(503, 'FAUCET_DISABLED', 'Devnet faucet is disabled')
    }
  }

  async function rpcCall<T>(rpcUrl: string, method: string, params: unknown[], failureMessage: string): Promise<T> {
    const id = rpcRequestId++
    const upstream = await fetchUpstreamJson<unknown>({
      url: rpcUrl,
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method,
        params,
      }),
      timeoutMs: config.upstreamTimeoutMs,
      serviceName: 'Solana RPC',
      fetchFn,
    })

    if (!isPlainObject(upstream)) {
      throw new ProxyError(502, 'UPSTREAM_ERROR', 'Solana RPC returned an invalid response')
    }

    if ('error' in upstream && upstream.error !== undefined) {
      if (isInsufficientFundsRpcError(upstream.error)) {
        throw new ProxyError(503, 'FAUCET_EMPTY', 'The devnet faucet is temporarily out of funds.')
      }
      throw new ProxyError(502, 'UPSTREAM_ERROR', failureMessage)
    }

    if (!('result' in upstream)) {
      throw new ProxyError(502, 'UPSTREAM_ERROR', 'Solana RPC returned an invalid response')
    }

    return upstream.result as T
  }

  async function assertDevnetCluster(rpcUrl: string): Promise<void> {
    if (cachedGenesisHash === null) {
      const genesis = await rpcCall<unknown>(rpcUrl, 'getGenesisHash', [], 'Failed to verify Solana cluster')
      if (typeof genesis !== 'string' || genesis.trim().length === 0) {
        throw new ProxyError(502, 'UPSTREAM_ERROR', 'Solana RPC returned an invalid genesis hash')
      }
      cachedGenesisHash = genesis.trim()
    }

    if (cachedGenesisHash !== DEVNET_GENESIS_HASH) {
      throw new ProxyError(503, 'FAUCET_DISABLED', 'Faucet is only available on Solana devnet')
    }
  }

  async function fetchRecipientUsdcBalance(rpcUrl: string, recipient: Address): Promise<bigint> {
    const result = await rpcCall<TokenAccountsByOwnerResult>(
      rpcUrl,
      'getTokenAccountsByOwner',
      [recipient, { mint: DEVNET_FAUCET_MINTS.USDC.mint }, { encoding: 'jsonParsed', commitment: 'confirmed' }],
      'Failed to check recipient token balance',
    )

    if (!isPlainObject(result) || !Array.isArray(result.value)) {
      throw new ProxyError(502, 'UPSTREAM_ERROR', 'Solana RPC returned an invalid token account response')
    }

    let total = 0n
    for (const entry of result.value) {
      const rawAmount = entry?.account?.data?.parsed?.info?.tokenAmount?.amount
      if (typeof rawAmount === 'string' && /^\d+$/.test(rawAmount)) {
        total += BigInt(rawAmount)
      }
    }
    return total
  }

  async function confirmTransaction(rpcUrl: string, signature: string): Promise<void> {
    const deadlineMs = now() + confirmTimeoutMs

    while (true) {
      const result = await rpcCall<SignatureStatusesResult>(
        rpcUrl,
        'getSignatureStatuses',
        [[signature], { searchTransactionHistory: false }],
        'Failed to confirm faucet transaction',
      )

      const status = isPlainObject(result) && Array.isArray(result.value) ? result.value[0] : null
      if (status && status.err !== null && status.err !== undefined) {
        if (isInsufficientFundsErrorValue(status.err)) {
          throw new ProxyError(503, 'FAUCET_EMPTY', 'The devnet faucet is temporarily out of funds.')
        }
        throw new ProxyError(502, 'UPSTREAM_ERROR', 'Faucet transaction failed on devnet')
      }

      if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') {
        return
      }

      const remainingMs = deadlineMs - now()
      if (remainingMs <= 0) {
        throw new ProxyError(504, 'UPSTREAM_TIMEOUT', 'Timed out waiting for faucet transaction confirmation')
      }

      await sleep(Math.min(confirmPollIntervalMs, remainingMs))
    }
  }

  /**
   * POST /faucet
   * Devnet-only test-token faucet: sends 100 USDC, 0.05 XAUt0, 0.05 PAXG, and optionally 0.03 SOL
   * in one transaction signed by the dedicated faucet wallet.
   */
  app.post('/faucet', async (c) => {
    c.header('Cache-Control', 'no-store')

    const faucetSigner = await getFaucetSigner()
    const rpcUrl = config.solanaRpcUrl
    if (!rpcUrl) {
      throw new ProxyError(503, 'UPSTREAM_NOT_CONFIGURED', 'SOLANA_RPC_URL is not configured')
    }

    const recipient = await parseRequestBody(c.req.raw)

    await assertDevnetCluster(rpcUrl)

    const existingUsdcRaw = await fetchRecipientUsdcBalance(rpcUrl, recipient)
    if (existingUsdcRaw >= ALREADY_FUNDED_USDC_RAW) {
      throw new ProxyError(409, 'ALREADY_FUNDED', 'This wallet already has devnet test tokens.')
    }

    const [balanceResult, blockhashResult] = await Promise.all([
      rpcCall<BalanceResult>(
        rpcUrl,
        'getBalance',
        [recipient, { commitment: 'confirmed' }],
        'Failed to check recipient SOL balance',
      ),
      rpcCall<LatestBlockhashResult>(
        rpcUrl,
        'getLatestBlockhash',
        [{ commitment: 'confirmed' }],
        'Failed to fetch latest devnet blockhash',
      ),
    ])

    const recipientLamportsRaw = isPlainObject(balanceResult) ? balanceResult.value : undefined
    if (
      (typeof recipientLamportsRaw !== 'number' && typeof recipientLamportsRaw !== 'bigint') ||
      (typeof recipientLamportsRaw === 'number' && (!Number.isFinite(recipientLamportsRaw) || recipientLamportsRaw < 0))
    ) {
      throw new ProxyError(502, 'UPSTREAM_ERROR', 'Solana RPC returned an invalid SOL balance')
    }
    const recipientLamports = BigInt(recipientLamportsRaw)
    const needsSol = recipientLamports < SOL_TOPUP_THRESHOLD_LAMPORTS

    const blockhashValue =
      isPlainObject(blockhashResult) && isPlainObject(blockhashResult.value) ? blockhashResult.value : undefined
    const blockhash = blockhashValue?.blockhash
    const lastValidBlockHeightRaw = blockhashValue?.lastValidBlockHeight
    if (
      typeof blockhash !== 'string' ||
      blockhash.length === 0 ||
      (typeof lastValidBlockHeightRaw !== 'number' && typeof lastValidBlockHeightRaw !== 'bigint') ||
      (typeof lastValidBlockHeightRaw === 'number' &&
        (!Number.isInteger(lastValidBlockHeightRaw) || lastValidBlockHeightRaw < 0))
    ) {
      throw new ProxyError(502, 'UPSTREAM_ERROR', 'Solana RPC returned an invalid blockhash')
    }

    const [
      [faucetUsdcAta],
      [recipientUsdcAta],
      [faucetXaut0Ata],
      [recipientXaut0Ata],
      [faucetPaxgAta],
      [recipientPaxgAta],
    ] = await Promise.all([
      findAssociatedTokenPda({
        owner: faucetSigner.address,
        tokenProgram: DEVNET_FAUCET_MINTS.USDC.tokenProgram,
        mint: DEVNET_FAUCET_MINTS.USDC.mint,
      }),
      findAssociatedTokenPda({
        owner: recipient,
        tokenProgram: DEVNET_FAUCET_MINTS.USDC.tokenProgram,
        mint: DEVNET_FAUCET_MINTS.USDC.mint,
      }),
      findAssociatedTokenPda({
        owner: faucetSigner.address,
        tokenProgram: DEVNET_FAUCET_MINTS.XAUt0.tokenProgram,
        mint: DEVNET_FAUCET_MINTS.XAUt0.mint,
      }),
      findAssociatedTokenPda({
        owner: recipient,
        tokenProgram: DEVNET_FAUCET_MINTS.XAUt0.tokenProgram,
        mint: DEVNET_FAUCET_MINTS.XAUt0.mint,
      }),
      findAssociatedTokenPda({
        owner: faucetSigner.address,
        tokenProgram: DEVNET_FAUCET_MINTS.PAXG.tokenProgram,
        mint: DEVNET_FAUCET_MINTS.PAXG.mint,
      }),
      findAssociatedTokenPda({
        owner: recipient,
        tokenProgram: DEVNET_FAUCET_MINTS.PAXG.tokenProgram,
        mint: DEVNET_FAUCET_MINTS.PAXG.mint,
      }),
    ])

    const instructions: Instruction[] = [
      getCreateAssociatedTokenIdempotentInstruction({
        payer: faucetSigner,
        ata: recipientUsdcAta,
        owner: recipient,
        mint: DEVNET_FAUCET_MINTS.USDC.mint,
        tokenProgram: DEVNET_FAUCET_MINTS.USDC.tokenProgram,
      }),
      getTransferCheckedInstruction({
        source: faucetUsdcAta,
        mint: DEVNET_FAUCET_MINTS.USDC.mint,
        destination: recipientUsdcAta,
        authority: faucetSigner,
        amount: DEVNET_FAUCET_MINTS.USDC.rawAmount,
        decimals: DEVNET_FAUCET_MINTS.USDC.decimals,
      }),
      getCreateAssociatedTokenIdempotentInstruction({
        payer: faucetSigner,
        ata: recipientXaut0Ata,
        owner: recipient,
        mint: DEVNET_FAUCET_MINTS.XAUt0.mint,
        tokenProgram: DEVNET_FAUCET_MINTS.XAUt0.tokenProgram,
      }),
      getTransferCheckedInstruction({
        source: faucetXaut0Ata,
        mint: DEVNET_FAUCET_MINTS.XAUt0.mint,
        destination: recipientXaut0Ata,
        authority: faucetSigner,
        amount: DEVNET_FAUCET_MINTS.XAUt0.rawAmount,
        decimals: DEVNET_FAUCET_MINTS.XAUt0.decimals,
      }),
      getCreateAssociatedToken2022IdempotentInstruction({
        payer: faucetSigner,
        ata: recipientPaxgAta,
        owner: recipient,
        mint: DEVNET_FAUCET_MINTS.PAXG.mint,
        tokenProgram: DEVNET_FAUCET_MINTS.PAXG.tokenProgram,
      }),
      getTransferChecked2022Instruction({
        source: faucetPaxgAta,
        mint: DEVNET_FAUCET_MINTS.PAXG.mint,
        destination: recipientPaxgAta,
        authority: faucetSigner,
        amount: DEVNET_FAUCET_MINTS.PAXG.rawAmount,
        decimals: DEVNET_FAUCET_MINTS.PAXG.decimals,
      }),
    ]

    if (needsSol) {
      instructions.push(
        getTransferSolInstruction({
          source: faucetSigner,
          destination: recipient,
          amount: lamports(SOL_TOPUP_AMOUNT_LAMPORTS),
        }),
      )
    }

    let encodedTx: string
    let expectedSignature: string
    try {
      const txMessage = pipe(
        createTransactionMessage({ version: 0 }),
        (message) => setTransactionMessageFeePayerSigner(faucetSigner, message),
        (message) =>
          setTransactionMessageLifetimeUsingBlockhash(
            {
              blockhash: blockhash as Blockhash,
              lastValidBlockHeight: BigInt(lastValidBlockHeightRaw),
            },
            message,
          ),
        (message) => appendTransactionMessageInstructions(instructions, message),
      )
      const signedTx = await signTransactionMessageWithSigners(txMessage)
      encodedTx = getBase64EncodedWireTransaction(signedTx)
      expectedSignature = getSignatureFromTransaction(signedTx)
    } catch {
      // Never propagate signing internals or key bytes.
      throw new ProxyError(500, 'INTERNAL_ERROR', 'Failed to prepare devnet faucet transaction')
    }

    const submittedSignature = await rpcCall<unknown>(
      rpcUrl,
      'sendTransaction',
      [encodedTx, { encoding: 'base64', preflightCommitment: 'confirmed' }],
      'Failed to send devnet faucet transaction',
    )

    const signature =
      typeof submittedSignature === 'string' && submittedSignature.length > 0 ? submittedSignature : expectedSignature

    await confirmTransaction(rpcUrl, signature)

    const response: FaucetResponse = {
      signature,
      sent: {
        usdc: DEVNET_FAUCET_MINTS.USDC.uiAmount,
        xaut0: DEVNET_FAUCET_MINTS.XAUt0.uiAmount,
        paxg: DEVNET_FAUCET_MINTS.PAXG.uiAmount,
        sol: needsSol ? '0.03' : '0',
      },
    }

    return c.json<FaucetResponse>(response, 200)
  })

  return app
}
