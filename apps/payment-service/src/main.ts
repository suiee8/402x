import { readFileSync } from 'node:fs';
import { z } from 'zod';
import {
  config,
  environment,
  NETWORK,
  TOKEN,
  type Policy,
} from '../../../packages/config/index.js';
import { Ledger } from '../../../packages/ledger/index.js';
import { transport, type Transport } from '../../../packages/network/index.js';
import {
  check,
  requireIsolation,
  ENDPOINT,
  ID,
  parseJson,
  reason,
  taskSchema,
  nowSec,
  hash32,
} from '../../../packages/shared/index.js';
import { QuorumReader } from './settlement.js';
import { loadWallet } from './signer.js';
import { inspectRepeat, reconcile } from './reconciliation.js';
import { purchase } from './service.js';
import { release, releaseStatement } from './release.js';
import {
  cancellationAuthority,
  cancellationStatement,
  submitCancellation,
  inspectCancellation,
} from './cancellation.js';
import { policyGuard } from '../../../packages/config/attestation.js';
import { trust } from '../../../packages/config/attestation.js';
import { verifyCheckpoint } from '../../../packages/audit/anchor.js';
import { validateChallenge } from './challenge.js';
import { validatedPlan } from '../../buyer/src/controller.js';

const readInput = () => parseJson(readFileSync(0, 'utf8'), 8192);
const request = z.strictObject({ task: taskSchema, plan: z.unknown() });
const scenario = z.enum(['case-3', 'case-5', 'case-6', 'case-7', 'case-8', 'case-9', 'case-10']);
export async function main(input: () => unknown = readInput) {
  process.umask(0o077);
  requireIsolation();
  const isRelease = ['release-statement', 'release-expired', 'cancel-reconcile'].includes(
    process.argv[2] ?? '',
  );
  check(isRelease === (process.env.X402_RELEASE_OPERATOR === '1'), 'OPERATOR_ROLE_REQUIRED');
  const guard = ['buy', 'e2e', 'cancel-signed', ...scenario.options].includes(process.argv[2] ?? '')
    ? policyGuard()
    : undefined;
  try {
    const p = config(environment(), guard?.source);
    const db = new Ledger(
      '/state/ledger.sqlite',
      p,
      nowSec,
      false,
      [
        'dashboard',
        'anchor-verify',
        'anchor-head',
        'release-statement',
        'cancel-statement',
        'cancel-inspect',
        'replay-check',
      ].includes(process.argv[2] ?? ''),
    );
    try {
      return await dispatch(process.argv[2], db, p, input, transport, guard?.check);
    } finally {
      db.close();
    }
  } finally {
    guard?.close();
  }
}

