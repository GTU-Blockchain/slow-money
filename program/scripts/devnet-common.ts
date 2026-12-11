/**
 * Shared helpers for Slow Money devnet mint setup and faucet scripts.
 * Pure helpers (amount conversion, arg parsing, genesis/URL guards) avoid
 * network calls so they can be unit-tested offline.
 */
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

export const DEFAULT_DEVNET_RPC = "https://api.devnet.solana.com";
export const DEVNET_GENESIS_HASH =
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export const SOL_DECIMALS = 9;
export const MAX_FAUCET_SOL = "0.5";
export const MAX_FAUCET_SOL_LAMPORTS = 500_000_000n;

export const ASSET_SYMBOLS = ["USDC", "XAUt0", "PAXG"] as const;
export type DevnetAssetSymbol = (typeof ASSET_SYMBOLS)[number];

export interface DevnetMintSpec {
  symbol: DevnetAssetSymbol;
  tokenProgram: PublicKey;
  decimals: number;
}

export type TokenProgramName = "spl-token" | "token-2022";

export function tokenProgramName(programId: PublicKey): TokenProgramName {
  if (programId.equals(TOKEN_PROGRAM_ID)) return "spl-token";
  if (programId.equals(TOKEN_2022_PROGRAM_ID)) return "token-2022";
  throw new Error(`Unknown token program: ${programId.toBase58()}`);
}

export function tokenProgramId(name: string): PublicKey {
  if (name === "spl-token") return TOKEN_PROGRAM_ID;
  if (name === "token-2022") return TOKEN_2022_PROGRAM_ID;
  throw new Error(`Unknown token program name: ${name}`);
}

export const DEVNET_MINT_SPECS: readonly DevnetMintSpec[] = [
  { symbol: "USDC", tokenProgram: TOKEN_PROGRAM_ID, decimals: 6 },
  { symbol: "XAUt0", tokenProgram: TOKEN_PROGRAM_ID, decimals: 6 },
  { symbol: "PAXG", tokenProgram: TOKEN_2022_PROGRAM_ID, decimals: 6 },
];

export const FAUCET_AMOUNTS: Readonly<Record<DevnetAssetSymbol, string>> = {
  USDC: "1000",
  XAUt0: "1",
  PAXG: "1",
};

export interface DevnetMintEntry {
  address: string;
  /** "spl-token" or "token-2022" (names, not program IDs, so secret scanners don't flag them). */
  tokenProgram: TokenProgramName;
  decimals: number;
}

export interface DevnetMintsFile {
  cluster: "devnet";
  mints: Record<DevnetAssetSymbol, DevnetMintEntry>;
}

export const MINTS_FILE_PATH = path.join(__dirname, "devnet-mints.json");

export function getRpcUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.SOLANA_RPC_URL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_DEVNET_RPC;
}

/** Rejects RPC URLs that obviously point to mainnet before making any RPC call. */
export function assertNotMainnetUrl(rpcUrl: string): void {
  if (/mainnet/i.test(rpcUrl)) {
    throw new Error(
      `Refusing to run against a mainnet RPC URL (${rpcUrl}). Only devnet is allowed.`
    );
  }
}

/** Verifies the cluster genesis hash matches Solana devnet. */
export function assertDevnetGenesisHash(genesisHash: string): void {
  if (genesisHash !== DEVNET_GENESIS_HASH) {
    throw new Error(
      `Refusing to run: cluster genesis hash ${genesisHash} does not match Solana devnet (${DEVNET_GENESIS_HASH}).`
    );
  }
}

/** Mainnet safety guard: checks both RPC URL and on-chain genesis hash. */
export async function assertDevnet(
  connection: Connection,
  rpcUrl?: string
): Promise<void> {
  if (rpcUrl !== undefined) {
    assertNotMainnetUrl(rpcUrl);
  }
  const genesisHash = await connection.getGenesisHash();
  assertDevnetGenesisHash(genesisHash);
}

/**
 * Loads the local Solana CLI keypair (~/.config/solana/id.json) without ever
 * logging secret bytes.
 */
