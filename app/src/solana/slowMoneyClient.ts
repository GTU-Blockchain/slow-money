import {
  type Address,
  type Base58EncodedBytes,
  getBase58Decoder,
  getBase64Encoder,
  type Instruction,
  type Rpc,
  type SolanaRpcApi,
} from '@solana/kit'
import { DEMO_DELAY_OPTIONS, PRODUCTION_DELAY_OPTIONS, type SolanaClusterName } from '@/src/config'
import {
  buildCreateJarInstruction,
  buildDepositInstruction,
  decodeJarAccount,
  findAssociatedTokenAddress,
  findJarPda,
  findVaultPda,
  formatRawAmount,
  JAR_ACCOUNT_DISCRIMINATOR,
  type JarAccount,
  newJarId,
  toRawAmount,
} from '@/src/solana/slowMoneyProgram'

/** SPL Token / Token-2022 base Mint layout stores `decimals: u8` at byte offset 44. */
const MINT_DECIMALS_OFFSET = 44
const MIN_DELAY_SECONDS = 60

const base64Encoder = getBase64Encoder()
const base58Decoder = getBase58Decoder()

/** Minimal subset of `@solana/kit`'s `Rpc<SolanaRpcApi>` needed by Slow Money. */
export type SlowMoneyRpc = Pick<Rpc<SolanaRpcApi>, 'getAccountInfo' | 'getProgramAccounts' | 'getTokenAccountBalance'>

export interface SlowMoneyClientConfig {
  rpc: SlowMoneyRpc
  programId: Address
  owner?: Address
  sendTransactions: (instructions: Instruction[]) => Promise<string>
  cluster: SolanaClusterName
  simulateOnly: boolean
  /**
   * Whether minute-scale demo delays (from `DEMO_DELAY_OPTIONS`) are permitted on non-mainnet clusters.
   * Always forced to `false` on `mainnet-beta`. When omitted on non-mainnet clusters, both production
   * and demo options from config are accepted (never below 60s).
   */
  demoMode?: boolean
}

export interface CreateJarParams {
  mint: Address
  delaySeconds: number
  jarId?: bigint
}

export interface CreateJarResult {
  signature: string
  jar: Address
  jarId: bigint
}

export interface DepositParams {
  jar: Address
  amountUi: string
}

export interface DepositResult {
  signature: string
  amount: bigint
  decimals: number
}

export interface OnChainJar {
  address: Address
  vault: Address
  account: JarAccount
  vaultBalanceRaw: bigint
  decimals: number
  vaultBalanceUi: string
}

export interface TokenBalance {
  raw: bigint
  decimals: number
}

export interface SlowMoneyClient {
  createJar: (params: CreateJarParams) => Promise<CreateJarResult>
  deposit: (params: DepositParams) => Promise<DepositResult>
  fetchJar: (jarAddress: Address) => Promise<OnChainJar | null>
  fetchOwnerJars: () => Promise<OnChainJar[]>
  /** What the connected wallet holds of `mint`, zero when it has no token account yet. */
  fetchOwnerTokenBalance: (mint: Address) => Promise<TokenBalance>
}

function decodeBase64AccountData(encoded: string): Uint8Array {
  return new Uint8Array(base64Encoder.encode(encoded))
}

function getAllowedDelaySeconds(cluster: SolanaClusterName, demoMode: boolean | undefined): Set<number> {
  const allowed = new Set<number>(PRODUCTION_DELAY_OPTIONS.map((option) => option.seconds))
  const allowDemo = cluster !== 'mainnet-beta' && demoMode !== false
  if (allowDemo) {
    for (const option of DEMO_DELAY_OPTIONS) {
      allowed.add(option.seconds)
    }
  }
  return allowed
}

/**
 * Thin async client over the Slow Money on-chain program and `@solana/kit` RPC.
 * All transaction signing is delegated to `sendTransactions` (Seeker Connect / MWA).
 */
