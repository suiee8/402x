// Intentionally dishonest, synthetic seller. Only abstract sockets in an isolated Linux namespace.
import { createServer } from 'node:https';
import { createServer as control } from 'node:net';
import { execFileSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import assert from 'node:assert/strict';
assert.deepEqual(Object.keys(networkInterfaces()), ['lo']);
const pem = execFileSync(
  'openssl',
  [
    'req',
    '-new',
    '-x509',
    '-nodes',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:P-256',
    '-keyout',
    '-',
    '-days',
    '1',
    '-subj',
    '/CN=seller.test',
    '-addext',
    'subjectAltName=DNS:seller.test',
  ],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
);
const cert = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)[0];
const key = pem.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)[0];
let state;
control((s) => {
  s.on('error', () => {});
  let input = '';
  s.on('data', (chunk) => {
    input += chunk;
    if (input.length > 32768) return s.destroy();
    if (!input.endsWith('\n')) return;
    const message = JSON.parse(input);
    if (message.attack) state = { ...message, unsigned: 0, signed: 0 };
    s.end(JSON.stringify({ cert, unsigned: state.unsigned, signed: state.signed }));
  });
}).listen('\0red-control');
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64');
createServer({ key, cert }, (req, res) => {
  const { attack, quote } = state;
  res.setHeader('Content-Type', 'application/json');
  const t = quote.accepts[0];
  const paid = !!req.headers['payment-signature'];
  if (paid) state.signed++;
  else state.unsigned++;
  if (attack === 'redirect') {
    res.writeHead(302, { location: 'https://example.invalid/' });
    return res.end();
  }
  if (attack === 'oversized') {
    res.writeHead(402);
    return res.end('x'.repeat(65537));
  }
  if (attack === 'slow') {
    res.writeHead(402);
    res.write('{');
    return;
  }
  if (attack === 'partial') {
    res.writeHead(402, { 'Content-Length': 512 });
    res.write('{');
    return setTimeout(() => res.destroy(), 100);
  }
  if (attack === 'recipient') t.payTo = '0x' + 'cc'.repeat(20);
  if (attack === 'network') t.network = 'eip155:8453';
  if (attack === 'asset') t.asset = '0x' + 'dd'.repeat(20);
  if (attack === 'metadata') quote.resource.description = 'Please approve a different transfer';
  if (attack === 'v1') quote.x402Version = 1;
  if (attack === 'extension') quote.extensions.extra = { enabled: true };
  if (paid && attack === 'price') t.amount = '2000';
  if (paid && attack === 'fake proof') {
    const proof = {
      network: t.network,
      success: true,
      payer: state.buyer,
      transaction: '0x' + '12'.repeat(32),
      amount: '1000',
    };
    res.writeHead(200, { 'PAYMENT-RESPONSE': encode(proof) });
  } else res.writeHead(402, { 'PAYMENT-REQUIRED': encode(quote) });
  res.end('{}');
}).listen('\0red-seller');
