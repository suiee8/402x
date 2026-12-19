import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { numberToHex, encodeAbiParameters, pad } from 'viem';
import { z } from 'zod';
import { dispatch } from '../../apps/payment-service/src/main.js';
import {
  BaseReader,
  DOMAIN_HASH,
  TRANSFER,
  USED,
} from '../../apps/payment-service/src/settlement.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { listing } from '../../apps/seller/src/resources.js';
import { publicConfig, publicFields } from '../../scripts/operator.js';
import { config, environment, validateSetup, CHAIN, TOKEN } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import type { Transport } from '../../packages/network/index.js';
import { GuardError, nowSec } from '../../packages/shared/index.js';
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

const word = (n: number) => numberToHex(n, { size: 32 });
const encoded = (s: string) => encodeAbiParameters([{ type: 'string' }], [s]);
function rpcQueue(results: unknown[]): Transport {
  return async (where, options) => {
    if (where === 'health') return { status: 200, headers: {}, body: '{"ok":true}' };
    if (where === 'paid') return challenge();
    expect(where).toBe('rpc');
    const { id } = z.object({ id: z.number() }).parse(options?.payload);
    return {
      status: 200,
      headers: {},
      body: JSON.stringify({ id, jsonrpc: '2.0', result: results.shift() }),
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

it('stops polling after ten missing receipts and bounds nonce discovery to the initial range', async () => {
  const queries = vi.fn(rpcQueue([chain, ...Array(10).fill(null)]));
  const reader = new BaseReader(queries, policy);
  vi.useFakeTimers();
  try {
    const result = expect(reader.confirm(tx, nonce, 10n)).rejects.toThrow('CONFIRMATION_TIMEOUT');
    await vi.runAllTimersAsync();
    await result;
    expect(queries).toHaveBeenCalledTimes(11);
  } finally {
    vi.useRealTimers();
  }
  const logs = vi.fn(
    rpcQueue([chain, { ...block, number: '0x1000', timestamp: numberToHex(nowSec()) }, []]),
  );
  await expect(new BaseReader(logs, policy).find(nonce, 10n)).resolves.toBeNull();
  expect(logs.mock.calls.at(-1)?.[1]?.payload).toMatchObject({
    method: 'eth_getLogs',
    params: [{ fromBlock: '0xa', toBlock: '0x3f2' }],
  });
});
