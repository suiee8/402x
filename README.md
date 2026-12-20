> **Security warning · experimental and unaudited. Mainnet is DISABLED.**
>
> Base Sepolia and faucet test USDC only. Never supply a key or seed phrase. Keep the original installation intact. This release refuses to sign with legacy plaintext wallets. Do not run setup to recover one.

# 402x

**Signing is blocked.** The [offline request](docs/POLICY_SIGNING_REQUEST.md) binds the policy and registry. The [operator guide](docs/RELEASE_RECOVERY.md) covers unresolved exposure and audit checkpoints. No release, anchor or signing key is enrolled.

A local AI planner can suggest a Mumbai weather report. A deterministic buyer checks the task, validates the x402 v2 offer and accounts for every possible charge. The planner cannot approve, sign or submit a payment. The weather data is a fixed demonstration.

## Prepare a report for an external reviewer

Use a trusted clean checkout with Node 26.15.1, npm 11.21.3, Git and Gitleaks 8.30.1 on PATH. Install and build once with `npm ci --ignore-scripts` and `npm run build`. To refresh test evidence separately, run `npm run report:tests` on a clean checkout. It runs type checking, lint and the offline Vitest suite. Its local evidence expires on a commit change, a dirty tree or a coverage file mismatch.

```sh
npm run report:generate
npm run report:generate -- --with-code
npm run report:verify
```

The second generation replaces the first and includes reviewed source excerpts. Both forms work offline. The reserved `--online` flag currently enables no lookups. Neither form starts payment services or uses a wallet. The Windows desktop-linux probe requires the pinned Node image already cached, existing stores and idle volumes. It uses read-only bind mounts, no network and an immutable SQLite connection. Do not start services during collection. Missing prerequisites or a failed probe leave ledger evidence uncollected. Never initialize stores for a report.

Use `reports/` only for these outputs. The generator checks the schema, matches Markdown against JSON, checks canaries and runs Gitleaks before publication. A failed scan removes generated outputs. Reviewed prose, dependency data and code ranges are pinned in `scripts/report*.mjs`. After edits, inspect the changes for private data, update the reviewed blob IDs and line ranges, then rerun tests. Never bypass a failed check.

