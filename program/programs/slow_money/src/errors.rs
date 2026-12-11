use anchor_lang::prelude::*;

#[error_code]
pub enum SlowMoneyError {
    #[msg("Withdrawal delay is shorter than the allowed minimum")]
    DelayTooShort,
    #[msg("Withdrawal delay exceeds the allowed maximum (365 days)")]
    DelayTooLong,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("A withdrawal request is already pending for this jar")]
    WithdrawAlreadyPending,
    #[msg("No pending withdrawal request exists for this jar")]
    NoPendingWithdraw,
    #[msg("Withdrawal delay has not elapsed yet")]
    DelayNotElapsed,
    #[msg("Requested withdrawal amount exceeds vault balance")]
    InsufficientVaultBalance,
    #[msg("Arithmetic overflow")]
    Overflow,
}
