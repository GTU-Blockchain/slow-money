/**
 * Devnet smoke test: create a test mint, a 60s jar, deposit, request, wait, withdraw.
 * Uses the local Solana CLI wallet (~/.config/solana/id.json) as owner and payer.
 *
 * Run (from program/): npm run smoke:devnet
 */
import {
  AnchorProvider,
  BN,
  Program,
  Wallet,
  type Idl,
} from "@coral-xyz/anchor";
import {
  createAssociatedTokenAccountIdempotent,
  createMint,
  getAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
const DELAY = 60;

async function main() {
  const idl = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "../target/idl/slow_money.json"),
      "utf8"
    )
  ) as Idl;
  const secret = JSON.parse(
    fs.readFileSync(path.join(os.homedir(), ".config/solana/id.json"), "utf8")
  );
  const owner = Keypair.fromSecretKey(Uint8Array.from(secret));
  const connection = new Connection(RPC, "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(owner), {
    commitment: "confirmed",
  });
  const program = new Program(idl, provider);
  const programId = program.programId;
  console.log(
    "program",
    programId.toBase58(),
    "owner",
    owner.publicKey.toBase58()
  );

  const mint = await createMint(connection, owner, owner.publicKey, null, 6);
  const ata = await createAssociatedTokenAccountIdempotent(
    connection,
    owner,
    mint,
    owner.publicKey
  );
  await mintTo(connection, owner, mint, ata, owner, 1_000_000n);
  console.log("test mint", mint.toBase58());

  const jarId = new BN(Date.now());
  const [jar] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("jar"),
      owner.publicKey.toBuffer(),
      jarId.toArrayLike(Buffer, "le", 8),
    ],
    programId
  );
  const [vault] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), jar.toBuffer()],
    programId
  );
  const tp = TOKEN_PROGRAM_ID;

  const log = (step: string, sig: string) => console.log(step.padEnd(18), sig);
  log(
    "create_jar",
    await program.methods
      .createJar(jarId, new BN(DELAY))
      .accountsStrict({
        owner: owner.publicKey,
        mint,
        jar,
        vault,
        tokenProgram: tp,
        systemProgram: SystemProgram.programId,
      })
      .rpc()
  );
  const base = {
    owner: owner.publicKey,
    mint,
    jar,
    vault,
    ownerTokenAccount: ata,
    tokenProgram: tp,
  };
  log(
    "deposit",
    await program.methods.deposit(new BN(400_000)).accountsStrict(base).rpc()
  );
  log(
    "request_withdraw",
    await program.methods
      .requestWithdraw(new BN(150_000))
      .accountsStrict({ owner: owner.publicKey, jar, vault })
      .rpc()
  );

  try {
    await program.methods.withdraw().accountsStrict(base).rpc();
    throw new Error("early withdraw unexpectedly succeeded");
  } catch (e) {
    const msg = String(e);
    if (!msg.includes("DelayNotElapsed")) throw e;
    console.log("early withdraw".padEnd(18), "rejected: DelayNotElapsed ✔");
  }

  console.log(`waiting ${DELAY + 5}s for the delay...`);
  await new Promise((r) => setTimeout(r, (DELAY + 5) * 1000));
  log("withdraw", await program.methods.withdraw().accountsStrict(base).rpc());

  const v = await getAccount(connection, vault);
  const o = await getAccount(connection, ata);
  console.log("vault balance", v.amount.toString(), "(expected 250000)");
  console.log("owner balance", o.amount.toString(), "(expected 750000)");
  if (v.amount !== 250_000n || o.amount !== 750_000n)
    throw new Error("balance mismatch");
  console.log("devnet smoke OK, jar", jar.toBase58());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
