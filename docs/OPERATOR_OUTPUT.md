# Operator output

Default command output remains compatible. Put `--human` or `--json` before the command in the compiled operator. Supported commands are status, verify, doctor, audit-payment, dry-run, buy and e2e. A format flag only changes presentation. It does not turn a command into a simulation or authorize one.

The machine format emits a single version 1 object with command and results. A command failure emits a reason code in error and rethrows for the normal process exit. Argument validation can fail before dispatch. Diagnostics remain on stderr. Do not infer an outcome from exit code 2 alone.

| Outcome           | Meaning                            | Action                                                                                            |
| ----------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| DRY_RUN           | Simulation only                    | Compare the registered and offered amount.                                                        |
| APPROVAL_REQUIRED | Approval is pending                | Review the binding, expiry, endpoint, asset and full recipient. Confirmation remains interactive. |
| REVIEW_REQUIRED   | The existing task needs inspection | Keep unknown exposure unavailable. Never retry or create a new task to bypass review.             |
| CACHE_HIT         | Previously delivered result        | Retain its original receipt. No new transfer.                                                     |
| CONFIRMED         | Payment result returned            | Distinguish the charge from the remaining balance.                                                |

The ledger owns authorization, reservation, settlement and delivery. The renderer only consumes results. An inspection does not reconcile accounting. Preserve the signing block and existing installation restrictions. Test with the simulated operator fixtures, the concurrency suite and the two offline quickstart offers.
