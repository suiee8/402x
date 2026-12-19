# 402x Phase 1 handoff

## Live test completed on 2026-12-19

The original machine completed the x402 v2 exact purchase of weather-demo-v1 on Base Sepolia, eip155:84532. **Do not pay again.** The local configuration is back in dry-run mode, with live tests, mainnet and external LLMs disabled. No credentials or runtime state are in this repository.

[View the public Base Sepolia receipt](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9)

| Evidence          | Observed result                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| Transaction       | 0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9                                         |
| Block             | 73782995 at 2026-12-19 11:07:47 UTC, successful                                                            |
| Token and method  | Base Sepolia USDC, 0x036CbD53842c5426634e7929541eC2318f3dCF7e, EIP-3009                                    |
| Price             | 1,000 atomic units, equal to 0.001 test USDC                                                               |
| Buyer and seller  | 20 to 19.999 and 0 to 0.001 test USDC respectively                                                         |
| Buyer audit       | One SIGNED, one SUBMITTING and one SETTLED, 16 events at the first post-test audit                         |
| Seller journal    | One SETTLED row with the same transaction and amount                                                       |
| Repeat            | CACHE_HIT with the same transaction, zero further spend                                                    |
| Ledger            | COMPLETED, no unresolved authorization, no pending approval, 99,000 atomic units remaining on that UTC day |
| Delivered example | Mumbai, 29 °C, 72% humidity, partly cloudy                                                                 |

The receipt check matched the token contract, buyer, recipient, amount, authorization nonce, successful transaction, canonical block and consumed nonce. A separate read at block 73783279 returned 285 confirmations and the final balances. The public Base RPC is a trust dependency. No real funds were used.

## Safely resume on the original machine

