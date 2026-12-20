import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const image = 'x402-phase1-runtime:local';
const meta = JSON.parse(
  execFileSync('docker', ['image', 'inspect', image], { encoding: 'utf8' }),
)[0];
assert.equal(meta.Config.User, '65532:65532');
assert.deepEqual(meta.Config.Entrypoint, ['/nodejs/bin/node']);
assert(!meta.Config.ExposedPorts && !meta.Config.Volumes);
assert(!meta.Config.Env?.some((x) => /TOKEN|PASSWORD|PRIVATE|SECRET|KEY=/.test(x)));
const probe = `const fs=require('node:fs'); for(const f of ['/usr/bin/npm','/sbin/apk','/bin/sh','/app/.env','/app/.git','/vault/buyer.key','/unlock/key','/state/ledger.sqlite'])if(fs.existsSync(f)) process.exit(1);
for(const path of ['/app','/nodejs'])if(fs.existsSync(path)) for(const f of fs.readdirSync(path,{recursive:true,withFileTypes:true})){
if(f.isFile()&&(fs.lstatSync(require('node:path').join(f.parentPath,f.name)).mode&0o6000))process.exit(1)
}`;
execFileSync(
  'docker',
  [
    'run',
    '--pull=never',
    '--rm',
    '--network',
    'none',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--read-only',
    image,
    '-e',
    probe,
  ],
  { windowsHide: true },
);
// Inspect the entire flattened filesystem as metadata. The runtime user cannot
// traverse some library directories and is never given additional capabilities.
const id = execFileSync(
  'docker',
  ['create', '--network', 'none', '--read-only', '--cap-drop', 'ALL', image],
  { encoding: 'utf8' },
).trim();
assert.match(id, /^[0-9a-f]{64}$/);
try {
  const extract = spawn('docker', ['export', id], { windowsHide: true });
  const listing = spawn('tar', ['-tvf', '-'], { windowsHide: true });
  const done = (p) =>
    new Promise((resolve, reject) => {
      p.once('error', reject);
      p.once('close', (code) => (code === 0 ? resolve() : reject(Error('IMAGE_LIST_FAILED'))));
    });
  let text = '';
  listing.stdout.setEncoding('utf8');
  listing.stdout.on('data', (s) => {
    text += s;
  });
  extract.stdout.pipe(listing.stdin);
  await Promise.all([done(listing), done(extract)]);
  assert(text.includes('nodejs/bin/node') && !/^-.{2}[sS]|^-.{5}[sS]/m.test(text));
} finally {
  execFileSync('docker', ['rm', id], { windowsHide: true });
}
console.log('Image metadata, restricted user, baked files and executable privilege checks passed.');
