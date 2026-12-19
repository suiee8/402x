import { it, expect, vi } from 'vitest';
import type { RequestHandler } from 'express';
import { sellerApp } from '../../apps/seller/src/routes.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { policy, simulatedFacilitator } from '../fixtures/data.js';
import { localTLS } from '../fixtures/local.js';

const middleware = vi.hoisted(() => vi.fn<RequestHandler>());
vi.mock('@x402/express', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@x402/express')>()),
  paymentMiddleware: () => middleware,
}));

it('denies unsigned middleware fallthrough and sanitizes errors before and after headers', async () => {
  const journal = new SellerJournal(':memory:');
  const app = await sellerApp(policy, simulatedFacilitator([]), journal);
  const server = await localTLS(app);
  middleware
    .mockImplementationOnce((_req, _res, next) => next())
    .mockImplementationOnce((_req, _res, next) => next(new Error('canary')))
    .mockImplementationOnce((_req, res, next) => {
      res.setHeader('Content-Type', 'application/json');
      res.write('{');
      next(new Error('canary'));
    });
  try {
    expect(await server.send('paid')).toMatchObject({
      status: 403,
      body: '{"error":"payment_missing"}',
    });
    expect(await server.send('paid')).toMatchObject({
      status: 503,
      body: '{"error":"service_unavailable"}',
    });
    await expect(server.send('paid')).rejects.toThrow();
  } finally {
    server.close();
    journal.close();
  }
});
