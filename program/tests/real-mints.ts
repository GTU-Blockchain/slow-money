/**
 * Offline LiteSVM tests against real Solana mainnet-beta mint account dumps
 * (USDC, XAUt0, PAXG) stored in `tests/fixtures/mainnet-mints/*.json`.
 *
 * Refreshes are read-only (`npm run dump:mainnet-mints`); these tests never
 * connect to any RPC or send transactions to mainnet.
 *
 * Run (from program/): `npm test`
 */
import { BN, BorshCoder, Idl, Program } from "@coral-xyz/anchor";
import {
  AccountLayout,
  createAssociatedTokenAccountIdempotentInstruction,
  ExtensionType,
  getAssociatedTokenAddressSync,
  getExtensionTypes,
  getMintCloseAuthority,
  getPermanentDelegate,
  getTransferFeeAmount,
  getTransferFeeConfig,
  getTransferHook,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TransferFeeConfigLayout,
  unpackAccount,
  unpackMint,
} from "@solana/spl-token";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { expect } from "chai";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import * as fs from "fs";
import * as path from "path";
import type { SlowMoney } from "../target/types/slow_money";

const idl = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../target/idl/slow_money.json"), "utf8")
) as Idl;
const PROGRAM_ID = new PublicKey(idl.address);
const SO_PATH = path.join(__dirname, "../target/deploy/slow_money.so");
const FIXTURES_DIR = path.join(__dirname, "fixtures", "mainnet-mints");

// Program is used only to build instructions; it never talks to an RPC.
const program = new Program<SlowMoney>(
  idl as SlowMoney,
  {
    connection: {} as never,
  } as never
);
const coder = new BorshCoder(idl);

const DELAY_SECONDS = 60;
const INITIAL_OWNER_BALANCE = 10_000_000n; // 10.000000 tokens (6 decimals)
const DEPOSIT_AMOUNT = 2_500_000n; // 2.500000 tokens
const WITHDRAW_AMOUNT = 1_000_000n; // 1.000000 tokens

interface MintFixture {
  symbol: "USDC" | "XAUt0" | "PAXG";
  address: string;
  cluster: "mainnet-beta";
  fetchedAt: string;
  sourceUrl: string;
  owner: string;
  lamports: number;
  executable: boolean;
  rentEpoch: number;
  data: string;
}

type Ctx = {
  svm: LiteSVM;
  owner: Keypair;
};

function newCtx(): Ctx {
  const svm = new LiteSVM();
  svm.addProgramFromFile(PROGRAM_ID, SO_PATH);
  const owner = Keypair.generate();
  svm.airdrop(owner.publicKey, BigInt(10 * LAMPORTS_PER_SOL));
  return { svm, owner };
}

function loadFixture(filename: string): MintFixture {
  return JSON.parse(
    fs.readFileSync(path.join(FIXTURES_DIR, filename), "utf8")
  ) as MintFixture;
}

function loadRealMint(
  ctx: Ctx,
  fixture: MintFixture
): { mint: PublicKey; tokenProgram: PublicKey; rawData: Buffer } {
  const mint = new PublicKey(fixture.address);
  const tokenProgram = new PublicKey(fixture.owner);
  const rawData = Buffer.from(fixture.data, "base64");
  const safeRentEpoch = Number.isSafeInteger(fixture.rentEpoch)
    ? fixture.rentEpoch
    : 0;

  ctx.svm.setAccount(mint, {
    lamports: fixture.lamports,
    data: rawData,
    owner: tokenProgram,
    executable: fixture.executable,
    rentEpoch: safeRentEpoch,
  });

  return { mint, tokenProgram, rawData };
}

function send(
  svm: LiteSVM,
  ixs: TransactionInstruction[],
  signers: Keypair[]
): ReturnType<LiteSVM["sendTransaction"]> {
  svm.expireBlockhash();
  const tx = new Transaction();
  tx.recentBlockhash = svm.latestBlockhash();
  tx.feePayer = signers[0].publicKey;
  tx.add(...ixs);
  tx.sign(...signers);
  return svm.sendTransaction(tx);
}

function ok(res: ReturnType<LiteSVM["sendTransaction"]>) {
  if (res instanceof FailedTransactionMetadata) {
    throw new Error(`tx failed: ${res.toString()}\n${res.meta().prettyLogs()}`);
  }
  return res;
}

function fails(res: ReturnType<LiteSVM["sendTransaction"]>, expected: string) {
  expect(res, "expected tx to fail").to.be.instanceOf(
    FailedTransactionMetadata
  );
  const logs = (res as FailedTransactionMetadata).meta().logs().join("\n");
  expect(logs).to.include(expected);
}

