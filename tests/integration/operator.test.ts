import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, it, vi } from 'vitest';
import { numberToHex, encodeAbiParameters, pad, toFunctionSelector } from 'viem';
import { z } from 'zod';
import { dispatch } from '../../apps/payment-service/src/main.js';
import {
  BaseReader,
  QuorumReader,
  DOMAIN_HASH,
  TRANSFER,
  USED,
} from '../../apps/payment-service/src/settlement.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { listing } from '../../apps/seller/src/resources.js';
import { prepareBuyer, publicConfig, publicFields, repeatStatus } from '../../scripts/operator.js';
import { config, environment, validateSetup, CHAIN, TOKEN } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import type { Transport } from '../../packages/network/index.js';
import { GuardError, nowSec, sha256 } from '../../packages/shared/index.js';
import {
  demoTask,
  env,
  fakeContext,
  plan,
  policy,
  tx,
  challenge,
  nonce,
} from '../fixtures/data.js';

// Fake global timers do not advance the promise-based receipt poll delay.
// Keep the real poll loop and check every requested delay without sleeping.
vi.mock('node:timers/promises', async (original) => ({
  ...(await original<typeof import('node:timers/promises')>()),
  setTimeout: vi.fn(async () => undefined),
}));

const template = readFileSync('.env.example', 'utf8');
const dry = config({ ...env, EXECUTION_MODE: 'dry-run' });
const original = template
  .replace('BUYER_PUBLIC_ADDRESS=', 'BUYER_PUBLIC_ADDRESS=' + policy.buyer)
  .replace('SELLER_PAY_TO_ADDRESS=', 'SELLER_PAY_TO_ADDRESS=' + policy.recipient);

it('pins local identities, limits and dry defaults across host and service configuration', () => {
  validateSetup(publicFields(template));
  expect(() => validateSetup({ ...publicFields(template), MAX_DAILY_ATOMIC: '100001' })).toThrow(
    'POLICY_WIDENING',
  );
  expect(() => validateSetup(publicFields(original))).toThrow();
  expect(config(environment(env))).toEqual(policy);
  expect(publicConfig(original, {}, true).p).toEqual(dry);
  const lower = original.replace('MAX_DAILY_ATOMIC=100000', 'MAX_DAILY_ATOMIC=50000');
  expect(publicConfig(lower, { MAX_DAILY_ATOMIC: '40000' }).p.day).toBe(40000n);
  expect(() => publicConfig(lower, { MAX_DAILY_ATOMIC: '60000' })).toThrow('POLICY_WIDENING');
  expect(() => publicConfig(original, { BUYER_PUBLIC_ADDRESS: TOKEN })).toThrow('WALLET_MISMATCH');
  expect(() => publicConfig(original, { WALLET_SECRET_FILE: 'test' })).toThrow('UNSAFE_ENV');
  expect(() => publicConfig(original + '\nEXECUTION_MODE=testnet', {})).toThrow('INVALID_ENV');
  expect(() => publicConfig(original.replace('dry-run', 'testnet'), {})).toThrow(
    'PERSISTENT_LIVE_MODE',
  );
});

