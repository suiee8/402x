import { spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const head = git('rev-parse', 'HEAD');
assert(!git('status', '--porcelain'));
const dir = resolve('artifacts', head);
mkdirSync(dir, { recursive: true });
const tools = {
  semgrep:
    'semgrep/semgrep@sha256:2408c330d17e5454690bb878ecbe48161ca20dca131c763128f0dc4b01e27d40',
  osv: 'ghcr.io/google/osv-scanner@sha256:ac5adadd5ad1bedcb2b09b68f7955084237754dbcc2cb77220fdb05d3d71cb7e',
  hadolint:
    'hadolint/hadolint@sha256:27086352fd5e1907ea2b934eb1023f217c5ae087992eb59fde121dce9c9ff21e',
  dockle:
    'goodwithtech/dockle@sha256:eade932f793742de0aa8755406c7677cd7696f8675b6180926f7eeffa7abe6b9',
  trivy: 'aquasec/trivy@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36',
};
const bind = (path, dest = '/src/' + path) => [
  '--mount',
  'type=bind,src=' + resolve(path) + ',dst=' + dest + ',readonly',
];
const base = [
  'run',
  '--rm',
  '--cap-drop',
  'ALL',
  '--security-opt',
  'no-new-privileges',
  '--read-only',
  '--tmpfs',
  '/tmp:rw,nosuid,nodev,size=512m',
  '-e',
  'HOME=/tmp',
  '-w',
  '/src',
];
const results = {};
function scan(name, tool, mounts, args) {
  const r = spawnSync(
    'docker',
    [...base, ...(tool === 'osv' ? [] : ['--network', 'none']), ...mounts, tools[tool], ...args],
    { windowsHide: true, encoding: 'utf8', timeout: 900000, maxBuffer: 64000000 },
  );
  let status = 'BLOCKED',
    digest = null;
  try {
    const data = JSON.parse(r.stdout);
    if (tool === 'semgrep')
      assert(data.paths.scanned.length && data.errors.length === 0 && Array.isArray(data.results));
    if (tool === 'osv') assert(Array.isArray(data.results));
    if (tool === 'hadolint') assert(Array.isArray(data));
    if (tool === 'dockle') assert(data.summary && Array.isArray(data.details));
    if (tool === 'trivy') assert(data.Results.some((r) => r.Class === 'os-pkgs'));
    assert(r.status === 0 || (['hadolint', 'osv'].includes(tool) && r.status === 1));
    const raw = JSON.stringify(data);
    digest = createHash('sha256').update(raw).digest('hex');
    writeFileSync(resolve(dir, name + '.json'), raw);
    status = 'PASS';
  } catch {
    console.error(name, 'scan unavailable, exit', r.status);
  }
  results[name] = { head, tool, image: tools[tool], status, digest, at: new Date().toISOString() };
  writeFileSync(resolve(dir, 'index.json'), JSON.stringify(results, null, 2));
  console.log(name, status);
}
for (const [name, dirs] of [
  ['rules', ['apps', 'packages', 'scripts', 'infra/containers']],
  ['planner', ['apps/planner', 'apps/buyer']],
]) {
  const config = 'infra/ci/' + name + '.yaml';
  scan(
    'semgrep-' + name,
    'semgrep',
    [...bind(config), ...dirs.flatMap((d) => bind(d))],
    [
      'semgrep',
      'scan',
      '--oss-only',
      '--metrics=off',
      '--disable-version-check',
      '--json',
      '--config',
      config,
      ...dirs,
    ],
  );
}
const dockerfiles = [
  'infra/containers/Dockerfile',
  'infra/ci/Dockerfile',
  'infra/ci/Alpine.Dockerfile',
];
scan(
  'hadolint',
  'hadolint',
  dockerfiles.flatMap((d) => bind(d)),
  ['hadolint', '--format', 'json', ...dockerfiles],
);
scan('osv', 'osv', bind('package-lock.json'), [
  'scan',
  'source',
  '--format',
  'json',
  '--lockfile',
  'package-lock.json',
]);
for (const role of ['runtime', 'alternative']) {
  const tar = resolve(dir, role + '.tar');
  const tag = 'x402-evidence-' + role + ':' + head;
  const image = execFileSync('docker', ['image', 'inspect', tag, '--format', '{{.Id}}'], {
    encoding: 'utf8',
  }).trim();
  assert(/^sha256:[a-f0-9]{64}$/.test(image));
  execFileSync('docker', ['image', 'save', '-o', tar, tag], { windowsHide: true, timeout: 600000 });
  const mounts = bind(tar, '/image.tar');
  scan(
    'trivy-' + role,
    'trivy',
    [...mounts, '-v', 'x402-review-trivy-cache:/cache'],
    [
      'image',
      '--timeout',
      '12m',
      '--cache-dir',
      '/cache',
      '--skip-db-update',
      '--offline-scan',
      '--scanners',
      'vuln',
      '--format',
      'json',
      '--input',
      '/image.tar',
    ],
  );
  scan('dockle-' + role, 'dockle', mounts, ['--format', 'json', '--input', '/image.tar']);
  for (const tool of ['trivy', 'dockle']) results[tool + '-' + role].subject = image;
}
assert(head === git('rev-parse', 'HEAD') && !git('status', '--porcelain'));
writeFileSync(resolve(dir, 'index.json'), JSON.stringify(results, null, 2));
if (Object.values(results).some((r) => r.status !== 'PASS')) process.exitCode = 1;
