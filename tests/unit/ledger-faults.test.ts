import { DatabaseSync, StatementSync, type SQLOutputValue } from 'node:sqlite';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { Ledger } from '../../packages/ledger/index.js';
import { demoTask, nonce, policy, tx } from '../fixtures/data.js';

const now = 1700000000;
const task = demoTask(now);
const digest = 'b'.repeat(64);
vi.mock(import('node:fs'), async (original) => {
  const fs = await original();
  return { ...fs, existsSync: vi.fn(fs.existsSync) };
});

it('treats the SQLite memory sentinel independently of filesystem state', () => {
  vi.mocked(existsSync).mockClear();
  open();
  expect(existsSync).not.toHaveBeenCalledWith(':memory:');
});
type Row = Record<string, SQLOutputValue>;

// Replace one result at the driver boundary. All writes, transactions and audit
// verification still use the real in-memory database.
function fault(
  query: string,
  change: (row: Row) => Row | undefined,
  action: () => unknown,
  code: string | typeof ZodError | undefined,
  skip = 0,
) {
  const get = StatementSync.prototype.get;
  let injected = false;
  const spy = vi.spyOn(StatementSync.prototype, 'get').mockImplementation(function (
    this: StatementSync,
    ...args: Parameters<StatementSync['get']>
  ) {
    const row = Reflect.apply(get, this, args);
    if (!injected && row && this.sourceSQL.includes(query)) {
      if (skip-- > 0) return row;
      injected = true;
      return change(row);
    }
    return row;
  });
  try {
    if (code === undefined) expect(action()).toBeUndefined();
    else expect(action).toThrow(code);
    expect(injected).toBe(true);
  } finally {
    spy.mockRestore();
  }
}
let ledger: Ledger | undefined;
function open(approval = false) {
  ledger = new Ledger(':memory:', approval ? { ...policy, threshold: 0n } : policy, () => now);
  return ledger;
}
afterEach(() => {
  ledger?.close();
  ledger = undefined;
});

it('skips the hash lookup for a checkpoint beyond the verified head', () => {
  const db = open();
  const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare');
  try {
    expect(db.auditAt(2)).toBeUndefined();
    expect(prepare).not.toHaveBeenCalledWith('SELECT hash FROM audit WHERE seq=?');
    expect(db.auditAt(1)).toMatch(/^[0-9a-f]{64}$/);
    expect(prepare).toHaveBeenCalledWith('SELECT hash FROM audit WHERE seq=?');
  } finally {
    prepare.mockRestore();
  }
});

it('does not issue cleanup deletes when reserving a new purchase', () => {
  const db = open();
  const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare');
  try {
    expect(db.reserve(task, digest, 1000n, 2000n)).toBe(true);
    expect(prepare).not.toHaveBeenCalledWith(
      expect.stringMatching(/DELETE FROM (approvals|purchases)/i),
    );
  } finally {
    prepare.mockRestore();
  }
});