export function createSlowMoneyClient(config: SlowMoneyClientConfig): SlowMoneyClient {
  const { rpc, programId, owner, sendTransactions, cluster, simulateOnly, demoMode } = config

  function assertCanSendTransaction(): void {
    if (cluster === 'mainnet-beta' && simulateOnly) {
      throw new Error('Mainnet transactions are disabled while simulateOnly is enabled.')
    }
  }

  function requireOwner(): Address {
    if (!owner) {
      throw new Error('Connect a wallet first.')
    }
    return owner
  }

  function assertValidDelaySeconds(delaySeconds: number): void {
    if (!Number.isSafeInteger(delaySeconds) || delaySeconds < MIN_DELAY_SECONDS) {
      throw new Error(`Withdrawal delay must be at least ${MIN_DELAY_SECONDS} seconds.`)
    }
    const allowed = getAllowedDelaySeconds(cluster, demoMode)
    if (!allowed.has(delaySeconds)) {
      throw new Error(`Unsupported withdrawal delay (${delaySeconds}s) for cluster ${cluster}.`)
    }
  }

  async function fetchMintInfo(mint: Address): Promise<{ tokenProgram: Address; decimals: number }> {
    const response = await rpc.getAccountInfo(mint, { encoding: 'base64' }).send()
    if (!response.value) {
      throw new Error(`Mint account not found: ${mint}.`)
    }
    const bytes = decodeBase64AccountData(response.value.data[0])
    if (bytes.length <= MINT_DECIMALS_OFFSET) {
      throw new Error(`Invalid mint account data for ${mint}: expected at least ${MINT_DECIMALS_OFFSET + 1} bytes.`)
    }
    return {
      tokenProgram: response.value.owner,
      decimals: bytes[MINT_DECIMALS_OFFSET],
    }
  }

  async function hydrateJar(jarAddress: Address, jarAccount: JarAccount): Promise<OnChainJar> {
    const [vault] = await findVaultPda(programId, jarAddress)
    const balanceResponse = await rpc.getTokenAccountBalance(vault).send()
    const vaultBalanceRaw = BigInt(balanceResponse.value.amount)
    const decimals = balanceResponse.value.decimals
    return {
      address: jarAddress,
      vault,
      account: jarAccount,
      vaultBalanceRaw,
      decimals,
      vaultBalanceUi: formatRawAmount(vaultBalanceRaw, decimals),
    }
  }

  return {
    async createJar({ mint, delaySeconds, jarId }) {
      assertCanSendTransaction()
      const walletOwner = requireOwner()
      assertValidDelaySeconds(delaySeconds)

      const { tokenProgram } = await fetchMintInfo(mint)
      const resolvedJarId = jarId ?? newJarId()
      const [jar] = await findJarPda(programId, walletOwner, resolvedJarId)
      const [vault] = await findVaultPda(programId, jar)

      const ix = buildCreateJarInstruction({
        programId,
        owner: walletOwner,
        mint,
        jar,
        vault,
        tokenProgram,
        jarId: resolvedJarId,
        delaySeconds: BigInt(delaySeconds),
      })

      const signature = await sendTransactions([ix])
      return { signature, jar, jarId: resolvedJarId }
    },

    async deposit({ jar, amountUi }) {
      assertCanSendTransaction()
      const walletOwner = requireOwner()

      const jarResponse = await rpc.getAccountInfo(jar, { encoding: 'base64' }).send()
      if (!jarResponse.value) {
        throw new Error(`Jar account not found: ${jar}.`)
      }
      if (jarResponse.value.owner !== programId) {
        throw new Error(`Account ${jar} is not a Slow Money jar.`)
      }
      const jarAccount = decodeJarAccount(decodeBase64AccountData(jarResponse.value.data[0]))

      const { tokenProgram, decimals } = await fetchMintInfo(jarAccount.mint)
      const amount = toRawAmount(amountUi, decimals)
      if (amount <= 0n) {
        throw new Error('Amount must be greater than zero.')
      }

      const ownerTokenAccount = await findAssociatedTokenAddress(walletOwner, jarAccount.mint, tokenProgram)
      const ataResponse = await rpc.getAccountInfo(ownerTokenAccount, { encoding: 'base64' }).send()
      if (!ataResponse.value) {
        throw new Error('Token account not found in your wallet for this asset.')
      }

      const balanceResponse = await rpc.getTokenAccountBalance(ownerTokenAccount).send()
      const availableRaw = BigInt(balanceResponse.value.amount)
      if (availableRaw < amount) {
        throw new Error(`Insufficient token balance (available: ${formatRawAmount(availableRaw, decimals)}).`)
      }

      const [vault] = await findVaultPda(programId, jar)
      const ix = buildDepositInstruction({
        programId,
        owner: walletOwner,
        mint: jarAccount.mint,
        jar,
        ownerTokenAccount,
        vault,
        tokenProgram,
        amount,
      })

      const signature = await sendTransactions([ix])
      return { signature, amount, decimals }
    },

    async fetchJar(jarAddress) {
      const response = await rpc.getAccountInfo(jarAddress, { encoding: 'base64' }).send()
      if (!response.value || response.value.owner !== programId) {
        return null
      }
      const jarAccount = decodeJarAccount(decodeBase64AccountData(response.value.data[0]))
      return hydrateJar(jarAddress, jarAccount)
    },

    async fetchOwnerTokenBalance(mint) {
      const walletOwner = requireOwner()
      const { tokenProgram, decimals } = await fetchMintInfo(mint)
      const tokenAccount = await findAssociatedTokenAddress(walletOwner, mint, tokenProgram)
      const account = await rpc.getAccountInfo(tokenAccount, { encoding: 'base64' }).send()
      if (!account.value) return { raw: 0n, decimals }
      const balance = await rpc.getTokenAccountBalance(tokenAccount).send()
      return { raw: BigInt(balance.value.amount), decimals }
    },

    async fetchOwnerJars() {
      const walletOwner = requireOwner()
      const discriminatorBase58 = base58Decoder.decode(JAR_ACCOUNT_DISCRIMINATOR) as Base58EncodedBytes
      const ownerBase58 = walletOwner as unknown as Base58EncodedBytes

      const accounts = await rpc
        .getProgramAccounts(programId, {
          encoding: 'base64',
          filters: [
            {
              memcmp: {
                offset: 0n,
                bytes: discriminatorBase58,
                encoding: 'base58',
              },
            },
            {
              memcmp: {
                offset: 8n,
                bytes: ownerBase58,
                encoding: 'base58',
              },
            },
          ],
        })
        .send()

      const jars = await Promise.all(
        accounts.map(({ pubkey, account }) => {
          const decoded = decodeJarAccount(decodeBase64AccountData(account.data[0]))
          return hydrateJar(pubkey, decoded)
        }),
      )

      return jars.sort((a, b) => {
        if (a.account.createdAt === b.account.createdAt) return 0
        return a.account.createdAt > b.account.createdAt ? -1 : 1
      })
    },
  }
}
