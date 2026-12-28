import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Fixed input set from the historical review. See docs/TEST_RESULTS.md for attribution.
const gcc = {
  'CVE-2026-95619': 'd6f4bc858383e071b1a1e2b303f6622b614c37a1',
  'CVE-2026-102010': '4fcaf5b1154d9cb929c5e47b509f59a801e94a5c',
  'CVE-2026-114690': 'c1f32b67510f6f9998deadaef5090b6663adb979',
  'CVE-2026-114691': '2fd8866591b5aea7098835f80ab7e176382175ae',
  'CVE-2026-115455': '5d419c69ce2e6b86d7da75f18736904885674219',
  'CVE-2026-115456': 'f69969225a091c2dc6c70f0cf2a43cca1ec25318',
  'CVE-2026-125709': '68b1b9056c70acb31f2964963b51c480ff820602',
};
const glibc = {
  'CVE-2026-145112': ['0034', '7a7432bf063144d8b581fb62b64bbb13daa12ddd'],
  'CVE-2026-146837': ['0035', null],
  'CVE-2026-148716': ['0037', '130a7a71ac164a3f1027acd4f0448eb77f903423'],
};
const older = {
  'CVE-2010-4756': ['mitre', false],
  'CVE-2018-20796': ['mitre', false],
  'CVE-2019-9192': ['mitre', true],
  'CVE-2019-1010022': ['dwf', true],
  'CVE-2019-1010023': ['dwf', true],
  'CVE-2019-1010024': ['dwf', true],
  'CVE-2019-1010025': ['dwf', true],
};
const dir = process.argv[2];
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'));
const sources = read('runtime').sources;
assert.deepEqual(sources, {
  gcc: '78d4ac73dd391005b895a6148cd9831e28e1208b',
  glibc: 'ee48e27846ae649d15d995b2acd74449ee697138',
});
// Fetch only public release metadata on the host. Image checks have no network.
function fetchText(url, alternate, retries = 2) {
  try {
    return execFileSync(
      'curl',
      [
        '-fsSL',
        '--proto',
        '=https',
        '--proto-redir',
        '=https',
        '--connect-timeout',
        '10',
        '--max-time',
        '35',
        '--retry',
        '1',
        '--retry-max-time',
        '100',
        url,
      ],
      { encoding: 'utf8', timeout: 140000 },
    );
  } catch (error) {
    // Start a fresh public GET after interrupted TLS or a partial transfer.
    // Discard partial stdout. Never retry a certificate validation failure.
    if (retries && [18, 35, 56].includes(error.status)) {
      return fetchText(url, alternate, retries - 1);
    }
    if (alternate) return fetchText(alternate);
    console.error('::error::Unable to read ' + decodeURIComponent(url));
    throw error;
  }
}
function includesCommit(project, sha) {
  const base =
    'https://gitlab.com/api/v4/projects/gnutools%2F' + project + '/repository/merge_base';
  const query = new URLSearchParams([
    ['refs[]', sources[project]],
    ['refs[]', sha],
  ]);
  const { id } = JSON.parse(fetchText(base + '?' + query));
  assert.match(id, /^[a-f0-9]{40}$/);
  return id === sha;
}
const results = {};
for (const [id, [provider, disputed]] of Object.entries(older)) {
  const [, year, serial] = id.split('-');
  const path = year + '/' + serial.slice(0, -3) + 'xxx/' + id + '.json';
  const record = JSON.parse(
    fetchText(
      'https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/' + path,
      'https://cveawg.mitre.org/api/cve/' + id,
    ),
  );
  assert.equal(record.cveMetadata.cveId, id);
  assert.equal(record.cveMetadata.state, 'PUBLISHED');
  const cna = record.containers.cna;
  assert.equal(cna.providerMetadata.shortName, provider);
  assert.equal(cna.tags?.includes('disputed') ?? false, disputed, id);
  results[id] = disputed ? 'Registry dispute' : 'Review required';
}
for (const [id, [number, sha]] of Object.entries(glibc)) {
  const url = 'https://gitlab.com/gnutools/glibc/-/raw/master/advisories/GLIBC-SA-2026-' + number;
  const advisory = fetchText(url);
  assert(advisory.split('\n').includes('CVE-Id: ' + id));
  if (sha) {
    assert(advisory.includes('Fix-Commit: ' + sha + ' (2.44-'));
    assert(includesCommit('glibc', sha), id);
    results[id] = '[Patched in source](' + url + ')';
  } else {
    assert(!/^Fix-Commit:/m.test(advisory), id + ' has new patch information');
    // Advisory 0035 has no Fix-Commit field. Verify the stable-branch backport itself.
    assert.equal(id, 'CVE-2026-146837');
    const patch = 'cea36da5af2b359541efc2401dc256b8458af2ef';
    const origin = '11c1c2a94c5b5c22a028cfc98f4e8974f5305add';
    const api = 'https://gitlab.com/api/v4/projects/gnutools%2Fglibc/repository/commits/';
    const stable = JSON.parse(fetchText(api + patch));
    assert.equal(stable.id, patch);
    assert(stable.title.startsWith(id + ': catgets: Restrict path traversal in catopen'));
    assert(stable.message.includes('cherry picked from commit ' + origin));
    assert(includesCommit('glibc', patch), id);
    results[id] = '[Patched in source](https://gitlab.com/gnutools/glibc/-/commit/' + patch + ')';
  }
}
for (const [id, sha] of Object.entries(gcc)) {
  assert(!includesCommit('gcc', sha), id + ' needs reassessment');
  results[id] = '[Backport unverified](https://gitlab.com/gnutools/gcc/-/commit/' + sha + ')';
}
// A Debian header comparison cannot establish what went into a prebuilt Node binary.
const backport = '3723bab816971351f3ba34b89c803f89d01bcbc4';
const reviewed = 'feac724ca2f7ec4f085dd51aed941c6afe723b4e';
const commits = 'https://gitlab.com/api/v4/projects/gnutools%2Fgcc/repository/commits/';
// The GCC 16 branch carries distinct commits for the parallel and vector headers.
for (const [id, revision] of [
  ['CVE-2026-114690', 'f5808934bc17cb5b27f2fd0a652407cda41a04fa'],
  ['CVE-2026-114691', '2ab9ded76e8714b1654260ac68a815c20567cc09'],
]) {
  const stable = JSON.parse(fetchText(commits + revision));
  assert.equal(stable.id, revision);
  assert(stable.message.includes('cherry picked from commit ' + gcc[id]), id);
  assert(!includesCommit('gcc', revision), id + ' needs GCC 16 reassessment');
}
const fix = JSON.parse(fetchText(commits + backport));
assert.equal(fix.id, backport);
assert(fix.message.includes('cherry picked from commit ' + gcc['CVE-2026-115455']));
const header = JSON.parse(fetchText(commits + reviewed));
assert.equal(header.id, reviewed);
assert.deepEqual(header.parent_ids, [backport]);
assert(!includesCommit('gcc', backport), 'Reassess the installed GCC source');

