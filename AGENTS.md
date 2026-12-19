# Codex instructions for 402x

Read [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/PROGRESS.md](docs/PROGRESS.md) before changing the payment path. Continue from the checked-out Git history and update the handoff after a verified milestone.

- Phase 1 uses Base Sepolia, x402 v2 exact, and faucet-issued test USDC. Keep all mainnet execution disabled.
- Default to dry-run. Before any live test, verify the persistent ledger state and the wallet identity. An unsigned challenge or an unknown outcome is insufficient evidence of settlement. Reconcile unresolved authorizations before proceeding.
- Keep wallet keys, .env, certificates, ledgers, model blobs and container volumes out of commits and agent prompts. Use the original machine's Docker volumes to resume the existing wallet and ledger.
- Use Node 26.15.1 and npm 11.21.3 with npm ci --ignore-scripts. Run type checking and unit and integration tests before enabling signing.
- Record simulated tests, read-only live checks, and live settlement separately. Commit source and sanitized handoff notes when a session ends.
