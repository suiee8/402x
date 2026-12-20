import { lookup } from 'node:dns/promises';
import { createServer, connect } from 'node:net';
import { chmodSync } from 'node:fs';
import { clearSocket, safeAddress } from '../../packages/network/index.js';
import { FACILITATOR, RPC, WITNESS } from '../../packages/config/index.js';
import { check } from '../../packages/shared/index.js';

// Destination is fixed by the service, never taken from transmitted bytes.
// Forward opaque TCP only. TLS authenticates the origin end-to-end inside the caller.
export function relay(role: 'rpc' | 'facilitator' | 'witness') {
  const host = new URL({ rpc: RPC, facilitator: FACILITATOR, witness: WITNESS }[role]).hostname;
  const path = '/' + role + '/upstream.sock';
  clearSocket(path);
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
  // As container PID 1, handle Compose shutdown explicitly. Stop accepting new
  // connections and let existing streams finish under their normal timeouts.
  process.once('SIGTERM', () => server.close());
}
const kind = process.argv[2];
check(kind === 'rpc' || kind === 'facilitator' || kind === 'witness', 'INVALID_RELAY');
relay(kind);
