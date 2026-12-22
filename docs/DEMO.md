# Local terminal demo · 2 minutes 30 seconds

For a wallet-free demonstration, follow the [quickstart](../README.md#quickstart). The full recording below also requires OpenSSL and Docker with Linux containers for the isolated seller exercise. Record only a terminal with a neutral prompt. Hide account names, history and notifications. Never show the operator configuration, wallet, raw payment headers or stored logs. No publishing step is included.

## Preparation off camera

```sh
npm ci --ignore-scripts
npm run build
docker build -f infra/ci/Dockerfile -t phase1-check:local .
```

## Recording

1. **0:00–0:25** Run `node scripts/quickstart.mjs`, then `node scripts/quickstart.mjs --price-swap`. Compare the registered 1,000 atomic units with the second offer of 1,001. The real validator records `PRICE_MISMATCH`. Both simulated runs leave zero exposure.
2. **0:25–1:00** Run `npm test -- tests/integration/purchase.test.ts --reporter=verbose`. Show the successful synthetic purchase, immutable cache and rejected replay. The [separate historical receipt](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) is the only real testnet settlement.
3. **1:00–1:55** Run `npm run redteam:demo`. Show a recipient swap with zero signatures, then a repeated 402 with a single synthetic submission. The output includes the audit head for each case. The seller has no public network.
4. **1:55–2:30** Run `npm run test:drills -- --reporter=verbose`. Explain why the kill switch stops new signatures and why an ambiguous submission keeps the reservation. End on “Mainnet disabled. No live spending in this demo.”

## Optional narration draft

“The model proposes a Mumbai weather report. The buyer checks the offer and stops at the quote in this simulation. If a signed request ever times out, the ledger keeps the money reserved until the outcome can be verified. The earlier testnet purchase settled once, and a repeat returned the cached result.”

See the [case study](CASE_STUDY.md) for the evidence behind the demo and the [model evaluation](INJECTION_EVAL.md) for examples of unsafe proposals.
