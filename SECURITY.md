# Security policy

402x is an experimental Base Sepolia demonstration. Use a dedicated low-balance test wallet and faucet USDC. The current profile disables mainnet. An independent security assessment is outstanding.

The [runtime review](docs/TEST_RESULTS.md) distinguishes current image results from historical advisories awaiting vendor evidence. Remediation and independent review are prerequisites for any future financial activation.

If payment state is uncertain, run `npm run emergency:stop` and follow [incident response](docs/INCIDENT_RESPONSE.md). Retain both original databases, the wallet volumes and the audit history.

Approval, cancellation and resumption require an interactive operator terminal. Treat an unexpected prompt as a reason to stop and inspect the purchase and audit locally. An expired approval grants no authority. An already issued signature can still settle.

For a suspected vulnerability use [GitHub private vulnerability reporting](https://github.com/suiee8/402x/security/advisories/new) if available. Otherwise request a private reporting channel from the repository owner without disclosing the issue. Do not post vulnerability details in public issues, pull requests or discussions. Include the affected Git revision, a minimal offline reproduction, OS and runtime versions, expected behavior and sanitized reason codes. Keep keys, environment files, payment headers, certificates, logs and database copies local. Use synthetic identities for reproductions.

[Control details](docs/SECURITY.md) · [Threat model](docs/THREAT_MODEL.md) · [Test evidence](docs/TEST_RESULTS.md) · [Mainnet restrictions](docs/MAINNET_CHECKLIST.md)
