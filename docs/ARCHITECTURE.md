# Phase 1 architecture

The only paid operation buys version 1 of the Mumbai weather example. Its registry entry pins the endpoint, method, empty query, version, price and schema. The user authorizes a task on the host. The local model can select the registered resource or decline. All financial decisions belong to deterministic TypeScript code.

```mermaid
flowchart TD
  H[Human operator] --> C[Host controller and executor]
  C -->|Task text| P[Planner]
  P <-->|Loopback only| O[Ollama]
  P -->|Validated plan| C
  C -->|Dry run or proof| I[Keyless inspector]
  C -->|Explicit testnet purchase| B[Payment service]
  C -->|Local operator commands| A[Offline controls]
  A --> L[(Buyer SQLite)]
  I --> L
  B --> L
  V[(Read-only buyer vault)] --> B
  B -->|Pinned HTTPS| S[Seller]
  I -->|Unsigned HTTPS| S
  S --> J[(Seller SQLite)]
  S --> F[Facilitator relay]
  F --> X[x402 testnet facilitator]
  X --> N[Base Sepolia]
  I --> R[RPC relay]
  B --> R
  R --> N
  C -->|Validated weather only| M[Read-only summarizer]
  M <--> O
  M -->|Four checked facts| C
```

## Code and capabilities

