import { expect, it } from 'vitest';
import { dispatch } from '../../apps/payment-service/src/main.js';
import { Ledger } from '../../packages/ledger/index.js';
import { demoTask, policy, nonce, tx } from '../fixtures/data.js';
import { nowSec } from '../../packages/shared/index.js';
import { reconcile } from '../../apps/payment-service/src/reconciliation.js';
import { fakeContext } from '../fixtures/data.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
it('shows a consistent read-only dashboard with all operator alert classes', async () => {
  const root = mkdtempSync(join(tmpdir(), '402x-read-')),
    file = join(root, 'ledger.sqlite');
  try {
    const db = new Ledger(file, policy, nowSec, true);
    const codes = [
      'RATE_LIMIT',
      'DUPLICATE_PURCHASE',
      'PRICE_MISMATCH',
      'TOKEN_MISMATCH',
      'RECIPIENT_MISMATCH',
      'WRONG_CHAIN',
      'INSUFFICIENT_BALANCE',
      'DAILY_CAP',
      'CLOCK_ROLLBACK',
      'TRANSPORT_FAILURE',
      'APPROVAL_EXPIRED',
    ];
    for (const code of codes) db.record(code);
    db.stop();
    const proof = db.integrity();
    db.close();
    const view = new Ledger(file, policy, nowSec, false, true);
    try {
      const data = await dispatch('dashboard', view, policy);
      expect(data).toMatchObject({
        audit: proof,
        policy: policy.digest,
        state: null,
        halted: true,
        remaining: '100000',
        exposure: '0',
        unresolved: false,
      });
      expect(view.alerts().map((e) => e.event)).toEqual(['EMERGENCY_STOP', ...codes.reverse()]);
      expect(() => view.resume()).toThrow('LEDGER_READ_ONLY');
      expect(view.integrity()).toEqual(proof);
    } finally {
      view.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
it('drill one contains a suspected key exposure before signing', async () => {
  const c = fakeContext(),
    t = demoTask();
  try {
    c.ledger.reserve(t, 'a'.repeat(64), 1000n, 2000n);
    await dispatch('stop', c.ledger, policy);
    expect(c.ledger.status()).toMatchObject({ state: 'CANCELLED', halted: true, exposure: '0' });
    expect(() => c.ledger.beginSigning(t, nonce, nowSec() + 60, 1n)).toThrow('HALTED');
    expect(c.counts.sign).toBe(0);
    c.ledger.integrity();
  } finally {
    c.ledger.close();
  }
});
it('drill two retains exposure until proof of a lost response and never resubmits', async () => {
  const c = fakeContext(),
    db = c.ledger,
    t = demoTask();
  try {
    db.reserve(t, 'a'.repeat(64), 1000n, 5000n);
    db.beginSigning(t, nonce, nowSec() + 60, 1n);
    db.signed();
    db.submitting(t, nonce);
    db.failure(t, 'TRANSPORT_FAILURE');
    await dispatch('stop', db, policy);
    c.chain.find = async () => null;
    await expect(reconcile(db, c.chain)).rejects.toThrow('NO_SETTLEMENT_PROOF');
    expect(() => db.resume()).toThrow('RECONCILIATION_REQUIRED');
    expect(db.status().exposure).toBe('1000');
    c.chain.find = async () => tx;
    await expect(reconcile(db, c.chain)).resolves.toMatchObject({
      state: 'PAID_DELIVERY_FAILED',
      halted: true,
      tx,
      unresolved: false,
    });
    expect(db.log().filter((e) => (e as { event: string }).event === 'SUBMITTING')).toHaveLength(1);
    db.integrity();
  } finally {
    db.close();
  }
});
