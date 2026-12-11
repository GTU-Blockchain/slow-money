import { AccountRole, address, getAddressEncoder, getProgramDerivedAddress, type Instruction } from '@solana/kit'
import { describe, expect, it } from 'vitest'
import idl from '@/src/idl/slow_money.json'
import {
  ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
  buildCancelWithdrawInstruction,
  buildCreateJarInstruction,
  buildDepositInstruction,
  buildRequestWithdrawInstruction,
  buildWithdrawInstruction,
  decodeJarAccount,
  findAssociatedTokenAddress,
  findJarPda,
  findVaultPda,
  formatRawAmount,
  JAR_ACCOUNT_DISCRIMINATOR,
  JAR_ACCOUNT_SIZE,
  newJarId,
  parseProgramError,
  SYSTEM_PROGRAM_ADDRESS,
  toRawAmount,
} from '@/src/solana/slowMoneyProgram'

const PROGRAM_ID = address(idl.address)
const OWNER = address('GsbwXfJraMomNxBcjK9jJ3YuPBQTd7pTvbwEfJvvZoP1')
const MINT = address('HnquGoqBTyX4icuxmy5F6EbmdDoe3GEeBBPi5aY6BQpu')
const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const TOKEN_2022_PROGRAM = address('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')
const OWNER_ATA = address('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')

const addressEncoder = getAddressEncoder()

function expectedRole(account: { writable?: boolean; signer?: boolean }): AccountRole {
  if (account.writable && account.signer) return AccountRole.WRITABLE_SIGNER
  if (account.writable) return AccountRole.WRITABLE
  if (account.signer) return AccountRole.READONLY_SIGNER
  return AccountRole.READONLY
}

function writeU64LE(buf: Uint8Array, offset: number, value: bigint): void {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  view.setBigUint64(offset, value, true)
}

function writeI64LE(buf: Uint8Array, offset: number, value: bigint): void {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  view.setBigInt64(offset, value, true)
}

describe('slowMoneyProgram PDA derivation', () => {
  it('derives Jar PDA with little-endian u64 jar_id matching independent raw seed derivation', async () => {
    const jarId = 0x0102030405060708n
    const jarIdLeBytes = new Uint8Array([0x08, 0x07, 0x06, 0x05, 0x04, 0x03, 0x02, 0x01])
    const expected = await getProgramDerivedAddress({
      programAddress: PROGRAM_ID,
      seeds: [new Uint8Array([106, 97, 114]), addressEncoder.encode(OWNER), jarIdLeBytes],
    })

    const actual = await findJarPda(PROGRAM_ID, OWNER, jarId)
    expect(actual).toEqual(expected)

    // Verify big-endian jar_id produces a different address so LE encoding is strictly exercised.
    const jarIdBeBytes = new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08])
    const wrongEndian = await getProgramDerivedAddress({
      programAddress: PROGRAM_ID,
      seeds: [new Uint8Array([106, 97, 114]), addressEncoder.encode(OWNER), jarIdBeBytes],
    })
    expect(actual[0]).not.toBe(wrongEndian[0])
  })

  it('derives Vault PDA matching independent raw seed derivation', async () => {
    const [jar] = await findJarPda(PROGRAM_ID, OWNER, 42n)
    const expected = await getProgramDerivedAddress({
      programAddress: PROGRAM_ID,
      seeds: [new Uint8Array([118, 97, 117, 108, 116]), addressEncoder.encode(jar)],
    })

    const actual = await findVaultPda(PROGRAM_ID, jar)
    expect(actual).toEqual(expected)
  })

  it('derives Associated Token Address for both classic SPL and Token-2022', async () => {
    for (const tokenProgram of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
      const [expectedAta] = await getProgramDerivedAddress({
        programAddress: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
        seeds: [addressEncoder.encode(OWNER), addressEncoder.encode(tokenProgram), addressEncoder.encode(MINT)],
      })
      const actualAta = await findAssociatedTokenAddress(OWNER, MINT, tokenProgram)
      expect(actualAta).toBe(expectedAta)
    }
  })
})

