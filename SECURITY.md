# Security policy

402x is an experimental Base Sepolia project. **Signing is blocked and mainnet is disabled.** The project is awaiting independent security review. The original demonstration wallet must stay keyless.

## Report a vulnerability privately

Use [GitHub private vulnerability reporting](https://github.com/suiee8/402x/security/advisories/new) if available. Otherwise, ask the repository owner for a private channel without disclosing the issue. Keep vulnerability details out of public issues, pull requests and discussions.

Include the affected Git revision, OS and runtime versions, expected behavior, sanitized reason codes and a minimal offline reproduction with synthetic data. Never include private keys, recovery phrases, environment files, payment headers, certificates, raw logs or database copies.

## Respond to an uncertain payment

Stop automation. From the verified existing installation, follow the [incident response runbook](docs/INCIDENT_RESPONSE.md) for `npm run emergency:stop` and keyless inspection. Preserve the original databases, wallet volumes and audit history. Never run setup to replace missing state.

A halt cannot revoke an existing signature. Do not retry a signed request after a timeout. The [guarded recovery procedure](docs/RELEASE_RECOVERY.md) describes the evidence required for reconciliation or release. Treat unexpected approval prompts as a reason to stop and inspect the purchase locally.

## Review the controls

- [Runtime controls](docs/SECURITY.md) describe the policy, network and storage boundaries.
- [Threat model](docs/THREAT_MODEL.md) and [residual risks](docs/RESIDUAL_RISKS.md) identify assumptions and open reviews.
- [Verification evidence](docs/TEST_RESULTS.md) separates simulated tests, historical transfers and vendor advisory evidence.
- [Mainnet checklist](docs/MAINNET_CHECKLIST.md) tracks the independent reviews required before any future activation proposal.
