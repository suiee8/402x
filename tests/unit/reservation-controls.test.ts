import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { Ledger } from '../../packages/ledger/index.js';
import { dataset } from '../../apps/seller/src/resources.js';
import { demoTask, nonce, policy, tx } from '../fixtures/data.js';

describe('reservation controls and operator evidence', () => {
  const now = 1700000000;
  const challenge = 'b'.repeat(64);
  const manual = { ...policy, threshold: 0n };

  it.each(['pending', 'approved'])(
    'cancels a %s approval without leaving a usable grant',
    (state) => {
      const db = new Ledger(':memory:', manual, () => now);
      const task = demoTask(now);
      try {
        expect(db.reserve(task, challenge, 1000n, 2000n)).toBe(false);
        const grant = db.pending();
        if (!grant) throw Error('Missing approval');
        if (state === 'approved') db.approve(grant.binding);
        db.cancel();
        expect(db.status()).toMatchObject({
          halted: false,
          state: 'CANCELLED',
          approval: null,
          exposure: '0',
          unresolved: false,
        });
        expect(() => db.approve(grant.binding)).toThrow('INVALID_APPROVAL');
        expect(() => db.cancel()).toThrow('CANNOT_CANCEL');
        expect(db.reserve(demoTask(now), challenge, 1000n, 2000n)).toBe(false);
        expect(db.pending()?.binding).not.toBe(grant.binding);
      } finally {
        db.close();
      }
    },
  );

  it('keeps the global hold and records an alert when stopped after signing begins', () => {
    const db = new Ledger(':memory:', policy, () => now);
    const task = demoTask(now);
    try {
      db.reserve(task, challenge, 1000n, 2000n);
      db.beginSigning(task, nonce, now + 60, 10n);
      db.stop();
      const audit = db.integrity();
      expect(() => db.cancel()).toThrow('CANNOT_CANCEL');
      expect(() => db.resume()).toThrow('RECONCILIATION_REQUIRED');
      expect(db.dashboard()).toEqual({
        halted: true,
        state: 'SIGNING',
        purchaseId: policy.purchaseId,
        tx: null,
        exposure: '1000',
        remaining: '99000',
        day: '2023-11-14',
        unresolved: true,
        approval: null,
        policy: policy.digest,
        audit,
        budgetAtomic: '100000',
        mainnet: false,
        alerts: [
          {
            time: '2023-11-14T22:13:20.000Z',
            event: 'EMERGENCY_STOP',
            purchaseId: policy.purchaseId,
          },
        ],
      });
      expect(db.integrity()).toEqual(audit);
      expect(db.authorization()).toMatchObject({ nonce, sent: false });
    } finally {
      db.close();
    }
  });

  it('rolls back resume on clock rollback without recording a successful restart', () => {
    let time = now;
    const db = new Ledger(':memory:', policy, () => time);
    try {
      db.stop();
      const stopped = db.integrity();
      time--;
      expect(() => db.resume()).toThrow('CLOCK_ROLLBACK');
      expect(db.status().halted).toBe(true);
      expect(db.integrity()).toEqual(stopped);
    } finally {
      db.close();
    }
  });

  it('rejects a stale discovery after stop and resume, even without an active reservation', () => {
    const db = new Ledger(':memory:', policy, () => now);
    const task = demoTask(now);
    try {
      db.start(task);
      db.stop();
      db.resume();
      expect(db.log().at(-1)).toMatchObject({ event: 'OPERATOR_RESUME' });
      const resumed = db.integrity();
      expect(() => db.reserve(task, challenge, 1000n, 2000n)).toThrow('TASK_INTERRUPTED');
      expect(db.integrity()).toEqual(resumed);
      expect(db.status()).toMatchObject({ halted: false, state: null, exposure: '0' });
    } finally {
      db.close();
    }
  });

  it('bounds approval by the earlier of the task deadline and the 90-second window', () => {
    for (const seconds of [30, 180]) {
      const db = new Ledger(':memory:', manual, () => now);
      const task = { ...demoTask(now), deadline: now + seconds };
      try {
        db.reserve(task, challenge, 1000n, 2000n);
        expect(db.pending()).toMatchObject({
          expires: now + (seconds === 30 ? 30 : 90),
          authorized: false,
          task,
        });
        const before = db.integrity();
        expect(() => db.reserve(task, challenge, 1000n, 2000n)).toThrow('DUPLICATE_PURCHASE');
        expect(db.integrity()).toEqual(before);
      } finally {
        db.close();
      }
    }
  });

  it('rechecks the approved task, policy, recipient and price before consuming a grant', () => {
    const current = { ...manual };
    const db = new Ledger(':memory:', current, () => now);
    const task = demoTask(now);
    try {
      db.reserve(task, challenge, 1000n, 2000n);
      db.approve(db.pending()?.binding ?? '');
      const approved = db.integrity();
      const reserve = () => db.reserve(task, challenge, 1000n, 2000n);
      expect(() =>
        db.reserve({ ...task, deadline: task.deadline - 1 }, challenge, 1000n, 2000n),
      ).toThrow('QUOTE_CHANGED');
      current.digest = 'f'.repeat(64);
      expect(reserve).toThrow('QUOTE_CHANGED');
      current.digest = manual.digest;
      current.recipient = policy.buyer;
      expect(reserve).toThrow('LEDGER_BINDING');
      current.recipient = manual.recipient;
      // @ts-expect-error Simulate runtime corruption of the fixed 1000-unit policy after approval.
      current.price = 999n;
      expect(() => db.reserve(task, challenge, 999n, 2000n)).toThrow('INVALID_APPROVAL');
      current.price = manual.price;
      expect(db.integrity()).toEqual(approved);
      expect(db.pending()?.authorized).toBe(true);
      expect(reserve()).toBe(true);
      expect(db.status()).toMatchObject({ state: 'RESERVED', approval: null, exposure: '1000' });
    } finally {
      db.close();
    }
  });

  it('refuses direct reservation with an expired grant even before another discovery', () => {
    let time = now;
    const db = new Ledger(':memory:', manual, () => time);
    const task = demoTask(now);
    try {
      db.reserve(task, challenge, 1000n, 2000n);
      const grant = db.pending();
      if (!grant) throw Error('Missing approval');
      db.approve(grant.binding);
      const approved = db.integrity();
      time = grant.expires;
      expect(() => db.reserve(task, challenge, 1000n, 2000n)).toThrow('INVALID_APPROVAL');
      expect(db.integrity()).toEqual(approved);
      expect(db.status()).toMatchObject({ approval: null, exposure: '0' });
    } finally {
      db.close();
    }
  });

  it('does not revive a grant if the clock rolls back during reservation at expiry', () => {
    let time = now;
    let rollback = false;
    const db = new Ledger(':memory:', manual, () => {
      const observed = time;
      if (rollback) {
        time--;
        rollback = false;
      }
      return observed;
    });
    const task = demoTask(now);
    try {
      db.reserve(task, challenge, 1000n, 2000n);
      const grant = db.pending();
      if (!grant) throw Error('Missing approval');
      db.approve(grant.binding);
      const approved = db.integrity();
      // The transaction opens at expiry, then the pending-grant lookup sees one second earlier.
      time = grant.expires;
      rollback = true;
      expect(() => db.reserve(task, challenge, 1000n, 2000n)).toThrow('INVALID_APPROVAL');
      expect(db.integrity()).toEqual(approved);
      expect(db.status()).toMatchObject({ state: 'APPROVED', exposure: '0', unresolved: false });
    } finally {
      db.close();
    }
  });

  it('rejects a malformed challenge digest before creating any purchase', () => {
    const db = new Ledger(':memory:', policy, () => now);
    try {
      const prior = db.integrity();
      expect(() => db.reserve(demoTask(now), challenge.slice(1), 1000n, 2000n)).toThrow(ZodError);
      expect(db.integrity()).toEqual(prior);
      expect(db.state()).toBeNull();
    } finally {
      db.close();
    }
  });

  it('allows a new reservation after a pre-signing failure and records the new task', () => {
    const db = new Ledger(':memory:', policy, () => now);
    const first = demoTask(now);
    const next = demoTask(now);
    try {
      db.reserve(first, challenge, 1000n, 2000n);
      db.failure(first, 'TRANSPORT_FAILURE');
      expect(db.reserve(next, challenge, 1000n, 2000n)).toBe(true);
      expect(db.log().at(-1)).toMatchObject({ event: 'RESERVED', taskId: next.taskId });
      expect(db.status().exposure).toBe('1000');
    } finally {
      db.close();
    }
  });

  it('blocks other purchases while a signed authorization holds the global reservation', () => {
    const dir = mkdtempSync(join(tmpdir(), 'x402-signed-hold-'));
    const file = join(dir, 'fixture.sqlite');
    const db = new Ledger(file, policy, () => now, true);
    const task = demoTask(now);
    try {
      db.reserve(task, challenge, 1000n, 2000n);
      db.beginSigning(task, nonce, now + 60, 10n);
      db.signed();
      const prior = db.integrity();
      const other = new Ledger(file, { ...policy, purchaseId: 'c'.repeat(64) }, () => now);
      try {
        expect(() => other.reserve(demoTask(now), challenge, 1000n, 2000n)).toThrow(
          'ACTIVE_RESERVATION',
        );
        expect(other.state()).toBeNull();
      } finally {
        other.close();
      }
      expect(db.integrity()).toEqual(prior);
      expect(db.status()).toMatchObject({ state: 'SIGNED', exposure: '1000', unresolved: true });
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses missing or modified cached deliveries without returning replacement data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'x402-cache-evidence-'));
    const path = join(dir, 'ledger.sqlite');
    const db = new Ledger(path, policy, () => now, true);
    try {
      const task = demoTask(now);
      db.reserve(task, challenge, 1000n, 2000n);
      db.beginSigning(task, nonce, now + 60, 10n);
      db.signed();
      db.submitting(task, nonce);
      db.pendingSettlement(tx);
      db.settled(tx, now);
      db.deliver(dataset);
      expect(db.cached()).toEqual(dataset);
      const reader = new Ledger(path, policy, () => now, false, true);
      try {
        expect(reader.dashboard()).toMatchObject({
          state: 'COMPLETED',
          tx,
          unresolved: false,
          mainnet: false,
        });
      } finally {
        reader.close();
      }
      const fixture = new DatabaseSync(path);
      try {
        // The altered bytes still decode to the same weather record.
        expect(fixture.prepare("UPDATE deliveries SET body=body || ' '").run().changes).toBe(1);
        expect(() => db.alerts()).toThrow('ACCOUNTING_MISMATCH');
        expect(() => db.cached()).toThrow('DELIVERY_INTEGRITY');
        expect(fixture.prepare('DELETE FROM deliveries').run().changes).toBe(1);
        expect(() => db.cached()).toThrow('DELIVERY_INTEGRITY');
      } finally {
        fixture.close();
      }
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
