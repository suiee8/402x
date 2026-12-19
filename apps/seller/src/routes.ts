import express, { type ErrorRequestHandler } from 'express';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { paymentIdentifierResourceServerExtension } from '@x402/extensions/payment-identifier';
import { checkPaidHeader, declared, DESCRIPTION } from '../../payment-service/src/challenge.js';
import { verifyAuthorization } from '../../payment-service/src/signer.js';
import { headersOf, type Transport } from '../../../packages/network/index.js';
import { NETWORK, TOKEN, type Policy } from '../../../packages/config/index.js';
import { check, ENDPOINT, MIME, nowSec, PATH } from '../../../packages/shared/index.js';
import { RestrictedFacilitator, SellerJournal } from './facilitator.js';
import { dataset, listing } from './resources.js';

export async function sellerApp(p: Policy, net: Transport, journal: SellerJournal) {
  const server = new x402ResourceServer(new RestrictedFacilitator(net, p, journal))
    .register(NETWORK, new ExactEvmScheme())
    .registerExtension(paymentIdentifierResourceServerExtension);
  await server.initialize();
  const guard = paymentMiddleware(
    {
      ['GET ' + PATH]: {
        accepts: [
          {
            network: NETWORK,
            scheme: 'exact',
            payTo: p.recipient,
            maxTimeoutSeconds: 60,
            price: {
              amount: p.price.toString(),
              asset: TOKEN,
              extra: { name: 'USDC', version: '2' },
            },
          },
        ],
        resource: ENDPOINT,
        description: DESCRIPTION,
        mimeType: MIME,
        extensions: declared(),
      },
    },
    server,
    undefined,
    undefined,
    false,
  );
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.set('trust proxy', false);
  app.enable('case sensitive routing');
  app.enable('strict routing');
  const recent: number[] = [];
  app.use(async (req, res, next) => {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    try {
      const now = nowSec();
      while (recent.length && Number(recent[0]) <= now - 60) recent.shift();
      check(recent.length < 40, 'SELLER_RATE');
      recent.push(now);
      const h = headersOf(req.rawHeaders);
      check(
        h.host === 'seller.test' && req.method === 'GET' && req.headers.accept === MIME,
        'SELLER_HOST_OR_METHOD',
      );
      check(
        !Object.keys(req.headers).some(
          (k) =>
            k === 'forwarded' ||
            k.startsWith('x-forwarded') ||
            k === 'authorization' ||
            k === 'cookie',
        ),
        'FORWARDED_HEADER',
      );
      check(
        !h['content-length'] &&
          !h['transfer-encoding'] &&
          !h['payment-required'] &&
          !h['payment-response'],
        'INVALID_GET',
      );
      check(['/health', '/catalog', PATH].includes(req.originalUrl), 'ROUTE_DENIED');
      const raw = h['payment-signature'];
      if (raw !== undefined) {
        check(req.originalUrl === PATH, 'WRONG_PAYMENT_ROUTE');
        const { auth, signature } = checkPaidHeader(raw, p, now);
        await verifyAuthorization(auth, signature);
        journal.admit(auth.nonce, p);
      }
      next();
    } catch {
      res.status(400).json({ error: 'request_rejected' });
    }
  });
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.get('/catalog', (_req, res) => {
    res.json(listing);
  });
  app.get(PATH, guard, (req, res) => {
    if (!req.headers['payment-signature']) {
      res.status(403).json({ error: 'payment_missing' });
      return;
    }
    res.json(dataset);
  });
  const sanitize: ErrorRequestHandler = (_e, _req, res, next) => {
    // Express uses the fourth parameter to recognize error middleware.
    void next;
    if (!res.headersSent) res.status(503).json({ error: 'service_unavailable' });
    else res.destroy();
  };
  app.use(sanitize);
  return app;
}
