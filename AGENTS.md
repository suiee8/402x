# Codex instructions for 402x

Read [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/PROGRESS.md](docs/PROGRESS.md) before changing the payment path. Continue from the checked-out Git history and update the handoff after a verified milestone.

Phase 1 has one verified Base Sepolia settlement. Read [test results](docs/TEST_RESULTS.md) and the [original prompt comparison](docs/HANDOFF.md#original-prompt-comparison) for verification scope. Start further implementation only when the operator requests it.

For a repeat with uncertain settlement, expect `REVIEW_REQUIRED` and a keyless inspection before any model or payment call. The inspection leaves accounting untouched. Only explicit reconciliation can apply the proof. Never use a fresh task to work around the two-attempt unpaid request limit. Development key provisioning is exclusively for a new installation. Never use it with this installation or supply wallet material to an assistant.

On resumption, check `git status -sb`, `git log -3 --oneline`, `git rev-parse HEAD` and `git ls-remote origin refs/heads/main`. Compare the full SHA with the [Phase 1 run](https://github.com/suiee8/402x/actions/workflows/phase1.yml). Documentation commits can follow the implementation checkpoint. Preserve unrelated edits.

Use [the existing installation procedure](docs/TESTNET_SETUP.md#existing-installation) on the original desktop-linux engine. Setup provisions a fresh wallet and both databases. Normal startup requires existing stores. Never run setup, wallet creation or state initialization as recovery. Follow [incident response](docs/INCIDENT_RESPONSE.md) if evidence conflicts.

Run `npm run verify` for the full offline gate, including the compiled four-worker exercise. Use `node scripts/isolation.mjs --config-only` for topology checks without starting services. With the built local image, `node scripts/check-relays.mjs` checks termination in disposable, networkless containers. The full `npm run sandbox:test` also probes the running sandbox. Verify hosted results against the pushed commit. Keep generated coverage and inventory reports local.

For approval regressions run `npm test -- tests/unit/ledger.test.ts tests/integration/confirmation.test.ts tests/concurrency/controls.test.ts`. These use disposable stores and simulated terminals. Never confirm an operation against the original ledger for a test. At the exact approval deadline the CLI must stop offering the task for continuation. The next discovery records expiry.

The v0.1.0-testnet candidate requires sealed keys for new installations. Keep the original legacy installation keyless. Never provision a missing unlock volume, run setup to migrate, or try to sign from the legacy wallet. The operator authorized pushing only the release branch and its annotated tag. Keep the tag fixed at the verified candidate. No merge, package publication, build attestation, activation or live test is authorized.

The original weather-demo-v1 purchase is complete. Reverify it with the keyless inspector and repeat it only in dry-run mode. Expect a cache hit with the same receipt. If the original ledger or seller journal is absent, stop and identify the correct Docker engine. Never recreate payment state or issue a new authorization to reproduce a successful test.

- Phase 1 uses Base Sepolia, x402 v2 exact, and faucet-issued test USDC. Keep all mainnet execution disabled.
- Default to dry-run. Before any live test, verify the persistent ledger state and the wallet identity. An unsigned challenge or an unknown outcome is insufficient evidence of settlement. Reconcile unresolved authorizations before proceeding.
- Keep wallet keys, .env, certificates, ledgers, model blobs and container volumes out of commits and agent prompts. Use the original machine's Docker volumes to resume the existing wallet and ledger.
- Use Node 26.15.1 and npm 11.21.3 with npm ci --ignore-scripts. Run type checking and unit and integration tests before enabling signing.
- Record simulated tests, read-only live checks, and live settlement separately. Commit source and sanitized handoff notes when a session ends.
