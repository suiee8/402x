# 402x

> **SECURITY WARNING — NOT AUDITED**
>
> This software is experimental and has not undergone an independent professional security audit. Use Base Sepolia testnet and faucet-issued test USDC during development. Never use your primary wallet or seed phrase. Mainnet payments involve real financial risk. Use only a dedicated low-balance wallet and small funds after every security gate has passed. Mainnet is disabled.

A local x402 v2 buyer and seller for Base Sepolia. The demo buys a fixed Mumbai weather report using faucet-issued test USDC. The planner runs locally with Ollama. The payment service enforces the spending policy.

## How the demo works

```mermaid
flowchart LR
  Operator --> Controller
  Controller <-->|Bounded JSON| Ollama
  Controller --> Policy[Policy and ledger]
  Policy -->|Approved testnet task| Signer
  Signer -->|One signed request| Seller
  Seller --> Facilitator --> Base[Base Sepolia]
  Base --> Inspector --> Controller
```

The local model selects a registered resource ID. The seller returns an HTTP 402 challenge. The buyer checks the exact offer, reserves budget and permits one EIP-3009 authorization. The facilitator submits the transfer. The buyer checks the USDC events and consumed nonce independently before summarizing the weather. The planner has no signing interface or wallet mount. The only supported network is Base Sepolia, chain 84532.

See [architecture](docs/ARCHITECTURE.md), [setup and troubleshooting](docs/TESTNET_SETUP.md), [policy settings](docs/SECURITY.md), [threat model](docs/THREAT_MODEL.md), [test results](docs/TEST_RESULTS.md), [incident response](docs/INCIDENT_RESPONSE.md) and [disabled migration plan](docs/MAINNET_CHECKLIST.md).

The [live Base Sepolia test](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) settled 0.001 test USDC on 2026-12-19. The duplicate returned the cached report with no extra payment. On the original machine, follow the resume path below and use dry-run for the report. For a section-by-section review, see the [Phase 1 audit](docs/PHASE1_AUDIT.md).

Read [the handoff](docs/HANDOFF.md) for the last verified state and the specific work to resume. [Dependency verification](docs/VERIFIED_DEPENDENCIES.md) records the upstream references and versions.

Use Node 26.15.1 and npm 11.21.3. To check the workspace without signing, run:

```sh
npm ci --ignore-scripts
npm run verify
```

