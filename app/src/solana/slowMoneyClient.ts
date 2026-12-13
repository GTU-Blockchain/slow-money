import {
  type Address,
  type Base58EncodedBytes,
  getBase58Decoder,
  getBase64Encoder,
  type Instruction,
  type Rpc,
  type Signature,
  type SolanaRpcApi,
} from '@solana/kit'
import { DEMO_DELAY_OPTIONS, PRODUCTION_DELAY_OPTIONS, type SolanaClusterName } from '@/src/config'
import {
  buildCancelWithdrawInstruction,
  buildCreateJarInstruction,
  buildCreateTokenAccountInstruction,
  buildDepositInstruction,
  buildRequestWithdrawInstruction,
  buildWithdrawInstruction,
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
const CONFIRM_INTERVAL_MS = 1_000
const CONFIRM_ATTEMPTS = 30

const base64Encoder = getBase64Encoder()
const base58Decoder = getBase58Decoder()

/** Minimal subset of `@solana/kit`'s `Rpc<SolanaRpcApi>` needed by Slow Money. */
export type SlowMoneyRpc = Pick<
  Rpc<SolanaRpcApi>,
  | 'getAccountInfo'
  | 'getProgramAccounts'
  | 'getSignaturesForAddress'
  | 'getSignatureStatuses'
  | 'getTokenAccountBalance'
  | 'getTransaction'
>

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
  /** Largest mainnet deposit in US dollars. Mainnet deposits are refused without it and `fetchUsdPrice`. */
  maxLiveUsdc?: number
  fetchUsdPrice?: (mint: Address) => Promise<number>
  confirmIntervalMs?: number
  confirmAttempts?: number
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

export interface JarActivity {
  signature: string
  kind: 'deposit' | 'withdraw'
  amountRaw: bigint
  /** Unix seconds. */
  at: number
}

export interface SlowMoneyClient {
  /** `unconfirmed` when the cluster hasn't confirmed in time. Throws when the transaction failed. */
  confirmSignature: (signature: string) => Promise<'confirmed' | 'unconfirmed'>
  /** Recent changes of the vault balance, newest first. */
  fetchJarActivity: (jar: Address, limit?: number) => Promise<JarActivity[]>
  createJar: (params: CreateJarParams) => Promise<CreateJarResult>
  deposit: (params: DepositParams) => Promise<DepositResult>
  fetchJar: (jarAddress: Address) => Promise<OnChainJar | null>
  fetchOwnerJars: () => Promise<OnChainJar[]>
  /** Starts the jar's fixed wait for `amountUi`. Only one request can be pending. */
  requestWithdraw: (params: DepositParams) => Promise<{ signature: string; amount: bigint }>
  cancelWithdraw: (params: { jar: Address }) => Promise<{ signature: string }>
  /** Moves the pending amount to the wallet. The program refuses until the wait is over. */
  withdraw: (params: { jar: Address }) => Promise<{ signature: string; amount: bigint }>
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
  const { maxLiveUsdc, fetchUsdPrice } = config
  const confirmIntervalMs = config.confirmIntervalMs ?? CONFIRM_INTERVAL_MS
  const confirmAttempts = config.confirmAttempts ?? CONFIRM_ATTEMPTS

  async function assertWithinLiveCap(mint: Address, amount: bigint, decimals: number): Promise<void> {
    if (cluster !== 'mainnet-beta') return
    const price = fetchUsdPrice ? await fetchUsdPrice(mint) : Number.NaN
    if (maxLiveUsdc === undefined || !Number.isFinite(price) || price <= 0) {
      throw new Error("Live deposits need a spending cap and a price, and one of them isn't available.")
    }
    if (Number(formatRawAmount(amount, decimals)) * price > maxLiveUsdc) {
      throw new Error(`Live deposits are limited to about $${maxLiveUsdc} per transaction.`)
    }
  }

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

  /** Reads a jar and refuses unless the connected wallet owns it. */
  async function loadOwnedJar(jar: Address): Promise<{ walletOwner: Address; account: JarAccount }> {
    const walletOwner = requireOwner()
    const response = await rpc.getAccountInfo(jar, { encoding: 'base64' }).send()
    if (!response.value) {
      throw new Error(`Jar account not found: ${jar}.`)
    }
    if (response.value.owner !== programId) {
      throw new Error(`Account ${jar} is not a Slow Money jar.`)
    }
    const account = decodeJarAccount(decodeBase64AccountData(response.value.data[0]))
    if (account.owner !== walletOwner) {
      throw new Error('This jar belongs to another wallet.')
    }
    return { walletOwner, account }
  }

  function assertPending(account: JarAccount): void {
    if (account.pendingWithdrawAmount === 0n) {
      throw new Error('This jar has no withdrawal request.')
    }
  }

  return {
    async requestWithdraw({ jar, amountUi }) {
      assertCanSendTransaction()
      const { walletOwner, account } = await loadOwnedJar(jar)
      if (account.pendingWithdrawAmount > 0n) {
        throw new Error('A withdrawal is already requested for this jar.')
      }
      const [vault] = await findVaultPda(programId, jar)
      const balance = await rpc.getTokenAccountBalance(vault).send()
      const amount = toRawAmount(amountUi, balance.value.decimals)
      if (amount <= 0n) {
        throw new Error('Amount must be greater than zero.')
      }
      if (amount > BigInt(balance.value.amount)) {
        throw new Error('The amount is more than this jar holds.')
      }
      const ix = buildRequestWithdrawInstruction({ programId, owner: walletOwner, jar, vault, amount })
      return { signature: await sendTransactions([ix]), amount }
    },

    async cancelWithdraw({ jar }) {
      assertCanSendTransaction()
      const { walletOwner, account } = await loadOwnedJar(jar)
      assertPending(account)
      const ix = buildCancelWithdrawInstruction({ programId, owner: walletOwner, jar })
      return { signature: await sendTransactions([ix]) }
    },

    async withdraw({ jar }) {
      assertCanSendTransaction()
      const { walletOwner, account } = await loadOwnedJar(jar)
      assertPending(account)
      const { mint } = account
      const { tokenProgram } = await fetchMintInfo(mint)
      const ownerTokenAccount = await findAssociatedTokenAddress(walletOwner, mint, tokenProgram)
      const [vault] = await findVaultPda(programId, jar)
      // The wallet may have closed its emptied token account since the deposit.
      const createAccount = buildCreateTokenAccountInstruction({
        owner: walletOwner,
        mint,
        tokenAccount: ownerTokenAccount,
        tokenProgram,
      })
      const ix = buildWithdrawInstruction({
        programId,
        owner: walletOwner,
        mint,
        jar,
        vault,
        ownerTokenAccount,
        tokenProgram,
      })
      return { signature: await sendTransactions([createAccount, ix]), amount: account.pendingWithdrawAmount }
    },

    async confirmSignature(signature) {
      for (let attempt = 0; attempt < confirmAttempts; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, confirmIntervalMs))
        let status
        try {
          status = (await rpc.getSignatureStatuses([signature as Signature], { searchTransactionHistory: true }).send())
            .value[0]
        } catch {
          continue // A rate-limited or dropped request says nothing about the transaction.
        }
        if (status?.err) throw new Error('The transaction failed on-chain. Nothing was moved.')
        if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') {
          return 'confirmed'
        }
      }
      return 'unconfirmed'
    },

    async fetchJarActivity(jar, limit = 10) {
      const [vault] = await findVaultPda(programId, jar)
      const signatures = await rpc.getSignaturesForAddress(jar, { limit }).send()
      const activity: JarActivity[] = []
      // One at a time: public RPC endpoints rate-limit bursts.
      for (const { signature, err } of signatures) {
        if (err) continue
        const tx = await rpc
          .getTransaction(signature, { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 0 })
          .send()
        if (!tx?.meta) continue
        const keys = [
          ...tx.transaction.message.accountKeys,
          ...(tx.meta.loadedAddresses?.writable ?? []),
          ...(tx.meta.loadedAddresses?.readonly ?? []),
        ]
        const vaultIndex = keys.indexOf(vault)
        const amountIn = (balances: typeof tx.meta.preTokenBalances) =>
          BigInt(balances?.find((balance) => balance.accountIndex === vaultIndex)?.uiTokenAmount.amount ?? '0')
        const delta = amountIn(tx.meta.postTokenBalances) - amountIn(tx.meta.preTokenBalances)
        if (delta === 0n) continue
        activity.push({
          signature,
          kind: delta > 0n ? 'deposit' : 'withdraw',
          amountRaw: delta > 0n ? delta : -delta,
          at: Number(tx.blockTime ?? 0),
        })
      }
      return activity
    },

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
      const { walletOwner, account: jarAccount } = await loadOwnedJar(jar)

      const { tokenProgram, decimals } = await fetchMintInfo(jarAccount.mint)
      const amount = toRawAmount(amountUi, decimals)
      if (amount <= 0n) {
        throw new Error('Amount must be greater than zero.')
      }
      await assertWithinLiveCap(jarAccount.mint, amount, decimals)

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
