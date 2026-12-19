import { networkInterfaces } from 'node:os';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { config, environment, NETWORK, TOKEN } from '../../../packages/config/index.js';
import { Ledger } from '../../../packages/ledger/index.js';
import { transport } from '../../../packages/network/index.js';
import {
  check,
  ENDPOINT,
  ID,
  parseJson,
  reason,
  taskSchema,
  nowSec,
  hash32,
} from '../../../packages/shared/index.js';
import { BaseReader } from './settlement.js';
import { loadWallet } from './signer.js';
import { reconcile } from './reconciliation.js';
import { purchase } from './service.js';
import { validateChallenge } from './challenge.js';

const input = () => parseJson(readFileSync(0, 'utf8'), 8192);
async function main() {
  process.umask(0o077);
  check(
    process.getuid?.() === 65532 && Object.keys(networkInterfaces()).every((i) => i === 'lo'),
    'ISOLATION_REQUIRED',
  );
  const op = process.argv[2];
  const p = config(environment());
  const db = new Ledger('/state/ledger.sqlite', p, nowSec, op === 'init');
  try {
    if (op === 'init' || op === 'status') return db.status();
    if (op === 'verify') return db.integrity();
    if (op === 'log') return db.log();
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
    const net = transport(),
      chain = new BaseReader(net, p);
    if (op === 'reconcile') return await reconcile(db, chain);
    if (op === 'audit-payment') {
      const a = db.authorization(),
        tx = hash32.parse(db.status().tx);
      await chain.confirm(tx, a.nonce, a.startBlock);
      const events = db.log().map((row) => z.object({ event: z.string() }).parse(row).event);
      const count = (s: string) => events.filter((e) => e === s).length;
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
    check(op === 'buy' || op === 'dry-run' || op === 'e2e', 'UNKNOWN_COMMAND');
    check((op === 'dry-run') === (p.mode === 'dry-run'), 'MODE_MISMATCH');
    if (op === 'e2e') check(p.liveOptIn, 'LIVE_TEST_DISABLED');
    const req = z.strictObject({ task: taskSchema, plan: z.unknown() }).parse(input());
    const result = await purchase(
      { policy: p, ledger: db, chain, net, wallet: () => loadWallet(p) },
      req.task,
      req.plan,
    );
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
  } finally {
    db.close();
  }
}
main()
  .then((r) => process.stdout.write(JSON.stringify(r) + '\n'))
  .catch((e) => {
    process.stderr.write('ALERT ' + reason(e) + '\n');
    process.exitCode = 1;
  });
