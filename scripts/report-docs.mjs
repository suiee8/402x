import { reviewed, missing } from './report-sources.mjs';
import assert from 'node:assert/strict';
const rows = (s) =>
  s.split('\n').flatMap((line, i) =>
    line.startsWith('| ')
      ? [
          [
            i + 1,
            ...line
              .slice(1, -1)
              .split('|')
              .map((x) => x.trim()),
          ],
        ]
      : [],
  );
const plain = (s) => s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1').replaceAll('\x60', '');
export function documents(add, db, ready) {
  const spec = 'docs/SPEC_COMPLIANCE.md',
    threat = 'docs/THREAT_MODEL.md',
    record = 'docs/TEST_RESULTS.md',
    gates = 'docs/MAINNET_CHECKLIST.md';
  const results = reviewed(record, 'df7b0d61b9d2897367e259e807e0e21cbf26738c');
  const pointer = (needle) => {
    const i = results.split('\n').findIndex((s) => s.includes(needle));
    assert(i >= 0);
    return record + '#L' + (i + 1);
  };
  const mutation = results.match(/(\d+)\/(\d+) targeted mutations detected/);
  const date = results.match(/## Local testnet release candidate · ([\d-]+)/)[1];
  add(
    7,
    'Mutation · historical',
    date +
      ' · ' +
      mutation[1] +
      ' pass, ' +
      (mutation[2] - mutation[1]) +
      ' survived, ' +
      (100 * mutation[1]) / mutation[2] +
      '% targeted · skips ' +
      missing('unreported'),
    pointer(mutation[0]),
  );
  add(
    8,
    'Scope',
    'Recorded assessments only. Threat rows with no recorded result are UNPROVEN.',
    'Source lines below',
  );
  for (const [path, id] of [
    [spec, 'a6a858b1883548c4548112d4eccd889d939300a6'],
    [threat, '4ff144921732e7e3f0d1967d35b3a6332cd36c12'],
  ]) {
    for (const [line, ...cols] of rows(reviewed(path, id))) {
      if (['Requirement', 'Threat', 'Item'].includes(cols[0]) || cols[0].startsWith('---'))
        continue;
      const result = path === threat ? 'UNPROVEN' : cols.at(-1);
      const status =
        ['FAIL', 'BLOCKED', 'DISABLED', 'NOT RUN', 'PASS'].find((s) => result.includes(s)) ??
        'UNPROVEN';
      const evidence = cols[2].replace(/\[([^\]]+)\]\(\.\.\/tests\/([^)]+)\)/g, '$2');
      add(
        8,
        cols[0],
        status +
          (result === status ? '' : ' · ' + result) +
          (path === threat ? ' · ' + cols[1] : ''),
        path + '#L' + line + ' · ' + plain(evidence),
      );
    }
  }
  add(8, 'Security case', missing('docs/SECURITY_CASE.md is absent'), 'git ls-tree');
  add(
    4,
    'Historical npm audit and OSV',
    date + ' candidate only · zero findings at all severities, no affected packages',
    pointer('npm audit and OSV reported zero'),
  );
  add(
    4,
    'Current npm audit, OSV and outdated',
    missing('no approved advisory database or registry lookups in offline collection'),
    'package-lock.json',
  );
  add(
    9,
    'Semgrep · historical',
    'Zero findings in local rules, no triage needed',
    pointer('Semgrep OSS ran'),
  );
  add(
    9,
    'Hadolint · historical',
    'DL3066 and DL3059 reported, fixes documented',
    pointer('Hadolint exited'),
  );
  add(
    9,
    'Trivy · historical',
    'Zero across severities in the reviewed Wolfi images. Open lineage questions remain.',
    pointer('Trivy 0.77.0 with database timestamp'),
  );
  add(
    9,
    'Current CodeQL, Semgrep, Trivy, Hadolint, Dockle',
    missing('no current local severity or triage exports. Hosted jobs not queried'),
    '.github/workflows/review.yml',
  );
  const cases = rows(results.split('### Live scenario register')[1].split('\n## ')[0]).filter(
    ([, label]) => /^\d+ /.test(label),
  );
  assert.equal(cases.length, 10);
  for (const [i, [, label, status, detail]] of cases.entries()) {
    const tx = detail.match(/\/tx\/(0x[a-f0-9]{64})/)?.[1];
    const paid = db?.settled.find((r) => r.tx.toLowerCase() === tx);
    const binding = paid
      ? ' · ledger ' + paid.amount + ' atomic · buyer ' + db.buyer + ' · seller ' + db.seller
      : missing('no matching ledger row');
    add(
      11,
      label,
      status +
        ' · ' +
        detail +
        (i === 0
          ? ' · Expected 1000 atomic per registry · actual reported above · ' + binding
          : ''),
      pointer('| ' + label + ' '),
    );
  }
  add(
    11,
    'Scope',
    'Duplicate references the same receipt. Blocked cases have no live transaction. No network recheck.',
    record,
  );
  const checklist = reviewed(gates, '6884a40a78cc1308131316e91b9d5175fc0937d3');
  const items = [...checklist.matchAll(/^- \[.\] (.+)$/gm)];
  assert.equal(ready.mainnet, 'DISABLED');
  assert.equal(ready.lock, 'PASS');
  assert.equal(ready.items.length, items.length);
  add(14, 'NOT READY', 'DISABLED · lock PASS · expected nonzero exit', 'npm run mainnet:readiness');
  for (const [i, m] of items.entries()) {
    const item = ready.items[i];
    assert(item.item === m[1] && ['BLOCKED', 'PASS', 'FAIL'].includes(item.status));
    add(14, 'Gate ' + (i + 1) + ' · ' + item.status, plain(m[1]), gates);
  }
  const risks = 'docs/RESIDUAL_RISKS.md';
  for (const [line, label, , detail] of rows(
    reviewed(risks, '264c7501c7e0cf677da92129ac445cafe4462f82'),
  ).slice(2))
    add(15, label, plain(detail), risks + '#L' + line);
  const reviews = [
    [
      'Runtime advisories',
      'Can the vendor establish patch lineage for the remaining GCC and glibc records?',
      pointer('eight open findings'),
    ],
    [
      'Independent assurance',
      'Can a second reviewer reproduce each dispute determination and document a security case?',
      threat,
    ],
    [
      'Custody',
      'Can a host operator recover both key shares or bypass the approval boundary?',
      risks,
    ],
    ['RPC trust', 'What evidence survives a dishonest RPC or a reorganization?', threat],
    [
      'Rollback',
      'How should restored ledgers be compared to an independent audit checkpoint?',
      risks,
    ],
    [
      'Ambiguous settlement',
      'Can a late receipt or restart cause a second submission?',
      'tests/recovery/restart.test.ts',
    ],
    [
      'Policy binding',
      'Can a changed recipient or resource survive the final comparison?',
      'tests/adversarial/substitution.test.ts',
    ],
    [
      'Approval expiry',
      'Does a concurrent stop invalidate every unsigned approval?',
      'tests/concurrency/controls.test.ts',
    ],
    ['Seller delivery', 'What remedy exists for a settled charge without usable data?', record],
    ['Release identity', 'Do attestations and scanner evidence match the exact commit?', gates],
  ];
  for (const [i, [topic, q, p]] of reviews.entries()) {
    if (i < 5) {
      add(1, 'Risk ' + (i + 1), topic, p);
      add(1, 'Action ' + (i + 1), q, p);
    }
    add(16, topic, q, p);
  }
  add(
    15,
    'Open questions',
    'Which disputed records apply to these binaries? Who can independently anchor audit history?',
    risks,
  );
}
