// No Docker, personal config, wallet or external endpoint. Exercise actual policy and discovery.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';
import { config, NETWORK, TOKEN } from '../dist/packages/config/index.js';
import { testAmount } from '../dist/scripts/operator-output.js';
import { Ledger } from '../dist/packages/ledger/index.js';
import { RESOURCE_ID, ENDPOINT, MIME, reason } from '../dist/packages/shared/index.js';
import { declared, DESCRIPTION } from '../dist/apps/payment-service/src/challenge.js';
import { purchase } from '../dist/apps/payment-service/src/service.js';
import { intent, DEMO_TASK } from '../dist/apps/buyer/src/controller.js';
import { listing } from '../dist/apps/seller/src/resources.js';

const args = process.argv.slice(2);
const usage =
  'Usage: node scripts/quickstart.mjs [--price-swap]\nSimulate a quote or a changed price offline. No wallet or network.';
if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
  console.log(usage);
  process.exit(0);
}
if (args.length > 1 || (args.length && args[0] !== '--price-swap')) {
  console.error(usage);
  process.exit(2);
}
const swapped = args[0] === '--price-swap';
const p = config({
  ...parseEnv(readFileSync('.env.example', 'utf8')),
  BUYER_PUBLIC_ADDRESS: '0x' + '11'.repeat(20),
  SELLER_PAY_TO_ADDRESS: '0x' + '22'.repeat(20),
});
assert.equal(p.mode, 'dry-run');
const offer = {
  x402Version: 2,
  resource: { url: ENDPOINT, description: DESCRIPTION, mimeType: MIME },
  accepts: [
    {
      scheme: 'exact',
      network: NETWORK,
      asset: TOKEN,
      amount: swapped ? '1001' : '1000',
      payTo: p.recipient,
      maxTimeoutSeconds: 60,
      extra: { name: 'USDC', version: '2' },
    },
  ],
  extensions: declared(),
};
const db = new Ledger(':memory:', p);
const ctx = {
  policy: p,
  ledger: db,
  wallet: () => assert.fail('No wallet available'),
  chain: { preflight: async () => ({ height: 1n, balance: 2000n }) },
  net: async (route, options) => {
    assert(!options);
    if (route === 'catalog') return { status: 200, body: JSON.stringify(listing) };
    assert.equal(route, 'paid');
    return {
      status: 402,
      headers: { 'payment-required': Buffer.from(JSON.stringify(offer)).toString('base64') },
      body: '{}',
    };
  },
};
try {
  const attempt = purchase(ctx, intent(DEMO_TASK), {
    action: 'purchase_registered_resource',
    resourceId: RESOURCE_ID,
  });
  if (swapped) {
    await assert.rejects(attempt, (error) => reason(error) === 'PRICE_MISMATCH');
  } else {
    const result = await attempt;
    assert.equal(result.outcome, 'DRY_RUN');
    assert.equal(result.priceAtomic, '1000');
  }
  const decision = db.log().at(-1).event;
  assert.equal(decision, swapped ? 'PRICE_MISMATCH' : 'DRY_RUN');
  assert.equal(db.status().exposure, '0');
  console.log('Offline simulation | Mumbai weather |', NETWORK);
  console.log(
    'Registered:',
    String(p.price),
    '| Offered:',
    offer.accepts[0].amount,
    'atomic units',
  );
  console.log('Offer difference', testAmount(BigInt(offer.accepts[0].amount) - p.price));
  console.log('Stopped before signing. No payment was sent.');
  console.log(
    decision,
    '| Exposure:',
    db.status().exposure,
    '| Audit events:',
    db.integrity().events,
  );
} finally {
  db.close();
}
