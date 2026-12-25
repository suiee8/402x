import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { takeDevelopmentInput } from '../infra/containers/dev-key.mjs';
import { localRuntime } from '../dist/scripts/local-runtime.js';

const action = process.argv[2];
const opts = { encoding: 'utf8', windowsHide: true, maxBuffer: 65536 };
function run(program, args, input) {
  const r = spawnSync(program, args, {
    ...opts,
    env: localRuntime(process.env),
    input,
    timeout: 120000,
  });
  if (r.status !== 0) throw new Error('SETUP_COMMAND_FAILED');
  return r.stdout;
}
function certs() {
  const gitOpenSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
  const binary = process.platform === 'win32' && existsSync(gitOpenSSL) ? gitOpenSSL : 'openssl';
  const material = run(binary, [
    'req',
    '-new',
    '-x509',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:P-256',
    '-nodes',
    '-keyout',
    '-',
    '-days',
    '90',
    '-sha256',
    '-subj',
    '/CN=seller.test',
    '-addext',
    'subjectAltName=DNS:seller.test',
    '-addext',
    'extendedKeyUsage=serverAuth',
    '-addext',
    'basicConstraints=critical,CA:FALSE',
  ]);
  const key = material.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)?.[0];
  const cert = material.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)?.[0];
  if (!key || !cert) throw new Error('TLS_GENERATION_FAILED');
  return JSON.stringify({ key, cert });
}
const compose = ['compose', '-p', 'x402-phase1', '-f', 'infra/bootstrap.yaml'];
let devInput;
try {
  if (!['wallet', 'certs', 'all', 'dev'].includes(action)) throw new Error('BAD_ACTION');
  devInput = takeDevelopmentInput(action, process.env);
  const fresh = action !== 'certs';
  const cfg = readFileSync(existsSync('.env') ? '.env' : '.env.example', 'utf8');
  const values = parseEnv(cfg);
  if (fresh) {
    const volumes = run('docker', ['volume', 'ls', '--format', '{{.Name}}']).split(/\r?\n/);
    if (
      values.BUYER_PUBLIC_ADDRESS ||
      values.SELLER_PAY_TO_ADDRESS ||
      ['vault', 'unlock', 'offline-receiver', 'ledger', 'seller-db'].some((name) =>
        volumes.includes('x402-phase1_' + name),
      )
    ) {
      throw new Error('EXISTING_INSTALLATION');
    }
    const { publicFields } = await import('../dist/scripts/operator.js');
    const { validateSetup } = await import('../dist/packages/config/index.js');
    validateSetup(publicFields(cfg));
    if (!/^BUYER_PUBLIC_ADDRESS=\r?$/m.test(cfg) || !/^SELLER_PAY_TO_ADDRESS=\r?$/m.test(cfg))
      throw new Error('ADDRESS_FIELDS_MISSING');
  }
  const build = spawnSync(
    'docker',
    [...compose, 'build', 'wallet-init', ...(fresh ? ['state-init'] : [])],
    {
      stdio: 'inherit',
      env: localRuntime(process.env),
      windowsHide: true,
      timeout: 600000,
    },
  );
  if (build.status !== 0) throw new Error('BUILD_FAILED');
  if (fresh) {
    const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
    const walletArgs = [...compose, 'run', '--rm', '--no-deps', '-T', 'wallet-init'];
    if (devInput) walletArgs.push('bootstrap.mjs', 'dev-wallet');
    const addresses = z
      .strictObject({ buyer: address, seller: address })
      .parse(JSON.parse(run('docker', walletArgs, devInput)));
    devInput?.fill(0);
    const configured = cfg
      .replace(/^BUYER_PUBLIC_ADDRESS=.*$/m, 'BUYER_PUBLIC_ADDRESS=' + addresses.buyer)
      .replace(/^SELLER_PAY_TO_ADDRESS=.*$/m, 'SELLER_PAY_TO_ADDRESS=' + addresses.seller);
    run(
      'docker',
      [...compose, 'run', '--rm', '--no-deps', '-T', 'state-init'],
      JSON.stringify(parseEnv(configured)),
    );
    writeFileSync('.env', configured, { mode: 0o600 });
    console.log('Buyer (fund with Base Sepolia test USDC only)', addresses.buyer);
    console.log('Demo recipient', addresses.seller);
  }
  if (action !== 'wallet') {
    const cert = z
      .strictObject({ certificate: z.string().regex(/^[0-9A-F:]+$/), expires: z.string().max(64) })
      .parse(
        JSON.parse(
          run('docker', [...compose, 'run', '--rm', '--no-deps', '-T', 'cert-init'], certs()),
        ),
      );
    console.log('Pinned local seller certificate', cert.certificate, cert.expires);
  }
} catch (error) {
  console.error(
    error.message === 'EXISTING_INSTALLATION'
      ? 'Existing installation detected. Use the original Docker engine and follow the README resume procedure.'
      : 'Setup failed. Check Docker, OpenSSL, your public configuration and volume ownership. Existing wallet files are never overwritten.',
  );
  process.exitCode = 1;
} finally {
  devInput?.fill(0);
}
