# Phase 1 verification record

## Offline pre-mainnet hardening on 30 December 2026

On Node 26.15.1 / npm 11.21.3, a clean `npm ci --ignore-scripts` installed the updated lockfile. `npm audit --audit-level=low` reported zero advisories; `npm audit signatures` verified 247 registry signatures and 93 attestations. `npm run verify` passed typecheck, lint, formatting, build, development-key check, both disposable four-worker exercises and 767 offline tests in 43 files. Line coverage was 97.8% and branch coverage was 98.16%. The new display regression reproduced an oversized exposure incorrectly formatted as a balance before the fix, then passed after the fix; it also covers a noncanonical amount. This is offline evidence only; no image or live infrastructure verification was performed.

The initial PR scan job failed because Alpine 3.25 no longer served musl 1.2.6-r7. The refreshed Alpine index offered musl 1.2.6-r9; the signed Alpine package metadata identifies [aports commit f38c796](https://github.com/alpinelinux/aports/commit/f38c79623bcab99467ca6e99bc76a85f6bdd0ba7). Local builds of both the shipping and comparison images passed. Networkless, read-only runtime probes verified the installed r9 inventory, source commit, loaded musl interpreter, Node 26.15.1 and OpenSSL 3.5.10. The shipping runtime also passed image hygiene, four role probes and the three relay and bridge checks in disposable containers. The image-rebuild review did not use the original installation or make live payments; a separate keyless check follows. Recheck hosted CI at the final pushed SHA. The historical r7 results below apply only to their recorded image builds.

## Keyless original-installation check on 30 December 2026

The original Windows `desktop-linux` checkout remained on main at `07dc7f343977a4d8303a7602cd5fce4ae02a66c8`, with its legacy runtime image and existing volumes. The immutable, networkless read-only probe verified SQLite integrity, foreign keys and 25 chained audit events in the buyer ledger; the seller journal also passed integrity check. Both recorded exactly one matching completed/settled 1,000-atomic-unit purchase, with zero unresolved reservations or pending authorizations. The public configuration validated as dry-run Base Sepolia, mainnet disabled, with a policy digest matching the ledger. Starting only the original RPC and witness relays, the keyless `payments:verify` command confirmed the historical receipt on-chain with one signed, submitted and settled operation. Both relays exited zero. A second immutable probe found the same 25 audit events and no change in accounting. No new authorization, signing, transfer, setup, service stack or model call occurred. The Windows host CLI used Node 24.15.0 / npm 11.13.0 while the existing inspector image used Node 26.15.1. The host was not updated to the pinned toolchain, and the image predates this PR; this check does not exercise the new shipping image on the original host.

## Musl runtime review

The following results supersede the older Wolfi deployment assessment for the three rebuilt 402x images only. They do not cover other programs, hosts, previously saved images or the separate model server.

- Local x86-64 image checks confirmed Node 26.15.1, musl 1.2.6-r7, libatomic, libgcc and libstdc++ 15.2.0-r9, and embedded OpenSSL 3.5.10 across runtime, bootstrap and downloader. The package inventory and loaded libraries showed no glibc. The prior glibc findings CVE-2018-20796, CVE-2010-4756, CVE-2019-9192 and CVE-2019-1010022 through CVE-2019-1010025 no longer apply to these images. The disputed records remain disputes in the historical review.
- The six GCC records in the table below remain unverified. The [Alpine package database](https://secdb.alpinelinux.org/v3.25/main.json) did not identify fixes for these six records. The replacement binary does not directly import the reviewed file-buffer overflow symbol. That does not exclude indirect calls or compiled header copies. The separate aligned allocation check confirmed posix_memalign on this build.
- CVE-2026-95690 is still in the [affected range](https://openssl-library.org/news/secadv/20261222.txt). The public Node TLS interface rejected the tested DTLS methods. That is a mitigation only. Require a fixed Node build and reassess the runtime before financial activation.
- Both four-worker exercises passed in a disposable runtime. The networkless roles, image hygiene, isolated relay shutdown and bridge tests passed. A test listener stayed available locally while a peer on the guarded bridge could not connect. All three relay networks had both required driver options. Keyless status, audit verification and the existing receipt check passed. No new transfer or signing occurred.

## Offline verification at 3b21f45

The [quickstart and CLI revision](https://github.com/suiee8/402x/commit/3b21f453e4c9c47d2ffcddba4ab4d01ef26838b4) passed `npm run verify` in a disposable Windows checkout with Node.js 26.15.1, npm 11.21.3 and OpenSSL 4.1.0. A fresh `npm ci --ignore-scripts` and `npm run build` preceded the checks.

All **753 tests across 42 files** passed, with 97.80% line coverage and 98.16% branch coverage. Both compiled four-worker exercises recorded one reservation and zero signatures. The [two offline quotes](../README.md#quickstart) produced `DRY_RUN` and `PRICE_MISMATCH`, each with four audit events and zero exposure.

The [lost-response scenario](../README.md#see-what-happens-after-a-lost-response) used synthetic payment evidence. No live settlement or model call was part of this run. Earlier results below apply to their named revisions.

## Offline evidence at eeb06aa

These results cover `eeb06aa38dd9ecf9828f6957251eca549e912cbe` on the release branch. Generated JSON, tar archives, coverage, checkpoints and reports stay out of Git. Compare the revision field in the local report to the checkout before relying on it.

**PASS for the offline suite.** Windows verification and the separate clean checkout passed 414 tests in 36 files. Line coverage was 97.41% overall and 95.4% in payment-service main. Branch coverage was 96.46% overall. Both four-worker exercises produced one reservation and zero signatures. The clean install used Node 26.15.1 and npm 11.21.3 with lifecycle scripts disabled. The checkout moved from 12eaf23 to eeb06aa with identical package, lock and toolchain files. Build, simulated quickstart, verify, targeted mutation, chaos and drills passed as a group. Quickstart charged zero. The isolated Linux dependency stage verified 247 registry signatures and 93 attestations and reported no npm audit findings.

**PASS for the detached verifier with a disposable identity.** The CLI accepted a matching public bundle and rejected an altered signature and an extra field. The periodic check detected transient file drift and remained suspended after restoration. These are synthetic checks. No trust key was enrolled.

**PASS for local source scans.** The two pinned Semgrep configurations, Hadolint and OSV reported zero findings. The CycloneDX inventory contained 273 components. **NOT RUN** for local CodeQL. No hosted result is attributed to this unpublished tree.

**BLOCKED for runtime remediation.** Pinned Trivy 0.77.0 with the 2026-12-20 07:12 UTC database reported zero findings at all severities across OS and Node packages for both rebuilt images. The earlier cd5c4cf exports also show zero in both images. The tied results give no reason to switch from Wolfi. They cannot resolve the eight open records or six disputes below.

| Image             | Docker image ID                                                           | Dockle fatal / warning / info / skipped / passed |
| ----------------- | ------------------------------------------------------------------------- | ------------------------------------------------ |
| Wolfi runtime     | `sha256:7a9c3f48936d2e41267f0f4b3af215bb9679dfa49f8a24880d424bc76e966da2` | 0 / 0 / 2 / 0 / 14                               |
| Alpine comparison | `sha256:7688bed05058960f2616ff94ab7f3796fc4fd89831656a002d9709c24fdad074` | 0 / 0 / 2 / 2 / 12                               |

Dockle review remains open for CIS-DI-0005 (image trust) and CIS-DI-0006 (image health check). Digest pins identify the chosen bytes. Publisher authentication still needs review. Compose checks service health separately and some roles are one-shot commands. Alpine skipped DKL-LI-0001 and DKL-LI-0002. Do not infer password or UID checks from those skips.

**FAIL for the first two relay probes** under load at the standard ten-second startup limit. A separate diagnostic measured socket readiness in 14.643, 7.150 and 4.227 seconds for RPC, witness and facilitator. All three networkless containers exited zero under the original five-second shutdown limit. The repository probe and runtime timeouts are unchanged.

**BLOCKED for the full mutation score at this checkpoint.** The older, superseded mutation job was stopped. The current six-file instrumenter produced 2,005 mutants. The default related-file filter discovered no tests in the isolated copy. With the whole suite included, the initial instrumented run timed out on the linked retry under competing load. Only a completed mutation report can supply the score and survivors. The repeat collector and full mutation evidence are separate from the targeted checks below.

**NOT RUN for live payment or chain reads.** No wallet, payment database, seller journal or live endpoint was needed. Mainnet remains disabled.

## Guarded release checkpoint

**PASS offline** at implementation `12eaf232911127e1d939a38f2b3f0846acd59961`. Eight targeted files passed 71 cases. The 22 hard-kill points include before checking, after the proof, before commit and after commit. Reopened stores retain exposure until commit and show a single release afterward. The simulated buyer lost a signed response, released only after dual proof, made one linked attempt with a different nonce and returned its cached result without a third submission. The 30-second seeded decoder and URL/IP run passed. No counterexample was observed. The targeted fault harness detected 44/44. This is a separate measurement from full Stryker.

**PASS for digest interpretation.** The raw policy hash starts with f907433c. The audited b4848fb8 prefix matched a local dry-run recomputation over the validated rules, selected resource and public environment, excluding the live-test opt-in. The execution mode changes that effective digest. The detached message binds both file digests. No policy drift was found in this comparison. The earlier two ledger Number conversions are now bigint comparisons. The third money heuristic hit is planner text displaying 0.001 test USDC. It does no arithmetic. The ESLint rule guards direct conversions of money-named identifiers and properties. Aliases still need review.

**BLOCKED for E10.** The [seven open GCC and glibc records](#gcc-and-glibc-findings) and [six disputes](#disputed-glibc-records) below apply to the shared first root filesystem layer of the Wolfi runtime family. The prior comparison image and rebuilt runtime share layer diff ID `sha256:f5a4c77fe32e58a8842045b35e0aab59722d1105cc72b5c6dea9c113817810c1`. Runtime, bootstrap and downloader inherit that library stage. GCC findings concern libstdc++ 16.2.0-r5 or the corresponding headers compiled into consumers. The image also carries libgcc and libatomic from that revision. glibc findings concern glibc-2.44 2.44-r38. See each row for reachability and the [source review](#upstream-review-of-17-outstanding-records) for available upstream fixes. No applicable shipping fix was verified for these open items. No suppression or new OpenVEX statement was issued. The Alpine comparison uses musl and a different GCC line. It cannot establish header provenance for the production binary.

**NOT RUN for live checks or settlement.** Signing, key enrollment, migration and new payment scenarios are BLOCKED. No funded isolated identity or attested profile is available. No signed cancellation relay or external seller was enabled. The original receipt remains historical.

### Dead code and repeat capture

Knip 6.57.0 found 12 files outside its static import graph. The CI isolation and runtime probes, bootstrap and model containers, initializer, model evaluation, quickstart, red client and seller, repeat harness, ledger probe and release scanner are invoked by Docker, CI, child processes or the documented CLI. Gitleaks, OSV and Trivy are external executables. The report schema, safety check, scan and severity counter are used locally or by dynamic tests. The USDC contract alias names the pinned identity, the URL map and resource schema enforce validation, and the seller serve function is the process entrypoint. No dead payment branch was identified by this scan.

The first repeat collector incorrectly read stdout. Vitest 5 wrote its JSON to a file. The captured first run showed 412 passed and zero failed despite the collector failure. The corrected harness uses a unique output file per invocation, validates completeness and records process status. Exclude the interrupted series from the repeat totals.

## Shipping binary review

The 20 original records now comprise four patches, one version exclusion, one unaffected implementation, eight open findings and six disputes. This assessment covers the pinned Linux x86-64 Node images only.

The [22 December OpenSSL advisory](https://openssl-library.org/news/secadv/20261222.txt) supersedes the earlier range for [CVE-2026-95690](https://cveawg.mitre.org/api/cve/CVE-2026-95690). Node embeds 3.5.10, inside the affected range for DTLS. The buyer and seller use HTTPS over TCP. [Node 26.15.1](https://github.com/nodejs/node/blob/v26.15.1/src/crypto/crypto_context.cc) exposes TLS methods through its secure context. The three shipping images must accept TLS and reject nine DTLS method names, with FFI and native addons disabled. This limits application exposure. Keep the embedded version open until a verified upgrade or independent reachability review. [CVE-2026-121481](https://cveawg.mitre.org/api/cve/CVE-2026-121481) still covers only 4.x releases.

[Wolfi](https://packages.wolfi.dev/os/security.json) lists CVE-2026-145112 at 2.44-r37, consistent with the verified GNU source fix. It also lists CVE-2026-146837 at [2.44-r38](https://github.com/wolfi-dev/os/blob/50d938dfe0aeb0e90d016c88f772262eb5b5d020/glibc-2.44.yaml), the installed revision. [GNU advisory 0035](https://gitlab.com/gnutools/glibc/-/raw/master/advisories/GLIBC-SA-2026-0035) omits the fix field. The [2.44 backport](https://gitlab.com/gnutools/glibc/-/commit/cea36da5af2b359541efc2401dc256b8458af2ef) identifies the [original correction](https://gitlab.com/gnutools/glibc/-/commit/11c1c2a94c5b5c22a028cfc98f4e8974f5305add). CI requires this backport in the ancestry of the exact glibc revision recorded in every image and requires the matching Wolfi fix. This closes CVE-2026-146837 for these images. Keep the catalog restrictions. The earlier counts below describe their respective checkpoints.

### GCC and glibc findings

The [GCC maintainer](https://github.com/gcc-mirror/gcc/commit/d6f4bc858383e071b1a1e2b303f6622b614c37a1) identifies the POSIX allocation implementation as unaffected by **CVE-2026-95619**. The [installed source](https://github.com/gcc-mirror/gcc/blob/78d4ac73dd391005b895a6148cd9831e28e1208b/libstdc%2B%2B-v3/libsupc%2B%2B/new_opa.cc) selects that path when `_GLIBCXX_HAVE_POSIX_MEMALIGN` is set. The matching Wolfi development header defines it as 1. More importantly, the [binary check](../infra/ci/check-imports.sh) confirms a direct call to `posix_memalign` inside the aligned scalar operator in the shipped library. No backport credit is claimed. Each role must load the reviewed library and match the [Node and library hashes](../infra/ci/patch-record.mjs). A rebuild requires reassessment.

| Open finding    | Evidence and remaining work                                                                                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CVE-2026-102010 | The fix changes the policy-based binary heap erase header. Verify the headers used to build the consuming binaries.                                                                                                          |
| CVE-2026-114690 | The fix changes the parallel search header. Dynamic symbols cannot rule out compiled template code.                                                                                                                          |
| CVE-2026-114691 | The boolean vector constructor fix is in a header. Obtain compiler input evidence or a reviewed rebuild.                                                                                                                     |
| CVE-2026-115455 | Wide stream extraction into a bitset needs the corrected header at build time. The Debian comparison below cannot establish that for Node.                                                                                   |
| CVE-2026-115456 | The library exports floating-point `std::from_chars`. Node has no direct dynamic import of that family. Transitive use and patch status remain open.                                                                         |
| CVE-2026-125709 | Node directly imports the affected character file-buffer overflow function. Prioritize a vendor fix for this library and check compiled template copies. Import alone does not establish exposure to repeated failed writes. |
| CVE-2018-20796  | No direct Node imports of `regcomp` or `regexec`. The [tracker](https://security-tracker.debian.org/tracker/CVE-2018-20796) still lacks an applicable fix. Indirect use remains unverified.                                  |

The [GCC 16 parallel search](https://gitlab.com/gnutools/gcc/-/commit/f5808934bc17cb5b27f2fd0a652407cda41a04fa) and [boolean vector](https://gitlab.com/gnutools/gcc/-/commit/2ab9ded76e8714b1654260ac68a815c20567cc09) backports have different IDs from the original changes. CI checks both pairs and the bitset backport. None establishes that the headers built the official Node executable. A patched toolchain must cover the executable and the loaded library, including file-buffer template code.

See the [GCC source comparisons](#upstream-review-of-17-outstanding-records) for the individual patches. The import review covers the executable's undefined dynamic symbols. It cannot rule out indirect calls, inlining or use inside other libraries.

### Disputed glibc records

CI checks all six Debian tracker notes against the [registry and Wolfi decisions](#runtime-alternatives-and-six-disputes). Debian assigns glob limits to callers, references GNU bug 24269 for the regex dispute and records upstream objections for bugs 22850–22853. None establishes a patch. Independent review remains outstanding.

[Image checks](../infra/ci/runtime.mjs) require global module lookup to be disabled, no loader preload file and full kernel address randomization on the CI host. [Compose checks](../scripts/isolation.mjs) reject module, conversion and OpenSSL environment overrides. The [import check](../infra/ci/check-imports.sh) covers Node and libstdc++ for POSIX glob, regex and catalog calls. These checks cannot exclude internal libc use or guarantee the configuration of another host.

| Record                                                                           | Assessment                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CVE-2010-4756](https://security-tracker.debian.org/tracker/CVE-2010-4756)       | Debian places pattern limits on the caller. Node has no direct `glob` or `glob64` import. No application glob input was identified.                                                                                                         |
| [CVE-2019-9192](https://security-tracker.debian.org/tracker/CVE-2019-9192)       | Same import limits as the open regex record above. No dynamic regex construction found in the application packages.                                                                                                                         |
| [CVE-2019-1010022](https://security-tracker.debian.org/tracker/CVE-2019-1010022) | Stack guard concerns depend on separate memory corruption. Disabling native addons and FFI limits extension loading. Built-in native code remains.                                                                                          |
| [CVE-2019-1010023](https://security-tracker.debian.org/tracker/CVE-2019-1010023) | Read-only images, disabled native extensions and rejection of loader overrides reduce library replacement opportunities. The host and image supply chain remain trusted.                                                                    |
| [CVE-2019-1010024](https://security-tracker.debian.org/tracker/CVE-2019-1010024) | The [glibc thread stack cache](https://sourceware.org/glibc/manual/latest/html_node/POSIX-Thread-Tunables.html) limit is zero. The loader reports the effective value. This does not guarantee address randomization or prevent heap reuse. |
| [CVE-2019-1010025](https://security-tracker.debian.org/tracker/CVE-2019-1010025) | Thread heap address predictability remains a separate question. No heap protection credit follows from the stack setting.                                                                                                                   |

Local disposable tests verified all three image profiles and rejected altered binary hashes, missing Node or glibc options and Compose overrides for `LD_PRELOAD`, `NODE_OPTIONS` and `GLIBC_TUNABLES`. No live services or payment stores were used.

## Hosted release checks

2026-12-20 · Mainnet DISABLED. The operator authorized the existing annotated tag and release branch on GitHub. No live payment, original wallet or payment store was used. Main did not change. The build attestation workflow is a separate publishing action and was not run.

| Git revision                                                       | Hosted evidence                                                                                                                                               | Result                                                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Tag `v0.1.0-testnet` at `535093de730bc11d62b495e6fa6cb484169af83e` | [Phase 1 on the original tag](https://github.com/suiee8/402x/actions/runs/50589833410)                                                                        | PASS, all three jobs. This is the 365-test candidate.                               |
| Branch `797349c`                                                   | [Phase 1](https://github.com/suiee8/402x/actions/runs/50589670236), [initial review](https://github.com/suiee8/402x/actions/runs/50589670278)                 | Phase 1 PASS. Review FAIL on Dockerfile lint and CodeQL.                            |
| Branch `0e82290`                                                   | [Phase 1](https://github.com/suiee8/402x/actions/runs/50589976650), [second review](https://github.com/suiee8/402x/actions/runs/50589976638)                  | Phase 1 and scanner job PASS. CodeQL FAIL for `js/missing-rate-limiting`.           |
| Branch `84b0a3b70ec9da8b90ed54a0d70e5b7e7c0a0dc0`                  | [Phase 1](https://github.com/suiee8/402x/actions/runs/50590397072), [static and supply chain review](https://github.com/suiee8/402x/actions/runs/50590397097) | PASS, all five jobs. 366 tests in 29 files, 96.00% line and 97.86% branch coverage. |

The two push filters now include the release branch. The original tag remains fixed and predates those changes. [Phase 1](../.github/workflows/phase1.yml) includes native macOS and Windows runs, Gitleaks history, Linux tests on Debian, Alpine and forky, shipping image checks and vendor evidence. [Review](../.github/workflows/review.yml) checks CodeQL results locally and runs the scanner, restricted-role, image, hostile seller, mutation and crash checks. The Linux job still warns that historical runtime remediation is incomplete. This warning remains visible. At this checkpoint nine findings and six disputes remained. See the [shipping binary review](#shipping-binary-review) for updated counts. Verify later documentation commits against their own GitHub Actions runs.

Hadolint exited with status 1 on DL3066 and DL3059. The CI image now uses numeric UID and GID 1000 and the Alpine comparison stage combines adjacent package installation steps. The [CodeQL rule](https://codeql.github.com/codeql-query-help/javascript/js-missing-rate-limiting/) flagged the seller's expensive handler. It already counted requests inline. A regression test reproduced HTTP 400 on the 41st request. [Dedicated middleware](../apps/seller/src/routes.ts) now enforces the existing shared 40-request rolling minute before admission, returning 429. The [test](../tests/integration/purchase.test.ts) also checks expiry and retained buyer exposure. No security query, financial ceiling, check or test was disabled. The [updated pins](VERIFIED_DEPENDENCIES.md) apply to the branch only.

## Local testnet release candidate · 2026-12-20

**Mainnet DISABLED. No fresh payment or wallet access.** The local branch starts at `36880da5a38dc3187d38816abcbcac703159e6ad`. Its [hosted run](https://github.com/suiee8/402x/actions/runs/50532886878) passed on Linux, Windows and macOS. At the time of this local rehearsal the candidate was unpublished and hosted checks were NOT RUN. The following figures describe the original tag. See the hosted record above for subsequent changes.

### Offline suite

Windows with Node 26.15.1, npm 11.21.3, TypeScript 6.0.3 and Vitest 5.1.2 passed `npm run verify`. This includes strict type checking, lint, format, build, disposable provisioning-input checks, two four-worker races and 365 tests in 29 files. Each worker exercise admitted one reservation with zero signatures. The targeted approval suite plus readiness passed 24 tests. The two purchase demo cases and three dashboard and drill tests passed independently. Counts overlap.

| V8 coverage of apps and packages |   Covered | Percentage |
| -------------------------------- | --------: | ---------: |
| Lines                            |  999/1040 |     96.05% |
| Statements                       | 1070/1117 |     95.79% |
| Functions                        |   188/204 |     92.15% |
| Branches                         |   594/607 |     97.85% |
| Payment service branches         |   164/166 |     98.80% |
| Seller branches                  |     47/47 |       100% |
| Shared package branches          |   343/349 |     98.28% |
| Ledger branches                  |   159/161 |     98.76% |

The [mutation driver](../scripts/mutate.mjs) runs the original compiled module first, changes one selected comparison or guard in memory and counts only assertion failures as kills. Results were policy 12/12, transitions 6/6, ledger 8/8, challenge 10/10 and signer 8/8. **44/44 targeted mutations detected** with no accepted survivors. This is a selected set of guards. It does not measure every possible program mutation. Parser and state properties use deterministic seeds 402 and 84532.

### Fault injection and recovery

- Nine post-signing SDK substitution tests assert one synthetic signature, zero signed submissions and no settlement. A signed attempt keeps 1,000 atomic units exposed until proof.
- `npm run test:chaos` exercises 18 hard kills at transition boundaries, including rollback of intermediate states, reopening real SQLite files and proof-gated recovery. The child process has no payment transport. The [network tests](../tests/integration/seller-failure.test.ts) cover actual middleware call counts, including SDK retries.
- `npm run redteam:demo` uses a separate hostile seller, synthetic account and a networkless namespace. All 13 cases saw one unsigned request. Recipient swap, wrong network, wrong asset, hostile metadata, v1, unknown extension, redirect, oversized response, partial body and slow body stopped before signing. Changed price after submission, a repeated 402 and fabricated evidence each saw one signed request, no second submission and 1,000 units held. Audit integrity was checked for each case. The slow case uses a shortened test deadline. Interrupted bodies now terminate without retry.
- [Detached backup tests](../tests/recovery/copy.test.ts) retained unresolved exposure and refused overwrites and wrong trusted heads. Recovery coverage includes disk full, tampering, audit-write failures and clock rollback. [Two incident drills](INCIDENT_RESPONSE.md) executed against the real dispatcher and disposable SQLite state.
- [Interop](INTEROP.md) passed both local TLS SDK directions. The official fixture uses simulated settlement. The [injection run](INJECTION_EVAL.md) used two real local models with 108 distinct hostile prompts each, 216 controller denials, zero financial effects and one raw inference error.

### Clean clone

PASS at `c00618ea882ed02e31e79344d9554f19f2c344da`. A single-branch local clone with no personal configuration built the README test image. The networkless Linux suite passed 365 tests in 29 files with the Windows coverage figures and generated a 271-component SBOM. A separate disposable container repeated `npm ci --ignore-scripts` from the cached registry data with network disabled, built the project and ran the README dry run, mutation and chaos commands plus the verbose purchase and incident demo cases. The quote was 1,000 atomic units with zero charge and four events. The clone then ran the 13-case hostile seller demo. Git status stayed clean. These exercises used no host payment volumes. A separate disposable Compose check confirmed a keyless service could run with the signing service's external unlock volume absent.

`npm run mainnet:readiness` reported DISABLED, lock PASS, all 16 items BLOCKED and exit 2. The report is informational only. The [evidence producer](../scripts/release-evidence.mjs) can support two controls for a matching clean revision. No human attestation was entered.

### Supply chain and runtime

[The dependency review](VERIFIED_DEPENDENCIES.md) has the full version table. All 17 direct pins and 272 registry integrity entries passed. npm audit and OSV reported zero vulnerabilities. npm verified 246 signatures and 92 attestations. The local CycloneDX inventory contains 271 components. Gitleaks found no matches in the scanned working tree and reachable history. This cannot prove absence of every possible secret.

Local actionlint passed. Offline zizmor reported no findings with six suppressed checks. Hadolint reported two informational suggestions, DL3066 for the named CI user and DL3059 for separate Alpine build steps. Semgrep OSS ran three local rules on 53 source files and a fourth on six planner and buyer files with zero findings. The image hygiene probe passed for the runtime. Trivy 0.77.0 with database timestamp 2026-12-20 01:19 UTC reported zero vulnerabilities across all severities in the rebuilt Wolfi runtime and bootstrap. The [historical evidence](#runtime-alternatives-and-six-disputes) still requires nine shipping records and six independent dispute decisions. A clean inventory scan cannot establish patch lineage.

`node scripts/isolation.mjs --config-only`, `npm run sandbox:roles` and `node scripts/check-relays.mjs` passed. Four disposable roles rejected direct outbound TCP, and two isolated relays exited on SIGTERM. Rootless daemon verification is BLOCKED. Docker reported seccomp and cgroup namespaces without rootless mode. The non-root application probes cover UID, dropped capabilities, no-new-privileges, read-only root, core limits and absence of a Docker socket. The original live stack was not started.

### Live scenario register

Use the [readiness checklist and offline references](TESTNET_SETUP.md#readiness-for-cases-3-through-10) before planning any further supervised case. Offline checks do not authorize a live run.

The historical run used the Base Sepolia profile and x402 v2 exact. See the [handoff](HANDOFF.md#live-test-completed-on-2026-12-19) for the original environment and proof. No new live authorization was given on 2026-12-20. The only on-chain work for this release was [read-only contract inspection](MAINNET_RESEARCH.md#signed-cancellation-feasibility). Cases 3–10 require a separate authorized plan, dedicated funded testnet installation and suitable fixtures. No signed test was conducted against the original wallet.

| Case                       | Status          | Evidence or blocker                                                                                                                                                                      |
| -------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Happy path               | PASS historical | 2026-12-19, [0.001 test USDC](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9), Base Sepolia block 73782995. Predates this candidate. |
| 2 Duplicate                | PASS historical | 2026-12-19, CACHE_HIT with the same receipt and zero additional charge. No second transaction.                                                                                           |
| 3 Above-threshold approval | BLOCKED         | No live approval. The fixed 1,000-unit offer is below the default 5,000-unit threshold.                                                                                                  |
| 4 Approval replay          | BLOCKED         | No live approval to replay. Offline rejection only.                                                                                                                                      |
| 5 Mid-flight halt          | BLOCKED         | No authorized live disruption. Disposable drill only.                                                                                                                                    |
| 6 Facilitator outage       | BLOCKED         | No approved live purchase or provider disruption. Local fixture only.                                                                                                                    |
| 7 Restart while pending    | BLOCKED         | No live pending authorization. Hard-kill exercise used a synthetic receipt.                                                                                                              |
| 8 Insufficient balance     | BLOCKED         | No authorized low-balance test identity.                                                                                                                                                 |
| 9 Paid without delivery    | BLOCKED         | No authorized live loss-of-delivery test.                                                                                                                                                |
| 10 Signed cancellation     | BLOCKED         | Offline implementation tested. No authorized live cancellation, dedicated account or gas funding.                                                                                        |

## Earlier verification · 2026-12-19

## Debian GCC 16 package and header verification

**Decision.** Keep the shipping Wolfi images. Debian testing is suitable for the isolated compatibility check. The [Debian security team](https://www.debian.org/releases/testing/) does not manage timely security updates for testing. Its packages cannot establish remediation in Wolfi, and a replacement shared library cannot replace code compiled into Node from a C++ header.

The [comparison build](../infra/ci/Dockerfile) pins an amd64 Debian forky image and checksums from the signed Debian package index. It installs libatomic1 alongside libgcc-s1 and libstdc++6, checks that all three are from GCC 16.2.0-8 and confirms that the original Node 26.15.1 binary loads those libraries with glibc 2.43-9. The pinned sid image inspected separately already used GCC 17 runtime libraries. No sid packages were installed.

| Records                                                                                                | Evidence for this comparison                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CVE-2026-95619, CVE-2026-102010, CVE-2026-114690, CVE-2026-114691, CVE-2026-115456 and CVE-2026-125709 | The [Debian GCC 16 tracker](https://security-tracker.debian.org/tracker/source-package/gcc-16) lists these six as resolved. That verdict concerns Debian's source package. It gives no assurance about the build headers of a precompiled Node executable.                                                                                           |
| CVE-2026-115455                                                                                        | The [tracker](https://security-tracker.debian.org/tracker/CVE-2026-115455) lists GCC 16 as fixed in 16.2.0-4. The [Debian changelog](https://metadata.ftp-master.debian.org/changelogs/main/g/gcc-16/gcc-16_16.2.0-8_changelog) records the change in 16.2.0-4. The header verification below establishes inclusion in the development package only. |
| CVE-2018-20796                                                                                         | [Debian](https://security-tracker.debian.org/tracker/CVE-2018-20796) lists glibc as unfixed. No confirmed patch was found for the shipped revision.                                                                                                                                                                                                  |
| CVE-2026-146837                                                                                        | [GNU advisory 0035](https://gitlab.com/gnutools/glibc/-/raw/master/advisories/GLIBC-SA-2026-0035) has no fix commit. [Debian](https://security-tracker.debian.org/tracker/CVE-2026-146837) lists glibc as unfixed.                                                                                                                                   |

**Header evidence.** The [GCC 16 backport](https://github.com/gcc-mirror/gcc/commit/3723bab816971351f3ba34b89c803f89d01bcbc4) identifies [the original fix](https://github.com/gcc-mirror/gcc/commit/5d419c69ce2e6b86d7da75f18736904885674219). CI verifies that the [reviewed follow-up](https://github.com/gcc-mirror/gcc/commit/feac724ca2f7ec4f085dd51aed941c6afe723b4e) has that backport as its parent. The packaged `bitset` header in [libstdc++-16-dev 16.2.0-8](https://snapshot.debian.org/file/d5be3529c751d33505ca3e25d28fc058c2c65cbb) matches the follow-up byte for byte. The SHA-256 is `0495549e35f370a9a9f9fa55884d80fff3c077c0ba8cdc9e134bda1da91adc94`. The comparison extracts the header outside the compiler search path and does not rebuild Node. Keep the shipping assessment open pending applicable vendor evidence or a reviewed rebuild.

**Local verification.** The isolated forky suite passed 338 tests in 22 files with 95.96% line and 97.87% branch coverage. Both compiled worker cases completed without signatures. The candidate is a test environment only. No operator or Compose command selects it.

## Runtime alternatives and six disputes

The shipping runtime remains Wolfi. The [Alpine comparison](../infra/ci/Alpine.Dockerfile) runs only on the Linux CI runner and in disposable local checks. No Compose service uses it. The same Node 26.15.1 and OpenSSL 3.5.10 versions are required in both profiles.

| Option                     | Evidence and decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wolfi                      | The [GCC recipe](https://github.com/wolfi-dev/os/blob/main/gcc.yaml) and [glibc recipe](https://github.com/wolfi-dev/os/blob/main/glibc-2.44.yaml) match the reviewed versions. Keep the pins pending evidence for the seven GCC records and two glibc records listed below.                                                                                                                                                                                                                                                                                                           |
| Alpine 3.25.1              | The pinned image uses musl 1.2.6-r7 and [GCC 15.2.0-r9](https://github.com/alpinelinux/aports/blob/21530a8b7b00b34c648a6b3744d461f32203a885/main/gcc/APKBUILD). The loaded musl interpreter and package inventory confirm glibc is absent, including for CVE-2018-20796 and CVE-2026-146837. The [Alpine 3.25 package records](https://secdb.alpinelinux.org/v3.25/main.json) do not confirm patches for the seven GCC IDs. [Node classifies the x64 musl build as experimental](https://github.com/nodejs/docker-node#musl-builds-for-alpine). Do not promote it to payment services. |
| Debian GCC 16              | [Debian's tracker](https://security-tracker.debian.org/tracker/source-package/gcc-16) records all seven reviewed issues as resolved in that source package, including [CVE-2026-115455](https://security-tracker.debian.org/tracker/CVE-2026-115455). Those fixes do not apply automatically to Wolfi. [Debian unstable](https://www.debian.org/releases/unstable/) lacks normal security team coverage.                                                                                                                                                                               |
| Ubuntu 26.04 LTS and 26.10 | Ubuntu's [GCC record](https://ubuntu.com/security/CVE-2026-114691) and [glibc record](https://ubuntu.com/security/CVE-2026-146837) still report outstanding issues. Neither release establishes closure of all nine.                                                                                                                                                                                                                                                                                                                                                                   |
| Fedora 45                  | The [published GCC runtime](https://packages.fedoraproject.org/pkgs/gcc/libstdc%2B%2B/fedora-45.html) does not establish inclusion of all seven fixes. The version alone is insufficient.                                                                                                                                                                                                                                                                                                                                                                                              |

**Dispute verification.** The [registry check](../infra/ci/upstream.mjs) verifies publication state, issuing authority and dispute tags. The [package check](../infra/ci/patch-record.mjs) also requires the exact alias, a single false-positive determination and the contested classification in the [Wolfi advisory file](https://github.com/wolfi-dev/advisories/blob/main/glibc.advisories.yaml). A changed record requires review.

| Record           | Wolfi determination                           | Registry dispute tag |
| ---------------- | --------------------------------------------- | -------------------- |
| CVE-2010-4756    | CGA-5vfg-gqch-hcj5                            | No                   |
| CVE-2019-9192    | No matching zero-version entry for glibc-2.44 | Yes                  |
| CVE-2019-1010022 | CGA-v7x3-922x-m2jv                            | Yes                  |
| CVE-2019-1010023 | CGA-893x-vpf5-pj8r                            | Yes                  |
| CVE-2019-1010024 | CGA-573p-mg38-75fh                            | Yes                  |
| CVE-2019-1010025 | CGA-95xj-hfwv-q3mc                            | Yes                  |

These checks verify who disputed each record. They provide no independent assessment of applicability. None receives patch credit.

**Verification.** [GitHub Actions](https://github.com/suiee8/402x/actions/runs/50530997310) passed on Windows, macOS and Linux with a remediation warning. The local isolated Debian and Alpine test images each passed 338 tests in 22 files with 95.96% line coverage and 97.87% branch coverage. The Alpine install verified 245 registry signatures and 91 attestations.

The separate shell-free Alpine candidate passed the seven-package inventory, loaded library, localhost resolution, TLS context and SQLite checks. Both compiled four-worker cases produced one reservation and zero signatures. Both relay shutdown checks passed. Disposable altered inputs confirmed that a changed advisory ID, missing registry dispute or mismatched loader stops the report. No test contacted the chain or used the original stores.

## Upstream review of 17 outstanding records

The count at this checkpoint was **four patched, one outside the affected range, six disputed and nine open**. The [earlier package review](#review-of-the-20-historical-findings) documents the original three determinations. The evidence below covers the remaining 17. Financial activation stays blocked.

The [image check](../infra/ci/runtime.mjs) reads the upstream source revision from each of six installed SPDX records in the bootstrap, runtime and downloader images. The [host check](../infra/ci/upstream.mjs) compares these revisions with GNU release history using the [GitLab merge base API](https://docs.gitlab.com/api/repositories/#get-merge-base). A fix is in the source history when its commit is the common ancestor returned for the fix and the installed source. A different result leaves a possible downstream backport unverified.

### GNU C Library

The glibc 2.44-r38 source is [ee48e27846ae](https://gitlab.com/gnutools/glibc/-/commit/ee48e27846ae649d15d995b2acd74449ee697138). The two confirmed fixes were already in the shipped source.

For the seven records from 2010 to 2019, CI checks the issuing authority, publication state and dispute tag from the [CVE Program list](https://github.com/CVEProject/cvelistV5) with a registry API fallback. A dispute does not establish that a fix shipped.

| Records                                   | Determination                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CVE-2026-145112                           | [GNU advisory 0034](https://gitlab.com/gnutools/glibc/-/raw/master/advisories/GLIBC-SA-2026-0034) names [7a7432bf0631](https://gitlab.com/gnutools/glibc/-/commit/7a7432bf063144d8b581fb62b64bbb13daa12ddd) on the 2.44 branch. Ancestry confirmed.                                                                              |
| CVE-2026-148716                           | [GNU advisory 0037](https://gitlab.com/gnutools/glibc/-/raw/master/advisories/GLIBC-SA-2026-0037) names [130a7a71ac16](https://gitlab.com/gnutools/glibc/-/commit/130a7a71ac164a3f1027acd4f0448eb77f903423). Ancestry confirmed.                                                                                                 |
| CVE-2026-146837                           | [GNU advisory 0035](https://gitlab.com/gnutools/glibc/-/raw/master/advisories/GLIBC-SA-2026-0035) lists no fix commit. Open.                                                                                                                                                                                                     |
| CVE-2018-20796                            | [MITRE record](https://cveawg.mitre.org/api/cve/CVE-2018-20796) and [GNU report 34141](https://debbugs.gnu.org/cgi/bugreport.cgi?bug=34141). No confirmed fix mapped to the installed revision. Open.                                                                                                                            |
| CVE-2019-9192                             | The [MITRE record](https://cveawg.mitre.org/api/cve/CVE-2019-9192) explicitly marks this disputed. No patch credit.                                                                                                                                                                                                              |
| CVE-2010-4756                             | [Wolfi](https://github.com/wolfi-dev/advisories/blob/main/glibc.advisories.yaml) contests the record. The [MITRE entry](https://cveawg.mitre.org/api/cve/CVE-2010-4756) lacks the disputed tag. Retain for independent review.                                                                                                   |
| CVE-2019-1010022 through CVE-2019-1010025 | Wolfi contests all four. The CVE records for [22](https://cveawg.mitre.org/api/cve/CVE-2019-1010022), [23](https://cveawg.mitre.org/api/cve/CVE-2019-1010023), [24](https://cveawg.mitre.org/api/cve/CVE-2019-1010024) and [25](https://cveawg.mitre.org/api/cve/CVE-2019-1010025) also carry the disputed tag. No patch credit. |

### GCC libraries

All three GCC libraries reference the [GNU GCC 16.2.0 release](https://gitlab.com/gnutools/gcc/-/tags/releases/gcc-16.2.0) at `78d4ac73dd391005b895a6148cd9831e28e1208b`. The first column links the Debian tracker used to identify reference commits. The second links the GNU source history used to check inclusion. No Debian package verdict was applied to Wolfi. None of these exact commits is an ancestor of the source tag. Equivalent patches and component applicability still need vendor confirmation.

| Record                                                                         | Reference commit                                                                                    | Comparison with shipped source |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------ |
| [CVE-2026-95619](https://security-tracker.debian.org/tracker/CVE-2026-95619)   | [`d6f4bc858383`](https://gitlab.com/gnutools/gcc/-/commit/d6f4bc858383e071b1a1e2b303f6622b614c37a1) | After release                  |
| [CVE-2026-102010](https://security-tracker.debian.org/tracker/CVE-2026-102010) | [`4fcaf5b1154d`](https://gitlab.com/gnutools/gcc/-/commit/4fcaf5b1154d9cb929c5e47b509f59a801e94a5c) | After release                  |
| [CVE-2026-114690](https://security-tracker.debian.org/tracker/CVE-2026-114690) | [`c1f32b67510f`](https://gitlab.com/gnutools/gcc/-/commit/c1f32b67510f6f9998deadaef5090b6663adb979) | Separate history               |
| [CVE-2026-114691](https://security-tracker.debian.org/tracker/CVE-2026-114691) | [`2fd8866591b5`](https://gitlab.com/gnutools/gcc/-/commit/2fd8866591b5aea7098835f80ab7e176382175ae) | Separate history               |
| [CVE-2026-115455](https://security-tracker.debian.org/tracker/CVE-2026-115455) | [`5d419c69ce2e`](https://gitlab.com/gnutools/gcc/-/commit/5d419c69ce2e6b86d7da75f18736904885674219) | Separate history               |
| [CVE-2026-115456](https://security-tracker.debian.org/tracker/CVE-2026-115456) | [`f69969225a09`](https://gitlab.com/gnutools/gcc/-/commit/f69969225a091c2dc6c70f0cf2a43cca1ec25318) | After release                  |
| [CVE-2026-125709](https://security-tracker.debian.org/tracker/CVE-2026-125709) | [`68b1b9056c70`](https://gitlab.com/gnutools/gcc/-/commit/68b1b9056c70acb31f2964963b51c480ff820602) | After release                  |

The [Wolfi GCC](https://github.com/wolfi-dev/os/blob/main/gcc.yaml) and [glibc](https://github.com/wolfi-dev/os/blob/main/glibc-2.44.yaml) recipes matched the installed revisions at review time. No newer supported package was identified. Keep the release pins until a reviewed update is available.

## Review of the 20 historical findings

This earlier snapshot predates the revised OpenSSL and Wolfi records. Use the [shipping binary review](#shipping-binary-review) for current dispositions.

The [workflow](../.github/workflows/phase1.yml) reads the installed packages and embedded OpenSSL version from the runtime, bootstrap and downloader images without network access. A separate host step checks [Wolfi package records](https://packages.wolfi.dev/os/security.json) and the two OpenSSL CVE records against the [original list](#security-scans). The job summary shows one row per ID. Success means the recorded evidence matched. The workflow warns while findings need review and fails on changes to the reviewed package versions or vendor dispositions.

| Evidence                    | Count | Records                                                                                                                                                                                             |
| --------------------------- | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Patched                     |     2 | CVE-2026-146838 in glibc 2.44-r34, installed r38. [CVE-2026-95690](https://cveawg.mitre.org/api/cve/CVE-2026-95690) in OpenSSL 3.5.10, embedded in Node.                                            |
| Outside the affected ranges |     1 | [CVE-2026-121481](https://cveawg.mitre.org/api/cve/CVE-2026-121481) lists two OpenSSL 4.x ranges.                                                                                                   |
| Contested                   |     5 | [Wolfi determinations](https://github.com/wolfi-dev/advisories/blob/main/glibc.advisories.yaml) for CVE-2010-4756 and CVE-2019-1010022 through CVE-2019-1010025. These are not patch confirmations. |
| Review required             |    12 | All seven GCC records plus CVE-2018-20796, CVE-2019-9192, CVE-2026-145112, CVE-2026-146837 and CVE-2026-148716. No corresponding fix or exclusion was recorded for these Wolfi source packages.     |

The package index offered no newer revisions of glibc 2.44 or the GCC 16.2.0 libraries at review time. Debian release numbers cannot establish Wolfi patch status. Missing evidence does not establish that a package is affected. Require package-specific evidence for the open entries and review the contested determinations before closing engineering item 10. The [mainnet checklist](MAINNET_CHECKLIST.md#security) still requires a fresh all-severity report and independent review.

The separate local Linux suite passed 338 tests. Disposable input checks rejected a mismatched image inventory, OpenSSL 3.5.9 and glibc 2.44-r32. No payment state was used.

## Native and image verification

[Hosted run 50527121280](https://github.com/suiee8/402x/actions/runs/50527121280) passed on `142f4526762f8f37669db7c26f66ca1ab4ec6f47`. Windows and macOS ran the native suite. Linux ran the networkless suite, then built the bootstrap and application images. The separate local Linux run passed 338 tests in 22 files, with 95.96% line and 97.87% branch coverage. Each compiled four-worker case created one reservation and zero signatures.

The [first macOS run](https://github.com/suiee8/402x/actions/runs/50526892082) reported transport failures across local HTTPS fixtures. The fixture now supplies an explicit test certificate profile and macOS CI selects Homebrew OpenSSL 3. A new test verifies the socket and certificate before HTTP. Production TLS policy is unchanged.

The [Dockerfile](../infra/containers/Dockerfile) uses the official Node 26.15.1 binary with pinned Wolfi libraries for the application, bootstrap and model downloader. Debian remains in the build stage. The [image check](../infra/ci/runtime.mjs) verifies eight installed packages, including glibc 2.44-r38 and GCC runtime libraries 16.2.0-r5. It also checks the non-root identity, TLS initialization and in-memory SQLite. The application image passed both worker cases and both relay shutdown probes with no external network.

**Open verification.** The [historical scan](#security-scans) measured the former Debian image. The replacement omits the standalone Debian OpenSSL package, but Node still embeds OpenSSL 3.5.10. A different distribution and package inventory cannot establish closure of the 20 prior CVEs. No fresh all-severity report or independent review is recorded for this image. Keep financial activation disabled.

**Live activity.** No wallet, original database, seller, model service or chain was used in this verification. The single historical settlement remains the only live payment.

## Original brief verification

Implementation `ba62f1bd0180b2a3769abe265d50f8ac27ce854e` includes the fixes since `ae1be8e`. See the [requirements review](PHASE1_AUDIT.md#section-30-acceptance-record) for acceptance scope. Compare the full SHA of the published tree with the [Phase 1 workflow](https://github.com/suiee8/402x/actions/workflows/phase1.yml) before relying on hosted results.

### Offline checks

**PASS** on Windows with Node 26.15.1 and npm 11.21.3. The locked install used `npm ci --ignore-scripts`. The dependencies did not change during the follow-up. `npm run verify` passed strict types, lint, formatting, compilation, the development input probe, compiled worker tests and 337 tests in 22 files. The regular suite and the 21 approval regression tests also passed separately. These counts overlap.

**PASS** on isolated Linux for the same 337 tests in 22 files with matching coverage. The [offline CI container](../infra/ci/verify.sh) used a read-only root, no network and no host mounts. Both compiled four-worker runs ended with one reservation and no signature. The workflow generated a 271-component SBOM.

| Suite       | Files | Passed |
| ----------- | ----: | -----: |
| Unit        |     4 |     73 |
| Integration |     6 |     64 |
| Adversarial |     7 |    172 |
| Concurrency |     2 |      8 |
| Recovery    |     3 |     20 |

The configured coverage scope is `apps` and `packages`. Operator scripts are exercised by integration tests and excluded from these percentages. Windows coverage reached 95.96% of lines (952/992), 97.87% of branches (552/564), 95.66% of statements (1,015/1,061) and 91.91% of functions (182/198). The new tests cover response trailers, ambiguous framing, empty payment headers, a late nonce response, operator command routing and prevention of signing on a cache hit. The compiled workers also contend for a shared budget using distinct tasks.

Three simulated CLI tests initially failed when the observed receipt disappeared or changed during model preload or the cache response named another transaction. All three now stop before payment or summarization. Two further cases reject inconsistent completion metadata before model preload.

### Original installation

**PASS** for the running sandbox, keyless checks and two cached dry runs on desktop-linux. The inspector, planner and seller failed to reach the direct egress target as required. Both networkless relay shutdown probes passed. The doctor checked the unsigned offer and reported 19,999,000 atomic units at Base Sepolia blocks 73841554 and 73844843. Ollama loaded Qwen 2.5 0.5B.

The inspector confirmed the [original transaction](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) before each dry run. The offline cache returned the same receipt and Mumbai weather with zero charge both times. The audit grew from 22 to 24 events and passed integrity checks. No alerts, open approvals or unresolved payments remained. The four services exited with code 0. Both original databases matched after shutdown. All volumes were retained.

The post-run receipt check on the final revision stopped with `CONNECT_TIMEOUT`. The status, audit and both original stores were checked before retrying. With only the RPC relay running, `npm run payments:verify` confirmed the same transaction. The relay stopped cleanly and the audit remained at 24 events. The five-second connection deadline is unchanged.

**PASS** for the single historical transfer of 0.001 faucet USDC. The proof showed one signature, one submission and one settlement. **NOT RUN** for a fresh transaction on this revision. The changed settlement path was tested with controlled fixtures. No real funds were used.

### Security scans

**PASS** for 272 registry integrity pins, 246 registry signatures, 92 attestations, npm audit, OSV against 271 lockfile packages, Gitleaks history and working tree scans and the high/critical runtime gate. The local SBOM contained 271 components. The scan covered the rebuilt application image. It does not certify the Docker host, model runtime or external services.

**BLOCKED** for complete remediation of base image findings. Trivy 0.77.0 with the 2026-12-18 19:11 UTC database reported zero critical or high findings, 35 medium and 13 low package findings. These represent 20 unique CVEs. No fixed package version was reported. The current upstream `gcr.io/distroless/nodejs26-debian13:nonroot` digest matched the [Dockerfile](../infra/containers/Dockerfile). The table lists the scanner's results by Debian source package. The linked trackers provide upstream status.

| Source and installed version                                                                   | Affected packages                                        | Medium / low | CVEs                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GCC](https://security-tracker.debian.org/tracker/source-package/gcc-14) 14.2.0-19             | gcc-14-base, libatomic1, libgcc-s1, libgomp1, libstdc++6 | 30 / 5       | CVE-2026-95619, CVE-2026-102010, CVE-2026-114690, CVE-2026-114691, CVE-2026-115455, CVE-2026-115456, CVE-2026-125709                                                                     |
| [glibc](https://security-tracker.debian.org/tracker/source-package/glibc) 2.41-12+deb13u6      | libc6                                                    | 4 / 7        | CVE-2010-4756, CVE-2018-20796, CVE-2019-9192, CVE-2019-1010022, CVE-2019-1010023, CVE-2019-1010024, CVE-2019-1010025, CVE-2026-145112, CVE-2026-146837, CVE-2026-146838, CVE-2026-148716 |
| [OpenSSL](https://security-tracker.debian.org/tracker/source-package/openssl) 3.5.10-1~deb13u1 | libssl3t64                                               | 1 / 1        | CVE-2026-95690, CVE-2026-121481                                                                                                                                                          |

Repeat the full scan with `trivy image --scanners vuln x402-phase1-runtime:local`. Package detection alone does not establish exploitability. Review updated digests, rebuild, rescan all severities and rerun the offline and sandbox checks when fixed packages are available. [Financial activation](MAINNET_CHECKLIST.md#security) stays blocked until the findings are resolved and independently reviewed.

## Command coverage

The following covers the install and all 33 scripts from section 24.5. Use `npm run` before each script name. The [operating guide](TESTNET_SETUP.md#existing-installation) gives the ordered commands for the original machine. Simulation checks command dispatch and outcomes with isolated fixtures.

| Commands                                                                                                          | Verification                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci --ignore-scripts`, `typecheck`, `lint`, `format:check`, `build`                                           | Locked installation and offline gate.                                                                                                                                                                            |
| `test`, `test:unit`, `test:integration`, `test:adversarial`, `test:concurrency`, `test:recovery`, `test:coverage` | Executed individually or through `verify`. Counts above.                                                                                                                                                         |
| `security:audit`, `security:secrets`, `security:osv`, `security:check`                                            | Executed through the combined scanner command. Image check and SBOM run separately.                                                                                                                              |
| `setup`, `setup:certs`, `wallet:create:testnet`                                                                   | Temporary configuration and simulated Docker and OpenSSL commands. Fresh provisioning on this installation is prohibited.                                                                                        |
| `config:validate`, `doctor`, `sandbox:up`, `seller:start`, `buyer:dry-run`                                        | Existing configuration, local services, read-only network checks and cached dry runs.                                                                                                                            |
| `payments:status`, `budget:status`, `audit:verify`, `emergency:status`                                            | Existing stores. Also checked `payments:verify`, `audit:alerts` and `audit:log`.                                                                                                                                 |
| `buyer:testnet`, `test:e2e:testnet`                                                                               | [CLI tests](../tests/integration/cli.test.ts) cover refusal with default settings and simulated purchases or repeats. The original live demonstration predates this revision.                                    |
| `payments:reconcile`, `emergency:stop`, `emergency:resume`                                                        | Simulated command dispatch, [interactive checks](../tests/integration/confirmation.test.ts) and [recovery tests](../tests/recovery) using disposable stores. Approval and cancellation used simulated terminals. |
| `sandbox:down`                                                                                                    | Simulated dispatch retaining volumes. The original installation used Compose stop so exit codes remained available.                                                                                              |

## Local regression checks

The following historical results cover `44f809c`. Its starting commit `ae1be8eafa32d61027b7e5161e23ed7966fabaab` matched remote main and the [successful hosted run](https://github.com/suiee8/402x/actions/runs/50489703584).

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

- **BLOCKED** for native macOS verification on this Windows host. Independent security review remains a prerequisite for any future financial activation.
- **NOT RUN** for fresh wallet creation, a human-confirmed live approval or another payment on this installation. The original purchase is final for the demo. The prompt tests used disposable state.
- **DISABLED** for mainnet and external LLMs. No real-money transaction occurred.
