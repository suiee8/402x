// Seeded fault operators on the actual compiled modules. Changes exist only in this process.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';
import { config, DOMAIN, NETWORK, TOKEN } from '../dist/packages/config/index.js';
import { ENDPOINT, RESOURCE_ID, MIME } from '../dist/packages/shared/index.js';
const p = config({
  ...parseEnv(readFileSync('.env.example', 'utf8')),
  EXECUTION_MODE: 'testnet',
  BUYER_PUBLIC_ADDRESS: '0x' + '11'.repeat(20),
  SELLER_PAY_TO_ADDRESS: '0x' + '22'.repeat(20),
});
const now = 1700000000,
  n = '0x' + 'af'.repeat(32);
const t = {
  taskId: '12345678-1234-4123-a123-123456789abc',
  resourceId: RESOURCE_ID,
  deadline: now + 180,
  maxAtomic: '1000',
};
const ledger = 'packages/ledger/index';
const modules = [
  [
    'policy',
    'packages/policy/index',
    [
      'task.resourceId === RESOURCE_ID',
      'task.deadline > now',
      'task.deadline <= now + 180',
      'exposure >= 0n',
      'balance >= 0n',
      'amount > 0n',
      'amount <= policy.request',
      'amount <= BigInt(task.maxAtomic)',
      'amount === policy.price',
      'exposure + amount <= policy.day',
      'balance >= amount',
      ['amount > policy.threshold', 'amount >= policy.threshold'],
    ],
    ({ evaluate, validTask }) => {
      const call = (patch = {}, task = t, e = 0n, b = 1000n, a = 1000n) =>
        evaluate({ ...p, ...patch }, task, e, b, a, now);
      assert.equal(call({ threshold: 1000n }).approvalRequired, false);
      assert.equal(call({ threshold: 999n }).approvalRequired, true);
      for (const bad of [{ resourceId: 'unknown' }, { deadline: now }, { deadline: now + 181 }])
        assert.throws(() => validTask({ ...t, ...bad }, now));
      assert.throws(() => call({}, t, -1n), /INVALID_AMOUNT/);
      assert.throws(() => call({}, t, 0n, -1n), /INVALID_AMOUNT/);
      assert.throws(() => call({}, t, 0n, 1000n, 0n), /INVALID_AMOUNT/);
      assert.throws(() => call({ request: 999n }), /REQUEST_CAP/);
      assert.throws(() => call({}, { ...t, maxAtomic: '999' }), /TASK_CAP/);
      assert.throws(() => call({ price: 999n }), /PRICE_MISMATCH/);
      assert.throws(() => call({}, t, p.day - 999n), /DAILY_CAP/);
      assert.throws(() => call({}, t, 0n, 999n), /INSUFFICIENT_BALANCE/);
    },
  ],
  [
    'state',
    ledger,
    [
      'next.includes(to)',
      ['next.includes(to)', 'false'],
      ["SIGNED: ['SUBMITTING',", "SIGNED: ['RESERVED',"],
      ['COMPLETED: [],', "COMPLETED: ['RESERVED'],"],
      ['PAID_DELIVERY_FAILED: [],', "PAID_DELIVERY_FAILED: ['APPROVED'],"],
      ["SETTLEMENT_PENDING: ['SETTLED',", "SETTLEMENT_PENDING: ['RESERVED',"],
    ],
    ({ allowedTransition: f }) => {
      for (const [a, b, ok] of [
        ['SIGNED', 'SUBMITTING', true],
        ['SIGNED', 'RESERVED', false],
        ['COMPLETED', 'RESERVED', false],
        ['PAID_DELIVERY_FAILED', 'APPROVED', false],
        ['SETTLEMENT_PENDING', 'SETTLED', true],
        ['SETTLEMENT_PENDING', 'RESERVED', false],
      ])
        assert.equal(f(a, b), ok);
    },
  ],
  [
    'ledger',
    ledger,
    [
      'c.halted === 0',
      'now >= c.lastTime',
      ['p.day - spent', 'p.day + spent'],
      'expiry > now + 6',
      'expiry <= now + 60',
      'startBlock >= 0n',
      ['AND expiry>?', 'AND expiry>=?'],
      ['row.n < 2', 'row.n <= 2'],
    ],
    ({ Ledger }) => {
      let tick = now;
      const db = new Ledger(':memory:', p, () => tick);
      try {
        db.start(t);
        db.claimUnpaidAttempt(t);
        db.claimUnpaidAttempt(t);
        assert.throws(() => db.claimUnpaidAttempt(t), /UNPAID_ATTEMPT_LIMIT/);
        db.reserve(t, 'a'.repeat(64), 1000n, 2000n);
        assert.equal(db.status().remaining, '99000');
        for (const [ttl, h] of [
          [6, 1n],
          [61, 1n],
          [60, -1n],
        ])
          assert.throws(() => db.beginSigning(t, n, now + ttl, h), /INVALID_EXPIRY/);
        db.beginSigning(t, n, now + 60, 1n);
        db.signed();
        tick += 54;
        assert.throws(() => db.submitting(t, n), /DUPLICATE_SUBMISSION/);
      } finally {
        db.close();
      }
      for (const action of ['halt', 'clock']) {
        tick = now;
        const d = new Ledger(':memory:', p, () => tick);
        try {
          if (action === 'halt') d.stop();
          else tick--;
          assert.throws(() => d.start(t), action === 'halt' ? /HALTED/ : /CLOCK_ROLLBACK/);
        } finally {
          d.close();
        }
      }
    },
  ],
  [
    'challenge',
    'apps/payment-service/src/challenge',
    [
      't.asset === TOKEN',
      't.payTo === policy.recipient',
      't.amount === policy.price.toString()',
      'reply.status === 402',
      "!reply.headers['payment-response']",
      'isDeepStrictEqual(result.extensions, declared())',
      ['network: z.literal(NETWORK)', 'network: z.string()'],
      ["scheme: z.literal('exact')", 'scheme: z.string()'],
      ['maxTimeoutSeconds: z.literal(60)', 'maxTimeoutSeconds: z.number()'],
      ['x402Version: z.literal(2)', 'x402Version: z.number()'],
    ],
    (m) => {
      const quote = (terms = {}, patch = {}, status = 402, headers = {}) =>
        m.validateChallenge(
          {
            status,
            headers: {
              ...headers,
              'payment-required': Buffer.from(
                JSON.stringify({
                  x402Version: 2,
                  resource: { url: ENDPOINT, mimeType: MIME, description: m.DESCRIPTION },
                  extensions: m.declared(),
                  accepts: [
                    {
                      network: NETWORK,
                      scheme: 'exact',
                      asset: TOKEN,
                      payTo: p.recipient,
                      amount: '1000',
                      maxTimeoutSeconds: 60,
                      extra: { name: 'USDC', version: '2' },
                      ...terms,
                    },
                  ],
                  ...patch,
                }),
              ).toString('base64'),
            },
          },
          p,
          now,
        );
      assert.equal(quote().amount, 1000n);
      for (const bad of [
        { asset: p.buyer },
        { payTo: p.buyer },
        { amount: '999' },
        { scheme: 'upto' },
        { network: 'eip155:8453' },
        { maxTimeoutSeconds: 61 },
      ])
        assert.throws(() => quote(bad));
      for (const bad of [{ extensions: { other: {} } }, { x402Version: 1 }])
        assert.throws(() => quote({}, bad));
      assert.throws(() => quote({}, {}, 200));
      assert.throws(() => quote({}, {}, 402, { 'payment-response': 'bad' }));
    },
  ],
  [
    'signer',
    'apps/payment-service/src/signer',
    [
      'm.from === p.buyer',
      'm.to === p.recipient',
      'm.value === p.price',
      'm.validBefore > BigInt(now + 6)',
      'm.validBefore <= BigInt(now + 60)',
      'BigInt(m.nonce) !== 0n',
      'isDeepStrictEqual(data.domain, DOMAIN)',
      'isDeepStrictEqual(data.types, types)',
    ],
    ({ typed, types }) => {
      const call = (values = {}, patch = {}) =>
        typed(
          {
            domain: DOMAIN,
            types,
            primaryType: 'TransferWithAuthorization',
            message: {
              from: p.buyer,
              to: p.recipient,
              value: 1000n,
              validAfter: 0n,
              validBefore: BigInt(now + 60),
              nonce: n,
              ...values,
            },
            ...patch,
          },
          p,
          now,
        );
      assert.equal(call().message.nonce, n);
      for (const bad of [
        { from: p.recipient },
        { to: p.buyer },
        { value: 999n },
        { validBefore: BigInt(now + 6) },
        { validBefore: BigInt(now + 61) },
        { nonce: '0x' + '00'.repeat(32) },
      ])
        assert.throws(() => call(bad));
      assert.throws(() => call({}, { domain: { ...DOMAIN, chainId: 8453 } }));
      assert.throws(() => call({}, { types: {} }));
    },
  ],
];
let total = 0,
  dead = 0;
for (const [group, file, changes, oracle] of modules) {
  const url = new URL('../dist/' + file + '.js', import.meta.url);
  const original = readFileSync(url, 'utf8');
  oracle(await import(url.href));
  let kills = 0;
  for (const change of changes) {
    const [match, replacement] = Array.isArray(change) ? change : [change, 'true'];
    assert(original.includes(match), group + ' missing target ' + match);
    const target = url.href + '?mutation=' + total++;
    const hook = registerHooks({
      load(id, ctx, next) {
        if (id !== target) return next(id, ctx);
        return {
          format: 'module',
          shortCircuit: true,
          source: original.replace(match, replacement),
        };
      },
    });
    let mutant;
    try {
      mutant = await import(target);
    } finally {
      hook.deregister();
    }
    try {
      oracle(mutant);
      console.error('Survivor', group, match);
    } catch (e) {
      if (!(e instanceof assert.AssertionError)) throw e;
      kills++;
      dead++;
    }
  }
  console.log(group, kills + '/' + changes.length);
  if (kills / changes.length < 0.85) process.exitCode = 1;
}
console.log('Killed', dead, 'of', total, 'targeted mutations');
