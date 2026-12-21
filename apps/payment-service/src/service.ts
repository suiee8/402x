import { isDeepStrictEqual } from 'node:util';
import type { Policy } from '../../../packages/config/index.js';
import { type Ledger } from '../../../packages/ledger/index.js';
import { type Transport } from '../../../packages/network/index.js';
import { evaluate } from '../../../packages/policy/index.js';
import {
  catalog,
  check,
  GuardError,
  nowSec,
  parseJson,
  reason,
  readHeader,
  sha256,
  weather,
  type Clock,
  type Task,
} from '../../../packages/shared/index.js';
import { validatedPlan } from '../../buyer/src/controller.js';
import { checkPaidHeader, validateChallenge } from './challenge.js';
import { authorize } from './authorization.js';
import type { Wallet } from './signer.js';
import { type ChainReader, settlementHash } from './settlement.js';

export type Context = {
  scenario?: 'case-3' | 'case-5' | 'case-6' | 'case-7' | 'case-8' | 'case-9' | 'case-10';
  policy: Policy;
  ledger: Ledger;
  net: Transport;
  chain: ChainReader;
  wallet: () => Wallet;
  clock?: Clock;
  verifyPolicy?: () => void;
};
async function unpaid(net: Transport, db: Ledger, task: Task) {
  db.claimUnpaidAttempt(task);
  try {
    return await net('paid');
  } catch (e) {
    if (!(e instanceof GuardError) || !['TRANSPORT_FAILURE', 'CONNECT_TIMEOUT'].includes(e.code))
      throw e;
    db.claimUnpaidAttempt(task);
    return net('paid');
  }
}
export async function purchase(ctx: Context, task: Task, plan: unknown) {
  const { policy: p, ledger: db, net, chain } = ctx,
    clock = ctx.clock ?? nowSec;
  let accepted = false;
  const scenario = ctx.scenario;
  if (scenario)
    check(p.mode === 'testnet' && p.liveOptIn && ctx.verifyPolicy, 'LIVE_TEST_DISABLED');
  try {
    validatedPlan(task, plan, clock());
    const cached = db.start(task, false, scenario);
    if (cached) return { outcome: 'CACHE_HIT', data: cached, status: db.status() } as const;
    const listing = await net('catalog');
    check(listing.status === 200, 'CATALOG_FAILURE');
    catalog.parse(parseJson(listing.body));
    const { balance, height } = await chain.preflight();
    const reply = await unpaid(net, db, task);
    const quote = validateChallenge(reply, p, clock());
    const { amount } = quote;
    const decision = evaluate(p, task, BigInt(db.status().exposure), balance, amount, clock());
    check(scenario !== 'case-8', 'EXPECTED_LOW_BALANCE');
    check(scenario !== 'case-3' || decision.approvalRequired, 'EXPECTED_APPROVAL');
    if (p.mode === 'testnet')
      check(
        reply.headers['x-402x-outage'] === (scenario === 'case-6' ? '1' : undefined),
        'OUTAGE_FIXTURE_MISMATCH',
      );
    if (p.mode === 'dry-run') {
      db.record('DRY_RUN', task);
      return {
        outcome: 'DRY_RUN',
        priceAtomic: String(amount),
        approvalRequired: decision.approvalRequired,
        status: db.status(),
      } as const;
    }
    const binding = scenario ? sha256(JSON.stringify([scenario, quote.digest])) : quote.digest;
    if (!db.reserve(task, binding, amount, balance)) {
      return { outcome: 'APPROVAL_REQUIRED', status: db.status() } as const;
    }
    accepted = true;
    if (scenario === 'case-5') {
      db.stop();
      throw new GuardError('HALTED_BEFORE_SIGNING');
    }
    const { header, nonce } = await authorize(
      p,
      task,
      db,
      clock,
      height,
      ctx.wallet(),
      quote,
      (n) => chain.unused(n),
    );
    // The SDK receives a separate copy. Check the final immutable bytes against the
    // original quote and the authorization persisted by the restricted signer.
    const { full, auth } = checkPaidHeader(header, p, clock());
    const signed = db.authorization();
    check(
      isDeepStrictEqual(readHeader(header), full) &&
        isDeepStrictEqual(full.accepted, quote.required.accepts[0]) &&
        isDeepStrictEqual(full.resource, quote.required.resource) &&
        auth.nonce === nonce &&
        nonce === signed.nonce &&
        auth.validBefore === String(signed.expiry) &&
        !signed.sent,
      'SIGNED_PAYLOAD_CHANGED',
    );
    ctx.verifyPolicy?.();
    if (scenario === 'case-10') {
      db.stop();
      return { outcome: 'SIGNED_AND_HALTED', status: db.status() } as const;
    }
    db.submitting(task, nonce);
    // A single signed request. No retry wrapper, fallback seller or recursive 402 handling.
    const paid = await net('paid', {
      authorization: header,
      ...(scenario === 'case-6' ? { outage: true as const } : {}),
    });
    if (scenario === 'case-9') throw new GuardError('DELIVERY_WITHHELD');
    const tx = settlementHash(paid, p);
    db.pendingSettlement(tx);
    if (scenario === 'case-7') return { outcome: 'RESTART_PENDING', status: db.status() } as const;
    const mined = await chain.confirm(tx, nonce, height);
    db.settled(tx, mined);
    const data = weather.parse(parseJson(paid.body));
    db.deliver(data);
    return { outcome: 'CONFIRMED', data, status: db.status() } as const;
  } catch (e) {
    const code = reason(e);
    if (accepted) db.failure(task, code);
    else db.record(code, task);
    throw new GuardError(code);
  }
}
