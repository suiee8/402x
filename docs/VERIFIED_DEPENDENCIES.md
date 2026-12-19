# Phase 1 dependency review

2026-12-19 • local verification

The [Foundation repository](https://github.com/x402-foundation/x402/tree/60254227619f7a4e9d4462db1d40e31f23f813fa) is canonical. Reviewed the [v2 wire format](https://github.com/x402-foundation/x402/blob/main/specs/transports-v2/http.md), [EVM scheme](https://github.com/x402-foundation/x402/blob/main/specs/schemes/exact/scheme_exact_evm.md), [buyer](https://docs.x402.org/getting-started/quickstart-for-buyers) and [seller](https://docs.x402.org/getting-started/quickstart-for-sellers) guides. Verified the Base Sepolia RPC returned chain ID 84532 and [the public facilitator](https://x402.org/facilitator/supported) advertised v2, exact, eip155:84532. Check again at runtime. [Base network configuration](https://docs.base.org/get-started/connect-to-base) and [Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses) are authoritative for chain and USDC respectively.

| Package or tool                                          | Pinned release          | Review                                                                                                  |
| -------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------- |
| @x402/{core,evm,fetch,express,extensions}                | 2.34.0                  | Complete matching SDK family, npm registry metadata and published sources                               |
| Node / npm                                               | 26.15.1 LTS / 11.21.3   | Official Node distribution and SHA-256 manifest                                                         |
| viem                                                     | 2.58.14                 | EVM account, ABI and receipt parsing                                                                    |
| Zod                                                      | 4.6.7                   | Boundary validation                                                                                     |
| Express                                                  | 5.3.0                   | Supported adapter peer                                                                                  |
| ipaddr.js                                                | 2.5.0                   | IPv4/IPv6 classification                                                                                |
| TypeScript                                               | 6.0.3                   | Latest compatible stable 6.x. typescript-eslint 8.76.0 requires TypeScript below 6.1.0, excluding 7.1.2 |
| ESLint / Prettier                                        | 10.17.0 / 3.10.3        | Development only                                                                                        |
| Vitest / coverage-v8                                     | 5.1.2                   | Offline test tooling                                                                                    |
| Gitleaks / OSV-Scanner / Trivy                           | 8.30.1 / 2.8.0 / 0.77.0 | Release artifact digests checked against upstream                                                       |
| [Qwen 2.5 0.5B](https://ollama.com/library/qwen2.5:0.5b) | a8b0c5157701            | Local low-memory option, full manifest and layer hashes verified                                        |
| [Qwen 2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) | 65ec06548149            | Local large option, full manifest and layer hashes verified                                             |

The [SDK HTTP facilitator client](https://github.com/x402-foundation/x402/blob/60254227619f7a4e9d4462db1d40e31f23f813fa/typescript/packages/core/src/http/httpFacilitatorClient.ts) permits redirects. The [resource server](https://github.com/x402-foundation/x402/blob/60254227619f7a4e9d4462db1d40e31f23f813fa/typescript/packages/core/src/server/x402ResourceServer.ts) can call settle a second time for a pending broadcast. Enforce transport limits below those calls. The buyer's [SDK signing code](https://github.com/x402-foundation/x402/blob/60254227619f7a4e9d4462db1d40e31f23f813fa/typescript/packages/mechanisms/evm/src/exact/client/eip3009.ts) creates a random nonce, uses zero validAfter, and derives validBefore from maxTimeoutSeconds. Validate the proposed typed data before any signature.

Re-check install metadata, peer compatibility, npm attestations, dependency changes, security scans, and tests before upgrading. No lifecycle scripts are authorized. Pinned image digests and CI action SHAs live in the infrastructure files. Use rechecked dependencies and a new testnet verification before considering any release.
