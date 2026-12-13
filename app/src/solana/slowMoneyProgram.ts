import {
  AccountRole,
  type Address,
  address,
  getAddressDecoder,
  getAddressEncoder,
  getI64Decoder,
  getI64Encoder,
  getProgramDerivedAddress,
  getU64Decoder,
  getU64Encoder,
  getU8Decoder,
  getUtf8Encoder,
  type Instruction,
  type ProgramDerivedAddress,
  type ReadonlyUint8Array,
} from '@solana/kit'

export const SYSTEM_PROGRAM_ADDRESS: Address = address('11111111111111111111111111111111')
export const ASSOCIATED_TOKEN_PROGRAM_ADDRESS: Address = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')

/** Anchor account discriminator for `Jar` (from `app/src/idl/slow_money.json`). */
export const JAR_ACCOUNT_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([197, 50, 234, 142, 247, 216, 114, 137])

/**
 * Serialized byte size of a `Jar` account:
 * 8 (discriminator) + 32 (owner) + 32 (mint) + 8 (jar_id) + 8 (delay_seconds)
 * + 8 (created_at) + 8 (pending_withdraw_amount) + 8 (withdraw_requested_at)
 * + 1 (bump) + 1 (vault_bump) = 114 bytes.
 */
export const JAR_ACCOUNT_SIZE = 114

/** Anchor 8-byte instruction discriminators (from `app/src/idl/slow_money.json`). */
export const INSTRUCTION_DISCRIMINATORS = {
  create_jar: new Uint8Array([79, 12, 25, 249, 245, 177, 203, 232]),
  deposit: new Uint8Array([242, 35, 198, 137, 82, 225, 242, 182]),
  request_withdraw: new Uint8Array([137, 95, 187, 96, 250, 138, 31, 182]),
  cancel_withdraw: new Uint8Array([112, 53, 226, 58, 158, 30, 37, 168]),
  withdraw: new Uint8Array([183, 18, 70, 156, 148, 109, 161, 34]),
} as const

export interface ProgramErrorDefinition {
  readonly code: number
  readonly name: string
  readonly message: string
}

/** Custom Anchor error codes 6000–6007 from `app/src/idl/slow_money.json`. */
export const SLOW_MONEY_ERRORS: Readonly<Record<number, ProgramErrorDefinition>> = {
  6000: {
    code: 6000,
    name: 'DelayTooShort',
    message: 'Withdrawal delay is shorter than the allowed minimum.',
  },
  6001: {
    code: 6001,
    name: 'DelayTooLong',
    message: 'Withdrawal delay exceeds the allowed maximum (365 days).',
  },
  6002: {
    code: 6002,
    name: 'ZeroAmount',
    message: 'Amount must be greater than zero.',
  },
  6003: {
    code: 6003,
    name: 'WithdrawAlreadyPending',
    message: 'A withdrawal request is already pending for this jar.',
  },
  6004: {
    code: 6004,
    name: 'NoPendingWithdraw',
    message: 'No pending withdrawal request exists for this jar.',
  },
  6005: {
    code: 6005,
    name: 'DelayNotElapsed',
    message: 'Withdrawal delay has not elapsed yet.',
  },
  6006: {
    code: 6006,
    name: 'InsufficientVaultBalance',
    message: 'Requested withdrawal amount exceeds vault balance.',
  },
  6007: {
    code: 6007,
    name: 'Overflow',
    message: 'Amount calculation overflowed.',
  },
}

const ERROR_BY_NAME: Readonly<Record<string, ProgramErrorDefinition>> = Object.fromEntries(
  Object.values(SLOW_MONEY_ERRORS).map((entry) => [entry.name, entry]),
)

const addressEncoder = getAddressEncoder()
const addressDecoder = getAddressDecoder()
const u64Encoder = getU64Encoder()
const u64Decoder = getU64Decoder()
const i64Encoder = getI64Encoder()
const i64Decoder = getI64Decoder()
const u8Decoder = getU8Decoder()
const utf8Encoder = getUtf8Encoder()

const JAR_SEED = utf8Encoder.encode('jar')
const VAULT_SEED = utf8Encoder.encode('vault')