it('holds the writer lock before evaluating the clock and allows other readers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-lock-'));
  const file = join(dir, 'ledger.db');
  let other: DatabaseSync | undefined;
  let observed = false;
  const db = new Ledger(
    file,
    policy,
    () => {
      if (other && !observed) {
        observed = true;
        expect(other.prepare('SELECT halted FROM control').get()?.halted).toBe(0);
        expect(() => other?.exec('BEGIN IMMEDIATE')).toThrow(/locked/);
      }
      return now;
    },
    true,
  );
  try {
    other = new DatabaseSync(file);
    other.exec('PRAGMA busy_timeout=0');
    db.start(task);
    expect(observed).toBe(true);
    other.exec('BEGIN IMMEDIATE; ROLLBACK');
  } finally {
    other?.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('rejects a nested write without committing either event', () => {
  let reenter = false;
  const db = new Ledger(':memory:', policy, () => {
    if (reenter) {
      reenter = false;
      db.record('REVIEW_REQUIRED');
    }
    return now;
  });
  ledger = db;
  const before = db.integrity();
  reenter = true;
  expect(() => db.start(task)).toThrow('NESTED_WRITE');
  expect(db.integrity()).toEqual(before);
});

it('never returns a binary checkpoint as a verified text hash', () => {
  const db = open();
  const before = db.integrity();
  fault(
    'SELECT hash FROM audit WHERE seq=',
    () => ({ hash: Buffer.from(before.head) }),
    () => db.auditAt(before.events),
    undefined,
  );
  expect(db.auditAt(before.events)).toBe(before.head);
});

it('rejects a missing purchase when binding a grant or resuming an approved task', () => {
  const db = open(true);
  db.reserve(task, digest, 1000n, 2000n);
  const binding = db.pending()?.binding ?? '';
  const query = 'SELECT * FROM purchases WHERE id=?';
  fault(
    query,
    () => undefined,
    () => db.approve(binding),
    'APPROVAL_MISMATCH',
    1,
  );
  expect(db.pending()?.authorized).toBe(false);
  db.approve(binding);
  const before = db.integrity();
  fault(
    query,
    () => undefined,
    () => db.start(task),
    'INTENT_CHANGED',
    3,
  );
  fault(
    query,
    () => undefined,
    () => db.reserve(task, digest, 1000n, 2000n),
    'QUOTE_CHANGED',
    1,
  );
  expect(db.integrity()).toEqual(before);
  expect(db.status()).toMatchObject({ state: 'APPROVED', exposure: '0' });
});

function signing() {
  const db = open();
  db.reserve(task, digest, 1000n, 2000n);
  db.beginSigning(task, nonce, now + 60, 10n);
  return db;
}

it.each([
  ['PRAGMA integrity_check', () => undefined, 'LEDGER_CORRUPT'],
  ['SELECT * FROM control', () => undefined, 'LEDGER_BINDING'],
  ['SELECT * FROM control', (row: Row) => ({ ...row, version: 2 }), 'LEDGER_BINDING'],
] as const)('rejects incomplete integrity evidence %#', (query, change, code) => {
  const db = open();
  fault(query, change, () => db.integrity(), code);
});

it.each([
  ['discovery', 'count(*) n FROM attempts', 'RATE_LIMIT'],
  ['unpaid', 'count(*) AS n FROM audit', 'UNPAID_ATTEMPT_LIMIT'],
] as const)('blocks %s when the attempt count is missing or text', (kind, query, code) => {
  const db = open();
  const before = db.integrity();
  const run = () => (kind === 'discovery' ? db.start(task) : db.claimUnpaidAttempt(task));
  fault(query, () => ({ n: '0' }), run, code);
  fault(query, () => undefined, run, code);
  expect(db.integrity()).toEqual(before);
});

it('rejects a text clock checkpoint before recording discovery', () => {
  const db = open();
  const before = db.integrity();
  fault(
    'SELECT * FROM control',
    (row) => ({ ...row, lastTime: String(now) }),
    () => db.start(task),
    'CLOCK_ROLLBACK',
  );
  expect(db.integrity()).toEqual(before);
});

it('refuses to offer an approval without a stored task', () => {
  const db = open(true);
  db.reserve(task, digest, 1000n, 2000n);
  const query = 'SELECT * FROM purchases WHERE id=?';
  fault(
    query,
    () => undefined,
    () => db.pending(),
    'TASK_MISSING',
  );
  fault(
    query,
    (row) => ({ ...row, task: null }),
    () => db.pending(),
    'TASK_MISSING',
  );
  expect(db.pending()?.authorized).toBe(false);
});

it('rejects a binary state even when its bytes spell a valid state name', () => {
  const db = signing();
  fault(
    'SELECT * FROM purchases WHERE id=?',
    (row) => ({ ...row, state: Buffer.from('SIGNED') }),
    () => db.state(),
    'CORRUPT_STATE',
  );
  expect(db.state()).toBe('SIGNING');
});

it('rejects a non-text authorization height without disclosing a usable authorization', () => {
  const db = signing();
  fault(
    'SELECT * FROM authorizations WHERE id=?',
    (row) => ({ ...row, startBlock: 10 }),
    () => db.authorization(),
    'NO_AUTHORIZATION',
  );
  expect(db.state()).toBe('SIGNING');
});

it.each(['clock', 'rate'] as const)(
  'keeps the hold when release %s evidence is invalid',
  (which) => {
    const db = signing();
    const before = db.integrity();
    const run = () => db.claimRelease(nonce, before.head);
    if (which === 'clock')
      fault(
        'SELECT * FROM control',
        (row) => ({ ...row, lastTime: String(now) }),
        run,
        'CLOCK_ROLLBACK',
        1, // The integrity check reads the binding before the release clock check.
      );
    else fault('SELECT count(*) n FROM audit', () => undefined, run, 'RELEASE_RATE_LIMIT');
    expect(db.integrity()).toEqual(before);
    expect(db.status()).toMatchObject({ state: 'SIGNING', exposure: '1000', unresolved: true });
  },
);

it('rolls back release on missing claim evidence or a missing or mistyped reservation', () => {
  const db = signing();
  const claim = db.claimRelease(nonce, db.integrity().head);
  const proof = { used: false, number: 11n, hash: tx, timestamp: BigInt(now + 181) };
  const run = () =>
    db.releaseExpired(policy.purchaseId, nonce, digest, proof, claim, 'e'.repeat(64));
  fault('SELECT hash, prev,', () => undefined, run, 'STALE_RELEASE');
  const query = 'SELECT amount FROM reservations';
  fault(query, () => undefined, run, 'RESERVATION_LOST');
  fault(query, () => ({ amount: '1000' }), run, 'RESERVATION_LOST');
  expect(db.integrity().head).toBe(claim.head);
  expect(db.authorization().nonce).toBe(nonce);
  expect(db.status()).toMatchObject({ state: 'SIGNING', exposure: '1000', unresolved: true });
});

it('requires a numeric recorded settlement even if a string has the same value', () => {
  const db = signing();
  db.signed();
  db.submitting(task, nonce);
  db.pendingSettlement(tx);
  db.settled(tx, now);
  fault(
    'SELECT amount,tx,settledDay',
    (row) => ({ ...row, amount: '1000' }),
    () => db.checkSettlement(tx, now),
    'ACCOUNTING_MISMATCH',
  );
  expect(() => db.checkSettlement(tx, now)).not.toThrow();
});

it('rejects missing approval evidence when reading an already released attempt', () => {
  const db = signing();
  const claim = db.claimRelease(nonce, db.integrity().head);
  const proof = { used: false, number: 11n, hash: tx, timestamp: BigInt(now + 181) };
  db.releaseExpired(policy.purchaseId, nonce, digest, proof, claim, 'e'.repeat(64));
  fault(
    'AS approval FROM audit',
    () => undefined,
    () => db.releasedApproval(),
    ZodError,
  );
  expect(db.releasedApproval()).toBe('e'.repeat(64));
});
