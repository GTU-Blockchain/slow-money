import {
  type Address,
  address,
  getAddressEncoder,
  getBase58Decoder,
  getBase64Decoder,
  type Instruction,
} from '@solana/kit'
import { describe, expect, it, vi } from 'vitest'
import idl from '@/src/idl/slow_money.json'
import { createSlowMoneyClient, type SlowMoneyRpc } from '@/src/solana/slowMoneyClient'
import {
  findAssociatedTokenAddress,
  findJarPda,
  findVaultPda,
  JAR_ACCOUNT_DISCRIMINATOR,
  JAR_ACCOUNT_SIZE,
} from '@/src/solana/slowMoneyProgram'

const PROGRAM_ID = address(idl.address)
const OWNER = address('GsbwXfJraMomNxBcjK9jJ3YuPBQTd7pTvbwEfJvvZoP1')
const USDC_MINT = address('HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu')
const PAXG_MINT = address('CQNYx2mkRyNFMZ8cioR7126beF4aWXgRC6G8KRAbbYAz')
const SPL_TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const TOKEN_2022_PROGRAM = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')

const addressEncoder = getAddressEncoder()
const base64Decoder = getBase64Decoder()
const base58Decoder = getBase58Decoder()

function makeMintBase64(decimals: number): string {
  const buf = new Uint8Array(82)
  buf[44] = decimals
  return base64Decoder.decode(buf)
}

function makeJarBase64(params: {
  owner: Address
  mint: Address
  jarId: bigint
  delaySeconds: bigint
  createdAt: bigint
  pendingWithdrawAmount?: bigint
  withdrawRequestedAt?: bigint
}): string {
  const buf = new Uint8Array(JAR_ACCOUNT_SIZE)
  const view = new DataView(buf.buffer)
  buf.set(JAR_ACCOUNT_DISCRIMINATOR, 0)
  buf.set(addressEncoder.encode(params.owner), 8)
  buf.set(addressEncoder.encode(params.mint), 40)
  view.setBigUint64(72, params.jarId, true)
  view.setBigInt64(80, params.delaySeconds, true)
  view.setBigInt64(88, params.createdAt, true)
  view.setBigUint64(96, params.pendingWithdrawAmount ?? 0n, true)
  view.setBigInt64(104, params.withdrawRequestedAt ?? 0n, true)
  buf[112] = 255
  buf[113] = 254
  return base64Decoder.decode(buf)
}

interface FakeRpcConfig {
  accounts?: Record<string, { dataBase64: string; owner: Address } | null>
  balances?: Record<string, { amount: string; decimals: number }>
  programAccounts?: { pubkey: Address; dataBase64: string; owner: Address }[]
}

function createFakeRpc(cfg: FakeRpcConfig = {}) {
  const getAccountInfo = vi.fn((addr: Address) => ({
    send: async () => {
      const entry = cfg.accounts?.[addr] ?? null
      return {
        value: entry ? { data: [entry.dataBase64, 'base64'] as const, owner: entry.owner } : null,
      }
    },
  }))

  const getTokenAccountBalance = vi.fn((addr: Address) => ({
    send: async () => {
      const entry = cfg.balances?.[addr] ?? { amount: '0', decimals: 6 }
      return {
        value: {
          amount: entry.amount,
          decimals: entry.decimals,
          uiAmount: null,
          uiAmountString: '0',
        },
      }
    },
  }))

  const getProgramAccounts = vi.fn((_program: Address, _options: unknown) => ({
    send: async () =>
      (cfg.programAccounts ?? []).map((item) => ({
        pubkey: item.pubkey,
        account: {
          data: [item.dataBase64, 'base64'] as const,
          owner: item.owner,
        },
      })),
  }))

  return {
    rpc: { getAccountInfo, getTokenAccountBalance, getProgramAccounts } as unknown as SlowMoneyRpc,
    spies: { getAccountInfo, getTokenAccountBalance, getProgramAccounts },
  }
}

describe('slowMoneyClient safety guards', () => {
  it('blocks createJar and deposit on mainnet-beta when simulateOnly=true without calling sendTransactions', async () => {
    const { rpc, spies } = createFakeRpc()
    const sendTransactions = vi.fn(async (_ixs: Instruction[]) => 'ShouldNotSend')

    const client = createSlowMoneyClient({
      rpc,
      programId: PROGRAM_ID,
      owner: OWNER,
      sendTransactions,
      cluster: 'mainnet-beta',
      simulateOnly: true,
    })

    await expect(client.createJar({ mint: USDC_MINT, delaySeconds: 86_400 })).rejects.toThrow(/simulateOnly/i)
    await expect(client.deposit({ jar: OWNER, amountUi: '1' })).rejects.toThrow(/simulateOnly/i)

    expect(sendTransactions).not.toHaveBeenCalled()
    expect(spies.getAccountInfo).not.toHaveBeenCalled()
  })

  it('rejects delays below 60s, unlisted delays, and demo delays when demoMode is disabled', async () => {
    const { rpc } = createFakeRpc({
      accounts: {
        [USDC_MINT]: { dataBase64: makeMintBase64(6), owner: SPL_TOKEN_PROGRAM },
      },
    })
    const sendTransactions = vi.fn(async () => 'sig')

    const prodClient = createSlowMoneyClient({
      rpc,
      programId: PROGRAM_ID,
      owner: OWNER,
      sendTransactions,
      cluster: 'devnet',
      simulateOnly: false,
      demoMode: false,
    })

    await expect(prodClient.createJar({ mint: USDC_MINT, delaySeconds: 30 })).rejects.toThrow(/60/)
    await expect(prodClient.createJar({ mint: USDC_MINT, delaySeconds: 60 })).rejects.toThrow(/unsupported/i)
    await expect(prodClient.createJar({ mint: USDC_MINT, delaySeconds: 120 })).rejects.toThrow(/unsupported/i)
    expect(sendTransactions).not.toHaveBeenCalled()
  })
})