function concatBytes(parts: readonly ReadonlyUint8Array[]): Uint8Array {
  const totalLength = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(totalLength)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/**
 * Derives the `Jar` PDA for `(owner, jarId)`:
 * seeds = `[b"jar", owner, jar_id.to_le_bytes()]`.
 */
export function findJarPda(programId: Address, owner: Address, jarId: bigint): Promise<ProgramDerivedAddress> {
  return getProgramDerivedAddress({
    programAddress: programId,
    seeds: [JAR_SEED, addressEncoder.encode(owner), u64Encoder.encode(jarId)],
  })
}

/**
 * Derives the `Vault` token account PDA for `jar`:
 * seeds = `[b"vault", jar]`.
 */
export function findVaultPda(programId: Address, jar: Address): Promise<ProgramDerivedAddress> {
  return getProgramDerivedAddress({
    programAddress: programId,
    seeds: [VAULT_SEED, addressEncoder.encode(jar)],
  })
}

/**
 * Derives the Associated Token Account (ATA) PDA for `(owner, mint, tokenProgram)`:
 * seeds = `[owner, tokenProgram, mint]` under `ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL`.
 */
export async function findAssociatedTokenAddress(
  owner: Address,
  mint: Address,
  tokenProgram: Address,
): Promise<Address> {
  const [ata] = await getProgramDerivedAddress({
    programAddress: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    seeds: [addressEncoder.encode(owner), addressEncoder.encode(tokenProgram), addressEncoder.encode(mint)],
  })
  return ata
}

export interface CreateJarInstructionParams {
  programId: Address
  owner: Address
  mint: Address
  jar: Address
  vault: Address
  tokenProgram: Address
  jarId: bigint
  delaySeconds: bigint
}

/** Builds the `create_jar(jar_id, delay_seconds)` instruction. */
export function buildCreateJarInstruction(params: CreateJarInstructionParams): Instruction {
  return {
    programAddress: params.programId,
    accounts: [
      { address: params.owner, role: AccountRole.WRITABLE_SIGNER },
      { address: params.mint, role: AccountRole.READONLY },
      { address: params.jar, role: AccountRole.WRITABLE },
      { address: params.vault, role: AccountRole.WRITABLE },
      { address: params.tokenProgram, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ],
    data: concatBytes([
      INSTRUCTION_DISCRIMINATORS.create_jar,
      u64Encoder.encode(params.jarId),
      i64Encoder.encode(params.delaySeconds),
    ]),
  }
}

export interface DepositInstructionParams {
  programId: Address
  owner: Address
  mint: Address
  jar: Address
  ownerTokenAccount: Address
  vault: Address
  tokenProgram: Address
  amount: bigint
}

/** Builds the `deposit(amount)` instruction. */
export function buildDepositInstruction(params: DepositInstructionParams): Instruction {
  return {
    programAddress: params.programId,
    accounts: [
      { address: params.owner, role: AccountRole.READONLY_SIGNER },
      { address: params.mint, role: AccountRole.READONLY },
      { address: params.jar, role: AccountRole.READONLY },
      { address: params.ownerTokenAccount, role: AccountRole.WRITABLE },
      { address: params.vault, role: AccountRole.WRITABLE },
      { address: params.tokenProgram, role: AccountRole.READONLY },
    ],
    data: concatBytes([INSTRUCTION_DISCRIMINATORS.deposit, u64Encoder.encode(params.amount)]),
  }
}

export interface RequestWithdrawInstructionParams {
  programId: Address
  owner: Address
  jar: Address
  vault: Address
  amount: bigint
}

/** Builds the `request_withdraw(amount)` instruction. */
export function buildRequestWithdrawInstruction(params: RequestWithdrawInstructionParams): Instruction {
  return {
    programAddress: params.programId,
    accounts: [
      { address: params.owner, role: AccountRole.READONLY_SIGNER },
      { address: params.jar, role: AccountRole.WRITABLE },
      { address: params.vault, role: AccountRole.READONLY },
    ],
    data: concatBytes([INSTRUCTION_DISCRIMINATORS.request_withdraw, u64Encoder.encode(params.amount)]),
  }
}

export interface CancelWithdrawInstructionParams {
  programId: Address
  owner: Address
  jar: Address
}

/** Builds the `cancel_withdraw()` instruction. */
export function buildCancelWithdrawInstruction(params: CancelWithdrawInstructionParams): Instruction {
  return {
    programAddress: params.programId,
    accounts: [
      { address: params.owner, role: AccountRole.READONLY_SIGNER },
      { address: params.jar, role: AccountRole.WRITABLE },
    ],
    data: new Uint8Array(INSTRUCTION_DISCRIMINATORS.cancel_withdraw),
  }
}

export interface WithdrawInstructionParams {
  programId: Address
  owner: Address
  mint: Address
  jar: Address
  vault: Address
  ownerTokenAccount: Address
  tokenProgram: Address
}

/** Builds the `withdraw()` instruction. */
export function buildWithdrawInstruction(params: WithdrawInstructionParams): Instruction {
  return {
    programAddress: params.programId,
    accounts: [
      { address: params.owner, role: AccountRole.READONLY_SIGNER },
      { address: params.mint, role: AccountRole.READONLY },
      { address: params.jar, role: AccountRole.WRITABLE },
      { address: params.vault, role: AccountRole.WRITABLE },
      { address: params.ownerTokenAccount, role: AccountRole.WRITABLE },
      { address: params.tokenProgram, role: AccountRole.READONLY },
    ],
    data: new Uint8Array(INSTRUCTION_DISCRIMINATORS.withdraw),
  }
}

export interface CreateTokenAccountInstructionParams {
  owner: Address
  mint: Address
  tokenAccount: Address
  tokenProgram: Address
}

/** Creates the owner's associated token account; does nothing when it already exists. */
export function buildCreateTokenAccountInstruction(params: CreateTokenAccountInstructionParams): Instruction {
  return {
    programAddress: ASSOCIATED_TOKEN_PROGRAM_ADDRESS,
    accounts: [
      { address: params.owner, role: AccountRole.WRITABLE_SIGNER },
      { address: params.tokenAccount, role: AccountRole.WRITABLE },
      { address: params.owner, role: AccountRole.READONLY },
      { address: params.mint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
      { address: params.tokenProgram, role: AccountRole.READONLY },
    ],
    data: new Uint8Array([1]),
  }
}

export interface JarAccount {
  owner: Address
  mint: Address
  jarId: bigint
  delaySeconds: bigint
  createdAt: bigint
  pendingWithdrawAmount: bigint
  withdrawRequestedAt: bigint
  bump: number
  vaultBump: number
}

/**
 * Decodes an on-chain `Jar` account buffer according to the Anchor IDL layout.
 * Throws if the buffer is too short or the 8-byte Anchor discriminator does not match.
 */
export function decodeJarAccount(data: ReadonlyUint8Array): JarAccount {
  if (data.length < JAR_ACCOUNT_SIZE) {
    throw new Error(`Invalid Jar account data: expected at least ${JAR_ACCOUNT_SIZE} bytes, got ${data.length}.`)
  }

  for (let i = 0; i < JAR_ACCOUNT_DISCRIMINATOR.length; i += 1) {
    if (data[i] !== JAR_ACCOUNT_DISCRIMINATOR[i]) {
      throw new Error('Invalid Jar account discriminator.')
    }
  }

  return {
    owner: addressDecoder.decode(data, 8),
    mint: addressDecoder.decode(data, 40),
    jarId: u64Decoder.decode(data, 72),
    delaySeconds: i64Decoder.decode(data, 80),
    createdAt: i64Decoder.decode(data, 88),
    pendingWithdrawAmount: u64Decoder.decode(data, 96),
    withdrawRequestedAt: i64Decoder.decode(data, 104),
    bump: u8Decoder.decode(data, 112),
    vaultBump: u8Decoder.decode(data, 113),
  }
}

function matchErrorInString(text: string): string | null {
  const hexMatch = /custom program error:\s*0x([0-9a-f]+)/i.exec(text)
  if (hexMatch) {
    const code = Number.parseInt(hexMatch[1], 16)
    const entry = SLOW_MONEY_ERRORS[code]
    if (entry) return entry.message
  }

  const decimalPatterns = [
    /custom program error:\s*(\d+)/i,
    /Custom\(\s*(\d+)\s*\)/,
    /"Custom"\s*:\s*(\d+)/,
    /Error Number:\s*(\d+)/i,
  ]
  for (const pattern of decimalPatterns) {
    const match = pattern.exec(text)
    if (match) {
      const code = Number.parseInt(match[1], 10)
      const entry = SLOW_MONEY_ERRORS[code]
      if (entry) return entry.message
    }
  }

  const nameMatch = /Error Code:\s*([A-Za-z]+)/.exec(text)
  if (nameMatch) {
    const entry = ERROR_BY_NAME[nameMatch[1]]
    if (entry) return entry.message
  }

  return null
}

function extractProgramError(value: unknown, visited: Set<unknown>, depth: number): string | null {
  if (value === null || value === undefined || depth > 8) {
    return null
  }

  if (typeof value === 'string') {
    return matchErrorInString(value)
  }

  if (typeof value !== 'object') {
    return null
  }

  if (visited.has(value)) {
    return null
  }
  visited.add(value)

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractProgramError(item, visited, depth + 1)
      if (found) return found
    }
    return null
  }

  const record = value as Record<string, unknown>

  if (typeof record.Custom === 'number') {
    const entry = SLOW_MONEY_ERRORS[record.Custom]
    if (entry) return entry.message
  }

  if (record.context && typeof record.context === 'object') {
    const context = record.context as Record<string, unknown>
    if (typeof context.code === 'number') {
      const entry = SLOW_MONEY_ERRORS[context.code]
      if (entry) return entry.message
    }
    const found = extractProgramError(context, visited, depth + 1)
    if (found) return found
  }

  if (typeof record.message === 'string') {
    const found = matchErrorInString(record.message)
    if (found) return found
  }

  const nestedKeys = ['InstructionError', 'err', 'error', 'cause', 'transactionError', 'logs', 'data'] as const
  for (const key of nestedKeys) {
    if (key in record) {
      const found = extractProgramError(record[key], visited, depth + 1)
      if (found) return found
    }
  }

  return null
}

/**
 * Maps Anchor custom program error codes (6000–6007) from RPC/kit/wallet errors
 * to short user-facing English messages. Returns `null` for unrecognized errors.
 */
export function parseProgramError(err: unknown): string | null {
  return extractProgramError(err, new Set(), 0)
}

function assertValidDecimals(decimals: number): void {
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new Error(`Invalid decimals: expected a non-negative integer, got ${decimals}.`)
  }
}

