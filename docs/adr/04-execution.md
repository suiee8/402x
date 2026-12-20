# 4. Use a deterministic executor

Accepted for Phase 1.

## Context

An autonomous retry loop could repeat a payment after a vendor timeout.

## Decision

A small TypeScript controller makes the plan and summary calls explicit. No agent framework, automatic tools or hidden payment retry loop is required.

## Consequences

The task vocabulary is deliberately narrow. A new operation needs a state transition review and fault tests. See [the executor](../../apps/buyer/src/executor.ts).

[Separate planning from authority](01-capabilities.md) · [Persist decisions in SQLite](02-sqlite.md) · [Restrict the signing interface](03-signer.md) · [Use a deterministic executor](04-execution.md) · [Use a local model](05-local-model.md)
