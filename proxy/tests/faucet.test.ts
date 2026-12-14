import crypto from 'node:crypto'
import {
  type Address,
  address,
  createKeyPairSignerFromBytes,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
} from '@solana/kit'
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system'
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  CREATE_ASSOCIATED_TOKEN_IDEMPOTENT_DISCRIMINATOR,
  findAssociatedTokenPda,
  TOKEN_PROGRAM_ADDRESS,
  TRANSFER_CHECKED_DISCRIMINATOR,
} from '@solana-program/token'
import { TOKEN_2022_PROGRAM_ADDRESS } from '@solana-program/token-2022'
import { describe, expect, it, vi } from 'vitest'
import { loadConfig } from '../src/config.js'
import type { ApiErrorResponse, FaucetResponse } from '../src/contract.js'
import { createApp } from '../src/create-app.js'
import { DEVNET_FAUCET_MINTS, DEVNET_GENESIS_HASH } from '../src/routes/faucet.js'
import type { FetchLike } from '../src/upstream.js'

const RPC_URL = 'https://rpc.example.test/devnet?api-key=super-secret-rpc-token'
const VALID_BLOCKHASH = '11111111111111111111111111111111'
const MAINNET_GENESIS_HASH = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'

/** Generates a valid 64-byte solana-keygen style Ed25519 keypair JSON string for tests. */
async function generateTestKeypair(): Promise<{ secretJson: string; address: Address; bytes: Uint8Array }> {
  const kp = crypto.generateKeyPairSync('ed25519')
  const privJwk = kp.privateKey.export({ format: 'jwk' }) as { d: string }
  const pubJwk = kp.publicKey.export({ format: 'jwk' }) as { x: string }
  const secret32 = Buffer.from(privJwk.d, 'base64url')
  const pub32 = Buffer.from(pubJwk.x, 'base64url')
  const bytes = new Uint8Array(64)
  bytes.set(secret32, 0)
  bytes.set(pub32, 32)
  const signer = await createKeyPairSignerFromBytes(bytes)
  return {
    secretJson: JSON.stringify(Array.from(bytes)),
    address: signer.address,
    bytes,
  }
}

interface MockRpcOptions {
  genesisHash?: string
  recipientUsdcRaw?: string
  recipientSolLamports?: number
  sendTransactionError?: unknown
  signatureStatuses?: Array<{ err: unknown; confirmationStatus: string | null } | null>
  onSendTransaction?: (encodedTx: string) => void
}

function createMockRpcFetch(options: MockRpcOptions = {}): {
  fetchFn: FetchLike
  methods: string[]
} {
  const methods: string[] = []
  let statusCallIndex = 0
  const genesisHash = options.genesisHash ?? DEVNET_GENESIS_HASH
  const recipientUsdcRaw = options.recipientUsdcRaw ?? '0'
  const recipientSolLamports = options.recipientSolLamports ?? 0
  const signatureStatuses = options.signatureStatuses ?? [{ err: null, confirmationStatus: 'confirmed' }]

  const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      id: number
      method: string
      params?: unknown[]
    }
    methods.push(body.method)

    const ok = (result: unknown) =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result }), { status: 200 })

    switch (body.method) {
      case 'getGenesisHash':
        return ok(genesisHash)
      case 'getTokenAccountsByOwner': {
        const value =
          recipientUsdcRaw === '0'
            ? []
            : [
                {
                  account: {
                    data: {
                      parsed: {
                        info: {
                          tokenAmount: {
                            amount: recipientUsdcRaw,
                            decimals: 6,
                          },
                        },
                      },
                    },
                  },
                },
              ]
        return ok({ context: { slot: 100 }, value })
      }
      case 'getBalance':
        return ok({ context: { slot: 100 }, value: recipientSolLamports })
      case 'getLatestBlockhash':
        return ok({
          context: { slot: 100 },
          value: { blockhash: VALID_BLOCKHASH, lastValidBlockHeight: 500 },
        })
      case 'sendTransaction': {
        if (options.sendTransactionError) {
          return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: options.sendTransactionError }), {
            status: 200,
          })
        }
        const encodedTx = String(body.params?.[0] ?? '')
        options.onSendTransaction?.(encodedTx)
        return ok('5mockFaucetSignature11111111111111111111111111111111111111111111111111111111111111111111')
      }
      case 'getSignatureStatuses': {
        const nextStatus = signatureStatuses[Math.min(statusCallIndex, signatureStatuses.length - 1)] ?? null
        statusCallIndex += 1
        return ok({ context: { slot: 101 }, value: [nextStatus] })
      }
      default:
        return new Response(
          JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32601, message: 'Method not found' } }),
          { status: 200 },
        )
    }
  }) as unknown as FetchLike

  return { fetchFn, methods }
}

