/**
 * Read-only refresher for Solana mainnet mint account fixtures used by offline
 * LiteSVM tests (`tests/real-mints.ts`).
 *
 * README: Run `cd program && npm run dump:mainnet-mints` to refresh
 * `tests/fixtures/mainnet-mints/{usdc,xaut0,paxg}.json` from mainnet-beta.
 * Strictly read-only: guards every RPC call so only `getAccountInfo` can ever
 * be invoked (no keypairs, no signing, no `sendTransaction`).
 */
import { Connection, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

const DEFAULT_MAINNET_RPC = "https://api.mainnet-beta.solana.com";
const FIXTURES_DIR = path.join(
  __dirname,
  "..",
  "tests",
  "fixtures",
  "mainnet-mints"
);

export interface MainnetMintSpec {
  symbol: "USDC" | "XAUt0" | "PAXG";
  filename: string;
  address: string;
  sourceUrl: string;
}

export const MAINNET_MINTS: readonly MainnetMintSpec[] = [
  {
    symbol: "USDC",
    filename: "usdc.json",
    address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    sourceUrl:
      "https://developers.circle.com/stablecoins/usdc-contract-addresses",
  },
  {
    symbol: "XAUt0",
    filename: "xaut0.json",
    address: "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P",
    sourceUrl: "https://docs.usdt0.to/technical-documentation/deployments",
  },
  {
    symbol: "PAXG",
    filename: "paxg.json",
    address: "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW",
    sourceUrl: "https://docs.paxos.com/guides/stablecoin/paxg/mainnet",
  },
];

export interface MintFixture {
  symbol: MainnetMintSpec["symbol"];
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

type ReadOnlyAccountClient = Pick<Connection, "getAccountInfo">;

/**
 * Wraps a Solana Connection in a Proxy that ONLY exposes `getAccountInfo`.
 * Any attempt to access `sendTransaction`, `sendRawTransaction`, or any other
 * RPC method throws immediately.
 */
function createReadOnlyAccountClient(rpcUrl: string): ReadOnlyAccountClient {
  const connection = new Connection(rpcUrl, "confirmed");
  return new Proxy(connection, {
    get(target, prop) {
      if (prop !== "getAccountInfo") {
        throw new Error(
          `Read-only guard: method "${String(
            prop
          )}" is forbidden; only getAccountInfo is allowed.`
        );
      }
      return target.getAccountInfo.bind(target);
    },
  });
}

async function main() {
  const rpcUrl =
    process.env.SOLANA_MAINNET_RPC_URL?.trim() || DEFAULT_MAINNET_RPC;
  const client = createReadOnlyAccountClient(rpcUrl);

  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  const fetchedAt = new Date().toISOString();

  console.log("cluster  mainnet-beta (read-only getAccountInfo)");
  console.log("rpc     ", rpcUrl);

  for (const spec of MAINNET_MINTS) {
    const pubkey = new PublicKey(spec.address);
    const info = await client.getAccountInfo(pubkey, "confirmed");
    if (!info) {
      throw new Error(
        `Mint account not found on mainnet-beta: ${spec.symbol} (${spec.address})`
      );
    }

    // Mainnet rent-exempt accounts report u64::MAX (18446744073709551615), which
    // rounds up to 2^64 in JS IEEE-754 numbers and overflows LiteSVM's u64.
    const safeRentEpoch =
      info.rentEpoch !== undefined && Number.isSafeInteger(info.rentEpoch)
        ? info.rentEpoch
        : 0;

    const fixture: MintFixture = {
      symbol: spec.symbol,
      address: spec.address,
      cluster: "mainnet-beta",
      fetchedAt,
      sourceUrl: spec.sourceUrl,
      owner: info.owner.toBase58(),
      lamports: info.lamports,
      executable: info.executable,
      rentEpoch: safeRentEpoch,
      data: Buffer.from(info.data).toString("base64"),
    };

    const outPath = path.join(FIXTURES_DIR, spec.filename);
    fs.writeFileSync(outPath, `${JSON.stringify(fixture, null, 2)}\n`, "utf8");
    console.log(
      spec.symbol.padEnd(6),
      spec.address,
      "owner=",
      fixture.owner,
      "bytes=",
      info.data.length,
      "->",
      path.relative(process.cwd(), outPath)
    );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
