import { it, expect, vi } from 'vitest';
import { fakeContext, policy, demoTask, plan, simulatedFacilitator, tx } from '../fixtures/data.js';
import { localTLS } from '../fixtures/local.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { sellerApp } from '../../apps/seller/src/routes.js';
import { dataset } from '../../apps/seller/src/resources.js';
import { validateChallenge } from '../../apps/payment-service/src/challenge.js';

it.each([0n, 999n])(
  'refuses a balance of %s before reserving or loading the wallet',
  async (balance) => {
    const ctx = fakeContext();
    const wallet = vi.spyOn(ctx, 'wallet');
    ctx.chain.preflight = async () => ({ balance, height: 10n });
    try {
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('INSUFFICIENT_BALANCE');
      expect(wallet).not.toHaveBeenCalled();
      expect(ctx.counts).toEqual({ sign: 0, submit: 0, reads: 1, settles: 0 });
      expect(ctx.ledger.status()).toMatchObject({
        state: null,
        tx: null,
        approval: null,
        exposure: '0',
        unresolved: false,
      });
      expect(ctx.ledger.alerts()[0]?.event).toBe('INSUFFICIENT_BALANCE');
    } finally {
      ctx.ledger.close();
    }
  },
);

it('limits the whole seller before signed admission and reopens only the expired slots', async () => {
  const ctx = fakeContext();
  const journal = new SellerJournal(':memory:');
  const admit = vi.spyOn(journal, 'admit');
  const calls: string[] = [];
  const server = await localTLS(await sellerApp(policy, simulatedFacilitator(calls), journal));
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  try {
    expect((await server.send('health')).status).toBe(200);
    clock.mockReturnValue(2000);
    for (let i = 0; i < 37; i++) expect((await server.send('health')).status).toBe(200);
    const statuses: number[] = [];
    ctx.net = async (route, options) => {
      const reply = await server.send(route, options);
      statuses.push(reply.status);
      return reply;
    };
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('SETTLEMENT_UNCONFIRMED');
    expect(statuses).toEqual([200, 402, 429]);
    expect(admit).not.toHaveBeenCalled();
    expect(calls).toEqual(['supported']);
    expect(ctx.ledger.status()).toMatchObject({ unresolved: true, exposure: '1000' });
    clock.mockReturnValue(60999);
    expect((await server.send('catalog')).status).toBe(429);
    clock.mockReturnValue(61000);
    expect((await server.send('catalog')).status).toBe(200);
    expect((await server.send('health')).status).toBe(429);
  } finally {
    clock.mockRestore();
    admit.mockRestore();
    server.close();
    journal.close();
    ctx.ledger.close();
  }
});

it('executes one signed purchase using official x402 v2 and caches immutable data', async () => {
  const ctx = fakeContext();
  try {
    const r = await purchase(ctx, demoTask(), plan);
    expect(r.outcome).toBe('CONFIRMED');
    expect(ctx.ledger.cached()).toEqual(dataset);
    expect((await purchase(ctx, demoTask(), plan)).outcome).toBe('CACHE_HIT');
    expect(ctx.counts).toEqual({ sign: 1, submit: 1, reads: 1, settles: 1 });
    expect(ctx.ledger.status()).toMatchObject({ tx, remaining: '99000', unresolved: false });
  } finally {
    ctx.ledger.close();
  }
});

it('drives actual HTTPS and Express middleware with a deterministic facilitator, rejects replay', async () => {
  const ctx = fakeContext();
  const journal = new SellerJournal(':memory:');
  const calls: string[] = [];
  const app = await sellerApp(policy, simulatedFacilitator(calls), journal);
  const server = await localTLS(app);
  try {
    const challenge = await server.send('paid');
    expect(challenge.status).toBe(402);
    validateChallenge(challenge, policy, ctx.clock());
    let proof = '';
    ctx.net = async (route, options) => {
      if (options?.authorization) proof = options.authorization;
      return server.send(route, options);
    };
    const res = await purchase(ctx, demoTask(), plan);
    expect(res.outcome).toBe('CONFIRMED');
    expect(ctx.ledger.cached()).toEqual(dataset);
    expect((await server.send('paid', { authorization: proof })).status).toBe(400);
    expect(calls).toEqual(['supported', 'verify', 'settle']);
  } finally {
    server.close();
    journal.close();
    ctx.ledger.close();
  }
});