describe('slowMoneyProgram instruction builders against IDL', () => {
  it('matches every IDL instruction discriminator, account count, order, and role', async () => {
    const [jar] = await findJarPda(PROGRAM_ID, OWNER, 1n)
    const [vault] = await findVaultPda(PROGRAM_ID, jar)

    const builtByName: Record<string, Instruction> = {
      create_jar: buildCreateJarInstruction({
        programId: PROGRAM_ID,
        owner: OWNER,
        mint: MINT,
        jar,
        vault,
        tokenProgram: TOKEN_PROGRAM,
        jarId: 1n,
        delaySeconds: 86_400n,
      }),
      deposit: buildDepositInstruction({
        programId: PROGRAM_ID,
        owner: OWNER,
        mint: MINT,
        jar,
        ownerTokenAccount: OWNER_ATA,
        vault,
        tokenProgram: TOKEN_PROGRAM,
        amount: 1_500_000n,
      }),
      request_withdraw: buildRequestWithdrawInstruction({
        programId: PROGRAM_ID,
        owner: OWNER,
        jar,
        vault,
        amount: 500_000n,
      }),
      cancel_withdraw: buildCancelWithdrawInstruction({
        programId: PROGRAM_ID,
        owner: OWNER,
        jar,
      }),
      withdraw: buildWithdrawInstruction({
        programId: PROGRAM_ID,
        owner: OWNER,
        mint: MINT,
        jar,
        vault,
        ownerTokenAccount: OWNER_ATA,
        tokenProgram: TOKEN_PROGRAM,
      }),
    }

    const expectedAddresses: Record<string, string> = {
      owner: OWNER,
      mint: MINT,
      jar,
      vault,
      owner_token_account: OWNER_ATA,
      token_program: TOKEN_PROGRAM,
      system_program: SYSTEM_PROGRAM_ADDRESS,
    }

    expect(Object.keys(builtByName).sort()).toEqual(idl.instructions.map((ix) => ix.name).sort())

    for (const idlIx of idl.instructions) {
      const ix = builtByName[idlIx.name]
      expect(ix).toBeDefined()
      expect(ix.programAddress).toBe(PROGRAM_ID)
      expect(ix.data).toBeDefined()
      expect(Array.from(ix.data!.slice(0, 8))).toEqual(idlIx.discriminator)

      expect(ix.accounts?.length).toBe(idlIx.accounts.length)
      idlIx.accounts.forEach((idlAccount, index) => {
        const accountMeta = ix.accounts![index]
        expect(accountMeta.role).toBe(expectedRole(idlAccount))
        expect(accountMeta.address).toBe(expectedAddresses[idlAccount.name])
        if ('address' in idlAccount && idlAccount.address) {
          expect(accountMeta.address).toBe(idlAccount.address)
        }
      })
    }
  })

  it('encodes instruction arguments in little-endian byte order', async () => {
    const [jar] = await findJarPda(PROGRAM_ID, OWNER, 7n)
    const [vault] = await findVaultPda(PROGRAM_ID, jar)

    // deposit(1_500_000n): 1_500_000 = 0x0016e360 -> LE [0x60, 0xe3, 0x16, 0x00, 0x00, 0x00, 0x00, 0x00]
    const depositIx = buildDepositInstruction({
      programId: PROGRAM_ID,
      owner: OWNER,
      mint: MINT,
      jar,
      ownerTokenAccount: OWNER_ATA,
      vault,
      tokenProgram: TOKEN_PROGRAM,
      amount: 1_500_000n,
    })
    expect(depositIx.data!.length).toBe(16)
    expect(Array.from(depositIx.data!.slice(8))).toEqual([0x60, 0xe3, 0x16, 0x00, 0x00, 0x00, 0x00, 0x00])

    // create_jar(jarId = 0x1122334455667788n, delaySeconds = 86_400n = 0x00015180)
    const createIx = buildCreateJarInstruction({
      programId: PROGRAM_ID,
      owner: OWNER,
      mint: MINT,
      jar,
      vault,
      tokenProgram: TOKEN_2022_PROGRAM,
      jarId: 0x1122334455667788n,
      delaySeconds: 86_400n,
    })
    expect(createIx.data!.length).toBe(24)
    expect(Array.from(createIx.data!.slice(8, 16))).toEqual([0x88, 0x77, 0x66, 0x55, 0x44, 0x33, 0x22, 0x11])
    expect(Array.from(createIx.data!.slice(16, 24))).toEqual([0x80, 0x51, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00])

    // request_withdraw(250_000n = 0x0003d090)
    const reqIx = buildRequestWithdrawInstruction({
      programId: PROGRAM_ID,
      owner: OWNER,
      jar,
      vault,
      amount: 250_000n,
    })
    expect(reqIx.data!.length).toBe(16)
    expect(Array.from(reqIx.data!.slice(8))).toEqual([0x90, 0xd0, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00])

    // Zero-arg instructions have 8-byte discriminator only
    const cancelIx = buildCancelWithdrawInstruction({ programId: PROGRAM_ID, owner: OWNER, jar })
    expect(cancelIx.data!.length).toBe(8)

    const withdrawIx = buildWithdrawInstruction({
      programId: PROGRAM_ID,
      owner: OWNER,
      mint: MINT,
      jar,
      vault,
      ownerTokenAccount: OWNER_ATA,
      tokenProgram: TOKEN_PROGRAM,
    })
    expect(withdrawIx.data!.length).toBe(8)
  })
})

