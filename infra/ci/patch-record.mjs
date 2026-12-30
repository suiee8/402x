// Reconcile only the original 20 records. Unknown package mappings require human review.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (name) => JSON.parse(readFileSync(join(process.argv[2], name + '.json'), 'utf8'));
const image = read('runtime');
for (const role of ['bootstrap', 'downloader']) assert.deepEqual(read(role), image);
// Only the reviewed x86-64 binaries qualify for the aligned-new determination.
assert.deepEqual(image.binaries, {
  node: '6ed25b3b5f44fc7cc4802bd4e71535b0a55a0b693f4d60c7f134b0ee06042a33',
  libstdcpp: '00eee42c1b7be4529a56e3fada65ca0ca93f0ef29b076fe54051c51e36197c72',
});
const packages = read('wolfi').packages.map(({ pkg }) => pkg);
const report = readFileSync('docs/TEST_RESULTS.md', 'utf8');
const rows = [];
const upstream = new Map(Object.entries(read('upstream')));
assert.equal(upstream.size, 17);
function baseline(label, count) {
  const lines = report.split('\n').filter((line) => line.startsWith('| [' + label + ']'));
  assert.equal(lines.length, 1);
  const ids = lines[0].match(/CVE-\d{4}-\d+/g);
  assert.equal(ids.length, count);
  return ids;
}

// Wolfi's zero-version entries need an explicit reason. Check the reviewed
// advisory blocks and stop if a new event supersedes the original decision.
const disputed = new Map([
  ['CVE-2010-4756', 'CGA-5vfg-gqch-hcj5'],
  ['CVE-2019-1010022', 'CGA-v7x3-922x-m2jv'],
  ['CVE-2019-1010023', 'CGA-893x-vpf5-pj8r'],
  ['CVE-2019-1010024', 'CGA-573p-mg38-75fh'],
  ['CVE-2019-1010025', 'CGA-95xj-hfwv-q3mc'],
]);
const decisions = readFileSync(join(process.argv[2], 'glibc.yaml'), 'utf8').replaceAll(
  '\r\n',
  '\n',
);
assert(decisions.includes('\npackage:\n  name: glibc\n'));
const blocks = decisions.split(/^  - id: /m).slice(1);
for (const [id, reference] of disputed) {
  const matches = blocks.filter((block) => block.includes('\n      - ' + id + '\n'));
  assert.equal(matches.length, 1, id);
  const block = matches[0];
  assert(block.startsWith(reference + '\n    aliases:\n'), id);
  assert.equal(block.match(/^      - timestamp:/gm)?.length, 1, id);
  assert.match(
    block,
    /^        type: false-positive-determination\n        data:\n          type: vulnerability-record-analysis-contested$/m,
    id,
  );
}
assert.equal(upstream.get('CVE-2019-9192'), 'Registry dispute');
assert.equal(upstream.get('CVE-2010-4756'), 'Review required');
const alpine = read('alpine');
assert.equal(alpine.distroversion, 'v3.25');
const gccEntries = alpine.packages.filter(({ pkg }) => pkg.name === 'gcc');
assert.equal(gccEntries.length, 1);
const fixes = Object.values(gccEntries[0].pkg.secfixes).flat();
assert(fixes.length);
for (const id of baseline('GCC', 7)) {
  assert(
    !fixes.some((entry) => entry.split(/\s+/).includes(id)),
    id + ' needs Alpine package review',
  );
}
const candidate = read('candidate');
assert.equal(candidate.node, image.node);
assert.equal(candidate.openssl, image.openssl);
assert(candidate.inventory.includes('musl=1.2.6-r9'));
assert(candidate.sharedObjects.includes('/lib/ld-musl-x86_64.so.1'));
for (const [label, count, source, installed] of [
  ['GCC', 7, 'gcc', '16.2.0-r5'],
  ['glibc', 11, 'glibc-2.44', '2.44-r38'],
]) {
  for (const lib of label === 'GCC' ? ['libatomic', 'libgcc', 'libstdc++'] : [source]) {
    assert(image.inventory.includes(lib + '=' + installed));
  }
  const matches = packages.filter((pkg) => pkg.name === source);
  assert.equal(matches.length, 1);
  const fixes = Object.entries(matches[0].secfixes);
  assert(fixes.length);
  for (const id of baseline(label, count)) {
    const versions = fixes.filter(([, ids]) => ids.includes(id)).map(([version]) => version);
    let result;
    if (id !== 'CVE-2026-146838') {
      assert(upstream.has(id), id);
      result = upstream.get(id);
      upstream.delete(id);
    }
    if (disputed.has(id)) {
      assert.deepEqual(versions, ['0'], id);
      assert.equal(result, id === 'CVE-2010-4756' ? 'Review required' : 'Registry dispute', id);
      result = result === 'Registry dispute' ? 'Wolfi and registry dispute' : 'Wolfi dispute';
    } else if (id === 'CVE-2026-146838') {
      assert.deepEqual(versions, ['2.44-r34'], id);
      assert.equal(installed, '2.44-r38');
      result = 'Patched in 2.44-r34';
    } else if (id === 'CVE-2026-145112' || id === 'CVE-2026-146837') {
      assert.equal(source, 'glibc-2.44', id);
      assert.equal(installed, '2.44-r38', id);
      // Keep GNU source ancestry independent of Wolfi's package classification.
      const url = 'https://gitlab.com/gnutools/glibc/-/raw/master/advisories/GLIBC-SA-2026-';
      if (id === 'CVE-2026-145112') {
        assert.deepEqual(versions, ['2.44-r37'], id);
        assert.equal(result, '[Patched in source](' + url + '0034)', id);
        result += ' · Wolfi lists 2.44-r37';
      } else {
        assert.deepEqual(versions, ['2.44-r38'], id);
        assert.equal(
          result,
          '[Patched in source](https://gitlab.com/gnutools/glibc/-/commit/cea36da5af2b359541efc2401dc256b8458af2ef)',
          id,
        );
        result += ' · Wolfi lists 2.44-r38. GNU advisory 0035 still lacks a fix field.';
      }
    } else {
      // New package-level evidence must be reconciled with the upstream revision.
      assert.deepEqual(versions, [], id + ' changed in Wolfi records');
    }
    if (id === 'CVE-2026-95619') {
      assert.equal(label, 'GCC');
      result = 'Unaffected implementation · aligned new uses posix_memalign on this build';
    } else if (id === 'CVE-2026-146837') {
      result += ' · Catalog restrictions retained.';
    }
    rows.push([id, label + ' ' + installed, result]);
  }
}

