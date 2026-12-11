use anchor_lang::prelude::*;
use anchor_spl::token_interface::{Mint, TokenAccount, TokenInterface};

use crate::constants::{JAR_SEED, MAX_DELAY_SECONDS, MIN_DELAY_SECONDS, VAULT_SEED};
use crate::errors::SlowMoneyError;
use crate::events::JarCreated;
use crate::state::Jar;

#[derive(Accounts)]
#[instruction(jar_id: u64)]
pub struct CreateJar<'info> {
    /// Jar owner and rent payer for the `Jar` and `Vault` accounts.
    #[account(mut)]
    pub owner: Signer<'info>,

    /// Accepted SPL Token or Token-2022 mint; must be owned by `token_program`.
    #[account(
        mint::token_program = token_program,
    )]
    pub mint: InterfaceAccount<'info, Mint>,

    /// Savings jar state PDA storing immutable owner, mint, and withdrawal delay.
    #[account(
        init,
        payer = owner,
        space = 8 + Jar::INIT_SPACE,
        seeds = [JAR_SEED, owner.key().as_ref(), &jar_id.to_le_bytes()],
        bump,
    )]
    pub jar: Account<'info, Jar>,

    /// Program-controlled token vault PDA owned by `jar`, initialized under `token_program`.
    #[account(
        init,
        payer = owner,
        seeds = [VAULT_SEED, jar.key().as_ref()],
        bump,
        token::mint = mint,
        token::authority = jar,
        token::token_program = token_program,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    /// SPL Token or Token-2022 program matching `mint`.
    pub token_program: Interface<'info, TokenInterface>,

    pub system_program: Program<'info, System>,
}

/// Initializes a `Jar` PDA and its `Vault` token account PDA, locking `delay_seconds` immutably.
pub fn handle_create_jar(ctx: Context<CreateJar>, jar_id: u64, delay_seconds: i64) -> Result<()> {
    // Enforce lower bound (60s devnet / 24h mainnet) so jars always have a real cooldown.
    require!(
        delay_seconds >= MIN_DELAY_SECONDS,
        SlowMoneyError::DelayTooShort
    );
    // Enforce upper bound (365 days) to prevent accidentally locking funds permanently.
    require!(
        delay_seconds <= MAX_DELAY_SECONDS,
        SlowMoneyError::DelayTooLong
    );

    let now = Clock::get()?.unix_timestamp;
    let jar = &mut ctx.accounts.jar;

    jar.owner = ctx.accounts.owner.key();
    jar.mint = ctx.accounts.mint.key();
    jar.jar_id = jar_id;
    jar.delay_seconds = delay_seconds;
    jar.created_at = now;
    jar.pending_withdraw_amount = 0;
    jar.withdraw_requested_at = 0;
    jar.bump = ctx.bumps.jar;
    jar.vault_bump = ctx.bumps.vault;

    emit!(JarCreated {
        jar: jar.key(),
        owner: jar.owner,
        mint: jar.mint,
        vault: ctx.accounts.vault.key(),
        jar_id,
        delay_seconds,
        created_at: now,
    });

    Ok(())
}
