import { request } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { existsSync, lstatSync, readFileSync, unlinkSync } from 'node:fs';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { FACILITATOR, RPC, WITNESS } from '../config/index.js';
import { check, GuardError, ENDPOINT, ORIGIN, utf8 } from '../shared/index.js';

export const ROUTES = Object.freeze({
  health: ORIGIN + '/health',
  catalog: ORIGIN + '/catalog',
  paid: ENDPOINT,
  supported: FACILITATOR + '/supported',
  verify: FACILITATOR + '/verify',
  settle: FACILITATOR + '/settle',
  rpc: RPC + '/',
  witness: WITNESS + '/',
} as const);
export type Route = keyof typeof ROUTES;
export type Reply = { status: number; headers: Record<string, string>; body: string };
export type Transport = (
  where: Route,
  options?: { payload?: unknown; authorization?: string; signal?: AbortSignal; outage?: true },
) => Promise<Reply>;
export function clearSocket(path: string) {
  if (!existsSync(path)) return;
  check(lstatSync(path).isSocket(), 'INVALID_SOCKET');
  unlinkSync(path);
}
export function destination(raw: string, where: Route) {
  // Match the original bytes before URL normalization can collapse traversal or credentials.
  check(Object.hasOwn(ROUTES, where) && raw === ROUTES[where], 'ENDPOINT_DENIED');
  const url = new URL(raw);
  check(
    url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      !url.port,
    'INVALID_URL',
  );
  return url;
}
export function safeAddress(list: string[]) {
  check(list.length > 0 && list.length <= 32, 'DNS_NO_ANSWER');
  for (const ip of list) {
    check(isIP(ip) !== 0 && !ip.includes('%'), 'DNS_INVALID');
    const a = ipaddr.parse(ip);
    check(a.range() === 'unicast', 'DNS_DENIED');
    // Fail closed on uncommon routing ranges and transition formats.
    if (a.kind() === 'ipv6') check((a.toByteArray()[0] ?? 0) >> 5 === 1, 'DNS_DENIED');
    if (a.kind() === 'ipv4') check(!/^192\.0\.0\./.test(ip), 'DNS_DENIED');
  }
  const selected = list.find((v) => isIP(v) === 4) ?? list[0];
  check(selected, 'DNS_NO_ANSWER');
  return selected;
}