1. Use the latest main branch of [suiee8/402x](https://github.com/suiee8/402x) and the same Docker engine. The ignored .env, x402-phase1 vault, offline receiver, trust material, models, buyer ledger and seller journal stay local. Never remove or reset those volumes. A different seat or clone does not restore them.
2. Follow [the README](../README.md) with Node 26.15.1 and npm 11.21.3. Check the named volumes, build and run npm run config:validate, npm run payments:status and npm run audit:verify. Expect dry-run, mainnet false and the completed transaction above. Stop on missing or inconsistent state.
3. With the original volumes, npm run sandbox:up starts the services. Run npm run sandbox:test, npm run doctor and npm run payments:verify. The latter uses the keyless inspector. Run npm run buyer:dry-run for a cached report. Cache reads append audit events. The daily budget resets at UTC midnight while the purchase remains complete.
4. No new faucet funding, approval, signing or live opt-in is needed. If an unexpected unresolved authorization appears, stop spending and follow the incident procedure in the README. Do not retry payment.

## What passed

- Clean npm ci with lifecycle scripts disabled, lockfile integrity checks, type checking, build, lint and 225 offline tests across ten files. These include simulated HTTPS settlement, replay and injection attempts, caps, kill switch, malformed receipts, unsafe DNS answers, concurrent reservations and crash recovery.
- Model setup verified both pinned manifests and layers. The 1.5B model timed out on this host. Local .env selects qwen2.5:0.5b explicitly. Preloading happens before the task deadline. The read-only model store requires manifests-v2 to exist and Ollama pruning to be disabled.
- Live sandbox isolation probes, wallet and recipient identity, public facilitator support, unsigned HTTPS 402, exact-price dry run and local summarization passed before signing. The live test used one process-scoped opt-in. Post-test inspection confirmed dry-run and mainnet false.
- npm audit returned zero vulnerabilities, 246 registry signatures and 92 attestations verified. OSV reported no issues. Gitleaks Git history and staged scans passed. Trivy reported no high or critical findings in the application runtime image. A local CycloneDX report was generated in the ignored artifacts directory.

## Offline automation milestone

The Phase 1 workflow scans Git history before building a dedicated test image. The install stage uses public dependencies and verifies npm signatures. Tests run with no external network, host mounts, secrets or original ledger. Dependabot checks npm, Actions, Dockerfiles and Compose weekly.

GitHub blocked the [first hosted run for f9f7001](https://github.com/suiee8/402x/actions/runs/50480984701) before any step started because of account billing or spending limits. Leave the paid budget at zero. The later [hosted run for 7290421](https://github.com/suiee8/402x/actions/runs/50483954620) passed all steps. The [local CI commands](../README.md#security-automation) run the same isolated test image.

## Incident recovery on 2026-12-19

Resumed from a clean `main` at `f9f7001`. A seller-supplied transaction hash could prevent recovery indefinitely when it pointed to an unrelated authorization. The keyless reconciler now looks up the original nonce if the hint fails. It checks any distinct candidate against the same receipt, canonical block and consumed nonce requirements. A lookup alone cannot mark a payment settled.

### Simulated tests

- `npm run test:recovery` passed eight tests. The [incident tests](../tests/recovery/incident.test.ts) used temporary buyer and seller databases, local HTTPS and a simulated facilitator and RPC. They covered a lost response, an incorrect transaction hash and a rejected hash returned with different capitalization.
- The halt persisted across restart. Without complete proof, the reservation remained locked and cancellation and resume were blocked. Verified settlement without a valid delivery produced `PAID_DELIVERY_FAILED`. Repeated reconciliation and a new request caused no second payment.
- The locked install used Node 26.15.1, npm 11.21.3 and `npm ci --ignore-scripts`. Windows and the isolated Linux container passed type checking, lint, formatting, build and all 228 tests in 11 files. The container generated a 271-component CycloneDX report. Vitest stores its temporary token on tmpfs and recreates a report subdirectory inside the coverage mount. The container root stays read-only.
- The rebuilt runtime passed the offline Trivy scan for high and critical vulnerabilities using the cached database.

### Read-only live checks and cached dry run

The original buyer ledger and seller journal on `desktop-linux` matched the receipt above, including payer, nonce and amount. Isolation probes and `npm run doctor` passed. The doctor reported 19.999 test USDC at Base Sepolia block 73791074.

The keyless inspector confirmed the same transaction before and after `npm run buyer:dry-run`, with one signature, one submission and one settlement. The repeat returned `CACHE_HIT` with zero charge. The verified audit count rose from 17 to 18. The rebuilt inspector confirmed the receipt again. The purchase remained `COMPLETED` with no unresolved authorization or pending approval. The four existing services were stopped again, retaining all volumes.

### Live settlement

No new authorization, submission or settlement occurred during this follow-up. The original purchase remains the only live payment. Dry-run remains selected with mainnet, external LLMs and live tests disabled.

## Original prompt comparison

### Phase 1 follow-up on 2026-12-19

- Milestones 0–3 cover dependency review, strict configuration, spending policy, existing-volume enforcement, network restrictions and audit integrity. Shell overrides can narrow local caps. Setup provisions empty stores in a separate keyless role. Runtime startup refuses missing databases.
- Milestones 4–6 cover the protected seller, deterministic buyer and isolated Ollama workflow. The inspector checks the event order and matching transaction. A dry-run RPC handshake timeout permits one reconnect. Signed HTTP requests still have one attempt.
- Milestone 7 passed 279 offline tests across 19 files and a four-worker reservation race. Coverage reached 95.63% lines and 98.24% branches. See [test results](TEST_RESULTS.md) and [threat model](THREAT_MODEL.md).
- Milestone 8 remains the single verified live test above. The current read-only inspection confirmed that same receipt. The latest doctor attempt encountered an intermittent connection timeout. Inspect status before any further diagnostics.
- Milestone 9 includes [setup](TESTNET_SETUP.md), [architecture](ARCHITECTURE.md), [security](SECURITY.md), [incident procedures](INCIDENT_RESPONSE.md) and [disabled migration gates](MAINNET_CHECKLIST.md).

The original host retains all state. Use dry-run only for the completed report. Native macOS rehearsal and independent security review are outstanding. The operator must separately authorize future financial activity. Mainnet stays disabled.

The final cached dry run returned CACHE_HIT with the original receipt and zero charge. Audit integrity passed at 19 events, with no unresolved payment or pending approval. Services were stopped with volumes preserved. Trivy reported zero high or critical findings using its cached database. [Hosted verification for d59e3f2](https://github.com/suiee8/402x/actions/runs/50487257452) was in progress at handoff.
