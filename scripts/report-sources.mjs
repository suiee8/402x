import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { read, sha } from './report-safe.mjs';
import assert from 'node:assert/strict';
import { z } from 'zod';

// Only reviewed public prose and code may cross the free-text boundary.
// A change requires review of its contents before refreshing the Git blob id.
export function reviewed(path, id) {
  assert(lstatSync(path).isFile());
  const s = read(path).replaceAll('\r\n', '\n');
  assert.equal(
    createHash('sha1')
      .update('blob ' + Buffer.byteLength(s) + '\0' + s)
      .digest('hex'),
    id,
  );
  return s;
}
const modules = [
  ['Policy', 'packages/policy/index.ts', 'acb4b1aabfc8e88003392dd14d9c6f3f4b5707a3', 4, 25],
  [
    'Challenge',
    'apps/payment-service/src/challenge.ts',
    '71001a5f54b41771df76a2a76c0513c7efbd03a2',
    75,
    105,
  ],
  [
    'Signer guard',
    'apps/payment-service/src/signer.ts',
    'bbb7b85f76438d83f3612b88fc548507a279aeb7',
    126,
    157,
  ],
  ['State machine', 'packages/ledger/index.ts', 'a36230058e2b065420ef648c9848b4f87ad95857', 22, 56],
  ['Reservation', 'packages/ledger/index.ts', 'a36230058e2b065420ef648c9848b4f87ad95857', 423, 501],
  [
    'Network transport',
    'packages/network/index.ts',
    '1c8d9062237245b31b5d443533882f1381acea50',
    144,
    165,
  ],
  [
    'Settlement',
    'apps/payment-service/src/settlement.ts',
    'b6093bab8bceec5d727ae6d7541383f834f98943',
    113,
    159,
  ],
];
export function excerpts() {
  return modules
    .map(([title, path, id, start, end]) => {
      const lines = reviewed(path, id)
        .split('\n')
        .slice(start - 1, end);
      return (
        '## ' +
        title +
        ' · ' +
        path +
        '\n\n~~~ts\n' +
        lines.map((s, i) => start + i + '  ' + s).join('\n') +
        '\n~~~\n'
      );
    })
    .join('\n');
}
export const missing = (why) => 'NOT COLLECTED — ' + why;
export function settings(template, local, env, policy, resources) {
  const keys = Object.keys(parseEnv(template));
  const values = {
    ...parseEnv(local),
    ...Object.fromEntries(keys.filter((k) => Object.hasOwn(env, k)).map((k) => [k, env[k]])),
  };
  const status = keys.map((k) => k + ' ' + (values[k] ? 'SET' : 'UNSET')).join(', ');
  const allowed = (k, list) =>
    list.includes(values[k]) ? values[k] : missing('unset or unexpected');
  assert(
    policy.mainnetEnabled === false &&
      policy.chainId === 84532 &&
      policy.network === 'eip155:84532',
  );
  const mode = allowed('EXECUTION_MODE', ['testnet', 'dry-run']);
  const app = allowed('APP_ENV', ['testnet']);
  const model = allowed('OLLAMA_MODEL', ['qwen2.5:1.5b', 'qwen2.5:0.5b']);
  const limit = values.MAX_DAILY_ATOMIC;
  const budget =
    /^[1-9]\d{0,5}$/.test(limit) && Number(limit) <= Number(policy.limits.maxDailyAtomic)
      ? Number(limit)
      : null;
  const flags = keys
    .filter((k) => k.startsWith('ENABLE_'))
    .map((k) => k + ' ' + allowed(k, ['true', 'false']))
    .join(', ');
  return {
    status,
    app,
    mode,
    flags,
    model,
    budget,
    registry: resources.map((r) => {
      assert(
        r.id === 'weather-demo-v1' &&
          r.method === 'GET' &&
          r.priceAtomic === '1000' &&
          r.origin === 'https://seller.test' &&
          r.path === '/api/weather/demo-v1' &&
          r.payToFrom === 'SELLER_PAY_TO_ADDRESS',
      );
      return [
        r.id,
        r.method + ' ' + r.origin + r.path + ' · ' + r.priceAtomic + ' atomic · ' + r.payToFrom,
      ];
    }),
  };
}
const n = z.int().nonnegative(),
  address = z.string().regex(/^0x[\da-fA-F]{40}$/);
