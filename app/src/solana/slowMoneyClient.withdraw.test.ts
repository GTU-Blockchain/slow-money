import { type Address, address, getAddressEncoder, getBase64Decoder, type Instruction } from '@solana/kit'
import { describe, expect, it, vi } from 'vitest'
import idl from '@/src/idl/slow_money.json'
import { createSlowMoneyClient, type SlowMoneyClientConfig, type SlowMoneyRpc } from '@/src/solana/slowMoneyClient'
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  findAssociatedTokenAddress,
  findVaultPda,
  INSTRUCTION_DISCRIMINATORS,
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
const send = <T>(value: T) => ({ send: async () => value })

function setup({ owner = OWNER as Address, pending = 0n, overrides = {} as Partial<SlowMoneyClientConfig> } = {}) {
  const jar = new Uint8Array(JAR_ACCOUNT_SIZE)
  jar.set(JAR_ACCOUNT_DISCRIMINATOR, 0)
  jar.set(getAddressEncoder().encode(owner), 8)
  jar.set(getAddressEncoder().encode(MINT), 40)
  new DataView(jar.buffer).setBigUint64(96, pending, true)
  const mint = new Uint8Array(82)
  mint[44] = 6
  const accounts: Record<string, { data: [string, 'base64']; owner: Address }> = {
    [JAR]: { data: [base64.decode(jar), 'base64'], owner: PROGRAM_ID },
    [MINT]: { data: [base64.decode(mint), 'base64'], owner: TOKEN_PROGRAM },
  }
  const sendTransactions = vi.fn(async (_instructions: Instruction[]) => 'sig')
  const client = createSlowMoneyClient({
    rpc: {
      getAccountInfo: (key: Address) => send({ value: accounts[key] ?? null }),
      getTokenAccountBalance: () => send({ value: { amount: '10000000', decimals: 6 } }),
    } as unknown as SlowMoneyRpc,
    programId: PROGRAM_ID,
    owner: OWNER,
    sendTransactions,
    cluster: 'devnet',
    simulateOnly: true,
    ...overrides,
  })
  return { client, sendTransactions }
}

const data = (instruction: Instruction) => Array.from(instruction.data ?? [])

describe('requestWithdraw', () => {
  it('sends request_withdraw with the raw amount', async () => {
    const { client, sendTransactions } = setup()
    await expect(client.requestWithdraw({ jar: JAR, amountUi: '2.5' })).resolves.toEqual({
      signature: 'sig',
      amount: 2_500_000n,
    })
    const [[instructions]] = sendTransactions.mock.calls
    expect(instructions).toHaveLength(1)
    expect(data(instructions[0]).slice(0, 8)).toEqual(Array.from(INSTRUCTION_DISCRIMINATORS.request_withdraw))
    expect(new DataView(new Uint8Array(data(instructions[0])).buffer).getBigUint64(8, true)).toBe(2_500_000n)
  })

  it.each([
    ['more than the jar holds', '10.000001', 0n, /holds/],
    ['zero', '0', 0n, /greater than zero/],
    ['while another request is pending', '1', 5n, /already/],
  ])('refuses %s', async (_, amountUi, pending, message) => {
    const { client, sendTransactions } = setup({ pending })
    await expect(client.requestWithdraw({ jar: JAR, amountUi })).rejects.toThrow(message)
    expect(sendTransactions).not.toHaveBeenCalled()
  })
})

describe('cancelWithdraw', () => {
  it('sends cancel_withdraw when a request is pending', async () => {
    const { client, sendTransactions } = setup({ pending: 5n })
    await expect(client.cancelWithdraw({ jar: JAR })).resolves.toEqual({ signature: 'sig' })
    expect(data(sendTransactions.mock.calls[0][0][0])).toEqual(Array.from(INSTRUCTION_DISCRIMINATORS.cancel_withdraw))
  })

  it('refuses when nothing is pending', async () => {
    const { client } = setup()
    await expect(client.cancelWithdraw({ jar: JAR })).rejects.toThrow(/no withdrawal/i)
  })
})

describe('withdraw', () => {
  it('recreates the token account if needed, then withdraws', async () => {
    const { client, sendTransactions } = setup({ pending: 3_000_000n })
    await expect(client.withdraw({ jar: JAR })).resolves.toEqual({ signature: 'sig', amount: 3_000_000n })

    const [createAccount, withdraw] = sendTransactions.mock.calls[0][0]
    const ata = await findAssociatedTokenAddress(OWNER, MINT, TOKEN_PROGRAM)
    const [vault] = await findVaultPda(PROGRAM_ID, JAR)
    expect(createAccount.programAddress).toBe(ASSOCIATED_TOKEN_PROGRAM_ADDRESS)
    expect(data(createAccount)).toEqual([1])
    expect(createAccount.accounts?.map((a) => a.address).slice(0, 4)).toEqual([OWNER, ata, OWNER, MINT])
    expect(data(withdraw)).toEqual(Array.from(INSTRUCTION_DISCRIMINATORS.withdraw))
    expect(withdraw.accounts?.map((a) => a.address)).toEqual([OWNER, MINT, JAR, vault, ata, TOKEN_PROGRAM])
  })

  it('refuses when nothing is pending', async () => {
    const { client } = setup()
    await expect(client.withdraw({ jar: JAR })).rejects.toThrow(/no withdrawal/i)
  })
})

describe('withdrawal guards', () => {
  const calls = [
    (client: ReturnType<typeof setup>['client']) => client.requestWithdraw({ jar: JAR, amountUi: '1' }),
    (client: ReturnType<typeof setup>['client']) => client.cancelWithdraw({ jar: JAR }),
    (client: ReturnType<typeof setup>['client']) => client.withdraw({ jar: JAR }),
  ]

  it("sends nothing for another wallet's jar", async () => {
    for (const call of calls) {
      const { client, sendTransactions } = setup({ owner: STRANGER })
      await expect(call(client)).rejects.toThrow(/another wallet/)
      expect(sendTransactions).not.toHaveBeenCalled()
    }
  })

  it('sends nothing on mainnet while simulating', async () => {
    for (const call of calls) {
      const { client, sendTransactions } = setup({ overrides: { cluster: 'mainnet-beta' } })
      await expect(call(client)).rejects.toThrow(/simulateOnly/)
      expect(sendTransactions).not.toHaveBeenCalled()
    }
  })
})
