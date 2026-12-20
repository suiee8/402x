import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it, expect } from 'vitest';
import { config } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import { demoTask, env, nonce, policy, tx, fakeContext, plan } from '../fixtures/data.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { dataset } from '../../apps/seller/src/resources.js';
import { GuardError } from '../../packages/shared/index.js';

const digest = 'b'.repeat(64);
describe('last checks before recording an authorization', () => {
  const now = 1740000000;
  it('rejects a retired nonce in mixed case without consuming the linked attempt', () => {
    const db = new Ledger(':memory:', policy, () => now);
    const first = demoTask(now);
    try {
      db.reserve(first, digest, 1000n, 2000n);
      db.beginSigning(first, nonce, now + 60, 10n);
      const claim = db.claimRelease(nonce, db.integrity().head);
      const proof = { used: false, number: 11n, hash: tx, timestamp: BigInt(now + 181) };
      expect(
        db.releaseExpired(policy.purchaseId, nonce, digest, proof, claim, 'e'.repeat(64)),
      ).toBe(true);
      const next = demoTask(now);
      db.start(next);
      db.reserve(next, digest, 1000n, 2000n);
      const head = db.integrity();
      expect(() => db.beginSigning(next, nonce.replace('a', 'A'), now + 60, 11n)).toThrow(
        'NONCE_RETIRED',
      );
      expect(db.integrity()).toEqual(head);
      db.beginSigning(next, tx, now + 60, 11n);
      expect(db.authorization()).toMatchObject({ nonce: tx, sent: false });
    } finally {
      db.close();
    }
  });

  it('refuses an authorized approval if its consumption marker is lost', () => {
    const dir = mkdtempSync(join(tmpdir(), 'x402-approval-marker-'));
    const file = join(dir, 'fixture.sqlite');
    const db = new Ledger(file, { ...policy, threshold: 0n }, () => now, true);
    const task = demoTask(now);
    try {
      expect(db.reserve(task, digest, 1000n, 2000n)).toBe(false);
      db.approve(db.pending()?.binding ?? '');
      expect(db.reserve(task, digest, 1000n, 2000n)).toBe(true);
      const fixture = new DatabaseSync(file);
      try {
        const change = fixture
          .prepare('UPDATE approvals SET consumed=0 WHERE authorized=1 AND consumed=1')
          .run();
        expect(change.changes).toBe(1);
        expect(() => db.beginSigning(task, nonce, now + 60, 1n)).toThrow('ACCOUNTING_MISMATCH');
        expect(fixture.prepare('SELECT count(*) AS n FROM authorizations').get()?.n).toBe(0);
        expect(
          fixture.prepare('SELECT amount FROM reservations WHERE settledDay IS NULL').get()?.amount,
        ).toBe(1000);
      } finally {
        fixture.close();
      }
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it.each([
    [6, 1n],
    [61, 1n],
    [60, -1n],
  ] as const)(
    'rejects a %i-second window at height %s without consuming the nonce',
    (ttl, height) => {
      const db = new Ledger(':memory:', policy, () => now);
      const task = demoTask(now);
      try {
        db.reserve(task, digest, 1000n, 2000n);
        const prior = db.integrity();
        expect(() => db.beginSigning(task, nonce, now + ttl, height)).toThrow('INVALID_EXPIRY');
        expect(db.integrity()).toEqual(prior);
        expect(() => db.authorization()).toThrow('NO_AUTHORIZATION');
        db.beginSigning(task, nonce, now + 7, 0n);
        expect(db.authorization()).toMatchObject({
          nonce,
          expiry: now + 7,
          startBlock: 0n,
          sent: false,
        });
      } finally {
        db.close();
      }
    },
  );

  it('allows the exact daily and automatic approval limits', () => {
    const db = new Ledger(':memory:', { ...policy, day: 1000n, threshold: 1000n }, () => now);
    const task = demoTask(now);
    try {
      expect(db.reserve(task, digest, 1000n, 1000n)).toBe(true);
      db.beginSigning(task, nonce, now + 60, 1n);
      expect(db.status()).toMatchObject({ state: 'SIGNING', remaining: '0', exposure: '1000' });
    } finally {
      db.close();
    }
  });

  it.each([
    [{ mode: 'dry-run' }, 'INTENT_CHANGED'],
    [{ digest: 'c'.repeat(64) }, 'INTENT_CHANGED'],
    [{ price: 1001n }, 'RESERVATION_LOST'],
    [{ day: 999n }, 'RESERVATION_LOST'],
    [{ threshold: 999n }, 'APPROVAL_EXPIRED'],
  ] as const)('fails closed on policy drift after reservation %#', (patch, code) => {
    // Isolate each field on a disposable copy to exercise the independent ledger checks.
    const current = { ...policy };
    const db = new Ledger(':memory:', current, () => now);
    const task = demoTask(now);
    try {
      db.reserve(task, digest, 1000n, 2000n);
      const prior = db.integrity();
      Object.assign(current, patch);
      expect(() => db.beginSigning(task, nonce, now + 60, 1n)).toThrow(
        expect.objectContaining({ code }),
      );
      expect(db.integrity()).toEqual(prior);
      expect(() => db.authorization()).toThrow('NO_AUTHORIZATION');
    } finally {
      db.close();
    }
  });

  it('requires the original live task and an outstanding reservation', () => {
    let clock = now;
    const db = new Ledger(':memory:', policy, () => clock);
    const task = demoTask(now);
    const begin = () => db.beginSigning(task, nonce, clock + 60, 1n);
    try {
      expect(begin).toThrow('INTENT_CHANGED');
      db.reserve(task, digest, 1000n, 2000n);
      expect(() => db.beginSigning(demoTask(now), nonce, now + 60, 1n)).toThrow('INTENT_CHANGED');
      db.cancel();
      expect(begin).toThrow('RESERVATION_LOST');
      clock = task.deadline;
      expect(begin).toThrow('TASK_EXPIRED');
      expect(() => db.authorization()).toThrow('NO_AUTHORIZATION');
    } finally {
      db.close();
    }
  });

  it('refuses a consumed approval at its exact expiry while the task is still live', () => {
    let clock = now;
    const db = new Ledger(':memory:', { ...policy, threshold: 0n }, () => clock);
    const task = demoTask(now);
    try {
      expect(db.reserve(task, digest, 1000n, 2000n)).toBe(false);
      const pending = db.pending();
      if (!pending) throw Error('Missing approval');
      db.approve(pending.binding);
      expect(db.reserve(task, digest, 1000n, 2000n)).toBe(true);
      clock = pending.expires;
      expect(clock).toBeLessThan(task.deadline);
      expect(() => db.beginSigning(task, nonce, clock + 60, 1n)).toThrow('APPROVAL_EXPIRED');
      expect(db.status().exposure).toBe('1000');
      expect(() => db.authorization()).toThrow('NO_AUTHORIZATION');
    } finally {
      db.close();
    }
  });
});
describe('operator controls', () => {
  it('shares the two unsigned attempts across approval and continuation', async () => {
    const ctx = fakeContext(config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' }));
    const task = demoTask();
    const original = ctx.net;
    let reads = 0;
    ctx.net = async (route, options) => {
      if (route === 'paid' && !options?.authorization && ++reads === 2)
        throw new GuardError('CONNECT_TIMEOUT');
      return original(route, options);
    };
    try {
      expect((await purchase(ctx, task, plan)).outcome).toBe('APPROVAL_REQUIRED');
      ctx.ledger.approve(ctx.ledger.pending()?.binding ?? '');
      await expect(purchase(ctx, task, plan)).rejects.toThrow('UNPAID_ATTEMPT_LIMIT');
      expect(reads).toBe(2);
      expect(ctx.counts).toMatchObject({ sign: 0, submit: 0, settles: 0 });
    } finally {
      ctx.ledger.close();
    }
  });
  it('requires explicit approval above the threshold, bound to the quote and task', () => {
    let now = 1740000000;
    const p = config({ ...env, APPROVAL_ABOVE_ATOMIC: '999' });
    const db = new Ledger(':memory:', p, () => now),
      t = demoTask(now);
    expect(db.reserve(t, digest, 1000n, 2000n)).toBe(false);
    const pending = db.pending();
    if (!pending) throw new Error('Expected pending approval');
    expect(() => db.start(demoTask(now))).toThrow('APPROVAL_REQUIRED');
    expect(() => db.approve('f'.repeat(64))).toThrow('INVALID_APPROVAL');
    db.approve(pending.binding);
    expect(() => db.approve(pending.binding)).toThrow('INVALID_APPROVAL');
    expect(() => db.reserve(t, 'a'.repeat(64), 1000n, 2000n)).toThrow('QUOTE_CHANGED');
    expect(db.reserve(t, digest, 1000n, 2000n)).toBe(true);
    expect(db.pending()).toBeNull();
    now += 91;
    expect(() => db.beginSigning(t, nonce, now + 60, 1n)).toThrow('APPROVAL_EXPIRED');
    db.cancel();
    expect(db.state()).toBe('CANCELLED');
    db.close();
  });
  it('executes only one approved purchase', async () => {
    const ctx = fakeContext(config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' })),
      t = demoTask();
    const result = await purchase(ctx, t, plan);
    expect(result.outcome).toBe('APPROVAL_REQUIRED');
    expect(ctx.counts.sign).toBe(0);
    const binding = ctx.ledger.pending()?.binding;
    if (!binding) throw new Error('No binding');
    ctx.ledger.approve(binding);
    expect((await purchase(ctx, t, plan)).outcome).toBe('CONFIRMED');
    expect(() => ctx.ledger.approve(binding)).toThrow();
    ctx.ledger.close();
  });
  it('expires a stale approval and never overrides a cap', () => {
    let now = 1700000000;
    const db = new Ledger(':memory:', config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' }), () => now),
      t = demoTask(now);
    db.reserve(t, digest, 1000n, 2000n);
    const binding = db.pending()?.binding ?? '';
    now += 95;
    expect(() => db.approve(binding)).toThrow('APPROVAL_EXPIRED');
    db.start(demoTask(now));
    expect(db.state()).toBe('EXPIRED');
    expect(() => db.reserve({ ...demoTask(now), maxAtomic: '1' }, digest, 1000n, 2000n)).toThrow(
      'TASK_CAP',
    );
    db.close();
  });
  it.each([false, true])(
    'retires expired approvals before task continuation (authorized %s)',
    async (approved) => {
      let now = 1700000000;
      const ctx = fakeContext(config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' }), () => now);
      const db = ctx.ledger;
      try {
        const task = demoTask(now);
        expect((await purchase(ctx, task, plan)).outcome).toBe('APPROVAL_REQUIRED');
        const prior = db.pending();
        if (!prior) throw new Error('Missing approval');
        if (approved) db.approve(prior.binding);
        now = prior.expires - 1;
        expect(db.status().approval?.authorized).toBe(approved);
        now++;
        expect(db.status().approval).toBeNull();
        now = task.deadline;
        const next = demoTask(now);
        db.start(next);
        expect(db.status()).toMatchObject({ state: 'EXPIRED', approval: null, exposure: '0' });
        expect(db.pending()).toBeNull();
        expect((await purchase(ctx, next, plan)).outcome).toBe('APPROVAL_REQUIRED');
        expect(db.pending()?.binding).not.toBe(prior.binding);
        expect(() => db.approve(prior.binding)).toThrow('INVALID_APPROVAL');
        expect(ctx.counts).toMatchObject({ sign: 0, submit: 0, settles: 0 });
      } finally {
        db.close();
      }
    },
  );
  it('cancels unsigned reservations at emergency stop and requires a resume', () => {
    const db = new Ledger(':memory:', policy),
      t = demoTask();
    db.reserve(t, digest, 1000n, 1000n);
    db.stop();
    expect(db.status()).toMatchObject({ halted: true, state: 'CANCELLED', remaining: '100000' });
    expect(() => db.start(t)).toThrow('HALTED');
    expect(() => db.assertHealthy()).toThrow('HALTED');
    db.resume();
    db.assertHealthy();
    expect(db.reserve(t, digest, 1000n, 1000n)).toBe(true);
    db.close();
  });
  it('rate limits attempts across a sliding minute, detects clock rollback', () => {
    let now = 1700000000;
    const db = new Ledger(':memory:', policy, () => now);
    for (let n = 0; n < 5; n++) db.start(demoTask(now));
    expect(() => db.start(demoTask(now))).toThrow('RATE_LIMIT');
    now += 60;
    db.start(demoTask(now));
    now -= 5;
    expect(() => db.start(demoTask(now))).toThrow('CLOCK_ROLLBACK');
    db.close();
  });
  it('carries exposure across UTC rollover until proven settlement and never resets purchase history', () => {
    let now = Date.parse('2026-10-01T23:59:55Z') / 1000;
    const db = new Ledger(':memory:', policy, () => now),
      t = demoTask(now);
    db.reserve(t, digest, 1000n, 5000n);
    db.beginSigning(t, nonce, now + 60, 10n);
    db.signed();
    db.submitting(t, nonce);
    db.pendingSettlement(tx);
    now += 10;
    expect(db.status().remaining).toBe('99000');
    db.settled(tx, now);
    db.deliver(dataset);
    expect(db.status().remaining).toBe('99000');
    now += 86400;
    expect(db.status().remaining).toBe('100000');
    expect(db.start(demoTask(now))).toEqual(dataset);
    expect(() => db.cancel()).toThrow('CANNOT_CANCEL');
    db.close();
  });
  it('never touches a wallet during dry run and logs the decision', async () => {
    const ctx = fakeContext(config({ ...env, EXECUTION_MODE: 'dry-run' }));
    ctx.wallet = () => {
      throw new Error('unexpected wallet access');
    };
    expect((await purchase(ctx, demoTask(), plan)).outcome).toBe('DRY_RUN');
    expect(ctx.ledger.log()).toContainEqual(
      expect.objectContaining({ event: 'DRY_RUN', remainingAtomic: '100000' }),
    );
    expect(() => ctx.ledger.reserve(demoTask(), digest, 1000n, 1000n)).toThrow('DRY_RUN');
    ctx.ledger.close();
  });
});
