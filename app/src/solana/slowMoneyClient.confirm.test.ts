import { type Address, address, getAddressEncoder, getBase64Decoder } from '@solana/kit'
import { describe, expect, it, vi } from 'vitest'
import idl from '@/src/idl/slow_money.json'
import { createSlowMoneyClient, type SlowMoneyClientConfig, type SlowMoneyRpc } from '@/src/solana/slowMoneyClient'
import {
  findAssociatedTokenAddress,
  findVaultPda,
  JAR_ACCOUNT_DISCRIMINATOR,
  JAR_ACCOUNT_SIZE,
} from '@/src/solana/slowMoneyProgram'

const PROGRAM_ID = address(idl.address)
const OWNER = address('GsbwXfJraMomNxBcjK9jJ3YuPBQTd7pTvbwEfJvvZoP1')
const STRANGER = address('CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz')
const MINT = address('HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu')
const JAR = address('2GNiEqPkZeHsLP7Zh898ZWXF6HsqmJ1Am7ZTGbZQD9E6')
const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const base64 = getBase64Decoder()

function client(rpc: unknown, overrides: Partial<SlowMoneyClientConfig> = {}) {
  return createSlowMoneyClient({
    rpc: rpc as SlowMoneyRpc,
    programId: PROGRAM_ID,
    owner: OWNER,
    sendTransactions: async () => 'sig',
    cluster: 'devnet',
    simulateOnly: true,
    confirmIntervalMs: 0,
    confirmAttempts: 3,
    ...overrides,
  })
}

const send = <T>(value: T) => ({ send: async () => value })

function statusRpc(...statuses: unknown[]) {
  const getSignatureStatuses = vi.fn()
  for (const status of statuses) getSignatureStatuses.mockReturnValueOnce(send({ value: [status] }))
  getSignatureStatuses.mockReturnValue(send({ value: [null] }))
  return { getSignatureStatuses }
}

describe('confirmSignature', () => {
  it('waits until the cluster confirms', async () => {
    const rpc = statusRpc(null, { err: null, confirmationStatus: 'confirmed' })
    await expect(client(rpc).confirmSignature('sig')).resolves.toBe('confirmed')
    expect(rpc.getSignatureStatuses).toHaveBeenCalledTimes(2)
  })

  it('reports unconfirmed after the last attempt', async () => {
    const rpc = statusRpc({ err: null, confirmationStatus: 'processed' })
    await expect(client(rpc).confirmSignature('sig')).resolves.toBe('unconfirmed')
    expect(rpc.getSignatureStatuses).toHaveBeenCalledTimes(3)
  })

  it('throws when the transaction failed on-chain', async () => {
    const rpc = statusRpc({ err: { InstructionError: [0, 'Custom'] }, confirmationStatus: 'confirmed' })
    await expect(client(rpc).confirmSignature('sig')).rejects.toThrow(/failed on-chain/)
  })

  it('keeps polling through an RPC error', async () => {
    const rpc = statusRpc()
    rpc.getSignatureStatuses.mockReset()
    rpc.getSignatureStatuses.mockReturnValueOnce({ send: async () => Promise.reject(new Error('429')) })
    rpc.getSignatureStatuses.mockReturnValue(send({ value: [{ err: null, confirmationStatus: 'finalized' }] }))
    await expect(client(rpc).confirmSignature('sig')).resolves.toBe('confirmed')
  })
})

async function depositRpc(jarOwner: Address) {
  const jar = new Uint8Array(JAR_ACCOUNT_SIZE)
  jar.set(JAR_ACCOUNT_DISCRIMINATOR, 0)
  jar.set(getAddressEncoder().encode(jarOwner), 8)
  jar.set(getAddressEncoder().encode(MINT), 40)
  const mint = new Uint8Array(82)
  mint[44] = 6
  const ata = await findAssociatedTokenAddress(OWNER, MINT, TOKEN_PROGRAM)
  const accounts: Record<string, { data: [string, 'base64']; owner: Address }> = {
    [JAR]: { data: [base64.decode(jar), 'base64'], owner: PROGRAM_ID },
    [MINT]: { data: [base64.decode(mint), 'base64'], owner: TOKEN_PROGRAM },
    [ata]: { data: ['', 'base64'], owner: TOKEN_PROGRAM },
  }
  return {
    getAccountInfo: (key: Address) => send({ value: accounts[key] ?? null }),
    getTokenAccountBalance: () => send({ value: { amount: '100000000', decimals: 6 } }),
  }
}

describe('deposit guards', () => {
  it('refuses a jar that belongs to another wallet', async () => {
    const sendTransactions = vi.fn(async () => 'sig')
    const rpc = await depositRpc(STRANGER)
    await expect(client(rpc, { sendTransactions }).deposit({ jar: JAR, amountUi: '1' })).rejects.toThrow(
      /another wallet/,
    )
    expect(sendTransactions).not.toHaveBeenCalled()
  })

  it.each([
    ['no cap is configured', {}, /spending cap/],
    ['the price is unknown', { maxLiveUsdc: 1, fetchUsdPrice: async () => Number.NaN }, /spending cap/],
    ['the amount is over the cap', { maxLiveUsdc: 1, fetchUsdPrice: async () => 1 }, /limited/],
  ])('blocks a live mainnet deposit when %s', async (_, config, message) => {
    const sendTransactions = vi.fn(async () => 'sig')
    const rpc = await depositRpc(OWNER)
    const live = client(rpc, { cluster: 'mainnet-beta', simulateOnly: false, sendTransactions, ...config })
    await expect(live.deposit({ jar: JAR, amountUi: '2' })).rejects.toThrow(message)
    expect(sendTransactions).not.toHaveBeenCalled()
  })

  it('allows a live mainnet deposit under the cap', async () => {
    const rpc = await depositRpc(OWNER)
    const live = client(rpc, {
      cluster: 'mainnet-beta',
      simulateOnly: false,
      maxLiveUsdc: 1,
      fetchUsdPrice: async () => 1,
    })
    await expect(live.deposit({ jar: JAR, amountUi: '1' })).resolves.toMatchObject({ amount: 1_000_000n })
  })
})

describe('fetchJarActivity', () => {
  it('lists deposits and withdrawals from vault balance changes, skipping failed ones', async () => {
    const [vault] = await findVaultPda(PROGRAM_ID, JAR)
    const tx = (pre: string | null, post: string, blockTime: bigint) => ({
      blockTime,
      transaction: { message: { accountKeys: [OWNER, vault] } },
      meta: {
        err: null,
        preTokenBalances: pre === null ? [] : [{ accountIndex: 1, uiTokenAmount: { amount: pre } }],
        postTokenBalances: [{ accountIndex: 1, uiTokenAmount: { amount: post } }],
      },
    })
    const transactions: Record<string, unknown> = {
      out: tx('150', '50', 30n),
      request: tx('150', '150', 20n),
      in: tx(null, '150', 10n),
    }
    const rpc = {
      getSignaturesForAddress: () =>
        send([
          { signature: 'out', err: null },
          { signature: 'bad', err: {} },
          { signature: 'request', err: null },
          { signature: 'in', err: null },
        ]),
      getTransaction: (signature: string) => send(transactions[signature]),
    }
    await expect(client(rpc).fetchJarActivity(JAR)).resolves.toEqual([
      { signature: 'out', kind: 'withdraw', amountRaw: 100n, at: 30 },
      { signature: 'in', kind: 'deposit', amountRaw: 150n, at: 10 },
    ])
  })
})