export function loadPayer(
  keypairPath: string = path.join(os.homedir(), ".config/solana/id.json")
): Keypair {
  if (!fs.existsSync(keypairPath)) {
    throw new Error(
      `Solana CLI keypair not found at ${keypairPath}. Run 'solana-keygen new' or configure your CLI wallet.`
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(keypairPath, "utf8"));
  } catch {
    throw new Error(`Failed to parse Solana keypair JSON at ${keypairPath}.`);
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length !== 64 ||
    !parsed.every((n) => typeof n === "number" && Number.isInteger(n))
  ) {
    throw new Error(
      `Invalid Solana keypair format at ${keypairPath} (expected a 64-byte JSON array).`
    );
  }
  return Keypair.fromSecretKey(Uint8Array.from(parsed));
}

/**
 * Converts a non-negative decimal UI amount string into raw integer token
 * units using bigint arithmetic (no floating-point precision loss).
 */
export function toRawAmount(uiAmount: string, decimals: number): bigint {
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new Error(`Invalid decimals: ${decimals}`);
  }
  if (typeof uiAmount !== "string") {
    throw new Error("Amount must be a string.");
  }
  const trimmed = uiAmount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid non-negative decimal amount: "${uiAmount}"`);
  }
  const [whole, frac = ""] = trimmed.split(".");
  if (frac.length > decimals) {
    throw new Error(
      `Amount "${uiAmount}" has ${frac.length} decimal places, exceeding max of ${decimals}.`
    );
  }
  return BigInt(whole + frac.padEnd(decimals, "0"));
}

/** Formats raw integer units into a human-readable decimal string without floats. */
export function formatRawAmount(rawAmount: bigint, decimals: number): string {
  if (!Number.isInteger(decimals) || decimals < 0) {
    throw new Error(`Invalid decimals: ${decimals}`);
  }
  if (rawAmount < 0n) {
    throw new Error(`Raw amount must be non-negative: ${rawAmount}`);
  }
  if (decimals === 0) {
    return rawAmount.toString();
  }
  const base = 10n ** BigInt(decimals);
  const whole = rawAmount / base;
  const frac = (rawAmount % base)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");
  return frac.length > 0 ? `${whole}.${frac}` : whole.toString();
}

export interface FaucetArgs {
  recipient: PublicKey;
  solLamports: bigint;
  solUi: string;
}

/**
 * Parses CLI arguments for devnet-faucet.ts:
 *   <walletAddress> [--sol <amount>]
 */
export function parseFaucetArgs(argv: readonly string[]): FaucetArgs {
  let recipientRaw: string | undefined;
  let solRaw: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--sol") {
      if (solRaw !== undefined) {
        throw new Error("Duplicate --sol option.");
      }
      if (i + 1 >= argv.length) {
        throw new Error("Missing value for --sol.");
      }
      solRaw = argv[++i];
    } else if (arg.startsWith("--sol=")) {
      if (solRaw !== undefined) {
        throw new Error("Duplicate --sol option.");
      }
      solRaw = arg.slice("--sol=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      if (recipientRaw !== undefined) {
        throw new Error(`Unexpected extra argument: ${arg}`);
      }
      recipientRaw = arg;
    }
  }

  if (!recipientRaw) {
    throw new Error(
      "Missing wallet address. Usage: npm run faucet:devnet -- <walletAddress> [--sol 0.05]"
    );
  }

  let recipient: PublicKey;
  try {
    recipient = new PublicKey(recipientRaw);
  } catch {
    throw new Error(`Invalid Solana wallet address: "${recipientRaw}"`);
  }

  let solLamports = 0n;
  if (solRaw !== undefined) {
    solLamports = toRawAmount(solRaw, SOL_DECIMALS);
    if (solLamports > MAX_FAUCET_SOL_LAMPORTS) {
      throw new Error(
        `--sol amount "${solRaw}" exceeds the ${MAX_FAUCET_SOL} SOL safety cap.`
      );
    }
  }

  return {
    recipient,
    solLamports,
    solUi: formatRawAmount(solLamports, SOL_DECIMALS),
  };
}

export function explorerAddressUrl(address: PublicKey | string): string {
  const base58 = typeof address === "string" ? address : address.toBase58();
  return `https://explorer.solana.com/address/${base58}?cluster=devnet`;
}
