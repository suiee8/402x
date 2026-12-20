// No Docker, personal config, wallet or external endpoint. Exercise actual policy and discovery.
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';
import { config, NETWORK, TOKEN } from '../dist/packages/config/index.js';
import { Ledger } from '../dist/packages/ledger/index.js';
import { RESOURCE_ID, ENDPOINT, MIME } from '../dist/packages/shared/index.js';
import { declared, DESCRIPTION } from '../dist/apps/payment-service/src/challenge.js';
import { purchase } from '../dist/apps/payment-service/src/service.js';
import { intent, DEMO_TASK } from '../dist/apps/buyer/src/controller.js';
import { listing } from '../dist/apps/seller/src/resources.js';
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
      amount: '1000',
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
  const result = await purchase(ctx, intent(DEMO_TASK), {
    action: 'purchase_registered_resource',
    resourceId: RESOURCE_ID,
  });
  assert.equal(result.outcome, 'DRY_RUN');
  assert.equal(db.status().exposure, '0');
  console.log({
    simulation: true,
    network: NETWORK,
    mode: result.outcome,
    priceAtomic: result.priceAtomic,
    chargedAtomic: db.status().exposure,
    auditEvents: db.integrity().events,
  });
} finally {
  db.close();
}
