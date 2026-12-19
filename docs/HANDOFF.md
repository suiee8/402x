# 402x Phase 1 checkpoint

This repository holds the Windows workspace checkpoint for the secure Base Sepolia buyer and seller. Phase 1 is still under development. The prior workspace has the original local runtime state.

## Verified before the handoff

- Reviewed the x402 2.34.0 SDK and confirmed v2 exact support for Base Sepolia on the public facilitator.
- The isolated seller and the restricted relays started. The keyless inspector fetched a genuine HTTPS 402 and checked the live USDC contract and buyer balance.
- Circle funded the dedicated test wallet with 20 test USDC. The last observed ledger was idle, with zero exposure and no recorded purchase. No live buyer settlement was verified.
- The initial two offline integration tests passed, including real SDKs over local HTTPS with a controlled facilitator and replay rejection. More tests and code were added after that run. Re-run the current suite.
- Earlier npm, package signature, OSV and base container checks passed. Repeat scans for the final application.

## Resume here

1. Open this checkout in Codex under the intended ChatGPT Business workspace. Read AGENTS.md and docs/PROGRESS.md.
2. Finish current type checking and tests. Follow up on the test directories, isolation check, lockfile validation, SBOM commands, CI and user documentation in the original build prompt. Several scripts in package.json already name tools or test groups whose implementation still needs completion.
3. On the same Windows machine, start Docker Desktop and inspect the existing x402-phase1 volumes. The ignored .env from the previous checkout holds local operator configuration. Use setup to recover public addresses from the existing volumes or copy the local .env directly between the two local checkouts after verifying it contains public settings only. Never add it to Git.
4. Check the downloaded Ollama image and model, verify the pinned local model and complete the no-signing walkthrough. Recheck audit integrity, unresolved authorizations, caps and restricted egress.
5. Run one authorized live Base Sepolia purchase only after those gates pass. Verify the chain receipt and repeat the immutable resource request to show it returns the cached result. Update this handoff with sanitized test evidence and the public transaction link.

Git preserves code, commits and this handoff across seats. The previous task conversation, uncommitted work and local payment state are separate. Keep the original machine for the existing funded wallet and transaction ledger. Every new Codex task should start from the latest pushed commit and this file.
