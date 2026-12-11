use anchor_lang::prelude::*;

/// On-chain savings jar configuration and pending withdrawal state.
///
/// Display metadata (such as jar name and TRY goal) is stored off-chain on the client device;
/// only funds custody and the immutable withdrawal delay are enforced on-chain.
#[account]
#[derive(InitSpace)]
pub struct Jar {
    /// Jar owner — sole authority permitted to deposit, request, cancel, or complete withdrawals.
    /// Immutable after creation.
    pub owner: Pubkey,
    /// Accepted SPL Token or Token-2022 asset mint. Immutable after creation.
    pub mint: Pubkey,
    /// Client-chosen per-owner jar identifier used in the `Jar` PDA seed.
    pub jar_id: u64,
    /// Immutable withdrawal cooldown in seconds, fixed at creation.
    pub delay_seconds: i64,
    /// Unix timestamp when this jar was created (`Clock::unix_timestamp`).
    pub created_at: i64,
    /// Pending withdrawal amount in raw token base units (`0` when no request is active).
    pub pending_withdraw_amount: u64,
    /// Unix timestamp when the active withdrawal was requested (`0` when none is active).
    pub withdraw_requested_at: i64,
    /// Canonical PDA bump for this `Jar` account.
    pub bump: u8,
    /// Canonical PDA bump for this jar's `Vault` token account.
    pub vault_bump: u8,
}
