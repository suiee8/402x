import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { purchase } from '../../apps/payment-service/src/service.js';
import { config } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import { demoTask, fakeContext, plan, policy, env, nonce } from '../fixtures/data.js';

it.each([false, true])(
  'limits 100 concurrent requests to one payment with manual approval %s',
  async (manual) => {
    const dir = mkdtempSync(join(tmpdir(), 'x402-parallel-'));
    const file = join(dir, 'ledger.sqlite');
    const p = manual ? config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' }) : policy;
    const clients = Array.from({ length: 4 }, () => fakeContext(p, undefined, file));
    const first = clients.at(0);
    if (!first) throw new Error('Missing client');
    const task = demoTask();
    try {
      if (manual) {
        expect((await purchase(first, task, plan)).outcome).toBe('APPROVAL_REQUIRED');
        const approval = first.ledger.pending();
        if (!approval) throw new Error('Missing approval');
        first.ledger.approve(approval.binding);
      }
      const attempts = await Promise.allSettled(
        Array.from({ length: 100 }, (_, i) => {
          const client = clients[i % clients.length] ?? first;
          return purchase(client, manual || i % 2 === 0 ? task : demoTask(), plan);
        }),
      );
      expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
      for (const a of attempts)
        if (a.status === 'rejected')
          expect(a.reason.message).toMatch(
            /^(RATE_LIMIT|DUPLICATE_PURCHASE|UNPAID_ATTEMPT_LIMIT)$/,
          );
      const claims = first.ledger
        .log()
        .filter(
          (entry) =>
            typeof entry === 'object' &&
            entry &&
            'event' in entry &&
            entry.event === 'UNPAID_REQUEST' &&
            'taskId' in entry &&
            entry.taskId === task.taskId,
        );
      expect(claims).toHaveLength(2);
      for (const field of ['sign', 'submit', 'settles'] as const)
        expect(clients.reduce((n, c) => n + c.counts[field], 0)).toBe(1);
      expect(first.ledger.status()).toMatchObject({
        state: 'COMPLETED',
        exposure: '1000',
        approval: null,
      });
      expect((await purchase(first, task, plan)).outcome).toBe('CACHE_HIT');
      expect(first.ledger.alerts().some((row) => row.event === 'RATE_LIMIT')).toBe(true);
    } finally {
      for (const c of clients) c.ledger.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it('charges outstanding reservations against a second identity and rejects a reused nonce', () => {
  const dir = mkdtempSync(join(tmpdir(), 'x402-limit-'));
  const file = join(dir, 'ledger.sqlite');
  const p = config({
    ...env,
    MAX_REQUEST_ATOMIC: '1500',
    MAX_DAILY_ATOMIC: '1500',
    APPROVAL_ABOVE_ATOMIC: '1000',
  });
  const first = new Ledger(file, p, undefined, true);
  // Synthetic second identity exercises the shared SQL budget without extending the registry.
  const second = new Ledger(file, { ...p, purchaseId: '2'.repeat(64) });
  const task = demoTask(),
    digest = 'b'.repeat(64);
  try {
    first.reserve(task, digest, 1000n, 2000n);
    expect(() => second.reserve(demoTask(), digest, 1000n, 2000n)).toThrow('DAILY_CAP');
    first.beginSigning(task, nonce, task.deadline - 120, 10n);
    expect(() => first.beginSigning(task, nonce, task.deadline - 120, 10n)).toThrow(/UNIQUE/);
    expect(first.status()).toMatchObject({ unresolved: true, remaining: '500', state: 'SIGNING' });
    expect(second.state()).toBeNull();
  } finally {
    first.close();
    second.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it.each(['before signature', 'before submission'])('checks emergency stop %s', async (when) => {
  const ctx = fakeContext();
  const wallet = ctx.wallet();
  try {
    if (when === 'before signature')
      ctx.chain.unused = async () => {
        ctx.ledger.stop();
        return true;
      };
    else
      ctx.wallet = () => ({
        ...wallet,
        signTypedData: async (data) => {
          const signature = await wallet.signTypedData(data);
          ctx.ledger.stop();
          return signature;
        },
      });
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('HALTED');
    const signed = when === 'before submission';
    expect(ctx.counts).toMatchObject({ sign: signed ? 1 : 0, submit: 0, settles: 0 });
    expect(ctx.ledger.status()).toMatchObject({
      halted: true,
      unresolved: signed,
      state: signed ? 'SETTLEMENT_UNKNOWN' : 'CANCELLED',
    });
  } finally {
    ctx.ledger.close();
  }
});

it.each(['preflight', 'challenge'])(
  'does not revive an interrupted %s after resume',
  async (phase) => {
    const ctx = fakeContext();
    const send = ctx.net;
    const task = demoTask();
    try {
      ctx.net = async (route, options) => {
        const response = await send(route, options);
        if (route === (phase === 'preflight' ? 'catalog' : 'paid') && !options?.authorization) {
          ctx.ledger.stop();
          ctx.ledger.resume();
        }
        return response;
      };
      await expect(purchase(ctx, task, plan)).rejects.toThrow('TASK_INTERRUPTED');
      expect(ctx.counts).toMatchObject({ sign: 0, submit: 0, settles: 0 });
      expect(ctx.ledger.status()).toMatchObject({
        halted: false,
        unresolved: false,
        exposure: '0',
      });
    } finally {
      ctx.ledger.close();
    }
  },
);
