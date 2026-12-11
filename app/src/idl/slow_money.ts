/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/slow_money.json`.
 */
export type SlowMoney = {
  address: '2HZfNNH89pwjMVX1c1UZe3mJW8YSvQDQFeptk77Sy9pu'
  metadata: {
    name: 'slowMoney'
    version: '0.1.0'
    spec: '0.1.0'
    description: 'Slow Money on-chain savings jar vault with non-shortenable withdrawal delay'
  }
  instructions: [
    {
      name: 'cancelWithdraw'
      docs: ['Cancels an active withdrawal request, resetting pending fields to 0. Funds stay in `vault`.']
      discriminator: [112, 53, 226, 58, 158, 30, 37, 168]
      accounts: [
        {
          name: 'owner'
          docs: ['Jar owner — sole authority permitted to cancel an active withdrawal request.']
          signer: true
          relations: ['jar']
        },
        {
          name: 'jar'
          docs: ['Jar state PDA verified by canonical seeds and `has_one = owner`.']
          writable: true
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [106, 97, 114]
              },
              {
                kind: 'account'
                path: 'owner'
              },
              {
                kind: 'account'
                path: 'jar.jar_id'
                account: 'jar'
              },
            ]
          }
        },
      ]
      args: []
    },
    {
      name: 'createJar'
      docs: [
        'Creates a `Jar` PDA and its program-owned `Vault` token account, fixing `delay_seconds`.',
        '',
        'Invariant: `delay_seconds`, `owner`, and `mint` are immutable after creation — there is no',
        'instruction or state path that can shorten or modify them.',
      ]
      discriminator: [79, 12, 25, 249, 245, 177, 203, 232]
      accounts: [
        {
          name: 'owner'
          docs: ['Jar owner and rent payer for the `Jar` and `Vault` accounts.']
          writable: true
          signer: true
        },
        {
          name: 'mint'
          docs: ['Accepted SPL Token or Token-2022 mint; must be owned by `token_program`.']
        },
        {
          name: 'jar'
          docs: ['Savings jar state PDA storing immutable owner, mint, and withdrawal delay.']
          writable: true
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [106, 97, 114]
              },
              {
                kind: 'account'
                path: 'owner'
              },
              {
                kind: 'arg'
                path: 'jarId'
              },
            ]
          }
        },
        {
          name: 'vault'
          docs: ['Program-controlled token vault PDA owned by `jar`, initialized under `token_program`.']
          writable: true
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [118, 97, 117, 108, 116]
              },
              {
                kind: 'account'
                path: 'jar'
              },
            ]
          }
        },
        {
          name: 'tokenProgram'
          docs: ['SPL Token or Token-2022 program matching `mint`.']
        },
        {
          name: 'systemProgram'
          address: '11111111111111111111111111111111'
        },
      ]
      args: [
        {
          name: 'jarId'
          type: 'u64'
        },
        {
          name: 'delaySeconds'
          type: 'i64'
        },
      ]
    },
    {
      name: 'deposit'
      docs: [
        'Deposits raw token base units (`u64`) from `owner_token_account` into `vault`',
        'via `anchor_spl::token_interface::transfer_checked` (supports SPL Token and Token-2022).',
      ]
      discriminator: [242, 35, 198, 137, 82, 225, 242, 182]
      accounts: [
        {
          name: 'owner'
          docs: ['Jar owner — only the owner may deposit into their jar.']
          signer: true
          relations: ['jar']
        },
        {
          name: 'mint'
          docs: ['Asset mint matching `jar.mint` and owned by `token_program`.']
          relations: ['jar']
        },
        {
          name: 'jar'
          docs: [
            'Jar state PDA verified by canonical seeds, `has_one = owner`, and `has_one = mint`.',
            'Intentionally read-only: deposits never mutate jar parameters or pending withdrawal state.',
          ]
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [106, 97, 114]
              },
              {
                kind: 'account'
                path: 'owner'
              },
              {
                kind: 'account'
                path: 'jar.jar_id'
                account: 'jar'
              },
            ]
          }
        },
        {
          name: 'ownerTokenAccount'
          docs: ["Owner's source token account; must belong to `owner`, match `mint`, and use `token_program`."]
          writable: true
        },
        {
          name: 'vault'
          docs: ["Jar's vault token account PDA verified by canonical seeds, mint, authority, and token program."]
          writable: true
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [118, 97, 117, 108, 116]
              },
              {
                kind: 'account'
                path: 'jar'
              },
            ]
          }
        },
        {
          name: 'tokenProgram'
          docs: ['SPL Token or Token-2022 program matching `mint` and `vault`.']
        },
      ]
      args: [
        {
          name: 'amount'
          type: 'u64'
        },
      ]
    },
    {
      name: 'requestWithdraw'
      docs: ['Starts a withdrawal countdown for `amount` by recording `Clock::get()?.unix_timestamp`.']
      discriminator: [137, 95, 187, 96, 250, 138, 31, 182]
      accounts: [
        {
          name: 'owner'
          docs: ['Jar owner — sole authority permitted to initiate a withdrawal countdown.']
          signer: true
          relations: ['jar']
        },
        {
          name: 'jar'
          docs: ['Jar state PDA verified by canonical seeds and `has_one = owner`.']
          writable: true
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [106, 97, 114]
              },
              {
                kind: 'account'
                path: 'owner'
              },
              {
                kind: 'account'
                path: 'jar.jar_id'
                account: 'jar'
              },
            ]
          }
        },
        {
          name: 'vault'
          docs: ["Jar's vault token account PDA verified against `jar` to check available balance."]
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [118, 97, 117, 108, 116]
              },
              {
                kind: 'account'
                path: 'jar'
              },
            ]
          }
        },
      ]
      args: [
        {
          name: 'amount'
          type: 'u64'
        },
      ]
    },
    {
      name: 'withdraw'
      docs: [
        'Transfers the pending withdrawal amount from `vault` to `owner_token_account`',
        'once `now >= withdraw_requested_at + delay_seconds`, then clears pending state.',
      ]
      discriminator: [183, 18, 70, 156, 148, 109, 161, 34]
      accounts: [
        {
          name: 'owner'
          docs: ['Jar owner — sole authority permitted to complete a withdrawal and receive funds.']
          signer: true
          relations: ['jar']
        },
        {
          name: 'mint'
          docs: ['Asset mint matching `jar.mint` and owned by `token_program`.']
          relations: ['jar']
        },
        {
          name: 'jar'
          docs: ['Jar state PDA verified by canonical seeds, `has_one = owner`, and `has_one = mint`.']
          writable: true
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [106, 97, 114]
              },
              {
                kind: 'account'
                path: 'owner'
              },
              {
                kind: 'account'
                path: 'jar.jar_id'
                account: 'jar'
              },
            ]
          }
        },
        {
          name: 'vault'
          docs: ["Program-controlled vault token account PDA holding the jar's tokens."]
          writable: true
          pda: {
            seeds: [
              {
                kind: 'const'
                value: [118, 97, 117, 108, 116]
              },
              {
                kind: 'account'
                path: 'jar'
              },
            ]
          }
        },
        {
          name: 'ownerTokenAccount'
          docs: ["Owner's destination token account; must belong to `owner`, match `mint`, and use `token_program`."]
          writable: true
        },
        {
          name: 'tokenProgram'
          docs: ['SPL Token or Token-2022 program matching `mint` and `vault`.']
        },
      ]
      args: []
    },
  ]
  accounts: [
    {
      name: 'jar'
      discriminator: [197, 50, 234, 142, 247, 216, 114, 137]
    },
  ]
  events: [
    {
      name: 'deposited'
      discriminator: [111, 141, 26, 45, 161, 35, 100, 57]
    },
    {
      name: 'jarCreated'
      discriminator: [159, 19, 252, 211, 137, 117, 31, 215]
    },
    {
      name: 'withdrawCancelled'
      discriminator: [162, 153, 181, 47, 154, 132, 183, 117]
    },
    {
      name: 'withdrawRequested'
      discriminator: [114, 16, 240, 206, 93, 128, 151, 39]
    },
    {
      name: 'withdrawn'
      discriminator: [20, 89, 223, 198, 194, 124, 219, 13]
    },
  ]
  errors: [
    {
      code: 6000
      name: 'delayTooShort'
      msg: 'Withdrawal delay is shorter than the allowed minimum'
    },
    {
      code: 6001
      name: 'delayTooLong'
      msg: 'Withdrawal delay exceeds the allowed maximum (365 days)'
    },
    {
      code: 6002
      name: 'zeroAmount'
      msg: 'Amount must be greater than zero'
    },
    {
      code: 6003
      name: 'withdrawAlreadyPending'
      msg: 'A withdrawal request is already pending for this jar'
    },
    {
      code: 6004
      name: 'noPendingWithdraw'
      msg: 'No pending withdrawal request exists for this jar'
    },
    {
      code: 6005
      name: 'delayNotElapsed'
      msg: 'Withdrawal delay has not elapsed yet'
    },
    {
      code: 6006
      name: 'insufficientVaultBalance'
      msg: 'Requested withdrawal amount exceeds vault balance'
    },
    {
      code: 6007
      name: 'overflow'
      msg: 'Arithmetic overflow'
    },
  ]
  types: [
    {
      name: 'deposited'
      docs: ["Emitted when the owner deposits tokens into the jar's vault."]
      type: {
        kind: 'struct'
        fields: [
          {
            name: 'jar'
            type: 'pubkey'
          },
          {
            name: 'owner'
            type: 'pubkey'
          },
          {
            name: 'mint'
            type: 'pubkey'
          },
          {
            name: 'amount'
            type: 'u64'
          },
          {
            name: 'vaultBalance'
            type: 'u64'
          },
        ]
      }
    },
    {
      name: 'jar'
      docs: [
        'On-chain savings jar configuration and pending withdrawal state.',
        '',
        'Display metadata (such as jar name and TRY goal) is stored off-chain on the client device;',
        'only funds custody and the immutable withdrawal delay are enforced on-chain.',
      ]
      type: {
        kind: 'struct'
        fields: [
          {
            name: 'owner'
            docs: [
              'Jar owner — sole authority permitted to deposit, request, cancel, or complete withdrawals.',
              'Immutable after creation.',
            ]
            type: 'pubkey'
          },
          {
            name: 'mint'
            docs: ['Accepted SPL Token or Token-2022 asset mint. Immutable after creation.']
            type: 'pubkey'
          },
          {
            name: 'jarId'
            docs: ['Client-chosen per-owner jar identifier used in the `Jar` PDA seed.']
            type: 'u64'
          },
          {
            name: 'delaySeconds'
            docs: ['Immutable withdrawal cooldown in seconds, fixed at creation.']
            type: 'i64'
          },
          {
            name: 'createdAt'
            docs: ['Unix timestamp when this jar was created (`Clock::unix_timestamp`).']
            type: 'i64'
          },
          {
            name: 'pendingWithdrawAmount'
            docs: ['Pending withdrawal amount in raw token base units (`0` when no request is active).']
            type: 'u64'
          },
          {
            name: 'withdrawRequestedAt'
            docs: ['Unix timestamp when the active withdrawal was requested (`0` when none is active).']
            type: 'i64'
          },
          {
            name: 'bump'
            docs: ['Canonical PDA bump for this `Jar` account.']
            type: 'u8'
          },
          {
            name: 'vaultBump'
            docs: ["Canonical PDA bump for this jar's `Vault` token account."]
            type: 'u8'
          },
        ]
      }
    },
    {
      name: 'jarCreated'
      docs: ['Emitted when a new savings jar and its vault PDA are created.']
      type: {
        kind: 'struct'
        fields: [
          {
            name: 'jar'
            type: 'pubkey'
          },
          {
            name: 'owner'
            type: 'pubkey'
          },
          {
            name: 'mint'
            type: 'pubkey'
          },
          {
            name: 'vault'
            type: 'pubkey'
          },
          {
            name: 'jarId'
            type: 'u64'
          },
          {
            name: 'delaySeconds'
            type: 'i64'
          },
          {
            name: 'createdAt'
            type: 'i64'
          },
        ]
      }
    },
    {
      name: 'withdrawCancelled'
      docs: ['Emitted when the owner cancels a pending withdrawal request.']
      type: {
        kind: 'struct'
        fields: [
          {
            name: 'jar'
            type: 'pubkey'
          },
          {
            name: 'owner'
            type: 'pubkey'
          },
          {
            name: 'cancelledAmount'
            type: 'u64'
          },
          {
            name: 'cancelledAt'
            type: 'i64'
          },
        ]
      }
    },
    {
      name: 'withdrawRequested'
      docs: ['Emitted when the owner initiates a timed withdrawal request.']
      type: {
        kind: 'struct'
        fields: [
          {
            name: 'jar'
            type: 'pubkey'
          },
          {
            name: 'owner'
            type: 'pubkey'
          },
          {
            name: 'amount'
            type: 'u64'
          },
          {
            name: 'requestedAt'
            type: 'i64'
          },
          {
            name: 'unlockAt'
            type: 'i64'
          },
        ]
      }
    },
    {
      name: 'withdrawn'
      docs: ['Emitted when the owner completes a withdrawal after the delay has elapsed.']
      type: {
        kind: 'struct'
        fields: [
          {
            name: 'jar'
            type: 'pubkey'
          },
          {
            name: 'owner'
            type: 'pubkey'
          },
          {
            name: 'mint'
            type: 'pubkey'
          },
          {
            name: 'amount'
            type: 'u64'
          },
          {
            name: 'withdrawnAt'
            type: 'i64'
          },
        ]
      }
    },
  ]
}
