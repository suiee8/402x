import { afterEach, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { clearSocket, transport } from '../../packages/network/index.js';

const posts = vi.hoisted(() => vi.fn());
const readCert = vi.hoisted(() => vi.fn(() => Buffer.from('fixture CA')));
const unlink = vi.hoisted(() => vi.fn());
vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  readFileSync: readCert,
  existsSync: () => true,
  lstatSync: () => ({ isSocket: () => true }),
  unlinkSync: unlink,
}));
function response() {
  return Object.assign(Readable.from([Buffer.from('{}')], { autoDestroy: false }), {
    statusCode: 200,
    rawHeaders: ['content-type', 'application/json'],
    rawTrailers: [],
    complete: true,
  });
}
type Exchange = (req: EventEmitter, receive: (reply: Readable) => void, body?: string) => void;
const exchange = vi.fn<Exchange>((req, receive) => {
  receive(response());
  req.emit('close');
});
const destroy = vi.fn();
vi.mock('node:https', () => ({
  request: (options: unknown, receive: (reply: Readable) => void) => {
    posts(options);
    const req = new EventEmitter();
    return Object.assign(req, {
      end: (body?: string) => exchange(req, receive, body),
      destroy,
    });
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('pins each external POST to its relay with hostname verification and no payment header', async () => {
  const send = transport(Buffer.from('unused'));
  for (const [route, hostname, socketPath] of [
    ['rpc', 'sepolia.base.org', '/rpc/upstream.sock'],
    ['witness', 'base-sepolia-rpc.publicnode.com', '/witness/upstream.sock'],
    ['verify', 'x402.org', '/facilitator/upstream.sock'],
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
  expect(posts).toHaveBeenCalledTimes(4);
});

it('frames the exact 64 KiB JSON byte limit and rejects one extra byte before sending', async () => {
  const send = transport(Buffer.from('unused'));
  const payload = 'é'.repeat(32767);
  await expect(send('verify', { payload })).resolves.toMatchObject({ status: 200 });
  expect(exchange.mock.calls[0]?.[2]).toBe(JSON.stringify(payload));
  expect(posts.mock.calls[0]?.[0]).toMatchObject({
    path: '/facilitator/verify',
    headers: {
      Host: 'x402.org',
      Accept: 'application/json',
      'Accept-Encoding': 'identity',
      'Cache-Control': 'no-store',
      Connection: 'close',
      'Content-Type': 'application/json',
      'Content-Length': '65536',
    },
  });
  await expect(send('verify', { payload: payload + 'x' })).rejects.toThrow('REQUEST_TOO_LARGE');
  expect(posts).toHaveBeenCalledTimes(1);
});

it('uses the default seller trust file and socket for the paid GET without a request body', async () => {
  await transport()('paid', { authorization: 'fixture' });
  expect(readCert).toHaveBeenCalledWith('/trust/seller.pem');
  expect(posts.mock.calls[0]?.[0]).toMatchObject({
    method: 'GET',
    socketPath: '/seller/api.sock',
    ca: Buffer.from('fixture CA'),
    servername: 'seller.test',
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    headers: { 'PAYMENT-SIGNATURE': 'fixture' },
  });
  expect(exchange.mock.calls[0]?.[2]).toBeUndefined();
});

it('removes the verified stale socket at the requested path', () => {
  clearSocket('/fixture/stale.sock');
  expect(unlink).toHaveBeenCalledExactlyOnceWith('/fixture/stale.sock');
});

it.each(['caller', 'deadline'])('forwards cancellation from the %s to HTTPS', async (source) => {
  const caller = new AbortController();
  const deadline = new AbortController();
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
  await transport(Buffer.from('unused'))('health', { signal: caller.signal });
  const signal = posts.mock.calls[0]?.[0].signal as AbortSignal;
  expect(signal.aborted).toBe(false);
  const reason = new Error(source);
  (source === 'caller' ? caller : deadline).abort(reason);
  expect(signal.reason).toBe(reason);
});

it('extends the request deadline only for authorized delivery and settlement', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  const send = transport(Buffer.from('unused'));
  await send('paid');
  await send('paid', { authorization: 'fixture' });
  await send('settle', { payload: {} });
  await send('verify', { payload: {} });
  expect(timeout.mock.calls).toEqual([[15000], [30000], [30000], [15000]]);
});

it.each([true, false])('disposes the response stream when complete is %s', async (complete) => {
  const reply = response();
  reply.complete = complete;
  exchange.mockImplementationOnce((req, receive) => {
    receive(reply);
    req.emit('close');
  });
  const result = transport(Buffer.from('unused'))('health');
  if (complete) await expect(result).resolves.toMatchObject({ body: '{}' });
  else await expect(result).rejects.toThrow('TRUNCATED_RESPONSE');
  expect(reply.destroyed).toBe(true);
});

it('reports a request error after headers as a truncated response', async () => {
  exchange.mockImplementationOnce((req, receive) => {
    receive(response());
    req.emit('error', new Error('reset'));
    req.emit('close');
  });
  await expect(transport(Buffer.from('unused'))('health')).rejects.toThrow('TRUNCATED_RESPONSE');
});

it.each(['secureConnect', 'close'])('cancels the connection timer on %s', async (event) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  exchange.mockImplementationOnce((req, receive) => {
    const socket = new EventEmitter();
    req.emit('socket', socket);
    vi.advanceTimersByTime(4999);
    if (event === 'close') {
      req.emit('error', new Error('connection closed'));
      req.emit('close');
    } else {
      socket.emit('secureConnect');
      receive(response());
    }
    vi.advanceTimersByTime(1);
  });
  const result = transport(Buffer.from('unused'))('health');
  if (event === 'close') await expect(result).rejects.toThrow('TRANSPORT_FAILURE');
  else await expect(result).resolves.toMatchObject({ status: 200 });
  expect(destroy).not.toHaveBeenCalled();
});