| Location                                                             | Responsibility                                                                                                                                                                                             |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/operator.ts`, `apps/buyer`                                  | Parse the exact operator grammar, construct the task ID and deadline, validate the plan, launch fixed Compose roles, verify the returned summary and show the receipt. The CLI owns the Docker invocation. |
| `apps/planner`                                                       | Match a pinned local model digest, require schema-constrained JSON, reject tool calls and validate four weather facts. Planning and summarization use separate invocations.                                |
| `apps/payment-service`                                               | Decode x402 headers through local and SDK parsers, check policy, authorize EIP-3009, submit once, verify chain evidence and reconcile uncertain results.                                                   |
| `apps/seller`                                                        | Serve free health and catalog requests and the protected weather route. Validate the payer and journal the nonce and purchase before the facilitator call.                                                 |
| `packages/config`, `config`, `packages/policy`, `packages/approvals` | Enforce exact network, token, terms, hard limits and single-use approval bindings.                                                                                                                         |
| `packages/ledger`, `packages/audit`, `migrations`                    | Persist reservations, authorization state, approval consumption, delivery digest, emergency halt and hash-linked audit rows.                                                                               |
| `packages/network`, `packages/shared`, `infra/containers`            | Bound input sizes, validate destinations, terminate TLS inside callers and forward opaque bytes through destination-specific Unix sockets.                                                                 |
| `infra/bootstrap.yaml`, `infra/compose.yaml`, `scripts`              | Provision a fresh installation, run restricted services, verify isolation, check dependencies and export a local inventory.                                                                                |
| `tests`, `infra/ci`, `.github`                                       | Test with disposable identities and local fixtures, validate configurations, scan history, run an isolated build and schedule dependency reviews.                                                          |

## One purchase

1. Preload the model before starting the 180-second task. Accept the exact request grammar and a positive cap of at most 10,000 atomic units. The executor accepts one plan and one registered ID.
2. Check the emergency stop, clock and existing purchase. A completed record returns its digest-checked, schema-validated delivery. Pending exposure blocks another purchase. The stable identity includes network, origin, resource ID, version, method, path and query. Task IDs, price changes and restarts cannot create a new copy.
3. Validate the free catalog, query the chain and USDC metadata and request the paid endpoint without authorization. At most one retry is permitted for an unsigned transport failure or connection timeout. Accept exactly one x402 v2 exact offer with a matching recipient, asset and price. Dry-run ends here on a fresh ledger.
4. Bind any human approval to the original task, price, challenge digest, policy, recipient and expiry. Use SQLite `BEGIN IMMEDIATE` to re-evaluate exposure, consume any required approval and reserve 1,000 atomic units. Pending amounts count across UTC midnight.
5. The SDK proposes typed data. The signer checks the exact domain, type, buyer, recipient, value, nonce, time window and durable intent. Persist signing intent before signing. Verify the recovered identity, check the halt again, mark submission durably and send the authorization once.
6. The seller verifies the signature, rejects a duplicate nonce or purchase and permits one settlement attempt. The buyer requires the matching successful receipt, transfer and authorization events, canonical block and consumed nonce. A later L2 head is required. The public RPC is trusted for those reads. [Base finality stages](https://docs.base.org/specifications/transactions/transaction-finality)
7. Charge the UTC day of the mined block. Validate and cache the delivery separately. Pass only city, temperature, humidity and conditions to the summarizer. Compare the returned values with the data and end the task.

## Persistence and recovery

The controller rechecks status after model preload. A completed transaction observed before preload must remain present and identical afterward. For a completed purchase or the duplicate check in the opt-in demonstration, it invokes the offline `ops` role with the `cache` command. This role has only the ledger mount. In one transaction the ledger verifies task validity, halt status, accounting integrity and the cached delivery. An absent cache cannot initiate discovery. The controller compares the returned transaction with the expected receipt before summarization and validates the four facts returned by the local model.

The [testnet configuration](../packages/config/index.ts) supplies the chain, domain, token, RPC, facilitator and explorer. Each relay derives its one destination from these constants. The [receipt reader](../apps/payment-service/src/settlement.ts) shares a 40-second deadline across chain identification, receipt polling, canonical block checks and nonce lookup for each confirmation. It requires the inclusion block and at least one later block. Each HTTPS exchange retains its shorter individual bounds.

Before model preload, a repeat with a reservation or a settled charge lacking delivery is routed to the inspector. It returns status and available chain evidence without changing the audit, delivery or spending records. The explicit reconciliation command uses the same proof checks and can finalize accounting. The two-request unpaid limit uses the existing hash-linked audit and requires no schema migration.

Each relay runs as PID 1 in its own container. On SIGTERM the listener closes to new connections, and existing streams can finish under their existing 35-second idle limit. Compose allows 40 seconds before forced termination. The transport's shorter HTTP and handshake limits still apply. The shutdown test starts two temporary networkless containers and checks that each idle relay exits successfully.

The CLI looks for an authorized, unconsumed approval before continuing a task. `Ledger.pending()` filters by lifecycle state and the current second. At expiry the CLI can start a newly requested task without inheriting the old deadline. Discovery records the `EXPIRED` transition in a transaction. The approval history remains in the audit. An above-threshold request must earn its own approval, and the ledger checks the binding and deadline again after the operator answers.

The buyer and seller use independent SQLite files with WAL, full synchronization and unique constraints. Fresh setup creates both files in a keyless container after public identity provisioning. The runtime opens existing stores. The seller receiving key stays in an offline volume. The payment service alone mounts the buyer vault during normal operation. Keyless inspection reads evidence without updating accounting. An explicit reconciliation operation can apply verified settlement evidence.

`RESERVED` can be cancelled before signing. From `SIGNING` onward an interrupted operation can have financial consequences. A failed submission or receipt check keeps the reservation. Reconciliation checks a supplied hash or searches by the original authorization nonce, then repeats receipt verification. Verified payment without usable data ends in `PAID_DELIVERY_FAILED`. Each attempt allows one authorization and one signed submission. A remote party can still fail to deliver after payment.

## Guarded release and retry

An operator can request release only through the [authenticated recovery procedure](RELEASE_RECOVERY.md). Two independent RPC providers must agree on the finalized block and an unused nonce after the expiry margin. The block timestamp must strictly exceed the authorization deadline by 120 seconds. A used nonce requires settlement reconciliation. A failed check leaves the reservation in place.

The ledger removes the active records and appends the release event in one transaction. A failed required deletion or audit insert rolls back the transaction. Released exposure is recorded without adding to spending. A subsequent attempt links to the prior release and must use a fresh nonce. The original task cannot be reused.

See [security boundaries](SECURITY.md), [the threat model](THREAT_MODEL.md) and [incident recovery](INCIDENT_RESPONSE.md).
