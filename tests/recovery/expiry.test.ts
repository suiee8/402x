import { expect, it, vi } from 'vitest';
import { purchase } from '../../apps/payment-service/src/service.js';
import { fakeContext, plan } from '../fixtures/data.js';
import { generateKeyPairSync, sign } from 'node:crypto';
import { numberToHex } from 'viem';
import { Ledger } from '../../packages/ledger/index.js';
import { release, releaseStatement } from '../../apps/payment-service/src/release.js';
import { QuorumReader } from '../../apps/payment-service/src/settlement.js';
import { demoTask, policy, nonce, tx } from '../fixtures/data.js';
const now = 1700000000;
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const key = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const permit = (db: Ledger) => ({
  purchaseId: policy.purchaseId,
  signature: sign(null, Buffer.from(releaseStatement(db)), privateKey).toString('hex'),
});
function held(state = 'SIGNING') {
  const db = new Ledger(':memory:', policy, () => now),
    t = demoTask(now);
  db.reserve(t, 'f'.repeat(64), 1000n, 3000n);
  db.beginSigning(t, nonce, now + 60, 10n);
  if (state !== 'SIGNING') db.signed();
  if (['SUBMITTING', 'SETTLEMENT_PENDING'].includes(state)) db.submitting(t, nonce);
  if (state === 'SETTLEMENT_PENDING') db.pendingSettlement(tx);
  if (state === 'SETTLEMENT_UNKNOWN') db.failure(t, 'TRANSPORT_FAILURE');
  if (state === 'RECONCILIATION_REQUIRED') db.needsReview();
  return db;
}
function chain(fault = '', base = now) {
  const block = { number: '0xb', hash: tx, timestamp: numberToHex(base + 181) };
  return new QuorumReader(
    async (route, opts) => {
      const { method, id, params } = opts?.payload as {
        method: string;
        id: number;
        params: unknown[];
      };
      if (fault === 'down' && route === 'witness') throw Error('offline');
      let result: unknown = numberToHex(84532);
      if (method === 'eth_getBlockByNumber') {
        if (params[0] === 'latest')
          result = { ...block, number: '0xc', hash: nonce, timestamp: numberToHex(base + 200) };
        else {
          expect(params[0]).toBe('finalized');
          result = {
            ...block,
            ...(fault === 'early' ? { timestamp: numberToHex(now + 180) } : {}),
            ...(fault === 'unfinalized'
              ? { number: '0xc', timestamp: numberToHex(base + 200) }
              : {}),
            ...(fault === 'before' ? { timestamp: numberToHex(base + 59) } : {}),
            ...(fault === 'lag' ? { timestamp: numberToHex(now - 2000) } : {}),
            ...(fault === 'future' ? { number: '0xf' } : {}),
            ...(fault === 'lie' && route === 'witness' ? { hash: nonce } : {}),
          };
        }
      } else if (method === 'eth_call') {
        expect(params[1]).toMatchObject({ requireCanonical: true });
        result = numberToHex(
          fault === 'used' || (fault === 'disagree' && route === 'witness') ? 1 : 0,
          { size: 32 },
        );
      } else if (method === 'eth_getLogs') result = [];
      return { status: 200, headers: {}, body: JSON.stringify({ id, jsonrpc: '2.0', result }) };
    },
    policy,
    () => (fault === 'clock' ? base + 600 : fault === 'backwards' ? base - 200 : base + 200),
  );
}
it.each([
  'SIGNING',
  'SIGNED',
  'SUBMITTING',
  'SETTLEMENT_PENDING',
  'SETTLEMENT_UNKNOWN',
  'RECONCILIATION_REQUIRED',
])('releases %s while halted once and retains linked retry evidence', async (state) => {
  const db = held(state);
  try {
    db.stop();
    const request = permit(db);
    await release(db, chain(), request, key);
    const audit = db.integrity();
    expect(db.status()).toMatchObject({
      halted: true,
      state: 'RELEASED_UNSETTLED',
      exposure: '0',
      unresolved: false,
    });
    await release(db, chain('down'), request, key);
    await expect(
      release(db, chain(), { ...request, signature: '00'.repeat(64) }, key),
    ).rejects.toThrow('INVALID_ATTESTATION');
    expect(db.integrity()).toEqual(audit);
    db.resume();
    const t = demoTask(now);
    db.start(t);
    db.reserve(t, 'b'.repeat(64), 1000n, 3000n);
    expect(db.log()).toContainEqual(
      expect.objectContaining({ event: 'CREATED', predecessor: audit.head }),
    );
    expect(() => db.beginSigning(t, nonce, now + 60, 11n)).toThrow('NONCE_RETIRED');
    db.beginSigning(t, tx, now + 60, 11n);
    await expect(release(db, chain(), request, key)).rejects.toThrow('INVALID_ATTESTATION');
    db.signed();
    db.submitting(t, tx);
    expect(() => db.submitting(t, tx)).toThrow();
  } finally {
    db.close();
  }
});
it.each([
  'down',
  'before',
  'unfinalized',
  'early',
  'lag',
  'future',
  'lie',
  'used',
  'disagree',
  'clock',
  'backwards',
])('keeps exposure on %s and rate limits repeated checks', async (fault) => {
  const db = held();
  try {
    await expect(release(db, chain(fault), permit(db), key)).rejects.toThrow();
    expect(db.status().exposure).toBe('1000');
    expect(db.state()).toBe(fault === 'used' ? 'RECONCILIATION_REQUIRED' : 'SIGNING');
    await expect(release(db, chain(), permit(db), key)).rejects.toThrow('RELEASE_RATE_LIMIT');
  } finally {
    db.close();
  }
});
it('rejects invalid authentication and serializes two operator requests', async () => {
  const db = held();
  try {
    const request = permit(db);
    await expect(
      release(db, chain(), { ...request, signature: '00'.repeat(64) }, key),
    ).rejects.toThrow('INVALID_ATTESTATION');
    const results = await Promise.allSettled([
      release(db, chain(), request, key),
      release(db, chain(), request, key),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      db.log().filter((e) => (e as { event: string }).event === 'RELEASED_UNSETTLED'),
    ).toHaveLength(1);
  } finally {
    db.close();
  }
});
it('reconciles a used nonce with matching settlement evidence without any release', async () => {
  const db = held('SETTLEMENT_PENDING');
  try {
    const reader = chain('used');
    const confirm = vi.spyOn(reader, 'confirm').mockResolvedValue(now);
    await release(db, reader, permit(db), key);
    expect(confirm).toHaveBeenCalledWith(tx, nonce, 10n);
    expect(db.status()).toMatchObject({
      tx,
      state: 'PAID_DELIVERY_FAILED',
      exposure: '1000',
      unresolved: false,
    });
    expect(db.log()).not.toContainEqual(expect.objectContaining({ event: 'RELEASED_UNSETTLED' }));
  } finally {
    db.close();
  }
});
it('retains exposure when another operator changes the head during the RPC reads', async () => {
  const db = held();
  try {
    const checking = release(db, chain(), permit(db), key);
    db.stop();
    await expect(checking).rejects.toThrow('STALE_RELEASE');
    expect(db.status()).toMatchObject({ halted: true, exposure: '1000', unresolved: true });
  } finally {
    db.close();
  }
});
it('uses one signed transport call per linked attempt through purchase and then serves the cache', async () => {
  const ctx = fakeContext(),
    db = ctx.ledger,
    first = demoTask();
  const original = ctx.net;
  try {
    ctx.net = async (route, opts) => {
      const reply = await original(route, opts);
      if (opts?.authorization) throw Error('lost response');
      return reply;
    };
    await expect(purchase(ctx, first, plan)).rejects.toThrow();
    expect(ctx.counts).toMatchObject({ sign: 1, submit: 1 });
    const previous = db.authorization();
    expect(previous.sent).toBe(true);
    await release(db, chain('', previous.expiry - 60), permit(db), key);
    const predecessor = db.integrity().head;
    expect(db.log().at(-1)).toMatchObject({
      event: 'RELEASED_UNSETTLED',
      release: {
        prior: 'SETTLEMENT_UNKNOWN',
        amount: '1000',
        unused: true,
        nonce: previous.nonce,
        sent: true,
        witnesses: ['rpc', 'witness'],
      },
    });
    expect(() => db.reserve(first, 'b'.repeat(64), 1000n, 3000n)).toThrow('ATTEMPT_RETIRED');
    ctx.net = original;
    const next = demoTask();
    await expect(purchase(ctx, next, plan)).resolves.toMatchObject({ outcome: 'CONFIRMED' });
    expect(db.authorization().nonce).not.toBe(previous.nonce);
    expect(db.log()).toContainEqual(
      expect.objectContaining({ event: 'CREATED', taskId: next.taskId, predecessor }),
    );
    await expect(purchase(ctx, next, plan)).resolves.toMatchObject({ outcome: 'CACHE_HIT' });
    expect(ctx.counts).toMatchObject({ sign: 2, submit: 2, settles: 1 });
    expect(db.status().exposure).toBe('1000');
  } finally {
    db.close();
  }
});
