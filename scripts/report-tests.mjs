// Optional, separate offline evidence capture. Never executed by report generation.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { childEnv, read, sha } from './report-safe.mjs';
import { testArgs } from './report-sources.mjs';
import assert from 'node:assert/strict';

const env = {
  ...childEnv(),
  EXECUTION_MODE: 'dry-run',
  ENABLE_MAINNET: 'false',
  ENABLE_LIVE_TESTNET_TESTS: 'false',
  ENABLE_EXTERNAL_LLM: 'false',
};
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', env }).trim();
const head = git('rev-parse', 'HEAD');
assert(!git('status', '--porcelain'), 'Clean checkout required');
if (existsSync('artifacts/report-tests.json')) unlinkSync('artifacts/report-tests.json');
const commands = [];
for (const args of testArgs) {
  mkdirSync('artifacts', { recursive: true });
  commands.push('node ' + args.join(' '));
  execFileSync(process.execPath, args, { stdio: 'inherit', env, windowsHide: true });
}
const { startTime, testResults } = JSON.parse(read('artifacts/report-tests.tmp.json'));
unlinkSync('artifacts/report-tests.tmp.json');
const suites = {};
for (const file of testResults) {
  const suite = file.name
    .replaceAll('\\', '/')
    .match(/\/tests\/(unit|adversarial|integration|concurrency|recovery|fuzz|e2e)\//)?.[1];
  assert(suite);
  const counts = (suites[suite] ??= { pass: 0, fail: 0, skipped: 0 });
  for (const a of file.assertionResults)
    counts[a.status === 'passed' ? 'pass' : a.status === 'failed' ? 'fail' : 'skipped']++;
}
const coverage = read('artifacts/report-coverage/coverage-summary.json');
assert(!git('status', '--porcelain') && git('rev-parse', 'HEAD') === head);
writeFileSync(
  'artifacts/report-tests.json',
  JSON.stringify({
    head,
    commands,
    date: new Date(startTime).toISOString(),
    suites,
    coverage: sha(coverage),
  }),
);
