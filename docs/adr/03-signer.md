# 3. Restrict the signing interface

Accepted for Phase 1.

## Context

An arbitrary signing API can give a caller control over funds beyond the displayed quote.

## Decision

The signing path accepts one EIP-3009 transfer shape on Base Sepolia, rechecks the ledger binding and authorizes a single submission. Fresh wallet records use authenticated encryption and a separate unlock mount.

## Consequences

New schemes and cancellation need their own review. Legacy plaintext records cannot sign. See [signer policy](../SECURITY.md).

[Separate planning from authority](01-capabilities.md) · [Persist decisions in SQLite](02-sqlite.md) · [Restrict the signing interface](03-signer.md) · [Use a deterministic executor](04-execution.md) · [Use a local model](05-local-model.md)
