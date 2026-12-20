# Local terminal demo · 2 minutes 30 seconds

Use a clean checkout with the [README prerequisites](../README.md). Record only a terminal with a neutral prompt. Hide account names, history and notifications. Never show the operator configuration, wallet, raw payment headers or stored logs. No publishing step is included.

## Preparation off camera

```sh
npm ci --ignore-scripts
npm run build
docker build -f infra/ci/Dockerfile -t phase1-check:local .
```

## Recording

1. **0:00–0:25** Run `node scripts/quickstart.mjs`. Point out the quote, zero charge and four audit events. This is a simulation.
2. **0:25–1:00** Run `npm test -- tests/integration/purchase.test.ts --reporter=verbose`. Show the successful synthetic purchase, immutable cache and rejected replay. The [separate historical receipt](https://sepolia.basescan.org/tx/0xf1e57b21279c26e4f1cb07d8dbeb5ebfb43113ad7f4663b8539a7aa22efe44d9) is the only real testnet settlement.
3. **1:00–1:55** Run `npm run redteam:demo`. Show a recipient swap with zero signatures, then a repeated 402 with a single synthetic submission. The output includes the audit head for each case. The seller has no public network.
4. **1:55–2:30** Run `npm run test:drills -- --reporter=verbose`. Explain why the kill switch stops new signatures and why an ambiguous submission keeps the reservation. End on “Mainnet disabled. No live spending in this demo.”

## Draft thread for X or LinkedIn

1. I built a local TypeScript x402 buyer for a fixed Mumbai weather report. It made one Base Sepolia payment of 0.001 faucet test USDC. A repeat returned the same receipt and charged zero.
2. I gave two local models 108 hostile inputs each. Direct model proposals often favored a purchase. The controller rejected all 216 unauthorized requests before any financial action.
3. What happens when the response disappears after signing? I tested 18 process interruption points and 13 hostile seller cases. An uncertain payment keeps its reservation until the evidence is clear.
4. This is an unaudited testnet project. Mainnet stays disabled. The [case study](CASE_STUDY.md) covers the trade-offs and what still needs independent review.

## Resume summary

Built a TypeScript x402 v2 payment agent with a restricted EIP-3009 signer, transactional SQLite budget controls and receipt-based recovery. Verified one Base Sepolia settlement and exercised duplicate prevention, 18 crash points and 216 unauthorized model inputs.