Set `X402_REPORT_SKIP_STORES=1` to omit the local database probe. [Scanner captures](docs/RELEASE_RECOVERY.md#local-release-evidence) must match a clean checkout. Reports show counts only and keep missing evidence blocked.

Review every generated file locally, including all numbered parts if present. Check the revision, open evidence gaps, public addresses, transaction links and whether disclosure of financial activity is appropriate. Re-run verification immediately before sending. Use an access-controlled channel with an agreed recipient. Send only `PROJECT_STATE_REPORT.md` (or its numbered parts), `project-state.json` and, if requested, `CODE_EXCERPTS.md`. Never send the checkout, logs, test artifacts, environment files, volumes or wallet material.

## 60-second quickstart

From the repository root use Node 26.15.1, npm 11.21.3 and OpenSSL. Installation time depends on the registry. With dependencies installed, the dry run uses an in-memory ledger and simulated HTTP and RPC responses. It needs no wallet, configuration, model or Docker daemon.

```sh
npm ci --ignore-scripts
npm run build
node scripts/quickstart.mjs
```

Expect `simulation: true`, `DRY_RUN`, `priceAtomic: '1000'`, `chargedAtomic: '0'` and four audit events. The script fails if anything requests a wallet or tries to send a signed request. For a two-minute walkthrough see [the recording script](docs/DEMO.md).

## What has been demonstrated

| Evidence                                                                                                                      | Scope                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [Offline checks](docs/SPEC_COMPLIANCE.md)                                                                                     | Synthetic credentials, temporary stores, loopback HTTPS, simulated settlement, hard process kills and a separate hostile seller. |
| [Local model evaluation](docs/INJECTION_EVAL.md)                                                                              | Two actual Qwen models. The controller blocked 216 unauthorized inputs. Raw proposals were frequently unsafe.                    |
| [One historical transfer](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) | 0.001 faucet test USDC, Base Sepolia block 73782995, 2026-12-19. The repeat returned the cached report with zero extra charge.   |
| [Production decision](docs/MAINNET_RESEARCH.md)                                                                               | DISABLED. A read-only report lists the missing reviews and always returns a failing exit status.                                 |

## How the demo works

```mermaid
flowchart LR
  O[Operator] --> B[Deterministic buyer]
  B <-->|Bounded JSON| P[Planner and local Ollama]
  B --> C[Policy and payment service]
  C <--> L[(SQLite ledger and audit)]
  C --> K[Restricted testnet signer]
  K --> C
  C -->|Validated offer only| S[HTTPS seller]
  S --> F[Facilitator]
  F --> T[Base Sepolia]
  T --> I[Keyless inspector]
  I --> L
```

The following sequence describes the registered testnet flow. The quickstart stops at the quote. An unsigned discovery attempt can never prove payment.

```mermaid
sequenceDiagram
  participant B as Buyer
  participant L as Ledger
  participant S as Seller
  participant K as Signer
  participant I as Inspector
  B->>L: Check existing purchase
  alt Completed
    L-->>B: Cached report and original receipt
  else Possible previous signature
    B->>I: Inspect only
    I-->>B: Review required, no retry
  else New approved task
    B->>S: Catalog then unsigned GET
    S-->>B: 402 with one exact offer
    B->>B: Check price, chain, asset and recipient
    alt Dry run
      B-->>B: Report quote and stop
    else Explicitly authorized testnet run
      B->>L: Check approval and reserve atomically
      B->>K: Bind nonce and deadline
      K-->>B: Single EIP-3009 authorization
      B->>B: Recheck encoded payment against approval
      B->>S: One signed GET
      S-->>B: Delivery and settlement claim or failure
      B->>I: Require matching on-chain evidence
      I-->>L: Record proof or retain exposure
    end
  end
```

See [architecture](docs/ARCHITECTURE.md), [decision records](docs/adr/01-capabilities.md), [case study](docs/CASE_STUDY.md), [threat model](docs/THREAT_MODEL.md) and [residual risks](docs/RESIDUAL_RISKS.md).

## Security automation

From the quickstart checkout run these commands. The four-worker exercise, tests, mutation checks and crash recovery use temporary state. Docker with Linux containers is required for the final three commands. Use a POSIX shell or Git Bash.

```sh
npm run verify
npm run test:mutation
npm run test:chaos
npm run test:drills
docker build -f infra/ci/Dockerfile -t phase1-check:local .
MSYS_NO_PATHCONV=1 sh infra/ci/verify.sh
npm run redteam:demo
```

The Docker build verifies registry signatures. The test container has a read-only root filesystem and no external network. The hostile seller has no access to payment state. See [scanner versions, review rules and release checks](docs/RELEASE_SECURITY.md), [exact dependencies](docs/VERIFIED_DEPENDENCIES.md#version-record) and [test results](docs/TEST_RESULTS.md). Keep generated reports local.

## Resume an existing wallet

Follow the [existing installation guide](docs/TESTNET_SETUP.md#existing-installation) on the original desktop-linux engine. Check the vault, ledger and seller journal before any service starts. Missing state means stop and locate the original engine. Preserve the original volumes and keep all live flags off. The historical installation is limited to keyless checks and cached dry runs. No in-place conversion or signing with its old wallet is supported.

The original task is “Get the Mumbai demonstration weather report. You may spend up to 0.001 test USDC.” Expect `COMPLETED`, no unresolved payment and a cache hit with the same receipt, zero additional charge, 29 °C, 72% humidity and partly cloudy conditions. A cache read appends an audit event.

## One authorized live test

The historical purchase is complete. A new live scenario requires separate approval, a distinct dedicated funded test installation, verified encrypted storage and the [operator checks](docs/TESTNET_SETUP.md). Review the [policy limits](docs/SECURITY.md) before any decision. No new live scenario is part of this quickstart or release rehearsal. [Interoperability](docs/INTEROP.md) covers local SDK boundaries.

## Incident response

On `REVIEW_REQUIRED`, stop automation. Inspect without changing accounting. Never issue a replacement payment after a timeout. A halt cannot revoke a signed authorization. Follow the [runbook](docs/INCIDENT_RESPONSE.md) for emergency controls, explicit reconciliation and detached recovery. Use [private reporting](SECURITY.md) for suspected vulnerabilities.

[Handoff](docs/HANDOFF.md) · [Progress](docs/PROGRESS.md) · [Contributing](CONTRIBUTING.md) · [Apache-2.0](LICENSE)