// Reconcile only the recorded IDs, keeping the Debian verdict separate from Wolfi.
const tracker = 'https://security-tracker.debian.org/tracker/';
// Disputes are separate from patch evidence. A changed rationale needs review.
for (const [id, reference] of [
  ['CVE-2010-4756', 'Applications using glob need to impose limits for themselves'],
  ['CVE-2019-9192', 'https://sourceware.org/bugzilla/show_bug.cgi?id=24269'],
  ['CVE-2019-1010022', '22850'],
  ['CVE-2019-1010023', '22851'],
  ['CVE-2019-1010024', '22852'],
  ['CVE-2019-1010025', '22853'],
]) {
  const notes = fetchText(tracker + id)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  const expected = /^\d+$/.test(reference)
    ? 'Not treated as a security issue by upstream https://sourceware.org/bugzilla/show_bug.cgi?id=' +
      reference
    : reference;
  assert(
    notes.includes(id) &&
      notes.includes('Notes ') &&
      notes.split('Notes ').at(-1).includes(expected),
    id,
  );
}
const page = fetchText(tracker + 'source-package/gcc-16');
// Debian omits the open section when no issues remain. Require positive
// evidence for each reviewed ID inside the resolved section itself.
const heading = '<h2>Resolved issues</h2>';
const sections = page.split(heading);
assert.equal(sections.length, 2, 'Expected one Debian resolved issues section');
const resolved = sections[1].split('<h2>')[0];
const other = sections[0] + sections[1].slice(resolved.length);
for (const id of Object.keys(gcc)) {
  const link = '/tracker/' + id + '"';
  assert(resolved.includes(link), id + ' missing from Debian resolved issues');
  assert(!other.includes(link), id + ' also listed outside Debian resolved issues');
}
for (const id of ['CVE-2018-20796', 'CVE-2026-146837']) {
  const text = fetchText(tracker + id)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  assert(text.includes(id), id);
  if (id === 'CVE-2026-146837') {
    assert(text.includes('glibc source (unstable) 2.44-7 1157144'), id);
    assert(text.includes('forky 2.44-6 vulnerable'), id);
  } else {
    assert(text.includes('glibc source (unstable) (unfixed)'), id);
  }
}
assert.equal(Object.keys(results).length, 17);
writeFileSync(join(dir, 'upstream.json'), JSON.stringify(results));