export async function dispatch(
  op: string | undefined,
  db: Ledger,
  p: Policy,
  input: () => unknown = readInput,
  connect: () => Transport = transport,
  verifyPolicy?: () => void,
) {
  if (op === 'dashboard') return db.dashboard();
  if (op === 'anchor-head') return db.integrity();
  if (op === 'anchor-verify') {
    const key = trust().anchor;
    check(key, 'ANCHOR_KEY_REQUIRED');
    return verifyCheckpoint(input(), p.purchaseId, key, (n) => db.auditAt(n));
  }
  if (op === 'release-statement') return releaseStatement(db);
  if (op === 'cancel-statement') return cancellationStatement(db, p);
  if (op === 'replay-check') return db.replayCheck(ID.parse(input()));
  if (op === 'status') return db.status();
  if (op === 'verify') return db.integrity();
  if (op === 'log') return db.log();
  if (op === 'alerts') return db.alerts();
  if (op === 'stop') {
    db.stop();
    return db.status();
  }
  if (op === 'resume') {
    db.resume();
    return db.status();
  }
  if (op === 'cancel') {
    db.cancel();
    return db.status();
  }
  if (op === 'approve') {
    db.approve(ID.parse(input()));
    return db.status();
  }
  if (op === 'cache') {
    const req = request.parse(input());
    validatedPlan(req.task, req.plan);
    const data = db.start(req.task, true);
    return { outcome: 'CACHE_HIT', data, status: db.status() };
  }
  const net = connect(),
    chain = new QuorumReader(net, p);
  if (op === 'cancel-signed') {
    check(verifyPolicy, 'POLICY_UNSIGNED');
    return submitCancellation(db, p, chain, net, input(), verifyPolicy);
  }
  if (op === 'cancel-inspect' || op === 'cancel-reconcile')
    return inspectCancellation(db, chain, op === 'cancel-reconcile');
  if (op === 'reconcile') return await reconcile(db, chain);
  if (op === 'release-expired') return release(db, chain, input());
  if (op === 'inspect-repeat') return await inspectRepeat(db, chain);
  if (op === 'audit-payment') {
    const a = db.authorization(),
      tx = hash32.parse(db.status().tx);
    const events = db
      .log()
      .map((row) =>
        z.object({ purchaseId: ID, event: z.string(), transaction: hash32.nullable() }).parse(row),
      )
      .filter((e) => e.purchaseId === p.purchaseId);
    const lifecycle = events
      .slice(events.map((e) => e.event).lastIndexOf('RELEASED_UNSETTLED') + 1)
      .filter((e) => ['SIGNED', 'SUBMITTING', 'SETTLED'].includes(e.event));
    const count = (name: string) => lifecycle.filter((e) => e.event === name).length;
    check(
      a.sent &&
        lifecycle.map((e) => e.event).join(',') === 'SIGNED,SUBMITTING,SETTLED' &&
        lifecycle[2]?.transaction === tx,
      'PAYMENT_AUDIT_MISMATCH',
    );
    db.checkSettlement(tx, await chain.confirm(tx, a.nonce, a.startBlock));
    return {
      tx,
      signed: count('SIGNED'),
      submitted: count('SUBMITTING'),
      settled: count('SETTLED'),
      confirmed: true,
    };
  }
  if (op === 'doctor') {
    db.assertHealthy();
    const remote = await chain.preflight();
    const health = await net('health');
    check(
      health.status === 200 &&
        z.strictObject({ ok: z.literal(true) }).safeParse(parseJson(health.body)).success,
      'SELLER_OFFLINE',
    );
    validateChallenge(await net('paid'), p, nowSec());
    return {
      network: NETWORK,
      asset: TOKEN,
      endpoint: ENDPOINT,
      recipient: p.recipient,
      buyer: p.buyer,
      balance: String(remote.balance),
      height: String(remote.height),
      audit: db.integrity(),
      status: db.status(),
    };
  }
  const selected = scenario.safeParse(op);
  if (selected.success) {
    check(p.liveOptIn && p.mode === 'testnet' && verifyPolicy, 'LIVE_TEST_DISABLED');
    cancellationAuthority();
    verifyPolicy();
    if (op === 'case-10') await chain.cancellationReady();
  }
  check(op === 'buy' || op === 'dry-run' || op === 'e2e' || selected.success, 'UNKNOWN_COMMAND');
  check((op === 'dry-run') === (p.mode === 'dry-run'), 'MODE_MISMATCH');
  if (op === 'e2e') check(p.liveOptIn, 'LIVE_TEST_DISABLED');
  const req = request.parse(input());
  const result = await purchase(
    {
      policy: p,
      ...(selected.success ? { scenario: selected.data } : {}),
      ledger: db,
      chain,
      net,
      wallet: () => {
        check(verifyPolicy, 'POLICY_UNSIGNED');
        verifyPolicy();
        const wallet = loadWallet(p);
        return {
          ...wallet,
          signTypedData(data) {
            verifyPolicy();
            return wallet.signTypedData(data);
          },
        };
      },
      ...(verifyPolicy ? { verifyPolicy } : {}),
    },
    req.task,
    req.plan,
  );
  if (result.outcome === 'SIGNED_AND_HALTED')
    return { ...result, statement: cancellationStatement(db, p) };
  if (result.outcome === 'APPROVAL_REQUIRED')
    return {
      ...result,
      recipient: p.recipient,
      asset: TOKEN,
      network: NETWORK,
      amount: p.price.toString(),
      endpoint: ENDPOINT,
    };
  return result;
}
if (import.meta.main)
  main()
    .then((r) => process.stdout.write(JSON.stringify(r) + '\n'))
    .catch((e) => {
      process.stderr.write('ALERT ' + reason(e) + '\n');
      process.exitCode = 1;
    });