/**
 * Creates the owner's ATA via the real Associated Token Account program so
 * Token-2022 allocates and initializes every required account extension
 * (e.g. ImmutableOwner, TransferFeeAmount, TransferHookAccount for PAXG), then
 * patches only the 165-byte base `AccountLayout.amount` field with
 * `svm.setAccount` while preserving all trailing Token-2022 TLV bytes intact.
 */
function createAndFundRealMintAta(
  ctx: Ctx,
  mint: PublicKey,
  holder: Keypair,
  amount: bigint,
  tokenProgram: PublicKey
): PublicKey {
  const ata = getAssociatedTokenAddressSync(
    mint,
    holder.publicKey,
    false,
    tokenProgram
  );

  ok(
    send(
      ctx.svm,
      [
        createAssociatedTokenAccountIdempotentInstruction(
          holder.publicKey,
          ata,
          holder.publicKey,
          mint,
          tokenProgram
        ),
      ],
      [holder]
    )
  );

  const info = ctx.svm.getAccount(ata);
  if (!info) {
    throw new Error(`ATA missing after creation: ${ata.toBase58()}`);
  }

  // Patch only the base SPL TokenAccount layout's `amount` field; keep any
  // Token-2022 account type byte + TLV extension payload beyond byte 165.
  const data = Buffer.from(info.data);
  const decoded = AccountLayout.decode(data.subarray(0, AccountLayout.span));
  AccountLayout.encode(
    {
      ...decoded,
      amount,
    },
    data
  );

  const safeRentEpoch =
    info.rentEpoch !== undefined && Number.isSafeInteger(info.rentEpoch)
      ? info.rentEpoch
      : 0;
  ctx.svm.setAccount(ata, {
    lamports: info.lamports,
    data,
    owner: info.owner,
    executable: info.executable,
    rentEpoch: safeRentEpoch,
  });

  return ata;
}

function tokenBalance(ctx: Ctx, account: PublicKey): bigint {
  const info = ctx.svm.getAccount(account);
  if (!info) throw new Error(`missing token account ${account.toBase58()}`);
  return AccountLayout.decode(
    Buffer.from(info.data).subarray(0, AccountLayout.span)
  ).amount;
}

function jarPda(owner: PublicKey, jarId: number): PublicKey {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("jar"),
      owner.toBuffer(),
      new BN(jarId).toArrayLike(Buffer, "le", 8),
    ],
    PROGRAM_ID
  )[0];
}

function vaultPda(jar: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), jar.toBuffer()],
    PROGRAM_ID
  )[0];
}

function fetchJar(ctx: Ctx, jar: PublicKey) {
  const info = ctx.svm.getAccount(jar);
  if (!info) throw new Error("jar account missing");
  return coder.accounts.decode("Jar", Buffer.from(info.data));
}

function now(ctx: Ctx): bigint {
  return ctx.svm.getClock().unixTimestamp;
}

function warpTo(ctx: Ctx, unix: bigint) {
  const c = ctx.svm.getClock();
  c.unixTimestamp = unix;
  ctx.svm.setClock(c);
}

