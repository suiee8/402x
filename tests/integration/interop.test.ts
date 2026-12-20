import { it, expect, vi } from 'vitest';
import express from 'express';
import { x402HTTPClient } from '@x402/fetch';
import { x402Client } from '@x402/core/client';
import { ExactEvmScheme as Buyer } from '@x402/evm/exact/client';
import { ExactEvmScheme as Seller } from '@x402/evm/exact/server';
import { x402ResourceServer, paymentMiddleware } from '@x402/express';
import { paymentIdentifierResourceServerExtension } from '@x402/extensions/payment-identifier';
import { sellerApp } from '../../apps/seller/src/routes.js';
import { SellerJournal, RestrictedFacilitator } from '../../apps/seller/src/facilitator.js';
import { dataset, listing } from '../../apps/seller/src/resources.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { BaseReader } from '../../apps/payment-service/src/settlement.js';
import {
  checkPaidHeader,
  declared,
  DESCRIPTION,
  paidExtensions,
} from '../../apps/payment-service/src/challenge.js';
import { ENDPOINT, MIME, PATH, paymentHeader } from '../../packages/shared/index.js';
import { NETWORK, TOKEN, CHAIN, MODEL } from '../../packages/config/index.js';
import { warmModel } from '../../apps/planner/src/ollama.js';
import { localTLS } from '../fixtures/local.js';
import {
  policy,
  fakeContext,
  buyer,
  plan,
  demoTask,
  tx,
  nonce,
  simulatedFacilitator,
} from '../fixtures/data.js';

it('official exact SDK client completes a local HTTPS round trip with the project seller', async () => {
  const journal = new SellerJournal(':memory:'),
    calls: string[] = [];
  const server = await localTLS(await sellerApp(policy, simulatedFacilitator(calls), journal));
  try {
    const client = new x402HTTPClient(new x402Client().register(NETWORK, new Buyer(buyer)));
    const offer = await server.send('paid');
    expect(offer.status).toBe(402);
    const required = client.getPaymentRequiredResponse(
      paymentHeader('PAYMENT-REQUIRED', offer.headers['payment-required'] ?? ''),
    );
    const payload = await client.createPaymentPayload(required);
    payload.extensions = paidExtensions(policy);
    const authorization = client.encodePaymentSignatureHeader(payload)['PAYMENT-SIGNATURE'];
    if (!authorization) throw Error('SDK header missing');
    const paid = await server.send('paid', { authorization });
    expect(paid.status).toBe(200);
    expect(JSON.parse(paid.body)).toEqual(dataset);
    expect(calls).toEqual(['supported', 'verify', 'settle']);
  } finally {
    server.close();
    journal.close();
  }
});
it('project buyer consumes the official Express middleware without the project seller routes', async () => {
  const ctx = fakeContext(),
    calls: string[] = [],
    journal = new SellerJournal(':memory:');
  const sdk = new x402ResourceServer(
    new RestrictedFacilitator(simulatedFacilitator(calls), policy, journal),
  )
    .register(NETWORK, new Seller())
    .registerExtension(paymentIdentifierResourceServerExtension);
  await sdk.initialize();
  const app = express();
  // RestrictedFacilitator requires a durable admission before the SDK calls verify.
  app.use((req, _res, next) => {
    const value = req.headers['payment-signature'];
    if (typeof value === 'string')
      journal.admit(
        checkPaidHeader(value, policy, Math.floor(Date.now() / 1000)).auth.nonce,
        policy,
      );
    next();
  });
  app.get('/catalog', (_req, res) => {
    res.json(listing);
  });
  app.use(
    paymentMiddleware(
      {
        ['GET ' + PATH]: {
          resource: ENDPOINT,
          description: DESCRIPTION,
          mimeType: MIME,
          extensions: declared(),
          accepts: [
            {
              network: NETWORK,
              scheme: 'exact',
              payTo: policy.recipient,
              maxTimeoutSeconds: 60,
              price: { amount: '1000', asset: TOKEN, extra: { name: 'USDC', version: '2' } },
            },
          ],
        },
      },
      sdk,
      undefined,
      undefined,
      false,
    ),
  );
  app.get(PATH, (_req, res) => {
    res.json(dataset);
  });
  const server = await localTLS(app);
  try {
    const requests: string[] = [];
    ctx.net = async (route, opts) => {
      requests.push(opts?.authorization ? 'signed' : route);
      return server.send(route, opts);
    };
    await expect(purchase(ctx, demoTask(), plan)).resolves.toMatchObject({ outcome: 'CONFIRMED' });
    expect(requests).toEqual(['catalog', 'paid', 'signed']);
    expect(calls).toEqual(['supported', 'verify', 'settle']);
  } finally {
    ctx.ledger.close();
    server.close();
    journal.close();
  }
});
it.each(['wrong chain', 'stale head'])('halts RPC evidence lookup on %s', async (fault) => {
  const observed: string[] = [];
  const chain = new BaseReader(
    async (_route, opts) => {
      const { method, id } = opts?.payload as { method: string; id: number };
      observed.push(method);
      const result =
        method === 'eth_chainId'
          ? '0x' + (fault === 'wrong chain' ? 8453 : CHAIN).toString(16)
          : { number: '0x25', timestamp: '0x1', hash: tx };
      return { status: 200, headers: {}, body: JSON.stringify({ jsonrpc: '2.0', id, result }) };
    },
    policy,
    () => 1000,
  );
  await expect(chain.find(nonce, 10n)).rejects.toThrow(
    fault === 'wrong chain' ? 'WRONG_CHAIN' : 'STALE_CHAIN',
  );
  expect(observed).toEqual(
    fault === 'wrong chain' ? ['eth_chainId'] : ['eth_chainId', 'eth_getBlockByNumber'],
  );
});
it('aborts a hung model inventory request without any tool or follow-up', async () => {
  const abort = new AbortController();
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(abort.signal);
  const hang = vi.fn<typeof fetch>(
    (_req, opts) =>
      new Promise((_resolve, reject) =>
        opts?.signal?.addEventListener('abort', () => reject(Error('MODEL_TIMEOUT'))),
      ),
  );
  try {
    vi.stubEnv('OLLAMA_MODEL', MODEL);
    vi.stubGlobal('fetch', hang);
    const load = warmModel();
    abort.abort();
    await expect(load).rejects.toThrow('MODEL_TIMEOUT');
    expect(timeout).toHaveBeenCalledWith(10000);
    expect(hang).toHaveBeenCalledOnce();
  } finally {
    timeout.mockRestore();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
