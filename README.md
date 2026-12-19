# 402x

A local x402 v2 buyer and seller for Base Sepolia. The demo buys a fixed Mumbai weather report using faucet-issued test USDC. The planner runs locally with Ollama. The payment service enforces the spending policy.

> **Not audited. Use only a dedicated, low-balance testnet wallet. Keep mainnet disabled.**

Phase 1 is in progress. Read [the handoff](docs/HANDOFF.md) for the last verified state and the specific work to resume. [Dependency verification](docs/VERIFIED_DEPENDENCIES.md) records the upstream references and versions.

Use Node 26.15.1 and npm 11.21.3. To check the workspace without signing, run:

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

To continue from another ChatGPT seat, select the intended Business workspace and open this local checkout in Codex. For Codex Cloud, authorize this specific private repository in the workspace's GitHub connection and add it to the environment. Start the task with: “Read AGENTS.md and docs/HANDOFF.md and continue Phase 1 from the latest checkpoint.” Git carries the source and handoff. Keep local Docker volumes and ignored configuration on the original machine for the funded wallet and ledger.
