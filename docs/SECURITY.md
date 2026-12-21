# Phase 1 security controls

## Authority and configuration

The [case 10 fixture](TESTNET_SCENARIOS.md#signed-cancellation) adds a separate signing path for a halted, unsent authorization. Only the sealed payment role can sign the USDC cancellation and fixed zero-value Base Sepolia transaction. This path spends faucet ETH on gas. A detached operator approval, the original policy, a fresh gas account and both providers are required. The normal payment signer has no transaction-signing method. The keyless release role applies finalized cancellation evidence only after an explicit reconciliation.

The host operator, Docker daemon and reviewed repository are trusted. The CLI sends JSON over process pipes to fixed roles. Anyone with Docker administration can bypass container restrictions. Limit access to the machine, restrict local file permissions and protect the disk. The planner has no command or approval interface.

The only executable chain is Base Sepolia, 84532. The application validates the test profile and immutable resource registry, parses the local public configuration, then applies process overrides. Local defaults must specify dry-run and disable the live test. A process can narrow limits. It cannot change either public identity or raise the configured limits. The ledger binds both addresses. The signer checks the mounted identity again. The active profile requires a read-only owner-only key file inside the isolated payment role and rejects host key variables.

| Control              | Enforced value                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Currency             | Test USDC, six decimals. All amounts use integers in millionths.                                                 |
| Offer                | Exactly 1,000 units for one immutable resource                                                                   |
| Request and UTC day  | 10,000 and 100,000 maximum. Pending reservations carry over.                                                     |
| Human approval       | Above 5,000 by default, bound to the task and offer for at most 90 seconds                                       |
| Rate and concurrency | Five discovery attempts in a sliding minute, one active reservation                                              |
| Authorization        | One EIP-3009 signature, one signed send, 60-second window with over six seconds remaining                        |
| Agent                | One plan, at most one summary and a 180-second task deadline after model preload                                 |
| HTTP                 | Five-second connection deadline, 15 seconds unsigned, 30 seconds for signed or settlement calls                  |
| Size                 | 16 KiB per header value, 32 KiB aggregate headers, 12 KiB decoded challenge, 64 KiB local body and JSON depth 16 |

To lower a limit, first check `npm run payments:status` for outstanding exposure and approvals. Edit the public values `MAX_REQUEST_ATOMIC`, `MAX_DAILY_ATOMIC` and `APPROVAL_ABOVE_ATOMIC` together so threshold ≤ request ≤ day. Run `npm run config:validate`. A request cap below 1,000 prevents a fresh purchase. Policy changes invalidate pending approval bindings. The registry and hard ceilings require a reviewed source change.

## Encrypted storage and signing

New provisioning writes a 77-byte versioned record per key. [The keystore](../packages/wallet/index.ts) uses [Node crypto](https://nodejs.org/api/crypto.html), a random 16-byte salt, scrypt (N 32768, r 8, p 3) and AES-256-GCM with a random 12-byte IV, 16-byte tag and authenticated purpose and test chain. See [OWASP KDF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). A separate volume supplies 32 random bytes via an owner-only file. The signer opens the sealed record, unlock file and seller address with no-follow and nonblocking flags. It checks ownership, permissions, file type, link count and size on the same descriptors it reads. It rejects short reads and changed sizes, verifies both identities and clears temporary buffers. Parent mounts must still be trusted. The receiver archive is offline. The legacy wallet has no automatic upgrade and its plaintext format is refused.

The signer can access both the sealed record and unlock file. Protect both volumes and restrict Docker administration. Core limits and redacted errors reduce accidental leakage. JavaScript strings, process memory, OS crash reporting and privileged host capture remain risks. No absolute claim of erasure is possible. The [keystore tests](../tests/unit/keystore.test.ts) exercise temporary sealed files, role binding, tampering, diagnostic output and error objects. [Role probes](../scripts/isolated-roles.mjs) verify the core limits at runtime.

Immediately before dispatch, the service checks the SDK's final encoded payment, including the exact accepted requirements, against a retained approval and the authorization actually signed. A changed quote, payer, nonce, deadline, signature or encoded header stops submission. If signing could already have happened, preserve exposure. Follow [the recovery guide](INCIDENT_RESPONSE.md).

## Seller request limit

The seller accepts up to 40 requests in a rolling 60 seconds across health, catalog and payment routes. Its Unix socket has a single shared bucket. Request headers cannot choose a new one. The [middleware](../apps/seller/src/routes.ts) uses monotonic time and holds at most 40 timestamps per process. A restart clears this traffic counter. The separate durable buyer budgets and request limits are unchanged.

An excess request returns HTTP 429 before checking a signature or admitting a nonce to the seller journal. A buyer that already submitted a signed payment still keeps its reservation until settlement is resolved. [The boundary test](../tests/integration/purchase.test.ts) checks the 41st request, verifies zero journal admission and facilitator verification or settlement calls and exercises expiry of a single slot.

## Storage and traffic

The two unsigned requests to the protected endpoint are counted per task, including any retry and manual approval continuation. A SQLite transaction records each claim before sending. The limit survives a restart. Seller verification and settlement reject contradictory success and error fields, unexpected properties and unapproved facilitator extension data.

The HTTPS client rejects empty payment headers, unsupported transfer coding and response trailers. A 40-second receipt deadline covers chain identification through the final nonce check. A timeout leaves the payment unresolved. See [recovery procedures](INCIDENT_RESPONSE.md) before acting on an uncertain outcome.

The controller routes completed tasks to the offline ledger role with no vault or network access. Cache reads verify the purchase and delivery, append an audit event and return the original receipt. If a completed transaction disappears or changes during model preload, the request stops before discovery or signing. The operator also checks the cache response against the expected transaction before summarization.

A dry run cannot consume a granted testnet task's remaining request. The operator checks approval status on both sides of model preload. A grant that changes or expires during preload stops that invocation. A stop or cancellation recorded after discovery invalidates the interrupted request, including when the operator has already resumed.

New audit events include a digest of the control, purchase, approval, reservation, authorization and delivery rows. The ledger checks the latest digest on open, during integrity verification and before writes. For logs predating this field, it checks the last recorded state and settled purchase evidence until the next event records a digest. The keyless receipt check also compares the charged amount and UTC settlement day with the verified chain evidence. An accounting mismatch requires [incident response](INCIDENT_RESPONSE.md). Keep the original stores intact.

The optional [fresh development initializer](TESTNET_SETUP.md#local-development-fallback-for-a-new-installation) accepts a dedicated test identity once, validates the independently supplied address, and keeps the secret off child command lines and environment blocks. The ordinary runtime rejects host key variables.

Normal startup opens existing buyer and seller databases. Bootstrap creates both stores separately from key generation. SQLite transactions, unique constraints and a hash-linked audit protect accounting across crashes. The append-only triggers detect ordinary editing and the hash chain detects inconsistent records. A machine administrator can replace the database, rewrite its hashes or restore an older snapshot. Keep independent public transaction evidence and compare it with the seller journal and audit.

All application roles run as UID 65532 with dropped capabilities, read-only root filesystems and resource limits. The planner shares only Ollama's isolated network namespace. The payment service and seller use Unix sockets. Each relay resolves a fixed hostname, screens the address set and connects to one numeric address. TLS hostname verification stays in the caller. The relays themselves have outbound connectivity and form part of the trusted computing base. The public RPC can withhold or misreport chain data.

## Ledger integrity and error handling

The ledger rejects nested writes. It verifies affected row counts for approvals, audit inserts and required release deletions. Clock and halt writes also require the stored value to match. A failed release must preserve the reservation and authorization. [Database fault tests](../tests/unit/ledger-faults.test.ts) exercise missing and mistyped results, while [transaction tests](../tests/unit/ledger.test.ts) simulate ignored writes.

Public error reporting uses the screened code recorded when a guard error was constructed. It ignores externally supplied code getters and mutable error messages. Report suspected information disclosure through the [private reporting process](../SECURITY.md).

## Operators and alerts

An interactive terminal is required for both input and output when approving, cancelling or resuming. Inspect the resource ID, purchase ID, endpoint, recipient, network, token, price, available budget, policy and deadline before typing the exact confirmation. The approval deadline is exclusive. A grant can expire while the prompt is open. The final transaction checks the clock and binding again, and a declined or expired prompt creates no reservation.

Run `npm run audit:alerts` for the latest 100 exceptions and exhausted-budget events. Inspect repeated denials, rate limits, duplicate attempts, failed transfers, unexpected recipients or chains, inadequate balance, clock rollback, halt events and unknown outcomes. `npm run audit:log` shows the full local event chain. A startup failure may appear only as a CLI error when the audit cannot open. Keep raw output local. The service emits local alerts and has no remote monitoring integration.

See [incident response](INCIDENT_RESPONSE.md) and [the control verification map](THREAT_MODEL.md).