The project pins all five x402 packages to 2.34.0, viem to 2.58.14, Express to 5.3.0, Zod to 4.6.7 and TypeScript to 6.0.3. The [version table](docs/VERIFIED_DEPENDENCIES.md#version-record) explains compiler compatibility. Use the [test record](docs/TEST_RESULTS.md) to distinguish simulations, cached reads and the single live demonstration.

## Resume an existing wallet

Use the same Docker engine and the original named volumes. Inspect them before starting any services. A missing vault, ledger or seller journal is a stop condition. Never run Compose with `down -v`, reset Docker, or start a fresh ledger to retry a payment.

```sh
docker volume ls --filter name=x402-phase1
npm run build
docker compose --env-file .env -f infra/compose.yaml build seller
npm run config:validate
npm run payments:status
npm run audit:verify
npm run sandbox:up
npm run sandbox:test
npm run doctor
npm run payments:verify
npm run buyer:dry-run
```

Keep `.env` local with `EXECUTION_MODE=dry-run`, `ENABLE_LIVE_TESTNET_TESTS=false`, `ENABLE_EXTERNAL_LLM=false` and `ENABLE_MAINNET=false`. The profile accepts only Base Sepolia, chain 84532. The public addresses in the file must match the original wallet and ledger. The wallet and offline receiving key live in separate Docker volumes. Only the isolated payment service gets the buyer key at runtime.

### Read the result

The built-in request is “Get the Mumbai demonstration weather report. You may spend up to 0.001 test USDC.” The cached output from the original installation includes these values.

```text
Mumbai demonstration weather (29 °C, 72% humidity, Partly cloudy)
{
  "status": "CACHE_HIT",
  "network": "eip155:84532",
  "chargedThisRun": "0",
  "receipt": "https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9",
  "remainingTestUSDC": "0.099"
}
```

The remaining allowance shown here is for the settlement day. The first successful purchase reports `CONFIRMED` and a charge of `0.001 test USDC`. Completed requests use the offline ledger role. Missing cached data stops the request. Never reset payment state to obtain another demonstration.

For the original installation expect `COMPLETED`, `unresolved: false`, no approval, and a successful keyless receipt check. The cached report shows Mumbai, 29 °C, 72% humidity and partly cloudy conditions. Look for `CACHE_HIT`, `chargedThisRun` equal to `0` and the original receipt URL. Each cache read adds an audit event. Run `npm run budget:status` for the UTC day's remaining allowance and `npm run audit:log` for the local history.

Open the [transaction on Base Sepolia BaseScan](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9). Compare the successful transaction, block 73782995 and the USDC **transfer** from the configured buyer to the seller for 0.001 test USDC. The facilitator may appear as transaction sender. Run `npm run payments:verify` to check the matching authorization and receipt independently of the seller.

If the public RPC times out, check payment status, relay health, host time and connectivity before repeating the keyless check. If facilitator support fails, keep signing disabled. Follow [troubleshooting](docs/TESTNET_SETUP.md#troubleshooting) and preserve the existing ledger.

## New testnet installation

Install Docker with Linux containers and Compose v2, Node, npm, Git, OpenSSL and Gitleaks. After the offline checks, use `git config core.hooksPath .githooks`. On a new installation, run `npm run setup` once to create the disposable test wallet and pinned local TLS certificate. The setup prints public addresses. Fund only the buyer through the [Circle testnet faucet](https://faucet.circle.com/) with Base Sepolia USDC. No purchased tokens, hosted model, subscription or mainnet funds are required.

Choose one pinned local model in `.env` before pulling. Use `OLLAMA_MODEL=qwen2.5:0.5b` on a memory-constrained host or `OLLAMA_MODEL=qwen2.5:1.5b` on a larger machine. The downloader verifies the manifest and every layer. Changes require rerunning the model pull and rebuilding the sandbox. Avoid changing configuration while a payment is pending.

```sh
npm run model:pull
npm run sandbox:up
npm run sandbox:test
npm run doctor
npm run buyer:dry-run
```

The doctor checks the pinned USDC contract, seller challenge, buyer balance, audit chain and local model. The [Ollama preload](https://docs.ollama.com/faq#how-can-i-preload-a-model-into-ollama-to-get-faster-response-times) has a separate five-minute limit. A fresh dry run checks the exact 1,000 atomic unit offer without the wallet. A completed purchase returns the cached report. The data is a fixed example, not a live weather observation.

Use `npm run seller:start` for the HTTPS seller and its relays alone. The full sandbox includes Ollama. Setup requires local storage, memory, electricity and internet access to free public endpoints. Performance and availability depend on the host and those services. The [security controls](docs/SECURITY.md#authority-and-configuration) explain how to lower limits and validate the settings. Keep defaults for the recorded demonstration.

## One authorized live test

Fresh installations only. The original machine already completed this purchase. Use the resume procedure above for its cached result.

Review `npm run payments:status` first. For a fresh test require an empty, unhalted ledger, zero exposure and no pending approval. The demo costs 0.001 faucet USDC. The default request ceiling is 0.01, the UTC daily cap is 0.1 and payments above 0.005 require approval. There is one immutable resource per ledger. A repeat should return the same transaction with zero further spend.

Use process-only opt-in. On PowerShell the following starts a child process and leaves the parent shell in dry-run mode.

```powershell
pwsh -NoProfile -Command '$env:EXECUTION_MODE="testnet"; $env:ENABLE_LIVE_TESTNET_TESTS="true"; npm run test:e2e:testnet'
```

On a POSIX shell use `EXECUTION_MODE=testnet ENABLE_LIVE_TESTNET_TESTS=true npm run test:e2e:testnet`.

The separate `npm run buyer:testnet` command runs a single buyer task in explicitly selected testnet mode. It can authorize spending. The end-to-end command adds a second opt-in, balance checks, a cache repeat and a receipt check. Use only `npm run buyer:dry-run` to repeat the completed purchase on the original machine.

Verify with `npm run payments:verify`, `npm run payments:status` and `npm run audit:verify`. Check for a confirmed receipt, one signature, one submission, one settlement and no unresolved authorization. The buyer independently checks the USDC transfer and consumed nonce over the Base Sepolia public RPC. That RPC remains a trust dependency.

The default test suite uses synthetic identities and simulated settlement. Only the separately authorized testnet command above can exercise the complete live test. Future real-money work requires the independent [migration gates](docs/MAINNET_CHECKLIST.md) and is disabled in this repository.

## Incident response

If a repeat returns `REVIEW_REQUIRED` (exit code 2), inspect its status and reason. The CLI has stopped before planning or signing. An unsigned reservation needs local review. For an uncertain authorization, the inspector looks for on-chain proof without changing accounting. Even a confirmed transfer cannot recover missing weather data. Preserve the reservation until explicit reconciliation.

Run `npm run emergency:stop` to block new spending. A signed authorization may still settle. Inspect `npm run audit:log` locally. Cancel only an unsigned reservation through `npm run payments:cancel`.

If signing may have started, use `npm run payments:reconcile`. The keyless inspector reads the chain and can update the local ledger. If the seller's transaction hash is missing or fails verification, the inspector looks up the original authorization nonce. It requires a confirmed receipt for the exact payment and a consumed nonce. Missing or ambiguous proof keeps the reservation locked. A verified payment without a validated delivery ends in `PAID_DELIVERY_FAILED`. Never resubmit after a timeout or failed delivery.

Resume interactively with `npm run emergency:resume` only after resolving the cause. Stop services with `npm run sandbox:down` to retain volumes. To rehearse recovery offline, run `npm run test:recovery`. The tests use temporary databases, simulated chain responses and disposable identities.

## Security automation

Run `npm run verify` for the local build, lint, formatting, type checks, worker race and coverage suite. Use `npm run security:audit`, `npm run security:osv`, `npm run security:secrets`, `npm run security:image` and `npm run security:sbom` for the scanner and inventory checks. Inspect spending with `npm run budget:status` and exceptions with `npm run audit:alerts`.

`npm run security:check` combines the lockfile, registry, OSV and secret checks. The image gate checks high and critical findings. The [previous scan](docs/TEST_RESULTS.md#security-scans) covered the retired Debian runtime. The [runtime comparison](docs/TEST_RESULTS.md#runtime-alternatives-and-six-disputes) covers the current Wolfi images and an Alpine candidate. The [Debian GCC 16 check](docs/TEST_RESULTS.md#debian-gcc-16-package-and-header-verification) verifies a patched development header. Both alternatives are limited to testing. Nine records remain open and six are disputed. Keep financial activation disabled.

Use `npm run test` for the offline suite without coverage. For a narrower check use `npm run test:unit`, `npm run test:integration`, `npm run test:adversarial`, `npm run test:concurrency` or `npm run test:recovery`. The full gate runs `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`, the compiled worker tests and `npm run test:coverage`. The live sandbox probes also check clean shutdown of two disposable relays without mounting payment state.

Pushes to main and pull requests run [the security workflow](.github/workflows/phase1.yml). Windows and macOS run the native suite. Linux scans history with Gitleaks, builds the isolated test image and checks the shipping images. Its package installation needs the public registry. The Linux suite runs without networking. Native tests use local fixtures. No job starts the payment sandbox. Keep the GitHub Actions paid budget blocked at zero. Review [Dependabot updates](.github/dependabot.yml) manually, especially coordinated SDK versions, Node pins and image digests. Neither automerging nor deployment is configured.

To reproduce the Linux checks locally, use Docker and a POSIX shell from the repository root. On Windows, Git Bash can run the shell script with MSYS path conversion disabled.

```sh
docker build -f infra/ci/Dockerfile -t phase1-check:local .
MSYS_NO_PATHCONV=1 sh infra/ci/verify.sh
```

## Continue in Codex

Open this folder in a workspace with repository access. Start the task with “Read AGENTS.md and docs/HANDOFF.md and continue Phase 1 from the latest checkpoint.” Git carries the source and handoff. The conversation, ignored configuration and original Docker volumes stay separate. A cloud checkout can run offline tests. Use the original local machine for payment verification.
