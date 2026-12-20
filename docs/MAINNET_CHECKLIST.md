# Mainnet migration gate

**DISABLED.** This is a future design review. Phase 1 accepts only Base Sepolia. The disabled example carries reference metadata. Changing an environment variable cannot activate mainnet. Every item below needs fresh independent evidence, an owner and a date before any future approval.

## Profile boundary

| Field               | Current executable profile                   | Future candidate for separate review                                         |
| ------------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| Network             | Base Sepolia, eip155:84532                   | Base, eip155:8453                                                            |
| USDC, six decimals  | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`                                 |
| Typed domain        | USDC, version 2                              | USD Coin, version 2                                                          |
| RPC and facilitator | Public test endpoints                        | Independently reviewed production RPC and authenticated facilitator          |
| Funds and identity  | Faucet tokens and dedicated test identities  | Separate minimally funded wallet, recipient registry, storage and monitoring |

A future implementation must select one reviewed profile atomically across configuration, typed domain, allowlists, relays, receipts, explorer and isolated storage. Bind its digest to operator authorization and require an independent activation control. Reject partial switches and cross-profile keys. The current binary cannot perform that switch.

The [current network settings](../packages/config/index.ts) supply both relay hosts and the explorer. A future review must cover the separate profile loader, registry, key provenance, storage and activation control together. Never edit a single constant to switch chains. If evaluating CDP, verify the current [production configuration](https://docs.cdp.coinbase.com/x402/seller/production-configuration) for `@coinbase/cdp-sdk/x402` and `createCdpFacilitatorClient`. Recheck free allocations, paid overages, credentials and rate limits directly with the provider before any activation decision. The demo has no production credentials or billing fallback.

## Required independent sign-off

The [Phase 1 evidence](TEST_RESULTS.md) covers a single Base Sepolia purchase and offline tests of approval expiry and terminal controls. All production gates below remain open. The rehearsal uses simulated operator input and conveys no financial authorization.

### Correctness

- [ ] Reproduce a clean install from the lockfile. Verify type checking, lint, formatting, build, unit, integration, adversarial, concurrency and recovery tests.
- [ ] Review actual testnet receipt and audit evidence, duplicate protection, interruption handling and paid delivery failure.
- [ ] Verify the full release candidate in a small-funds testnet rehearsal with a separately approved plan.

### Financial controls

- [ ] Independently review RELEASED_UNSETTLED. Reproduce typed operator authentication and throttling during halt, both finalized RPC proofs after validBefore plus 120 seconds, disagreement and used-nonce handling, atomic audit recovery and one submission per linked retry with a fresh nonce.

- [ ] Confirm endpoint, per-request, task, UTC daily and concurrent limits, restart behavior and carryover of unresolved exposure.
- [ ] Verify human thresholds, expiry, single-use approval, replay rejection and prevention of concurrent overspend.

### Security

- [ ] Review package integrity, lifecycle scripts, advisories, OSV, Gitleaks, image scans and software inventory. Resolve findings before activation.
- [ ] Close the [open runtime findings](TEST_RESULTS.md#security-scans) with a reviewed image digest and a fresh all-severity scan. A passing high and critical severity check alone is insufficient.
- [ ] Independently verify signer restrictions, runtime isolation, egress, prompt injection controls and audit integrity.
- [ ] Obtain an independent security review and signed operator acceptance of residual risks.

### Wallet

- [ ] Provision separate identity and secure storage. Prove that test keys and recipients cannot load under the production policy.
- [ ] Set maximum hot-wallet balance, manual funding and conservative limits. Disable automatic replenishment and rehearse emergency rotation.
- [ ] Evaluate enforceable wallet limits, smart accounts and session keys. Verify actual EIP-3009 and facilitator compatibility for the chosen design.

### Infrastructure and operations

- [ ] Independently recheck chain, contract bytecode, decimals, domain, RPC trust and finality requirements. [Base](https://docs.base.org/get-started/connect-to-base) · [Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses)
- [ ] Review production facilitator support, authentication, credential protection, pricing, overages and rate limits. Reverify SDK interfaces if selecting CDP. [Facilitator](https://docs.cdp.coinbase.com/x402/seller/facilitator) · [Production configuration](https://docs.cdp.coinbase.com/x402/seller/production-configuration)
- [ ] Verify monitoring, alert response and independent audit preservation. Rehearse halt, investigation, reconciliation and rollback with outstanding authorizations.
- [ ] Obtain separately authenticated human approval for one supervised, minimally funded canary.

Only after every gate passes may a future operator authorize that canary. Independently verify transfer and audit records, test duplicate handling, review remaining budget and monitoring, then require a separate decision before any expansion. On failure halt, reconcile and roll back the reviewed deployment while preserving its ledger. Real funds and production fees require a separate budget.
