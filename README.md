# HamSaz Project Ledger

A small, dependency-free ledger engine for calculating partner settlements in construction, design, and other project-based businesses. It separates restricted client advances from operating income and keeps track of which party physically received or paid each amount.

**Status:** v0.1.0 initial release. Licensed under MIT. No production integrations or real financial records are included.

## Why it exists

In a project partnership, the person receiving payment may not be the person entitled to that revenue; a partner may also advance personal money for a shared expense. Separately, a client's advance for materials is not automatically contractor income. HamSaz makes these distinctions explicit and produces deterministic settlement positions and cash-custody reports.

## Quick start

Requires Node.js 20 or newer. No runtime dependencies and no service account or database.

```sh
npm test
npm run example
# or directly:
node bin/hamsaz-ledger.mjs examples/demo.json
```

The CLI reads a JSON file (or `-` for stdin), emits a JSON report, and exits nonzero with a validation message for invalid input. It never writes to the original input. Use npm or node directly; this repository does not publish a package to a package registry. The package has `private: true` to prevent accidental registry publication.

## JavaScript API

```js
import { buildLedgerReport, allocateMinorUnits } from './src/index.js';

const report = buildLedgerReport({
  currency: 'USD',
  members: ['design', 'build'],
  projects: [{
    id: 'project-one',
    revenueShares: { design: 6000, build: 4000 },
    expenseShares: { design: 5000, build: 5000 }
  }],
  events: [
    { id: 'income', projectId: 'project-one', kind: 'operating-income',
      amount: 100000, holder: 'design' },
    { id: 'expense', projectId: 'project-one', kind: 'operating-expense',
      amount: 20000, holder: 'build' },
    { id: 'advance', projectId: 'project-one', kind: 'restricted-receipt',
      fundId: 'materials', amount: 500000, holder: '$pool' }
  ]
});
console.log(report.members);
console.log(allocateMinorUnits(10001, { design: 6000, build: 4000 }));
```

The sample uses fictional amounts, in cents. For example, design receives $1,000.00; build pays $200.00. Operating net is $800.00. Design's entitlement is $500.00 and build's entitlement is $300.00. Because design physically received $1,000.00 and build paid $200.00 personally, design owes build $500.00. The $5,000.00 restricted client advance is reported separately and does not change operating profit or the settlement.

| Position in sample | Design | Build |
| --- | ---: | ---: |
| Income allocation | $600 | $400 |
| Expense allocation | $100 | $100 |
| Net entitlement | $500 | $300 |
| Operating cash custody (net) | $1,000 | -$200 |
| Settlement due | -$500 | +$500 |

A positive settlement due is a remaining amount to be received; a negative one is a net obligation. Cash in the shared `$pool` can pay out remaining member claims. The library produces balances; it does not initiate transfers.

## Features

- Separate revenue and cost allocation weights for each project, supporting two or more partners.
- Integer minor units and deterministic largest-remainder rounding; no floating-point amount calculations.
- Explicit cash custody by member or shared pool.
- Independently restricted client-fund buckets with no spending beyond custodian balances.
- Chronological deterministic replay, unique event IDs, strict validation, and consolidated project reports.
- Node.js CLI, typed TypeScript declarations, executable sample and tests.

## Reports and events

See [the event and report reference](docs/EVENTS.md). [راهنمای فارسی](docs/README.fa.md).

## Verification

```sh
node --test
```

Tests cover exact share allocations, deterministic tie-breaking, member advances, restricted-fund isolation, cross-project totals, validation, CLI behavior, duplicate events, and randomized allocation conservation. No live service or financial record is used in testing.

## Boundaries

- This is a cash-based internal allocation and custody engine, not statutory accounting, a bank integration, tax software, a payment system, a complete general ledger, or financial advice.
- The user must ensure all events represent real, authorized transactions, use exactly one currency per report, and specify amounts as integer minor units. Exchange rates, taxes, bank reconciliation, invoicing, refunds/corrections beyond the defined cash events, and legally required records are out of scope.
- Operating transfers from a member can model a personal advance; the operating pool cannot be overdrawn. Restricted cash can only be moved or spent by the holder with available funds in that specific bucket. The engine is not an immutable persistence layer; store and order the original events securely in your own system.
- This project contains only synthetic examples and no private product source, credentials, personal details, production configuration, or customer data. It requires review before real-world use.

## Project status and contribution

This is the initial release of an independent general-purpose utility. See [CONTRIBUTING.md](CONTRIBUTING.md). No public adoption, user count, download count, external contributions or production usage is claimed.
