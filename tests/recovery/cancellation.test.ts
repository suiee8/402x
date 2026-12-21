import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, vi, afterEach } from 'vitest';
import {
  decodeFunctionData,
  encodeAbiParameters,
  keccak256,
  numberToHex,
  pad,
  parseAbi,
  parseTransaction,
  recoverTransactionAddress,
  toEventSelector,
  type Hex,
} from 'viem';
import { Ledger } from '../../packages/ledger/index.js';
import { dispatch } from '../../apps/payment-service/src/main.js';
import { challenge, plan } from '../fixtures/data.js';
import { listing } from '../../apps/seller/src/resources.js';
import { TOKEN } from '../../packages/config/index.js';
import * as attest from '../../packages/config/attestation.js';
import * as signer from '../../apps/payment-service/src/signer.js';
import { signCancellation, gasTerms } from '../../apps/payment-service/src/cancel-transaction.js';
import {
  cancellationStatement,
  cancellationAuthority,
  submitCancellation,
  inspectCancellation,
} from '../../apps/payment-service/src/cancellation.js';
import { DOMAIN_HASH, QuorumReader, USED } from '../../apps/payment-service/src/settlement.js';
import type { Transport } from '../../packages/network/index.js';
import { buyer, demoTask, nonce, policy, tx } from '../fixtures/data.js';

