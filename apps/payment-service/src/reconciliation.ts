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
  const { hint, nonce, startBlock } = db.authorization();
  let tx = hint ?? (await chain.find(nonce, startBlock));
  check(tx, 'NO_SETTLEMENT_PROOF');
  let timestamp: number;
  try {
    timestamp = await chain.confirm(tx, nonce, startBlock);
  } catch (error) {
    // A seller can return an unrelated hash. Only a distinct, independently verified
    // transaction for the original authorization can supersede that hint.
    if (!hint) throw error;
    const found = await chain.find(nonce, startBlock);
    if (!found || found.toLowerCase() === hint.toLowerCase()) throw error;
    tx = found;
    timestamp = await chain.confirm(tx, nonce, startBlock);
  }
  db.settled(tx, timestamp);
  db.deliver(null);
  return db.status();
}
