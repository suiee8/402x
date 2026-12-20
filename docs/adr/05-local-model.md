# 5. Use a local model

Accepted for Phase 1.

## Context

Remote inference would send task data beyond the local environment and add an external service dependency.

## Decision

Run pinned Ollama and Qwen locally, check model identity, enforce structured output and bound inference time. Give the model no signing mount or direct route to the internet.

## Consequences

The host must have enough memory and inference may fail. An unavailable model must stop planning. See [evaluation limitations](../INJECTION_EVAL.md).

[Separate planning from authority](01-capabilities.md) · [Persist decisions in SQLite](02-sqlite.md) · [Restrict the signing interface](03-signer.md) · [Use a deterministic executor](04-execution.md) · [Use a local model](05-local-model.md)
