// Use the rendered role definitions. Strip all persistent storage, service dependencies
// and real environment values before asking Docker to start a disposable probe.
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
const env = {
  ...parseEnv(readFileSync('.env.example', 'utf8')),
  BUYER_PUBLIC_ADDRESS: 'public-placeholder',
  SELLER_PAY_TO_ADDRESS: 'public-placeholder',
};
function docker(args, input) {
  const r = spawnSync('docker', args, {
    env: { ...process.env, ...env },
    input,
    windowsHide: true,
    encoding: 'utf8',
    timeout: 90000,
  });
  if (r.status !== 0)
    throw Error(
      'DISPOSABLE_PROBE_FAILED ' +
        (r.stderr
          ?.split('\n')
          .filter((x) => !x.includes('environment'))
          .at(-2) ?? ''),
    );
  return r.stdout.trim();
}
const { services } = JSON.parse(
  docker([
    'compose',
    '--env-file',
    '.env.example',
    '-f',
    'infra/compose.yaml',
    '--profile',
    'cli',
    'config',
    '--format',
    'json',
  ]),
);
const probe = `
const fs=require('node:fs'),assert=require('node:assert/strict')
assert.equal(process.getuid(),65532)
assert.deepEqual(Object.keys(require('node:os').networkInterfaces()),['lo'])
assert(!fs.existsSync('/var/run/docker.sock')&&!fs.existsSync('/vault/buyer.key')&&!fs.existsSync('/state/ledger.sqlite'))
assert(/^CapEff:\\s*0+$/m.test(fs.readFileSync('/proc/self/status','utf8')))
assert(/^NoNewPrivs:\\s*1$/m.test(fs.readFileSync('/proc/self/status','utf8')))
assert(/^Max core file size\\s+0\\s+0\\s/m.test(fs.readFileSync('/proc/self/limits','utf8')))
assert.throws(()=>fs.writeFileSync('/app/write-test','x'),{code:'EROFS'})
const s=require('node:net').connect(443,'192.0.2.1')
s.setTimeout(2000,()=>process.exit(1))
s.on('connect',()=>process.exit(1))
s.on('error',e=>{assert.equal(e.code,'ENETUNREACH');console.log('DENIED')})
`;
const active = {};
for (const name of ['planner', 'payment', 'seller', 'inspector', 'ollama']) {
  const {
    image,
    user,
    network_mode,
    read_only,
    cap_drop,
    security_opt,
    ulimits,
    mem_limit,
    pids_limit,
    cpus,
  } = services[name];
  assert.equal(network_mode, name === 'planner' ? 'service:ollama' : 'none');
  assert.equal(image, name === 'ollama' ? services.ollama.image : 'x402-phase1-runtime:local');
  active[name] = {
    image: services.payment.image,
    pull_policy: 'never',
    user,
    network_mode,
    read_only,
    cap_drop,
    security_opt,
    ulimits: { ...ulimits, core: 0 },
    mem_limit,
    pids_limit,
    cpus,
    command: ['-e', 'setInterval(()=>{},1000)'],
  };
}
const project = 'probe-' + randomUUID();
const compose = (...args) =>
  docker(
    ['compose', '--env-file', '.env.example', '-p', project, '-f', '-', ...args],
    JSON.stringify({ services: active }),
  );
try {
  compose('up', '-d', 'ollama');
  for (const role of ['planner', 'payment', 'seller', 'inspector']) {
    assert.equal(compose('run', '--rm', '--no-deps', '-T', role, '-e', probe), 'DENIED');
    console.log(role, 'PASS');
  }
} finally {
  compose('down', '--timeout', '3');
}
