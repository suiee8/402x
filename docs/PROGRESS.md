# Phase 1 verification checklist

## Current local evidence

The same review replaced the unavailable Alpine musl r7 package with r9 in both images, checked the package provenance and passed disposable image, role and relay checks. An all-severity vulnerability scan and independent assessment remain outstanding.

The [30 December offline hardening](HANDOFF.md#offline-pre-mainnet-hardening-on-30-december-2026) passed 767 tests and removed the current npm advisory while preventing malformed exposures from being displayed as balances. Mainnet gates, unresolved runtime findings and independent review remain open.

The [musl runtime review](TEST_RESULTS.md#musl-runtime-review) removes the glibc dependency from the three shipping images. Six GCC records and one OpenSSL record remain outstanding. Keep signing blocked. Rebuild all three roles on deployment and verify the destination bridge policy with `node scripts/check-bridge.mjs`.

The [local runtime review](HANDOFF.md#local-runtime-hardening-after-257d1e0) passed 762 offline tests in 42 files. The new checks cover local endpoint selection and child-process environment restrictions. The relay startup period is also checked by the configuration-only isolation test. No new settlement or financial activation is authorized.

The [quickstart and CLI revision](TEST_RESULTS.md#offline-verification-at-3b21f45) passed 753 offline tests in 42 files, including seven new CLI checks. The [recovery demo](../README.md#see-what-happens-after-a-lost-response) reproduces a lost response with synthetic evidence.

## Earlier scenario checks

The [supervised scenario implementation](HANDOFF.md#supervised-scenarios-following-b549260) passed 746 offline tests in 42 files. See the [case guide](TESTNET_SCENARIOS.md) for the dedicated outage configuration and signed cancellation. None of cases 3–10 has live evidence.

The [ledger review](HANDOFF.md#local-ledger-checks-following-48a17bd) passed 699 tests in 40 files. Resume checks all purchases sharing the halt. See [cases 3 through 10](TESTNET_SETUP.md#readiness-for-cases-3-through-10) for the outstanding live requirements.

At [checkpoint cfc3633](HANDOFF.md#local-verification-at-cfc3633), the offline gate passed 677 tests in 40 files. Branch coverage was 98.20% and line coverage was 97.63%. Both worker exercises retained one reservation and produced zero signatures. Hosted runs apply only to their recorded commits.

The original weather purchase is complete. Leave the legacy installation keyless. Signing, release and anchor enrollment remain blocked. Mainnet remains disabled.

## Mutation testing

Stryker changes one expression or statement at a time and reruns tests. A killed mutation caused a test to fail. A survivor may expose a missing assertion or may produce the same observable behavior.

| Scope                         | Evidence                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Full run at `eeb06aa`         | 2,005 mutations, 503 survivors, 74.03% score on the historical 414-test suite                                               |
| Later focused replays         | Tests caught 485 of those 503 historical survivors. The remaining 18 cover 13 settlement, four network and one ledger case. |
| Full run at `cfc3633`         | 2,077 mutations across six modules, 2,035 killed, 19 survivors, 23 runtime errors, zero uncovered and zero timeouts.        |
| Selected changes at `8ff9b91` | All 57 mutations in the selected audit, ledger and error-handling lines were caught.                                        |

- [x] [Review the final 24 historical cases](HANDOFF.md#review-of-the-final-24-historical-mutations). Six more failed targeted tests. The remaining 18 still count as historical survivors.
- [x] Complete the [full six-module campaign](HANDOFF.md#full-mutation-campaign). Stryker scored 99.07%. Generated evidence stays local.
- [x] Review the signer, ledger and network excerpts and refresh the [report pins](../CONTRIBUTING.md#reviewer-reports).

## Guarded release review

- [x] Exercise six eligible states, authenticated replay, operator isolation, chain timestamps and disagreement, linked retry and process crashes in disposable stores. See [recovery](RELEASE_RECOVERY.md).
- [ ] Keep signing, release and anchor enrollment blocked pending separate authenticated public keys and offline approvals. Independent review remains open across [17 gates](MAINNET_CHECKLIST.md).
- [ ] Complete all candidate evidence before a new local tag. Do not move the historical tag or push.

## Testnet release follow-up

The [compliance matrix](SPEC_COMPLIANCE.md) separates the previous acceptance criteria from the new A–G scope.

- [x] A — Local audit, dependency pins, coverage and original crosswalk. E10 remains BLOCKED on vendor evidence.
- [x] B — Final payload comparison, fresh sealed storage, deterministic properties, mutation, recovery, chaos, two local SDK directions, both model sizes and hostile seller. [Results](TEST_RESULTS.md).
- [ ] B2 and B8 — Signed cancellation implemented offline. Live cancellation and an external test seller remain blocked. [Delivery constraints](MAINNET_RESEARCH.md#signed-cancellation-feasibility) and [interoperability scope](INTEROP.md).
- [x] C — Local scans, workflow files, role restrictions and documentation. [Control review](RELEASE_SECURITY.md).
- [x] C — Verify the [hosted runs](TEST_RESULTS.md#hosted-release-checks) for the tag and corrected release branch, including CodeQL on the branch.
- [ ] C — BLOCKED for rootless engine changes, protected branches and independent advisory resolution. No package or attestation authorization.
- [ ] D — BLOCKED for new live scenarios without separate approval and a suitable dedicated installation. Two historical outcomes and eight unexecuted live cases are listed [individually](TEST_RESULTS.md#live-scenario-register).
- [x] E — Dashboard and alert visibility, keyless doctor diagnostics and two in-process [incident drills](INCIDENT_RESPONSE.md).
- [x] F — Read-only report, denial tests, mock-only adapter and [research](MAINNET_RESEARCH.md). All [17 production gates](MAINNET_CHECKLIST.md) remain BLOCKED. Activation is DISABLED.
- [x] G — Apache-2.0 files, diagrams, five ADRs, case study, [demo](DEMO.md), release notes and clean local rehearsal. Pushed `codex/testnet-release` and the original `v0.1.0-testnet` tag to GitHub. No merge, package publication or production credentials.

## Original brief review

The [section 30 record](PHASE1_AUDIT.md#section-30-acceptance-record) maps all 41 items to evidence and external dependencies. The [test record](TEST_RESULTS.md#original-brief-verification) separates offline checks, existing-installation checks and the one historical transfer. Hosted CI covers only the SHA shown in the [workflow](https://github.com/suiee8/402x/actions/workflows/phase1.yml).

- [x] Check the supplied original brief against the implementation, all 33 required scripts, the locked install, documentation and the earlier settlement.
- [x] Reject empty payment headers, unsupported framing and trailers. Enforce the receipt deadline through the last nonce read.
- [x] Use the offline ledger role for completed requests. Block discovery on a missing cache entry and stop on receipt changes before or after planning.
- [x] Test distinct purchase identities sharing one daily budget. Check direct egress in the running seller, inspector and planner.
- [x] Pass 337 tests in 22 files on Windows and isolated Linux, including the 21 targeted approval regressions.
- [x] Verify the original receipt and check the cached reports before and after the CLI fix. The 24-event audit passed. Both original records agreed after all four services exited cleanly.
- [x] Check all runtime severities and document [open upstream findings](TEST_RESULTS.md#security-scans).

## Earlier regression work through 44f809c

- [x] Count both unpaid attempts across approval and continuation. Prove that an exhausted retry budget cannot reach the signer.
- [x] Return locked status and inspect chain evidence before planning a repeat without a valid delivery. Preserve the original audit and exposure.
- [x] Reject contradictory success responses and unapproved facilitator extensions.
- [x] Check the one-time development fallback against a matching and mismatched synthetic identity in isolated memory.
- [x] Test a changed peer, rebound DNS answer and correct pinned peer.
- [x] Reject changed accounting rows on reopen and before writes. Verify older audit records and the mined UTC day.
- [x] Preserve the approved task's last unpaid request during dry runs. Stop if the grant changes during model preload.
- [x] Interrupt discovery across a stop and resume. Reject contradictory transaction and block metadata in receipt logs.
- [x] Reverify the original receipt and cached report. At this checkpoint the audit had 22 events. Both records matched after all four services stopped cleanly.

## Historical milestone checklist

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
- [x] Verify [hosted results for 5952fba](https://github.com/suiee8/402x/actions/runs/50488845704) and rerun the full local gate with `d245c2b`. Both relay shutdown probes and all four original services exited cleanly. That audit verified 20 events.
- [x] Recheck the original receipt, seller record, ledger integrity and model on the original machine. The earlier doctor connection timeout cleared on a later check.

## Verification limits and later gates

- [x] Native macOS and Windows ran the [offline suite](TEST_RESULTS.md#native-and-image-verification) in GitHub Actions.
- [x] Check all 20 historical IDs against the three image inventories and vendor evidence in GitHub Actions.
- [x] Compare the [17 outstanding records](TEST_RESULTS.md#upstream-review-of-17-outstanding-records) with GNU source history and registry dispositions. Confirm two existing glibc fixes and classify a sixth dispute.
- [x] Test a [separate Alpine runtime](TEST_RESULTS.md#runtime-alternatives-and-six-disputes) and verify six dispute classifications against the registry and Wolfi determinations. The comparison does not change deployed images.
- [x] Compare [Debian GCC 16](TEST_RESULTS.md#debian-gcc-16-package-and-header-verification) with the GNU backport and verify the packaged header. No shipping package was replaced.
- [x] Verify [aligned allocation in the shipping library](TEST_RESULTS.md#shipping-binary-review), pin the reviewed binaries and limit native loading and pthread stack reuse.
- [ ] Obtain shipping evidence for six GCC and two glibc records. Independently review the six disputes before closing engineering item 10. Financial activation remains blocked.
- [ ] **NOT RUN** for human approval of a fresh payment on this revision. The prompt and ledger were exercised with simulated terminals. The completed weather purchase must stay cached.
- [ ] **NOT RUN** for an independent security review. This and a further supervised rehearsal are [future activation requirements](MAINNET_CHECKLIST.md).

Mainnet remains **DISABLED**.
