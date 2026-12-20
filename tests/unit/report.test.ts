import { test, expect } from 'vitest';
import { join } from 'node:path';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
const load = (name: string) => import('../../scripts/' + name + '.mjs');
const { safe, publish, verify, render, titles } = await load('report-safe');
const { settings, snapshot, repeatSummary } = await load('report-sources');
test('keeps partial, failed and prior repeat runs distinct', () => {
  const head = 'b'.repeat(40);
  const runs = Array.from({ length: 20 }, (_, i) => ({
    i: i + 1,
    name: 'full',
    status: 'PASS',
    captured: true,
    exit: 0,
    passed: 414,
    failed: 0,
  }));
  expect(repeatSummary({ head, runs }, head)).toContain('full PASS · 20/20');
  expect(repeatSummary({ head, runs }, head)).toContain('contention-recovery BLOCKED');
  expect(() => repeatSummary({ head, runs }, 'c'.repeat(40))).toThrow();
  expect(() => repeatSummary({ head, runs: [runs[0], runs[0]] }, head)).toThrow();
  expect(repeatSummary({ head, runs: [{ ...runs[0], status: 'FAIL' }] }, head)).toContain(
    'full FAIL',
  );
});
const { currentScans, severityCounts } = await load('report-scans');
test('counts all scanner levels and refuses stale, dirty, mismatched or partial exports', async () => {
  const { sha } = await load('report-safe');
  const head = 'a'.repeat(40),
    raw = JSON.stringify([
      { level: 'error', message: 'REPORT_CANARY_hidden' },
      { level: 'warning' },
      { level: 'unexpected' },
    ]);
  const item = {
    head,
    tool: 'hadolint',
    image: 'tool@sha256:' + 'a'.repeat(64),
    status: 'PASS',
    digest: sha(raw),
  };
  const collect = (dirty = false, change = {}) => {
    const rows: string[][] = [];
    currentScans(
      (...row: string[]) => rows.push(row),
      head,
      dirty,
      (path: string) =>
        path.endsWith('index.json') ? JSON.stringify({ hadolint: { ...item, ...change } }) : raw,
    );
    return rows.find((r) => r[1] === 'Current hadolint')?.[2];
  };
  expect(collect()).toContain('triage open · error 1, warning 1, info 0, style 0, unknown 1');
  expect(collect()).not.toContain('REPORT_CANARY');
  expect(collect(true)).toContain('BLOCKED');
  for (const bad of [{ head: 'b'.repeat(40) }, { status: 'BLOCKED' }, { digest: 'c'.repeat(64) }])
    expect(collect(false, bad)).toContain('BLOCKED');
  expect(
    severityCounts('trivy-runtime', {
      Results: [
        { Class: 'os-pkgs', Vulnerabilities: [{ Severity: 'LOW' }] },
        { Vulnerabilities: [{ Severity: 'HIGH' }] },
      ],
    }),
  ).toMatchObject({ high: 1, low: 1 });
  expect(
    severityCounts('osv', { results: [{ packages: [{ vulnerabilities: [{}] }] }] }),
  ).toMatchObject({ unknown: 1 });
  expect(
    severityCounts('semgrep-rules', {
      paths: { scanned: ['path'] },
      errors: [],
      results: [{ extra: { severity: 'ERROR' } }],
    }),
  ).toMatchObject({ error: 1 });
  const dockle = {
    summary: { fatal: 1, warn: 0, info: 0, skip: 0, pass: 14 },
    details: [{ level: 'FATAL' }],
  };
  expect(severityCounts('dockle-runtime', dockle)).toMatchObject({ fatal: 1, pass: 14 });
  expect(() => severityCounts('dockle-runtime', { ...dockle, details: [] })).toThrow();
});

function fixture(value: string) {
  return render(
    {
      version: 1,
      mainnet: 'DISABLED',
      commit: 'a'.repeat(40),
      codeSha256: null,
      generated: new Date().toISOString(),
      sections: titles.map((title: string, i: number) => ({
        title,
        rows: Array(i === 15 ? 10 : 1).fill(['fixture', value, 'local']),
      })),
    },
    null,
  );
}
test('drops planted secrets in environment, config and logs before rendering either format', () => {
  const root = mkdtempSync(join(tmpdir(), 'report-unit-')),
    dir = join(root, 'reports');
  try {
    const secrets = ['env', 'config', 'log'].map((s) => 'REPORT_CANARY_' + s + '_never_export');
    writeFileSync(join(root, '.env'), 'APP_ENV=' + secrets[0]);
    writeFileSync(
      join(root, 'policy.json'),
      JSON.stringify({
        mainnetEnabled: false,
        network: 'eip155:84532',
        chainId: 84532,
        credential: secrets[1],
      }),
    );
    writeFileSync(join(root, 'events.log'), secrets[2] ?? '');
    const project = settings(
      'APP_ENV=\nEXECUTION_MODE=\n',
      readFileSync(join(root, '.env'), 'utf8'),
      { EXECUTION_MODE: secrets[0] },
      JSON.parse(readFileSync(join(root, 'policy.json'), 'utf8')),
      [],
    );
    const scanner = () => {};
    publish(dir, () => fixture(JSON.stringify(project)), scanner);
    for (const f of readdirSync(dir))
      for (const secret of secrets)
        expect(readFileSync(join(dir, f), 'utf8')).not.toContain(secret);
    expect(() => publish(dir, () => fixture('REPORT_CANARY_bad'), scanner)).toThrow();
    expect(readdirSync(dir)).toEqual([]);
    expect(() =>
      publish(
        dir,
        () => fixture('ok'),
        () => {
          throw Error('scan failed');
        },
      ),
    ).toThrow();
    expect(readdirSync(dir)).toEqual([]);
    publish(dir, () => fixture('ok'), scanner);
    writeFileSync(join(dir, 'PROJECT_STATE_REPORT.md'), 'altered');
    expect(() => verify(dir, scanner)).toThrow();
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});
test('rejects host identifiers, credential strings and private networks', () => {
  for (const s of [
    'C:\\Users\\someone\\store',
    '/home/someone/file',
    '10.0.0.1',
    '192.168.1.3',
    '172.16.8.1',
    'Bearer ' + 'x'.repeat(16),
    '0x' + '1'.repeat(130),
  ])
    expect(() => safe(s)).toThrow();
});
test('stops before a Docker probe on foreign engines or absent stores', () => {
  for (const endpoint of ['unavailable', 'npipe:////./pipe/dockerDesktopLinuxEngine']) {
    const calls: string[][] = [];
    expect(
      snapshot((_bin: string, args: string[]) => {
        calls.push(args);
        return args[0] === 'context' ? endpoint : null;
      }),
    ).toBeNull();
    expect(calls.flat().includes('run')).toBe(false);
  }
});
test('splits oversized tables with the executive summary first', () => {
  const files = fixture('a'.repeat(3000));
  expect(files['PROJECT_STATE_REPORT.part-1.md']).toContain('Executive summary');
  for (const [file, text] of Object.entries(files))
    if (file.endsWith('.md')) expect(String(text).length).toBeLessThan(50000);
});
