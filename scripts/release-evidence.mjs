import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', windowsHide: true }).trim();
const sha = git('rev-parse', 'HEAD');
assert(!git('status', '--porcelain'), 'Use a clean checkout');
const run = (script) =>
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', script], {
    stdio: 'inherit',
    windowsHide: true,
  });
run('verify');
run('test:mutation');
run('test:chaos');
assert(!git('status', '--porcelain') && sha === git('rev-parse', 'HEAD'));
const items = readFileSync('docs/MAINNET_CHECKLIST.md', 'utf8')
  .split(/\r?\n/)
  .filter((l) => /^- \[ \] (Confirm endpoint,|Verify human thresholds,)/.test(l));
assert.equal(items.length, 2);
const verified = items.map((line) =>
  createHash('sha256').update(line.slice(6).trim()).digest('hex'),
);
mkdirSync('artifacts', { recursive: true });
writeFileSync('artifacts/release-checks.json', JSON.stringify({ commit: sha, verified }));
console.log('Two offline control checks recorded for', sha);
