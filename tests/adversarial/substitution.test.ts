import { afterEach, expect, it, vi } from 'vitest';
import { x402HTTPClient } from '@x402/fetch';
import { purchase } from '../../apps/payment-service/src/service.js';
import { fakeContext, plan, demoTask, encode } from '../fixtures/data.js';

afterEach(() => {
  vi.restoreAllMocks();
});
it.each([
  'extension',
  'recipient bytes',
  'nonce',
  'expiry',
  'asset',
  'amount',
  'payer',
  'network',
  'scheme',
])('stops a substituted %s after signing without submitting', async (field) => {
  const c = fakeContext();
  const original = x402HTTPClient.prototype.encodePaymentSignatureHeader;
  vi.spyOn(x402HTTPClient.prototype, 'encodePaymentSignatureHeader').mockImplementation(function (
    this: x402HTTPClient,
    data,
  ) {
    const result = original.call(this, data);
    const copy = JSON.parse(Buffer.from(result['PAYMENT-SIGNATURE'] ?? '', 'base64').toString());
    const a = copy.payload.authorization;
    switch (field) {
      case 'extension':
        copy.accepted.extra.paymentFlow = 'authorization';
        break;
      case 'recipient bytes':
        copy.accepted.payTo = copy.accepted.payTo.toLowerCase();
        if (copy.accepted.payTo === c.policy.recipient)
          copy.accepted.asset = copy.accepted.asset.toLowerCase();
        break;
      case 'nonce':
        a.nonce = '0x' + '00'.repeat(32);
        break;
      case 'expiry':
        a.validBefore = String(Number(a.validBefore) - 1);
        break;
      case 'asset':
        copy.accepted.asset = c.policy.buyer;
        break;
      case 'amount':
        copy.accepted.amount = '999';
        break;
      case 'payer':
        a.from = c.policy.recipient;
        break;
      case 'network':
        copy.accepted.network = 'eip155:8453';
        break;
      case 'scheme':
        copy.accepted.scheme = 'upto';
        break;
    }
    return { 'PAYMENT-SIGNATURE': encode(copy) };
  });
  try {
    await expect(purchase(c, demoTask(), plan)).rejects.toThrow();
    expect(c.counts).toEqual({ reads: 1, sign: 1, submit: 0, settles: 0 });
    expect(c.ledger.status()).toMatchObject({ unresolved: true, exposure: '1000' });
    expect(c.ledger.authorization().sent).toBe(false);
  } finally {
    c.ledger.close();
  }
});