describe('decodeJarAccount', () => {
  it('decodes a hand-built Jar account buffer matching the IDL layout', () => {
    const idlJarAccount = idl.accounts.find((account) => account.name === 'Jar')
    expect(idlJarAccount).toBeDefined()
    expect(Array.from(JAR_ACCOUNT_DISCRIMINATOR)).toEqual(idlJarAccount!.discriminator)

    const buffer = new Uint8Array(JAR_ACCOUNT_SIZE)
    buffer.set(idlJarAccount!.discriminator, 0)
    buffer.set(addressEncoder.encode(OWNER), 8)
    buffer.set(addressEncoder.encode(MINT), 40)
    writeU64LE(buffer, 72, 1_733_900_000_123n)
    writeI64LE(buffer, 80, 259_200n)
    writeI64LE(buffer, 88, 1_733_900_000n)
    writeU64LE(buffer, 96, 5_000_000n)
    writeI64LE(buffer, 104, 1_733_901_000n)
    buffer[112] = 254
    buffer[113] = 253

    const decoded = decodeJarAccount(buffer)
    expect(decoded).toEqual({
      owner: OWNER,
      mint: MINT,
      jarId: 1_733_900_000_123n,
      delaySeconds: 259_200n,
      createdAt: 1_733_900_000n,
      pendingWithdrawAmount: 5_000_000n,
      withdrawRequestedAt: 1_733_901_000n,
      bump: 254,
      vaultBump: 253,
    })
  })

  it('throws on wrong discriminator or truncated buffer', () => {
    const badDiscriminator = new Uint8Array(JAR_ACCOUNT_SIZE)
    badDiscriminator.set([1, 2, 3, 4, 5, 6, 7, 8], 0)
    expect(() => decodeJarAccount(badDiscriminator)).toThrow(/discriminator/i)

    const truncated = new Uint8Array(JAR_ACCOUNT_SIZE - 1)
    truncated.set(JAR_ACCOUNT_DISCRIMINATOR, 0)
    expect(() => decodeJarAccount(truncated)).toThrow(/expected at least/i)
  })
})

