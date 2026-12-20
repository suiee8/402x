// Exercise PID 1 shutdown in disposable containers, never the running sandbox.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const docker = (...args) =>
  execFileSync('docker', args, { windowsHide: true, encoding: 'utf8', timeout: 30000 }).trim();

assert(process.argv.length === 2 || (process.argv.length === 3 && process.argv[2] === '--alpine'));
const image =
  process.argv[2] === '--alpine' ? 'x402-phase1-alpine:check' : 'x402-phase1-runtime:local';
for (const role of ['rpc', 'witness', 'facilitator']) {
  const id = docker(
    'create',
    '--pull=never',
    '--network=none',
    '--read-only',
    '--user=65532:65532',
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges',
    '--tmpfs',
    `/${role}:rw,nosuid,nodev,noexec,uid=65532,gid=65532,size=1m`,
    image,
    'dist/infra/containers/relay.js',
    role,
  );
  assert.match(id, /^[a-f0-9]{64}$/);
  try {
    docker('start', id);
    // Wait for a listening socket without opening a connection or querying DNS.
    docker(
      'exec',
      id,
      '/nodejs/bin/node',
      '-e',
      `
      const fs = require('node:fs');
      const path = '/${role}/upstream.sock';
      setInterval(() => {
        if (fs.existsSync(path) && fs.statSync(path).isSocket()) process.exit(0);
      }, 100);
      setTimeout(() => process.exit(1), 10000);
      `,
    );
    docker('stop', '--timeout=5', id);
    assert.equal(docker('inspect', '--format={{.State.ExitCode}}', id), '0', role + ' shutdown');
  } finally {
    docker('rm', '--force', id);
  }
}
console.log('All three isolated relays exited cleanly on SIGTERM.');
