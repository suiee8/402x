import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { connect } from 'node:tls';
import { once } from 'node:events';
import { it, expect } from 'vitest';
import { localTLS } from '../fixtures/local.js';
import {
  transport,
  headersOf,
  validateResponse,
  safeAddress,
  destination,
} from '../../packages/network/index.js';
import { paymentHeader, ENDPOINT } from '../../packages/shared/index.js';

it('accepts only routable DNS answers and pins the selected literal', () => {
  const v6 = '2606:4700:4700::1111';
  expect(safeAddress([v6])).toBe(v6);
  expect(safeAddress([v6, '1.1.1.1'])).toBe('1.1.1.1');
  for (const ip of [
    '::',
    '192.0.0.8',
    '2001:db8::1',
    'ff02::1',
    '224.0.0.1',
    '0177.0.0.1',
    '2130706433',
  ])
    expect(() => safeAddress(['1.1.1.1', ip])).toThrow();
  for (const host of ['0x7f000001', '2130706433', 'seller.test:8443', 'xn--seller.test'])
    expect(() => destination(ENDPOINT.replace('seller.test', host), 'paid')).toThrow(
      'ENDPOINT_DENIED',
    );
});

it('denies ambiguous, oversized, legacy and compressed headers before decoding', () => {
  expect(() => headersOf(['x-payment', 'legacy'])).toThrow('LEGACY_PROTOCOL');
  expect(() => headersOf(['payment-required', 'x', 'PAYMENT-REQUIRED', 'x'])).toThrow(
    'DUPLICATE_HEADER',
  );
  expect(() => headersOf(['payment-unknown', 'x'])).toThrow('UNKNOWN_PAYMENT_HEADER');
  expect(() => headersOf(['a', 'x'.repeat(16384), 'b', 'x'.repeat(16384)])).toThrow(
    'HEADER_TOO_LARGE',
  );
  expect(() => headersOf(['Content-Encoding', 'gzip'])).toThrow('UNSUPPORTED_ENCODING');
  expect(headersOf(['Content-Encoding', 'identity'])).toMatchObject({
    'content-encoding': 'identity',
  });
  expect(() => validateResponse(200, {}, 100)).toThrow('INVALID_MIME');
  expect(paymentHeader('PAYMENT-REQUIRED', 'ok')('payment-signature')).toBeUndefined();
});

it('authenticates the local test leaf over the platform socket before HTTP', async () => {
  const server = await localTLS(() => {});
  const socket = connect({ path: server.path, ca: server.cert, servername: 'seller.test' });
  try {
    await once(socket, 'secureConnect');
    expect(socket.authorized).toBe(true);
  } finally {
    socket.destroy();
    server.close();
  }
});

it('never follows a redirect on a signed route, even to the same origin', async () => {
  let hits = 0;
  const server = await localTLS((_req, res) => {
    hits++;
    res.writeHead(307, { Location: ENDPOINT, 'Content-Type': 'application/json' }).end('{}');
  });
  try {
    await expect(server.send('paid', { authorization: 'canary' })).rejects.toThrow(
      'REDIRECT_DENIED',
    );
    expect(hits).toBe(1);
  } finally {
    server.close();
  }
});

it('rejects an undeclared payment trailer conflicting with the original response', async () => {
  const server = await localTLS((_req, res) => {
    res.writeHead(402, { 'Content-Type': 'application/json', 'Payment-Required': 'e30=' });
    res.write('{}');
    res.addTrailers({ 'Payment-Response': 'e30=' });
    res.end();
  });
  try {
    await expect(server.send('paid')).rejects.toThrow('RESPONSE_TRAILERS');
  } finally {
    server.close();
  }
});

it.each([
  ['Payment-Signature', ''],
  ['Payment-Required', ''],
  ['Payment-Response', ''],
  ['Transfer-Encoding', 'gzip, chunked'],
])('rejects ambiguous framing or an empty %s header', (name, value) => {
  expect(() => headersOf([name, value])).toThrow();
});

it('rejects invalid TLS trust before any HTTP request', async () => {
  let hits = 0;
  const server = await localTLS((_req, res) => {
    hits++;
    res.end();
  });
  try {
    await expect(transport(Buffer.from('invalid'), server.path)('health')).rejects.toThrow(
      'TRANSPORT_FAILURE',
    );
    expect(hits).toBe(0);
  } finally {
    server.close();
  }
});

it('bounds chunked data, compression and truncated JSON on real TLS connections', async () => {
  const server = await localTLS((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/health') {
      res.setHeader('Content-Encoding', 'gzip');
      res.end('compressed');
      return;
    }
    if (req.url === '/catalog') {
      res.setHeader('Content-Length', '50');
      res.write('{');
      setImmediate(() => res.socket?.destroy());
      return;
    }
    res.write('x'.repeat(32768));
    res.end('y'.repeat(32769));
  });
  try {
    await expect(server.send('health')).rejects.toThrow('UNSUPPORTED_ENCODING');
    await expect(server.send('catalog')).rejects.toThrow('TRUNCATED_RESPONSE');
    await expect(server.send('paid')).rejects.toThrow('BODY_TOO_LARGE');
  } finally {
    server.close();
  }
});

it('aborts a stalled TLS handshake on the connection deadline', async () => {
  const path = (process.platform === 'win32' ? '\\\\.\\pipe\\' : '/tmp/') + 'stall-' + randomUUID();
  const server = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    socket.resume();
  });
  server.listen(path);
  await once(server, 'listening');
  try {
    await expect(transport(Buffer.from('invalid'), path)('health')).rejects.toThrow(
      'CONNECT_TIMEOUT',
    );
  } finally {
    server.close();
  }
});

it('checks the method, upper request size and authorization route before opening a socket', async () => {
  const send = transport(Buffer.from('unused'));
  await expect(send('rpc')).rejects.toThrow('METHOD_DENIED');
  await expect(send('settle', { payload: {}, authorization: 'test' })).rejects.toThrow(
    'PAYMENT_HEADER_DENIED',
  );
  await expect(send('verify', { payload: 'x'.repeat(65536) })).rejects.toThrow('REQUEST_TOO_LARGE');
});
