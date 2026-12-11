use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

pub use constants::*;
pub use errors::*;
pub use events::*;
pub use instructions::*;
pub use state::*;

declare_id!("2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu");

#[program]
pub mod slow_money {
    use super::*;

    /// Creates a `Jar` PDA and its program-owned `Vault` token account, fixing `delay_seconds`.
    ///
    /// Invariant: `delay_seconds`, `owner`, and `mint` are immutable after creation — there is no
    /// instruction or state path that can shorten or modify them.
    pub fn create_jar(ctx: Context<CreateJar>, jar_id: u64, delay_seconds: i64) -> Result<()> {
        instructions::create_jar::handle_create_jar(ctx, jar_id, delay_seconds)
    }

    /// Deposits raw token base units (`u64`) from `owner_token_account` into `vault`
    /// via `anchor_spl::token_interface::transfer_checked` (supports SPL Token and Token-2022).
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::deposit::handle_deposit(ctx, amount)
    }

    /// Starts a withdrawal countdown for `amount` by recording `Clock::get()?.unix_timestamp`.
    pub fn request_withdraw(ctx: Context<RequestWithdraw>, amount: u64) -> Result<()> {
        instructions::request_withdraw::handle_request_withdraw(ctx, amount)
    }

    /// Cancels an active withdrawal request, resetting pending fields to 0. Funds stay in `vault`.
    pub fn cancel_withdraw(ctx: Context<CancelWithdraw>) -> Result<()> {
        instructions::cancel_withdraw::handle_cancel_withdraw(ctx)
    }

    /// Transfers the pending withdrawal amount from `vault` to `owner_token_account`
    /// once `now >= withdraw_requested_at + delay_seconds`, then clears pending state.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        instructions::withdraw::handle_withdraw(ctx)
    }
}
