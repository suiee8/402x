# Contributing

Use the [offline instructions](README.md) and a small branch. Keep the default policy intact. Use synthetic identities, disposable databases and local fixtures. Do not copy an operator's volumes into tests. A change to authorization, settlement, storage, egress or release policy needs an independent reviewer.

Before review run `npm run verify`, `npm run test:mutation`, `npm run test:chaos` and `npm run security:check`. Include the original failure, regression evidence and any limits. Check generated changes against the lockfile. Do not run forced upgrades or regenerate pins without reviewing the registry and source. Keep production code and test-only adapters separate.

Use [private reporting](SECURITY.md) for suspected vulnerabilities. Follow the [code of conduct](CODE_OF_CONDUCT.md). Contributions are covered by [Apache-2.0](LICENSE).
