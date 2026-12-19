import type { Ledger } from '../../../packages/ledger/index.js';
import type { ChainReader } from './settlement.js';
import { check } from '../../../packages/shared/index.js';

export async function reconcile(db: Ledger, chain: ChainReader) {
  const state = db.state();
  if (state === 'SETTLED') {
    db.deliver(null);
    return db.status();
  }
  if (!db.status().unresolved) return db.status();
  check(state !== 'RESERVED', 'UNSIGNED_RESERVATION');
  db.needsReview();
  const a = db.authorization();
  const tx = a.hint ?? (await chain.find(a.nonce, a.startBlock));
  check(tx, 'NO_SETTLEMENT_PROOF');
  const timestamp = await chain.confirm(tx, a.nonce, a.startBlock);
  db.settled(tx, timestamp);
  db.deliver(null);
  return db.status();
}
