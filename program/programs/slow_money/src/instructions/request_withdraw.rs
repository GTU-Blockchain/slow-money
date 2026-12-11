use anchor_lang::prelude::*;
use anchor_spl::token_interface::TokenAccount;

use crate::constants::{JAR_SEED, VAULT_SEED};
use crate::errors::SlowMoneyError;
use crate::events::WithdrawRequested;
use crate::state::Jar;

#[derive(Accounts)]
pub struct RequestWithdraw<'info> {
    /// Jar owner — sole authority permitted to initiate a withdrawal countdown.
    pub owner: Signer<'info>,

    /// Jar state PDA verified by canonical seeds and `has_one = owner`.
    #[account(
        mut,
        seeds = [JAR_SEED, owner.key().as_ref(), &jar.jar_id.to_le_bytes()],
        bump = jar.bump,
        has_one = owner,
    )]
    pub jar: Account<'info, Jar>,

    /// Jar's vault token account PDA verified against `jar` to check available balance.
    #[account(
        seeds = [VAULT_SEED, jar.key().as_ref()],
        bump = jar.vault_bump,
        token::mint = jar.mint,
        token::authority = jar,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
}

/// Starts a timed withdrawal countdown for `amount` by recording `Clock::unix_timestamp`.
pub fn handle_request_withdraw(ctx: Context<RequestWithdraw>, amount: u64) -> Result<()> {
    // Reject zero-value withdrawal requests.
    require!(amount > 0, SlowMoneyError::ZeroAmount);

    let jar = &mut ctx.accounts.jar;

    // Only one withdrawal request may be active at a time; owner must cancel first to change it.
    require!(
        jar.pending_withdraw_amount == 0,
        SlowMoneyError::WithdrawAlreadyPending
    );

    // Ensure the vault currently holds enough tokens to cover the requested amount.
    require!(
        amount <= ctx.accounts.vault.amount,
        SlowMoneyError::InsufficientVaultBalance
    );

    let now = Clock::get()?.unix_timestamp;
    // Checked addition validates that the unlock timestamp does not overflow i64.
    let unlock_at = now
        .checked_add(jar.delay_seconds)
        .ok_or(SlowMoneyError::Overflow)?;

    jar.pending_withdraw_amount = amount;
    jar.withdraw_requested_at = now;

    emit!(WithdrawRequested {
        jar: jar.key(),
        owner: jar.owner,
        amount,
        requested_at: now,
        unlock_at,
    });

    Ok(())
}
