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
writeFileSync('artifacts/sbom.cdx.json', result.stdout, { mode: 0o600 });
console.log('Saved', report.components.length, 'components to artifacts/sbom.cdx.json');
