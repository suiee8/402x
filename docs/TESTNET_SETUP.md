# Base Sepolia operating guide

> [!WARNING]
> For a local simulation, use the [wallet-free quickstart](../README.md#quickstart). The original installation is limited to keyless checks and cached dry runs. Never run fresh setup on it. Signing is blocked pending [offline policy review](POLICY_SIGNING_REQUEST.md).

## Prerequisites

Use Node 26.15.1, npm 11.21.3, Git, OpenSSL, Gitleaks and Docker with Compose v2 and Linux containers. Ollama runs inside Compose. OSV-Scanner and Trivy provide additional scans. Check [the tool pins](VERIFIED_DEPENDENCIES.md). Run npm from the repository root on the host. Windows PowerShell can use npm.cmd and the Git for Windows OpenSSL binary. Linux and macOS use a POSIX shell with OpenSSL on PATH. The native macOS workflow uses Homebrew OpenSSL 3. To select it locally, run `export PATH="$(brew --prefix openssl@3)/bin:$PATH"`.

```sh
node --version
npm --version
docker context show
docker volume ls --filter name=x402-phase1
npm ci --ignore-scripts
npm run verify
git config core.hooksPath .githooks
```

## Existing installation

**Original legacy wallet.** This candidate accepts only sealed records for signing. Keep this installation in dry-run mode for keyless inspection and the cached report. It predates the unlock volume. Never create an unlock volume by hand, convert the wallet, switch engines to generate another identity or run setup to fill missing state. If Compose requires an absent volume, stop and investigate the selected service and engine.

**New encrypted installations.** In addition to the stores below, protect the separate `x402-phase1_unlock` volume. Only initial provisioning may create it. The signing service mounts the secret and encrypted buyer record read-only. Losing either prevents signing. The receiving archive also requires the unlock material. Keep backups separately protected. See [storage details](SECURITY.md#encrypted-storage-and-signing).

The original machine uses desktop-linux. Check the vault, offline receiver, trust, TLS, ledger, seller-db and models volumes. If any are missing or the public identities differ, stop and find the original engine. Never use setup as recovery. After an update, build the runtime against the compiled source before running the operator controls.

```sh
docker compose --env-file .env -f infra/compose.yaml build seller
npm run config:validate
npm run payments:status
npm run audit:verify
npm run sandbox:up
npm run sandbox:test
npm run doctor
npm run payments:verify
npm run buyer:dry-run
npm run budget:status
npm run audit:alerts
```

Verify each result before advancing. For the original purchase expect COMPLETED, the [recorded receipt](HANDOFF.md), zero pending exposure, one signature, one submission and one settlement. The cached example is Mumbai, 29 °C, 72% humidity, partly cloudy. A cache read appends an event. The daily budget resets at UTC midnight. To stop services while retaining named volumes run `npm run sandbox:down`.

To retain the stopped containers for inspection as well as their volumes, run `docker compose --env-file .env -f infra/compose.yaml stop seller ollama rpc-relay witness-relay facilitator-relay`. The relay shutdown allowance is 40 seconds. Inspect exit codes with `docker compose --env-file .env -f infra/compose.yaml ps -a`. An idle relay should exit with code 0. Investigate forced termination before assuming a payment completed.

## Fresh, dedicated installation only

1. Start with the committed template and an unused installation. Run `npm run setup` once. It builds isolated initialization roles, writes the two public addresses locally, creates both empty stores and pins a local certificate. The individual provisioning commands are `npm run wallet:create:testnet` and `npm run setup:certs`. Use the combined command for a fresh installation. If provisioning stops partway, preserve all volumes and inspect local state before taking further action.
2. Obtain Base Sepolia test USDC using only the buyer public address at the [Circle faucet](https://faucet.circle.com/). The facilitator submits the transfer. Keep the receiving key offline. The doctor reads the on-chain token balance in atomic units.
3. Select qwen2.5:0.5b on constrained hosts or qwen2.5:1.5b with sufficient memory. Run `npm run model:pull`, then `npm run sandbox:up`. The latter starts the seller, relays and model. `npm run seller:start` starts only the seller and relays.
4. Check isolation, doctor, status and audit. A fresh `npm run buyer:dry-run` should report DRY_RUN at 1000 atomic units. A separately authorized first purchase requires the checks in the [README](../README.md#one-authorized-live-test). A completed installation always follows the existing-installation path.
5. If a lower threshold requires approval, inspect the purchase and expiry. In a dedicated testnet-mode operator shell, run `npm run payments:approve -- BINDING` with the exact returned binding. Review the payment terms and remaining budget, then type `APPROVE` only if they match. Redirection and generic answers are rejected. Continue the original request within its deadline. The single-use approval expires at the earlier of 90 seconds or the task deadline. Never repeat a payment after submission.

The doctor checks the public profile, ledger health, chain and balance, seller health and challenge, then warms the pinned model. It deliberately has no wallet. Before any separately authorized signing, also confirm encrypted storage availability, wallet binding, no unresolved exposure, correct clock and sufficient test balance. These final checks remain enforced in the payment path. Doctor success alone is insufficient authorization.

The status field `state` reports the last durable transition. The `approval` field reports whether a current grant or request is available. At expiry this field becomes null, even if the last stored state is `APPROVED` or `APPROVAL_PENDING`. The next permitted discovery records expiry. A new request above the threshold needs a new binding. For practice, run `npm test -- tests/integration/confirmation.test.ts` with disposable test state.

### Local development fallback for a new installation

Default setup generates a dedicated identity in an isolated container. For development only, an operator who already manages an unused, dedicated Base Sepolia test key can supply it once to the fresh initializer. Build first with `npm run build`. Have a trusted local secret manager launch `node scripts/setup.mjs dev` with process-scoped `BUYER_PRIVATE_KEY` and the independently checked public `X402_DEV_BUYER_ADDRESS`. Keep `WALLET_SECRET_FILE` unset. The normal installation needs neither variable.

Never type a key into a command, use a primary wallet, store a key in a project file, or put these values in Compose, CI or chat. The initializer removes the variables before spawning children, checks the claimed public identity in the networkless wallet role and refuses existing stores. A host administrator can inspect process memory. Prefer the default generated identity. All subsequent signing still requires the protected vault and the registered buyer. This option must never be used to recover or replace an existing installation.

### Platform notes

Run npm commands on the host. The CLI invokes Docker Compose for the seller, relays, model, inspector and payment service. On Windows use PowerShell and Docker Desktop in Linux container mode. On Linux use Docker Engine with Compose v2. On macOS use Linux containers with Docker Desktop and ensure OpenSSL with `req -addext` support is on PATH. The POSIX commands are shared. The hosted macOS job runs the offline suite. Docker Desktop operation is separate.

The [Base network settings](https://docs.base.org/get-started/connect-to-base) and [Circle testnet contract registry](https://developers.circle.com/stablecoins/usdc-contract-addresses) identify the network and token. Ordinary facilitator settlement requires no buyer-sent gas transaction. If a separately verified testnet operation ever requires gas, use only a free Base Sepolia test ETH faucet listed in [Base's funding guide](https://docs.base.org/get-started/get-funds). Do not buy or bridge assets.

### Offline command index

`npm run verify` combines `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, the compiled integrity exercises and `npm run test:coverage`. Use `npm run test` for the complete suite without coverage. For targeted diagnostics run `npm run test:unit`, `npm run test:integration`, `npm run test:adversarial`, `npm run test:concurrency` or `npm run test:recovery`. These exercises use disposable state.

`npm run security:check` includes lock verification, `npm run security:audit`, `npm run security:osv` and `npm run security:secrets`. The first two scanners need public metadata. `npm run security:image` checks high and critical vulnerabilities in the current local build. Use [the release procedure](RELEASE_SECURITY.md) for all severities and full Git history.

### Where commands run

| Host command                                                                           | Isolated operation                                                                                                                                                    |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run model:pull`                                                                   | Fetch and verify the configured manifest and layers. The downloader has no wallet.                                                                                    |
| `docker compose --env-file .env -f infra/compose.yaml exec -T ollama /bin/ollama list` | List the models in the running local instance. The doctor also checks the selected model digest.                                                                      |
| `npm run dashboard`, `npm run ledger:integrity`                                        | Read a consistent policy, budget, purchase, alert and audit snapshot or run the complete ledger checks.                                                               |
| `npm run payments:status`, `npm run budget:status`, `npm run audit:verify`             | Read the ledger through the offline operator role.                                                                                                                    |
| `npm run doctor`, `npm run payments:verify`                                            | Use the keyless inspector for chain reads. The doctor also checks the seller and model.                                                                               |
| `npm run buyer:dry-run`                                                                | Use the planner and either the inspector for discovery or the offline role for a completed purchase.                                                                  |
| `npm run buyer:testnet`, `npm run test:e2e:testnet`                                    | Only a separately authorized testnet invocation can enter the payment container for a fresh purchase. The duplicate check uses only the offline role for cached data. |

The seller, payments and model run in Linux containers on each supported host. Linux CI exercises the shipping images. Native macOS CI uses simulated services. On macOS choose Docker Desktop with Linux containers, use the POSIX commands, and check `openssl req -help` for `-addext`. A release checker on another host should use the offline suite. Do not copy the original wallet or start a replacement payment.

## Troubleshooting

| Symptom                                          | Action                                                                                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing store, changed identity or invalid audit | Stop. Verify Docker context and original volumes. Preserve the databases.                                                                   |
| Chain ID, token metadata or nonce mismatch       | Halt. Check trusted configuration and independent chain evidence.                                                                           |
| RPC connection timeout or stale head             | Check status first. Inspect relay health, host clock, DNS and public service availability. Use the keyless inspector for the recorded hash. |
| Unsupported facilitator or missing receipt       | Stop sending. Reconcile outstanding authorizations using the incident guide.                                                                |
| Model timeout or mismatch                        | Verify memory, approved tag and pinned layers. Use the smaller model before starting a new task.                                            |
| Certificate error                                | Check the local clock and trust volume. Coordinate any necessary rotation directly with the operator. Keep TLS verification enabled.        |

Use [incident response](INCIDENT_RESPONSE.md) when an outcome is uncertain. Local hardware, power, downloads and free-service availability are practical constraints. The demo needs no paid service, mainnet assets or automatic funding.
