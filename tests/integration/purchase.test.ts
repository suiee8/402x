import { it, expect } from 'vitest';
import { fakeContext, policy, demoTask, plan, buyer, result, tx } from '../fixtures/data.js';
import { localTLS } from '../fixtures/local.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { sellerApp } from '../../apps/seller/src/routes.js';
import { NETWORK } from '../../packages/config/index.js';
import { dataset } from '../../apps/seller/src/resources.js';
import { validateChallenge } from '../../apps/payment-service/src/challenge.js';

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
  const app = await sellerApp(
    policy,
    async (where) => {
      calls.push(where);
      const body =
        where === 'supported'
          ? { kinds: [{ network: NETWORK, scheme: 'exact', x402Version: 2 }] }
          : where === 'verify'
            ? { isValid: true, payer: buyer.address }
            : result();
      return { status: 200, body: JSON.stringify(body), headers: {} };
    },
    journal,
  );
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
