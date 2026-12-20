# 2. Persist decisions in SQLite

Accepted for Phase 1.

## Context

A crash between signing and receipt verification can cause a second charge if a process forgets its first attempt.

## Decision

Serialize reservations with immediate transactions, bind the account identities, preserve possible exposure and include control and accounting digests in the audit.

## Consequences

This is a single-host design. Reopening can detect local corruption but cannot rule out a full rollback. Review the [incident runbook](../INCIDENT_RESPONSE.md).

[Separate planning from authority](01-capabilities.md) · [Persist decisions in SQLite](02-sqlite.md) · [Restrict the signing interface](03-signer.md) · [Use a deterministic executor](04-execution.md) · [Use a local model](05-local-model.md)
