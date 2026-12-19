# Phase 1 verification record

2026-12-19 · Base Sepolia only · Mainnet DISABLED

## Offline simulation and build

PASS on Windows with Node 26.15.1 and npm 11.21.3. The locked `npm ci --ignore-scripts` installation succeeded. `npm run verify` passed strict types, lint, formatting, build, a four-worker SQLite reservation race and 279 Vitest tests across 19 files. Measured application and package coverage was 95.63% lines, 98.24% branches, 95.30% statements and 91.25% functions. The gate enforces 90% lines overall and 95% branches for payment service, seller and shared packages as groups. Host scripts and container orchestration are outside the coverage denominator.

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

## Supply chain

PASS for lock integrity, npm audit, 246 registry signatures, 92 attestations, OSV and a 271-component CycloneDX report. Hosted CI passed at [7290421](https://github.com/suiee8/402x/actions/runs/50483954620). Check [Actions](https://github.com/suiee8/402x/actions/workflows/phase1.yml) against the specific revision being reviewed.

## Live evidence

PASS for the original 0.001 test USDC [transaction](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9). The original seller and buyer stores matched. The rebuilt keyless inspector confirmed one signature, submission and settlement after intermittent connection timeouts. No additional live authorization was issued.

The full doctor check previously passed. Its latest attempt timed out during connection. Keep the five-second handshake limit. Use [the existing installation procedure](TESTNET_SETUP.md) and [handoff](HANDOFF.md) for the recorded cache result.

## Scope

Native macOS setup, independent review, a new interactive approval and fresh wallet creation were not run in this follow-up. The original installation is retained. Offline simulations exercise failure paths without moving funds. No real-money transaction occurred.

The final cached dry run returned CACHE_HIT with the original receipt and zero charge. Audit integrity passed at 19 events, with no unresolved payment or pending approval. Services were stopped with volumes preserved. Trivy reported zero high or critical findings using its cached database. [Hosted verification for d59e3f2](https://github.com/suiee8/402x/actions/runs/50487257452) was in progress at handoff.
