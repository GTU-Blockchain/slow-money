use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

declare_id!("2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu");

/// Minimum allowed withdrawal delay in seconds.
/// - Devnet / default build: 60 seconds (enables minute-scale demo mode on devnet).
/// - Mainnet build (`--features mainnet`): 86,400 seconds (24 hours).
#[cfg(not(feature = "mainnet"))]
pub const MIN_DELAY_SECONDS: i64 = 60;

#[cfg(feature = "mainnet")]
pub const MIN_DELAY_SECONDS: i64 = 86_400;

#[program]
pub mod slow_money {
    use super::*;

    /// Creates a `Jar` PDA and its program-owned `Vault` token account, fixing `delay_seconds`.
    ///
    /// Invariant: `delay_seconds` is immutable after creation — there is no instruction to
    /// shorten or modify it.
    pub fn create_jar(ctx: Context<CreateJar>, jar_id: u64, delay_seconds: i64) -> Result<()> {
        // TODO(docs/TECHNICAL.md):
        // 1. Validate `delay_seconds >= MIN_DELAY_SECONDS` (else `SlowMoneyError::DelayTooShort`).
        // 2. Populate `ctx.accounts.jar`:
        //    - owner = ctx.accounts.owner.key()
        //    - jar_id
        //    - mint = ctx.accounts.mint.key()
        //    - vault = ctx.accounts.vault.key()
        //    - delay_seconds
        //    - pending_withdraw_amount = 0
        //    - withdraw_requested_at = 0
        //    - bump = ctx.bumps.jar
        let _ = (ctx, jar_id, delay_seconds);
        Ok(())
    }

    /// Deposits raw token base units (`u64`) from `depositor_token_account` into `vault`
    /// via `anchor_spl::token_interface::transfer_checked` (supports SPL Token and Token-2022).
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        // TODO(docs/TECHNICAL.md):
        // 1. Require `amount > 0` (else `SlowMoneyError::InvalidAmount`).
        // 2. Execute CPI `token_interface::transfer_checked` from `depositor_token_account`
        //    to `vault` using `mint.decimals` and `token_program`.
        // 3. Compatible with atomic Jupiter Swap V2 `/build` + `deposit` in a single tx.
        let _ = (ctx, amount);
        Ok(())
    }

    /// Starts a withdrawal countdown for `amount` by recording `Clock::get()?.unix_timestamp`.
    pub fn request_withdraw(ctx: Context<RequestWithdraw>, amount: u64) -> Result<()> {
        // TODO(docs/TECHNICAL.md):
        // 1. Require `amount > 0` (else `SlowMoneyError::InvalidAmount`).
        // 2. Require no pending request (`jar.pending_withdraw_amount == 0 && jar.withdraw_requested_at == 0`),
        //    else `SlowMoneyError::WithdrawAlreadyPending`.
        // 3. Require `amount <= ctx.accounts.vault.amount` (else `SlowMoneyError::InsufficientVaultBalance`).
        // 4. Set `jar.pending_withdraw_amount = amount` and
        //    `jar.withdraw_requested_at = Clock::get()?.unix_timestamp`.
        let _ = (ctx, amount);
        Ok(())
    }

    /// Cancels an active withdrawal request, resetting pending fields to 0. Funds stay in `vault`.
    pub fn cancel_withdraw(ctx: Context<CancelWithdraw>) -> Result<()> {
        // TODO(docs/TECHNICAL.md):
        // 1. Require an active withdrawal request (`jar.pending_withdraw_amount > 0`),
        //    else `SlowMoneyError::NoPendingWithdraw`.
        // 2. Reset `jar.pending_withdraw_amount = 0` and `jar.withdraw_requested_at = 0`.
        let _ = ctx;
        Ok(())
    }

    /// Transfers the pending withdrawal amount from `vault` to `owner_token_account`
    /// once `now >= withdraw_requested_at + delay_seconds`, then clears pending state.
    pub fn withdraw(ctx: Context<Withdraw>) -> Result<()> {
        // TODO(docs/TECHNICAL.md):
        // 1. Require an active withdrawal request (`jar.pending_withdraw_amount > 0`),
        //    else `SlowMoneyError::NoPendingWithdraw`.
        // 2. Compute `unlock_at = jar.withdraw_requested_at.checked_add(jar.delay_seconds)`
        //    (else `SlowMoneyError::InvalidTimestamp`).
        // 3. Require `Clock::get()?.unix_timestamp >= unlock_at`
        //    (else `SlowMoneyError::WithdrawDelayNotElapsed`).
        // 4. Sign with `Jar` PDA seeds `[b"jar", owner, jar_id.to_le_bytes(), &[jar.bump]]`
        //    and CPI `token_interface::transfer_checked` from `vault` to `owner_token_account`.
        // 5. Reset `jar.pending_withdraw_amount = 0` and `jar.withdraw_requested_at = 0`.
        let _ = ctx;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(jar_id: u64)]
