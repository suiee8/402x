// Reconcile only the original 20 records. Unknown package mappings require human review.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (name) => JSON.parse(readFileSync(join(process.argv[2], name + '.json'), 'utf8'));
const image = read('runtime');
for (const role of ['bootstrap', 'downloader']) assert.deepEqual(read(role), image);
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

const disputed = new Set([
  'CVE-2010-4756',
  'CVE-2019-1010022',
  'CVE-2019-1010023',
  'CVE-2019-1010024',
  'CVE-2019-1010025',
]);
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
      result = result === 'Registry dispute' ? 'Wolfi and registry dispute' : 'Wolfi dispute';
    } else if (id === 'CVE-2026-146838') {
      assert.deepEqual(versions, ['2.44-r34'], id);
      assert.equal(installed, '2.44-r38');
      result = 'Patched in 2.44-r34';
    } else {
      // New package-level evidence must be reconciled with the upstream revision.
      assert.deepEqual(versions, [], id + ' changed in Wolfi records');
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
  assert.equal(product.product, 'OpenSSL');
  assert.equal(product.defaultStatus, 'unaffected');
  const ranges = product.versions.map(({ version, lessThan, status, changes }) => {
    assert.equal(status, 'affected');
    assert.equal(changes, undefined);
    return version + '..' + lessThan;
  });
  const expected = ['4.0.0..4.0.4', '4.1.0..4.1.1'];
  if (id === 'CVE-2026-95690') {
    expected.push('3.5.0..3.5.10', '3.0.0..3.0.24', '1.1.1..1.1.1zk', '1.0.2..1.0.2zt');
  }
  assert.deepEqual(ranges.sort(), expected.sort(), id);
  rows.push([
    id,
    'Node OpenSSL ' + image.openssl,
    id === 'CVE-2026-95690' ? 'Patched in 3.5.10' : 'Outside affected ranges',
  ]);
}

assert.equal(new Set(rows.map(([id]) => id)).size, 20);
assert.equal(upstream.size, 0);
const contested = rows.filter(([, , result]) => result.endsWith('dispute')).length;
const patched = rows.filter(([, , result]) => /^\[?Patched in /.test(result)).length;
const excluded = rows.filter(([, , result]) => result === 'Outside affected ranges').length;
const open = rows.length - contested - patched - excluded;
assert.deepEqual([patched, excluded, contested, open], [4, 1, 6, 9]);
console.log('## Historical runtime review');
console.log(
  'Bootstrap, runtime and downloader match. 4 patched, 1 excluded, 6 disputed and 9 pending review. Financial activation remains blocked.\n',
);
console.log('| Original finding | Installed | Evidence |\n| --- | --- | --- |');
for (const [id, lib, result] of rows) {
  console.log(`| [${id}](https://www.cve.org/CVERecord?id=${id}) | ${lib} | ${result} |`);
}
console.log(
  '\n[Wolfi package records](https://packages.wolfi.dev/os/security.json). Contested entries are not patch confirmations.',
);
if (open || contested)
  console.error('::warning::Historical runtime remediation is incomplete. See the job summary.');
