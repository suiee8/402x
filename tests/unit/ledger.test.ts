import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it, expect } from 'vitest';
import { config } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import { append } from '../../packages/audit/index.js';
import { demoTask, env, nonce, policy, tx, fakeContext, plan } from '../fixtures/data.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { dataset } from '../../apps/seller/src/resources.js';
import { GuardError } from '../../packages/shared/index.js';

const digest = 'b'.repeat(64);
describe('ledger integrity and audit checkpoints', () => {
  const now = Date.parse('2026-10-02T00:00:10Z') / 1000;
  function fixture(run: (db: Ledger, file: string) => void, rules = policy) {
    const dir = mkdtempSync(join(tmpdir(), 'ledger-check-'));
    const file = join(dir, 'ledger.db');
    const db = new Ledger(file, rules, () => now, true);
    try {
      run(db, file);
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }
  function edit(file: string, sql: string) {
    const connection = new DatabaseSync(file);
    try {
      connection.exec(sql);
    } finally {
      connection.close();
    }
  }

  it.each([
    ['attempts', 'INSERT'],
    ['purchases', 'INSERT'],
    ['approvals', 'INSERT'],
    ['reservations', 'INSERT'],
    ['authorizations', 'INSERT'],
    ['authorizations', 'UPDATE'],
    ['deliveries', 'INSERT'],
    ['reservations', 'DELETE'],
    ['approvals', 'UPDATE'],
  ] as const)('rolls back an ignored %s %s before advancing the purchase', (table, action) => {
    fixture(
      (db, file) => {
        const task = demoTask(now);
        const reserve = () => db.reserve(task, digest, 1000n, 2000n);
        let run: () => unknown = reserve;
        if (table === 'attempts') run = () => db.start(task);
        if (action === 'DELETE' || (table === 'approvals' && action === 'UPDATE')) {
          reserve();
          run = () => db.cancel();
        }
        if (table === 'authorizations' || table === 'deliveries') {
          reserve();
          run = () => db.beginSigning(task, nonce, now + 60, 10n);
          if (action === 'UPDATE' || table === 'deliveries') {
            run();
            db.signed();
            db.submitting(task, nonce);
            run = () => db.pendingSettlement(tx);
          }
          if (table === 'deliveries') {
            run();
            db.settled(tx, now);
            run = () => db.deliver(dataset);
          }
        }
        const before = db.integrity();
        const status = db.status();
        edit(
          file,
          `CREATE TRIGGER skip_write BEFORE ${action} ON ${table} BEGIN SELECT RAISE(IGNORE); END`,
        );
        expect(run).toThrow('LEDGER_CORRUPT');
        expect(db.integrity()).toEqual(before);
        expect(db.status()).toEqual(status);
        expect(() => db.record('REVIEW_REQUIRED')).toThrow('LEDGER_CORRUPT');
      },
      table === 'approvals' ? { ...policy, threshold: 0n } : policy,
    );
  });

  it('preserves the hold if cleanup before signing fails', () => {
    fixture((db, file) => {
      const task = demoTask(now);
      db.reserve(task, digest, 1000n, 2000n);
      const before = db.integrity();
      edit(
        file,
        'CREATE TRIGGER skip_delete BEFORE DELETE ON reservations BEGIN SELECT RAISE(IGNORE); END',
      );
      expect(() => db.failure(task, 'KEYSTORE_UNAVAILABLE')).toThrow('LEDGER_CORRUPT');
      expect(db.status()).toMatchObject({ state: 'RESERVED', unresolved: true, exposure: '1000' });
      expect(db.integrity()).toEqual(before);
    });
  });

  it('cancels an approved unsigned task once and rejects a second cancellation', () => {
    fixture(
      (db) => {
        db.reserve(demoTask(now), digest, 1000n, 2000n);
        db.approve(db.pending()?.binding ?? '');
        db.cancel();
        expect(db.status()).toMatchObject({ state: 'CANCELLED', approval: null, exposure: '0' });
        const before = db.integrity();
        expect(() => db.cancel()).toThrow('CANNOT_CANCEL');
        expect(db.integrity()).toEqual(before);
      },
      { ...policy, threshold: 0n },
    );
  });

  it.each(['RESERVED', 'APPROVAL_PENDING', 'APPROVED'] as const)(
    'blocks a global resume from another purchase while %s remains',
    (state) => {
      const rules = state === 'RESERVED' ? policy : { ...policy, threshold: 0n };
      fixture((db, file) => {
        db.reserve(demoTask(now), digest, 1000n, 2000n);
        if (state === 'APPROVED') db.approve(db.pending()?.binding ?? '');
        const other = new Ledger(file, { ...rules, purchaseId: '2'.repeat(64) }, () => now);
        try {
          other.stop();
          const before = db.integrity();
          expect(() => other.resume()).toThrow('RECONCILIATION_REQUIRED');
          expect(db.integrity()).toEqual(before);
          expect(db.status()).toMatchObject({ halted: true, state });
          db.stop();
          other.resume();
          expect(db.status()).toMatchObject({ halted: false, state: 'CANCELLED' });
        } finally {
          other.close();
        }
      }, rules);
    },
  );

  it('does not clear a halt when the clock moves behind the persisted checkpoint', () => {
    let clock = now;
    const db = new Ledger(':memory:', policy, () => clock);
    try {
      db.stop();
      const before = db.integrity();
      clock--;
      expect(() => db.resume()).toThrow('CLOCK_ROLLBACK');
      expect(db.status().halted).toBe(true);
      expect(db.integrity()).toEqual(before);
    } finally {
      db.close();
    }
  });

  it('reports a failed halt if SQLite rolls back the entire transaction', () => {
    fixture((db, file) => {
      db.reserve(demoTask(now), digest, 1000n, 2000n);
      const before = db.integrity();
      edit(
        file,
        "CREATE TRIGGER rollback_stop BEFORE DELETE ON reservations BEGIN SELECT RAISE(ROLLBACK, 'storage failure'); END",
      );
      expect(() => db.stop()).toThrow('storage failure');
      expect(db.status()).toMatchObject({ halted: false, state: 'RESERVED', exposure: '1000' });
      expect(db.integrity()).toEqual(before);
      expect(() => db.record('REVIEW_REQUIRED')).toThrow('LEDGER_READ_ONLY');
    });
  });

  it('rolls back a partial cancellation without undoing the emergency stop', () => {
    fixture((db, file) => {
      db.reserve(demoTask(now), digest, 1000n, 2000n);
      edit(
        file,
        'CREATE TRIGGER skip_transition BEFORE UPDATE OF state ON purchases BEGIN SELECT RAISE(IGNORE); END',
      );
      expect(() => db.stop()).toThrow('LEDGER_CORRUPT');
      expect(db.status()).toMatchObject({
        halted: true,
        state: 'RESERVED',
        unresolved: true,
        exposure: '1000',
      });
      expect(db.log().at(-1)).toMatchObject({ event: 'EMERGENCY_STOP', state: 'RESERVED' });
    });
  });

  it.each(['RESERVED', 'APPROVAL_PENDING', 'APPROVED'] as const)(
    'keeps the emergency halt active when %s cannot be cancelled',
    (state) => {
      const reserved = state === 'RESERVED';
      const rules = reserved ? policy : { ...policy, threshold: 0n };
      fixture((db, file) => {
        db.reserve(demoTask(now), digest, 1000n, 2000n);
        if (state === 'APPROVED') db.approve(db.pending()?.binding ?? '');
        const action = reserved ? 'DELETE ON reservations' : 'UPDATE ON approvals';
        edit(file, `CREATE TRIGGER skip_delete BEFORE ${action} BEGIN SELECT RAISE(IGNORE); END`);
        expect(() => db.stop()).toThrow('LEDGER_CORRUPT');
        expect(db.status()).toMatchObject({
          halted: true,
          state,
          unresolved: reserved,
          exposure: reserved ? '1000' : '0',
        });
        expect(() => db.record('REVIEW_REQUIRED')).toThrow('LEDGER_CORRUPT');
        const reopened = new Ledger(file, rules, () => now);
        try {
          expect(reopened.status().halted).toBe(true);
          expect(() => reopened.resume()).toThrow('RECONCILIATION_REQUIRED');
          edit(file, 'DROP TRIGGER skip_delete');
          reopened.stop();
          expect(reopened.status()).toMatchObject({
            halted: true,
            state: 'CANCELLED',
            exposure: '0',
          });
        } finally {
          reopened.close();
        }
      }, rules);
    },
  );

  it.each(['stop', 'repeat stop', 'resume', 'clock'] as const)(
    'blocks writes after an ignored %s update',
    (operation) => {
      fixture((db, file) => {
        const halted = operation === 'resume' || operation === 'repeat stop';
        if (halted) db.stop();
        const before = db.integrity();
        const field = operation === 'clock' ? 'lastTime' : 'halted';
        edit(
          file,
          `CREATE TRIGGER skip_control BEFORE UPDATE OF ${field} ON control BEGIN SELECT RAISE(IGNORE); END`,
        );
        const run = () => {
          if (operation === 'clock') return db.start(demoTask(now));
          return operation === 'resume' ? db.resume() : db.stop();
        };
        expect(run).toThrow('LEDGER_CORRUPT');
        expect(db.status().halted).toBe(halted);
        expect(db.integrity()).toEqual(before);
        edit(file, 'DROP TRIGGER skip_control');
        expect(() => db.record('REVIEW_REQUIRED')).toThrow('LEDGER_CORRUPT');
      });
    },
  );

  it.each(['halted', 'lastTime'] as const)(
    'verifies the stored %s value even after SQLite reports success',
    (field) => {
      fixture((db, file) => {
        const before = db.integrity();
        const changed = field === 'halted' ? '0' : 'NEW.lastTime - 1';
        edit(
          file,
          `CREATE TRIGGER revert_control AFTER UPDATE OF ${field} ON control
        WHEN NEW.${field} = ${field === 'halted' ? 1 : now}
        BEGIN UPDATE control SET ${field}=${changed} WHERE id=1; END`,
        );
        expect(() => (field === 'halted' ? db.stop() : db.start(demoTask(now)))).toThrow(
          'LEDGER_CORRUPT',
        );
        expect(db.integrity()).toEqual(before);
      });
    },
  );

  it.each(['audit', 'reservations', 'authorizations', 'purchases'])(
    'retains the full hold on an ignored release write to %s',
    (table) => {
      fixture((db, file) => {
        const task = demoTask(now);
        db.reserve(task, digest, 1000n, 2000n);
        db.beginSigning(task, nonce, now + 60, 10n);
        const claim = db.claimRelease(nonce, db.integrity().head);
        const proof = { used: false, number: 11n, hash: tx, timestamp: BigInt(now + 181) };
        const action = table === 'audit' ? 'INSERT' : 'DELETE';
        edit(
          file,
          `CREATE TRIGGER skip_release BEFORE ${action} ON ${table} BEGIN SELECT RAISE(IGNORE); END`,
        );
        expect(() =>
          db.releaseExpired(policy.purchaseId, nonce, digest, proof, claim, 'e'.repeat(64)),
        ).toThrow(table === 'audit' ? 'AUDIT_INTEGRITY' : 'LEDGER_CORRUPT');
        expect(db.integrity().head).toBe(claim.head);
        expect(db.status()).toMatchObject({ state: 'SIGNING', exposure: '1000', unresolved: true });
        expect(db.authorization()).toMatchObject({ nonce, sent: false });
      });
    },
  );

  it('keeps forged error fields out of purchase errors, alerts and audit records', async () => {
    const ctx = fakeContext(policy, () => now);
    let reads = 0;
    const forged = Object.create(GuardError.prototype, {
      code: {
        get() {
          reads++;
          return 'SENSITIVE_CANARY';
        },
      },
    });
    try {
      await expect(
        purchase(
          {
            ...ctx,
            net: async () => {
              throw forged;
            },
          },
          demoTask(now),
          plan,
        ),
      ).rejects.toThrow('INTERNAL_ERROR');
      expect(reads).toBe(0);
      expect(ctx.ledger.alerts()).toMatchObject([{ event: 'INTERNAL_ERROR' }]);
      expect(JSON.stringify(ctx.ledger.log())).not.toContain('SENSITIVE_CANARY');
      expect(ctx.counts.sign).toBe(0);
    } finally {
      ctx.ledger.close();
    }
  });

  it('keeps the unpaid attempt count when resuming a denied purchase', () => {
    fixture((db, file) => {
      const task = demoTask(now);
      db.start(task);
      db.claimUnpaidAttempt(task);
      const seed = new DatabaseSync(file);
      try {
        seed
          .prepare("INSERT INTO purchases VALUES(?,?,?,?,?,'CREATED',?,?)")
          .run(
            policy.purchaseId,
            JSON.stringify(task),
            policy.digest,
            digest,
            policy.price,
            now,
            now,
          );
        append(seed, policy, now, 'CREATED', task.taskId);
        seed.exec("UPDATE purchases SET state='DENIED'");
        append(seed, policy, now, 'DENIED', task.taskId);
      } finally {
        seed.close();
      }
      expect(db.state()).toBe('DENIED');
      expect(db.start(task)).toBeNull();
      db.claimUnpaidAttempt(task);
      expect(() => db.claimUnpaidAttempt(task)).toThrow('UNPAID_ATTEMPT_LIMIT');
      expect(db.reserve(task, digest, 1000n, 2000n)).toBe(true);
      expect(db.status()).toMatchObject({ state: 'RESERVED', exposure: '1000' });
      expect(
        db.log().filter((event) => (event as { event: string }).event === 'UNPAID_REQUEST'),
      ).toHaveLength(2);
    });
  });

  it.each([0, 1])(
    'rejects a stale unconsumed grant in RESERVED with authorized=%i',
    (authorized) => {
      const rules = { ...policy, threshold: 0n };
      fixture((db, file) => {
        const task = demoTask(now);
        expect(db.reserve(task, digest, 1000n, 2000n)).toBe(false);
        const binding = db.pending()?.binding ?? '';
        db.approve(binding);
        expect(db.reserve(task, digest, 1000n, 2000n)).toBe(true);
        // Model an inconsistent persisted grant with a matching accounting digest.
        const seed = new DatabaseSync(file);
        try {
          seed.prepare('UPDATE approvals SET authorized=?,consumed=0').run(authorized);
          append(seed, rules, now, 'REVIEW_REQUIRED', task.taskId);
        } finally {
          seed.close();
        }
        const before = db.integrity();
        expect(db.pending()).toBeNull();
        expect(() => db.approve(binding)).toThrow('INVALID_APPROVAL');
        expect(() => db.beginSigning(task, nonce, now + 60, 1n)).toThrow('APPROVAL_EXPIRED');
        expect(() => db.authorization()).toThrow('NO_AUTHORIZATION');
        expect(db.integrity()).toEqual(before);
        expect(db.state()).toBe('RESERVED');
      }, rules);
    },
  );

  it('rolls back approval and reservation when the database ignores a grant or consumption', () => {
    fixture(
      (db, file) => {
        const task = demoTask(now);
        expect(db.reserve(task, digest, 1000n, 2000n)).toBe(false);
        const binding = db.pending()?.binding ?? '';
        const pending = db.integrity();
        edit(
          file,
          'CREATE TRIGGER skip_grant BEFORE UPDATE OF authorized ON approvals BEGIN SELECT RAISE(IGNORE); END',
        );
        expect(() => db.approve(binding)).toThrow('INVALID_APPROVAL');
        expect(db.integrity()).toEqual(pending);
        expect(db.pending()).toMatchObject({ binding, authorized: false });
        edit(file, 'DROP TRIGGER skip_grant');
        db.approve(binding);
        const approved = db.integrity();
        edit(
          file,
          'CREATE TRIGGER skip_consume BEFORE UPDATE OF consumed ON approvals BEGIN SELECT RAISE(IGNORE); END',
        );
        expect(() => db.reserve(task, digest, 1000n, 2000n)).toThrow('INVALID_APPROVAL');
        expect(db.status()).toMatchObject({ state: 'APPROVED', exposure: '0' });
        expect(db.integrity()).toEqual(approved);
        expect(db.pending()).toMatchObject({ binding, authorized: true });
        edit(file, 'DROP TRIGGER skip_consume');
        expect(db.reserve(task, digest, 1000n, 2000n)).toBe(true);
        expect(db.pending()).toBeNull();
      },
      { ...policy, threshold: 0n },
    );
  });

  it('reads exact historical and current checkpoints without granting write access', () => {
    fixture((db, file) => {
      const initial = db.integrity();
      const task = demoTask(now);
      db.record('REVIEW_REQUIRED', task);
      const current = db.integrity();
      expect(current.events).toBe(2);
      const reader = new Ledger(file, policy, () => now, false, true);
      try {
        expect(reader.auditAt(0)).toBeUndefined();
        expect(reader.auditAt(1)).toBe(initial.head);
        expect(reader.auditAt(2)).toBe(current.head);
        expect(reader.auditAt(3)).toBeUndefined();
        expect(reader.log()).toMatchObject([
          { event: 'INITIALIZED', taskId: null },
          { event: 'REVIEW_REQUIRED', taskId: task.taskId },
        ]);
        expect(() => reader.record('REVIEW_REQUIRED')).toThrow('LEDGER_READ_ONLY');
        expect(db.integrity()).toEqual(current);
      } finally {
        reader.close();
      }
    });
  });

  it('refuses to initialize a read-only in-memory ledger', () => {
    expect(() => new Ledger(':memory:', policy, () => now, true, true).close()).toThrow(
      'LEDGER_UNINITIALIZED',
    );
  });

  it.each(['buyer', 'recipient'] as const)('rejects a different %s on reopen', (field) => {
    fixture((db, file) => {
      const before = db.integrity();
      const changed = { ...policy, [field]: field === 'buyer' ? policy.recipient : policy.buyer };
      expect(() => new Ledger(file, changed).close()).toThrow('LEDGER_BINDING');
      expect(db.integrity()).toEqual(before);
    });
  });

  it.each([
    ['ACCOUNTING_MISMATCH', 'UPDATE control SET halted=1', 'UPDATE control SET halted=0'],
    [
      'LEDGER_CORRUPT',
      "PRAGMA foreign_keys=OFF; INSERT INTO reservations VALUES('orphan',1,1,NULL,NULL)",
      "DELETE FROM reservations WHERE id='orphan'",
    ],
    [
      'LEDGER_CORRUPT',
      'PRAGMA ignore_check_constraints=ON; UPDATE control SET halted=2',
      'UPDATE control SET halted=0',
    ],
    [
      'AUDIT_INTEGRITY',
      "DROP TRIGGER audit_immutable; UPDATE audit SET prev='broken'",
      'UPDATE audit SET prev=lower(hex(zeroblob(32)))',
    ],
  ])(
    'blocks log reads on %s and keeps writes disabled after external repair %#',
    (code, damage, repair) => {
      fixture((db, file) => {
        const before = db.integrity();
        edit(file, damage);
        expect(() => db.log()).toThrow(code);
        edit(file, repair);
        expect(db.integrity()).toEqual(before);
        expect(() => db.record('REVIEW_REQUIRED')).toThrow(code);
        expect(db.integrity()).toEqual(before);
      });
    },
  );

  it('rejects a health check when the clock checkpoint changes outside the audit chain', () => {
    fixture((db, file) => {
      db.assertHealthy();
      edit(file, 'UPDATE control SET lastTime=lastTime+1');
      expect(() => db.assertHealthy()).toThrow('ACCOUNTING_MISMATCH');
    });
  });

  it('refuses an unrecognized persisted purchase state', () => {
    fixture((db, file) => {
      db.reserve(demoTask(now), digest, 1000n, 5000n);
      edit(file, "PRAGMA ignore_check_constraints=ON; UPDATE purchases SET state='UNRECOGNIZED'");
      expect(() => db.state()).toThrow('CORRUPT_STATE');
    });
  });

  it('rejects skipped signing and rolls back a transition ignored by the database', () => {
    fixture((db, file) => {
      const task = demoTask(now);
      db.reserve(task, digest, 1000n, 5000n);
      const before = db.integrity();
      expect(() => db.signed()).toThrow('INVALID_TRANSITION');
      expect(db.integrity()).toEqual(before);
      edit(
        file,
        'CREATE TRIGGER skip_transition BEFORE UPDATE OF state ON purchases BEGIN SELECT RAISE(IGNORE); END',
      );
      expect(() => db.beginSigning(task, nonce, now + 60, 10n)).toThrow('TRANSITION_CONFLICT');
      expect(db.state()).toBe('RESERVED');
      expect(db.integrity()).toEqual(before);
      edit(file, 'DROP TRIGGER skip_transition');
      db.beginSigning(task, nonce, now + 60, 10n);
      expect(db.state()).toBe('SIGNING');
    });
  });
});

describe('settlement and failure accounting', () => {
  const now = Date.parse('2026-10-02T00:00:10Z') / 1000;
  function pending(current = { ...policy }) {
    const db = new Ledger(':memory:', current, () => now);
    const task = demoTask(now);
    db.reserve(task, digest, 1000n, 5000n);
    db.beginSigning(task, nonce, now + 60, 10n);
    db.signed();
    db.submitting(task, nonce);
    db.pendingSettlement(tx);
    return { db, task };
  }

  it('checks a recorded payment against the transaction, amount and UTC day of inclusion', () => {
    const current = { ...policy };
    const { db } = pending(current);
    try {
      const mined = now - 11;
      expect(() => db.checkSettlement(tx, mined)).toThrow('ACCOUNTING_MISMATCH');
      db.settled(tx, mined);
      const audit = db.integrity();
      expect(() => db.checkSettlement(tx, mined)).not.toThrow();
      expect(() => db.checkSettlement(nonce, mined)).toThrow('ACCOUNTING_MISMATCH');
      expect(() => db.checkSettlement(tx, mined + 1)).toThrow('ACCOUNTING_MISMATCH');
      expect(db.status()).toMatchObject({ tx, remaining: '100000', unresolved: false });
      current.price += 1n;
      expect(() => db.checkSettlement(tx, mined)).toThrow('ACCOUNTING_MISMATCH');
      expect(db.integrity()).toEqual(audit);
    } finally {
      db.close();
    }
  });

  it('keeps a pending hold intact on invalid block times and records exactly one receipt', () => {
    const { db } = pending();
    try {
      const before = db.integrity();
      for (const time of [0, -1, now + 0.5, now + 31]) {
        expect(() => db.settled(tx, time)).toThrow('INVALID_BLOCK_TIME');
        expect(db.integrity()).toEqual(before);
        expect(db.status()).toMatchObject({
          state: 'SETTLEMENT_PENDING',
          unresolved: true,
          exposure: '1000',
        });
      }
      db.settled(tx, now + 30);
      const settled = db.integrity();
      expect(() => db.settled(tx, now + 30)).toThrow('DUPLICATE_RECEIPT');
      expect(() => db.settled(nonce, now)).toThrow('DUPLICATE_RECEIPT');
      expect(db.integrity()).toEqual(settled);
      expect(db.status()).toMatchObject({
        state: 'SETTLED',
        tx,
        unresolved: false,
        exposure: '1000',
      });
      expect(db.log().at(-1)).toMatchObject({ event: 'SETTLED', verified: true, transaction: tx });
    } finally {
      db.close();
    }
  });

  it('audits an unrelated failure without cancelling another task’s unsigned reservation', () => {
    const db = new Ledger(':memory:', policy, () => now);
    const task = demoTask(now);
    const other = demoTask(now);
    try {
      expect(() => db.checkSettlement(tx, now)).toThrow('ACCOUNTING_MISMATCH');
      db.failure(other, 'TRANSPORT_FAILURE');
      expect(db.state()).toBeNull();
      db.reserve(task, digest, 1000n, 5000n);
      db.failure(other, 'TRANSPORT_FAILURE');
      expect(db.log().at(-1)).toMatchObject({ event: 'TRANSPORT_FAILURE', taskId: other.taskId });
      expect(db.status()).toMatchObject({ state: 'RESERVED', exposure: '1000' });
      db.failure(task, 'TRANSPORT_FAILURE');
      expect(db.status()).toMatchObject({
        state: 'FAILED_BEFORE_SIGNING',
        exposure: '0',
        remaining: '100000',
      });
    } finally {
      db.close();
    }
  });

  it.each([
    ['TRANSPORT_FAILURE', 'SETTLEMENT_UNKNOWN'],
    ['RPC_DISAGREEMENT', 'RECONCILIATION_REQUIRED'],
  ] as const)('preserves the sent nonce on %s and enters review only once', (code, state) => {
    const { db, task } = pending();
    try {
      db.failure(task, code);
      expect(db.status()).toMatchObject({ state, unresolved: true, exposure: '1000' });
      expect(db.authorization()).toStrictEqual({
        nonce,
        hint: tx,
        expiry: now + 60,
        startBlock: 10n,
        sent: true,
      });
      expect(db.log().at(-1)).toMatchObject({ event: code, state, taskId: task.taskId });
      db.needsReview();
      expect(db.state()).toBe('RECONCILIATION_REQUIRED');
      const audit = db.integrity();
      db.needsReview();
      expect(db.integrity()).toEqual(audit);
      db.failure(task, 'RPC_DISAGREEMENT');
      expect(db.status()).toMatchObject({
        state: 'RECONCILIATION_REQUIRED',
        unresolved: true,
        exposure: '1000',
      });
    } finally {
      db.close();
    }
  });

  it.each(['empty response', 'transport error'])(
    'retains the verified charge after delivery fails with %s',
    (fault) => {
      const { db, task } = pending();
      try {
        db.settled(tx, now);
        if (fault === 'empty response') db.deliver(null);
        else db.failure(task, 'TRANSPORT_FAILURE');
        expect(db.status()).toMatchObject({
          state: 'PAID_DELIVERY_FAILED',
          tx,
          unresolved: false,
          exposure: '1000',
        });
        expect(db.cached()).toBeNull();
        expect(() => db.start(demoTask(now))).toThrow('DUPLICATE_PURCHASE');
        expect(() => db.checkSettlement(tx, now)).not.toThrow();
      } finally {
        db.close();
      }
    },
  );
});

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
  it('preserves the release head when an old task tries to claim another unpaid request', () => {
    const now = 1700000000;
    const db = new Ledger(':memory:', policy, () => now);
    const task = demoTask(now);
    try {
      db.reserve(task, digest, 1000n, 5000n);
      db.beginSigning(task, nonce, now + 60, 10n);
      const claim = db.claimRelease(nonce, db.integrity().head);
      const proof = { used: false, number: 11n, hash: tx, timestamp: BigInt(now + 181) };
      db.releaseExpired(policy.purchaseId, nonce, digest, proof, claim, 'e'.repeat(64));
      const released = db.integrity();
      expect(() => db.claimUnpaidAttempt(task)).toThrow('ATTEMPT_RETIRED');
      expect(db.integrity()).toEqual(released);
      expect(db.start(demoTask(now))).toBeNull();
      expect(db.state()).toBe('RELEASED_UNSETTLED');
    } finally {
      db.close();
    }
  });
  it('does not start discovery on a cache miss or record unpaid reads after interruption', () => {
    const now = 1700000000;
    const db = new Ledger(':memory:', policy, () => now);
    const task = demoTask(now);
    try {
      const initial = db.integrity();
      expect(() => db.start(task, true)).toThrow('CACHE_UNAVAILABLE');
      expect(() => db.start({ ...task, deadline: now })).toThrow('TASK_EXPIRED');
      expect(db.integrity()).toEqual(initial);
      db.start(task);
      const started = db.integrity();
      expect(() => db.claimUnpaidAttempt({ ...task, deadline: now })).toThrow('TASK_EXPIRED');
      expect(db.integrity()).toEqual(started);
      db.stop();
      db.resume();
      const resumed = db.integrity();
      expect(() => db.claimUnpaidAttempt(task)).toThrow('TASK_INTERRUPTED');
      expect(db.integrity()).toEqual(resumed);
      expect(db.log()).not.toContainEqual(expect.objectContaining({ event: 'UNPAID_REQUEST' }));
    } finally {
      db.close();
    }
  });

  it('requires the approved task, original ceiling, policy digest and testnet mode on continuation', () => {
    const now = 1700000000;
    const current = { ...policy, threshold: 0n };
    const db = new Ledger(':memory:', current, () => now);
    const task = demoTask(now);
    try {
      expect(() => db.approve(digest)).toThrow('INVALID_APPROVAL');
      expect(db.reserve(task, digest, 1000n, 5000n)).toBe(false);
      const grant = db.pending();
      if (!grant) throw Error('Missing approval');
      expect(() => db.start(task)).toThrow('APPROVAL_REQUIRED');
      const original = current.digest;
      current.digest = 'c'.repeat(64);
      expect(() => db.approve(grant.binding)).toThrow('APPROVAL_MISMATCH');
      expect(db.pending()?.authorized).toBe(false);
      current.digest = original;
      db.approve(grant.binding);
      const approved = db.integrity();
      expect(() => db.start(demoTask(now))).toThrow('APPROVAL_REQUIRED');
      expect(() => db.start({ ...task, maxAtomic: '1001' })).toThrow('INTENT_CHANGED');
      current.digest = 'c'.repeat(64);
      expect(() => db.start(task)).toThrow('INTENT_CHANGED');
      current.digest = original;
      current.mode = 'dry-run';
      expect(() => db.start(task)).toThrow('APPROVAL_MODE_MISMATCH');
      current.mode = 'testnet';
      expect(db.integrity()).toEqual(approved);
      expect(db.start(task)).toBeNull();
      expect(db.pending()).toEqual({ ...grant, authorized: true });
    } finally {
      db.close();
    }
  });

  it('rejects approval at the exact deadline and records expiry on the next discovery', () => {
    let now = 1700000000;
    const db = new Ledger(':memory:', { ...policy, threshold: 0n }, () => now);
    const task = demoTask(now);
    try {
      db.reserve(task, digest, 1000n, 5000n);
      const grant = db.pending();
      if (!grant) throw Error('Missing approval');
      now = grant.expires;
      const prior = db.integrity();
      expect(db.pending()).toBeNull();
      expect(() => db.approve(grant.binding)).toThrow('APPROVAL_EXPIRED');
      expect(db.integrity()).toEqual(prior);
      db.start(demoTask(now));
      expect(db.state()).toBe('EXPIRED');
      expect(db.log().slice(-2)).toMatchObject([
        { event: 'EXPIRED', taskId: task.taskId },
        { event: 'DISCOVERY' },
      ]);
    } finally {
      db.close();
    }
  });

  it.each(['cancel', 'failure'])('blocks parallel discovery until unsigned %s', (action) => {
    const now = 1700000000;
    const db = new Ledger(':memory:', policy, () => now);
    const task = demoTask(now);
    const next = demoTask(now);
    try {
      db.reserve(task, digest, 1000n, 5000n);
      expect(() => db.start(next)).toThrow('DUPLICATE_PURCHASE');
      if (action === 'cancel') db.cancel();
      else db.failure(task, 'TRANSPORT_FAILURE');
      expect(db.start(next)).toBeNull();
      expect(db.log().at(-1)).toMatchObject({ event: 'DISCOVERY', taskId: next.taskId });
    } finally {
      db.close();
    }
  });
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
    now += 10;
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