function readU64LE(bytes: Uint8Array, offset: number): bigint {
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 8)
  return view.getBigUint64(0, true)
}

function postFaucet(app: ReturnType<typeof createApp>, body: unknown, ip = '203.0.113.10') {
  return app.request('/faucet', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

describe('POST /faucet', () => {
  it('returns 503 FAUCET_DISABLED when FAUCET_SECRET_KEY is missing or invalid', async () => {
    const recipient = await generateTestKeypair()

    const cases = [
      undefined,
      '',
      'not-json-secret-material',
      '[1,2,3]',
      JSON.stringify(new Array(64).fill(999)),
      // 64 valid bytes where public key portion does not match private key
      JSON.stringify(new Array(64).fill(7)),
    ]

    for (const rawKey of cases) {
      const config = loadConfig({
        SOLANA_RPC_URL: RPC_URL,
        ...(rawKey !== undefined ? { FAUCET_SECRET_KEY: rawKey } : {}),
      })
      const { fetchFn } = createMockRpcFetch()
      const app = createApp(config, { fetchFn })

      const res = await postFaucet(app, { address: recipient.address })
      expect(res.status).toBe(503)
      const text = await res.text()
      if (rawKey && rawKey.length > 0) {
        expect(text).not.toContain(rawKey)
      }
      const body = JSON.parse(text) as ApiErrorResponse
      expect(body.error.code).toBe('FAUCET_DISABLED')
      expect(fetchFn).not.toHaveBeenCalled()
    }
  })

  it('rejects a bad address without echoing user input or secrets', async () => {
    const faucet = await generateTestKeypair()
    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const { fetchFn } = createMockRpcFetch()
    const app = createApp(config, { fetchFn })

    const invalidInputs = [
      { address: 'not-a-solana-address' },
      { address: '0OIl11111111111111111111111111111111' },
      { address: '' },
      {},
      'not valid json',
    ]

    for (const [index, payload] of invalidInputs.entries()) {
      const res = await postFaucet(app, payload, `203.0.113.${index + 1}`)
      expect(res.status).toBe(400)
      const text = await res.text()
      expect(text).not.toContain('not-a-solana-address')
      expect(text).not.toContain(faucet.secretJson)
      const body = JSON.parse(text) as ApiErrorResponse
      expect(body.error.code).toBe('BAD_REQUEST')
    }
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('refuses with 503 on a non-devnet genesis hash and caches the genesis check', async () => {
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const { fetchFn, methods } = createMockRpcFetch({ genesisHash: MAINNET_GENESIS_HASH })
    const app = createApp(config, { fetchFn })

    const first = await postFaucet(app, { address: recipient.address }, '203.0.113.1')
    expect(first.status).toBe(503)
    const firstBody = (await first.json()) as ApiErrorResponse
    expect(firstBody.error.code).toBe('FAUCET_DISABLED')

    const second = await postFaucet(app, { address: recipient.address }, '203.0.113.2')
    expect(second.status).toBe(503)
    expect(methods).toEqual(['getGenesisHash'])
  })

  it('returns 409 ALREADY_FUNDED without sending when recipient holds >= 50 test USDC', async () => {
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const { fetchFn, methods } = createMockRpcFetch({
      recipientUsdcRaw: '50000000', // 50.000000 USDC
    })
    const app = createApp(config, { fetchFn })

    const res = await postFaucet(app, { address: recipient.address })
    expect(res.status).toBe(409)
    const body = (await res.json()) as ApiErrorResponse
    expect(body.error.code).toBe('ALREADY_FUNDED')
    expect(methods).toEqual(['getGenesisHash', 'getTokenAccountsByOwner'])
  })

  it('enforces a dedicated per-IP limit of 3 requests per hour separate from the general limiter', async () => {
    let nowMs = 1_700_000_000_000
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
      RATE_LIMIT_PER_MIN: '2',
      COINGECKO_API_KEY: 'cg-test-key',
    })
    const { fetchFn } = createMockRpcFetch({ recipientUsdcRaw: '50000000' })
    const app = createApp(config, { fetchFn, now: () => nowMs })

    // 3 faucet calls from same IP succeed (409 ALREADY_FUNDED), 4th is rate limited
    for (let i = 0; i < 3; i++) {
      const res = await postFaucet(app, { address: recipient.address }, '198.51.100.5')
      expect(res.status).toBe(409)
      expect(res.headers.get('X-RateLimit-Limit')).toBe('3')
      expect(res.headers.get('X-RateLimit-Remaining')).toBe(String(2 - i))
    }

    const blocked = await postFaucet(app, { address: recipient.address }, '198.51.100.5')
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('Retry-After')).toBe('3600')
    const blockedBody = (await blocked.json()) as ApiErrorResponse
    expect(blockedBody.error.code).toBe('RATE_LIMITED')

    // Different IP is still allowed on /faucet
    const otherIp = await postFaucet(app, { address: recipient.address }, '198.51.100.6')
    expect(otherIp.status).toBe(409)

    // General limiter for the blocked IP is unaffected by /faucet calls
    const healthRes = await app.request('/cg/prices?ids=usd-coin', {
      headers: { 'x-forwarded-for': '198.51.100.5' },
    })
    expect(healthRes.status).not.toBe(429)

    // After 1 hour, the faucet limiter resets
    nowMs += 60 * 60 * 1000
    const resetRes = await postFaucet(app, { address: recipient.address }, '198.51.100.5')
    expect(resetRes.status).toBe(409)
  })

  it('builds one signed tx with create-idempotent ATAs, transferChecked amounts, and 0.03 SOL when SOL < 0.02', async () => {
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    let capturedWireTx = ''

    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const { fetchFn, methods } = createMockRpcFetch({
      recipientUsdcRaw: '49999999', // just under 50 USDC -> allowed
      recipientSolLamports: 19_999_999, // just under 0.02 SOL -> include 0.03 SOL
      onSendTransaction: (encodedTx) => {
        capturedWireTx = encodedTx
      },
    })
    const app = createApp(config, { fetchFn, sleep: async () => {} })

    const res = await postFaucet(app, { address: recipient.address })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')

    const rawText = await res.text()
    expect(rawText).not.toContain(faucet.secretJson)
    expect(rawText).not.toContain(RPC_URL)
    expect(rawText).not.toContain('super-secret-rpc-token')

    const body = JSON.parse(rawText) as FaucetResponse
    expect(body).toEqual({
      signature: '5mockFaucetSignature11111111111111111111111111111111111111111111111111111111111111111111',
      sent: {
        usdc: '100',
        xaut0: '0.05',
        paxg: '0.05',
        sol: '0.03',
      },
    })

    expect(methods).toEqual([
      'getGenesisHash',
      'getTokenAccountsByOwner',
      'getBalance',
      'getLatestBlockhash',
      'sendTransaction',
      'getSignatureStatuses',
    ])

    // Decode the exact wire transaction and verify instructions, accounts, programs, and amounts
    const txBytes = getBase64Encoder().encode(capturedWireTx)
    const tx = getTransactionDecoder().decode(txBytes)
    const compiled = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
    expect(compiled.version).toBe(0)
    if (compiled.version !== 0) throw new Error('Expected v0 transaction')
    const accounts = compiled.staticAccounts

    // Fee payer is the faucet wallet
    expect(accounts[0]).toBe(faucet.address)
    // 3 create-idempotent ATAs + 3 transferChecked + 1 transferSol = 7 instructions
    expect(compiled.instructions).toHaveLength(7)

    const [
      [faucetUsdcAta],
      [recipientUsdcAta],
      [faucetXaut0Ata],
      [recipientXaut0Ata],
      [faucetPaxgAta],
      [recipientPaxgAta],
    ] = await Promise.all([
      findAssociatedTokenPda({
        owner: faucet.address,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.USDC.mint,
      }),
      findAssociatedTokenPda({
        owner: recipient.address,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.USDC.mint,
      }),
      findAssociatedTokenPda({
        owner: faucet.address,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.XAUt0.mint,
      }),
      findAssociatedTokenPda({
        owner: recipient.address,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.XAUt0.mint,
      }),
      findAssociatedTokenPda({
        owner: faucet.address,
        tokenProgram: TOKEN_2022_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.PAXG.mint,
      }),
      findAssociatedTokenPda({
        owner: recipient.address,
        tokenProgram: TOKEN_2022_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.PAXG.mint,
      }),
    ])

    const expectedTransfers = [
      {
        createIdx: 0,
        transferIdx: 1,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.USDC.mint,
        faucetAta: faucetUsdcAta,
        recipientAta: recipientUsdcAta,
        amount: 100_000_000n,
        decimals: 6,
      },
      {
        createIdx: 2,
        transferIdx: 3,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.XAUt0.mint,
        faucetAta: faucetXaut0Ata,
        recipientAta: recipientXaut0Ata,
        amount: 50_000n,
        decimals: 6,
      },
      {
        createIdx: 4,
        transferIdx: 5,
        tokenProgram: TOKEN_2022_PROGRAM_ADDRESS,
        mint: DEVNET_FAUCET_MINTS.PAXG.mint,
        faucetAta: faucetPaxgAta,
        recipientAta: recipientPaxgAta,
        amount: 50_000n,
        decimals: 6,
      },
    ]

    for (const spec of expectedTransfers) {
      const createIx = compiled.instructions[spec.createIdx]!
      expect(accounts[createIx.programAddressIndex]).toBe(ASSOCIATED_TOKEN_PROGRAM_ADDRESS)
      expect(createIx.data).toEqual(new Uint8Array([CREATE_ASSOCIATED_TOKEN_IDEMPOTENT_DISCRIMINATOR]))
      const createAccs = (createIx.accountIndices ?? []).map((idx) => accounts[idx])
      expect(createAccs).toEqual([
        faucet.address,
        spec.recipientAta,
        recipient.address,
        spec.mint,
        SYSTEM_PROGRAM_ADDRESS,
        spec.tokenProgram,
      ])

      const transferIx = compiled.instructions[spec.transferIdx]!
      expect(accounts[transferIx.programAddressIndex]).toBe(spec.tokenProgram)
      const transferData = new Uint8Array(transferIx.data ?? [])
      expect(transferData[0]).toBe(TRANSFER_CHECKED_DISCRIMINATOR)
      expect(readU64LE(transferData, 1)).toBe(spec.amount)
      expect(transferData[9]).toBe(spec.decimals)
      const transferAccs = (transferIx.accountIndices ?? []).map((idx) => accounts[idx])
      expect(transferAccs).toEqual([spec.faucetAta, spec.mint, spec.recipientAta, faucet.address])
    }

    // 7th instruction: SystemProgram TransferSol of 0.03 SOL (30_000_000 lamports)
    const solIx = compiled.instructions[6]!
    expect(accounts[solIx.programAddressIndex]).toBe(SYSTEM_PROGRAM_ADDRESS)
    const solData = new Uint8Array(solIx.data ?? [])
    // System transfer discriminator = u32 LE 2, followed by u64 LE lamports
    expect(new DataView(solData.buffer, solData.byteOffset, 4).getUint32(0, true)).toBe(2)
    expect(readU64LE(solData, 4)).toBe(30_000_000n)
    const solAccs = (solIx.accountIndices ?? []).map((idx) => accounts[idx])
    expect(solAccs).toEqual([faucet.address, recipient.address])
  })

  it('omits SOL transfer when recipient already has >= 0.02 SOL', async () => {
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    let capturedWireTx = ''

    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const { fetchFn } = createMockRpcFetch({
      recipientUsdcRaw: '0',
      recipientSolLamports: 20_000_000, // exactly 0.02 SOL -> no SOL transfer
      onSendTransaction: (encodedTx) => {
        capturedWireTx = encodedTx
      },
    })
    const app = createApp(config, { fetchFn, sleep: async () => {} })

    const res = await postFaucet(app, { address: recipient.address })
    expect(res.status).toBe(200)
    const body = (await res.json()) as FaucetResponse
    expect(body.sent.sol).toBe('0')

    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(capturedWireTx))
    const compiled = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
    expect(compiled.version).toBe(0)
    if (compiled.version !== 0) throw new Error('Expected v0 transaction')
    expect(compiled.instructions).toHaveLength(6)
  })

  it('maps faucet out-of-funds RPC simulation errors to 503 FAUCET_EMPTY without leaking internals', async () => {
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const { fetchFn } = createMockRpcFetch({
      sendTransactionError: {
        code: -32002,
        message: `Transaction simulation failed at ${RPC_URL}: custom program error: 0x1`,
        data: {
          err: { InstructionError: [1, { Custom: 1 }] },
          logs: ['Program log: Error: insufficient funds'],
        },
      },
    })
    const app = createApp(config, { fetchFn, sleep: async () => {} })

    const res = await postFaucet(app, { address: recipient.address })
    expect(res.status).toBe(503)
    const text = await res.text()
    expect(text).not.toContain(RPC_URL)
    expect(text).not.toContain('super-secret-rpc-token')
    expect(text).not.toContain(faucet.secretJson)
    const body = JSON.parse(text) as ApiErrorResponse
    expect(body.error.code).toBe('FAUCET_EMPTY')
  })

  it('maps generic RPC failures to 502 UPSTREAM_ERROR and never leaks secret key or RPC URL', async () => {
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const fetchFn = vi.fn(async () => {
      throw new Error(`connect ECONNREFUSED ${RPC_URL} key=${faucet.secretJson}`)
    }) as unknown as FetchLike
    const app = createApp(config, { fetchFn })

    const res = await postFaucet(app, { address: recipient.address })
    expect(res.status).toBe(502)
    const text = await res.text()
    expect(text).not.toContain(RPC_URL)
    expect(text).not.toContain('super-secret-rpc-token')
    expect(text).not.toContain(faucet.secretJson)
    expect(text).not.toContain('ECONNREFUSED')
    const body = JSON.parse(text) as ApiErrorResponse
    expect(body.error.code).toBe('UPSTREAM_ERROR')
  })

  it('returns 504 UPSTREAM_TIMEOUT when confirmation does not arrive in time', async () => {
    let nowMs = 1_700_000_000_000
    const faucet = await generateTestKeypair()
    const recipient = await generateTestKeypair()
    const config = loadConfig({
      SOLANA_RPC_URL: RPC_URL,
      FAUCET_SECRET_KEY: faucet.secretJson,
    })
    const { fetchFn } = createMockRpcFetch({
      signatureStatuses: [null],
    })
    const app = createApp(config, {
      fetchFn,
      now: () => nowMs,
      sleep: async (ms) => {
        nowMs += ms
      },
      faucetConfirmTimeoutMs: 2_000,
      faucetConfirmPollIntervalMs: 1_000,
    })

    const res = await postFaucet(app, { address: recipient.address })
    expect(res.status).toBe(504)
    const body = (await res.json()) as ApiErrorResponse
    expect(body.error.code).toBe('UPSTREAM_TIMEOUT')
    // Ensure a valid address check still accepts standard addresses
    expect(address(recipient.address)).toBe(recipient.address)
  })
})
