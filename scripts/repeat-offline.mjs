import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { childEnv } from './report-safe.mjs';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const head = git('rev-parse', 'HEAD');
assert(!git('status', '--porcelain'));
const dir = 'artifacts/' + head;
mkdirSync(dir, { recursive: true });
const runs = [];
for (const [name, count, dirs] of [
  ['full', 20, []],
  ['contention-recovery', 50, ['tests/concurrency', 'tests/recovery']],
]) {
  for (let i = 1; i <= count; i++) {
    assert(head === git('rev-parse', 'HEAD') && !git('status', '--porcelain'));
    const start = Date.now();
    const output = dir + '/' + randomUUID() + '.json';
    const r = spawnSync(
      process.execPath,
      [
        'node_modules/vitest/vitest.mjs',
        'run',
        ...dirs,
        '--reporter=json',
        '--outputFile=' + output,
      ],
      {
        env: {
          ...childEnv(),
          EXECUTION_MODE: 'dry-run',
          ENABLE_MAINNET: 'false',
          ENABLE_LIVE_TESTNET_TESTS: 'false',
          ENABLE_EXTERNAL_LLM: 'false',
        },
        windowsHide: true,
        encoding: 'utf8',
        timeout: 300000,
        maxBuffer: 12000000,
      },
    );
    let report = {};
    try {
      report = JSON.parse(readFileSync(output, 'utf8'));
    } catch {
      /* Treat missing output as a failed run. */
    } finally {
      rmSync(output, { force: true });
    }
    assert(head === git('rev-parse', 'HEAD') && !git('status', '--porcelain'));
    const failures = (report.testResults ?? [])
      .filter((f) => f.status === 'failed')
      .map((f) => f.name.replaceAll('\\', '/').split('/tests/').at(-1))
      .filter((f) => /^[\w-]+\/[\w.-]+\.test\.ts$/.test(f));
    const status =
      r.status === 0 &&
      report.success === true &&
      report.numPassedTests > 0 &&
      report.numPassedTests === report.numTotalTests &&
      report.numFailedTests === 0
        ? 'PASS'
        : 'FAIL';
    runs.push({
      name,
      i,
      start,
      ms: Date.now() - start,
      status,
      exit: r.status,
      captured: typeof report.success === 'boolean',
      passed: report.numPassedTests,
      failed: report.numFailedTests,
      failures,
    });
    writeFileSync(dir + '/repeats.json', JSON.stringify({ head, runs }, null, 2));
    console.log(name, i, status);
    if (status !== 'PASS') process.exitCode = 1;
  }
}
