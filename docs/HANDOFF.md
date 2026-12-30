# 402x Phase 1 handoff

## Offline pre-mainnet hardening on 30 December 2026

The image build failed in hosted CI after Alpine 3.25 stopped offering the previously pinned musl 1.2.6-r7. Both shipping and comparison images now pin 1.2.6-r9, with the installed package provenance checked against [Alpine aports commit f38c796](https://github.com/alpinelinux/aports/commit/f38c79623bcab99467ca6e99bc76a85f6bdd0ba7). The package retains musl 1.2.6 and adds security patches; this is not an independent security certification. The rebuilt runtime and comparison images passed the networkless runtime inventory and source-commit assertions. The shipping image passed disposable role, relay, bridge and hygiene checks. These image probes did not mount the original wallet or ledger.

The locked development dependency `minimatch` was updated from 11.0.19 to 11.0.31 to address [GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr); its transitive matcher dependency also moved to 1.1.14. The read-only operator display now rejects noncanonical or out-of-range exposure strings rather than presenting them as a valid test-USDC amount. No payment, ledger, signing, network profile, or persistent installation behavior changed.

`npm ci --ignore-scripts`, `npm audit --audit-level=low`, `npm audit signatures`, and `npm run verify` passed on Node 26.15.1 / npm 11.21.3. The offline gate passed 767 tests in 43 files at 97.8% line coverage, and both disposable four-worker exercises recorded one reservation and zero signatures. No local all-severity image vulnerability scan, independent security review, fresh testnet settlement, or mainnet test was performed in this pass. Keep all [mainnet gates](MAINNET_CHECKLIST.md) and signing restrictions in place.

On the original Windows `desktop-linux` engine, a separate immutable, networkless, keyless inspection of the existing ledger and seller journal found one matching `COMPLETED`/`SETTLED` purchase, 25 valid audit events, zero pending exposure and no active 402x services. The public configuration remained dry-run, network `eip155:84532`, and its digest matched the stored policy. With only the existing RPC and witness relays briefly started, `npm run payments:verify` confirmed the original transaction once signed, submitted and settled. The relays exited cleanly. The read-only ledger inspection afterward still found 25 events, the same receipt and zero pending exposure. No new authorization, signature, transfer, wallet mount or setup occurred. The original host ran Node 24.15.0 / npm 11.13.0, while its inspector image ran Node 26.15.1. This used the original machine's existing runtime image and main checkout, not the new PR image; it does not certify this revision or pinned host toolchain on the original installation.

The [operator output](OPERATOR_OUTPUT.md) checks passed on Node 26.15.1 and npm 11.21.3. The offline suite passed all 766 tests in 43 files with 97.8% line coverage. No live operation or release was performed.

[Debian](https://security-tracker.debian.org/tracker/CVE-2026-146837) now records the catalog fix in unstable glibc 2.44-7 under bug 1157144. CI checks this boundary and the still vulnerable forky 2.44-6 record separately. Keep the catalog restrictions and financial gates in place.

## Debian verification input on 27 December 2026

The hosted forky build at 3642ea3 received a mismatched payload for the GCC header. The retry at 707e1e4 identified HTTP 503. GitHub and the [GNU GCC mirror](https://gitlab.com/gnutools/gcc/-/blob/feac724ca2f7ec4f085dd51aed941c6afe723b4e/libstdc%2B%2B-v3/include/std/bitset) independently reproduced the original reviewed digest. The offline build now checks the extracted Debian header directly against that unchanged upstream digest. The Debian package digest and exact version checks remain in place. Shipping images and activation restrictions are unchanged.

## Desktop verification on 27 December 2026

The local sandbox test now runs the disposable bridge probe after the isolation and relay checks. On desktop-linux the bridge probe and the three relay shutdown checks passed individually using the existing runtime image. The configuration-only check passed. The full running sandbox was not started.

The offline gate at a0f8e0b passed 762 tests with 97.8% line coverage on Node 26.15.1. The original keyless audit and settlement inspection passed. A first dry run could not warm the stopped model service. With the existing model mounted read-only, the dry run returned a cache hit matching the inspected receipt. The two inspection relays and model service were stopped afterward. No new authorization or payment was made.

Hosted Phase 1 and supply chain checks passed for 257d1e0 only in this comparison. Keep activation blocked pending the runtime and policy reviews below.

## Shipping runtime and bridge isolation after 4e367cc

The payment runtime, bootstrap and model downloader now use a pinned Alpine musl root filesystem. The former Wolfi Dockerfile is retained for historical CI comparisons only. [Runtime evidence](TEST_RESULTS.md#musl-runtime-review) distinguishes the old glibc records from unresolved compiler and TLS findings. Keep activation blocked. Never initialize new state to test this migration.

All three relay networks disable inter-container communication and default port bindings to loopback. The relay services publish no ports. Keep the application roles networkless and retain the Unix socket boundaries. Run the configuration check and the disposable bridge test on each target engine before use. The bridge rule does not restrict internet destinations by itself. Keep the fixed relay destinations, address checks and TLS authentication.

## Local runtime hardening after 257d1e0

The operator and setup launcher now pin the local Docker endpoint, reject conflicting Docker, Compose and builder overrides, and exclude unrelated environment variables from child processes. Windows uses the Docker Desktop Linux pipe. Linux uses the standard local Docker socket. Review the endpoint explicitly before migrating to a rootless or nonstandard installation. This assumes trusted executables, local configuration, host and Docker administration.

The witness relay now has the same health-check startup period as the other relays. Use the checked-in Compose file without the temporary health override. All 762 offline tests passed on Windows with Node 26.15.1, including nine new launcher checks. The lockfile check, config-only isolation check and local Compose configuration check also passed. The worker exercises used disposable stores and recorded no signatures.

No signing, wallet setup, settlement, release or persistent ledger change was performed during this hardening pass. Prior runtime findings remain open. Keep the legacy installation keyless and activation blocked.

## Runtime review after 7fbc534

[Phase 1 at 7fbc534](https://github.com/suiee8/402x/actions/runs/51145157982) passed before this follow-up. The [shipping review](TEST_RESULTS.md#shipping-binary-review) now ties the catopen correction to the installed source and package. Six GCC records, one glibc regex record and the embedded OpenSSL DTLS record remain open. All six disputes retain their separate status. Keep financial activation blocked. No release tag or persistent payment state is involved.

## Runtime evidence after 8123ec1

[Phase 1](https://github.com/suiee8/402x/actions/runs/51142333897) stopped on changed vendor evidence. The [updated review](TEST_RESULTS.md#shipping-binary-review) retains all 20 classifications, including nine open findings and six disputes. The pinned OpenSSL 3.5.10 falls inside the revised DTLS range. Keep financial activation blocked. No image, wallet or payment state changed.

## Offline quote and CLI checks following 4107aee

The [full offline gate](TEST_RESULTS.md#offline-verification-at-3b21f45) passed 753 tests across 42 files for the code at `3b21f453e4c9c47d2ffcddba4ab4d01ef26838b4`. Check [Phase 1](https://github.com/suiee8/402x/actions/workflows/phase1.yml) and [static review](https://github.com/suiee8/402x/actions/workflows/review.yml) against the full SHA of the published revision.

The earlier [Phase 1](https://github.com/suiee8/402x/actions/runs/50839622918) and [static review](https://github.com/suiee8/402x/actions/runs/50839629642) jobs passed for `4107aee1a4369d00088682ee51edbe56d4aac99f`. They predate the local CLI changes.

The [quickstart](../README.md#quickstart) now compares the registered price with a simulated offer. The matching quote recorded `DRY_RUN` and the one-unit increase recorded `PRICE_MISMATCH`. Each fresh in-memory ledger verified four audit events and zero exposure. The CLI rejects extra arguments before reading configuration or invoking Docker. All seven new [routing tests](../tests/integration/cli.test.ts) failed on the original implementation and passed after the fix.

These checks used synthetic inputs. No original payment stores, model calls, live checks or new settlements were involved. Signing remains blocked.

## Supervised scenarios following b549260

The [operator guide](TESTNET_SCENARIOS.md) covers cases 3–10. All remain **NOT RUN live**. The scenario command binds approval continuations to their case. The seller outage override blocks upstream verify and settle locally. Case 7 exits with a durable pending hint. Case 9 discards the response. The original purchase must remain cached.

Case 10 halts with an unsent transfer. A separate detached approval binds the policy, account, nonce, deadline, ledger head and gas terms. The dedicated buyer can sign only the cancellation and the fixed zero-value gas transaction through this command. Never retry a broadcast. A query-only check verifies matching finalized evidence from both providers. Explicit keyless reconciliation retires the nonce and releases the hold while preserving the halt. The expiry procedure remains separate. Review the direct gas path, independent authority and timing before any live use.

Node 26.15.1 and npm 11.21.3 passed the full offline gate with 746 tests in 42 files, 98.16% branch coverage and 97.80% line coverage. Both compiled worker runs held one reservation and produced zero signatures. All 44 seeded mutations and 22 interruption checks passed. The 274 lock pins, reviewer document and excerpt checks, default and outage Compose configurations, three isolated relay shutdowns and four disposable role probes passed. Probes used a separate local runtime tag. The running installation was not exercised.

No operator keys were enrolled, no original stores were accessed and no on-chain operation was attempted. Independent trust enrollment, isolated funded installations, running sandbox checks, review and explicit authorization remain outstanding. The hosted result for 48a17bd predates these local commits. No push, publication, activation or tag change.

## Local ledger checks following 48a17bd

The [hosted Phase 1 run](https://github.com/suiee8/402x/actions/runs/50810052255) passed for `48a17bd7264c16e06fbfbdcf1070f485f8e758ba`, matching origin/main at review. It predates the local ledger changes.

Three disposable two-purchase tests reproduced an unsafe resume. Selecting a different purchase could clear the shared halt with a reservation, pending approval or granted approval outstanding. Resume now checks the entire ledger inside the write transaction. All three tests verify refusal, unchanged evidence and successful resume after cancellation. Required writes also check affected rows. A savepoint protects unsigned cleanup during a stop. Follow [incident response](INCIDENT_RESPONSE.md) if a stop fails.

After a locked offline install with Node 26.15.1 and npm 11.21.3, `npm run verify` passed 699 tests in 40 files. Branch coverage reached 98.22% and line coverage reached 97.66%. Each compiled four-worker run made one reservation and zero signatures.

The focused ledger, confirmation, concurrency and purchase suites passed 99 tests, including balances of zero and 999 atomic units. All 44 seeded faults and 22 process interruption checks passed. The configuration-only topology check, three networkless relay shutdown checks and four disposable role probes passed. The disposable image used the compiled application under a separate local tag. The installed sandbox was not exercised.

The [case checklist](TESTNET_SETUP.md#readiness-for-cases-3-through-10) covers fixtures, expected outcomes and recovery. The policy and resource digests match the offline request. Policy, signature, release operator and anchor fields remain unset. Cases 3–10 remain blocked. Signed cancellation still lacks an approved delivery and verification path. No live RPC checks, original store access, wallet provisioning or payments were part of this review.

## Debian tracker refresh after 9ada335

The [Phase 1 job](https://github.com/suiee8/402x/actions/runs/50807500925) expected an open GCC 16 issue. Debian now lists all seven reviewed IDs under resolved issues and omits the empty open section. The revised check requires each ID in the resolved section and rejects conflicting listings elsewhere. The current page and six local variants passed the expected acceptance and rejection checks. This changes only the Debian comparison. Shipping evidence and independent review remain open.

## Local verification at cfc3633

With Node 26.15.1 and npm 11.21.3, `npm run verify` passed 677 tests in 40 files. Coverage reached 98.20% of branches and 97.63% of lines. Both compiled four-worker exercises retained one reservation and produced zero signatures. The lock check confirmed 274 integrity pins.

The offline quickstart charged zero. All 44 seeded faults and 22 process interruption checks passed. Configuration-only isolation passed. The installed runtime image lacked the witness role. A separate local build from the current application passed all three relay shutdown probes and the four disposable role checks with only the test image reference changed. The installed tag was left intact.

In a clean local copy, `report:tests`, report generation with `--with-code` and `report:verify` passed with `X402_REPORT_SKIP_STORES=1`. Gitleaks, schema, canary and redaction checks passed. No original stores, payment operations or live checks were needed. No hosted results apply to this local checkpoint.

### Full mutation campaign

StrykerJS 10.2.0 with Vitest, two workers, per-test coverage, static mutations enabled and related-test filtering off scored **99.07%** across challenge, settlement, signer, ledger, network and policy. The disposable copy matched the tracked application, package and test files byte for byte. The local JSON, configuration and log are under `artifacts/cfc3633c0bbd5eff3e1aadb007e474bc0546049b/full/`.

Of 2,077 mutations, tests killed 2,035. There were 19 survivors, zero uncovered cases and zero timeouts. Stryker excluded 23 settlement runtime errors from the score because the mutated modules failed outside a test run. These are not successful test detections.

The first run at `2bd470a` scored 98.98%. Three new relay tests covered stale socket removal and cancellation from either the caller or deadline. The final run killed both previously uncovered network mutations (1824 and 2199) and the earlier ledger timeout (933).

The 13 settlement survivors match the historical IDs below. Ledger 856 corresponds to 821. Network 1893, 1899, 1907 and 2057 correspond to 1819, 1825, 1833 and 1983 respectively. Signer 691 changes an internal short-read message that the wallet loader deliberately masks. Keep that protection. No mutation exclusions were added.

## Review of the final 24 historical mutations

IDs below belong to the original `eeb06aa` run. Six individual replacements in a disposable copy failed the new assertions. Both unmodified suites passed (68 tests). This brings the historical total with focused kill evidence to 485 of 503. The other 18 remain in scope for future runs. The review explains why current inputs can mask each change. It does not prove equivalence for future implementations.

| IDs                | Observation                                                                                                                       |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 778, 780           | The SQLite memory sentinel must skip the filesystem probe. Both replacements triggered it.                                        |
| 830                | A future checkpoint triggered a redundant lookup after integrity verification.                                                    |
| 1295               | A first reservation issued cleanup deletes despite having no prior purchase.                                                      |
| 1785, 1786         | Empty DNS answers reached address selection before rejection.                                                                     |
| 163, 164           | The outer hex template still anchors the whole string when one inner anchor is removed.                                           |
| 272, 299           | Parsed topic arrays contain hashes and both guards require exactly three topics before index two is read.                         |
| 318, 321           | JSON cannot encode undefined. A missing result fails envelope validation before this check.                                       |
| 547                | At exactly 1,000 blocks the two possible upper bounds coincide.                                                                   |
| 561, 565           | The private witness adapter receives only the fixed RPC route from the reader.                                                    |
| 582, 583, 584, 587 | Two failures exit earlier. A single rejected result has no value to match a fulfilled proof. Retain both explicit success checks. |
| 821                | Changing the initialization label to an empty string still selects neither read nor normal write behavior.                        |
| 1819, 1825         | Valid IPv6 cannot start with the dotted IPv4 prefix. In validated IPv4 text the prefix cannot occur after the first octet.        |
| 1833               | Empty arrays fail before selection. Valid nonempty arrays supply a nonempty first address.                                        |
| 1983               | Both fallback strings fail the JSON media type check.                                                                             |

Reviewed the public restricted signer, state transitions, reservation flow and network transport excerpts. The pins cover full source blobs. The signer excerpt starts after the wallet loader. No payment path changed.

## Documentation review

Start with the [wallet-free quickstart](../README.md#quickstart). Container checks and [reviewer reports](../CONTRIBUTING.md#reviewer-reports) live in the contributor guide.

The documentation pass verified local links and Markdown formatting, rebuilt the project and reproduced the simulated quote with zero exposure and four audit events. The configuration-only isolation check and 13 readiness, release and report tests passed. The full offline results below belong to the implementation checkpoint.

## Ledger and error handling at 8ff9b91

Audit inserts and required release deletions must affect one row. Clock, halt and resume updates must also read back the requested value. Nested writes fail before starting another transaction. Tests with disposable SQLite triggers confirmed that an ignored release write preserves the authorization, exposure and previous audit head. Public error reporting uses the original screened code and ignores forged code getters.

Focused replay against the original `eeb06aa` instrumentation caught 31 of the 55 outstanding mutations. Both controls passed. The 27 ledger cases included simulated missing or mistyped driver results, nested writes and contention between real SQLite connections. Four network cases exercised the IPv4 exclusion independently of the address classifier. The nested write test first checked rejection and rollback, then required the new `NESTED_WRITE` code.

Of the original 503 survivors, 479 now have focused evidence. The 24 still under review include 13 settlement cases involving schema validation, the search cap and quorum checks, five ledger cases involving initialization, future checkpoints and cleanup, and six network cases involving DNS and MIME checks. Several mutations appear to produce identical outcomes under the current constraints. No checks were removed or excluded. Local per-ID notes and the focused configuration are in `artifacts/8ff9b9121806c183c7b6bd2cc467def2098d8864/security-replay/`.

Fresh Stryker runs on selected changed lines in audit, ledger and shared error handling improved from 54 to 57 kills out of 57. The final run had zero survivors, timeouts or uncovered mutations. The project-wide score still requires a new full run.

Local `npm run verify` passed 670 tests in 40 files with 98.06% branch and 97.63% line coverage. Both compiled worker checks retained one reservation with zero signatures. Topology validation passed without services. The guard returned `POLICY_UNSIGNED` and all trust fields remained null. No live operations were performed.

## Security hardening at 5c79a69

The wallet loader checks and reads the same descriptors for the sealed wallet, unlock file and pinned seller address. It requires nonblocking, no-follow opens, validates ownership, mode, link count and size, rejects partial reads, closes descriptors and clears temporary buffers. The route table is frozen. Approval grants and consumption now require exactly one matching row change before the transaction can advance.

Focused Vitest replays caught 45 of the 100 outstanding mutations from `eeb06aa`. All unmodified controls passed. These included 16 signer, 12 network, 10 ledger and seven settlement cases. Signer checks used simulated file metadata on the original loader before the descriptor rewrite. Ledger cases covered stale grants even with a matching accounting digest, health checks, actual disposable SQLite settings and the two-request ceiling after denial. Decoder tests simulated unexpected SDK return types.

Of the original 503 survivors, 448 now have focused evidence. The remaining 55 comprise 32 ledger, 13 settlement and ten network cases. Review SQLite lock timing and initialization, assumptions about required rows and strict column types, overlapping DNS checks, RPC result schemas and agreement checks. Per-ID notes and results remain local in `artifacts/5c79a693b87c984a94806c0689af398648dc0fcd/security-replay/review.json`. Production changed, so a new full run is needed for a current project score.

Two fresh Stryker runs scoped to signer lines 65–125 and the role tests improved from 74 to 84 kills across 85 mutations (98.82%). The remaining local ID 42 changes the internal short-read error text. The loader deliberately masks it as `KEYSTORE_UNAVAILABLE`. Preserve this redaction.

Local `npm run verify` passed 640 tests in 39 files with 98.03% branch and 97.61% line coverage. Both worker exercises retained one reservation and zero signatures. The topology check passed without services. Trust fields remain null and the guard returned `POLICY_UNSIGNED`. No live operations were performed.

Independent review should exercise descriptor behavior on the target Linux mounts with disposable fixtures. The offline role tests simulate Linux file flags and ownership. Final-component no-follow checks assume trusted parent mounts. Clearing temporary buffers cannot guarantee erasure of all runtime copies. Keep the original installation keyless and signing blocked.

## Completed full mutation run and focused checks at f00fe40

The full Stryker run at `eeb06aa` finished in 25 hours and 26 seconds. Its 414-test baseline scored 74.03% across 2,005 mutants. Stryker reported 1,465 killed, 503 survived, 12 uncovered, 22 runtime errors in settlement and three timeouts. The production modules are unchanged. A new full run would be needed to measure the current score.

Of the 503 original survivors, 340 had prior focused kill evidence. Replaying 82 more with the relay and ledger suites at `51fcfeb` found four existing kills. At `f00fe40` the new assertions caught 32 more in transport and 27 more in the ledger. All unmodified controls passed. The tests cover relay selection, byte limits, request and connection deadlines, response cleanup, audit checkpoints, ledger identity, corruption, persistent write blocking and transition rollback.

| Module     | Original survivors | Later focused kills | Pending review |
| ---------- | -----------------: | ------------------: | -------------: |
| Ledger     |                238 |                 196 |             42 |
| Network    |                104 |                  82 |             22 |
| Settlement |                 99 |                  79 |             20 |
| Signer     |                 25 |                   9 |             16 |
| Challenge  |                 33 |                  33 |              0 |
| Policy     |                  4 |                   4 |              0 |
| Total      |                503 |                 403 |            100 |

Local evidence is in `artifacts/f00fe4035debcb11f3bf8da5bee224eff6073744/final-replay/`. The comparison checked all 503 IDs and mutation details against the full report. It matched range-scoped runs by file, location, mutator and replacement, and full instrumentation by ID. Import-only failures were excluded. The 100 pending cases lack confirmed kills. Some may be equivalent under existing constraints. Review the network destination checks and ledger retry and approval paths before classifying them. Track uncovered mutants, runtime errors and timeouts separately.

Local `npm run verify` passed 593 tests in 37 files with 97.87% branch and 97.50% line coverage. All 67 targeted tests passed. Both compiled worker checks retained one reservation with zero signatures. The guard returned `POLICY_UNSIGNED` with all trust fields null. No live operations were performed.

## Reservation controls at f86dc5c

Local `npm run verify` passed 575 tests in 37 files, including 13 new reservation cases. All 61 targeted tests passed. Both compiled four-worker checks retained one reservation with zero signatures. The policy guard returned `POLICY_UNSIGNED`.

A focused Vitest replay compared the ledger unit suite at `a4178f0` with the same suite plus the new tests at `f86dc5c`. Of 169 instrumented ledger mutations from `eeb06aa`, 120 stayed killed, 37 prior survivors were caught and nine previously uncovered changes were caught. Both unmodified controls passed. Clock rollback during reservation at approval expiry caught IDs 1344 and 1345. See local `artifacts/f86dc5c3f7d87d74592096d991e61f0f75f3e970/controls-replay/`.

Three survivors remain for review. ID 1282 changes retry eligibility after DENIED, 1295 attempts cleanup even without a prior purchase, and 1328 removes optional access to the purchase row. Production code is unchanged. The full run uses earlier tests, so its totals cannot measure these additions.

## Ledger accounting and approvals at 4a28290

Local `npm run verify` passed 562 tests in 36 files, including 13 new ledger cases. Branch coverage reached 97.45%. All 48 approval regression tests passed. Both compiled four-worker checks retained one reservation with zero signatures. The policy guard returned `POLICY_UNSIGNED`.

Two focused Vitest replays compared `dad9e35` with `4a28290` using the original `eeb06aa` instrumented ledger. The discovery and approval group caught 30 previous survivors across 162 mutations. The accounting group caught 13 previous survivors and 61 previously uncovered mutations across 104 changes. Both unmodified controls passed and all 150 earlier kills held. Local evidence is in `artifacts/4a282908982859a9bf2df19872507b57f62d28a9/accounting-replay/`. These results apply only to the selected ledger tests.

Review 12 survivors against the full report. IDs 1135, 1157, 1159, 1188, 1190, 1252, 1254, 1621 and 1642 concern row access and database value types. IDs 1148, 1215 and 1238 concern discovery from DENIED and checks on approval states. ID 1642 was previously uncovered. No production guards were changed.

## Policy and network checks at 5604ca4

Local `npm run verify` passed 549 tests in 36 files, including 26 new cases. Both compiled four-worker checks retained one reservation with zero signatures. The compiled signing guard returned `POLICY_UNSIGNED`. No production files changed.

Focused Vitest replays compared `83e823f` with `5604ca4` using the original `eeb06aa` instrumented source. Both unmodified controls passed. The policy cases caught all six previous survivors across 64 mutations. DNS, header, response and stream tests caught 75 previous survivors and one previously uncovered mutation across 214 mutations. All 186 previous kills held. See local `artifacts/5604ca4ccfc64432ea4904f199afa71d22f5db74/network-replay/`. The original full run uses earlier tests.

Ten network mutations remain for review. IDs 1785, 1786 and 1833 concern overlapping empty DNS result checks. IDs 1819–1822, 1825 and 1826 affect the extra IPv4 prefix check. The installed IP library already classifies all 256 addresses in `192.0.0.0/24` as reserved. ID 1983 substitutes another invalid MIME fallback. Keep the guards intact.

## Release and submission checks at 8c43af7

`npm run verify` passed 523 tests in 36 files with 97.02% branch coverage. Both compiled four-worker checks held one reservation with zero signatures. The policy guard returned `POLICY_UNSIGNED` and the offline request still matches the input files.

The expiry suite added 11 cases covering claim binding, rate limits, clock rollback, proof changes, exact audit evidence, atomic rollback, retries and submission cutoffs. A focused Vitest replay compared `02b1251` with `8c43af7` using 152 instrumented ledger mutations from the original `eeb06aa` job. Both unmodified controls passed. All 87 earlier kills held, 58 of 64 survivors were caught and the previously uncovered replay return value was tested. See local `artifacts/8c43af7a020d18cbe9636c173a47bdc4654dd8b1/release-replay/`.

Six mutations remain for review. IDs 1460, 1494 and 1524 remove optional access on audit or count queries. ID 1481 drops a numeric check on the clock value. IDs 1568 and 1570 weaken checks on the reservation row. The fixtures reached these guards but did not distinguish the changes. Keep the guards intact and compare with the full run when available.

## Authorization checks at 9ff8fb9

`npm run verify` passed 512 tests in 36 files, including 20 new cases. The approval regression group passed 35 tests. Both compiled four-worker exercises kept one reservation with zero signatures. The signer tests used disposable fixtures. The installed policy gate returned `POLICY_UNSIGNED`.

Focused Vitest replays compared `3e7aaac` with `9ff8fb9` using instrumented source from the separate full run at `eeb06aa`. Both unmodified controls passed. The typed request and restricted signer tests caught 11 prior survivors and seven previously uncovered mutations across 68 changes. Ledger rechecks and authorization insertion caught 39 prior survivors across 78 changes. All 88 previous kills held. Local evidence is in `artifacts/9ff8fb9655209fcc58fcb9a402e90012724a3df5/guard-replay/`.

Ledger mutation 1406 removes the approval consumption check. In the damaged fixture, transaction-level accounting verification detected the missing marker before the check ran. The test confirmed no authorization and the full reservation remained. Retain both checks for review. The original full run uses older tests and cannot measure these changes.

## Confirmation and RPC checks at 16608ca

`npm run verify` passed all 492 tests in 36 files, including 18 new operator cases. Both four-worker exercises retained a single reservation without signatures. The compiled signing guard returned `POLICY_UNSIGNED`.

Compared with `00d9f27`, focused Vitest replays against the instrumented settlement module reduced confirmation and discovery survivors from 34 to 7 across 115 mutations and RPC and preflight survivors from 26 to 9 across 94 mutations. Both unmodified controls passed. All 149 previous kills held. See local `artifacts/16608ca92b269b77960413568cd97bf8eb08dd9d/proof-replay/`. The separate full run still uses the original tests at `eeb06aa`.

Review the 16 remaining mutations when the full report arrives. They involve equal lookup bounds, the fixed witness route, redundant promise status checks, a required response field already enforced by Zod and type checks following ABI decoding. No guards were removed or mutations excluded.

## Focused mutation checks at 1754c8b

`npm run verify` passed 474 tests across 36 files, including 59 new cases. Both compiled four-worker checks kept one reservation with zero signatures. The compiled policy guard returned `POLICY_UNSIGNED`. The offline request still matches both input files.

The original 2,005-mutant run uses `eeb06aa` and its original tests. Check local `artifacts/eeb06aa38dd9ecf9828f6957251eca549e912cbe/progress.json` until the final summary arrives. Its totals cannot measure later test changes.

Separate offline comparisons used the same application source and the `b14a4a9` test baseline. StrykerJS 10.2.0 used Vitest, one worker, per-test coverage, `related: false` and static mutations enabled. Local comparison evidence is in `artifacts/1754c8becc7a79f492eb34df2437a224f614845f/focused-mutations/`.

- **Challenge and paid headers** went from 34 survivors to zero across 84 mutations. Use the challenge and interop suites. Select them with Vitest’s `include`. In this version Stryker’s `testFiles` filter activates import-time mutations too late. That run reported 17 survivors after the changes. The comparison uses the corrected run for lines 27–74 and counts overlapping mutations once.
- **Expiry proof** went from 26 survivors to zero across 76 mutations. Run the expiry suite against `settlement.ts` lines 252–282 and 378–387. The tests check both canonical calls, malformed nonce words, strict finality and the exact freshness, lag and signing-height limits.
- **Receipt and RPC checks** used a separate Vitest replay of 191 instrumented settlement mutations against the receipt suite. Survivors fell from 49 to four. IDs 163 and 164 compile to the same Zod template pattern. IDs 272 and 299 remove optional access after a three-topic length check. Preserve these for review. No production changes or mutation exclusions were applied.

The mutation comparisons are local. Hosted CI later ran the tests at `83e823f`.

## Local evidence checkpoint

See [offline evidence at eeb06aa](TEST_RESULTS.md#offline-evidence-at-eeb06aa) for the 414-test gate, clean rehearsal, image identities, scanner counts, activation blockers and timing failures. The [security case](SECURITY_CASE.md) separates exercised controls from claims needing independent review. Keep the [operator checklist](GITHUB_SETTINGS_CHECKLIST.md) manual. Reporting changes after this checkpoint distinguish omitted Dockle successes from findings and label repeat evidence by revision.

The [offline signing request](POLICY_SIGNING_REQUEST.md) is still pending. Never enroll an unauthenticated verification key. No wallet operation, live payment, publication or tag change is part of the evidence collection.

## Guarded release and offline signing

Resume from the local release branch. [Phase 1 security](https://github.com/suiee8/402x/actions/runs/50659415734) and [static and supply chain review](https://github.com/suiee8/402x/actions/runs/50659415720) passed all five jobs at `83e823f7dfcdb599976e71ee667f0ec4a0be9e99`. Main remained at `36880da5a38dc3187d38816abcbcac703159e6ad`. Later local commits have no hosted results yet.

The [implementation record](TEST_RESULTS.md#guarded-release-checkpoint) covers the six release states, the 71 targeted checks and the 22 process-kill points. Follow [operator recovery](RELEASE_RECOVERY.md) and [independent review](MAINNET_CHECKLIST.md). The buyer has no release command. Recheck the full SHA of each ignored evidence export. A previous Stryker job was started on an older snapshot. Keep its result separate from the current suite. A failed or interrupted capture cannot close a gate.

The [offline request](POLICY_SIGNING_REQUEST.md) is ready for independent review. The verification manifest has no enrolled keys. Signing, checkpoint enrollment, operator release on this machine and new live scenarios remain BLOCKED. The original legacy wallet and payment stores must remain intact. No new wallet, live authorization, submission, reconciliation or payment occurred. Mainnet stays DISABLED. Do not tag v0.1.1-testnet while evidence or approval gates remain open.

## Reviewer report

See [report preparation](../README.md#prepare-a-report-for-an-external-reviewer). The offline gate passed 370 tests in 30 files and both compiled worker exercises. Report generation and verification passed with the code option. Disposable copies with a canary and a synthetic scanner credential were rejected and removed. Keep reports and test captures out of Git. No publication or external delivery is implied.

The local collector uses a networkless SQLite probe only on an idle original desktop-linux installation. It mounts existing paths read-only and never mounts wallet storage or starts application services. No payment, signing or live RPC call was used. Mainnet stays disabled.

## Shipping binary follow-up

The [15-record review](TEST_RESULTS.md#shipping-binary-review) resolves CVE-2026-95619 for the pinned x86-64 implementation only. Prioritize CVE-2026-125709 because Node imports the file-buffer function. Six GCC records, two glibc records and six independent dispute reviews remain open. Keep the warning, activation block and original annotated tag. Mainnet remains disabled.

All 366 offline tests passed with 96% line coverage. The disposable images disable Node native addons, FFI, inspector startup by SIGUSR1 and the glibc pthread stack cache. The image probes and negative controls passed. No original state was mounted and no payment was made. Check both hosted workflows against the exact branch SHA.

## Runtime catalog mitigation

The release branch sets `LANG=C`, `LC_ALL=C` and `NLSPATH=/dev/null` in the shared Node image to limit catalog lookup for [CVE-2026-146837](https://security-tracker.debian.org/tracker/CVE-2026-146837). The three disposable shipping images passed the inventory and environment probes. A changed `LANG` failed the image probe and both Compose configuration checks in disposable copies. These checks do not prevent an operator from overriding the environment outside the checked configurations.

The [Wolfi index](https://packages.wolfi.dev/os/x86_64/APKINDEX.tar.gz) still offered GCC 16.2.0-r5 and glibc 2.44-r38 as the latest revisions of those packages. The [GCC](https://github.com/wolfi-dev/os/blob/main/gcc.yaml) and [glibc](https://github.com/wolfi-dev/os/blob/main/glibc-2.44.yaml) recipes retain the reviewed source revisions. Keep the warning and engineering item 10 open pending evidence for seven GCC and two glibc records and independent review of six disputes. No live services, payment stores or signing operations were used. The tag stays fixed and mainnet stays disabled.

## GitHub release branch · 2026-12-20

The operator authorized the push of [codex/testnet-release](https://github.com/suiee8/402x/tree/codex/testnet-release) and [v0.1.0-testnet](https://github.com/suiee8/402x/tree/v0.1.0-testnet). The annotated tag stays at `535093de730bc11d62b495e6fa6cb484169af83e`. [Phase 1](https://github.com/suiee8/402x/actions/runs/50589833410) passed on that exact revision. The release branch includes subsequent CI and seller rate-limit changes. Read the [hosted results](TEST_RESULTS.md#hosted-release-checks) before comparing revisions. The tag predates the fixes. Do not move it.

The hosted checks at `84b0a3b70ec9da8b90ed54a0d70e5b7e7c0a0dc0` cover the seller change and the new dependency pins. The Linux job still reports the historical runtime advisory warning. Later documentation commits have their own runs. Check the full SHA on both workflow pages. Main remained at `36880da5a38dc3187d38816abcbcac703159e6ad`. No merge, package publication, release attestation, wallet operation or payment was performed. Mainnet stays DISABLED.

## Earlier local candidate · 2026-12-20

Branch `codex/testnet-release`, local tag `v0.1.0-testnet`. Use `git rev-parse "v0.1.0-testnet^{commit}"` to identify the release commit. At that checkpoint no remote publication was authorized. Main remained at `36880da5a38dc3187d38816abcbcac703159e6ad`, verified against [run 50532886878](https://github.com/suiee8/402x/actions/runs/50532886878). Hosted success covers that baseline only. Local code and rehearsal checkpoint `c00618e` includes the offline demo, review workflows, Apache-2.0 and mock-only production assessment. Documentation records follow.

[Compliance](SPEC_COMPLIANCE.md), [test results](TEST_RESULTS.md) and [progress](PROGRESS.md) distinguish the local candidate from the original Phase 1 record below. The Windows and clean Linux checks passed 365 tests each. The targeted mutation, recovery and model results are scoped in those records. The only historical transfer remains the 2026-12-19 weather purchase. The release work used no original wallet, ledger or seller journal. The original models were mounted read-only during evaluation.

**Keep the original legacy installation keyless.** Never run setup to create a missing unlock volume or migrate a wallet. Fresh installations require a sealed wallet and separate protected volume. Do not authorize a test to recreate a prior payment. Preserve uncertain exposure and use the [incident response guide](INCIDENT_RESPONSE.md). The [mainnet report](MAINNET_RESEARCH.md#reading-the-gate-report) must exit nonzero. No mainnet route exists.

Remaining work requires decisions outside local testing. See the [risk register](RESIDUAL_RISKS.md) for pending vendor evidence, independent review, rootless host controls, live scenarios, signed cancellation and external SDK tests. Preserve the zero-cost constraint. Do not change repository settings, run live scenarios, publish or push the candidate without explicit authorization.

## Previous checkpoint

### Debian GCC 16 verification

[Run 50532505198](https://github.com/suiee8/402x/actions/runs/50532505198) passed on `357c32c2833a94fd6071721e8105e933443ad9fd`, including the Debian testing comparison and historical evidence check. The [package and header record](TEST_RESULTS.md#debian-gcc-16-package-and-header-verification) explains why the tracker lists six GCC records as resolved and why the seventh has conflicting evidence. The local forky suite passed 338 tests. The local evidence check recovered from interrupted connections after adding bounded retries only to public metadata reads.

No production library was replaced. The Debian development header contains the GCC 16 backport for CVE-2026-115455. This cannot establish inclusion in prebuilt Node. Neither glibc record has a confirmed applicable patch. Keep engineering item 10 open and mainnet disabled. Phase 1 remains **98/100**. No live payment, signing or access to original payment state occurred.

### Alternative runtime comparison

[Run 50530997310](https://github.com/suiee8/402x/actions/runs/50530997310) passed on `d88f27609a824a4f9b6dcaedfaf94fa914534da0` with a remediation warning. The [comparison and dispute evidence](TEST_RESULTS.md#runtime-alternatives-and-six-disputes) covers Alpine, Debian, Ubuntu, Fedora and Wolfi. The native Windows and macOS jobs passed. The isolated Debian and Alpine jobs each ran the full suite. The separate Alpine runtime passed the worker and relay probes.

Keep Wolfi for the existing installation. Alpine removes glibc but retains seven unresolved GCC records and uses an experimental Node platform. No supported replacement reviewed closed all nine open records. CI verified all six dispute classifications. An independent review of applicability remains open. Phase 1 remains **98/100** with mainnet disabled. The original wallet, databases and live services were untouched.

### GNU source and dispute review

[Run 50529632604](https://github.com/suiee8/402x/actions/runs/50529632604) passed on `4d128dcf27bd00ac22e3dc42751fc3288314e179` with the expected remediation warning. The [17-record follow-up](TEST_RESULTS.md#upstream-review-of-17-outstanding-records) confirms two fixes in the existing glibc source and one additional registry dispute. Across 20 records, four are patched, one is outside the affected versions, six are disputed and nine still require evidence. The package pins and payment path did not change. Keep engineering item 10 open, the score at **98/100** and mainnet disabled.

The [first hosted attempt](https://github.com/suiee8/402x/actions/runs/50529266203) failed during the evidence step. The public log did not identify the failed request. The revised check has a CVE registry fallback and identifies failed lookups. The local Linux suite passed 338 tests in 22 files. Two disposable negative checks rejected changed GCC and glibc source SHAs. No original payment state, live transaction or signing operation was used.

### Historical runtime review

[Run 50528043158](https://github.com/suiee8/402x/actions/runs/50528043158) passed on `1658cf19791d32b681539415ec12c28ce5869f00` with a remediation warning. The [20-record review](TEST_RESULTS.md#review-of-the-20-historical-findings) confirms two patches and one version exclusion. Five records are contested and 12 have no matching Wolfi disposition. The three image inventories matched. No newer supported library revisions were available in the checked index. No runtime version changed in this review.

The score remains **98/100**. Keep engineering item 10 open and mainnet disabled. On resumption, check the job summary for the exact pushed SHA. Any vendor record change needs review before updating the [evidence checks](../infra/ci/patch-record.mjs). No original wallet, ledger, journal or payment service was used.

### Native verification and runtime replacement

[GitHub Actions](https://github.com/suiee8/402x/actions/runs/50527121280) passed on `142f4526762f8f37669db7c26f66ca1ab4ec6f47` for macOS, Windows and Linux. The [338-test record](TEST_RESULTS.md#native-and-image-verification) covers the new TLS fixture and both shipping images. This closes engineering item 13 at the offline command coverage scope. The current score is **98/100** (40 of 41, rounded). Engineering item 10 remains open pending verification of the replacement against the earlier findings.

The installed desktop services and stores were untouched. Before using the new runtime on the original machine, follow the [existing installation procedure](TESTNET_SETUP.md#existing-installation). Rebuild the image and check state before starting services. Never use setup as an upgrade. Mainnet remains disabled.

### Earlier published checkpoint and completion score

Local main and GitHub main matched `ab50e298c1e46ea9ec069bebadb4f4577d3f0f1d`. [Phase 1 CI](https://github.com/suiee8/402x/actions/runs/50500286658) passed on that SHA. A separate networkless Linux rerun of `npm run verify` passed all 337 tests in 22 files with 95.96% line and 97.87% branch coverage. Each four-worker exercise produced one reservation and no signatures. This review used no payment stores and made no live requests to the seller or chain.

**95/100 for Phase 1** using equal weights for the [41 acceptance items](PHASE1_AUDIT.md#section-30-acceptance-record). The score counts all 12 functional items, 15 security items and 12 of 14 engineering items. It withholds credit for full runtime remediation (engineering item 10) and counts command verification (item 13) as partial until native macOS is exercised. The [recorded scan](TEST_RESULTS.md#security-scans) lists 20 unique runtime CVEs without fixes at scan time. Mainnet remains disabled.

### Verification against the supplied brief on 2026-12-19

Implementation `ba62f1bd0180b2a3769abe265d50f8ac27ce854e` rejects ambiguous HTTP replies, applies a shared receipt deadline through nonce verification and checks that completed purchases keep their original receipt through model preload and offline cache reads. It also centralizes the testnet settings and adds distinct-purchase contention and seller egress checks. The [original prompt review](PHASE1_AUDIT.md) covers all 32 sections. The [verification record](TEST_RESULTS.md#original-brief-verification) gives the 337 tests, coverage and scanner evidence. Check the full published SHA against [GitHub Actions](https://github.com/suiee8/402x/actions/workflows/phase1.yml) on resumption.

The final doctor reported 19.999 test USDC at block 73844843. The two dry runs across these revisions returned the same receipt with no new charge. The audit grew from 22 to **24 events**. After a connection timeout on the last post-run read, the keyless inspector verified the original receipt with only the RPC relay running. Both stores matched after shutdown. The original purchase remains complete. Preserve the original engine and volumes. Follow the [existing installation procedure](TESTNET_SETUP.md#existing-installation) for a dry run only.

Native macOS verification requires another host. The [runtime findings](TEST_RESULTS.md#security-scans) have no fixed version in the scan. Keep mainnet disabled. A further supervised test and independent review are future gates. Never issue another payment to reproduce the original receipt.

### Earlier verification at 44f809c

The starting commit `ae1be8eafa32d61027b7e5161e23ed7966fabaab` matched remote main and [GitHub Actions](https://github.com/suiee8/402x/actions/runs/50489703584). Windows and isolated Linux each passed 312 tests in 21 files. Read [progress](PROGRESS.md) and [test results](TEST_RESULTS.md#local-regression-checks).

The ledger now checks accounting rows against the audit before writes, tracks interruptions through resume and protects approval continuations from dry runs. Receipt verification rejects conflicting log identities and checks the recorded UTC settlement date. The new audit field requires no schema migration. The existing audit passed before and after the cache read. Keep using the revised runtime to retain the additional integrity checks.

The doctor reported 19.999 test USDC at block 73834082. The keyless inspector verified the one original transaction both before and after the dry run. The cached Mumbai report cost zero and brought the audit from 21 to **22 events**. There were no alerts, approvals or unresolved authorizations. Seller, Ollama and both relays exited with code 0. Both original stores still matched after shutdown. All volumes remain on desktop-linux. No additional settlement occurred.

### Earlier local checks after ae1be8e

The local Linux CI image also passed the isolated suite and generated a 271-component SBOM. Do not repeat the existing payment.

The previous Windows gate passed 293 tests across 21 files, the four-worker race and development handoff. See [earlier test evidence](TEST_RESULTS.md#follow-up-after-ae1be8e).

Read the [requirements review](PHASE1_AUDIT.md) first. The local follow-up adds a durable two-attempt limit across manual approval, read-only repeat inspection, stricter facilitator responses, a scoped development initializer and a relay peer validation test. No database migration is needed.

The original stores matched before and after testing. The rebuilt doctor reported 19.999 test USDC at block 73822553. The keyless inspector reconfirmed one signature, submission and settlement. The final dry run returned the original cached Mumbai report, zero charge and the same hash. Audit integrity passed at **21 events**, up from 20. The ledger was complete with 99,000 units remaining on the settlement day, no unresolved authorization and no approval. All four services exited with code 0. Keep existing state and never issue another authorization for this report.

### Previous published checkpoint

The earlier implementation [d245c2b](https://github.com/suiee8/402x/commit/d245c2b0f29ea9bb8c735607033fb74054eb341e) added clean relay shutdown to the [approval fixes](https://github.com/suiee8/402x/commit/5952fba1c736d9b5002917aaa3dd1658dfd332ae). The [hosted Linux run for 5952fba](https://github.com/suiee8/402x/actions/runs/50488845704) passed all steps.

**Default action on this machine is inspection only.** Phase 1 has one completed purchase. Do not run setup, wallet provisioning, state initialization, a live buyer or the testnet end-to-end command to repeat it. Mainnet, live tests and external LLMs remain disabled. The original stores are on Docker Desktop's `desktop-linux` engine. The [operating guide](TESTNET_SETUP.md#existing-installation) is the safe command sequence.

### Changes since 7aeb482

The previous checkout matched remote main and had no local changes. Both [d59e3f2](https://github.com/suiee8/402x/actions/runs/50487257452) and [7aeb482](https://github.com/suiee8/402x/actions/runs/50487364885) finished successfully on GitHub. The prior connection timeout cleared. The current doctor and receipt checks passed without changing the five-second handshake limit.

An expired grant could still supply an old task to the CLI. The ledger now filters expired grants before continuation. Discovery records expiry, and a new above-threshold task needs its own approval. The [operator](../scripts/operator.ts) shows the resource, purchase ID and remaining budget directly in the confirmation. It requires interactive input and output, checks the request and deadline, and passes the binding back to the ledger for validation in the write transaction.

The [regression record](TEST_RESULTS.md#approval-regression) covers both previously failing cases and four terminal tests. No production state migration is required. The pinned dependencies, allowed chain, registered offer, caps, signing logic and signed request limit are unchanged.

Both idle relays previously needed a forced stop. Isolated probes reproduced exit 137 with no out-of-memory kill. Both processes now close their listeners on SIGTERM. The [disposable shutdown test](../scripts/check-relays.mjs) runs as part of `npm run sandbox:test`. After rebuilding, both probes and all four original services exited with code 0. The keyless inspector reconfirmed the original receipt before shutdown. A final read of the two stores still found exactly one matching payment.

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

## Original demonstration checks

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

See the [current acceptance record](PHASE1_AUDIT.md#section-30-acceptance-record) and [command coverage](TEST_RESULTS.md#command-coverage). Milestone 8 is the original verified settlement and its zero-charge repeat. Later changes have offline settlement tests and read-only verification of that receipt.

### Earlier milestone evidence through d245c2b

- Milestones 0–3 cover dependency review, strict configuration, spending policy, existing-volume enforcement, network restrictions and audit integrity. Shell overrides can narrow local caps. Setup provisions empty stores in a separate keyless role. Runtime startup refuses missing databases.
- Milestones 4–6 cover the protected seller, deterministic buyer and isolated Ollama workflow. The inspector checks the event order and matching transaction. A dry-run RPC handshake timeout permits one reconnect. Signed HTTP requests still have one attempt.
- Milestone 7 passed 285 offline tests across 20 files and a four-worker reservation race. Coverage reached 95.65% lines and 98.08% branches. See [test results](TEST_RESULTS.md) and [threat model](THREAT_MODEL.md).
- Milestone 8 remains the single verified live test above. The rebuilt doctor checked token metadata, the unsigned challenge and model preload. It reported 19.999 test USDC at block 73812046. The inspector confirmed the original receipt with one signature, submission and settlement.
- Milestone 9 includes [setup](TESTNET_SETUP.md), [architecture](ARCHITECTURE.md), [security](SECURITY.md), [incident procedures](INCIDENT_RESPONSE.md) and [disabled migration gates](MAINNET_CHECKLIST.md).

### Verification boundaries

The Windows installation and hosted Linux gate passed. Native macOS verification needs a separate host. The operator prompt was exercised with simulated terminal streams and disposable ledgers. A human-approved fresh purchase on a separate installation was not repeated. Independent security review remains outside this demonstration. Mainnet stays disabled, and future financial activity requires separate operator authorization.

### Latest local evidence

| Check         | Result on the original machine                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Storage       | Both original databases matched on payer, nonce, amount and transaction. No setup, state reset or wallet creation.                          |
| Configuration | Base Sepolia, dry-run, mainnet false, live tests false, external LLM false, pinned Qwen 2.5 0.5B                                            |
| Isolation     | Compose topology passed. Live inspector, planner and seller namespace probes denied direct egress.                                          |
| Cached buyer  | `npm run buyer:dry-run` returned `CACHE_HIT`, the original transaction, 29 °C, 72% humidity, partly cloudy and zero charge.                 |
| Accounting    | `COMPLETED`, 1,000 atomic units spent on the settlement day, 99,000 remaining, no unresolved authorization or pending approval              |
| Audit         | Integrity passed before and after the repeat. The event count rose from 23 to 24 on the last dry run. Future cache reads increase it again. |
| Shutdown      | Seller, Ollama and both relays stopped. Original named volumes retained.                                                                    |

For subsequent work, check the [verification checklist](PROGRESS.md) and [test record](TEST_RESULTS.md) first. If the local state conflicts with this table, keep spending disabled and use [incident response](INCIDENT_RESPONSE.md). Never treat an absent database, a connection timeout or a different Docker engine as permission to initialize a replacement.
