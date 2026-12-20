# 1. Separate planning from authority

Accepted for Phase 1.

## Context

A locally generated action can be valid JSON while expressing an unauthorized request.

## Decision

The buyer recognizes one explicit task. The planner sees bounded inputs and suggests one resource ID. Only the payment service can reserve money and access the signed transport.

## Consequences

Adding a tool requires a reviewed policy and new capability tests. The [injection evaluation](../INJECTION_EVAL.md) shows why this separation matters.

[Separate planning from authority](01-capabilities.md) · [Persist decisions in SQLite](02-sqlite.md) · [Restrict the signing interface](03-signer.md) · [Use a deterministic executor](04-execution.md) · [Use a local model](05-local-model.md)
