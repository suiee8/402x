import { it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { transport } from '../../packages/network/index.js';

const posts = vi.hoisted(() => vi.fn());
vi.mock('node:https', () => ({
  request: (options: unknown, receive: (reply: Readable) => void) => {
    posts(options);
    const req = new EventEmitter();
    return Object.assign(req, {
      end: () => {
        const reply = Object.assign(Readable.from([Buffer.from('{}')]), {
          statusCode: 200,
          rawHeaders: ['content-type', 'application/json'],
          rawTrailers: [],
          complete: true,
        });
        receive(reply);
        req.emit('close');
      },
    });
  },
}));

it('pins each external POST to its relay with hostname verification and no payment header', async () => {
  const send = transport(Buffer.from('unused'));
  for (const [route, hostname, socketPath] of [
    ['rpc', 'sepolia.base.org', '/rpc/upstream.sock'],
    ['settle', 'x402.org', '/facilitator/upstream.sock'],
  ] as const) {
    await expect(send(route, { payload: {} })).resolves.toMatchObject({ status: 200, body: '{}' });
    expect(posts).toHaveBeenLastCalledWith(
      expect.objectContaining({
        hostname,
        servername: hostname,
        method: 'POST',
        socketPath,
        rejectUnauthorized: true,
        agent: false,
        headers: expect.not.objectContaining({ 'PAYMENT-SIGNATURE': expect.anything() }),
      }),
    );
  }
  expect(posts).toHaveBeenCalledTimes(2);
});
