import { Ledger } from '../dist/packages/ledger/index.js';
import { dataset } from '../dist/apps/seller/src/resources.js';
import { reconcile } from '../dist/apps/payment-service/src/reconciliation.js';
import { config } from '../dist/packages/config/index.js';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';

// Synthetic state, no signing implementation or network transport.
const now = 1700000000,
  tx = '0x' + 'cb'.repeat(32),
  nonce = '0x' + '01'.repeat(32);
const task = {
  taskId: randomUUID(),
  resourceId: 'weather-demo-v1',
  deadline: now + 180,
  maxAtomic: '1000',
};
const policy = config({
  ...parseEnv(readFileSync('.env.example', 'utf8')),
  EXECUTION_MODE: 'testnet',
  BUYER_PUBLIC_ADDRESS: '0x' + '11'.repeat(20),
  SELLER_PAY_TO_ADDRESS: '0x' + '22'.repeat(20),
  APPROVAL_ABOVE_ATOMIC: '0',
});
const phases = [
  'BEFORE_RELEASE_CHECK',
  'BEFORE_RELEASE_WRITE',
  'DURING_RELEASE_WRITE',
  'AFTER_RELEASE_WRITE',
  'CREATED',
  'CHALLENGE_VALIDATED',
  'APPROVAL_PENDING',
  'APPROVED',
  'EXPIRED',
  'CANCELLED',
  'RESERVED',
  'FAILED_BEFORE_SIGNING',
  'SIGNING',
  'SIGNED',
  'SUBMITTING',
  'SETTLEMENT_PENDING',
  'SETTLEMENT_UNKNOWN',
  'RECONCILIATION_REQUIRED',
  'SETTLED',
  'DELIVERY_VALIDATED',
  'COMPLETED',
  'PAID_DELIVERY_FAILED',
];
const [phase, file] = process.argv.slice(2);
if (phase) {
  assert(
    phases.includes(phase) &&
      file === join(tmpdir(), '402x-chaos-' + process.env.CHAOS_ID, 'ledger.sqlite'),
  );
  let time = now;
  const db = new Ledger(file, policy, () => time, true);
  const crash = () => process.kill(process.pid, 'SIGKILL');
  // Interrupt transient states inside their transaction. The others die immediately after commit.
  const transition = db.transition.bind(db);
  db.transition = (s, ...args) => {
    if (phase === 'CREATED' && s === 'CHALLENGE_VALIDATED') crash();
    transition(s, ...args);
    if (s === phase && ['CHALLENGE_VALIDATED', 'DELIVERY_VALIDATED'].includes(s)) crash();
  };
  const exec = db.db.exec.bind(db.db);
  db.db.exec = (sql) => {
    if (phase === 'DURING_RELEASE_WRITE' && sql === 'COMMIT' && db.state() === 'RELEASED_UNSETTLED')
      crash();
    const result = exec(sql);
    if (sql === 'COMMIT' && db.state() === phase) crash();
    return result;
  };
  const reserve = () => db.reserve(task, 'f'.repeat(64), 1000n, 2000n);
  reserve();
  if (phase === 'EXPIRED') {
    time += 91;
    db.start(task);
  }
  db.approve(db.pending().binding);
  reserve();
  if (phase === 'CANCELLED') db.cancel();
  if (phase === 'FAILED_BEFORE_SIGNING') db.failure(task, 'WALLET_DISABLED');
  db.beginSigning(task, nonce, now + 60, 1n);
  if (phase.includes('RELEASE_')) {
    if (phase === 'BEFORE_RELEASE_CHECK') crash();
    const claim = db.claimRelease(nonce, db.integrity().head);
    const proof = { used: false, number: 22n, hash: tx, timestamp: BigInt(now + 181) };
    if (phase === 'BEFORE_RELEASE_WRITE') crash();
    db.releaseExpired(policy.purchaseId, nonce, 'd'.repeat(64), proof, claim, 'c'.repeat(64));
    crash();
  }
  db.signed();
  db.submitting(task, nonce);
  if (phase === 'SETTLEMENT_UNKNOWN' || phase === 'RECONCILIATION_REQUIRED') {
    db.failure(task, 'TRANSPORT_FAILURE');
    db.needsReview();
  }
  db.pendingSettlement(tx);
  db.settled(tx, now);
  db.deliver(phase === 'PAID_DELIVERY_FAILED' ? null : dataset);
  throw Error('KILL_POINT_MISSED');
} else {
  for (const point of phases) {
    const dir = mkdtempSync(join(tmpdir(), '402x-chaos-')),
      name = join(dir, 'ledger.sqlite');
    try {
      const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), point, name], {
        env: { ...process.env, CHAOS_ID: dir.slice(join(tmpdir(), '402x-chaos-').length) },
        timeout: 30000,
        windowsHide: true,
        encoding: 'utf8',
      });
      assert(
        !result.error &&
          result.stderr.length === 0 &&
          (result.signal === 'SIGKILL' || (process.platform === 'win32' && result.status === 1)),
        point + ' did not terminate by hard kill',
      );
      const db = new Ledger(name, policy, () => now + 100);
      try {
        const expected =
          point === 'AFTER_RELEASE_WRITE'
            ? 'RELEASED_UNSETTLED'
            : point.includes('RELEASE_')
              ? 'SIGNING'
              : ['CREATED', 'CHALLENGE_VALIDATED'].includes(point)
                ? null
                : point === 'DELIVERY_VALIDATED'
                  ? 'SETTLED'
                  : point;
        assert.equal(db.state(), expected);
        const count = (event) => db.log().filter((row) => row.event === event).length;
        if (point.includes('RELEASE_'))
          assert.equal(count('RELEASED_UNSETTLED'), point === 'AFTER_RELEASE_WRITE' ? 1 : 0);
        assert(count('SIGNED') <= 1 && count('SUBMITTING') <= 1);
        const before = db.integrity();
        if (db.status().unresolved) {
          assert.throws(() => db.start({ ...task, taskId: randomUUID() }));
          assert.equal(db.status().exposure, '1000');
          if (point === 'RESERVED') db.cancel();
          else if (point === 'SETTLEMENT_PENDING') {
            const state = await reconcile(db, {
              confirm: async (hash) => {
                assert.equal(hash, tx);
                return now;
              },
            });
            assert.equal(state.state, 'PAID_DELIVERY_FAILED');
          } else {
            await assert.rejects(reconcile(db, { find: async () => null }), /NO_SETTLEMENT_PROOF/);
            assert(db.status().unresolved);
          }
        } else if (expected === 'SETTLED') {
          await reconcile(db, {});
          assert.equal(db.state(), 'PAID_DELIVERY_FAILED');
        } else if (expected === 'COMPLETED') assert.deepEqual(db.start(task), dataset);
        else if (expected === 'PAID_DELIVERY_FAILED') assert.throws(() => db.start(task));
        else assert.equal(db.status().exposure, '0');
        assert(
          db.integrity().events >= before.events &&
            count('SIGNED') <= 1 &&
            count('SUBMITTING') <= 1,
        );
        console.log(point, 'PASS');
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
