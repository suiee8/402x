# x402 interoperability

## Local transport and SDK · 2026-12-20

Run `npm test -- tests/integration/interop.test.ts` after the locked install. Five cases passed. The first two exercise real loopback HTTPS with the official 2.34.0 packages, synthetic identities and deterministic facilitator and chain evidence. Both use the Base Sepolia identifier, the exact scheme and the test USDC domain. No new registration or on-chain transfer occurred.

| Direction or failure | Boundary | Result |
|---|---|---|
| Official client to project seller | `x402HTTPClient`, `x402Client` and `ExactEvmScheme` parse the 402, build and encode the payload. The fixture supplies the required payment identifier. Project Express routes return the exact dataset. | PASS, one supported, verify and settle call each |
| Project buyer to official Express middleware | Independent route with `paymentMiddleware`, project registry terms, catalog and journal admission for the restricted facilitator. | PASS, one catalog, one challenge, one signed request, one mock settlement |
| RPC consistency and model timeout | Incorrect chain, stale head and hung Ollama inventory | PASS, no further calls after rejection |
| x402 v1 or unapproved extensions | [Challenge validation](../tests/adversarial/challenge.test.ts) and [isolated seller](../scripts/red-seller.mjs) | PASS, refused before signing |
| External reference or example seller | Requires separately approved endpoint, registry policy, identity and test funds | BLOCKED, no operator authorization and no registry change |
| Unmodified external reference client on public testnet | Requires approved external test identities and service | BLOCKED, only the local SDK round trip ran |

The local checks demonstrate wire compatibility for this narrow profile. The fixture shares the seller-side restricted facilitator and the response proof is simulated. General interoperability with arbitrary sellers, extensions, SDK defaults or alternate payment methods remains unverified. See [the tests](../tests/integration/interop.test.ts), [upstream exact EVM specification](https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md) and the [single historical transaction](TEST_RESULTS.md).
