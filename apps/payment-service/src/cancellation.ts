import { keccak256 } from 'viem';
import { createPublicKey } from 'node:crypto';
import { z } from 'zod';
import { DOMAIN, type Policy } from '../../../packages/config/index.js';
import { detached, trust } from '../../../packages/config/attestation.js';
import type { Ledger } from '../../../packages/ledger/index.js';
import type { Transport } from '../../../packages/network/index.js';
import { check, ID, parseJson, sha256 } from '../../../packages/shared/index.js';
import { gasTerms } from './cancel-transaction.js';
import { cancellationWallet } from './signer.js';
import type { QuorumReader } from './settlement.js';

export function cancellationAuthority() {
  const { operator, policy, anchor } = trust();
  check(operator && policy && anchor, 'OPERATOR_REQUIRED');
  const identities = [operator, policy, anchor].map((pem) => {
    const key = createPublicKey(pem);
    check(key.asymmetricKeyType === 'ed25519', 'PUBLIC_KEY_REQUIRED');
    return key.export({ format: 'der', type: 'spki' }).toString('hex');
  });
  check(new Set(identities).size === 3, 'INDEPENDENT_KEYS_REQUIRED');
  return operator;
}

export function cancellationStatement(db: Ledger, p: Policy) {
  const { nonce, expiry, startBlock } = db.authorization(),
    head = db.integrity().head;
  db.checkCancellation(nonce, head);
  check(!db.cancellationClaim(nonce), 'CANCELLATION_CLAIMED');
  return JSON.stringify(
    [
      'x402-cancel-v1',
      'CancelAuthorization(address authorizer,bytes32 nonce)',
      DOMAIN,
      p.buyer,
      p.recipient,
      p.purchaseId,
      p.digest,
      nonce,
      expiry,
      String(startBlock),
      head,
      gasTerms,
      'L1 fee additional; dedicated wallet balance at most 1000000000000000 wei',
    ],
    (_, value) => (typeof value === 'bigint' ? String(value) : value),
  );
}

export async function submitCancellation(
  db: Ledger,
  p: Policy,
  chain: QuorumReader,
  net: Transport,
  input: unknown,
  verifyPolicy: () => void,
) {
  check(p.mode === 'testnet' && p.liveOptIn, 'LIVE_TEST_DISABLED');
  const req = z
    .strictObject({ purchaseId: ID, signature: z.string().regex(/^[0-9a-f]{128}$/) })
    .parse(input);
  const operator = cancellationAuthority();
  check(req.purchaseId === p.purchaseId, 'OPERATOR_REQUIRED');
  verifyPolicy();
  const { nonce, startBlock } = db.authorization(),
    head = db.integrity().head;
  const statement = cancellationStatement(db, p);
  detached(operator, statement, req.signature);
  await chain.cancellationReady(nonce, startBlock);
  verifyPolicy();
  const claimed = db.claimCancellation(nonce, head, sha256(operator), sha256(req.signature));
  const guard = () => {
    verifyPolicy();
    db.checkCancellation(nonce, claimed);
  };
  guard();
  const raw = await cancellationWallet(p, db, claimed)(guard);
  guard();
  // Keep the hash even on timeout or process death. A retry must never rebroadcast.
  const tx = keccak256(raw);
  const committed = db.commitCancellation(nonce, claimed, tx);
  verifyPolicy();
  db.checkCancellation(nonce, committed);
  const r = await net('rpc', {
    payload: { jsonrpc: '2.0', id: 1, method: 'eth_sendRawTransaction', params: [raw] },
  });
  check(
    r.status === 200 &&
      z
        .strictObject({ jsonrpc: z.literal('2.0'), id: z.literal(1), result: z.literal(tx) })
        .safeParse(parseJson(r.body, 8192)).success,
    'CANCELLATION_UNCERTAIN',
  );
  return { outcome: 'CANCELLATION_SUBMITTED', tx, status: db.status() };
}

export async function inspectCancellation(db: Ledger, chain: QuorumReader, apply = false) {
  const head = db.integrity().head,
    { nonce, startBlock, expiry } = db.authorization();
  const claim = db.cancellationClaim(nonce);
  check(claim?.tx, 'NO_CANCELLATION');
  const proof = await chain.cancelled(claim.tx, nonce, startBlock);
  check(head === db.integrity().head, 'CANCELLATION_PROOF_CHANGED');
  if (apply) db.releaseCancelled(nonce, head, proof);
  return {
    tx: proof.tx,
    block: String(proof.number),
    hash: proof.hash,
    confirmed: true,
    beforeExpiry: proof.timestamp < BigInt(expiry),
    applied: apply,
    status: db.status(),
  };
}