const p = { ...policy, liveOptIn: true },
  now = 1700000000;
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const operator = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const word = (n: number) => numberToHex(n, { size: 32 });
const str = (s: string) => encodeAbiParameters([{ type: 'string' }], [s]);
const block = (n: number) => ({
  hash: word(n),
  number: numberToHex(n),
  timestamp: numberToHex(now + n - 30),
});
function held(file = ':memory:', sent = false, clock = () => now) {
  const db = new Ledger(file, p, clock, true),
    task = demoTask(now);
  db.reserve(task, 'b'.repeat(64), 1000n, 2000n);
  db.beginSigning(task, nonce, now + 60, 10n);
  db.signed();
  if (sent) db.submitting(task, nonce);
  db.stop();
  return db;
}
function permit(db: Ledger) {
  return {
    purchaseId: p.purchaseId,
    signature: sign(null, Buffer.from(cancellationStatement(db, p)), privateKey).toString('hex'),
  };
}
function setup() {
  vi.spyOn(attest, 'trust').mockReturnValue({
    operator,
    policy: generateKeyPairSync('ed25519')
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString(),
    anchor: generateKeyPairSync('ed25519')
      .publicKey.export({ type: 'spki', format: 'pem' })
      .toString(),
    signature: null,
  });
  return vi
    .spyOn(signer, 'cancellationWallet')
    .mockImplementation(() => (guard) => signCancellation(buyer, nonce, guard));
}
afterEach(() => {
  vi.restoreAllMocks();
});
function chain(results: unknown[], second = results) {
  const queues = { rpc: [...results], witness: [...second] };
  const net: Transport = async (route, opts) => {
    if (route !== 'rpc' && route !== 'witness') throw Error('route');
    const { id } = opts?.payload as { id: number };
    return {
      status: 200,
      headers: {},
      body: JSON.stringify({ id, jsonrpc: '2.0', result: queues[route].shift() }),
    };
  };
  return new QuorumReader(net, p, () => now);
}
const ready = [
  '0x14a34',
  '0x1234',
  word(6),
  str('USDC'),
  str('2'),
  DOMAIN_HASH,
  word(1000),
  block(30),
  word(0),
  numberToHex(300000000000000n),
  '0x0',
  '0x0',
  '0x158b0a9edf7a828aad02f63cd515c68ef2f50ba807396f6d12842833a1597429',
];
function evidence(hash: Hex) {
  const fields = { transactionHash: hash, blockHash: word(15), blockNumber: '0xf' };
  const log = {
    ...fields,
    address: TOKEN,
    data: '0x',
    removed: false,
    topics: [toEventSelector('AuthorizationCanceled(address,bytes32)'), pad(p.buyer), nonce],
  };
  const receipt = { ...fields, status: '0x1', logs: [log] };
  return { log, receipt, values: ['0x14a34', block(30), block(25), word(1), receipt, block(15)] };
}
it('rejects missing and aliased operator keys before network access', () => {
  const spy = vi
    .spyOn(attest, 'trust')
    .mockReturnValue({ operator: null, anchor: null, policy: null, signature: null });
  expect(() => cancellationAuthority()).toThrow('OPERATOR_REQUIRED');
  spy.mockReturnValue({
    operator,
    policy: operator.replaceAll('\n', '\r\n'),
    anchor: operator,
    signature: null,
  });
  expect(() => cancellationAuthority()).toThrow('INDEPENDENT_KEYS_REQUIRED');
});
it('routes cancellation inspection and replay without a wallet or any broadcast', async () => {
  const db = held(),
    net = vi.fn(),
    input = () => permit(db);
  try {
    const run = (op: string) => dispatch(op, db, p, input, () => net);
    expect(await run('cancel-statement')).toEqual(cancellationStatement(db, p));
    await expect(run('cancel-inspect')).rejects.toThrow('NO_CANCELLATION');
    await expect(run('cancel-reconcile')).rejects.toThrow('NO_CANCELLATION');
    await expect(run('cancel-signed')).rejects.toThrow('POLICY_UNSIGNED');
    await expect(run('case-10')).rejects.toThrow('LIVE_TEST_DISABLED');
    await expect(dispatch('replay-check', db, p, () => 'a'.repeat(64))).rejects.toThrow(
      'APPROVAL_REQUIRED',
    );
    expect(net).not.toHaveBeenCalled();
  } finally {
    db.close();
  }
});
it('dispatches case ten with two gas checks and no signed seller request', async () => {
  setup();
  const db = new Ledger(':memory:', p);
  const gas = vi
    .spyOn(QuorumReader.prototype, 'cancellationReady')
    .mockResolvedValue(300000000000000n);
  vi.spyOn(QuorumReader.prototype, 'preflight').mockResolvedValue({ balance: 2000n, height: 10n });
  vi.spyOn(QuorumReader.prototype, 'unused').mockResolvedValue(true);
  vi.spyOn(signer, 'loadWallet').mockReturnValue(buyer);
  const net: Transport = async (route, opts) => {
    if (route === 'catalog') return { status: 200, headers: {}, body: JSON.stringify(listing) };
    if (route === 'paid' && !opts?.authorization) return challenge();
    throw Error('unexpected submission');
  };
  try {
    const result = await dispatch(
      'case-10',
      db,
      p,
      () => ({ task: demoTask(), plan }),
      () => net,
      vi.fn(),
    );
    expect(result).toMatchObject({
      outcome: 'SIGNED_AND_HALTED',
      statement: cancellationStatement(db, p),
    });
    expect(gas).toHaveBeenCalledOnce();
    await expect(
      dispatch(
        'cancel-signed',
        db,
        p,
        () => permit(db),
        () => net,
        vi.fn(),
      ),
    ).rejects.toThrow('unexpected submission');
    expect(gas).toHaveBeenCalledTimes(2);
    expect(db.status().unresolved).toBe(true);
  } finally {
    db.close();
  }
});
it('preflights the contract before a transfer nonce exists', async () => {
  const initial = ready.filter((_, i) => i !== 8);
  await expect(chain(initial).cancellationReady()).resolves.toBe(300000000000000n);
});
it('signs only a fixed zero-value cancellation, persists its hash, and retires the nonce after explicit finalized reconciliation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'case-ten-')),
    file = join(dir, 'buyer.db');
  let db = held(file);
  const wallet = setup();
  let raw: Hex = '0x';
  const send: Transport = async (route, opts) => {
    expect(route).toBe('rpc');
    const payload = opts?.payload as { method: string; params: [Hex] };
    expect(payload.method).toBe('eth_sendRawTransaction');
    raw = payload.params[0];
    const hash = keccak256(raw);
    expect(db.cancellationClaim(nonce)?.tx).toBe(hash);
    return {
      status: 200,
      headers: {},
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', result: hash }),
    };
  };
  try {
    const input = permit(db);
    const result = await submitCancellation(db, p, chain(ready), send, input, vi.fn());
    expect(result.status).toMatchObject({ halted: true, unresolved: true, exposure: '1000' });
    const decoded = parseTransaction(raw);
    expect({ ...decoded, value: decoded.value ?? 0n }).toMatchObject({
      ...gasTerms,
      to: TOKEN.toLowerCase(),
    });
    expect(raw.startsWith('0x02')).toBe(true);
    expect(await recoverTransactionAddress({ serializedTransaction: raw as `0x02${string}` })).toBe(
      p.buyer,
    );
    if (!decoded.data) throw Error('missing data');
    const data = decodeFunctionData({
      abi: parseAbi(['function cancelAuthorization(address,bytes32,uint8,bytes32,bytes32)']),
      data: decoded.data,
    });
    expect(data.args.slice(0, 2)).toEqual([p.buyer, nonce]);
    expect(JSON.stringify(db.log())).not.toContain(raw);
    db.close();
    db = new Ledger(file, p, () => now);
    await expect(submitCancellation(db, p, chain(ready), send, input, vi.fn())).rejects.toThrow(
      'CANCELLATION_CLAIMED',
    );
    expect(wallet).toHaveBeenCalledTimes(1);
    const before = db.integrity(),
      proof = evidence(result.tx);
    await expect(inspectCancellation(db, chain(proof.values))).resolves.toMatchObject({
      applied: false,
      confirmed: true,
    });
    expect(db.integrity()).toEqual(before);
    await expect(inspectCancellation(db, chain(proof.values), true)).resolves.toMatchObject({
      applied: true,
      status: { halted: true, state: 'RELEASED_UNSETTLED', unresolved: false, exposure: '0' },
    });
    expect(db.log().at(-1)).toMatchObject({
      release: { unused: false, cancellationTx: result.tx, nonce },
    });
    db.resume();
    const task = demoTask(now);
    db.reserve(task, 'c'.repeat(64), 1000n, 2000n);
    expect(() => db.beginSigning(task, nonce, now + 60, 12n)).toThrow('NONCE_RETIRED');
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('refuses submitted transfers, stale approvals and suspended policy', async () => {
  const wallet = setup(),
    send = vi.fn(),
    db = held(),
    sent = held(':memory:', true);
  try {
    expect(() => cancellationStatement(sent, p)).toThrow('CANCELLATION_UNAVAILABLE');
    const req = permit(db);
    await expect(
      submitCancellation(db, { ...p, liveOptIn: false }, chain([]), send, req, vi.fn()),
    ).rejects.toThrow('LIVE_TEST_DISABLED');
    await expect(
      submitCancellation(db, p, chain([]), send, req, () => {
        throw Error('suspended');
      }),
    ).rejects.toThrow('suspended');
    db.record('REVIEW_REQUIRED');
    await expect(submitCancellation(db, p, chain([]), send, req, vi.fn())).rejects.toThrow(
      'INVALID_ATTESTATION',
    );
    expect(() =>
      db.claimCancellation(nonce, 'c'.repeat(64), 'b'.repeat(64), 'a'.repeat(64)),
    ).toThrow('CANCELLATION_UNAVAILABLE');
    expect(wallet).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  } finally {
    db.close();
    sent.close();
  }
});
it('stops before wallet access if the last six seconds begin during preflight', async () => {
  let clock = now;
  const db = held(':memory:', false, () => clock);
  const wallet = setup(),
    rpc = chain(ready),
    send = vi.fn();
  vi.spyOn(rpc, 'cancellationReady').mockImplementation(async () => {
    clock += 54;
    return 300000000000000n;
  });
  try {
    const before = db.integrity();
    await expect(submitCancellation(db, p, rpc, send, permit(db), vi.fn())).rejects.toThrow(
      'CANCELLATION_UNAVAILABLE',
    );
    expect(db.integrity()).toEqual(before);
    expect(wallet).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  } finally {
    db.close();
  }
});
it('serializes two operator processes and keeps the hold on a mismatched broadcast hash', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cancel-race-')),
    file = join(dir, 'ledger.db');
  const a = held(file),
    b = new Ledger(file, p, () => now);
  const wallet = setup(),
    send = vi.fn(async () => ({
      status: 200,
      headers: {},
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', result: tx }),
    }));
  try {
    const input = permit(a);
    const results = await Promise.allSettled(
      [a, b].map((db) => submitCancellation(db, p, chain(ready), send, input, vi.fn())),
    );
    const failures = results.map((r) =>
      r.status === 'rejected' ? (r.reason as Error).message : 'unexpected acceptance',
    );
    expect(failures.sort()).toEqual(['CANCELLATION_UNAVAILABLE', 'CANCELLATION_UNCERTAIN']);
    expect(wallet).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledOnce();
    expect(a.cancellationClaim(nonce)?.tx).not.toBe(tx);
    expect(b.status()).toMatchObject({ halted: true, unresolved: true, exposure: '1000' });
    expect(() =>
      b.releaseCancelled(nonce, b.integrity().head, {
        tx,
        number: 15n,
        hash: word(15),
        timestamp: BigInt(now),
      }),
    ).toThrow('CANCELLATION_PROOF_CHANGED');
  } finally {
    a.close();
    b.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it.each([
  [8, word(1), 'CANCELLATION_UNAVAILABLE'],
  [9, '0x0', 'GAS_BUDGET'],
  [9, numberToHex(1000000000000001n), 'GAS_BUDGET'],
  [10, '0x1', 'GAS_NONCE_BUSY'],
  [11, '0x1', 'GAS_NONCE_BUSY'],
  [12, word(1), 'CANCELLATION_TYPE'],
  [9, numberToHex(400000000000000n), 'RPC_DISAGREEMENT'],
] as const)('rejects unsafe gas or nonce evidence %s %s', async (i, value, error) => {
  const second = [...ready];
  second[i] = value;
  await expect(chain(ready, second).cancellationReady(nonce, 10n)).rejects.toThrow(error);
});
it('keeps exposure on broadcast timeout and rejects replay and stale reconciliation', async () => {
  const db = held();
  setup();
  const send = vi.fn(async () => {
    throw Error('timeout');
  });
  try {
    const req = permit(db);
    await expect(submitCancellation(db, p, chain(ready), send, req, vi.fn())).rejects.toThrow(
      'timeout',
    );
    await expect(submitCancellation(db, p, chain(ready), send, req, vi.fn())).rejects.toThrow(
      'CANCELLATION_CLAIMED',
    );
    expect(send).toHaveBeenCalledTimes(1);
    const hash = db.cancellationClaim(nonce)?.tx;
    if (!hash) throw Error('missing hash');
    const proof = evidence(hash);
    const before = db.integrity();
    proof.log.topics[0] = USED;
    await expect(inspectCancellation(db, chain(proof.values), true)).rejects.toThrow(
      'INVALID_CANCELLATION',
    );
    expect(db.integrity()).toEqual(before);
    const pending = inspectCancellation(db, chain(evidence(hash).values), true);
    db.record('REVIEW_REQUIRED');
    await expect(pending).rejects.toThrow('CANCELLATION_PROOF_CHANGED');
    expect(db.status()).toMatchObject({ unresolved: true, exposure: '1000' });
  } finally {
    db.close();
  }
});
it.each([
  'removed',
  'wrong buyer',
  'wrong nonce',
  'transfer',
  'wrong token',
  'failed',
  'reorg',
  'not final',
  'disagree',
  'orphan',
  'height',
  'data',
])('rejects %s proof', async (fault) => {
  const { values, receipt, log } = evidence(tx);
  const second = evidence(tx).values;
  switch (fault) {
    case 'removed':
      log.removed = true;
      break;
    case 'wrong buyer':
      log.topics[1] = pad(p.recipient);
      break;
    case 'wrong nonce':
      log.topics[2] = tx;
      break;
    case 'transfer':
      receipt.logs.push({
        ...log,
        topics: [
          toEventSelector('Transfer(address,address,uint256)'),
          pad(p.buyer),
          pad(p.recipient),
        ],
      });
      break;
    case 'wrong token':
      Object.assign(log, { address: p.recipient });
      break;
    case 'failed':
      receipt.status = '0x0';
      break;
    case 'reorg':
      values[5] = block(14);
      break;
    case 'not final':
      values[3] = word(0);
      break;
    case 'disagree':
      values[2] = block(24);
      break;
    case 'orphan':
      log.blockHash = tx;
      break;
    case 'height':
      values[2] = block(12);
      break;
    case 'data':
      log.data = '0x01';
      break;
  }
  await expect(chain(values, second).cancelled(tx, nonce, 10n)).rejects.toThrow();
});
