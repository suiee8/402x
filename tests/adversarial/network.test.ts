import { Readable } from 'node:stream';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import {
  boundedBytes,
  clearSocket,
  destination,
  headersOf,
  safeAddress,
  validateResponse,
} from '../../packages/network/index.js';
import { ENDPOINT } from '../../packages/shared/index.js';

it('refuses to remove a regular file in place of a service socket', () => {
  const dir = mkdtempSync(join(tmpdir(), 'socket-check-'));
  try {
    const path = join(dir, 'upstream.sock');
    clearSocket(path);
    writeFileSync(path, 'keep');
    expect(() => clearSocket(path)).toThrow('INVALID_SOCKET');
    expect(readFileSync(path, 'utf8')).toBe('keep');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it.each([
  '127.0.0.1',
  '0.0.0.0',
  '10.0.0.1',
  '169.254.169.254',
  '192.168.0.1',
  '172.16.1.1',
  '100.64.0.1',
  '::1',
  '::ffff:127.0.0.1',
  'fc00::1',
  'fe80::1',
  'fe80::1%eth0',
  'localhost',
])('rejects even a single unsafe DNS answer for %s', (ip) => {
  expect(() => safeAddress(['1.1.1.1', ip])).toThrow();
});
it.each([
  'http://seller.test/api/weather/demo-v1',
  'https://seller.test@evil.invalid/',
  ENDPOINT + '?target=localhost',
  ENDPOINT + '#x',
  ENDPOINT.replace('/api', '/x/../api'),
  ENDPOINT.replace('seller.test', '127.0.0.1'),
  ENDPOINT.replace('seller.test', 'seller.test:443'),
])('rejects substituted URLs before normalization %#', (url) => {
  expect(() => destination(url, 'paid')).toThrow('ENDPOINT_DENIED');
});
it('enforces limits independently of the advertised length', async () => {
  const json = { 'content-type': 'application/json' };
  expect(() => validateResponse(302, json, 4)).toThrow('REDIRECT_DENIED');
  expect(() => validateResponse(200, { ...json, 'content-length': '5' }, 4)).toThrow(
    'BODY_TOO_LARGE',
  );
  expect(() => validateResponse(200, { 'content-type': 'text/html' }, 4)).toThrow('INVALID_MIME');
  expect(() => headersOf(['Content-Length', '1', 'Transfer-Encoding', 'chunked'])).toThrow(
    'AMBIGUOUS_LENGTH',
  );
  expect(() => headersOf(['Payment-Response', 'a', 'payment-response', 'b'])).toThrow(
    'DUPLICATE_HEADER',
  );
  await expect(boundedBytes(Readable.from([Buffer.alloc(3), Buffer.alloc(2)]), 4)).rejects.toThrow(
    'BODY_TOO_LARGE',
  );
});
