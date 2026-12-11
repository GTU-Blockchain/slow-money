use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    self, Mint, TokenAccount, TokenInterface, TransferChecked,
};

use crate::constants::{JAR_SEED, VAULT_SEED};
use crate::errors::SlowMoneyError;
use crate::events::Deposited;
use crate::state::Jar;

#[derive(Accounts)]
pub struct Deposit<'info> {
    /// Jar owner — only the owner may deposit into their jar.
    pub owner: Signer<'info>,

    /// Asset mint matching `jar.mint` and owned by `token_program`.
    #[account(
        mint::token_program = token_program,
    )]
    pub mint: InterfaceAccount<'info, Mint>,

    /// Jar state PDA verified by canonical seeds, `has_one = owner`, and `has_one = mint`.
    /// Intentionally read-only: deposits never mutate jar parameters or pending withdrawal state.
    #[account(
        seeds = [JAR_SEED, owner.key().as_ref(), &jar.jar_id.to_le_bytes()],
        bump = jar.bump,
        has_one = owner,
        has_one = mint,
    )]
    pub jar: Account<'info, Jar>,

    /// Owner's source token account; must belong to `owner`, match `mint`, and use `token_program`.
    #[account(
        mut,
        token::mint = mint,
        token::authority = owner,
        token::token_program = token_program,
    )]
    pub owner_token_account: InterfaceAccount<'info, TokenAccount>,

    /// Jar's vault token account PDA verified by canonical seeds, mint, authority, and token program.
    #[account(
        mut,
        seeds = [VAULT_SEED, jar.key().as_ref()],
        bump = jar.vault_bump,
        token::mint = mint,
        token::authority = jar,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    /// SPL Token or Token-2022 program matching `mint` and `vault`.
    pub token_program: Interface<'info, TokenInterface>,
}

/// Deposits raw token base units (`u64`) from `owner_token_account` into `vault`
/// via `transfer_checked`. Permitted even while a withdrawal request is pending.
pub fn handle_deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    // Reject zero-value deposits.
    require!(amount > 0, SlowMoneyError::ZeroAmount);

    let cpi_accounts = TransferChecked {
        from: ctx.accounts.owner_token_account.to_account_info(),
        mint: ctx.accounts.mint.to_account_info(),
        to: ctx.accounts.vault.to_account_info(),
        authority: ctx.accounts.owner.to_account_info(),
    };
    let cpi_ctx = CpiContext::new(ctx.accounts.token_program.to_account_info(), cpi_accounts);
    token_interface::transfer_checked(cpi_ctx, amount, ctx.accounts.mint.decimals)?;

    // Reload vault to observe the exact post-transfer balance (including any Token-2022 fees).
    ctx.accounts.vault.reload()?;

    emit!(Deposited {
        jar: ctx.accounts.jar.key(),
        owner: ctx.accounts.owner.key(),
        mint: ctx.accounts.mint.key(),
        amount,
        vault_balance: ctx.accounts.vault.amount,
    });

    Ok(())
}