/**
 * Converts a UI decimal string (e.g. `"1.5"`) into raw base units (`bigint`) using integer
 * arithmetic only (never floating point). Rejects negative values, non-numeric input, and
 * fractional precision exceeding `decimals`.
 */
export function toRawAmount(ui: string, decimals: number): bigint {
  assertValidDecimals(decimals)

  const trimmed = ui.trim()
  if (trimmed.length === 0) {
    throw new Error('Amount is required.')
  }
  if (trimmed.startsWith('-')) {
    throw new Error('Amount cannot be negative.')
  }
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error('Amount must be a valid non-negative number.')
  }

  const [wholePart, fracPart = ''] = trimmed.split('.')
  if (fracPart.length > decimals) {
    throw new Error(`Amount has too many decimal places (maximum ${decimals}).`)
  }

  const scale = 10n ** BigInt(decimals)
  const wholeRaw = BigInt(wholePart) * scale
  const fracRaw = decimals > 0 ? BigInt(fracPart.padEnd(decimals, '0')) : 0n
  return wholeRaw + fracRaw
}

/**
 * Formats raw token base units (`bigint`) into a human-readable decimal string without
 * floating-point arithmetic or trailing fractional zeros.
 */
export function formatRawAmount(raw: bigint, decimals: number): string {
  assertValidDecimals(decimals)
  if (raw < 0n) {
    throw new Error('Raw amount cannot be negative.')
  }
  if (decimals === 0) {
    return raw.toString()
  }

  const scale = 10n ** BigInt(decimals)
  const whole = raw / scale
  const remainder = raw % scale
  if (remainder === 0n) {
    return whole.toString()
  }

  const frac = remainder.toString().padStart(decimals, '0').replace(/0+$/, '')
  return `${whole.toString()}.${frac}`
}

/**
 * Generates a `u64` per-owner jar identifier derived from `Date.now()` (Unix epoch milliseconds).
 *
 * Why: `jar_id` only needs to be unique per owner to derive a distinct `Jar` PDA seed.
 * Millisecond timestamps fit comfortably within `u64`, are monotonically increasing across
 * normal user jar-creation interactions (each requires wallet approval), and avoid requiring
 * extra RPC scans or off-chain counter synchronization across devices.
 */
export function newJarId(): bigint {
  return BigInt(Date.now())
}
