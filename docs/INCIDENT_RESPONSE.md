# Phase 1 incident response

## First actions for every incident

1. The operator runs `npm run emergency:stop` and confirms `npm run emergency:status` shows a halt. Stop buyer automation. If storage or the host is suspect, isolate the machine and stop the sandbox. A halt cannot revoke an authorization already issued. An expired operator prompt alone gives no evidence about a previously signed payment.
2. Record UTC time, Git revision, engine, service health and the last known public receipt. Preserve the original volumes, local audit head, event count and relevant reason codes. Retain any forensic copies under restricted access outside Git. Keep secrets, signatures and raw headers out of tickets and chat.
3. Inspect `npm run payments:status`, `npm run audit:verify`, `npm run audit:alerts` and, locally, `npm run audit:log`. Identify the outstanding purchase, approval, exposure and whether signing could have started. If the original store is missing, locate the correct Docker engine before any restart.
4. With a trusted host and RPC relay, run `npm run payments:verify` for a recorded receipt. For an uncertain authorization, use `npm run payments:reconcile`. This keyless operation reads the chain and may commit local accounting. Compare the canonical transfer, authorization use and buyer balance against the seller journal and public receipt. Keep the reservation when proof is incomplete, including after expiry.
5. Assess all exposed credentials, the dedicated wallet's balance, pending commitments and possible additional transfers. Only the operator may rotate compromised credentials or approve a replacement wallet. Preserve the old wallet's accounting and investigate outstanding authorizations before retiring it. Recovery never moves funds automatically.
6. Identify the cause, document impact and add a regression case. Re-run the applicable checks below and `npm run verify`. Require a human to review the evidence, resolve exposure and explicitly authorize `npm run emergency:resume` at the interactive prompt. Confirm status and audit integrity after resuming.

## Decision by state

For `CACHED_RECEIPT_CHANGED`, stop and compare the completed transaction with the seller journal and public receipt. The transaction was missing, inconsistent with the lifecycle state or changed between status and cache reads. Verify the engine and original stores before any further request. Never substitute a fresh task.

For `ACCOUNTING_MISMATCH`, retain both databases and stop automation externally if the ledger refuses writes. Compare the last trusted audit and chain evidence before attempting any repair. For `CACHE_UNAVAILABLE` or `DELIVERY_INTEGRITY`, treat delivery as unavailable and preserve the payment. For `TASK_INTERRUPTED`, an earlier stop or cancellation invalidated the in-flight discovery. An operator resume does not revive that task. A `CONFIRMATION_TIMEOUT` after submission keeps exposure locked until verified reconciliation.

On a repeated buyer command, `REVIEW_REQUIRED` reports the observed status before planning. A keyless inspection checks a known hash or the original nonce, where available. Its result is informational. If the inspector is unavailable, the CLI returns the known status and a sanitized error. Use the explicit reconciliation procedure above after examining the incident. A failed unsigned attempt or expired approval cannot authorize transmission.

| Observed state                                                   | Operator action                                                                                                                  |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Pending approval, approved or reserved with signing excluded     | Stop cancels unsigned work. Use `npm run payments:cancel` interactively for an outstanding unsigned request.                     |
| Signing, signed, submitting, pending, unknown or review required | Treat it as potentially paid. Keep the halt and reconcile. Never resubmit a signed request or issue a replacement authorization. |
| Settled without validated data                                   | Reconciliation records failed delivery. Keep the charge. Resolve delivery separately.                                            |
| Completed                                                        | Verify the recorded transaction. After clearance, use only a cached dry run.                                                     |
| Missing or damaged storage                                       | Preserve the engine, halt externally and investigate. Setup, volume deletion and manual SQL edits can destroy the evidence.      |

## Incident-specific checks

Apply all six steps above to every row.

| Incident                      | Additional containment and investigation                                                                                                       | Regression evidence before resume                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Suspected key exposure        | Isolate the vault and host, determine access paths and review all token events. Retire affected keys under operator control.                   | Wallet permissions, identity mismatch and planner isolation                    |
| Unexpected payment            | Compare operator intent, approval, event times, signer inputs and chain history.                                                               | Policy boundaries, exact offer and challenge denials                           |
| Duplicate suspicion           | Compare distinct transaction hashes, nonces and transfer logs. Separate cache hits from settlements.                                           | Four-worker reservation, 100-request burst and restart tests                   |
| Compromised seller            | Isolate seller and TLS material. Review certificate trust, journal and delivered schema. Rotate compromised TLS material with explicit review. | Malicious challenges, invalid TLS and failed delivery                          |
| Malicious dependency          | Quarantine the image and dependency cache, compare lockfile, registry evidence and inventory. Review access to keys.                           | Clean install, lock verification, signatures and image scan                    |
| Compromised planner           | Stop Ollama and planner. Verify the model digest, network namespace and mounts.                                                                | Model, injection and isolation tests                                           |
| Incorrect network             | Compare chain ID, token domain, network profile and RPC responses with trusted sources.                                                        | Wrong-chain preflight and mainnet rejection                                    |
| Unauthorized configuration    | Compare the policy digest, public bindings, Git history and environment overrides. Restore reviewed settings.                                  | Widening and approval binding tests                                            |
| Audit corruption              | Stop all writers and retain original database and WAL. Compare independent evidence and last trusted audit head.                               | Tamper, missing-store and logging rollback tests                               |
| Unresolved authorization      | Compare persisted signing and submission stages. Locate the exact nonce on-chain.                                                              | Restart at every financial boundary and proof-gated resume                     |
| Facilitator outage            | Suspend settlement calls. Inspect service health and determine if a broadcast was possible.                                                    | Pending response, transport loss and single-settle tests                       |
| Incorrect settlement evidence | Preserve the reported hash and compare with the validated nonce lookup. Investigate chain inconsistency.                                       | Wrong transfer, stale or reorganized block, wrong hash and unused nonce checks |

If the host, audit history or chain evidence cannot be trusted, retain the halt and escalate to an independent reviewer.
