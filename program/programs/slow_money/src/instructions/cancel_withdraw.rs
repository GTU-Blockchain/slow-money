use anchor_lang::prelude::*;

use crate::constants::JAR_SEED;
use crate::errors::SlowMoneyError;
use crate::events::WithdrawCancelled;
use crate::state::Jar;

#[derive(Accounts)]
pub struct CancelWithdraw<'info> {
    /// Jar owner — sole authority permitted to cancel an active withdrawal request.
    pub owner: Signer<'info>,

    /// Jar state PDA verified by canonical seeds and `has_one = owner`.
    #[account(
        mut,
        seeds = [JAR_SEED, owner.key().as_ref(), &jar.jar_id.to_le_bytes()],
        bump = jar.bump,
        has_one = owner,
    )]
    pub jar: Account<'info, Jar>,
}

/// Cancels an active withdrawal request, clearing pending fields while keeping funds in `vault`.
pub fn handle_cancel_withdraw(ctx: Context<CancelWithdraw>) -> Result<()> {
    let jar = &mut ctx.accounts.jar;

    // Require an active withdrawal request to cancel.
    require!(
        jar.pending_withdraw_amount > 0,
        SlowMoneyError::NoPendingWithdraw
    );

    let cancelled_amount = jar.pending_withdraw_amount;
    let now = Clock::get()?.unix_timestamp;

    jar.pending_withdraw_amount = 0;
    jar.withdraw_requested_at = 0;

    emit!(WithdrawCancelled {
        jar: jar.key(),
        owner: jar.owner,
        cancelled_amount,
        cancelled_at: now,
    });

    Ok(())
}
