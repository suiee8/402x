# Can a language model safely request a paid weather report?

A model can misread an instruction. A seller can change a quote. A network can drop the response after the money moved. The project makes the financial decision independently of all three.

## Scope and design

402x buys one immutable demonstration report for 1,000 atomic units of Base Sepolia test USDC. A local Qwen planner can select the report. A deterministic buyer checks the exact task, registered endpoint, chain, token, recipient and amount. A transaction in SQLite claims the budget. The payment service signs once and compares the encoded offer and authorization with the approved data immediately before sending. The seller journals admission. The inspector checks the receipt, matching transfer and authorization events, and nonce use.

The [five decisions](adr/01-capabilities.md) describe the trade-offs. The system assumes a trusted host and retains a dependency on public test infrastructure. Neither a confident model nor a success header carries settlement authority.

## The hardest failure

A timeout can hide a successful transfer. Retrying might pay twice. Releasing the reservation could make that money available to another task. The ledger keeps ambiguous exposure across restarts and blocks further purchases. Inspection can look for evidence without changing accounting. Explicit reconciliation can record verified settlement. If the authorization expired unused, an authenticated operator may instead use the [guarded release procedure](RELEASE_RECOVERY.md). Both RPC providers must agree before a release can restore available budget. This procedure remains blocked on the original installation. A confirmed payment with missing data stays charged and is recorded as failed delivery.

A partial response uncovered another boundary. The network layer now marks an interrupted body as truncated and stops. A separate seller counts requests before the client sees a response. Signed fault cases must preserve exposure and still show one submission after another attempted purchase.

## Evidence and lessons

- [One historical transfer](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) settled on 2026-12-19, block 73782995. A cached repeat added zero test USDC. This predates the encrypted-wallet candidate.
- [Two local models](INJECTION_EVAL.md) frequently proposed purchases when presented directly with hostile input. The real task grammar blocked every unauthorized case. Deterministic authority checks carry the security burden.
- [Failure drills](INCIDENT_RESPONSE.md) and 18 hard-kill points tested recovery with synthetic data. The separate seller exercised 13 cases. The [test record](TEST_RESULTS.md) distinguishes the measurements from live network evidence.
- A clean scanner result cannot resolve conflicting upstream patch histories. [Residual risks](RESIDUAL_RISKS.md) include the original wallet format, host trust, provider behavior and missing independent review. Mainnet remains DISABLED.
