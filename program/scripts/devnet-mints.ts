/**
 * One-time (idempotent) devnet setup: creates Slow Money's devnet stand-in
 * mints for USDC (SPL), XAUt0 (SPL), and PAXG (Token-2022), with the local
 * Solana CLI wallet (~/.config/solana/id.json) as mint authority and 6
 * decimals each. Writes only public addresses to scripts/devnet-mints.json.
 *
 * Run (from program/): npm run mints:devnet
 */
import { createMint, unpackMint } from "@solana/spl-token";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import {
  assertDevnet,
  DEVNET_MINT_SPECS,
  explorerAddressUrl,
  getRpcUrl,
  loadPayer,
  MINTS_FILE_PATH,
  tokenProgramName,
  type DevnetAssetSymbol,
  type DevnetMintEntry,
  type DevnetMintsFile,
} from "./devnet-common";

function readExistingMints(): Partial<
  Record<DevnetAssetSymbol, DevnetMintEntry>
> {
  if (!fs.existsSync(MINTS_FILE_PATH)) {
    return {};
  }
  const raw = JSON.parse(
    fs.readFileSync(MINTS_FILE_PATH, "utf8")
  ) as Partial<DevnetMintsFile>;
  return raw.mints ?? {};
}

async function isValidExistingMint(
  connection: Connection,
  entry: DevnetMintEntry | undefined,
  expectedTokenProgram: PublicKey,
  expectedDecimals: number
): Promise<boolean> {
  if (!entry?.address) {
    return false;
  }
  let mintPubkey: PublicKey;
  try {
    mintPubkey = new PublicKey(entry.address);
  } catch {
    return false;
  }

  const info = await connection.getAccountInfo(mintPubkey, "confirmed");
  if (!info || !info.owner.equals(expectedTokenProgram)) {
    return false;
  }

  try {
    const mint = unpackMint(mintPubkey, info, expectedTokenProgram);
    return mint.isInitialized && mint.decimals === expectedDecimals;
  } catch {
    return false;
  }
}

async function main() {
  const rpcUrl = getRpcUrl();
  const connection = new Connection(rpcUrl, "confirmed");
  await assertDevnet(connection, rpcUrl);

  const payer = loadPayer();
  console.log("cluster  devnet");
  console.log("rpc     ", rpcUrl);
  console.log("payer   ", payer.publicKey.toBase58());

  const existing = readExistingMints();
  const mints = {} as Record<DevnetAssetSymbol, DevnetMintEntry>;

  for (const spec of DEVNET_MINT_SPECS) {
    const prev = existing[spec.symbol];
    if (
      await isValidExistingMint(
        connection,
        prev,
        spec.tokenProgram,
        spec.decimals
      )
    ) {
      const address = new PublicKey(prev!.address).toBase58();
      mints[spec.symbol] = {
        address,
        tokenProgram: tokenProgramName(spec.tokenProgram),
        decimals: spec.decimals,
      };
      console.log(
        spec.symbol.padEnd(8),
        "skipped (exists)",
        address,
        explorerAddressUrl(address)
      );
      continue;
    }

    // Ephemeral random keypair for mint creation; secret is never persisted.
    const mintKeypair = Keypair.generate();
    const mintAddress = await createMint(
      connection,
      payer,
      payer.publicKey,
      null,
      spec.decimals,
      mintKeypair,
      { commitment: "confirmed" },
      spec.tokenProgram
    );
    const address = mintAddress.toBase58();
    mints[spec.symbol] = {
      address,
      tokenProgram: tokenProgramName(spec.tokenProgram),
      decimals: spec.decimals,
    };
    console.log(
      spec.symbol.padEnd(8),
      "created         ",
      address,
      explorerAddressUrl(address)
    );
  }

  const output: DevnetMintsFile = {
    cluster: "devnet",
    mints,
  };
  fs.writeFileSync(
    MINTS_FILE_PATH,
    `${JSON.stringify(output, null, 2)}\n`,
    "utf8"
  );
  console.log("wrote   ", MINTS_FILE_PATH);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
