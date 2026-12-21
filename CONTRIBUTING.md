# Contributing to 402x

Start with the [offline quickstart](README.md#quickstart) on a small branch. Leave mainnet disabled, signing blocked and the default policy intact. Use synthetic identities, disposable databases and local fixtures. Never copy operator volumes into a test environment.

## Before opening a pull request

1. Reproduce the problem offline. Add a test that checks an observable outcome, such as unchanged exposure after a failed authorization.
2. Run the checks below. Note which checks passed, which need additional tools and which you could not run.
3. Review the diff for sensitive data, generated reports, dependency changes and unrelated edits. Keep test adapters separate from production code.
4. Include the original failure, the fix and the limits of the evidence. Request independent review for authorization, settlement, storage, network access or release policy changes.

```sh
npm run verify
npm run test:mutation
npm run test:chaos
npm run security:check
```

The [release guide](docs/RELEASE_SECURITY.md) lists scanner prerequisites and network requirements. Review registry and source evidence before changing dependency pins. Avoid forced upgrades. Keep generated coverage, inventories and mutation reports out of Git.

## Container checks

Use Docker with Linux containers and a POSIX shell or Git Bash. These checks are separate from the quickstart. Image builds can require network access.

```sh
docker build -f infra/ci/Dockerfile -t phase1-check:local .
MSYS_NO_PATHCONV=1 sh infra/ci/verify.sh
npm run redteam:demo
```

The build verifies registry signatures. The test container runs with a read-only root filesystem and no external network. The hostile seller has no access to operator payment state.

## Reviewer reports

Use a trusted clean checkout with the [pinned tool versions](docs/VERIFIED_DEPENDENCIES.md#version-record), Git and Gitleaks 8.30.1 on PATH. Complete the quickstart build first. Set `X402_REPORT_SKIP_STORES=1` to keep collection independent of local databases.

| Shell      | Set the variable for this session    |
| ---------- | ------------------------------------ |
| PowerShell | `$env:X402_REPORT_SKIP_STORES = '1'` |
| POSIX      | `export X402_REPORT_SKIP_STORES=1`   |

```sh
npm run report:tests
npm run report:generate
npm run report:verify
```

Test evidence expires if the commit changes, the checkout becomes dirty or coverage no longer matches. [Scanner captures](docs/RELEASE_RECOVERY.md#local-release-evidence) must also match the checkout. Missing evidence stays marked as missing.

The optional `npm run report:generate -- --with-code` replaces the previous report. **Code excerpts are pending review.** The signer, ledger and network have changed since the source pins in [the excerpt collector](scripts/report-sources.mjs) were reviewed. Verify the exact source ranges and review them for private data before refreshing any pins. Never bypass a failed check.

Without the skip variable, the Windows desktop-linux probe requires the cached pinned image, existing stores and idle volumes. It uses read-only mounts, no network and immutable SQLite access. Keep services stopped throughout collection. Never initialize stores to obtain report evidence.

Reserve `reports/` for generated output. The generator checks the schema, compares Markdown and JSON, checks canaries and scans for secrets. Failed scans remove generated output. Review the revision, evidence gaps, public addresses and transaction links locally. Re-run verification immediately before any authorized sharing. Use an agreed private channel and limit disclosure to `PROJECT_STATE_REPORT.md` or its numbered parts, `project-state.json` and separately reviewed `CODE_EXCERPTS.md` if requested. Keep raw logs, test artifacts, wallet material, environment files and database copies local.

## Community

Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Use [private reporting](SECURITY.md) for suspected vulnerabilities. Contributions are covered by [Apache License 2.0](LICENSE).
