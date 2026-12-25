// Two disposable processes, no host ports, credentials, or persistent volumes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const image = 'x402-phase1-runtime:local';
const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
const net = 'x402-check-' + randomUUID();
const control = [
  '--pull=never',
  '--read-only',
  '--cap-drop=ALL',
  '--security-opt=no-new-privileges',
];
const server = "require('node:net').createServer(s=>s.end()).listen(8080,'0.0.0.0')";
const client = `
const s=require('node:net').connect(8080,process.argv[1]);
s.setTimeout(3000,()=>{console.log('blocked');s.destroy()});
s.on('connect',()=>{console.log('connected');s.destroy()});
s.on('error',e=>{if(!['ETIMEDOUT','EHOSTUNREACH','EACCES'].includes(e.code))throw e;console.log('blocked')});
`;
docker(
  'network',
  'create',
  '--driver',
  'bridge',
  '--opt',
  'com.docker.network.bridge.enable_icc=false',
  '--opt',
  'com.docker.network.bridge.host_binding_ipv4=127.0.0.1',
  net,
);
try {
  const id = docker('run', '-d', ...control, '--network', net, image, '-e', server);
  try {
    const ip = docker(
      'inspect',
      '--format={{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}',
      id,
    );
    assert.match(ip, /^\d+\.\d+\.\d+\.\d+$/);
    const local = () => docker('exec', id, '/nodejs/bin/node', '-e', client, ip);
    assert.equal(local(), 'connected');
    assert.equal(
      docker('run', '--rm', ...control, '--network', net, image, '-e', client, ip),
      'blocked',
    );
    assert.equal(local(), 'connected');
    console.log('Relay bridge blocked peer traffic while the local listener remained available.');
  } finally {
    docker('rm', '-f', id);
  }
} finally {
  docker('network', 'rm', net);
}