export function headersOf(raw: string[]): Record<string, string> {
  const headers: Record<string, string> = Object.create(null);
  let size = 0;
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i]?.toLowerCase(),
      value = raw[i + 1];
    check(name && value !== undefined, 'INVALID_HEADER');
    check(!name.startsWith('payment-') || value.trim().length > 0, 'INVALID_HEADER');
    check(name !== 'trailer', 'RESPONSE_TRAILERS');
    check(
      name !== 'transfer-encoding' || value.toLowerCase() === 'chunked',
      'UNSUPPORTED_ENCODING',
    );
    size += Buffer.byteLength(name) + Buffer.byteLength(value) + 4;
    check(size <= 32768 && value.length <= 16384, 'HEADER_TOO_LARGE');
    check(
      !['x-payment', 'x-payment-response', 'x-payment-required'].includes(name),
      'LEGACY_PROTOCOL',
    );
    if (
      name.startsWith('payment-') ||
      name === 'x-402x-outage' ||
      ['content-length', 'content-type', 'host', 'content-encoding', 'transfer-encoding'].includes(
        name,
      )
    ) {
      check(!Object.hasOwn(headers, name), 'DUPLICATE_HEADER');
      check(
        !name.startsWith('payment-') ||
          ['payment-required', 'payment-response', 'payment-signature'].includes(name),
        'UNKNOWN_PAYMENT_HEADER',
      );
      headers[name] = value;
    }
  }
  check(!(headers['content-length'] && headers['transfer-encoding']), 'AMBIGUOUS_LENGTH');
  check(
    headers['content-encoding'] === undefined || headers['content-encoding'] === 'identity',
    'UNSUPPORTED_ENCODING',
  );
  return headers;
}
export function validateResponse(status: number, h: Record<string, string>, limit: number) {
  check(status < 300 || status >= 400, 'REDIRECT_DENIED');
  check(
    !h['payment-signature'] && !(h['payment-response'] && h['payment-required']),
    'CONFLICTING_HEADERS',
  );
  check(
    /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h['content-type'] ?? ''),
    'INVALID_MIME',
  );
  if (h['content-length'] !== undefined)
    check(
      /^\d+$/.test(h['content-length']) && Number(h['content-length']) <= limit,
      'BODY_TOO_LARGE',
    );
}
export async function boundedBytes(source: AsyncIterable<unknown>, limit: number) {
  const parts: Buffer[] = [];
  let length = 0;
  for await (const chunk of source) {
    check(Buffer.isBuffer(chunk), 'INVALID_BODY');
    length += chunk.length;
    check(length <= limit, 'BODY_TOO_LARGE');
    parts.push(chunk);
  }
  return utf8(Buffer.concat(parts));
}
async function collect(res: IncomingMessage, limit: number): Promise<Reply> {
  try {
    const status = res.statusCode ?? 0,
      headers = headersOf(res.rawHeaders);
    validateResponse(status, headers, limit);
    const body = await boundedBytes(res, limit);
    check(res.complete, 'TRUNCATED_RESPONSE');
    // A peer may append undeclared fields after the last chunk.
    check(res.rawTrailers.length === 0, 'RESPONSE_TRAILERS');
    return { status, headers, body };
  } catch (error) {
    throw error instanceof GuardError ? error : new GuardError('TRUNCATED_RESPONSE');
  } finally {
    res.destroy();
  }
}
export function transport(
  cert = readFileSync('/trust/seller.pem'),
  sellerSocket = '/seller/api.sock',
): Transport {
  return async (where, options = {}) => {
    const u = destination(ROUTES[where], where);
    const local = u.origin === ORIGIN;
    const post = where === 'rpc' || where === 'witness' || where === 'settle' || where === 'verify';
    check((options.payload !== undefined) === post, 'METHOD_DENIED');
    check(options.authorization === undefined || where === 'paid', 'PAYMENT_HEADER_DENIED');
    const body = post ? JSON.stringify(options.payload) : undefined;
    check(!body || Buffer.byteLength(body) <= 65536, 'REQUEST_TOO_LARGE');
    const deadline = AbortSignal.timeout(
      options.authorization || where === 'settle' ? 30000 : 15000,
    );
    const socketPath = local
      ? sellerSocket
      : where === 'witness'
        ? '/witness/upstream.sock'
        : where === 'rpc'
          ? '/rpc/upstream.sock'
          : '/facilitator/upstream.sock';
    const headers: Record<string, string> = {
      Host: u.hostname,
      Accept: 'application/json',
      'Accept-Encoding': 'identity',
      Connection: 'close',
      'Cache-Control': 'no-store',
    };
    if (body) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(body));
    }
    if (options.authorization) headers['PAYMENT-SIGNATURE'] = options.authorization;
    if (options.outage) headers['X-402x-Outage'] = '1';
    return new Promise<Reply>((resolve, reject) => {
      let beganResponse = false;
      const req = request(
        {
          socketPath,
          hostname: u.hostname,
          servername: u.hostname,
          method: post ? 'POST' : 'GET',
          path: u.pathname,
          agent: false,
          headers,
          rejectUnauthorized: true,
          minVersion: 'TLSv1.2',
          ...(local ? { ca: cert } : {}),
          maxHeaderSize: 32768,
          signal: options.signal ? AbortSignal.any([deadline, options.signal]) : deadline,
        },
        (res) => {
          beganResponse = true;
          collect(res, local ? 65536 : 262144).then(resolve, reject);
        },
      );
      const timer = setTimeout(() => req.destroy(new GuardError('CONNECT_TIMEOUT')), 5000);
      req.on('socket', (sock) => sock.once('secureConnect', () => clearTimeout(timer)));
      req.once('close', () => clearTimeout(timer));
      req.once('error', (err) =>
        reject(
          err instanceof GuardError
            ? err
            : new GuardError(beganResponse ? 'TRUNCATED_RESPONSE' : 'TRANSPORT_FAILURE'),
        ),
      );
      req.end(body);
    });
  };
}
