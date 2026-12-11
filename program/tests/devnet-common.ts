/**
 * Unit tests for pure helpers in scripts/devnet-common.ts.
 * Runs offline without RPC calls or LiteSVM.
 */
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Keypair } from "@solana/web3.js";
import { expect } from "chai";
import * as fs from "fs";
import * as path from "path";
import {
  assertDevnetGenesisHash,
  assertNotMainnetUrl,
  DEVNET_GENESIS_HASH,
  explorerAddressUrl,
  formatRawAmount,
  MAX_FAUCET_SOL_LAMPORTS,
  parseFaucetArgs,
  toRawAmount,
  tokenProgramId,
  tokenProgramName,
} from "../scripts/devnet-common";

describe("devnet-common helpers", () => {
  describe("toRawAmount", () => {
    it("converts whole and fractional UI amounts with bigint precision", () => {
      expect(toRawAmount("1000", 6)).to.equal(1_000_000_000n);
      expect(toRawAmount("0.5", 6)).to.equal(500_000n);
      expect(toRawAmount("1", 6)).to.equal(1_000_000n);
      expect(toRawAmount("0", 6)).to.equal(0n);
      expect(toRawAmount("0.000001", 6)).to.equal(1n);
      expect(toRawAmount("123.456789", 6)).to.equal(123_456_789n);
      expect(toRawAmount("0.05", 9)).to.equal(50_000_000n);
      expect(toRawAmount("42", 0)).to.equal(42n);
      // Precision beyond IEEE-754 MAX_SAFE_INTEGER
      expect(toRawAmount("999999999999.123456", 6)).to.equal(
        999_999_999_999_123_456n
      );
    });

    it("rejects negative amounts", () => {
      expect(() => toRawAmount("-1", 6)).to.throw(/Invalid/);
      expect(() => toRawAmount("-0.5", 6)).to.throw(/Invalid/);
    });

    it("rejects too many decimal places", () => {
      expect(() => toRawAmount("0.0000001", 6)).to.throw(/decimal places/);
      expect(() => toRawAmount("1.5", 0)).to.throw(/decimal places/);
    });

    it("rejects non-numeric and malformed inputs", () => {
      for (const bad of [
        "",
        "   ",
        "abc",
        "12abc",
        "NaN",
        "Infinity",
        "1e6",
        "1.2.3",
        "1.",
        ".5",
        "+1",
      ]) {
        expect(() => toRawAmount(bad, 6), `input: "${bad}"`).to.throw(
          /Invalid/
        );
      }
    });

    it("rejects invalid decimals", () => {
      expect(() => toRawAmount("1", -1)).to.throw(/Invalid decimals/);
      expect(() => toRawAmount("1", 1.5)).to.throw(/Invalid decimals/);
    });
  });

  describe("formatRawAmount", () => {
    it("formats raw bigint amounts into clean UI strings", () => {
      expect(formatRawAmount(1_000_000_000n, 6)).to.equal("1000");
      expect(formatRawAmount(500_000n, 6)).to.equal("0.5");
      expect(formatRawAmount(1n, 6)).to.equal("0.000001");
      expect(formatRawAmount(0n, 6)).to.equal("0");
      expect(formatRawAmount(123_450_000n, 6)).to.equal("123.45");
      expect(formatRawAmount(42n, 0)).to.equal("42");
    });

    it("rejects negative raw amounts", () => {
      expect(() => formatRawAmount(-1n, 6)).to.throw(/non-negative/);
    });
  });

  describe("parseFaucetArgs", () => {
    const validWallet = Keypair.generate().publicKey.toBase58();

    it("defaults --sol to 0 when omitted", () => {
      const parsed = parseFaucetArgs([validWallet]);
      expect(parsed.recipient.toBase58()).to.equal(validWallet);
      expect(parsed.solLamports).to.equal(0n);
      expect(parsed.solUi).to.equal("0");
    });

    it("parses --sol in both space-separated and equals forms", () => {
      const a = parseFaucetArgs([validWallet, "--sol", "0.05"]);
      expect(a.solLamports).to.equal(50_000_000n);
      expect(a.solUi).to.equal("0.05");

      const b = parseFaucetArgs([validWallet, "--sol=0.5"]);
      expect(b.solLamports).to.equal(MAX_FAUCET_SOL_LAMPORTS);
      expect(b.solUi).to.equal("0.5");

      const c = parseFaucetArgs(["--sol", "0", validWallet]);
      expect(c.recipient.toBase58()).to.equal(validWallet);
      expect(c.solLamports).to.equal(0n);
    });

    it("rejects --sol above the 0.5 SOL cap", () => {
      expect(() => parseFaucetArgs([validWallet, "--sol", "0.51"])).to.throw(
        /0\.5 SOL/
      );
      expect(() =>
        parseFaucetArgs([validWallet, "--sol", "0.500000001"])
      ).to.throw(/0\.5 SOL/);
      expect(() => parseFaucetArgs([validWallet, "--sol", "1"])).to.throw(
        /0\.5 SOL/
      );
    });

    it("rejects invalid --sol values and malformed flags", () => {
      expect(() => parseFaucetArgs([validWallet, "--sol", "-0.1"])).to.throw();
      expect(() => parseFaucetArgs([validWallet, "--sol", "abc"])).to.throw();
      expect(() =>
        parseFaucetArgs([validWallet, "--sol", "0.0000000001"])
      ).to.throw(/decimal places/);
      expect(() => parseFaucetArgs([validWallet, "--sol"])).to.throw(
        /Missing value/
      );
      expect(() =>
        parseFaucetArgs([validWallet, "--sol", "0.1", "--sol", "0.2"])
      ).to.throw(/Duplicate/);
      expect(() => parseFaucetArgs([validWallet, "--bogus"])).to.throw(
        /Unknown option/
      );
    });

    it("rejects missing, invalid, or duplicate wallet addresses", () => {
      expect(() => parseFaucetArgs([])).to.throw(/Missing wallet address/);
      expect(() => parseFaucetArgs(["not-a-valid-pubkey"])).to.throw(
        /Invalid Solana wallet address/
      );
      expect(() => parseFaucetArgs([validWallet, validWallet])).to.throw(
        /Unexpected extra argument/
      );
    });
  });

  describe("devnet safety guards", () => {
    it("accepts devnet genesis hash and rejects mainnet/other hashes", () => {
      expect(() => assertDevnetGenesisHash(DEVNET_GENESIS_HASH)).to.not.throw();
      expect(() =>
        assertDevnetGenesisHash("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")
      ).to.throw(/does not match Solana devnet/);
    });

    it("rejects mainnet RPC URLs and allows devnet URLs", () => {
      expect(() =>
        assertNotMainnetUrl("https://api.devnet.solana.com")
      ).to.not.throw();
      expect(() =>
        assertNotMainnetUrl("https://api.mainnet-beta.solana.com")
      ).to.throw(/mainnet/i);
    });

    it("builds devnet explorer links", () => {
      const addr = Keypair.generate().publicKey;
      expect(explorerAddressUrl(addr)).to.equal(
        `https://explorer.solana.com/address/${addr.toBase58()}?cluster=devnet`
      );
    });
  });
});

describe("devnet mints file", () => {
  it("app/src/config.ts devnet mints match scripts/devnet-mints.json", () => {
    const file = JSON.parse(
      fs.readFileSync(
        path.join(__dirname, "../scripts/devnet-mints.json"),
        "utf8"
      )
    );
    const config = fs.readFileSync(
      path.join(__dirname, "../../app/src/config.ts"),
      "utf8"
    );
    const devnetBlock = config.slice(
      config.indexOf("devnet: {"),
      config.indexOf("'mainnet-beta': {")
    );
    for (const symbol of ["USDC", "XAUt0", "PAXG"]) {
      expect(devnetBlock).to.include(
        `${symbol}: '${file.mints[symbol].address}'`
      );
    }
  });
});

describe("token program names", () => {
  it("round-trips spl-token and token-2022", () => {
    for (const id of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
      expect(tokenProgramId(tokenProgramName(id)).equals(id)).to.equal(true);
    }
    expect(() => tokenProgramId("Tokenkeg")).to.throw();
  });
});
