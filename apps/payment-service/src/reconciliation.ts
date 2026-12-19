import type { Ledger } from '../../../packages/ledger/index.js';
import type { ChainReader } from './settlement.js';
import { check, hash32, reason } from '../../../packages/shared/index.js';

async function evidence(db: Ledger, chain: ChainReader) {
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
  return { tx, timestamp };
}

// A repeat request can inspect evidence but cannot advance accounting or delivery.
export async function inspectRepeat(db: Ledger, chain: ChainReader) {
  const status = db.status();
  if (status.state === 'RESERVED')
    return { status, confirmed: false, reason: 'UNSIGNED_RESERVATION' };
  try {
    if (!status.unresolved) {
      const tx = hash32.parse(status.tx);
      const { nonce, startBlock } = db.authorization();
      db.checkSettlement(tx, await chain.confirm(tx, nonce, startBlock));
      return { status, confirmed: true, tx };
    }
    const { tx } = await evidence(db, chain);
    return { status, confirmed: true, tx };
  } catch (error) {
    return { status, confirmed: false, reason: reason(error) };
  }
}

export async function reconcile(db: Ledger, chain: ChainReader) {
  const state = db.state();
  if (state === 'SETTLED') {
    db.deliver(null);
    return db.status();
  }
  if (!db.status().unresolved) return db.status();
  check(state !== 'RESERVED', 'UNSIGNED_RESERVATION');
  db.needsReview();
  const { tx, timestamp } = await evidence(db, chain);
  db.settled(tx, timestamp);
  db.deliver(null);
  return db.status();
}
