# 402x Phase 1 checkpoint

This Windows checkout uses the original x402-phase1 Docker volumes. Phase 1 is still under development. Mainnet stays disabled.

## 2026-12-19 preflight checkpoint

- The pinned 1.5B model took 151 seconds to load and also timed out during inference under Windows memory pressure. The ledger remained empty. The operator now preloads the model before starting the task deadline. Authorizations are still limited to 60 seconds.
- Local public configuration now selects qwen2.5:0.5b explicitly. The 398 MB model passed the manifest and layer checks. No automatic model fallback is enabled. Type checking, build, lint and 225 offline tests passed. Both wallet balances were read at Base Sepolia block 73780398, with 20 test USDC for the buyer and zero for the seller.

- Recovered the original buyer and seller identities. Both match the local public configuration. The buyer ledger had one valid initialization record, no outstanding authorization and zero exposure. The seller journal was empty.
- Reverified all model layers. The pinned Ollama image lists Qwen 2.5 1.5B after setup creates the required manifests-v2 directory before mounting the store read-only. Compose restrictions and live inspector/planner isolation probes passed.
- A clean install, TypeScript checks, compilation and 220 offline tests passed. These include races between SQLite connections, restart recovery, network restrictions and receipt validation. The lock check verified 272 registry integrity pins and the local CycloneDX report was generated.
- No payment was made during this checkpoint. Run the doctor, dry run and model checks before the live test. Always inspect the current ledger first.

## Verified before the handoff

- Reviewed the x402 2.34.0 SDK and confirmed v2 exact support for Base Sepolia on the public facilitator.
- The isolated seller and the restricted relays started. The keyless inspector fetched a genuine HTTPS 402 and checked the live USDC contract and buyer balance.
- Circle funded the dedicated test wallet with 20 test USDC. The last observed ledger was idle, with zero exposure and no recorded purchase. No live buyer settlement was verified.
- Clean npm installation, strict type checking, compilation and all 174 current offline tests passed in the 402x checkout. The HTTPS integration test drives both real SDKs with a controlled facilitator and rejects replay.
- Earlier npm, package signature, OSV and base container checks passed. Repeat scans for the final application.

## Resume here

1. Open this checkout in Codex under the intended ChatGPT Business workspace. Read AGENTS.md and docs/PROGRESS.md.
2. Re-run the offline checks after edits. Follow up on the test directories, isolation check, lockfile validation, SBOM commands, CI and user documentation in the original build prompt. Several scripts in package.json already name tools or test groups whose implementation still needs completion.
3. On the same Windows machine, start Docker Desktop and inspect the existing x402-phase1 volumes. The ignored .env in this Windows checkout was initialized from the verified public dry-run configuration. Use setup to recover the public addresses if needed. Keep .env out of Git.
4. Check the downloaded Ollama image and model, verify the pinned local model and complete the no-signing walkthrough. Recheck audit integrity, unresolved authorizations, caps and restricted egress.
5. Run one authorized live Base Sepolia purchase only after those gates pass. Verify the chain receipt and repeat the immutable resource request to show it returns the cached result. Update this handoff with sanitized test evidence and the public transaction link.

Git preserves code, commits and this handoff across seats. The previous task conversation, uncommitted work and local payment state are separate. Keep the original machine for the existing funded wallet and transaction ledger. Every new Codex task should start from the latest pushed commit and this file.
