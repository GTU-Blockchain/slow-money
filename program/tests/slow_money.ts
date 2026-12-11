import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { SlowMoney } from "../target/types/slow_money";

describe("slow_money", () => {
  anchor.setProvider(anchor.AnchorProvider.env());

  const program = anchor.workspace.slowMoney as Program<SlowMoney>;

  it("loads the slow_money program workspace", () => {
    // TODO(docs/TODO.md): Add integration tests for create_jar, deposit,
    // request_withdraw, cancel_withdraw, withdraw (early withdrawal rejection,
    // WithdrawAlreadyPending, DelayTooShort, SPL + Token-2022).
    if (!program.programId) {
      throw new Error("Expected slow_money programId to be defined");
    }
  });
});
