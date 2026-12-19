import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { reconcile } from '../../apps/payment-service/src/reconciliation.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { Ledger } from '../../packages/ledger/index.js';
import { nowSec } from '../../packages/shared/index.js';
import { demoTask, fakeContext, nonce, plan, policy, tx } from '../fixtures/data.js';

it.each(['SIGNING', 'SIGNED', 'SUBMITTING', 'SETTLEMENT_PENDING', 'SETTLED'])(
  'reopens after %s without issuing a second authorization',
  async (phase) => {
    const dir = mkdtempSync(join(tmpdir(), 'x402-restart-'));
    const file = join(dir, 'ledger.sqlite');
    const ctx = fakeContext(policy, nowSec, file);
    const task = demoTask();
    try {
      const db = ctx.ledger;
      db.reserve(task, 'b'.repeat(64), 1000n, 2000n);
      db.beginSigning(task, nonce, nowSec() + 60, 10n);
      if (phase !== 'SIGNING') db.signed();
      if (['SUBMITTING', 'SETTLEMENT_PENDING', 'SETTLED'].includes(phase))
        db.submitting(task, nonce);
      if (['SETTLEMENT_PENDING', 'SETTLED'].includes(phase)) db.pendingSettlement(tx);
      if (phase === 'SETTLED') db.settled(tx, nowSec());
      db.close();

      ctx.ledger = new Ledger(file, policy);
      expect(ctx.ledger.state()).toBe(phase);
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('DUPLICATE_PURCHASE');
      ctx.chain.find = async () => null;
      if (['SIGNING', 'SIGNED', 'SUBMITTING'].includes(phase)) {
        await expect(reconcile(ctx.ledger, ctx.chain)).rejects.toThrow('NO_SETTLEMENT_PROOF');
        expect(ctx.ledger.status()).toMatchObject({ unresolved: true, exposure: '1000' });
        expect(() => ctx.ledger.cancel()).toThrow('CANNOT_CANCEL');
        if (phase !== 'SUBMITTING') return;
        ctx.chain.find = async () => tx;
      }
      await expect(reconcile(ctx.ledger, ctx.chain)).resolves.toMatchObject({
        state: 'PAID_DELIVERY_FAILED',
        tx,
        unresolved: false,
        exposure: '1000',
      });
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('DUPLICATE_PURCHASE');
      expect(ctx.counts.settles).toBe(phase === 'SETTLED' ? 0 : 1);
    } finally {
      ctx.ledger.close();
      rmSync(dir, { recursive: true, force: true });
    }
    expect(ctx.counts).toMatchObject({ sign: 0, submit: 0 });
  },
);