const ledger = z.strictObject({
  buyer: address,
  seller: address,
  events: n,
  halted: z.union([z.literal(0), z.literal(1)]),
  policy: z.string().regex(/^[a-f0-9]{64}$/),
  day: z.iso.date(),
  used: n,
  reserved: n,
  pending: n,
  clock: z.boolean(),
  states: z.array(
    z.strictObject({
      state: z.enum([
        'CREATED',
        'CHALLENGE_VALIDATED',
        'APPROVAL_PENDING',
        'APPROVED',
        'RESERVED',
        'SIGNING',
        'SIGNED',
        'SUBMITTING',
        'SETTLEMENT_PENDING',
        'SETTLEMENT_UNKNOWN',
        'RECONCILIATION_REQUIRED',
        'SETTLED',
        'DELIVERY_VALIDATED',
        'COMPLETED',
        'PAID_DELIVERY_FAILED',
        'FAILED_BEFORE_SIGNING',
        'EXPIRED',
        'DENIED',
        'CANCELLED',
      ]),
      n,
    }),
  ),
  settled: z.array(z.strictObject({ tx: z.string().regex(/^0x[a-fA-F0-9]{64}$/), amount: n })),
});
export function snapshot(run) {
  const docker = (...args) => run('docker', ['--context', 'desktop-linux', ...args]);
  const endpoint = run('docker', [
    'context',
    'inspect',
    'desktop-linux',
    '--format',
    '{{.Endpoints.docker.Host}}',
  ]);
  if (endpoint !== 'npipe:////./pipe/dockerDesktopLinuxEngine') return null;
  for (const volume of ['ledger', 'seller-db']) {
    const v = 'x402-phase1_' + volume;
    if (
      docker('volume', 'inspect', v, '--format', '{{.Driver}}') !== 'local' ||
      docker('ps', '-q', '--filter', 'volume=' + v) !== ''
    )
      return null;
  }
  // Bind mounts require existing sources. A missing volume can never be initialized.
  const root = 'type=bind,source=/var/lib/docker/volumes/x402-phase1_';
  const output = run(
    'docker',
    [
      '--context',
      'desktop-linux',
      'run',
      '--rm',
      '-i',
      '--pull',
      'never',
      '--network',
      'none',
      '--read-only',
      '--cap-drop',
      'ALL',
      '--security-opt',
      'no-new-privileges',
      '--user',
      '65532:65532',
      '--mount',
      root + 'ledger/_data,target=/state,readonly',
      '--mount',
      root + 'seller-db/_data/journal.sqlite,target=/journal.sqlite,readonly',
      '--entrypoint',
      '/usr/local/bin/node',
      'node:26.15.1-trixie-slim@sha256:93330489917cc57bb5e8a42bed374e39b892d93bb7b8389b61e2a139f434016c',
      '--input-type=module',
      '-',
    ],
    'scripts/report-ledger.mjs',
  );
  if (!output) return null;
  return ledger.parse(JSON.parse(output));
}

export const testArgs = [
  ['node_modules/typescript/bin/tsc', '--noEmit'],
  ['node_modules/eslint/bin/eslint.js', '.', '--max-warnings=0'],
  [
    'node_modules/vitest/vitest.mjs',
    'run',
    '--coverage',
    '--reporter=json',
    '--coverage.reporter=json-summary',
    '--coverage.reportsDirectory=artifacts/report-coverage',
    '--outputFile=artifacts/report-tests.tmp.json',
  ],
];
export function repeatSummary(data, head) {
  assert(data.head === head && Array.isArray(data.runs) && data.runs.length > 0);
  const totals = { full: 20, 'contention-recovery': 50 };
  const groups = Object.groupBy(data.runs, (r) => r.name);
  assert(Object.keys(groups).every((name) => Object.hasOwn(totals, name)));
  return Object.entries(totals)
    .map(([name, limit]) => {
      const rows = groups[name] ?? [];
      assert(rows.length <= limit);
      let failed = 0;
      for (const [i, r] of rows.entries()) {
        assert(r.i === i + 1 && ['PASS', 'FAIL'].includes(r.status));
        if (r.status === 'FAIL') failed++;
        else
          assert(
            r.exit === 0 &&
              r.captured === true &&
              Number.isSafeInteger(r.passed) &&
              r.passed > 0 &&
              r.failed === 0,
          );
      }
      const status = failed ? 'FAIL' : rows.length === limit ? 'PASS' : 'BLOCKED';
      return (
        name + ' ' + status + ' · ' + rows.length + '/' + limit + ' runs, ' + failed + ' failed'
      );
    })
    .join(' · ');
}
export function tests(add, head, dirty, files) {
  const source = 'artifacts/report-tests.json';
  let result;
  try {
    const data = JSON.parse(read(source));
    if (
      !dirty &&
      data.head === head &&
      JSON.stringify(data.commands) ===
        JSON.stringify(testArgs.map((a) => 'node ' + a.join(' '))) &&
      z.iso.datetime().safeParse(data.date).success &&
      data.coverage === sha(read('artifacts/report-coverage/coverage-summary.json'))
    )
      result = data;
  } catch {
    /* Never substitute a previous run. */
  }
  const no = missing('no matching clean report:tests capture');
  for (const suite of [
    'unit',
    'integration',
    'adversarial',
    'concurrency',
    'recovery',
    'fuzz',
    'e2e',
  ]) {
    const stats = result?.suites[suite];
    const text = stats
      ? ['pass', 'fail', 'skipped'].map((k) => k + ' ' + n.parse(stats[k])).join(', ') +
        ' · ' +
        result.date
      : ['fuzz', 'e2e'].includes(suite)
        ? 'NOT RUN separately'
        : no;
    add(7, suite, text, stats ? source : 'vitest.config.ts');
  }
  const baseline = 'eeb06aa38dd9ecf9828f6957251eca549e912cbe';
  for (const revision of new Set([head, baseline])) {
    const path = 'artifacts/' + revision + '/repeats.json';
    let value;
    try {
      assert(!dirty);
      value = repeatSummary(JSON.parse(read(path)), revision);
    } catch {
      if (revision !== head) continue;
      value = missing('no matching clean repeat-run history');
    }
    add(
      7,
      revision === head ? 'Flakiness · current' : 'Flakiness · prior revision ' + revision,
      value,
      path,
    );
  }
  add(
    12,
    'Type and lint errors',
    result ? '0 · both commands exited successfully on ' + result.date : no,
    'npm run report:tests',
  );
  if (!result) return add(7, 'Coverage', no, source);
  for (const command of result.commands) add(17, 'Test capture', command, source);
  for (const [key, val] of Object.entries(
    JSON.parse(read('artifacts/report-coverage/coverage-summary.json')),
  )) {
    const file =
      key === 'total' ? 'total' : files.find((f) => key.replaceAll('\\', '/').endsWith('/' + f));
    if (!file) continue;
    const pct = z.number().min(0).max(100);
    add(
      7,
      file,
      'lines ' + pct.parse(val.lines.pct) + '%, branches ' + pct.parse(val.branches.pct) + '%',
      'artifacts/report-coverage/coverage-summary.json',
    );
  }
}
