use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    self, Mint, TokenAccount, TokenInterface, TransferChecked,
};

use crate::constants::{JAR_SEED, VAULT_SEED};
use crate::errors::SlowMoneyError;
use crate::events::Withdrawn;
use crate::state::Jar;

#[derive(Accounts)]
pub struct Withdraw<'info> {
    /// Jar owner — sole authority permitted to complete a withdrawal and receive funds.
    pub owner: Signer<'info>,

    /// Asset mint matching `jar.mint` and owned by `token_program`.
    #[account(
        mint::token_program = token_program,
    )]
    pub mint: InterfaceAccount<'info, Mint>,

    /// Jar state PDA verified by canonical seeds, `has_one = owner`, and `has_one = mint`.
    #[account(
        mut,
        seeds = [JAR_SEED, owner.key().as_ref(), &jar.jar_id.to_le_bytes()],
        bump = jar.bump,
        has_one = owner,
        has_one = mint,
    )]
    pub jar: Account<'info, Jar>,

    /// Program-controlled vault token account PDA holding the jar's tokens.
    #[account(
        mut,
        seeds = [VAULT_SEED, jar.key().as_ref()],
        bump = jar.vault_bump,
        token::mint = mint,
        token::authority = jar,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    /// Owner's destination token account; must belong to `owner`, match `mint`, and use `token_program`.
    #[account(
        mut,
        token::mint = mint,
        token::authority = owner,
        token::token_program = token_program,
    )]
    pub owner_token_account: InterfaceAccount<'info, TokenAccount>,

    /// SPL Token or Token-2022 program matching `mint` and `vault`.
    pub token_program: Interface<'info, TokenInterface>,
}

/// Transfers the pending withdrawal amount from `vault` to `owner_token_account`
/// once `now >= withdraw_requested_at + delay_seconds`, then clears pending state.
pub fn handle_withdraw(ctx: Context<Withdraw>) -> Result<()> {
    let jar = &ctx.accounts.jar;

    // 1. Require an active withdrawal request.
    require!(
        jar.pending_withdraw_amount > 0,
        SlowMoneyError::NoPendingWithdraw
    );

    // 2. Enforce the immutable withdrawal delay with checked timestamp arithmetic.
    let unlock_at = jar
        .withdraw_requested_at
        .checked_add(jar.delay_seconds)
        .ok_or(SlowMoneyError::Overflow)?;
    let now = Clock::get()?.unix_timestamp;
    require!(now >= unlock_at, SlowMoneyError::DelayNotElapsed);

    // 3. Re-verify vault balance before executing the transfer.
    let amount = jar.pending_withdraw_amount;
    require!(
        amount <= ctx.accounts.vault.amount,
        SlowMoneyError::InsufficientVaultBalance
    );

    // 4. Sign with the Jar PDA and transfer checked from vault to owner_token_account.
    let owner_key = jar.owner;
    let mint_key = jar.mint;
    let jar_id_bytes = jar.jar_id.to_le_bytes();
    let bump = [jar.bump];
    let signer_seeds: &[&[&[u8]]] = &[&[
        JAR_SEED,
        owner_key.as_ref(),
        &jar_id_bytes,
        &bump,
    ]];

    let cpi_accounts = TransferChecked {
        from: ctx.accounts.vault.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.owner_token_account.to_account_info(),
        authority: ctx.accounts.jar.to_account_info(),
    };
    let cpi_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_accounts,
        signer_seeds,
    );
    token_interface::transfer_checked(cpi_ctx, amount, ctx.accounts.mint.decimals)?;

    // 5. Clear pending withdrawal state after the transfer succeeds.
    let jar = &mut ctx.accounts.jar;
    let jar_key = jar.key();
    jar.pending_withdraw_amount = 0;
    jar.withdraw_requested_at = 0;

    emit!(Withdrawn {
        jar: jar_key,
        owner: owner_key,
        mint: mint_key,
        amount,
        withdrawn_at: now,
    });

    Ok(())
}