describe('amount helpers', () => {
  it('converts UI strings to raw bigint without floating point', () => {
    expect(toRawAmount('0', 6)).toBe(0n)
    expect(toRawAmount('1', 6)).toBe(1_000_000n)
    expect(toRawAmount('1.5', 6)).toBe(1_500_000n)
    expect(toRawAmount('0.000001', 6)).toBe(1n)
    expect(toRawAmount('  42.0500 ', 6)).toBe(42_050_000n)
    expect(toRawAmount('100', 0)).toBe(100n)
    // Exceeds Number.MAX_SAFE_INTEGER to prove pure bigint math
    expect(toRawAmount('9007199254740993.123456', 6)).toBe(9_007_199_254_740_993_123_456n)
  })

  it('rejects negative, non-numeric, empty, and over-precision inputs', () => {
    expect(() => toRawAmount('', 6)).toThrow()
    expect(() => toRawAmount('   ', 6)).toThrow()
    expect(() => toRawAmount('-1', 6)).toThrow(/negative/i)
    expect(() => toRawAmount('-0.5', 6)).toThrow(/negative/i)
    expect(() => toRawAmount('abc', 6)).toThrow()
    expect(() => toRawAmount('1.2.3', 6)).toThrow()
    expect(() => toRawAmount('1e6', 6)).toThrow()
    expect(() => toRawAmount('.5', 6)).toThrow()
    expect(() => toRawAmount('1.', 6)).toThrow()
    expect(() => toRawAmount('1.1234567', 6)).toThrow(/decimal/i)
    expect(() => toRawAmount('1.5', 0)).toThrow(/decimal/i)
  })

  it('formats raw bigint to UI strings without trailing zeros or floats', () => {
    expect(formatRawAmount(0n, 6)).toBe('0')
    expect(formatRawAmount(1_000_000n, 6)).toBe('1')
    expect(formatRawAmount(1_500_000n, 6)).toBe('1.5')
    expect(formatRawAmount(5n, 6)).toBe('0.000005')
    expect(formatRawAmount(42n, 0)).toBe('42')
    expect(formatRawAmount(9_007_199_254_740_993_123_456n, 6)).toBe('9007199254740993.123456')
    expect(() => formatRawAmount(-1n, 6)).toThrow(/negative/i)
  })
})

describe('parseProgramError', () => {
  it('maps all IDL errors 6000-6007 across structured and string error shapes', () => {
    for (const idlError of idl.errors) {
      // Kit SolanaError-style context.code
      const fromContext = parseProgramError({ context: { code: idlError.code } })
      expect(fromContext).toBeTruthy()

      // Transaction InstructionError tuple
      const fromInstructionError = parseProgramError({ InstructionError: [0, { Custom: idlError.code }] })
      expect(fromInstructionError).toBe(fromContext)

      // Hex message from RPC simulation logs
      const hex = idlError.code.toString(16)
      const fromHexMessage = parseProgramError(new Error(`Transaction failed: custom program error: 0x${hex}`))
      expect(fromHexMessage).toBe(fromContext)

      // Anchor error code name in logs
      const fromLogName = parseProgramError({
        logs: [`Program log: AnchorError thrown. Error Code: ${idlError.name}. Error Number: ${idlError.code}.`],
      })
      expect(fromLogName).toBe(fromContext)
    }
  })

  it('returns null for unrecognized errors', () => {
    expect(parseProgramError(null)).toBeNull()
    expect(parseProgramError(undefined)).toBeNull()
    expect(parseProgramError(new Error('Network timeout'))).toBeNull()
    expect(parseProgramError({ context: { code: 6999 } })).toBeNull()
    expect(parseProgramError(new Error('custom program error: 0x1'))).toBeNull()
  })
})

describe('newJarId', () => {
  it('returns a positive u64 bigint', () => {
    const id = newJarId()
    expect(typeof id).toBe('bigint')
    expect(id).toBeGreaterThan(0n)
    expect(id).toBeLessThanOrEqual(0xffff_ffff_ffff_ffffn)
  })
})
