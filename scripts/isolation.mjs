import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const configOnly = process.argv[2] === '--config-only';
const compose = [
  'compose',
  '--env-file',
  configOnly ? '.env.example' : '.env',
  '-f',
  'infra/compose.yaml',
  '--profile',
  'cli',
];
function command(args, prefix = compose) {
  const r = spawnSync('docker', [...prefix, ...args], {
    ...(configOnly
      ? {
          env: {
            ...process.env,
            BUYER_PUBLIC_ADDRESS: 'config-check',
            SELLER_PAY_TO_ADDRESS: 'config-check',
          },
        }
      : {}),
    timeout: 90000,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: 524288,
  });
  // Compose config can contain environment values. Never print it on failure.
  assert.equal(r.status, 0, 'Isolation check could not run. Check sandbox health.');
  return JSON.parse(r.stdout);
}
const { services, volumes, networks } = command(['config', '--format', 'json']);
assert.deepEqual(Object.keys(networks).sort(), ['facilitator-only', 'rpc-only', 'witness-only']);
for (const network of Object.values(networks)) {
  assert.equal(network.driver, 'bridge');
  assert.deepEqual(network.driver_opts, {
    'com.docker.network.bridge.enable_icc': 'false',
    'com.docker.network.bridge.host_binding_ipv4': '127.0.0.1',
  });
}
if (configOnly) {
  const outage = command(['-f', 'infra/outage.yaml', 'config', '--format', 'json']);
  assert.deepEqual(outage.volumes, volumes);
  assert.deepEqual(outage.networks, networks);
  assert.deepEqual(outage.services, {
    ...services,
    seller: { ...services.seller, command: ['dist/apps/seller/src/server.js', '--outage'] },
  });
}
function checkRuntimeEnvironment(spec) {
  for (const key of Object.keys(spec.environment ?? {})) {
    assert(
      !/^(LANG|LANGUAGE|NLSPATH|LOCPATH|LC_.*|GLIBC_TUNABLES|LD_.*|NODE_OPTIONS|NODE_PATH|GCONV_PATH|OPENSSL_.*)$/.test(
        key,
      ),
      'Runtime environment override',
    );
  }
}
if (configOnly) {
  const bootstrap = command(
    ['config', '--format', 'json'],
    ['compose', '--env-file', '.env.example', '-f', 'infra/bootstrap.yaml'],
  );
  for (const spec of Object.values(bootstrap.services)) checkRuntimeEnvironment(spec);
}
for (const name of ['vault', 'unlock', 'ledger', 'seller-db', 'tls', 'trust', 'models']) {
  assert.equal(volumes[name].external, true);
  assert.equal(volumes[name].name, 'x402-phase1_' + name);
}
const mounts = {
  ops: ['ledger:/state'],
  release: ['ledger:/state', 'rpc:/rpc:ro', 'witness:/witness:ro', 'trust:/trust:ro'],
  inspector: [
    'ledger:/state',
    'rpc:/rpc:ro',
    'witness:/witness:ro',
    'trust:/trust:ro',
    'seller:/seller:ro',
  ],
  payment: [
    'ledger:/state',
    'vault:/vault:ro',
    'unlock:/unlock:ro',
    'rpc:/rpc:ro',
    'witness:/witness:ro',
    'trust:/trust:ro',
    'seller:/seller:ro',
  ],
  planner: [],
  ollama: ['models:/models:ro'],
  seller: [
    'seller:/seller',
    'seller-db:/seller-state',
    'trust:/trust:ro',
    'tls:/tls:ro',
    'facilitator:/facilitator:ro',
  ],
  'rpc-relay': ['rpc:/rpc'],
  'witness-relay': ['witness:/witness'],
  'facilitator-relay': ['facilitator:/facilitator'],
};
assert.deepEqual(Object.keys(services).sort(), Object.keys(mounts).sort());
for (const [name, spec] of Object.entries(services)) {
  assert.equal(spec.environment?.X402_RELEASE_OPERATOR, name === 'release' ? '1' : undefined);
  if (name !== 'ollama') checkRuntimeEnvironment(spec);
  assert.equal(spec.user, '65532:65532');
  assert.equal(spec.read_only, true);
  assert(spec.pids_limit > 0 && spec.mem_limit > 0 && Number(spec.cpus) > 0);
  // Compose omits zero-valued fields when rendering a limit as JSON.
  const core = spec.ulimits.core;
  assert(
    core === 0 ||
      (core &&
        typeof core === 'object' &&
        Object.keys(core).every((k) => ['soft', 'hard'].includes(k) && core[k] === 0)),
  );
  assert.equal(spec.logging.driver, 'local');
  assert.equal(spec.logging.options['max-size'], '1m');
  assert.equal(spec.logging.options['max-file'], '2');
  assert.deepEqual(spec.cap_drop, ['ALL']);
  assert(spec.security_opt.includes('no-new-privileges:true'));
  assert(!spec.privileged && !spec.cap_add && !spec.devices && !spec.ports && !spec.volumes_from);
  const actual = (spec.volumes ?? []).map((v) => {
    assert.equal(v.type, 'volume');
    return v.source + ':' + v.target + (v.read_only ? ':ro' : '');
  });
  assert.deepEqual(actual.sort(), mounts[name].sort());
  if (name.endsWith('-relay')) {
    assert.equal(spec.healthcheck.start_period, '20s');
    assert.deepEqual(Object.keys(spec.networks), [name.replace('-relay', '-only')]);
    assert.equal(spec.stop_grace_period, '40s');
  } else {
    assert.equal(spec.network_mode, name === 'planner' ? 'service:ollama' : 'none');
  }
}

if (configOnly) {
  console.log('Compose restrictions verified without starting services.');
  process.exit(0);
}
// Probe the real network namespaces. No request is sent, even on a misconfigured host.
const probe = `
const fs = require('node:fs');
const check = require('node:assert/strict');
check.equal(process.getuid(), 65532);
check(/^Max core file size\\s+0\\s+0\\s/m.test(fs.readFileSync('/proc/self/limits','utf8')));
check.deepEqual(Object.keys(require('node:os').networkInterfaces()), ['lo']);
check(!fs.existsSync('/var/run/docker.sock') && !fs.existsSync('/vault/buyer.key'));
check(!process.env.WALLET_SECRET_FILE && !process.env.BUYER_PRIVATE_KEY);
check(/^CapEff:\\s*0+$/m.test(fs.readFileSync('/proc/self/status', 'utf8')));
check(/^NoNewPrivs:\\s*1$/m.test(fs.readFileSync('/proc/self/status', 'utf8')));
const s = require('node:net').connect(443, '192.0.2.1');
s.setTimeout(2000, () => process.exit(1));
s.on('connect', () => process.exit(1));
s.on('error', (e) => { check.equal(e.code, 'ENETUNREACH'); console.log('true'); });
`;
for (const role of ['inspector', 'planner']) {
  assert.equal(command(['run', '--rm', '--no-deps', '-T', role, '-e', probe]), true);
}
assert.equal(command(['exec', '-T', 'seller', '/nodejs/bin/node', '-e', probe]), true);
console.log('Compose restrictions and inspector/planner/seller network isolation verified.');
