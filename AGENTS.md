# Codex instructions for 402x

Read [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/PROGRESS.md](docs/PROGRESS.md) before changing the payment path. Continue from the checked-out Git history and update the handoff after a verified milestone.

The Phase 1 demonstration and incident recovery exercise are verified. See the [original prompt comparison](docs/HANDOFF.md#original-prompt-comparison) for the remaining documentation and verification gaps. Start further implementation only when the operator requests it.

The original weather-demo-v1 purchase is complete. Reverify it with the keyless inspector and repeat it only in dry-run mode. Expect a cache hit with the same receipt. If the original ledger or seller journal is absent, stop and identify the correct Docker engine. Never recreate payment state or issue a new authorization to reproduce a successful test.

- Phase 1 uses Base Sepolia, x402 v2 exact, and faucet-issued test USDC. Keep all mainnet execution disabled.
- Default to dry-run. Before any live test, verify the persistent ledger state and the wallet identity. An unsigned challenge or an unknown outcome is insufficient evidence of settlement. Reconcile unresolved authorizations before proceeding.
- Keep wallet keys, .env, certificates, ledgers, model blobs and container volumes out of commits and agent prompts. Use the original machine's Docker volumes to resume the existing wallet and ledger.
- Use Node 26.15.1 and npm 11.21.3 with npm ci --ignore-scripts. Run type checking and unit and integration tests before enabling signing.
- Record simulated tests, read-only live checks, and live settlement separately. Commit source and sanitized handoff notes when a session ends.
