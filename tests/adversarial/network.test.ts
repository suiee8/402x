import { Readable } from 'node:stream';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it, vi } from 'vitest';
import ipaddr from 'ipaddr.js';
import {
  boundedBytes,
  clearSocket,
  destination,
  headersOf,
  ROUTES,
  safeAddress,
  validateResponse,
} from '../../packages/network/index.js';
import { ENDPOINT } from '../../packages/shared/index.js';

it('rejects empty DNS answers before attempting address selection', () => {
  const answers: string[] = [];
  const find = vi.spyOn(answers, 'find');
  expect(() => safeAddress(answers)).toThrow('DNS_NO_ANSWER');
  expect(find).not.toHaveBeenCalled();
});

it('retains the IPv4 protocol assignment exclusion if the classifier reports unicast', () => {
  const classification = vi.spyOn(ipaddr.IPv4.prototype, 'range').mockReturnValue('unicast');
  try {
    expect(() => safeAddress(['1.1.1.1', '192.0.0.9'])).toThrow('DNS_DENIED');
    expect(safeAddress(['1.1.1.1'])).toBe('1.1.1.1');
  } finally {
    classification.mockRestore();
  }
});

it('prevents runtime replacement of a pinned payment destination', () => {
  expect(Reflect.set(ROUTES, 'paid', 'https://other.invalid')).toBe(false);
  expect(destination(ENDPOINT, 'paid').href).toBe(ENDPOINT);
});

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

it('accepts up to 32 DNS answers and checks the last answer before selecting an address', () => {
  const answers = Array.from({ length: 32 }, (_, i) => '8.8.8.' + (i + 1));
  expect(safeAddress(answers)).toBe('8.8.8.1');
  expect(() => safeAddress([])).toThrow('DNS_NO_ANSWER');
  expect(() => safeAddress([...answers, '1.1.1.1'])).toThrow('DNS_NO_ANSWER');
  expect(() => safeAddress(answers.with(-1, '127.0.0.1'))).toThrow('DNS_DENIED');
});

it.each([
  ['localhost', 'DNS_INVALID'],
  ['2606:4700:4700::1111%en0', 'DNS_INVALID'],
  ['4000::1', 'DNS_DENIED'],
  ['192.0.0.9', 'DNS_DENIED'],
] as const)('refuses the entire answer set when it contains %s', (address, code) => {
  expect(() => safeAddress(['1.1.1.1', address])).toThrow(expect.objectContaining({ code }));
});

it.each([
  [['Content-Type'], 'INVALID_HEADER'],
  [['', 'value'], 'INVALID_HEADER'],
  [['Payment-Signature', ' \t '], 'INVALID_HEADER'],
  [['Trailer', 'Payment-Response'], 'RESPONSE_TRAILERS'],
  [['Transfer-Encoding', 'gzip, chunked'], 'UNSUPPORTED_ENCODING'],
  [['X-Payment-Response', 'legacy'], 'LEGACY_PROTOCOL'],
  [['X-Payment-Required', 'legacy'], 'LEGACY_PROTOCOL'],
  [['Host', 'a', 'HOST', 'b'], 'DUPLICATE_HEADER'],
  [['Content-Type', 'application/json', 'content-type', 'text/plain'], 'DUPLICATE_HEADER'],
] as const)('rejects malformed or ambiguous raw header pairs %#', (raw, code) => {
  expect(() => headersOf([...raw])).toThrow(expect.objectContaining({ code }));
});

it('returns a header validation error when the name slot is missing', () => {
  const raw: string[] = [];
  raw[1] = 'orphaned value';
  expect(() => headersOf(raw)).toThrow(expect.objectContaining({ code: 'INVALID_HEADER' }));
});

it('keeps only the recognized fields and preserves their values under normalized names', () => {
  expect(
    headersOf([
      'Host',
      'seller.test',
      'Content-Type',
      'application/json',
      'Payment-Signature',
      'abc',
      'Transfer-Encoding',
      'Chunked',
      'X-Ignored',
      '',
      'X-Other',
      'discard',
    ]),
  ).toEqual({
    host: 'seller.test',
    'content-type': 'application/json',
    'payment-signature': 'abc',
    'transfer-encoding': 'Chunked',
  });
});

it('counts each header separately and includes name bytes and framing in the total', () => {
  const exact = 'a'.repeat(16384);
  expect(headersOf(['Payment-Required', exact])['payment-required']).toBe(exact);
  expect(() => headersOf(['Payment-Required', exact + 'a'])).toThrow('HEADER_TOO_LARGE');
  // Two one-byte names and four framing bytes per pair leave 32758 value bytes.
  const second = 'b'.repeat(16374);
  expect(headersOf(['a', exact, 'b', second])).toEqual({});
  expect(() => headersOf(['a', exact, 'b', second + 'b'])).toThrow('HEADER_TOO_LARGE');
  expect(() => headersOf(['a', exact, 'b', second.slice(1) + 'é'])).toThrow('HEADER_TOO_LARGE');
});

const jsonResponse = { 'content-type': 'application/json' };
it('rejects the complete redirect range without blocking adjacent status codes', () => {
  for (const status of [299, 400])
    expect(() => validateResponse(status, jsonResponse, 12)).not.toThrow();
  for (let status = 300; status < 400; status++)
    expect(() => validateResponse(status, jsonResponse, 12)).toThrow('REDIRECT_DENIED');
});

it('accepts either payment response field alone and rejects contradictory evidence', () => {
  const required = { 'payment-required': 'challenge' };
  const paid = { 'payment-response': 'receipt' };
  expect(() => validateResponse(402, { ...jsonResponse, ...required }, 12)).not.toThrow();
  expect(() => validateResponse(200, { ...jsonResponse, ...paid }, 12)).not.toThrow();
  expect(() => validateResponse(200, { ...jsonResponse, ...required, ...paid }, 12)).toThrow(
    'CONFLICTING_HEADERS',
  );
  expect(() => validateResponse(200, { ...jsonResponse, 'payment-signature': 'echo' }, 12)).toThrow(
    'CONFLICTING_HEADERS',
  );
});

it('requires the entire MIME value to identify JSON with optional UTF-8', () => {
  const check = (mime: string) => validateResponse(200, { 'content-type': mime }, 12);
  for (const mime of ['APPLICATION/JSON;charset=UTF-8', 'application/json  ;  charset=utf-8'])
    expect(() => check(mime)).not.toThrow();
  for (const mime of ['xapplication/json', 'application/jsonp', 'application/json;charset=ascii'])
    expect(() => check(mime)).toThrow('INVALID_MIME');
});

it('accepts the exact decimal body limit and rejects whitespace around the length', () => {
  const check = (length: string) =>
    validateResponse(200, { ...jsonResponse, 'content-length': length }, 12);
  expect(() => check('12')).not.toThrow();
  for (const length of [' 12', '12 ', '13']) expect(() => check(length)).toThrow('BODY_TOO_LARGE');
});

it('counts streamed bytes before decoding a UTF-8 character split across chunks', async () => {
  const bytes = Buffer.from('a€');
  const chunks = () => Readable.from([bytes.subarray(0, 2), bytes.subarray(2)]);
  await expect(boundedBytes(chunks(), 4)).resolves.toBe('a€');
  await expect(boundedBytes(chunks(), 3)).rejects.toThrow('BODY_TOO_LARGE');
  await expect(boundedBytes(Readable.from(['text']), 4)).rejects.toThrow('INVALID_BODY');
  await expect(boundedBytes(Readable.from([bytes.subarray(0, 2)]), 4)).rejects.toThrow(
    'INVALID_UTF8',
  );
});
