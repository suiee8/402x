import { z } from 'zod';
import type { Ledger } from '../../../packages/ledger/index.js';
import { check, ID, sha256, reason } from '../../../packages/shared/index.js';
import { detached, trust } from '../../../packages/config/attestation.js';
import type { QuorumReader } from './settlement.js';
import { reconcile } from './reconciliation.js';

export function releaseStatement(db: Ledger) {
  const s = db.status(),
    a = db.authorization();
  return JSON.stringify([
    'x402-release-v1',
    84532,
    s.purchaseId,
    a.nonce,
    a.expiry,
    db.integrity().head,
  ]);
}
export async function release(
  db: Ledger,
  chain: QuorumReader,
  input: unknown,
  key = trust().operator,
) {
  const req = z
    .strictObject({ purchaseId: ID, signature: z.string().regex(/^[0-9a-f]{128}$/) })
    .parse(input);
  const status = db.status();
  check(req.purchaseId === status.purchaseId && key, 'OPERATOR_REQUIRED');
  const approval = sha256(JSON.stringify([key, req.purchaseId, req.signature]));
  if (status.state === 'RELEASED_UNSETTLED') {
    check(db.releasedApproval() === approval, 'INVALID_ATTESTATION');
    return status;
  }
  const a = db.authorization();
  const head = db.integrity().head;
  const statement = releaseStatement(db);
  detached(key, statement, req.signature);
  const claim = db.claimRelease(a.nonce, head);
  try {
    const proof = await chain.expiryProof(a.nonce, a.expiry, a.startBlock);
    db.releaseExpired(status.purchaseId, a.nonce, sha256(key), proof, claim, approval);
  } catch (error) {
    if (reason(error) !== 'NONCE_USED') throw error;
    check(db.integrity().head === claim.head, 'STALE_RELEASE');
    return await reconcile(db, chain);
  }
  return db.status();
}
