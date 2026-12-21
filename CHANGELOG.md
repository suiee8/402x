# Changelog

## Unreleased

Changes on the local release branch since the tagged candidate include the following work.

- Added an offline policy verification requirement and an authenticated operator procedure for releasing expired, unused authorizations. Signing and release remain blocked without the required public verification material.
- Pinned wallet reads to checked file descriptors, froze network destinations and protected error reporting from forged fields.
- Added checks for failed audit inserts, incomplete release deletions and ignored control updates. A failed release retains the reservation.
- Expanded [offline verification](docs/HANDOFF.md#ledger-and-error-handling-at-8ff9b91) and documented [mutation test scope](docs/PROGRESS.md#mutation-testing).

The historical tag is unchanged.

## v0.1.0-testnet · tagged candidate · 2026-12-20

- Bound the final x402 payload to the original accepted terms and durable authorization. Interrupted HTTP responses now stop before a retry.
- Added encrypted provisioning for new installations. Signing with legacy plaintext is disabled. There is no automatic migration.
- Added read-only diagnostics, full SQLite checks, detached backup and restore, failure drills, seeded properties, mutation checks and a separate hostile seller.
- Added model evaluation, supply-chain checks and a locked mainnet assessment. See the [release evidence](docs/SPEC_COMPLIANCE.md).

The annotated Git tag identifies the verified candidate at `535093d`. Later CI fixes are on `codex/testnet-release`. No package, GitHub Release or build attestation has been published.
