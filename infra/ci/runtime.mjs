// Read the installed package database inside the actual read-only image.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, realpathSync } from 'node:fs';
import { globalPaths, isBuiltin } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { createSecureContext, rootCertificates } from 'node:tls';
import { lookup } from 'node:dns/promises';

assert.equal(process.getuid(), 65532);
assert.equal(process.getgid(), 65532);
assert.equal(process.version, 'v26.15.1');
for (const path of ['/bin/sh', '/sbin/apk', '/usr/bin/npm', '/var/lib/dpkg/status', '/app/.env']) {
  assert(!existsSync(path), path);
}
const records = readFileSync('/lib/apk/db/installed', 'utf8').trim().split(/\n\n+/);
const inventory = records
  .map((item) =>
    item
      .match(/^P:(.+)\nV:(.+)$/m)
      .slice(1)
      .join('='),
  )
  .sort();
assert(rootCertificates.length > 0);
createSecureContext({ minVersion: 'TLSv1.3' });
const db = new DatabaseSync(':memory:');
assert.equal(db.prepare('SELECT 1 AS result').get().result, 1);
db.close();
assert.equal(process.versions.openssl, '3.5.10');
assert.equal((await lookup('localhost', { family: 4 })).address, '127.0.0.1');

// Never select a profile from the installed packages. The caller chooses the expected image.
assert(['alpine', undefined].includes(process.argv[2]));
if (process.argv[2] !== 'alpine' || process.argv[3] === 'shipping') {
  assert.equal(process.arch, 'x64');
  assert.equal(
    process.env.NODE_OPTIONS,
    '--no-addons --no-experimental-ffi --disable-sigusr1 --no-global-search-paths',
  );
  assert.deepEqual(globalPaths, []);
  assert(!existsSync('/etc/ld.so.preload'));
  // Require kernel heap randomization too. This is not proof of per-thread entropy.
  assert.equal(readFileSync('/proc/sys/kernel/randomize_va_space', 'utf8').trim(), '2');
  // Test the actual Node TLS interface. This does not patch embedded OpenSSL.
  createSecureContext({ secureProtocol: 'TLS_method' });
  for (const protocol of ['DTLS', 'DTLSv1', 'DTLSv1_2']) {
    for (const role of ['', '_client', '_server']) {
      const secureProtocol = protocol + role + '_method';
      assert.throws(() => createSecureContext({ secureProtocol }), {
        code: 'ERR_TLS_INVALID_PROTOCOL_METHOD',
      });
    }
  }
  assert.equal(isBuiltin('node:ffi'), false);
  assert.throws(() => process.dlopen({ exports: {} }, '/absent.node'), {
    code: 'ERR_DLOPEN_DISABLED',
  });
  assert(
    !Object.keys(process.env).some((key) => /^(LD_|OPENSSL_|GCONV_PATH$|NODE_PATH$)/.test(key)),
  );
  assert.equal(process.env.LANG, 'C');
  assert.equal(process.env.LC_ALL, 'C');
  assert.equal(process.env.NLSPATH, '/dev/null');
  for (const key of ['LANGUAGE', 'LC_MESSAGES', 'LOCPATH']) {
    assert.equal(process.env[key], undefined, key);
  }
}
if (process.argv[2] === 'alpine') {
  assert(!existsSync('/lib64/ld-linux-x86-64.so.2'));
  assert(!existsSync('/lib/libc.so.6'));
  assert(!existsSync('/usr/lib/libc.so.6'));
  const { header, sharedObjects } = process.report.getReport();
  assert.equal(header.glibcVersionRuntime, undefined);
  assert(sharedObjects.includes('/lib/ld-musl-x86_64.so.1'));
  assert(!sharedObjects.some((path) => path.endsWith('/libc.so.6')));
  assert.deepEqual(inventory, [
    'alpine-keys=2.6-r0',
    'alpine-release=3.25.1-r0',
    'ca-certificates-bundle=20261020-r0',
    'libatomic=15.2.0-r9',
    'libgcc=15.2.0-r9',
    'libstdc++=15.2.0-r9',
    'musl=1.2.6-r7',
  ]);
  for (const name of ['libatomic', 'libstdc++', 'libgcc', 'musl']) {
    const record = records.find((block) => block.split('\n').includes('P:' + name));
    const commit =
      name === 'musl'
        ? '68e3a21a1aa6cc7d2b493f6dcf2e3489d85bccac'
        : '21530a8b7b00b34c648a6b3744d461f32203a885';
    assert(record.split('\n').includes('c:' + commit), name);
  }
  console.log(
    JSON.stringify({
      node: process.version,
      openssl: process.versions.openssl,
      inventory,
      sharedObjects,
    }),
  );
} else {
  assert.equal(process.env.GLIBC_TUNABLES, 'glibc.pthread.stack_cache_size=0');
  const loader = '/lib64/ld-linux-x86-64.so.2';
  const { sharedObjects } = process.report.getReport();
  assert(sharedObjects.includes(loader));
  const tunables = execFileSync(loader, ['--list-tunables'], { encoding: 'utf8' });
  assert.match(tunables, /^glibc\.pthread\.stack_cache_size: 0x0 /m);
  const library = '/usr/lib/libstdc++.so.6';
  assert(sharedObjects.includes(library));
  assert.equal(realpathSync(library), '/usr/lib/libstdc++.so.6.0.36');
  async function digest(path) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    return hash.digest('hex');
  }
  const binaries = { node: await digest(process.execPath), libstdcpp: await digest(library) };
  // The shipping roles must not select a catalog using an untrusted locale or path.
  assert.equal(process.env.LANG, 'C');
  assert.equal(process.env.LC_ALL, 'C');
  assert.equal(process.env.NLSPATH, '/dev/null');
  for (const key of ['LANGUAGE', 'LC_MESSAGES', 'LOCPATH']) {
    assert.equal(process.env[key], undefined, key);
  }
  assert.deepEqual(inventory, [
    'ca-certificates-bundle=20261118-r0',
    'glibc-2.44-locale-posix=2.44-r38',
    'glibc-2.44=2.44-r38',
    'ld-linux-2.44=2.44-r38',
    'libatomic=16.2.0-r5',
    'libgcc=16.2.0-r5',
    'libstdc++=16.2.0-r5',
    'wolfi-baselayout=20230201-r31',
  ]);
  // Check the upstream revision in every relevant installed package's SPDX record.
  const sources = {};
  for (const item of inventory) {
    const [name, version] = item.split('=');
    const project = ['libgcc', 'libatomic', 'libstdc++'].includes(name) ? 'gcc' : 'glibc';
    if (project === 'glibc' && !/^(glibc-|ld-linux-)/.test(name)) continue;
    const file = '/var/lib/db/sbom/' + name + '-' + version + '.spdx.json';
    const entries = JSON.parse(readFileSync(file, 'utf8')).packages.filter(
      (pkg) => pkg.name === 'gnutools/' + project,
    );
    assert.equal(entries.length, 1, name);
    const sha = entries[0].downloadLocation.match(/-([a-f0-9]{40})\.tar\.gz$/)?.[1];
    assert(sha, name);
    assert.equal(entries[0].versionInfo, project === 'gcc' ? 'releases/gcc-16.2.0' : sha);
    if (sources[project]) assert.equal(sources[project], sha, name);
    sources[project] = sha;
  }
  console.log(
    JSON.stringify({
      node: process.version,
      openssl: process.versions.openssl,
      inventory,
      sources,
      binaries,
    }),
  );
}
