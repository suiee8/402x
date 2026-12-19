# Phase 1 verification record

2026-12-19 · Base Sepolia only · Mainnet DISABLED

## Local regression checks

The starting commit `ae1be8eafa32d61027b7e5161e23ed7966fabaab` matched remote main and the [successful hosted run](https://github.com/suiee8/402x/actions/runs/50489703584). The local candidate has no hosted result.

### Simulation

Windows passed `npm ci --ignore-scripts` and `npm run verify` with Node 26.15.1 and npm 11.21.3. All 312 tests in 21 files, the four-worker reservation exercise and the disposable development input check passed. Coverage reached 95.86% of lines (928/968), 98.19% of branches (545/555), 95.55% of statements and 91.79% of functions. The three-file approval regression command passed all 21 cases.

The previous code failed 14 new cases covering approval consumption, changes to accounting rows and conflicting receipt evidence. Two more simulations showed a stop followed by a resume during an unsigned network read could let the interrupted task proceed. All 16 cases now pass. Three additional cases check compatibility with older logs and enforce approval rules around model preload. The tests use temporary stores and simulated settlement.

The isolated Linux CI image passed the same suite with networking disabled, no host mounts and a read-only root. It generated a 271-component SBOM. The receipt polling test checks ten missing receipts and nine 1,500 ms delays. Only the test replaces the delay function. The real transport timeout and production polling limits remain unchanged.

All 17 direct registry releases, download locations and integrity values matched. The lockfile check covered 272 pins. npm audit and OSV reported no findings, npm verified 246 signatures and 92 attestations, and the local SBOM contained 271 components. Trivy reported zero high or critical runtime findings with its 2026-12-18 19:11 UTC database. Gitleaks passed the history and candidate scans. Generated files remain local.

### Read-only checks and cached dry run

On the original desktop-linux engine, both stores agreed on payer, purchase, nonce, amount and transaction. The rebuilt runtime accepted the existing 21-event history. Compose checks, live namespace probes and the two networkless relay shutdown tests passed. The doctor checked the unsigned challenge and reported 19,999,000 atomic units at Base Sepolia block 73834082. The local Qwen 2.5 0.5B model loaded successfully.

The keyless inspector confirmed the original receipt before and after the dry run. The cached Mumbai example cost zero and added one audit event. Integrity passed for 22 events with no alerts. The buyer remained `COMPLETED` with no open authorization or approval and 99,000 units remaining on the settlement day.

### Settlement

No new authorization, submission or transfer occurred. The original [Base Sepolia transaction](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) predates these changes. The revised seller was exercised offline with simulated settlement.

## Follow-up after ae1be8e

**PASS** for the local Linux CI image. Clean install, registry signatures, npm audit, isolated compilation, lint, formatting, development and worker checks, coverage suite and a 271-component SBOM completed successfully. Native macOS and fresh live settlement on this revision remain unverified.

**PASS** on Windows for `npm run verify` with 293 tests in 21 files plus the in-memory development handoff and four-worker reservation exercise. Coverage reached 95.76% lines (904/944), 98.11% branches (520/530), 95.44% statements and 91.48% functions. OSV found no issues in 271 lockfile packages and the Git history scan found no leaks. The networkless setup probe verified the scoped development input using disposable identities. The CLI rehearsal used simulated child processes. GitHub results for the earlier revision cover only its committed tree.

The [original prompt review](PHASE1_AUDIT.md) records the local changes and command verification scope. The current doctor passed at block 73822553 with 19,999,000 atomic units. The keyless proof matched the single original settlement. The cached report added one audit event, bringing the total to 21. Both journals still matched, no additional payment was made and all services stopped cleanly. Trivy reported zero high or critical findings in the rebuilt image using its cached vulnerability database.

## Previous published results

## Offline simulation and build

**PASS** on Windows with Node 26.15.1 and npm 11.21.3 for `5952fba` and `d245c2b`. The locked `npm ci --ignore-scripts` installation succeeded. `npm run verify` passed strict types, lint, formatting, build, a four-worker SQLite reservation race and 285 Vitest tests across 20 files. The local formatting check initially detected mixed line endings in two documentation files. Both passed after formatting.

| Metric     | Measured |   Covered |
| ---------- | -------: | --------: |
| Lines      |   95.65% | 880 / 920 |
| Branches   |   98.08% | 512 / 522 |
| Statements |   95.32% | 938 / 984 |
| Functions  |   91.30% | 168 / 184 |

The gate requires 90% lines overall and 95% branches for payment service, seller and shared packages as groups. Payment service reached 99.28% branches, ledger 98.37% and network 97.56%. Host scripts and container orchestration are outside the coverage denominator. The [operator confirmation tests](../tests/integration/confirmation.test.ts) exercise the host prompt separately.

| Original test plan | Evidence                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 23.1 Policy        | Atomic boundaries, approvals, wallet permissions, dry-run, clock rollback and UTC carryover                                                                            |
| 23.2 Challenges    | Malformed encodings, duplicate keys, terms, domain, URL, extensions, signatures and repeated 402                                                                       |
| 23.3 Model         | Invalid plans, hostile metadata, encoded instructions, cache and response validation, tool calls and summary integrity                                                 |
| 23.4 Network       | Mixed DNS answers, URL substitution, invalid trust, stalled TLS, redirects, compression, partial and oversized responses                                               |
| 23.5 Concurrency   | 100 requests with and without approval, one immutable ID, synthetic second identity, four independent workers, emergency interruption                                  |
| 23.6 Recovery      | Interrupted discovery, reservation, audit write rollback, signing, submission, settlement and delivery. Wrong hints, missing proof and lost responses retain exposure. |
| 23.7 Integration   | Installed SDKs, local HTTPS, controlled facilitator, real SQLite, simulated RPC, receipt polling and audit lifecycle                                                   |
| 23.8 Live          | Historical settlement and current keyless confirmation below                                                                                                           |
| 23.9 Coverage      | Thresholds passed. See [threat model](THREAT_MODEL.md) for residual risks and file mapping.                                                                            |

A disposable networkless runtime on tmpfs rejected missing and repeated initialization, created both stores once, and verified halt, resume, audit and an empty seller journal. Compose topology checks and live namespace probes passed.

### Approval regression

Two [ledger cases](../tests/unit/ledger.test.ts) failed before the fix. At the deadline, both granted and ungranted approvals were still returned. An expired authorized task could be selected on the next CLI invocation. The fixed tests check the last valid second, the exact deadline, expiry on next discovery, rejection of the previous binding and zero signatures, submissions or settlements. Four additional tests use simulated terminal streams and a real in-memory ledger to exercise the prompt, redirected input and output, decline, cancellation, resume and expiry during review.

### Relay shutdown

**PASS** for `node scripts/isolation.mjs --config-only` and `npm run sandbox:test`. Before the fix, both idle relays exited with code 137 on Docker stop. The issue reproduced without network or host volumes. With `d245c2b`, the RPC and facilitator probes exited with code 0 within the five-second test deadline. The original seller, Ollama and two relays also exited with code 0. These checks are separate from the 285 Vitest cases.

## Supply chain

**PASS** for 272 registry integrity pins, zero vulnerabilities in npm audit, 246 registry signatures, 92 attestations, no OSV findings and a 271-component CycloneDX report. Gitleaks reported no findings in history or staged changes. Trivy 0.77.0 reported no high or critical runtime vulnerabilities with its cached database dated 2026-12-18 19:11 UTC. Coverage and inventory output stay local.

[Hosted CI for 5952fba](https://github.com/suiee8/402x/actions/runs/50488845704) passed the full history scan, Compose verification, locked dependency and signature checks and isolated Linux build and tests. Check [Actions](https://github.com/suiee8/402x/actions/workflows/phase1.yml) against the specific revision being reviewed.

## Live evidence

**PASS** for the original 0.001 test USDC [transaction](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9). The original seller and buyer stores matched. The rebuilt keyless inspector confirmed one signature, submission and settlement. No additional live authorization was issued.

**PASS** for the keyless doctor before and after rebuilding. The latest check reported block 73812046, a balance of 19,999,000 atomic units and 19 audit events before reading the cache. The earlier connection timeout did not recur during these checks. The five-second handshake limit is unchanged.

**PASS** for the final dry run. The model returned the cached Mumbai report with the original transaction and zero charge. The audit grew from 19 to 20 events. No unresolved payment or pending approval remained. The original services were stopped with the volumes preserved. See [current evidence](HANDOFF.md#latest-local-evidence) and [safe reproduction](TESTNET_SETUP.md#existing-installation).

## Scope

- **BLOCKED** for native macOS verification on this Windows host and for independent security review by another party.
- **NOT RUN** for fresh wallet creation, a human-confirmed live approval or another payment on this installation. The original purchase is final for the demo. The prompt tests used disposable state.
- **DISABLED** for mainnet and external LLMs. No real-money transaction occurred.
