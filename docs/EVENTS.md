# Event and report reference

## Ledger input

- `currency`: one uppercase three-character currency code, for example `USD` or `IRR`. This is a report label, not a currency/precision conversion mechanism. Set an appropriate smallest unit before constructing amounts. Do not mix currencies.
- `members`: nonempty list of unique member IDs.
- `projects`: nonempty list, each with a unique `id` and `revenueShares`, `expenseShares` maps. The maps must separately total exactly 10,000 basis points (100%). Omitted members have zero weight. Fractions of a basis point are not accepted.
- `events`: ordered array; event IDs must be unique for the whole report. Replay from the beginning of a reporting scope, with all opening cash funding represented accurately; arbitrary opening balances are not yet modeled.
- All IDs are 1–80 ASCII letters, digits, dot, underscore or hyphen, starting with a letter or digit. The special holder `$pool` denotes the shared cash pool and is not a member ID.
- `amount` is a strictly positive safe integer in the chosen minor unit. All allocations are exact integers internally via BigInt. A report that would exceed safe integer output bounds fails instead of silently rounding. Only `allocateMinorUnits` accepts zero.

## Events

Each event has `id`, `projectId`, `kind`, `amount`, plus the indicated fields:

| Kind | Extra fields | Effect |
| --- | --- | --- |
| `operating-income` | `holder` | Cash received, and project revenue allocated by revenue shares. |
| `operating-expense` | `holder` | Cash paid, and project expense allocated by expense shares. Members may advance their own cash; the shared pool cannot go negative. |
| `operating-transfer` | `from`, `to` | Moves net operating custody without creating income or expense. Can represent a member funding the pool, a payout from the pool, or partner settlement. |
| `restricted-receipt` | `fundId`, `holder` | Creates or increases the restricted fund, without operating income. |
| `restricted-payment` | `fundId`, `holder` | Pays authorized restricted expenditure or returns funds to their owner; reduces that fund only. |
| `restricted-transfer` | `fundId`, `from`, `to` | Moves custody within the same restricted fund. It cannot change total restricted cash or operating income. |

Transfers cannot have the same source and destination. Each restricted fund must exist before spending or transfer. Restricted cash cannot be overdrawn by any holder, nor can one fund be implicitly spent for another fund. An operating expense is never funded automatically with restricted money.

## Report

Each project and consolidated report has `operatingRevenue`, `operatingExpense`, `operatingNet`, `operatingPoolCash`, and `restrictedBalance`. The project-level `restrictedFunds` array contains fund-specific receipts, payments, remaining balance and balances by holder; `restrictedPoolCash` reports project-level cash in the pooled restricted account. All monetary values retain input units.

For each member:

- `allocatedIncome` / `allocatedExpense`: the sums of transaction-level rounded revenue and expense shares.
- `entitlement` = allocated income − allocated expense.
- `operatingCustody`: net operating cash received or held by that member, less amounts paid or transferred out. Negative values indicate net personal advances in this reporting scope.
- `settlementDue` = entitlement − operating custody. Positive is an amount still due to the member; negative is a net obligation. The sum of member settlement positions equals unallocated operating cash held by the project pool.
- `restrictedCustody`: the remaining client funds physically held by that member, shown only for custodial reconciliation and excluded from settlement entitlement.

The example command emits deterministic JSON. No automatic money movement, accounting journal, or external database is used. Do not interpret a ledger position as a confirmed payment obligation without reconciling actual records and the governing agreement.

## Allocation policy

For each event, compute `amount * weight / 10000` exactly, initially rounding down. Distribute any remainder to the largest fractional parts; ties are broken by ascending member ID. This conserves the transaction amount and does not depend on map insertion order. Because rounding occurs transaction by transaction, splitting an event into multiple smaller events can create a different distribution of rounding units; use a consistent posting policy.
