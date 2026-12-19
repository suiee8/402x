import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { x402HTTPClient } from '@x402/fetch';
import { x402Client } from '@x402/core/client';
import type { PaymentRequired, PaymentPayload } from '@x402/core/types';
import {
  declarePaymentIdentifierExtension,
  appendPaymentIdentifierToExtensions,
  PAYMENT_IDENTIFIER,
} from '@x402/extensions/payment-identifier';
import { NETWORK, TOKEN, type Policy } from '../../../packages/config/index.js';
import {
  accountAddress,
  check,
  ENDPOINT,
  MIME,
  positiveAmount,
  readHeader,
  paymentHeader,
  sha256,
  uintString,
  hash32,
  signature65,
} from '../../../packages/shared/index.js';
import type { Reply } from '../../../packages/network/index.js';

export const DESCRIPTION = 'Immutable demonstration weather report for Mumbai';
export const resource = z.strictObject({
  url: z.literal(ENDPOINT),
  description: z.literal(DESCRIPTION),
  mimeType: z.literal(MIME),
});
export const declared = () => ({ [PAYMENT_IDENTIFIER]: declarePaymentIdentifierExtension(true) });
export function paidExtensions(p: Policy) {
  return appendPaymentIdentifierToExtensions(declared(), sha256(p.purchaseId + '|' + p.buyer));
}
const terms = z.strictObject({
  network: z.literal(NETWORK),
  scheme: z.literal('exact'),
  asset: accountAddress,
  amount: positiveAmount,
  payTo: accountAddress,
  maxTimeoutSeconds: z.literal(60),
  extra: z.strictObject({
    name: z.literal('USDC'),
    version: z.literal('2'),
    assetTransferMethod: z.literal('eip3009').optional(),
    paymentFlow: z.literal('authorization').optional(),
  }),
});
const offer = z.strictObject({
  x402Version: z.literal(2),
  error: z.string().max(180).optional(),
  resource,
  accepts: z.tuple([terms]),
  extensions: z.record(z.string(), z.unknown()),
});
const payloadSchema = z.strictObject({
  x402Version: z.literal(2),
  resource,
  accepted: terms,
  extensions: z.record(z.string(), z.unknown()),
  payload: z.strictObject({
    signature: signature65,
    authorization: z.strictObject({
      from: accountAddress,
      to: accountAddress,
      value: positiveAmount,
      validAfter: z.literal('0'),
      validBefore: uintString,
      nonce: hash32,
    }),
  }),
});
function validateTerms(t: z.infer<typeof terms>, policy: Policy) {
  check(t.asset === TOKEN, 'TOKEN_MISMATCH');
  check(t.payTo === policy.recipient, 'RECIPIENT_MISMATCH');
  check(t.amount === policy.price.toString(), 'PRICE_MISMATCH');
}
export type Quote = {
  required: PaymentRequired;
  digest: string;
  receivedAt: number;
  amount: bigint;
};
export function validateChallenge(reply: Reply, p: Policy, receivedAt: number): Quote {
  check(reply.status === 402 && !reply.headers['payment-response'], 'CHALLENGE_EXPECTED');
  const header = reply.headers['payment-required'];
  check(header, 'MISSING_CHALLENGE');
  const strict = readHeader(header);
  const decoded = new x402HTTPClient(new x402Client()).getPaymentRequiredResponse(
    paymentHeader('PAYMENT-REQUIRED', header),
  );
  check(isDeepStrictEqual(decoded, strict), 'DECODER_MISMATCH');
  const result = offer.parse(strict);
  validateTerms(result.accepts[0], p);
  check(isDeepStrictEqual(result.extensions, declared()), 'UNSAFE_EXTENSION');
  // Keep only explicitly approved data in the signing input.
  const required: PaymentRequired = {
    x402Version: 2,
    resource: result.resource,
    accepts: result.accepts,
    extensions: declared(),
  };
  return { required, digest: sha256(header), receivedAt, amount: BigInt(result.accepts[0].amount) };
}
export function validatePayload(value: unknown, p: Policy, now: number) {
  const result = payloadSchema.parse(value);
  validateTerms(result.accepted, p);
  check(isDeepStrictEqual(result.extensions, paidExtensions(p)), 'IDENTIFIER_MISMATCH');
  const a = result.payload.authorization;
  check(
    a.from === p.buyer && a.to === p.recipient && a.value === p.price.toString(),
    'AUTHORIZATION_MISMATCH',
  );
  check(
    BigInt(a.validBefore) > BigInt(now + 6) && BigInt(a.validBefore) <= BigInt(now + 60),
    'AUTHORIZATION_EXPIRED',
  );
  check(BigInt(a.nonce) !== 0n, 'INVALID_NONCE');
  return result;
}
export function checkPaidHeader(raw: string, p: Policy, now: number) {
  const parsed = validatePayload(readHeader(raw), p, now);
  const full: PaymentPayload = parsed;
  return { full, auth: parsed.payload.authorization, signature: parsed.payload.signature };
}
