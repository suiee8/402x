# Phase 1 verification checklist

- [x] Review protocol, dependency metadata, RPC and facilitator
- [x] Reproducible locked build and safe defaults
- [x] Deterministic financial policy and durable records
- [x] HTTPS, egress controls and service isolation
- [x] Demo seller
- [x] Restricted buyer and independent receipt checks in offline tests
- [x] Local AI integration with pinned Qwen 2.5 0.5B
- [x] Adversarial tests, restart recovery, npm audit, OSV, Gitleaks Git scan and Trivy runtime scan
- [x] Live Base Sepolia payment and duplicate check on 2026-12-19
- [x] Clean install, [verification record](HANDOFF.md) and [operating instructions](../README.md)

## Further hardening

- [x] Configure isolated CI checks, Git history scanning and weekly Dependabot updates in `f9f7001`. Keep live credentials, wallets and tests off CI.
- [x] Exercise emergency stop, restart, reconciliation and duplicate prevention with disposable buyer and seller databases. See the [recovery record](HANDOFF.md#incident-recovery-on-2026-12-19).
- [ ] Confirm a successful hosted run. [The first run](https://github.com/suiee8/402x/actions/runs/50480984701) was blocked before any step ran by GitHub's account billing or spending limit. Keep the paid budget at zero.
- [ ] Obtain an independent review of the implementation, including recovery and receipt verification.

Mainnet is outside the executable profile set.
