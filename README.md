# 402x

**A local AI agent for testing x402 payments on Base Sepolia.** A language model can propose a purchase. Deterministic TypeScript code checks the offer, enforces the spending limit and verifies settlement.

The project uses one fixed example, a Mumbai weather report priced at **0.001 test USDC**. The weather data is a fixture. The engineering question is what happens if the seller changes the price, the model suggests an unauthorized action, or the connection drops after a payment may have gone through.

> [!WARNING]
> **Signing is blocked. Mainnet is disabled.** This experimental project has not had an independent security audit. Use the simulation below. Never provide private keys or recovery phrases, fund the demo with real assets, or initialize an existing installation to recover missing data.

[Quickstart](#quickstart) · [How it works](#how-it-works) · [Verification](#verification) · [Operator guide](#operator-guide) · [Documentation](#documentation)

## Quickstart

Use **Node.js 26.15.1**, **npm 11.21.3** and Git. Run these commands from the repository root in a fresh checkout. Dependency installation needs access to the npm registry or a populated cache.

```sh
npm ci --ignore-scripts
npm run build
node scripts/quickstart.mjs
```

On Windows PowerShell, use `npm.cmd` if script execution is restricted. After installation the [simulation](scripts/quickstart.mjs) runs offline with an in-memory ledger, a fixed plan and simulated HTTP and blockchain responses. It needs no Docker daemon, model, wallet or personal configuration.

```text
{
  simulation: true,
  network: 'eip155:84532',
  mode: 'DRY_RUN',
  priceAtomic: '1000',
  chargedAtomic: '0',
  auditEvents: 4
}
```

The seller quoted 1,000 millionths of a test USDC. The buyer validated the offer and stopped before reserving funds. The script fails if the flow requests a wallet or attempts a signed submission.

## How it works

In x402, an HTTP `402 Payment Required` response describes the payment a seller will accept. The buyer checks that offer against the operator's original task and the registered resource. A seller's success response alone cannot prove settlement.

```mermaid
flowchart TD
  A[Operator task] --> B[Buyer and executor]
  B -->|Bounded task| C[Local planner]
  C -->|Resource proposal| B
  B --> D[Payment service]
  D <-->|Catalog and HTTP 402 offer| E[HTTPS seller]
  D --> F{Policy checks pass?}
  F -->|No| G[Reject and audit]
  F -->|Dry run| H[Return quote and stop]
  F -->|Authorized testnet flow| I[Reserve in SQLite]
  I --> J[Restricted signer]
  J -->|One signed request per attempt| E
  E --> K[Facilitator]
  K --> L[Base Sepolia]
  L -->|Independent RPC observations| M[Verify receipt and nonce]
  M --> N[Record settlement or retain the hold]
```

The diagram includes the testnet design. The quickstart uses the dry-run branch. The signing branch requires separate authorization and remains blocked in this checkout.

| Boundary        | Enforced behavior                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Planner         | Can propose the registered resource or decline. Has no wallet access or approval authority.                                           |
| Offer           | Must match the endpoint, HTTP method, network, token, recipient and exact price.                                                      |
| Budget          | SQLite serializes reservations. Only one may remain open, including across UTC midnight.                                              |
| Submission      | A single attempt binds the authorization to a nonce and deadline. A timeout never triggers a second signed send.                      |
| Settlement      | Independent readers check the receipt, transfer, authorization event and nonce use. Uncertain outcomes keep their reservation.        |
| Repeat purchase | A completed request returns the cached delivery and original receipt. An uncertain request returns `REVIEW_REQUIRED` before planning. |

See the [architecture](docs/ARCHITECTURE.md) and [security controls](docs/SECURITY.md) for trust boundaries, limits and recovery rules.

## Verification

With OpenSSL available on `PATH`, run the full local gate after installing dependencies.

```sh
npm run verify
```

This runs type checking, linting, formatting checks, compilation, disposable provisioning checks, two compiled worker exercises and the test suite with coverage. Keep generated reports local.

| Evidence                                                                                                                         | Result and scope                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [Local verification at `8ff9b91`](docs/HANDOFF.md#ledger-and-error-handling-at-8ff9b91)                                          | 670 tests across 40 files passed. Both worker exercises retained one reservation with zero signatures.            |
| [Mutation testing](docs/PROGRESS.md#mutation-testing)                                                                            | All 57 mutations in the selected hardening changes were caught. The last full Stryker run used an older revision. |
| [Model evaluation](docs/INJECTION_EVAL.md)                                                                                       | The controller rejected 216 unauthorized inputs across two local models. Some raw model proposals were unsafe.    |
| [Historical testnet receipt](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) | One transfer of 0.001 faucet test USDC at block 73782995. A cached repeat added no charge.                        |

### Security automation

```sh
npm run test:mutation
npm run test:chaos
npm run test:drills
```

The mutation command runs the repository's [seeded checks](scripts/mutate.mjs). Full Stryker results are tracked separately. See [contributor instructions](CONTRIBUTING.md#container-checks) for isolated container checks and the hostile-seller demo.

## Operator guide

- **Existing installation** — Follow the [existing installation procedure](docs/TESTNET_SETUP.md#existing-installation) on the original Docker engine. Keep the legacy wallet keyless. If a store is missing, stop and locate the original volumes.
- **Uncertain payment** — Stop automation and use [keyless inspection](docs/INCIDENT_RESPONSE.md). Inspection leaves accounting unchanged. An emergency stop cannot revoke a signature that already exists.
- **Unsettled authorization** — Follow the [guarded recovery procedure](docs/RELEASE_RECOVERY.md). Only an authenticated operator can request release. Both providers must confirm finalized expiry and an unused nonce. Any uncertainty keeps the hold.
- **Signing policy** — The [offline review request](docs/POLICY_SIGNING_REQUEST.md) describes the public verification material. Keep private material offline.

### One authorized live test

The historical weather purchase is complete. Keep repeats in dry-run mode and expect a cache hit with the original receipt. A new live scenario requires separate operator approval, a dedicated test installation, verified encrypted storage and the [testnet checks](docs/TESTNET_SETUP.md).

### Prepare a report for an external reviewer

Use the [offline reporting procedure](CONTRIBUTING.md#reviewer-reports) to collect and verify sanitized evidence. Review every output locally before sharing. Never send a checkout, wallet, database, raw log or signed payment header.

## Repository layout

| Path                                                        | Responsibility                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------- |
| [`apps/buyer`](apps/buyer)                                  | Task validation, operator interaction and execution               |
| [`apps/planner`](apps/planner)                              | Local model integration and structured proposals                  |
| [`apps/payment-service`](apps/payment-service)              | Offer validation, authorization and settlement verification       |
| [`apps/seller`](apps/seller)                                | Demo resource, payment challenge and seller journal               |
| [`packages`](packages)                                      | Shared policy, ledger, audit, network, wallet and validation code |
| [`config`](config) and [`migrations`](migrations)           | Public policy, resource registry and database schema              |
| [`infra`](infra), [`scripts`](scripts) and [`tests`](tests) | Isolation, automation, verification and recovery exercises        |

## Documentation

| Goal                   | Start here                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Understand the design  | [Case study](docs/CASE_STUDY.md) · [Architecture decisions](docs/adr/01-capabilities.md) · [Interoperability](docs/INTEROP.md)       |
| Run a demonstration    | [Terminal walkthrough](docs/DEMO.md) · [Testnet setup](docs/TESTNET_SETUP.md)                                                        |
| Review security        | [Threat model](docs/THREAT_MODEL.md) · [Security case](docs/SECURITY_CASE.md) · [Residual risks](docs/RESIDUAL_RISKS.md)             |
| Check release evidence | [Test record](docs/TEST_RESULTS.md) · [Release checks](docs/RELEASE_SECURITY.md) · [Mainnet restrictions](docs/MAINNET_CHECKLIST.md) |
| Continue development   | [Progress](docs/PROGRESS.md) · [Engineering handoff](docs/HANDOFF.md) · [Changelog](CHANGELOG.md)                                    |

## Contributing and security

Read [Contributing](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report suspected vulnerabilities through the [private reporting process](SECURITY.md). Keep sensitive details out of public issues and pull requests.

Licensed under [Apache License 2.0](LICENSE).
