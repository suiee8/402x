import type { FacilitatorClient } from '@x402/core/server';
import type {
  PaymentPayload,
  PaymentRequirements,
  SupportedResponse,
  VerifyResponse,
  SettleResponse,
} from '@x402/core/types';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { NETWORK, type Policy } from '../../../packages/config/index.js';
import {
  check,
  accountAddress,
  hash32,
  nowSec,
  parseJson,
  positiveAmount,
  ENDPOINT,
} from '../../../packages/shared/index.js';
import { validatePayload } from '../../payment-service/src/challenge.js';
import type { Transport } from '../../../packages/network/index.js';

const supported = z.object({
  kinds: z
    .array(z.object({ x402Version: z.number(), scheme: z.string(), network: z.string() }))
    .max(128),
});
// The demo enables no facilitator-side extensions. Never discard a conflicting
// error or unfamiliar field when interpreting a positive result.
const emptyMetadata = {
  extensions: z.strictObject({}).nullish(),
  extensionResponses: z.strictObject({}).nullish(),
  extra: z.strictObject({}).nullish(),
};
const verified = z.strictObject({
  ...emptyMetadata,
  isValid: z.literal(true),
  payer: accountAddress.nullish(),
  invalidReason: z.null().optional(),
  invalidMessage: z.null().optional(),
});
const settled = z.strictObject({
  ...emptyMetadata,
  success: z.literal(true),
  network: z.literal(NETWORK),
  transaction: hash32,
  payer: accountAddress.nullish(),
  amount: positiveAmount.nullish(),
  errorReason: z.null().optional(),
  errorMessage: z.null().optional(),
});
export class SellerJournal {
  private readonly db: DatabaseSync;
  constructor(file: string, create = false) {
    const fresh = file === ':memory:' || !existsSync(file);
    check(!fresh || create || file === ':memory:', 'JOURNAL_UNINITIALIZED');
    this.db = new DatabaseSync(file, { allowExtension: false });
    try {
      this.db.exec(
        'PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;',
      );
      if (fresh) this.db.exec(readFileSync('migrations/002-seller.sql', 'utf8'));
      check(
        this.db.prepare('PRAGMA user_version').get()?.user_version === 1 &&
          this.db.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok',
        'JOURNAL_CORRUPT',
      );
      this.db
        .prepare(
          'SELECT nonce,purchase,payer,amount,resource,state,created,tx FROM seller_attempts LIMIT 0',
        )
        .all();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }
  admit(nonce: string, policy: Policy) {
    const r = this.db
      .prepare(
        "INSERT INTO seller_attempts(nonce,purchase,payer,amount,resource,state,created) VALUES(?,?,?,?,?,'RECEIVED',?) ON CONFLICT DO NOTHING",
      )
      .run(
        nonce.toLowerCase(),
        policy.purchaseId,
        policy.buyer,
        policy.price.toString(),
        ENDPOINT,
        nowSec(),
      );
    check(r.changes === 1, 'SELLER_REPLAY');
  }
  move(nonce: string, from: string, to: string, tx: string | null = null) {
    const r = this.db
      .prepare('UPDATE seller_attempts SET state=?,tx=? WHERE nonce=? AND state=?')
      .run(to, tx, nonce.toLowerCase(), from);
    check(r.changes === 1, 'SELLER_DUPLICATE_CALL');
  }
  close() {
    this.db.close();
  }
}
export class RestrictedFacilitator implements FacilitatorClient {
  private readonly net: Transport;
  private readonly p: Policy;
  private readonly journal: SellerJournal;
  constructor(net: Transport, p: Policy, journal: SellerJournal) {
    this.net = net;
    this.p = p;
    this.journal = journal;
  }
  async getSupported(): Promise<SupportedResponse> {
    const r = await this.net('supported');
    check(r.status === 200, 'FACILITATOR_OFFLINE');
    const info = supported.parse(parseJson(r.body, 262144));
    check(
      info.kinds.some((k) => k.x402Version === 2 && k.scheme === 'exact' && k.network === NETWORK),
      'UNSUPPORTED_FACILITATOR',
    );
    return {
      kinds: [{ x402Version: 2, scheme: 'exact', network: NETWORK }],
      extensions: [],
      signers: {},
    };
  }
  private async post(
    route: 'verify' | 'settle',
    paymentPayload: PaymentPayload,
    paymentRequirements: PaymentRequirements,
  ) {
    const proof = validatePayload(paymentPayload, this.p, nowSec());
    check(isDeepStrictEqual(proof.accepted, paymentRequirements), 'SELLER_TERMS_MISMATCH');
    const nonce = proof.payload.authorization.nonce;
    const state = route === 'verify' ? 'VERIFYING' : 'SETTLING';
    this.journal.move(nonce, route === 'verify' ? 'RECEIVED' : 'VERIFIED', state);
    try {
      const r = await this.net(route, {
        payload: { x402Version: 2, paymentPayload, paymentRequirements },
      });
      check(r.status === 200, 'FACILITATOR_HTTP_FAILURE');
      const data = parseJson(r.body);
      if (route === 'verify') {
        const result = verified.parse(data);
        check(!result.payer || result.payer === this.p.buyer, 'PAYER_MISMATCH');
        this.journal.move(nonce, state, 'VERIFIED');
        return { isValid: true as const, payer: this.p.buyer };
      }
      const result = settled.parse(data);
      check(BigInt(result.transaction) !== 0n, 'INVALID_TRANSACTION');
      check(!result.payer || result.payer === this.p.buyer, 'PAYER_MISMATCH');
      check(!result.amount || result.amount === this.p.price.toString(), 'SETTLED_AMOUNT');
      this.journal.move(nonce, state, 'SETTLED', result.transaction);
      return {
        success: true as const,
        network: NETWORK,
        transaction: result.transaction,
        payer: this.p.buyer,
        ...(result.amount ? { amount: result.amount } : {}),
      };
    } catch (e) {
      this.journal.move(nonce, state, 'UNKNOWN');
      throw e;
    }
  }
  async verify(payload: PaymentPayload, terms: PaymentRequirements): Promise<VerifyResponse> {
    try {
      const v = await this.post('verify', payload, terms);
      check(v.isValid === true, 'VERIFY_EXPECTED');
      return v;
    } catch {
      return { isValid: false, invalidReason: 'invalid_payment' };
    }
  }
  async settle(payload: PaymentPayload, terms: PaymentRequirements): Promise<SettleResponse> {
    try {
      const v = await this.post('settle', payload, terms);
      check('success' in v, 'SETTLE_EXPECTED');
      return v;
    } catch {
      // Never surface a retryable pending result to the SDK. Preserve the one-send journal.
      return {
        success: false,
        network: NETWORK,
        transaction: '',
        errorReason: 'settlement_unconfirmed',
      };
    }
  }
}
