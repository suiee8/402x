import { createServer } from 'node:https';
import type { RequestListener } from 'node:http';
import { chmodSync, readFileSync } from 'node:fs';
import { reason, requireIsolation } from '../../../packages/shared/index.js';
import { config, environment } from '../../../packages/config/index.js';
import { clearSocket, transport } from '../../../packages/network/index.js';
import { SellerJournal } from './facilitator.js';
import { sellerApp } from './routes.js';

export async function serve() {
  process.umask(0o077);
  requireIsolation();
  const p = config(environment());
  const journal = new SellerJournal('/seller-state/journal.sqlite');
  const cert = readFileSync('/trust/seller.pem');
  const app = await sellerApp(p, transport(cert), journal, process.argv[2] === '--outage');
  const path = '/seller/api.sock';
  clearSocket(path);
  const server = sellerServer(cert, readFileSync('/tls/key.pem'), app);
  server.listen(path, () => {
    chmodSync(path, 0o600);
    process.stdout.write('seller ready\n');
  });
  process.once('SIGTERM', () => server.close(() => journal.close()));
}
export function sellerServer(cert: Buffer, key: Buffer, app: RequestListener) {
  const server = createServer(
    {
      cert,
      key,
      minVersion: 'TLSv1.2',
      maxHeaderSize: 32768,
      headersTimeout: 5000,
      requestTimeout: 10000,
      keepAliveTimeout: 1000,
    },
    app,
  );
  server.maxConnections = 10;
  server.setTimeout(35000, (socket) => socket.destroy());
  return server;
}
if (import.meta.main)
  serve().catch((e) => {
    process.stderr.write(reason(e) + '\n');
    process.exitCode = 1;
  });
