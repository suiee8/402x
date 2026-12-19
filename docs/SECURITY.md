# Phase 1 security controls

## Authority and configuration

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

## Storage and traffic

Normal startup opens existing buyer and seller databases. Bootstrap creates both stores separately from key generation. SQLite transactions, unique constraints and a hash-linked audit protect accounting across crashes. The append-only triggers detect ordinary editing and the hash chain detects inconsistent records. A machine administrator can replace the database, rewrite its hashes or restore an older snapshot. Keep independent public transaction evidence and compare it with the seller journal and audit.

All application roles run as UID 65532 with dropped capabilities, read-only root filesystems and resource limits. The planner shares only Ollama's isolated network namespace. The payment service and seller use Unix sockets. Each relay resolves a fixed hostname, screens the address set and connects to one numeric address. TLS hostname verification stays in the caller. The relays themselves have outbound connectivity and form part of the trusted computing base. The public RPC can withhold or misreport chain data.

## Operators and alerts

An interactive terminal is required for both input and output when approving, cancelling or resuming. Inspect the resource ID, purchase ID, endpoint, recipient, network, token, price, available budget, policy and deadline before typing the exact confirmation. The approval deadline is exclusive. A grant can expire while the prompt is open. The final transaction checks the clock and binding again, and a declined or expired prompt creates no reservation.

Run `npm run audit:alerts` for the latest 100 exceptions and exhausted-budget events. Inspect repeated denials, rate limits, duplicate attempts, failed transfers, unexpected recipients or chains, inadequate balance, clock rollback, halt events and unknown outcomes. `npm run audit:log` shows the full local event chain. A startup failure may appear only as a CLI error when the audit cannot open. Keep raw output local. The service emits local alerts and has no remote monitoring integration.

See [incident response](INCIDENT_RESPONSE.md) and [the control verification map](THREAT_MODEL.md).
