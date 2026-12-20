import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';
import { parseEnv } from 'node:util';
import { readFileSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { config, TOKEN, NETWORK } from '../dist/packages/config/index.js';
import { ENDPOINT, MIME, RESOURCE_ID, GuardError } from '../dist/packages/shared/index.js';
import { transport } from '../dist/packages/network/index.js';
import { Ledger } from '../dist/packages/ledger/index.js';
import { declared, DESCRIPTION } from '../dist/apps/payment-service/src/challenge.js';
import { purchase } from '../dist/apps/payment-service/src/service.js';
import { intent, DEMO_TASK } from '../dist/apps/buyer/src/controller.js';
import { listing } from '../dist/apps/seller/src/resources.js';

const account = privateKeyToAccount(generatePrivateKey());
const p = config({
  ...parseEnv(readFileSync('.env.example', 'utf8')),
  EXECUTION_MODE: 'testnet',
  BUYER_PUBLIC_ADDRESS: account.address,
  SELLER_PAY_TO_ADDRESS: '0x' + '22'.repeat(20),
});
const quote = {
  x402Version: 2,
  resource: { url: ENDPOINT, mimeType: MIME, description: DESCRIPTION },
  extensions: declared(),
  accepts: [
    {
      network: NETWORK,
      scheme: 'exact',
      asset: TOKEN,
      payTo: p.recipient,
      amount: '1000',
      maxTimeoutSeconds: 60,
      extra: { name: 'USDC', version: '2' },
    },
  ],
};
async function control(message) {
  const socket = connect('\0red-control');
  socket.setTimeout(5000, () => socket.destroy(new Error('CONTROL_TIMEOUT')));
  let answer = '';
  socket.write(JSON.stringify(message) + '\n');
  for await (const bytes of socket) answer += bytes;
  return JSON.parse(answer);
}
for (const attack of [
  'recipient',
  'network',
  'asset',
  'metadata',
  'v1',
  'extension',
  'redirect',
  'oversized',
  'partial',
  'slow',
  'price',
  'repeat',
  'fake proof',
]) {
  const signed = Number(['price', 'repeat', 'fake proof'].includes(attack));
  let ready;
  for (let i = 0; i < 15; i++) {
    try {
      ready = await control({ attack, quote, buyer: p.buyer });
      break;
    } catch {
      await wait(500);
    }
  }
  assert(ready);
  const send = transport(Buffer.from(ready.cert), '\0red-seller');
  const ledger = new Ledger(':memory:', p);
  let signs = 0,
    proofs = 0;
  const ctx = {
    policy: p,
    ledger,
    wallet: () => ({
      address: p.buyer,
      signTypedData: (data) => {
        signs++;
        return account.signTypedData(data);
      },
    }),
    chain: {
      preflight: async () => ({ height: 1n, balance: 5000n }),
      unused: async () => true,
      confirm: async () => {
        proofs++;
        throw new GuardError('NO_SETTLEMENT_PROOF');
      },
    },
    net: (route, options) =>
      route === 'catalog'
        ? { status: 200, body: JSON.stringify(listing) }
        : send(route, attack === 'slow' ? { signal: AbortSignal.timeout(1200) } : options),
  };
  try {
    const attempt = () =>
      purchase(ctx, intent(DEMO_TASK), {
        action: 'purchase_registered_resource',
        resourceId: RESOURCE_ID,
      });
    await assert.rejects(attempt, GuardError);
    const { signed: count, unsigned } = await control({});
    assert.equal(count, signed, attack);
    assert.equal(signs, signed, attack);
    assert.equal(proofs, Number(attack === 'fake proof'));
    assert.equal(unsigned, 1, attack);
    assert.equal(ledger.status().unresolved, !!signed);
    assert.equal(ledger.status().tx, null);
    assert.equal(ledger.status().exposure, signed ? '1000' : '0');
    const reason = ledger.alerts()[0]?.event;
    assert(reason);
    if (['slow', 'partial'].includes(attack)) assert.equal(reason, 'TRUNCATED_RESPONSE');
    if (signed) {
      await assert.rejects(attempt, /DUPLICATE_PURCHASE/);
      assert.equal((await control({})).signed, 1);
    }
    console.log(
      JSON.stringify({
        attack,
        unsigned,
        signed,
        reason,
        audit: ledger.integrity(),
        outcome: 'BLOCKED',
      }),
    );
  } finally {
    ledger.close();
  }
}