assert.equal(image.openssl, '3.5.10');
for (const id of baseline('OpenSSL', 2)) {
  assert(['CVE-2026-95690', 'CVE-2026-121481'].includes(id));
  const record = read(id);
  assert.equal(record.cveMetadata.cveId, id);
  assert.equal(record.cveMetadata.state, 'PUBLISHED');
  const cna = record.containers.cna;
  assert.equal(cna.providerMetadata.shortName, 'openssl');
  assert.equal(cna.affected.length, 1);
  const [product] = cna.affected;
  assert.equal(cna.providerMetadata.orgId, '3a12439a-ef3a-4c79-92e6-6081a721f1e5');
  assert.equal(product.vendor, 'OpenSSL Projects');
  assert.equal(product.product, 'OpenSSL Library');
  assert.equal(product.defaultStatus, 'unaffected');
  const ranges = product.versions.map(
    ({ version, lessThan, status, changes, versionType, ...other }) => {
      assert.equal(status, 'affected');
      assert.equal(changes, undefined);
      assert.equal(versionType, version.startsWith('1.') ? 'custom' : 'semver');
      assert.deepEqual(other, {});
      return version + '..' + lessThan;
    },
  );
  const expected = ['4.0.0..4.0.5', '4.1.0..4.1.2'];
  if (id === 'CVE-2026-95690') {
    expected.push('3.5.0..3.5.11', '3.0.0..3.0.25', '1.1.1..1.1.1zl', '1.0.2..1.0.2zu');
  }
  assert.deepEqual(ranges.sort(), expected.sort(), id);
  rows.push([
    id,
    'Node OpenSSL ' + image.openssl,
    id === 'CVE-2026-95690'
      ? 'Affected version · DTLS only. Review reachability and upgrade to 3.5.11 or later.'
      : 'Outside affected ranges',
  ]);
}

assert.equal(new Set(rows.map(([id]) => id)).size, 20);
assert.equal(upstream.size, 0);
const contested = rows.filter(([, , result]) => result.endsWith('dispute')).length;
const patched = rows.filter(([, , result]) => /^\[?Patched in /.test(result)).length;
const excluded = rows.filter(([, , result]) => result === 'Outside affected ranges').length;
const unaffected = rows.filter(([, , result]) =>
  result.startsWith('Unaffected implementation'),
).length;
const open = rows.length - contested - patched - excluded - unaffected;
assert.deepEqual([patched, excluded, unaffected, contested, open], [4, 1, 1, 6, 8]);
console.log('## Historical runtime review');
console.log(
  'Historical Wolfi bootstrap, runtime and downloader match. 4 patched, 1 outside affected versions, 1 unaffected implementation, 6 disputed and 8 pending review. Financial activation remains blocked.\n',
);
console.log(
  '| Original finding | Installed | Evidence | Shipping musl |\n| --- | --- | --- | --- |',
);
for (const [id, lib, result] of rows) {
  const comparison = lib.startsWith('glibc')
    ? 'glibc absent'
    : lib.startsWith('GCC')
      ? '15.2.0-r9 unverified'
      : 'Same OpenSSL version';
  console.log(
    `| [${id}](https://www.cve.org/CVERecord?id=${id}) | ${lib} | ${result} | ${comparison} |`,
  );
}
console.log(
  '\nShipping musl omits glibc. The Wolfi baseline is historical. All six dispute classifications were verified. None counts as a patch.',
);
console.log(
  '\n[Wolfi package records](https://packages.wolfi.dev/os/security.json). Contested entries are not patch confirmations.',
);
if (open || contested)
  console.error(
    `::warning::Historical runtime remediation is incomplete. ${open} findings need further evidence and ${contested} disputes need independent review. See the job summary.`,
  );

console.log('## Debian testing comparison (amd64 only)');
console.log(
  'The [GCC 16 tracker](https://security-tracker.debian.org/tracker/source-package/gcc-16) lists all seven reviewed IDs as resolved, including CVE-2026-115455. The Debian development header comparison cannot establish which header built Node. Both glibc records remain open. These Debian results do not establish Alpine patch status.',
);
