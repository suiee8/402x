import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (name) => JSON.parse(readFileSync(name, 'utf8'));
const pkg = read('package.json');
const { lockfileVersion, packages } = read('package-lock.json');
assert.equal(lockfileVersion, 3);
assert.match(readFileSync('.npmrc', 'utf8'), /^ignore-scripts=true$/m);
for (const group of ['dependencies', 'devDependencies']) {
  assert.deepEqual(pkg[group], packages[''][group]);
  for (const [name, version] of Object.entries(pkg[group])) {
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(packages['node_modules/' + name].version, version);
  }
}
for (const [path, dep] of Object.entries(packages)) {
  if (!path) continue;
  const location = new URL(dep.resolved);
  assert.equal(location.origin, 'https://registry.npmjs.org');
  assert(
    !location.username && !location.password && !location.search && !location.hash && !dep.link,
  );
  assert.match(dep.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  // Only the optional macOS file watcher declares an install hook. It stays disabled.
  if (dep.hasInstallScript) {
    assert(path === 'node_modules/fsevents' && dep.version === '2.3.3' && dep.optional);
  }
}
console.log(
  'Verified exact direct versions and',
  Object.keys(packages).length - 1,
  'registry integrity pins.',
);
