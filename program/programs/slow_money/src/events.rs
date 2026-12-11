use anchor_lang::prelude::*;

/// Emitted when a new savings jar and its vault PDA are created.
#[event]
pub struct JarCreated {
    pub jar: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub jar_id: u64,
    pub delay_seconds: i64,
    pub created_at: i64,
}

/// Emitted when the owner deposits tokens into the jar's vault.
#[event]
pub struct Deposited {
    pub jar: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub vault_balance: u64,
}

/// Emitted when the owner initiates a timed withdrawal request.
#[event]
pub struct WithdrawRequested {
    pub jar: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub requested_at: i64,
    pub unlock_at: i64,
}

/// Emitted when the owner cancels a pending withdrawal request.
#[event]
pub struct WithdrawCancelled {
    pub jar: Pubkey,
    pub owner: Pubkey,
    pub cancelled_amount: u64,
    pub cancelled_at: i64,
}

/// Emitted when the owner completes a withdrawal after the delay has elapsed.
#[event]
pub struct Withdrawn {
    pub jar: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub withdrawn_at: i64,
}
