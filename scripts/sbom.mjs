import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

assert(process.env.npm_execpath, 'Use npm run security:sbom');
const result = spawnSync(
  process.execPath,
  [
    process.env.npm_execpath,
    'sbom',
    '--sbom-format=cyclonedx',
    '--package-lock-only',
    '--ignore-scripts',
  ],
  { windowsHide: true, encoding: 'utf8', maxBuffer: 16777216, timeout: 90000 },
);
assert.equal(result.status, 0, 'npm sbom failed');
const report = JSON.parse(result.stdout);
assert(report.bomFormat === 'CycloneDX' && report.components.length > 0);
mkdirSync('artifacts', { recursive: true });
const git = (...args) => spawnSync('git', args, { encoding: 'utf8', windowsHide: true });
const rev = git('rev-parse', 'HEAD'),
  state = git('status', '--porcelain');
if (rev.status === 0 && state.status === 0 && !state.stdout.trim()) {
  const head = rev.stdout.trim();
  assert(/^[a-f0-9]{40}$/.test(head));
  mkdirSync('artifacts/' + head, { recursive: true });
  (report.metadata.properties ??= []).push({ name: 'x402:git:commit', value: head });
  writeFileSync('artifacts/' + head + '/sbom.cdx.json', JSON.stringify(report), { mode: 0o600 });
}
writeFileSync('artifacts/sbom.cdx.json', result.stdout, { mode: 0o600 });
console.log('Saved', report.components.length, 'components to artifacts/sbom.cdx.json');
