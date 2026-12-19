import { lookup } from 'node:dns/promises';
import { createServer, connect } from 'node:net';
import { chmodSync, existsSync, lstatSync, unlinkSync } from 'node:fs';
import { safeAddress } from '../../packages/network/index.js';
import { check } from '../../packages/shared/index.js';

// Destination is fixed by the service, never taken from transmitted bytes.
// Forward opaque TCP only. TLS authenticates the origin end-to-end inside the caller.
export function relay(role: 'rpc' | 'facilitator') {
  const host = role === 'rpc' ? 'sepolia.base.org' : 'x402.org';
  const path = '/' + role + '/upstream.sock';
  if (existsSync(path)) {
    check(lstatSync(path).isSocket(), 'INVALID_SOCKET');
    unlinkSync(path);
  }
  const server = createServer(async (inbound) => {
    inbound.on('error', () => inbound.destroy());
    inbound.setTimeout(35000, () => inbound.destroy());
    try {
      const answers = await lookup(host, { all: true, verbatim: true });
      const ip = safeAddress(answers.map((a) => a.address));
      if (inbound.destroyed) return;
      const upstream = connect({ host: ip, port: 443 });
      upstream.setTimeout(35000, () => upstream.destroy());
      upstream.on('error', () => inbound.destroy());
      inbound.once('close', () => upstream.destroy());
      upstream.once('close', () => inbound.destroy());
      upstream.once('connect', () => {
        if (upstream.remoteAddress !== ip) {
          upstream.destroy();
          return;
        }
        inbound.pipe(upstream).pipe(inbound);
      });
    } catch {
      inbound.destroy();
    }
  });
  server.maxConnections = 12;
  server.listen(path, () => chmodSync(path, 0o600));
}
const kind = process.argv[2];
check(kind === 'rpc' || kind === 'facilitator', 'INVALID_RELAY');
relay(kind);
