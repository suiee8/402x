import { expect, it } from 'vitest';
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
function chain(fault = '') {
  const block = { number: '0xb', hash: tx, timestamp: numberToHex(now + 181) };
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
          result = { ...block, number: '0xc', timestamp: numberToHex(now + 200) };
        else {
          expect(params[0]).toBe('finalized');
          result = {
            ...block,
            ...(fault === 'early' ? { timestamp: numberToHex(now + 180) } : {}),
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
    () => (fault === 'clock' ? now + 600 : now + 200),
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
    db.signed();
    db.submitting(t, tx);
    expect(() => db.submitting(t, tx)).toThrow();
  } finally {
    db.close();
  }
});
it.each(['down', 'early', 'lag', 'future', 'lie', 'used', 'disagree', 'clock'])(
  'keeps exposure on %s and rate limits repeated checks',
  async (fault) => {
    const db = held();
    try {
      await expect(release(db, chain(fault), permit(db), key)).rejects.toThrow();
      expect(db.status().exposure).toBe('1000');
      await expect(release(db, chain(), permit(db), key)).rejects.toThrow('RELEASE_RATE_LIMIT');
    } finally {
      db.close();
    }
  },
);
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
