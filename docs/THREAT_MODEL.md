# Phase 1 threat model

Assets include the signing key, unspent budget, authorization capability, validated delivery, accounting history and the operator's intent. Treat the model, HTTP input, DNS answers, facilitator output and cached content as untrusted. The host and Docker administrator control the isolation boundary. The public Base RPC is the sole live chain witness.

## Controls and verification

Paths below are relative to `tests/` unless stated otherwise. The checks use ephemeral identities. See [the test record](TEST_RESULTS.md) for execution scope.

| Threat                                                                  | Defense                                                                                             | Evidence                                                                                     |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Key theft, planner privilege escalation                                 | Separate vault, owner and file-mode checks, no key mount for planner or inspector                   | `unit/roles`, `scripts/isolation.mjs`                                                        |
| Malicious seller, swapped recipient or token, excessive or lower price  | Exact offer and registered endpoint, one allowed option, strict extension and typed-data schemas    | `adversarial/challenge` checks zero signing and submission                                   |
| Incorrect chain, mainnet activation or modified policy                  | Strict testnet profile, on-chain preflight, pinned identities, hard caps and approval digest        | `unit/policy`, `integration/operator`, `unit/ledger`                                         |
| Ambiguous amounts, overflow or invalid checksums                        | Canonical decimal strings, bigint and validated EVM addresses                                       | `unit/policy`                                                                                |
| Prompt injection, unknown tools or recursive requests                   | Strict intent grammar and plan, bounded calls, summary restricted to four facts                     | `adversarial/injection`, `unit/ollama`                                                       |
| Duplicate, replay or parallel overspending                              | Stable identity, seller nonce and purchase uniqueness, immediate SQL transactions                   | `integration/purchase`, `concurrency/controls`, `scripts/check-workers.mjs`                  |
| Timeout, repeated 402, signing crash or restart                         | Persist before external effects, retain exposure, disallow re-signing                               | `recovery/boundaries`, `recovery/restart`                                                    |
| False settlement, compromised facilitator, zero hash, invalid delivery  | Independent transfer and nonce checks, later canonical head, separate delivery outcome              | `adversarial/receipts`, `integration/seller-failure`, `recovery/incident`                    |
| SSRF, metadata and DNS rebinding                                        | Exact URL, reject mixed answers, connect to a validated numeric address                             | `adversarial/network`, `adversarial/transport`, relay source review and live isolation probe |
| Redirects, forged trust, excessive bodies and partial responses         | Fixed HTTPS sockets, authenticated TLS, strict headers, streaming limits, deadlines                 | `adversarial/transport`, `integration/relay`                                                 |
| Faulty SDK middleware                                                   | Reject unsigned fallthrough, sanitize faults before and after headers                               | `adversarial/middleware`                                                                     |
| Malicious dependency and secret leakage                                 | Pinned packages and images, disabled install scripts, allowlisted logging and scans                 | `scripts/check-lock.mjs`, registry signatures, Gitleaks, OSV, Trivy and canary checks        |
| Reused approval, kill-switch bypass or clock rollback                   | Consume bound approval once, recheck at signing and submission, persist halt and last observed time | `unit/ledger`, `concurrency/controls`, `recovery/incident`                                   |
| Stale task continuation, redirected confirmation or late operator input | Filter expired grants, require a terminal and recheck expiry on write                               | `unit/ledger`, `integration/confirmation`                                                    |
| Missing or altered accounting records                                   | External volumes, startup checks, audit hash chain, payment event order and receipt binding         | `integration/operator` and disposable initialization check                                   |

## Additional verification

The [CLI tests](../tests/integration/cli.test.ts) replace Docker with controlled responses and check that cached purchases and the duplicate demonstration cannot invoke the signing role. The [operator tests](../tests/integration/operator.test.ts) cover missing cache, grant expiry during preload, late proof, modified accounting rows and legacy audit compatibility. The [transport tests](../tests/adversarial/transport.test.ts) reject conflicting trailers, empty payment headers and unsupported transfer encodings. The [worker exercise](../scripts/check-workers.mjs) runs separate contention checks for matching and distinct synthetic purchase IDs.

## Residual exposure

The latest regression checks include `adversarial/relay` for a changed peer and a rebound DNS answer, `integration/seller-failure` for conflicting facilitator success responses, `integration/operator` for read-only inspection and `unit/ledger` for attempts spanning approval. `scripts/check-dev-key.mjs` checks the one-time provisioning handoff without persistent wallet access.

A compromised host can read keys and replace history. A compromised relay may deny service. A dishonest RPC may present a consistent false view. An issued signature may still settle while halted. L2 inclusion can be reorganized. Settlement cannot guarantee delivery. The immutable demo supports one resource and one buyer per ledger. Tests of other resource identities use synthetic policies. Independent review, stronger chain trust and production incident rehearsals are prerequisites for any future financial activation.
