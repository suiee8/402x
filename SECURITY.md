# Security policy

402x is an experimental Base Sepolia demonstration. Use a dedicated low-balance test wallet and faucet USDC. The current profile disables mainnet. An independent security assessment is outstanding.

The [runtime scan](docs/TEST_RESULTS.md#security-scans) records medium and low findings in the base image. Remediation and independent review are prerequisites for any future financial activation.

If payment state is uncertain, run `npm run emergency:stop` and follow [incident response](docs/INCIDENT_RESPONSE.md). Retain both original databases, the wallet volumes and the audit history.

Approval, cancellation and resumption require an interactive operator terminal. Treat an unexpected prompt as a reason to stop and inspect the purchase and audit locally. An expired approval grants no authority. An already issued signature can still settle.

Report a suspected vulnerability privately to the repository owner through an agreed private channel. Include the affected Git revision, a minimal offline reproduction, OS and runtime versions, expected behavior and sanitized reason codes. Keep keys, environment files, payment headers, certificates, logs and database copies local. Use synthetic identities for reproductions.

[Control details](docs/SECURITY.md) · [Threat model](docs/THREAT_MODEL.md) · [Test evidence](docs/TEST_RESULTS.md) · [Mainnet restrictions](docs/MAINNET_CHECKLIST.md)
