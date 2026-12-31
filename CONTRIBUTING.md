# Contributing

HamSaz Project Ledger is a small, dependency-free project for internal cash custody and partner settlement. Small, focused contributions are welcome.

- Discuss a proposed accounting-model change in an issue before implementation. Explain the cash-flow example using invented data.
- Never submit actual transaction details, client identifiers, access tokens, private snapshots or production configuration in issues or pull requests.
- Run `npm test` with Node.js 20 or newer. Add regression tests for changed behavior, including rounding and restricted-fund isolation when applicable.
- Keep amounts in integer minor units and do not add currency conversions without a clear design.
- Document changes in the event reference and preserve validation errors and financial invariants.

This project is an internal allocation tool, not legal/statutory accounting or payment software. Contributions are made under the repository MIT license.