describe('slowMoneyClient operations', () => {
  it('creates a jar on devnet even when simulateOnly=true and detects token program from mint owner', async () => {
    const { rpc } = createFakeRpc({
      accounts: {
        [PAXG_MINT]: { dataBase64: makeMintBase64(6), owner: TOKEN_2022_PROGRAM },
      },
    })
    const sendTransactions = vi.fn(async (_ixs: Instruction[]) => '5xCreateSig')

    const client = createSlowMoneyClient({
      rpc,
      programId: PROGRAM_ID,
      owner: OWNER,
      sendTransactions,
      cluster: 'devnet',
      simulateOnly: true,
      demoMode: true,
    })

    const result = await client.createJar({ mint: PAXG_MINT, delaySeconds: 60, jarId: 99n })
    const [expectedJar] = await findJarPda(PROGRAM_ID, OWNER, 99n)

    expect(result).toEqual({
      signature: '5xCreateSig',
      jar: expectedJar,
      jarId: 99n,
    })
    expect(sendTransactions).toHaveBeenCalledTimes(1)
    const sentIx = sendTransactions.mock.calls[0][0][0]
    // Account index 4 is token_program in create_jar
    expect(sentIx.accounts![4].address).toBe(TOKEN_2022_PROGRAM)
  })

  it('deposits after checking mint decimals, token program, ATA existence, and owner balance', async () => {
    const [jar] = await findJarPda(PROGRAM_ID, OWNER, 7n)
    const ownerAta = await findAssociatedTokenAddress(OWNER, USDC_MINT, SPL_TOKEN_PROGRAM)

    const { rpc } = createFakeRpc({
      accounts: {
        [jar]: {
          dataBase64: makeJarBase64({
            owner: OWNER,
            mint: USDC_MINT,
            jarId: 7n,
            delaySeconds: 86_400n,
            createdAt: 1_733_900_000n,
          }),
          owner: PROGRAM_ID,
        },
        [USDC_MINT]: { dataBase64: makeMintBase64(6), owner: SPL_TOKEN_PROGRAM },
        [ownerAta]: { dataBase64: base64Decoder.decode(new Uint8Array(165)), owner: SPL_TOKEN_PROGRAM },
      },
      balances: {
        [ownerAta]: { amount: '5000000', decimals: 6 },
      },
    })

    const sendTransactions = vi.fn(async (_ixs: Instruction[]) => '5xDepositSig')
    const client = createSlowMoneyClient({
      rpc,
      programId: PROGRAM_ID,
      owner: OWNER,
      sendTransactions,
      cluster: 'devnet',
      simulateOnly: false,
    })

    const res = await client.deposit({ jar, amountUi: '1.5' })
    expect(res).toEqual({ signature: '5xDepositSig', amount: 1_500_000n, decimals: 6 })
    expect(sendTransactions).toHaveBeenCalledTimes(1)
    const sentIx = sendTransactions.mock.calls[0][0][0]
    expect(sentIx.accounts![3].address).toBe(ownerAta)
    expect(sentIx.accounts![5].address).toBe(SPL_TOKEN_PROGRAM)
  })

  it('rejects deposit when owner ATA is missing or balance is insufficient', async () => {
    const [jar] = await findJarPda(PROGRAM_ID, OWNER, 8n)
    const ownerAta = await findAssociatedTokenAddress(OWNER, USDC_MINT, SPL_TOKEN_PROGRAM)
    const jarData = makeJarBase64({
      owner: OWNER,
      mint: USDC_MINT,
      jarId: 8n,
      delaySeconds: 86_400n,
      createdAt: 1_733_900_000n,
    })

    const sendTransactions = vi.fn(async () => 'shouldNotSend')

    // Missing ATA
    const missingAtaRpc = createFakeRpc({
      accounts: {
        [jar]: { dataBase64: jarData, owner: PROGRAM_ID },
        [USDC_MINT]: { dataBase64: makeMintBase64(6), owner: SPL_TOKEN_PROGRAM },
      },
    })
    const clientMissingAta = createSlowMoneyClient({
      rpc: missingAtaRpc.rpc,
      programId: PROGRAM_ID,
      owner: OWNER,
      sendTransactions,
      cluster: 'devnet',
      simulateOnly: false,
    })
    await expect(clientMissingAta.deposit({ jar, amountUi: '1' })).rejects.toThrow(/token account not found/i)

    // Insufficient balance
    const lowBalanceRpc = createFakeRpc({
      accounts: {
        [jar]: { dataBase64: jarData, owner: PROGRAM_ID },
        [USDC_MINT]: { dataBase64: makeMintBase64(6), owner: SPL_TOKEN_PROGRAM },
        [ownerAta]: { dataBase64: base64Decoder.decode(new Uint8Array(165)), owner: SPL_TOKEN_PROGRAM },
      },
      balances: {
        [ownerAta]: { amount: '500000', decimals: 6 },
      },
    })
    const clientLowBalance = createSlowMoneyClient({
      rpc: lowBalanceRpc.rpc,
      programId: PROGRAM_ID,
      owner: OWNER,
      sendTransactions,
      cluster: 'devnet',
      simulateOnly: false,
    })
    await expect(clientLowBalance.deposit({ jar, amountUi: '1' })).rejects.toThrow(/insufficient/i)
    await expect(clientLowBalance.deposit({ jar, amountUi: '0' })).rejects.toThrow(/greater than zero/i)
    expect(sendTransactions).not.toHaveBeenCalled()
  })

  it('returns null from fetchJar when the jar account does not exist', async () => {
    const [missingJar] = await findJarPda(PROGRAM_ID, OWNER, 999n)
    const { rpc } = createFakeRpc()
    const client = createSlowMoneyClient({
      rpc,
      programId: PROGRAM_ID,
      sendTransactions: vi.fn(),
      cluster: 'devnet',
      simulateOnly: false,
    })

    expect(await client.fetchJar(missingJar)).toBeNull()
  })

  it('fetches owner jars with discriminator and owner memcmp filters and vault balances', async () => {
    const [jar] = await findJarPda(PROGRAM_ID, OWNER, 11n)
    const [vault] = await findVaultPda(PROGRAM_ID, jar)

    const { rpc, spies } = createFakeRpc({
      programAccounts: [
        {
          pubkey: jar,
          dataBase64: makeJarBase64({
            owner: OWNER,
            mint: USDC_MINT,
            jarId: 11n,
            delaySeconds: 259_200n,
            createdAt: 1_733_900_500n,
          }),
          owner: PROGRAM_ID,
        },
      ],
      balances: {
        [vault]: { amount: '2500000', decimals: 6 },
      },
    })

    const client = createSlowMoneyClient({
      rpc,
      programId: PROGRAM_ID,
      owner: OWNER,
      sendTransactions: vi.fn(),
      cluster: 'devnet',
      simulateOnly: false,
    })

    const jars = await client.fetchOwnerJars()
    expect(spies.getProgramAccounts).toHaveBeenCalledWith(PROGRAM_ID, {
      encoding: 'base64',
      filters: [
        {
          memcmp: {
            offset: 0n,
            bytes: base58Decoder.decode(JAR_ACCOUNT_DISCRIMINATOR),
            encoding: 'base58',
          },
        },
        {
          memcmp: {
            offset: 8n,
            bytes: OWNER,
            encoding: 'base58',
          },
        },
      ],
    })

    expect(jars).toHaveLength(1)
    expect(jars[0]).toMatchObject({
      address: jar,
      vault,
      vaultBalanceRaw: 2_500_000n,
      decimals: 6,
      vaultBalanceUi: '2.5',
    })
    expect(jars[0].account.jarId).toBe(11n)
    expect(jars[0].account.delaySeconds).toBe(259_200n)
  })

  it('reads the wallet token balance and treats a missing token account as zero', async () => {
    const ata = await findAssociatedTokenAddress(OWNER, USDC_MINT, SPL_TOKEN_PROGRAM)
    const mintAccount = { dataBase64: makeMintBase64(6), owner: SPL_TOKEN_PROGRAM }
    const makeClient = (cfg: FakeRpcConfig) =>
      createSlowMoneyClient({
        rpc: createFakeRpc(cfg).rpc,
        programId: PROGRAM_ID,
        owner: OWNER,
        sendTransactions: vi.fn(),
        cluster: 'devnet',
        simulateOnly: true,
      })

    const funded = makeClient({
      accounts: { [USDC_MINT]: mintAccount, [ata]: { dataBase64: '', owner: SPL_TOKEN_PROGRAM } },
      balances: { [ata]: { amount: '420000000', decimals: 6 } },
    })
    await expect(funded.fetchOwnerTokenBalance(USDC_MINT)).resolves.toEqual({ raw: 420_000_000n, decimals: 6 })

    const empty = makeClient({ accounts: { [USDC_MINT]: mintAccount } })
    await expect(empty.fetchOwnerTokenBalance(USDC_MINT)).resolves.toEqual({ raw: 0n, decimals: 6 })
  })
})
