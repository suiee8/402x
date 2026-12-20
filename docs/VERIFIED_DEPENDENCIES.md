# Phase 1 dependency review

## Release branch after the tag · 2026-12-20

The branch adds [express-rate-limit 8.7.6](https://www.npmjs.com/package/express-rate-limit/v/8.7.6) and transitive [ip-address 10.7.7](https://www.npmjs.com/package/ip-address/v/10.7.7). Both are MIT-licensed. Registry tarball URLs and SHA-512 integrity values matched the lock for all 18 direct dependencies and the new transitive package. Neither new package declares a preinstall, install or postinstall hook. Install scripts remain disabled. The [seller](../apps/seller/src/routes.ts) uses a [custom store](https://express-rate-limit.mintlify.app/guides/creating-a-store) to retain the sliding window across all routes.

`node scripts/check-lock.mjs` verified 274 registry integrity pins. Windows npm audit and OSV reported zero issues. npm verified 248 registry signatures and 94 attestations. The updated CycloneDX inventory has 273 components. The differences below describe the original tag.

## Local release recheck · 2026-12-20

All 17 direct versions and SHA-512 integrity values matched registry metadata. [The lock check](../scripts/check-lock.mjs) verifies exact dependency declarations and 272 registry pins. Only the optional macOS fsevents 2.3.3 install hook is declared. Lifecycle scripts stay disabled. Clean Windows installation added 246 packages. npm audit and OSV found zero issues, npm verified 246 signatures and 92 attestations, and the local CycloneDX inventory has 271 components. The release added no npm dependencies. [Scanner pins and provenance scope](RELEASE_SECURITY.md) complement the table below.

The [runtime Dockerfile](../infra/containers/Dockerfile), [CI Dockerfile](../infra/ci/Dockerfile), [Ollama service](../infra/compose.yaml) and [Semgrep runner](../scripts/semgrep.mjs) pin remote image references by digest. Semgrep OSS 1.189.0 ran three general rules and a separate planner and buyer rule. Locally built images use local tags. Container vulnerability evidence and unresolved vendor reviews are tracked in [test results](TEST_RESULTS.md).

## Prior review · 2026-12-19

The review after `ae1be8e` compared all 17 direct registry releases and their integrity hashes with the lockfile. All matched. The installed SDK declarations support optional payer and amount fields. The seller now rejects contradictory errors on success. The [development handoff](TESTNET_SETUP.md#local-development-fallback-for-a-new-installation) uses existing viem code and process input. [Docker secret handling](https://docs.docker.com/compose/how-tos/use-secrets/) and [Node child process options](https://nodejs.org/api/child_process.html) inform the separation between the initializer and ordinary runtime.

The follow-up verified 272 registry integrity pins, 246 registry signatures and 92 attestations. npm audit and OSV reported zero findings. The local CycloneDX inventory contained 271 components. Review [the verification record](TEST_RESULTS.md) for scope.

The `5952fba` approval changes use the existing toolchain and Node's built-in terminal and stream APIs. A clean Windows install with lifecycle scripts disabled added 246 packages. The authoritative versions remain in [package.json](../package.json) and [the lockfile](../package-lock.json). The 272 integrity entries include platform-specific packages.

## Protocol and trust references

The original brief review checked the linked specifications and installed ESM implementations and declarations. The SDK's Base Sepolia default asset matches the configured Circle contract. The installed client generates 32 random bytes per nonce, uses zero for the starting time and adds the advertised timeout to the current second. The test profile rejects alternate transfer mechanisms. The [Node HTTP response API](https://nodejs.org/api/http.html#messagerawtrailers) exposes trailing fields after the response ends. The transport rejects these and combines individual request deadlines with the receipt deadline using [AbortSignal.any](https://nodejs.org/api/globals.html#static-method-abortsignalanysignals).

- Check the [Foundation](https://www.x402.org/), [protocol overview](https://docs.x402.org/), [v2 specification](https://github.com/x402-foundation/x402/blob/main/specs/x402-specification-v2.md) and [payment identifier](https://docs.x402.org/extensions/payment-identifier). Local uniqueness and the signed nonce enforce replay protection independently of the extension.
- The signer allows only [transfer with authorization](https://eips.ethereum.org/EIPS/eip-3009). Receipt verification requires a later head and canonical L2 inclusion. Ethereum batch finality is a separate stage. [Base finality](https://docs.base.org/specifications/transactions/transaction-finality)
- The [CDP overview](https://docs.cdp.coinbase.com/x402/welcome), [facilitator](https://docs.cdp.coinbase.com/x402/seller/facilitator) and [production configuration](https://docs.cdp.coinbase.com/x402/seller/production-configuration) inform the disabled migration design.
- Both approved Qwen sizes list Apache 2.0 licensing. Validate [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) locally with strict schemas. The controls follow [OWASP prompt injection guidance](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html) and [SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).
- Keep lifecycle scripts disabled during [npm ci](https://docs.npmjs.com/cli/v11/commands/npm-ci/) and verify [registry signatures](https://docs.npmjs.com/cli/v11/commands/npm-audit/).

## Version record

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
| @types/node / @types/express                             | 26.6.12 / 5.0.6         | Type declarations for the runtime and seller                                                            |
| typescript-eslint / Ollama                               | 8.76.0 / 0.40.24        | Lint integration and digest-pinned model runtime                                                        |
| Gitleaks / OSV-Scanner / Trivy                           | 8.30.1 / 2.8.0 / 0.77.0 | Release artifact digests checked against upstream                                                       |
| [Qwen 2.5 0.5B](https://ollama.com/library/qwen2.5:0.5b) | a8b0c5157701            | Local low-memory option, full manifest and layer hashes verified                                        |
| [Qwen 2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) | 65ec06548149            | Local large option, full manifest and layer hashes verified                                             |

The [SDK HTTP facilitator client](https://github.com/x402-foundation/x402/blob/60254227619f7a4e9d4462db1d40e31f23f813fa/typescript/packages/core/src/http/httpFacilitatorClient.ts) permits redirects. The [resource server](https://github.com/x402-foundation/x402/blob/60254227619f7a4e9d4462db1d40e31f23f813fa/typescript/packages/core/src/server/x402ResourceServer.ts) can call settle a second time for a pending broadcast. Enforce transport limits below those calls. The buyer's [SDK signing code](https://github.com/x402-foundation/x402/blob/60254227619f7a4e9d4462db1d40e31f23f813fa/typescript/packages/mechanisms/evm/src/exact/client/eip3009.ts) creates a random nonce, uses zero validAfter, and derives validBefore from maxTimeoutSeconds. Validate the proposed typed data before any signature.

Re-check install metadata, peer compatibility, npm attestations, dependency changes, security scans, and tests before upgrading. No lifecycle scripts are authorized. Pinned image digests and CI action SHAs live in the infrastructure files. Use rechecked dependencies and a new testnet verification before considering any release.
