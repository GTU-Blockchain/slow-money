/// PDA seed prefix for `Jar` state accounts.
pub const JAR_SEED: &[u8] = b"jar";

/// PDA seed prefix for `Vault` token accounts.
pub const VAULT_SEED: &[u8] = b"vault";

/// Minimum allowed withdrawal delay in seconds.
/// - Devnet / default build: 60 seconds (enables minute-scale demo mode on devnet).
/// - Mainnet build (`--features mainnet`): 86,400 seconds (24 hours).
#[cfg(not(feature = "mainnet"))]
pub const MIN_DELAY_SECONDS: i64 = 60;

#[cfg(feature = "mainnet")]
pub const MIN_DELAY_SECONDS: i64 = 86_400;

/// Maximum allowed withdrawal delay in seconds (365 days).
pub const MAX_DELAY_SECONDS: i64 = 365 * 24 * 60 * 60;