it('keeps the remaining approved request for the original testnet continuation', async () => {
  const dir = mkdtempSync(join(tmpdir(), '402x-approval-'));
  const file = join(dir, 'buyer.sqlite');
  const settings = { ...env, APPROVAL_ABOVE_ATOMIC: '0' };
  const live = fakeContext(config(settings), nowSec, file);
  const preview = fakeContext(config({ ...settings, EXECUTION_MODE: 'dry-run' }), nowSec, file);
  try {
    const task = demoTask();
    expect((await purchase(live, task, plan)).outcome).toBe('APPROVAL_REQUIRED');
    live.ledger.approve(live.ledger.pending()?.binding ?? '');
    await expect(purchase(preview, task, plan)).rejects.toThrow('APPROVAL_MODE_MISMATCH');
    expect(preview.counts.reads).toBe(0);
    expect((await purchase(live, task, plan)).outcome).toBe('CONFIRMED');
    expect(live.counts).toEqual({ reads: 2, sign: 1, submit: 1, settles: 1 });
  } finally {
    preview.ledger.close();
    live.ledger.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('stops before model preload on a pending approval, a dry continuation or a halt', () => {
  const db = new Ledger(':memory:', config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' }));
  const control = () => db.status();
  const warm = vi.fn();
  try {
    const task = demoTask();
    db.reserve(task, 'a'.repeat(64), 1000n, 2000n);
    expect(() => prepareBuyer('testnet', control, warm)).toThrow('APPROVAL_REQUIRED');
    db.approve(db.pending()?.binding ?? '');
    expect(() => prepareBuyer('dry-run', control, warm)).toThrow('APPROVAL_MODE_MISMATCH');
    expect(warm).not.toHaveBeenCalled();
    expect(prepareBuyer('testnet', control, warm)).toEqual({ previous: task, cachedTx: null });
    db.stop();
    expect(() => prepareBuyer('testnet', control, warm)).toThrow('HALTED');
    expect(warm).toHaveBeenCalledOnce();
  } finally {
    db.close();
  }
});

it('will not switch to a new task when the grant expires during preload', () => {
  let now = nowSec();
  const db = new Ledger(':memory:', config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' }), () => now);
  try {
    db.reserve(demoTask(now), 'a'.repeat(64), 1000n, 2000n);
    db.approve(db.pending()?.binding ?? '');
    expect(() =>
      prepareBuyer(
        'testnet',
        () => db.status(),
        () => {
          now += 90;
        },
      ),
    ).toThrow('APPROVAL_CHANGED');
    expect(db.pending()).toBeNull();
    expect(db.status().exposure).toBe('0');
  } finally {
    db.close();
  }
});

it.each([
  'UPDATE reservations SET amount=1',
  "UPDATE reservations SET settledDay='2000-01-01'",
  'DELETE FROM reservations',
  'UPDATE authorizations SET sent=0',
  'DELETE FROM authorizations',
  "UPDATE purchases SET state='CANCELLED'",
  'DELETE FROM deliveries',
  'DELETE FROM deliveries; DELETE FROM authorizations; DELETE FROM reservations; DELETE FROM purchases',
])('rejects a change to completed accounting despite an intact event chain (%s)', async (sql) => {
  const dir = mkdtempSync(join(tmpdir(), '402x-inconsistent-'));
  const file = join(dir, 'buyer.sqlite');
  const ctx = fakeContext(policy, nowSec, file);
  try {
    expect((await purchase(ctx, demoTask(), plan)).outcome).toBe('CONFIRMED');
    ctx.ledger.close();
    const raw = new DatabaseSync(file);
    try {
      raw.exec(sql);
    } finally {
      raw.close();
    }
    expect(() => new Ledger(file, policy).close()).toThrow('ACCOUNTING_MISMATCH');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('refuses absent, empty, rebound and tampered stores without resetting them', () => {
  const dir = mkdtempSync(join(tmpdir(), '402x-check-'));
  const file = join(dir, 'buyer.sqlite'),
    sale = join(dir, 'seller.sqlite');
  try {
    expect(() => new Ledger(file, policy)).toThrow('LEDGER_UNINITIALIZED');
    expect(() => new SellerJournal(sale)).toThrow('JOURNAL_UNINITIALIZED');
    expect(existsSync(file) || existsSync(sale)).toBe(false);
    writeFileSync(sale, '');
    expect(() => new SellerJournal(sale)).toThrow('JOURNAL_CORRUPT');
    new Ledger(file, policy, nowSec, true).close();
    expect(() => new Ledger(file, { ...policy, recipient: TOKEN })).toThrow('LEDGER_BINDING');
    const raw = new DatabaseSync(file);
    try {
      expect(() => raw.exec('DELETE FROM audit')).toThrow('IMMUTABLE_AUDIT');
      raw.exec("DROP TRIGGER audit_immutable; UPDATE audit SET body='{}'");
    } finally {
      raw.close();
    }
    expect(() => new Ledger(file, policy)).toThrow('AUDIT_INTEGRITY');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('checks pre-digest ledgers without rewriting history and refuses a changed charge', async () => {
  const dir = mkdtempSync(join(tmpdir(), '402x-existing-'));
  const file = join(dir, 'buyer.sqlite');
  const ctx = fakeContext(policy, nowSec, file);
  try {
    expect((await purchase(ctx, demoTask(), plan)).outcome).toBe('CONFIRMED');
    ctx.ledger.close();
    const raw = new DatabaseSync(file);
    try {
      // Reproduce the old wire format in this disposable fixture only.
      const events = raw
        .prepare(
          "SELECT seq,json_remove(body,'$.accountingDigest') AS body FROM audit ORDER BY seq",
        )
        .all();
      raw.exec('DROP TRIGGER audit_immutable');
      let prev = '0'.repeat(64);
      for (const event of events) {
        const hash = sha256(prev + '|' + event.seq + '|' + event.body);
        raw
          .prepare('UPDATE audit SET body=?,prev=?,hash=? WHERE seq=?')
          .run(String(event.body), prev, hash, Number(event.seq));
        prev = hash;
      }
      const check = new Ledger(file, dry);
      try {
        expect(check.integrity()).toEqual({ events: events.length, head: prev });
        raw.exec('UPDATE reservations SET amount=1');
        expect(() => check.integrity()).toThrow('ACCOUNTING_MISMATCH');
        expect(() => check.start(demoTask())).toThrow('ACCOUNTING_MISMATCH');
        expect(raw.prepare('SELECT count(*) n FROM audit').get()?.n).toBe(events.length);
      } finally {
        check.close();
      }
    } finally {
      raw.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const word = (n: number) => numberToHex(n, { size: 32 });
const encoded = (s: string) => encodeAbiParameters([{ type: 'string' }], [s]);
function rpcQueue(results: unknown[]): Transport {
  const secondary = results.slice(-5);
  return async (where, options) => {
    if (where === 'health') return { status: 200, headers: {}, body: '{"ok":true}' };
    if (where === 'paid') return challenge();
    expect(['rpc', 'witness']).toContain(where);
    const { id } = z.object({ id: z.number() }).parse(options?.payload);
    return {
      status: 200,
      headers: {},
      body: JSON.stringify({
        id,
        jsonrpc: '2.0',
        result: (where === 'witness' ? secondary : results).shift(),
      }),
    };
  };
}
const block = { number: '0xa', hash: tx, timestamp: numberToHex(nowSec()) };
const chain = numberToHex(CHAIN);
it('bounds a stalled RPC handshake to one reconnect in dry-run only', async () => {
  const rpc = vi.fn<Transport>().mockRejectedValue(new GuardError('CONNECT_TIMEOUT'));
  await expect(new BaseReader(rpc, dry).preflight()).rejects.toThrow('CONNECT_TIMEOUT');
  expect(rpc).toHaveBeenCalledTimes(2);
  rpc.mockClear();
  await expect(new BaseReader(rpc, policy).preflight()).rejects.toThrow('CONNECT_TIMEOUT');
  expect(rpc).toHaveBeenCalledOnce();
});
const ready = () => [
  chain,
  '0x1234',
  word(6),
  encoded('USDC'),
  encoded('2'),
  DOMAIN_HASH,
  word(5000),
  { ...block, timestamp: numberToHex(nowSec()) },
];

it.each([
  ['wrong chain', [numberToHex(8453)], 'WRONG_CHAIN'],
  ['missing contract', [chain, '0x00'], 'NO_CONTRACT'],
  ['wrong decimals', [chain, '0x1234', word(18)], 'CONTRACT_METADATA'],
  ['stale head', [...ready().slice(0, -1), { ...block, timestamp: '0x1' }], 'STALE_CHAIN'],
])('blocks signing on %s', async (_label, results, code) => {
  const ctx = fakeContext();
  try {
    ctx.chain = new BaseReader(rpcQueue(results), policy);
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow(code);
    expect(ctx.counts).toEqual({ reads: 0, sign: 0, submit: 0, settles: 0 });
  } finally {
    ctx.ledger.close();
  }
});

it('runs the keyless doctor, dry run and local controls without a wallet', async () => {
  const ctx = fakeContext(dry);
  const run = (op: string) =>
    dispatch(
      op,
      ctx.ledger,
      dry,
      () => ({ task: demoTask(), plan }),
      () => {
        const rpc = rpcQueue(ready());
        return (route, args) => (route === 'catalog' ? ctx.net(route, args) : rpc(route, args));
      },
    );
  try {
    expect(await run('doctor')).toMatchObject({ asset: TOKEN, balance: '5000', height: '10' });
    expect(await run('dry-run')).toMatchObject({ outcome: 'DRY_RUN' });
    await expect(run('buy')).rejects.toThrow('MODE_MISMATCH');
    await expect(run('unknown')).rejects.toThrow('UNKNOWN_COMMAND');
    expect(await run('stop')).toMatchObject({ halted: true });
    expect(await run('alerts')).toContainEqual(
      expect.objectContaining({ event: 'EMERGENCY_STOP' }),
    );
    await expect(run('doctor')).rejects.toThrow('HALTED');
    expect(await run('resume')).toMatchObject({ halted: false });
    expect(await run('verify')).toEqual(ctx.ledger.integrity());
    expect(await run('log')).toEqual(ctx.ledger.log());
    expect(await run('status')).toEqual(ctx.ledger.status());
    expect(await run('reconcile')).toEqual(ctx.ledger.status());
    expect(ctx.counts.sign).toBe(0);
  } finally {
    ctx.ledger.close();
  }
});

it('reads completed results offline and never discovers a replacement if the cache is absent', async () => {
  const ctx = fakeContext();
  const connect = vi.fn(() => ctx.net);
  const read = () =>
    dispatch('cache', ctx.ledger, policy, () => ({ task: demoTask(), plan }), connect);
  try {
    const empty = ctx.ledger.integrity();
    await expect(read()).rejects.toThrow('CACHE_UNAVAILABLE');
    expect(ctx.ledger.integrity()).toEqual(empty);
    await purchase(ctx, demoTask(), plan);
    await expect(read()).resolves.toMatchObject({ outcome: 'CACHE_HIT', status: { tx } });
    expect(connect).not.toHaveBeenCalled();
    expect(ctx.counts).toEqual({ reads: 1, sign: 1, submit: 1, settles: 1 });
    ctx.ledger.stop();
    await expect(read()).rejects.toThrow('HALTED');
  } finally {
    ctx.ledger.close();
  }
});

it('requires live opt-in and explicit approval, then permits unsigned cancellation', async () => {
  const p = config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' });
  const db = new Ledger(':memory:', p);
  const run = (op: string, value?: unknown) =>
    dispatch(
      op,
      db,
      p,
      () => value,
      () => {
        const rpc = rpcQueue(ready());
        return async (route, args) =>
          route === 'catalog'
            ? { status: 200, headers: {}, body: JSON.stringify(listing) }
            : rpc(route, args);
      },
    );
  try {
    await expect(run('e2e')).rejects.toThrow('LIVE_TEST_DISABLED');
    expect(await run('buy', { task: demoTask(), plan })).toMatchObject({
      outcome: 'APPROVAL_REQUIRED',
    });
    expect(await run('approve', db.pending()?.binding)).toMatchObject({ state: 'APPROVED' });
    expect(await run('cancel')).toMatchObject({ state: 'CANCELLED' });
  } finally {
    db.close();
  }
});

function receipt(n: string) {
  return {
    status: '0x1',
    transactionHash: tx,
    blockNumber: block.number,
    blockHash: block.hash,
    logs: [
      {
        address: TOKEN,
        topics: [TRANSFER, pad(policy.buyer), pad(policy.recipient)],
        data: word(1000),
      },
      { address: TOKEN, topics: [USED, pad(policy.buyer), n], data: '0x' },
    ],
  };
}
it('independently checks the settled audit and detects an inconsistent event sequence', async () => {
  const ctx = fakeContext();
  try {
    await purchase(ctx, demoTask(), plan);
    const run = () =>
      dispatch('audit-payment', ctx.ledger, dry, undefined, () =>
        rpcQueue([
          chain,
          receipt(ctx.ledger.authorization().nonce),
          { ...block, number: '0xb' },
          block,
          word(1),
        ]),
      );
    await expect(run()).resolves.toEqual({
      tx,
      signed: 1,
      submitted: 1,
      settled: 1,
      confirmed: true,
    });
    ctx.ledger.record('SIGNED');
    await expect(run()).rejects.toThrow('PAYMENT_AUDIT_MISMATCH');
  } finally {
    ctx.ledger.close();
  }
});

it('routes incomplete purchases to the keyless inspector before invoking the planner', () => {
  for (const [state, unresolved] of [
    ['SETTLED', false],
    ['PAID_DELIVERY_FAILED', false],
    ['SIGNING', true],
  ] as const) {
    const status = { state, unresolved, exposure: '1000', remaining: '99000' };
    const inspect = vi.fn((cmd: string) =>
      cmd === 'status' ? status : { status, confirmed: true, tx },
    );
    expect(repeatStatus(inspect)).toMatchObject({
      outcome: 'REVIEW_REQUIRED',
      confirmed: true,
      tx,
      status,
    });
    expect(inspect.mock.calls).toEqual([['status'], ['inspect-repeat']]);
    expect(
      repeatStatus((cmd) => {
        if (cmd === 'status') return status;
        throw new GuardError('DOCKER_TIMEOUT');
      }),
    ).toMatchObject({ outcome: 'REVIEW_REQUIRED', confirmed: false, reason: 'DOCKER_TIMEOUT' });
  }
  expect(repeatStatus(() => ({ state: 'COMPLETED', unresolved: false }))).toBeNull();
});

it('previews a lost response without changing the ledger, signing or resubmitting', async () => {
  const ctx = fakeContext();
  const send = ctx.net;
  ctx.net = async (route, opts) => {
    const reply = await send(route, opts);
    if (opts?.authorization) throw new GuardError('TRANSPORT_FAILURE');
    return reply;
  };
  try {
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('TRANSPORT_FAILURE');
    const db = ctx.ledger;
    const prior = db.status(),
      audit = db.integrity();
    const latest = { ...block, number: '0xb', timestamp: numberToHex(nowSec()) };
    const read = (answers: unknown[]) =>
      dispatch('inspect-repeat', db, dry, undefined, () => rpcQueue(answers));
    await expect(read([chain, latest, []])).resolves.toMatchObject({
      status: prior,
      confirmed: false,
      reason: 'NO_SETTLEMENT_PROOF',
    });
    await expect(
      read([
        chain,
        latest,
        [{ transactionHash: tx }],
        chain,
        receipt(db.authorization().nonce),
        latest,
        block,
        word(1),
      ]),
    ).resolves.toMatchObject({
      status: prior,
      confirmed: true,
      tx,
    });
    expect(db.integrity()).toEqual(audit);
    expect(db.status()).toEqual(prior);
    expect(ctx.counts).toMatchObject({ sign: 1, submit: 1 });
  } finally {
    ctx.ledger.close();
  }
});

it('checks a settled charge without delivery and leaves unsigned reservations alone', async () => {
  const ctx = fakeContext();
  try {
    const db = ctx.ledger;
    const t = demoTask();
    db.reserve(t, 'a'.repeat(64), 1000n, 1000n);
    const inspect = () =>
      dispatch('inspect-repeat', db, dry, undefined, () =>
        rpcQueue([
          chain,
          receipt(nonce),
          { ...block, number: '0xb', timestamp: numberToHex(nowSec()) },
          block,
          word(1),
        ]),
      );
    await expect(inspect()).resolves.toMatchObject({
      confirmed: false,
      reason: 'UNSIGNED_RESERVATION',
    });
    db.beginSigning(t, nonce, nowSec() + 60, 5n);
    db.signed();
    db.submitting(t, nonce);
    db.pendingSettlement(tx);
    db.settled(tx, nowSec());
    db.deliver(null);
    const prior = db.integrity();
    await expect(inspect()).resolves.toMatchObject({
      confirmed: true,
      tx,
      status: { state: 'PAID_DELIVERY_FAILED' },
    });
    expect(db.integrity()).toEqual(prior);
    expect(db.cached()).toBeNull();
  } finally {
    ctx.ledger.close();
  }
});

it('requires a later head and the canonical receipt block even after inclusion', async () => {
  const reader = new BaseReader(
    rpcQueue([chain, receipt(nonce), { ...block, number: '0xb' }, { ...block, hash: nonce }]),
    policy,
  );
  await expect(reader.confirm(tx, nonce, 10n)).rejects.toThrow('REORG');
  const now = nowSec();
  const clock = vi
    .fn()
    .mockReturnValueOnce(now)
    .mockReturnValueOnce(now)
    .mockReturnValueOnce(now)
    .mockReturnValue(now + 41);
  const pending = new BaseReader(rpcQueue([chain, receipt(nonce), block]), policy, clock);
  // During the first poll the latest head equals the inclusion height.
  await expect(pending.confirm(tx, nonce, 10n)).rejects.toThrow('CONFIRMATION_TIMEOUT');
});

it('rejects a nonce confirmation that completes after the receipt deadline', async () => {
  let now = nowSec();
  const mined = { ...block, timestamp: numberToHex(now) };
  const queue = rpcQueue([chain, receipt(nonce), { ...mined, number: '0xb' }, mined, word(1)]);
  let calls = 0;
  const reader = new BaseReader(
    async (route, options) => {
      const result = await queue(route, options);
      if (++calls === 5) now += 40;
      return result;
    },
    policy,
    () => now,
  );
  await expect(reader.confirm(tx, nonce, 10n)).rejects.toThrow('CONFIRMATION_TIMEOUT');
  expect(calls).toBe(5);
});

it('stops polling after ten missing receipts and bounds nonce discovery to the initial range', async () => {
  const queries = vi.fn(rpcQueue([chain, ...Array(10).fill(null)]));
  const reader = new BaseReader(queries, policy);
  vi.mocked(sleep).mockClear();
  await expect(reader.confirm(tx, nonce, 10n)).rejects.toThrow('CONFIRMATION_TIMEOUT');
  expect(queries).toHaveBeenCalledTimes(11);
  expect(vi.mocked(sleep).mock.calls).toEqual(
    Array.from({ length: 9 }, () => [1500, undefined, { signal: expect.any(AbortSignal) }]),
  );
  const logs = vi.fn(
    rpcQueue([chain, { ...block, number: '0x1000', timestamp: numberToHex(nowSec()) }, []]),
  );
  await expect(new BaseReader(logs, policy).find(nonce, 10n)).resolves.toBeNull();
  expect(logs.mock.calls.at(-1)?.[1]?.payload).toMatchObject({
    method: 'eth_getLogs',
    params: [{ fromBlock: '0xa', toBlock: '0x3f2' }],
  });
});

it('requires two independent matching receipts and canonical blocks', async () => {
  const given = (hash: string) =>
    rpcQueue([
      chain,
      { ...receipt(nonce), blockHash: hash },
      { ...block, number: '0xb', timestamp: numberToHex(nowSec()) },
      { ...block, hash },
      word(1),
    ]);
  for (const lie of [true, false]) {
    const primary = given(block.hash),
      witness = given(lie ? '0x' + 'd3'.repeat(32) : block.hash);
    const routes = new Set<string>();
    const dual = new QuorumReader((route, opts) => {
      routes.add(route);
      return (route === 'rpc' ? primary : witness)('rpc', opts);
    }, policy);
    const result = dual.confirm(tx, nonce, 0n);
    if (lie) await expect(result).rejects.toThrow('RPC_DISAGREEMENT');
    else await expect(result).resolves.toBe(Number(block.timestamp));
    expect(routes).toEqual(new Set(['rpc', 'witness']));
  }
});

const minedAt = Number(block.timestamp);
it('reads a zero balance from the configured USDC contract at the freshness boundary', async () => {
  const net = vi.fn(rpcQueue([...ready().slice(0, 6), word(0), block]));
  const reader = new BaseReader(net, policy, () => minedAt + 30);
  await expect(reader.preflight()).resolves.toStrictEqual({ balance: 0n, height: 10n });
  const calls = net.mock.calls.map(([route, opts]) => ({ route, payload: opts?.payload }));
  const query = (method: string, ...params: unknown[]) => ({ method, params });
  const expected = [
    query('eth_chainId'),
    query('eth_getCode', TOKEN, 'latest'),
    ...['decimals()', 'name()', 'version()', 'DOMAIN_SEPARATOR()', 'balanceOf(address)'].map(
      (fn) => {
        const arg = fn === 'balanceOf(address)' ? pad(policy.buyer).slice(2).toLowerCase() : '';
        return query('eth_call', { to: TOKEN, data: toFunctionSelector(fn) + arg }, 'latest');
      },
    ),
    query('eth_getBlockByNumber', 'latest', false),
  ];
  expect(calls).toStrictEqual(
    expected.map((request, index) => ({
      route: 'rpc',
      payload: { jsonrpc: '2.0', id: index + 1, ...request },
    })),
  );
});

it.each([
  [503, { result: chain }, { code: 'RPC_FAILURE' }],
  [200, {}, { issues: [{ path: ['result'], code: 'invalid_type' }] }],
] as const)(
  'stops on an invalid RPC response with HTTP status %i',
  async (status, fields, error) => {
    const net = vi.fn<Transport>().mockResolvedValue({
      status,
      headers: {},
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...fields }),
    });
    await expect(new BaseReader(net, dry).preflight()).rejects.toMatchObject(error);
    expect(net).toHaveBeenCalledOnce();
  },
);

it('does not retry non-handshake failures or errors imitating a transport timeout', async () => {
  for (const error of [
    new GuardError('RPC_FAILURE'),
    Object.assign(new Error('untrusted'), { code: 'CONNECT_TIMEOUT' }),
  ]) {
    const net = vi.fn<Transport>().mockRejectedValue(error);
    await expect(new BaseReader(net, dry).preflight()).rejects.toBe(error);
    expect(net).toHaveBeenCalledOnce();
  }
});

it('stops before balance lookup on a mismatched USDC domain separator', async () => {
  const net = vi.fn(rpcQueue([...ready().slice(0, 5), word(0)]));
  await expect(new BaseReader(net, policy).preflight()).rejects.toThrow('CONTRACT_METADATA');
  expect(net).toHaveBeenCalledTimes(6);
});

const laterHead = { ...block, number: '0xb', timestamp: numberToHex(minedAt + 2) };
it('waits for a later head before querying the canonical block and used nonce', async () => {
  const net = vi.fn(
    rpcQueue([chain, receipt(nonce), block, receipt(nonce), laterHead, block, word(1)]),
  );
  const reader = new BaseReader(net, policy, () => minedAt + 2);
  vi.mocked(sleep).mockClear();
  await expect(reader.confirm(tx, nonce, 10n)).resolves.toBe(minedAt);
  expect(sleep).toHaveBeenCalledOnce();
  const calls = net.mock.calls.map(([, opts]) => opts?.payload);
  expect(calls).toMatchObject([
    { method: 'eth_chainId', params: [] },
    { method: 'eth_getTransactionReceipt', params: [tx] },
    { method: 'eth_getBlockByNumber', params: ['latest', false] },
    { method: 'eth_getTransactionReceipt', params: [tx] },
    { method: 'eth_getBlockByNumber', params: ['latest', false] },
    { method: 'eth_getBlockByNumber', params: ['0xa', false] },
    { method: 'eth_call', params: [{ to: TOKEN }, 'latest'] },
  ]);
});

it.each([
  ['receipt before signing', 11n, block, 1, 'STALE_RECEIPT', 2],
  ['wrong canonical height', 10n, { ...block, number: '0x9' }, 1, 'REORG', 4],
  ['future inclusion', 10n, { ...block, timestamp: numberToHex(minedAt + 3) }, 1, 'REORG', 4],
  ['unused nonce', 10n, block, 0, 'UNCONSUMED_NONCE', 5],
] as const)(
  'stops confirmation at the first invalid observation on %s',
  async (_name, start, mined, used, code, count) => {
    const net = vi.fn(rpcQueue([chain, receipt(nonce), laterHead, mined, word(used)]));
    const reader = new BaseReader(net, policy, () => minedAt + 2);
    await expect(reader.confirm(tx, nonce, start)).rejects.toMatchObject({ code });
    expect(net).toHaveBeenCalledTimes(count);
  },
);

it('never starts an RPC at the deadline and gives timeout precedence over a late error', async () => {
  const net = vi.fn<Transport>().mockRejectedValue(new GuardError('RPC_FAILURE'));
  const expired = vi
    .fn()
    .mockReturnValueOnce(minedAt)
    .mockReturnValue(minedAt + 40);
  await expect(new BaseReader(net, policy, expired).confirm(tx, nonce, 10n)).rejects.toThrow(
    'CONFIRMATION_TIMEOUT',
  );
  expect(net).not.toHaveBeenCalled();
  let now = minedAt;
  net.mockImplementationOnce(async () => {
    now += 40;
    throw new GuardError('RPC_FAILURE');
  });
  await expect(new BaseReader(net, policy, () => now).confirm(tx, nonce, 10n)).rejects.toThrow(
    'CONFIRMATION_TIMEOUT',
  );
  expect(net).toHaveBeenCalledOnce();
});

it.each(['0xa', '0xb', '0x3f2'])('limits nonce lookup to the observed head %s', async (number) => {
  const net = vi.fn(rpcQueue([chain, { ...block, number }, [{ transactionHash: tx }]]));
  const reader = new BaseReader(net, policy, () => minedAt);
  await expect(reader.find(nonce, 10n)).resolves.toBe(tx);
  expect(net.mock.calls.at(-1)?.[1]?.payload).toMatchObject({
    method: 'eth_getLogs',
    params: [
      {
        address: TOKEN,
        topics: [USED, pad(policy.buyer), nonce],
        fromBlock: '0xa',
        toBlock: number,
      },
    ],
  });
});

it('never searches a chain behind the signing height', async () => {
  const net = vi.fn(rpcQueue([chain, block, []]));
  await expect(new BaseReader(net, policy, () => minedAt).find(nonce, 11n)).rejects.toThrow(
    'STALE_CHAIN',
  );
  expect(net).toHaveBeenCalledTimes(2);
});

it.each(['rpc', 'witness', 'both'])(
  'requires quorum when %s fails confirmation',
  async (failed) => {
    const good = rpcQueue([chain, receipt(nonce), laterHead, block, word(1)]);
    const reader = new QuorumReader(
      async (route, opts) => {
        if (failed === 'both' || route === failed)
          throw new GuardError(route === 'rpc' ? 'RPC_FAILURE' : 'CONNECT_TIMEOUT');
        return good(route, opts);
      },
      policy,
      () => minedAt + 2,
    );
    await expect(reader.confirm(tx, nonce, 10n)).rejects.toMatchObject({
      code: failed === 'both' ? 'RPC_FAILURE' : 'RPC_DISAGREEMENT',
    });
  },
);
