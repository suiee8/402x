import { it, expect } from 'vitest';
import { sellerApp } from '../../apps/seller/src/routes.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { localTLS } from '../fixtures/local.js';
import {
  demoTask,
  fakeContext,
  plan,
  policy,
  simulatedFacilitator,
  result,
  tx,
} from '../fixtures/data.js';
import { dataset } from '../../apps/seller/src/resources.js';

it.each([
  'pending',
  'zero hash',
  'wrong amount',
  'wrong payer',
  'wrong network',
  'timeout',
  'invalid proof',
  'optional fields',
  'conflicting verification',
  'conflicting settlement',
  'unapproved extension',
])('handles facilitator response %s without duplicate broadcast', async (fault) => {
  const journal = new SellerJournal(':memory:');
  const ctx = fakeContext(),
    calls: string[] = [];
  const original = simulatedFacilitator(calls);
  const app = await sellerApp(
    policy,
    async (route, options) => {
      const r = await original(route, options);
      if (fault === 'invalid proof' && route === 'verify')
        return { ...r, body: '{"isValid":false}' };
      if (fault === 'conflicting verification' && route === 'verify')
        return { ...r, body: '{"isValid":true,"invalidMessage":"denied"}' };
      if (route !== 'settle') return r;
      if (fault === 'timeout') throw new Error('untrusted failure');
      const reply = result();
      switch (fault) {
        case 'conflicting settlement':
          return { ...r, body: JSON.stringify({ ...reply, errorMessage: 'failed' }) };
        case 'unapproved extension':
          return { ...r, body: JSON.stringify({ ...reply, extensions: { unexpected: true } }) };
        case 'zero hash':
          reply.transaction = ('0x' + '0'.repeat(64)) as typeof tx;
          break;
        case 'pending':
          return {
            ...r,
            body: JSON.stringify({
              success: false,
              network: policy.network,
              transaction: tx,
              errorReason: 'settlement_pending',
            }),
          };
        case 'wrong amount':
          reply.amount = '999';
          break;
        case 'wrong network':
          return { ...r, body: JSON.stringify({ ...reply, network: 'eip155:8453' }) };
        case 'wrong payer':
          reply.payer = policy.recipient;
          break;
        case 'optional fields':
          return {
            ...r,
            body: JSON.stringify({ success: true, network: policy.network, transaction: tx }),
          };
      }
      return { ...r, body: JSON.stringify(reply) };
    },
    journal,
  );
  const server = await localTLS(app);
  let delivered = false;
  try {
    ctx.net = async (route, options) => {
      if (options?.authorization) ctx.counts.submit++;
      const response = await server.send(route, options);
      if (response.body.includes(dataset.conditions)) delivered = true;
      return response;
    };
    const bought = purchase(ctx, demoTask(), plan);
    if (fault === 'optional fields') {
      await expect(bought).resolves.toMatchObject({ outcome: 'CONFIRMED' });
      expect(delivered).toBe(true);
    } else {
      await expect(bought).rejects.toThrow();
      expect(delivered).toBe(false);
      expect(ctx.ledger.status()).toMatchObject({ unresolved: true, exposure: '1000' });
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('DUPLICATE_PURCHASE');
    }
    expect(ctx.counts).toMatchObject({ sign: 1, submit: 1 });
    expect(calls).toEqual(
      fault === 'invalid proof' || fault === 'conflicting verification'
        ? ['supported', 'verify']
        : ['supported', 'verify', 'settle'],
    );
  } finally {
    server.close();
    journal.close();
    ctx.ledger.close();
  }
});
