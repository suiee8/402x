import { expect, it, vi } from 'vitest';
import { purchase, type Context } from '../../apps/payment-service/src/service.js';
import { inspectRepeat, reconcile } from '../../apps/payment-service/src/reconciliation.js';
import { sellerApp } from '../../apps/seller/src/routes.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { localTLS } from '../fixtures/local.js';
import {
  demoTask,
  policy,
  fakeContext,
  plan,
  simulatedFacilitator,
  env,
} from '../fixtures/data.js';
import { config } from '../../packages/config/index.js';
import { runOperator } from '../../scripts/operator.js';
import { readFileSync } from 'node:fs';

const p = { ...policy, liveOptIn: true };
function setup(scenario: NonNullable<Context['scenario']>, rules = p) {
  return { ...fakeContext(rules), scenario, verifyPolicy: vi.fn() };
}
it.each(['3', '4', '5', '6', '7', '8', '9', '10'])(
  'blocks case %s in the default operator environment',
  async (id) => {
    const file = readFileSync('.env.example', 'utf8')
      .replace(/^BUYER_PUBLIC_ADDRESS=.*$/m, 'BUYER_PUBLIC_ADDRESS=' + p.buyer)
      .replace(/^SELLER_PAY_TO_ADDRESS=.*$/m, 'SELLER_PAY_TO_ADDRESS=' + p.recipient);
    await expect(runOperator(['scenario', id], file, {})).rejects.toThrow('LIVE_TEST_DISABLED');
  },
);
it('requires approval for case 3, rejects replay read-only and continues the original request', async () => {
  const ctx = setup(
    'case-3',
    config({ ...env, APPROVAL_ABOVE_ATOMIC: '999', ENABLE_LIVE_TESTNET_TESTS: 'true' }),
  );
  const task = demoTask(),
    db = ctx.ledger;
  try {
    await expect(purchase(ctx, task, plan)).resolves.toMatchObject({
      outcome: 'APPROVAL_REQUIRED',
    });
    const grant = db.pending();
    if (!grant) throw Error('approval missing');
    expect(() => db.replayCheck(grant.binding)).toThrow('APPROVAL_REQUIRED');
    db.approve(grant.binding);
    const before = db.integrity();
    expect(db.replayCheck(grant.binding)).toEqual({ outcome: 'REPLAY_REJECTED', audit: before });
    expect(() => db.approve(grant.binding)).toThrow('INVALID_APPROVAL');
    expect(db.integrity()).toEqual(before);
    await expect(purchase({ ...ctx, scenario: 'case-10' }, task, plan)).rejects.toThrow(
      'SCENARIO_CHANGED',
    );
    expect(ctx.counts.reads).toBe(1);
    await expect(purchase(ctx, task, plan)).resolves.toMatchObject({ outcome: 'CONFIRMED' });
    expect(ctx.counts).toEqual({ sign: 1, submit: 1, reads: 2, settles: 1 });
  } finally {
    db.close();
  }
});
it.each([
  ['case-3', 'EXPECTED_APPROVAL'],
  ['case-5', 'HALTED_BEFORE_SIGNING'],
  ['case-6', 'OUTAGE_FIXTURE_MISMATCH'],
  ['case-8', 'EXPECTED_LOW_BALANCE'],
] as const)('stops %s before wallet access', async (scenario, error) => {
  const ctx = setup(scenario),
    load = vi.spyOn(ctx, 'wallet');
  try {
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow(error);
    expect(load).not.toHaveBeenCalled();
    expect(ctx.ledger.status()).toMatchObject({
      halted: scenario === 'case-5',
      exposure: '0',
      unresolved: false,
    });
  } finally {
    ctx.ledger.close();
  }
});
it('rejects actual low balance without signing', async () => {
  const ctx = setup('case-8');
  ctx.chain.preflight = async () => ({ height: 5n, balance: 999n });
  try {
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('INSUFFICIENT_BALANCE');
    expect(ctx.counts.sign).toBe(0);
  } finally {
    ctx.ledger.close();
  }
});
it('limits a simulated facilitator outage to the selected seller', async () => {
  const ctx = setup('case-6'),
    calls: string[] = [],
    journal = new SellerJournal(':memory:');
  const server = await localTLS(await sellerApp(p, simulatedFacilitator(calls), journal, true));
  try {
    ctx.net = server.send;
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow();
    expect(ctx.ledger.status()).toMatchObject({ state: 'SETTLEMENT_UNKNOWN', exposure: '1000' });
    expect(calls).toEqual(['supported']);
    expect(ctx.counts.sign).toBe(1);
  } finally {
    server.close();
    journal.close();
    ctx.ledger.close();
  }
});
it.each(['case-7', 'case-9'] as const)(
  'keeps %s pending until explicit reconciliation',
  async (scenario) => {
    const ctx = setup(scenario),
      db = ctx.ledger;
    try {
      const result = purchase(ctx, demoTask(), plan);
      if (scenario === 'case-7')
        await expect(result).resolves.toMatchObject({ outcome: 'RESTART_PENDING' });
      else await expect(result).rejects.toThrow('DELIVERY_WITHHELD');
      expect(db.status()).toMatchObject({
        state: scenario === 'case-7' ? 'SETTLEMENT_PENDING' : 'SETTLEMENT_UNKNOWN',
        unresolved: true,
      });
      const before = db.integrity();
      expect(await inspectRepeat(db, ctx.chain)).toMatchObject({ confirmed: true });
      expect(db.integrity()).toEqual(before);
      expect(await reconcile(db, ctx.chain)).toMatchObject({
        state: 'PAID_DELIVERY_FAILED',
        exposure: '1000',
        unresolved: false,
      });
      expect(ctx.counts).toMatchObject({ sign: 1, submit: 1 });
    } finally {
      db.close();
    }
  },
);
it('halts case 10 without sending or exposing the signed payment', async () => {
  const ctx = setup('case-10');
  try {
    const out = await purchase(ctx, demoTask(), plan);
    expect(out).toEqual({ outcome: 'SIGNED_AND_HALTED', status: ctx.ledger.status() });
    expect(out.status).toMatchObject({ halted: true, state: 'SIGNED', exposure: '1000' });
    expect(ctx.ledger.authorization().sent).toBe(false);
    expect(ctx.counts).toMatchObject({ sign: 1, submit: 0 });
  } finally {
    ctx.ledger.close();
  }
});
