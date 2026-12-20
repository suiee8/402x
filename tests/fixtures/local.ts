import { randomUUID } from 'node:crypto';
import { sellerServer } from '../../apps/seller/src/server.js';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { check } from '../../packages/shared/index.js';
import { transport } from '../../packages/network/index.js';
import type { RequestListener } from 'node:http';

export async function localTLS(handler: RequestListener) {
  const git = 'C:/Program Files/Git/usr/bin/openssl.exe';
  const b = spawnSync(
    process.platform === 'win32' && existsSync(git) ? git : 'openssl',
    [
      'req',
      // Avoid inheriting the host's default CA profile for a self-signed test leaf.
      '-config',
      '-',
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
      '1',
      '-sha256',
      '-subj',
      '/CN=seller.test',
      '-addext',
      'subjectAltName=DNS:seller.test',
      '-addext',
      'extendedKeyUsage=serverAuth',
      '-addext',
      'basicConstraints=critical,CA:FALSE',
    ],
    {
      input: '[req]\ndistinguished_name=dn\n[dn]\n',
      encoding: 'utf8',
      windowsHide: true,
      timeout: 20000,
    },
  );
  const key = b.stdout?.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)?.[0];
  const cert = b.stdout?.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)?.[0];
  check(key && cert, 'LOCAL_TEST_CERT_REQUIRED');
  const path = (process.platform === 'win32' ? '\\\\.\\pipe\\' : '/tmp/') + 'x402-' + randomUUID();
  const instance = sellerServer(Buffer.from(cert), Buffer.from(key), handler);
  instance.listen(path);
  await once(instance, 'listening');
  return {
    instance,
    path,
    cert,
    send: transport(Buffer.from(cert), path),
    close: () => instance.close(),
  };
}
