/**
 * Devnet faucet: sends Slow Money devnet stand-in tokens (1000 USDC, 1 XAUt0,
 * 1 PAXG) and optionally up to 0.5 SOL to any Solana wallet address.
 *
 * Run (from program/):
 *   npm run faucet:devnet -- <walletAddress> [--sol 0.05]
 */
import {
  createAssociatedTokenAccountIdempotent,
  getAccount,
  mintTo,
} from "@solana/spl-token";
import {
  Connection,
  PublicKey,
  sendAndConfirmTransaction,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import * as fs from "fs";
import {
  assertDevnet,
  ASSET_SYMBOLS,
  explorerAddressUrl,
  FAUCET_AMOUNTS,
  formatRawAmount,
  getRpcUrl,
  loadPayer,
  MINTS_FILE_PATH,
  parseFaucetArgs,
  SOL_DECIMALS,
  toRawAmount,
  tokenProgramId,
  type DevnetMintsFile,
} from "./devnet-common";

function loadDevnetMints(): DevnetMintsFile {
  if (!fs.existsSync(MINTS_FILE_PATH)) {
    throw new Error(
      `Missing ${MINTS_FILE_PATH}. Run 'npm run mints:devnet' first to create the devnet test mints.`
    );
  }
  let parsed: Partial<DevnetMintsFile>;
  try {
    parsed = JSON.parse(
      fs.readFileSync(MINTS_FILE_PATH, "utf8")
    ) as Partial<DevnetMintsFile>;
  } catch {
    throw new Error(
      `Could not parse ${MINTS_FILE_PATH}. Re-run 'npm run mints:devnet'.`
    );
  }
  if (parsed.cluster !== "devnet" || !parsed.mints) {
    throw new Error(
      `Invalid devnet mints file at ${MINTS_FILE_PATH}. Re-run 'npm run mints:devnet'.`
    );
  }
  for (const symbol of ASSET_SYMBOLS) {
    const entry = parsed.mints[symbol];
    if (
      !entry ||
      typeof entry.address !== "string" ||
      typeof entry.tokenProgram !== "string" ||
      !Number.isInteger(entry.decimals)
    ) {
      throw new Error(
        `Missing or invalid ${symbol} entry in ${MINTS_FILE_PATH}. Run 'npm run mints:devnet' first.`
      );
    }
  }
  return parsed as DevnetMintsFile;
}

interface SummaryRow {
  asset: string;
  label: "ATA" | "address";
  account: string;
  balance: string;
  explorer: string;
}

async function main() {
  const { recipient, solLamports } = parseFaucetArgs(process.argv.slice(2));
  const mintsFile = loadDevnetMints();

  const rpcUrl = getRpcUrl();
  const connection = new Connection(rpcUrl, "confirmed");
  await assertDevnet(connection, rpcUrl);

  const payer = loadPayer();
  console.log("cluster   devnet");
  console.log("rpc      ", rpcUrl);
  console.log("payer    ", payer.publicKey.toBase58());
  console.log("recipient", recipient.toBase58());

  const rows: SummaryRow[] = [];

  for (const symbol of ASSET_SYMBOLS) {
    const entry = mintsFile.mints[symbol];
    const mint = new PublicKey(entry.address);
    const tokenProgram = tokenProgramId(entry.tokenProgram);
    const rawAmount = toRawAmount(FAUCET_AMOUNTS[symbol], entry.decimals);

    const ata = await createAssociatedTokenAccountIdempotent(
      connection,
      payer,
      mint,
      recipient,
      { commitment: "confirmed" },
      tokenProgram
    );
    await mintTo(
      connection,
      payer,
      mint,
      ata,
      payer,
      rawAmount,
      [],
      { commitment: "confirmed" },
      tokenProgram
    );
    const updated = await getAccount(
      connection,
      ata,
      "confirmed",
      tokenProgram
    );
    rows.push({
      asset: symbol,
      label: "ATA",
      account: ata.toBase58(),
      balance: formatRawAmount(updated.amount, entry.decimals),
      explorer: explorerAddressUrl(ata),
    });
  }

  if (solLamports > 0n) {
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: recipient,
        lamports: solLamports,
      })
    );
    await sendAndConfirmTransaction(connection, tx, [payer], {
      commitment: "confirmed",
    });
    const lamportsAfter = BigInt(
      await connection.getBalance(recipient, "confirmed")
    );
    rows.push({
      asset: "SOL",
      label: "address",
      account: recipient.toBase58(),
      balance: formatRawAmount(lamportsAfter, SOL_DECIMALS),
      explorer: explorerAddressUrl(recipient),
    });
  }

  console.log("");
  console.log("Summary:");
  for (const row of rows) {
    console.log(
      `  ${row.asset.padEnd(6)} ${row.label}=${row.account}  balance=${
        row.balance
      }  ${row.explorer}`
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
