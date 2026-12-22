# 402x

402x helps developers test whether an AI agent can buy a Mumbai weather report over x402, stay within a **0.001 test USDC** limit and avoid paying twice after a lost response.

## Quickstart

Try two simulated HTTP 402 offers. The second seller quote changes by one millionth of a test USDC. Both runs stop before signing.

From a fresh checkout, use **Node.js 26.15.1** and **npm 11.21.3**. Installation needs the npm registry or a populated cache. On Windows, use `npm.cmd` if PowerShell blocks `npm`.

```sh
npm ci --ignore-scripts
npm run build
node scripts/quickstart.mjs
node scripts/quickstart.mjs --price-swap
```

```text
Offline simulation | Mumbai weather | eip155:84532
Registered: 1000 | Offered: 1000 atomic units
DRY_RUN | Exposure: 0 | Audit events: 4
Offline simulation | Mumbai weather | eip155:84532
Registered: 1000 | Offered: 1001 atomic units
PRICE_MISMATCH | Exposure: 0 | Audit events: 4
```

The [simulation](scripts/quickstart.mjs) uses a fixed plan, synthetic addresses, simulated HTTP and chain reads, and a fresh in-memory SQLite ledger. No Docker, model, account, wallet or `.env` is needed. Exposure includes spent and reserved funds. A rejection counts as a successful demo only if the ledger records the expected reason and exposure stays zero.

> [!WARNING]
> Signing is blocked and mainnet is disabled. This experiment has no independent security audit. Never supply keys, use real funds or rerun setup to recover an installation.

### See what happens after a lost response

With OpenSSL on `PATH`, run the simulated scenarios.

```sh
npm test -- tests/integration/scenarios.test.ts --reporter=verbose
```

Look for **keeps case-9 pending until explicit reconciliation**. The buyer sends one signed request and loses the response. [The test](tests/integration/scenarios.test.ts#L108-L134) checks that inspection leaves the ledger unchanged. Only explicit reconciliation records the proven payment as `PAID_DELIVERY_FAILED`. The buyer never submits a second payment.

## How it works

The [buyer](apps/buyer/src/controller.ts) accepts a narrow operator instruction. This is the input to both runs.

> Get the Mumbai demonstration weather report. You may spend up to 0.001 test USDC.

The local planner can propose the registered report or decline. The weather data is a fixture. The [challenge validator](apps/payment-service/src/challenge.ts) compares the seller’s HTTP 402 offer with the registered endpoint, token, recipient and exact price. The [spending policy](packages/policy/index.ts) separately checks the task limit, remaining daily budget and balance using integer arithmetic.

### What if the seller takes payment and the connection drops?

An unsigned discovery request can be attempted twice per task. A signed request gets **one send per authorization**. The [payment service](apps/payment-service/src/service.ts) calls [`Ledger.submitting`](packages/ledger/index.ts) before network I/O. SQLite records the nonce as sent even if the process crashes before a response arrives.

That ordering has a cost. Even a crash just before sending can tie up the budget. On a repeat, [the operator](scripts/operator.ts) returns `REVIEW_REQUIRED` for an unresolved purchase before loading the model. [Keyless inspection](apps/payment-service/src/reconciliation.ts) leaves accounting unchanged. Explicit reconciliation can record proven payment even when delivery failed. A completed purchase with delivery uses the cached report and original receipt.

Run the [restart tests](tests/recovery/restart.test.ts) to reopen SQLite at five boundaries from `SIGNING` through `SETTLED`. The [purchase tests](tests/integration/purchase.test.ts) exercise the successful path with a simulated facilitator and local HTTPS. Install OpenSSL on `PATH` for the test certificates.

```sh
npm test -- tests/recovery/restart.test.ts tests/integration/purchase.test.ts
```

See the [architecture](docs/ARCHITECTURE.md), [security controls](docs/SECURITY.md) and [terminal walkthrough](docs/DEMO.md) for the full testnet flow.

## Verification

With OpenSSL available on `PATH`, run the full local gate after installing dependencies.

```sh
npm run verify
```

This runs type checking, linting, formatting checks, compilation, disposable provisioning checks, two compiled worker exercises and the test suite with coverage. Keep generated reports local.

| Evidence                                                                                                                         | Result and scope                                                                                                                         |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [Offline verification](docs/TEST_RESULTS.md#offline-verification-at-3b21f45)                                                     | 753 tests passed across 42 files. Both four-worker exercises produced one reservation and zero signatures.                               |
| [Mutation testing](docs/PROGRESS.md#mutation-testing)                                                                            | Stryker scored 99.07% across six modules. Of 2,077 mutations, 19 survived and 23 had runtime errors.                                     |
| [Model evaluation](docs/INJECTION_EVAL.md)                                                                                       | The controller rejected 108 unauthorized inputs in each of two model evaluations before inference. Some raw model proposals were unsafe. |
| [Historical testnet receipt](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) | One transfer of 0.001 faucet test USDC at block 73782995. A cached repeat added no charge.                                               |

### Security automation

```sh
npm run test:mutation
npm run test:chaos
npm run test:drills
```

The mutation command runs the repository's [seeded checks](scripts/mutate.mjs). Full Stryker results are tracked separately. See [contributor instructions](CONTRIBUTING.md#container-checks) for isolated container checks and the hostile-seller demo.

## Operator guide

Run `node dist/scripts/operator.js --help` after building to see the entry points. If the demo cannot find `dist`, run `npm run build` from the repository root. A missing `.env` on an operator command means the CLI cannot load its configuration. Check the installation directory and use the offline quickstart for a fresh checkout.

- **Existing installation** — Follow the [existing installation procedure](docs/TESTNET_SETUP.md#existing-installation) on the original Docker engine. Keep the legacy wallet keyless. If a store is missing, stop and locate the original volumes.
- **Uncertain payment** — Stop automation and use [keyless inspection](docs/INCIDENT_RESPONSE.md). Inspection leaves accounting unchanged. An emergency stop cannot revoke a signature that already exists.
- **Unsettled authorization** — Follow the [guarded recovery procedure](docs/RELEASE_RECOVERY.md). Only an authenticated operator can request release. Both providers must confirm finalized expiry and an unused nonce. Any uncertainty keeps the hold.
- **Signing policy** — The [offline review request](docs/POLICY_SIGNING_REQUEST.md) describes the public verification material. Keep private material offline.

### One authorized live test

The historical weather purchase is complete. Keep repeats in dry-run mode and expect a cache hit with the original receipt. A new live scenario requires separate operator approval, a dedicated test installation, verified encrypted storage and the [testnet checks](docs/TESTNET_SETUP.md).

### Prepare a report for an external reviewer

Use the [offline reporting procedure](CONTRIBUTING.md#reviewer-reports) to collect and verify sanitized evidence. Review every output locally before sharing. Never send a checkout, wallet, database, raw log or signed payment header.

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