pub struct CreateJar<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    pub mint: InterfaceAccount<'info, Mint>,

    #[account(
        init,
        payer = owner,
        space = 8 + Jar::INIT_SPACE,
        seeds = [b"jar", owner.key().as_ref(), &jar_id.to_le_bytes()],
        bump,
    )]
    pub jar: Account<'info, Jar>,

    #[account(
        init,
        payer = owner,
        seeds = [b"vault", jar.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = jar,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub depositor: Signer<'info>,

    pub mint: InterfaceAccount<'info, Mint>,

    #[account(
        has_one = mint,
        has_one = vault,
    )]
    pub jar: Account<'info, Jar>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = depositor,
        token::token_program = token_program,
    )]
    pub depositor_token_account: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = jar,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct RequestWithdraw<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        has_one = owner,
        has_one = vault,
    )]
    pub jar: Account<'info, Jar>,

    pub vault: InterfaceAccount<'info, TokenAccount>,
}

#[derive(Accounts)]
pub struct CancelWithdraw<'info> {
    pub owner: Signer<'info>,

    #[account(
        mut,
        has_one = owner,
    )]
    pub jar: Account<'info, Jar>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub owner: Signer<'info>,

    pub mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        has_one = owner,
        has_one = mint,
        has_one = vault,
    )]
    pub jar: Account<'info, Jar>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = jar,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        token::mint = mint,
        token::authority = owner,
        token::token_program = token_program,
    )]
    pub owner_token_account: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

#[account]
#[derive(InitSpace)]
pub struct Jar {
    /// Jar owner — sole authority permitted to request, cancel, or complete withdrawals.
    pub owner: Pubkey,
    /// Per-owner jar identifier used in the Jar PDA seed.
    pub jar_id: u64,
    /// Accepted SPL or Token-2022 asset mint.
    pub mint: Pubkey,
    /// Program-controlled vault token account holding deposited base units.
    pub vault: Pubkey,
    /// Immutable withdrawal cooldown in seconds, fixed at creation.
    pub delay_seconds: i64,
    /// Pending withdrawal amount in raw token base units (0 when no request is active).
    pub pending_withdraw_amount: u64,
    /// Unix timestamp when the active withdrawal was requested (0 when none is active).
    pub withdraw_requested_at: i64,
    /// Canonical PDA bump for this `Jar` account.
    pub bump: u8,
}

#[error_code]
pub enum SlowMoneyError {
    #[msg("Withdrawal delay is shorter than the allowed minimum (60s on devnet)")]
    DelayTooShort,
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("A withdrawal request is already pending for this jar")]
    WithdrawAlreadyPending,
    #[msg("No pending withdrawal request exists for this jar")]
    NoPendingWithdraw,
    #[msg("Withdrawal delay has not elapsed yet")]
    WithdrawDelayNotElapsed,
    #[msg("Requested withdrawal amount exceeds vault balance")]
    InsufficientVaultBalance,
    #[msg("Timestamp calculation overflowed")]
    InvalidTimestamp,
}
