# Phase 1 verification checklist

- [x] Review protocol, dependency metadata, RPC and facilitator
- [x] Reproducible locked build and safe defaults
- [x] Deterministic financial policy and durable records
- [x] HTTPS, egress controls and service isolation
- [x] Demo seller
- [x] Restricted buyer and independent receipt checks in offline tests
- [x] Local AI integration with pinned Qwen 2.5 0.5B
- [x] Adversarial tests, restart recovery, npm audit, OSV, Gitleaks Git scan and Trivy runtime scan
- [x] Live Base Sepolia payment and duplicate check on 2026-12-19
- [x] Clean install, [verification record](HANDOFF.md) and [operating instructions](../README.md)

## Verification since the first settlement

- [x] Configure isolated CI checks, Git history scanning and weekly Dependabot updates in `f9f7001`. Keep live credentials, wallets and tests off CI.
- [x] Exercise emergency stop, restart, reconciliation and duplicate prevention with disposable buyer and seller databases. See the [recovery record](HANDOFF.md#incident-recovery-on-2026-12-19).
- [x] Confirm hosted verification on [7290421](https://github.com/suiee8/402x/actions/runs/50483954620). Keep the paid budget at zero.
- [x] Require existing stores at runtime and check fresh provisioning in disposable memory.
- [x] Exercise 100 simultaneous requests with automatic and manual approval, real worker contention, SDK settlement failures, network interruption, audit rollback and key isolation.
- [x] Document architecture, operating procedures, threat model, incident containment and disabled migration gates. See [test evidence](TEST_RESULTS.md).
- [x] Verify expired granted and ungranted approvals, rejected terminal redirection, explicit operator decisions and expiry while reading the prompt in `5952fba`. All 285 offline tests passed locally.
- [x] Verify [hosted results for 5952fba](https://github.com/suiee8/402x/actions/runs/50488845704) and rerun the full local gate with `d245c2b`. Both relay shutdown probes and all four original services exited cleanly. The latest audit verified 20 events.
- [x] Recheck the original receipt, seller record, ledger integrity and model on the original machine. The earlier doctor connection timeout cleared on a later check.

## Remaining independent checks

- [ ] **BLOCKED** for native macOS rehearsal on this Windows host.
- [ ] **NOT RUN** for human approval of a fresh payment on a separate installation. The prompt and ledger were exercised with simulated terminals. The completed weather purchase must stay cached.
- [ ] **BLOCKED** for independent security review until a reviewer can assess the implementation, recovery and receipt verification.

Mainnet is outside the executable profile set.
