import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const docker = (...args) =>
  execFileSync('docker', args, { windowsHide: true, encoding: 'utf8', timeout: 300000 }).trim();
const safe = [
  '--rm',
  '--pull=never',
  '--read-only',
  '--cap-drop',
  'ALL',
  '--security-opt',
  'no-new-privileges',
  '--user',
  '1000:1000',
  '--pids-limit',
  '100',
  '--memory',
  '1024m',
  '--cpus',
  '2',
  '--ulimit',
  'core=0',
  '--tmpfs',
  '/tmp:rw,nosuid,nodev,size=64m',
];
const image = 'phase1-check:local';
const id = docker(
  'run',
  '-d',
  ...safe,
  '--network',
  'none',
  image,
  'node',
  'scripts/red-seller.mjs',
);
assert.match(id, /^[a-f0-9]{64}$/);
try {
  const output = docker(
    'run',
    ...safe,
    '--tmpfs',
    '/app/dist:rw,nosuid,nodev,size=16m,uid=1000',
    '--network',
    'container:' + id,
    image,
    'sh',
    '-ec',
    'node node_modules/typescript/bin/tsc -p tsconfig.build.json && node scripts/red-client.mjs',
  );
  console.log(output);
  assert.equal(
    output.split('\n').filter((line) => line.includes('"outcome":"BLOCKED"')).length,
    13,
  );
} finally {
  docker('stop', id);
}