async function createJarIx(
  owner: PublicKey,
  mint: PublicKey,
  jarId: number,
  delay: number,
  tokenProgram: PublicKey
) {
  const jar = jarPda(owner, jarId);
  return program.methods
    .createJar(new BN(jarId), new BN(delay))
    .accountsStrict({
      owner,
      mint,
      jar,
      vault: vaultPda(jar),
      tokenProgram,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

async function depositIx(a: {
  owner: PublicKey;
  mint: PublicKey;
  jar: PublicKey;
  ownerTokenAccount: PublicKey;
  tokenProgram: PublicKey;
  amount: bigint;
}) {
  return program.methods
    .deposit(new BN(a.amount.toString()))
    .accountsStrict({
      owner: a.owner,
      mint: a.mint,
      jar: a.jar,
      ownerTokenAccount: a.ownerTokenAccount,
      vault: vaultPda(a.jar),
      tokenProgram: a.tokenProgram,
    })
    .instruction();
}

async function requestIx(owner: PublicKey, jar: PublicKey, amount: bigint) {
  return program.methods
    .requestWithdraw(new BN(amount.toString()))
    .accountsStrict({ owner, jar, vault: vaultPda(jar) })
    .instruction();
}

async function withdrawIx(a: {
  owner: PublicKey;
  mint: PublicKey;
  jar: PublicKey;
  ownerTokenAccount: PublicKey;
  tokenProgram: PublicKey;
}) {
  return program.methods
    .withdraw()
    .accountsStrict({
      owner: a.owner,
      mint: a.mint,
      jar: a.jar,
      vault: vaultPda(a.jar),
      ownerTokenAccount: a.ownerTokenAccount,
      tokenProgram: a.tokenProgram,
    })
    .instruction();
}

describe("real mainnet mints (offline LiteSVM)", () => {
  const specs: Array<{
    file: string;
    symbol: "USDC" | "XAUt0" | "PAXG";
    expectedProgram: PublicKey;
    expectedDecimals: number;
  }> = [
    {
      file: "usdc.json",
      symbol: "USDC",
      expectedProgram: TOKEN_PROGRAM_ID,
      expectedDecimals: 6,
    },
    {
      file: "xaut0.json",
      symbol: "XAUt0",
      expectedProgram: TOKEN_PROGRAM_ID,
      expectedDecimals: 6,
    },
    {
      file: "paxg.json",
      symbol: "PAXG",
      expectedProgram: TOKEN_2022_PROGRAM_ID,
      expectedDecimals: 6,
    },
  ];

  for (const spec of specs) {
    describe(`${spec.symbol} (${spec.file})`, () => {
      it("loads real mint fixture and completes create_jar → deposit → request_withdraw → warp → withdraw", async () => {
        const fixture = loadFixture(spec.file);
        expect(fixture.symbol).to.equal(spec.symbol);

        const ctx = newCtx();
        const { mint, tokenProgram, rawData } = loadRealMint(ctx, fixture);
        expect(tokenProgram.toBase58()).to.equal(
          spec.expectedProgram.toBase58()
        );

        const unpacked = unpackMint(
          mint,
          {
            data: rawData,
            executable: fixture.executable,
            lamports: fixture.lamports,
            owner: tokenProgram,
            rentEpoch: fixture.rentEpoch,
          },
          tokenProgram
        );
        expect(unpacked.isInitialized).to.equal(true);
        expect(unpacked.decimals).to.equal(spec.expectedDecimals);

        const ownerAta = createAndFundRealMintAta(
          ctx,
          mint,
          ctx.owner,
          INITIAL_OWNER_BALANCE,
          tokenProgram
        );
        expect(tokenBalance(ctx, ownerAta)).to.equal(INITIAL_OWNER_BALANCE);

        const jarId = 1;
        const jar = jarPda(ctx.owner.publicKey, jarId);
        const vault = vaultPda(jar);

        ok(
          send(
            ctx.svm,
            [
              await createJarIx(
                ctx.owner.publicKey,
                mint,
                jarId,
                DELAY_SECONDS,
                tokenProgram
              ),
            ],
            [ctx.owner]
          )
        );

        const base = {
          owner: ctx.owner.publicKey,
          mint,
          jar,
          ownerTokenAccount: ownerAta,
          tokenProgram,
        };

        ok(
          send(
            ctx.svm,
            [await depositIx({ ...base, amount: DEPOSIT_AMOUNT })],
            [ctx.owner]
          )
        );
        expect(tokenBalance(ctx, vault)).to.equal(DEPOSIT_AMOUNT);
        expect(tokenBalance(ctx, ownerAta)).to.equal(
          INITIAL_OWNER_BALANCE - DEPOSIT_AMOUNT
        );

        const t0 = now(ctx);
        ok(
          send(
            ctx.svm,
            [await requestIx(ctx.owner.publicKey, jar, WITHDRAW_AMOUNT)],
            [ctx.owner]
          )
        );
        const jarPending = fetchJar(ctx, jar);
        expect(jarPending.pending_withdraw_amount.toString()).to.equal(
          WITHDRAW_AMOUNT.toString()
        );

        // 1 second before unlock must still fail.
        warpTo(ctx, t0 + BigInt(DELAY_SECONDS) - 1n);
        fails(
          send(ctx.svm, [await withdrawIx(base)], [ctx.owner]),
          "DelayNotElapsed"
        );

        // At unlock, withdraw transfers from vault back to owner ATA.
        warpTo(ctx, t0 + BigInt(DELAY_SECONDS));
        ok(send(ctx.svm, [await withdrawIx(base)], [ctx.owner]));

        expect(tokenBalance(ctx, vault)).to.equal(
          DEPOSIT_AMOUNT - WITHDRAW_AMOUNT
        );
        expect(tokenBalance(ctx, ownerAta)).to.equal(
          INITIAL_OWNER_BALANCE - DEPOSIT_AMOUNT + WITHDRAW_AMOUNT
        );

        const jarAfter = fetchJar(ctx, jar);
        expect(jarAfter.pending_withdraw_amount.toNumber()).to.equal(0);
        expect(jarAfter.withdraw_requested_at.toNumber()).to.equal(0);
      });
    });
  }

  describe("PAXG Token-2022 extension verification", () => {
    // @solana/spl-token 0.4.13 omits enum member 16 (ConfidentialTransferFeeConfig)
    // even though Token-2022 defines it and getExtensionTypes() returns 16.
    const CONFIDENTIAL_TRANSFER_FEE_CONFIG_EXT = 16 as ExtensionType;

    it("verifies on-chain extensions (0 bps transfer fee, disabled transfer hook, active permanent delegate)", () => {
      const fixture = loadFixture("paxg.json");
      const mintPubkey = new PublicKey(fixture.address);
      const rawData = Buffer.from(fixture.data, "base64");
      const unpacked = unpackMint(
        mintPubkey,
        {
          data: rawData,
          executable: fixture.executable,
          lamports: fixture.lamports,
          owner: TOKEN_2022_PROGRAM_ID,
          rentEpoch: fixture.rentEpoch,
        },
        TOKEN_2022_PROGRAM_ID
      );

      const extensionTypes = getExtensionTypes(unpacked.tlvData);
      expect(extensionTypes).to.have.members([
        ExtensionType.MintCloseAuthority,
        ExtensionType.PermanentDelegate,
        ExtensionType.TransferFeeConfig,
        ExtensionType.ConfidentialTransferMint,
        CONFIDENTIAL_TRANSFER_FEE_CONFIG_EXT,
        ExtensionType.TransferHook,
        ExtensionType.MetadataPointer,
        ExtensionType.TokenMetadata,
      ]);

      // Transfer fee extension is installed, currently configured to 0 bps / 0 max,
      // with Paxos authority still able to change it in the future.
      const feeConfig = getTransferFeeConfig(unpacked);
      expect(feeConfig).to.not.equal(null);
      expect(feeConfig!.olderTransferFee.transferFeeBasisPoints).to.equal(0);
      expect(feeConfig!.newerTransferFee.transferFeeBasisPoints).to.equal(0);
      expect(feeConfig!.olderTransferFee.maximumFee).to.equal(0n);
      expect(feeConfig!.newerTransferFee.maximumFee).to.equal(0n);

      // Transfer hook extension is installed, but programId is null (all-zero =
      // SystemProgram ID), so transfer_checked needs no extra accounts today.
      const hook = getTransferHook(unpacked);
      expect(hook).to.not.equal(null);
      expect(hook!.programId.equals(PublicKey.default)).to.equal(true);

      // Permanent delegate & mint close authority are set to Paxos's admin key.
      const delegate = getPermanentDelegate(unpacked);
      expect(delegate).to.not.equal(null);
      expect(delegate!.delegate.toBase58()).to.equal(
        "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk"
      );
      const closeAuth = getMintCloseAuthority(unpacked);
      expect(closeAuth).to.not.equal(null);
      expect(closeAuth!.closeAuthority.toBase58()).to.equal(
        "2apBGMsS6ti9RyF5TwQTDswXBWskiJP2LD4cUEDqYJjk"
      );
    });

    it("initializes required Token-2022 extensions on the vault PDA and handles a non-zero transfer fee cleanly", async () => {
      // Clone the real PAXG fixture in memory and patch its TransferFeeConfig
      // TLV entry to 100 bps (1%) to verify how deposit / request_withdraw /
      // withdraw behave if Paxos ever activates a non-zero transfer fee.
      const fixture = loadFixture("paxg.json");
      const patchedData = Buffer.from(fixture.data, "base64");

      // Walk TLV entries starting at byte 166 (165-byte base + 1-byte AccountType)
      // to locate TransferFeeConfig (type = 1) and overwrite it in-place.
      let pos = 166;
      let patched = false;
      while (pos + 4 <= patchedData.length) {
        const extType = patchedData.readUInt16LE(pos);
        const extLen = patchedData.readUInt16LE(pos + 2);
        const valueStart = pos + 4;
        if (extType === ExtensionType.TransferFeeConfig) {
          const decoded = TransferFeeConfigLayout.decode(
            patchedData.subarray(valueStart, valueStart + extLen)
          );
          TransferFeeConfigLayout.encode(
            {
              ...decoded,
              olderTransferFee: {
                epoch: 0n,
                maximumFee: 10_000_000n,
                transferFeeBasisPoints: 100, // 1%
              },
              newerTransferFee: {
                epoch: 0n,
                maximumFee: 10_000_000n,
                transferFeeBasisPoints: 100, // 1%
              },
            },
            patchedData,
            valueStart
          );
          patched = true;
          break;
        }
        pos = valueStart + extLen;
      }
      expect(
        patched,
        "TransferFeeConfig TLV entry must exist in PAXG"
      ).to.equal(true);

      const ctx = newCtx();
      const { mint, tokenProgram } = loadRealMint(ctx, {
        ...fixture,
        data: patchedData.toString("base64"),
      });

      const ownerAta = createAndFundRealMintAta(
        ctx,
        mint,
        ctx.owner,
        INITIAL_OWNER_BALANCE,
        tokenProgram
      );

      const jarId = 1;
      const jar = jarPda(ctx.owner.publicKey, jarId);
      const vault = vaultPda(jar);
      ok(
        send(
          ctx.svm,
          [
            await createJarIx(
              ctx.owner.publicKey,
              mint,
              jarId,
              DELAY_SECONDS,
              tokenProgram
            ),
          ],
          [ctx.owner]
        )
      );

      // Verify Anchor's create_jar initialized required account extensions on vault.
      const vaultInfo = ctx.svm.getAccount(vault);
      expect(vaultInfo).to.not.equal(null);
      const unpackedVault = unpackAccount(
        vault,
        {
          data: Buffer.from(vaultInfo!.data),
          executable: vaultInfo!.executable,
          lamports: vaultInfo!.lamports,
          owner: vaultInfo!.owner,
          rentEpoch: vaultInfo!.rentEpoch,
        },
        TOKEN_2022_PROGRAM_ID
      );
      expect(getExtensionTypes(unpackedVault.tlvData)).to.include.members([
        ExtensionType.TransferFeeAmount,
        ExtensionType.TransferHookAccount,
      ]);

      const base = {
        owner: ctx.owner.publicKey,
        mint,
        jar,
        ownerTokenAccount: ownerAta,
        tokenProgram,
      };

      // Deposit 2.500000 PAXG at 1% fee: vault receives 2.475000, 0.025000 withheld.
      const depositFee = (DEPOSIT_AMOUNT * 100n) / 10_000n; // 25_000
      const expectedVaultAfterDeposit = DEPOSIT_AMOUNT - depositFee; // 2_475_000
      ok(
        send(
          ctx.svm,
          [await depositIx({ ...base, amount: DEPOSIT_AMOUNT })],
          [ctx.owner]
        )
      );
      expect(tokenBalance(ctx, vault)).to.equal(expectedVaultAfterDeposit);
      expect(tokenBalance(ctx, ownerAta)).to.equal(
        INITIAL_OWNER_BALANCE - DEPOSIT_AMOUNT
      );

      const vaultAfterDeposit = unpackAccount(
        vault,
        {
          data: Buffer.from(ctx.svm.getAccount(vault)!.data),
          executable: false,
          lamports: ctx.svm.getAccount(vault)!.lamports,
          owner: TOKEN_2022_PROGRAM_ID,
          rentEpoch: 0,
        },
        TOKEN_2022_PROGRAM_ID
      );
      expect(getTransferFeeAmount(vaultAfterDeposit)?.withheldAmount).to.equal(
        depositFee
      );

      // Requesting the gross deposit amount fails because vault holds post-fee balance.
      fails(
        send(
          ctx.svm,
          [await requestIx(ctx.owner.publicKey, jar, DEPOSIT_AMOUNT)],
          [ctx.owner]
        ),
        "InsufficientVaultBalance"
      );

      // Requesting the vault's actual post-fee balance succeeds, and withdraw
      // empties the vault while the owner receives net (vault_amount - withdraw_fee).
      const t0 = now(ctx);
      ok(
        send(
          ctx.svm,
          [
            await requestIx(
              ctx.owner.publicKey,
              jar,
              expectedVaultAfterDeposit
            ),
          ],
          [ctx.owner]
        )
      );
      warpTo(ctx, t0 + BigInt(DELAY_SECONDS));
      ok(send(ctx.svm, [await withdrawIx(base)], [ctx.owner]));

      const withdrawFee = (expectedVaultAfterDeposit * 100n) / 10_000n; // 24_750
      expect(tokenBalance(ctx, vault)).to.equal(0n);
      expect(tokenBalance(ctx, ownerAta)).to.equal(
        INITIAL_OWNER_BALANCE -
          DEPOSIT_AMOUNT +
          expectedVaultAfterDeposit -
          withdrawFee
      );
    });
  });
});
