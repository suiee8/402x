import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Policy } from '../config/index.js';
import { NETWORK, TOKEN } from '../config/index.js';
import { check, ENDPOINT, RESOURCE_ID, sha256, hash32 } from '../shared/index.js';

export function utcDay(now: number) {
  return new Date(now * 1000).toISOString().slice(0, 10);
}
export function exposure(db: DatabaseSync, now: number): bigint {
  const r = db
    .prepare(
      'SELECT coalesce(sum(amount),0) AS n FROM reservations WHERE settledDay IS NULL OR settledDay=?',
    )
    .get(utcDay(now));
  check(typeof r?.n === 'number' && Number.isSafeInteger(r.n) && r.n >= 0, 'CORRUPT_BUDGET');
  return BigInt(r.n);
}
const genesis = '0'.repeat(64);
export function verifyAudit(db: DatabaseSync) {
  let prev = genesis,
    seq = 0;
  for (const r of db.prepare('SELECT * FROM audit ORDER BY seq').iterate()) {
    check(
      r.seq === seq + 1 &&
        r.prev === prev &&
        typeof r.body === 'string' &&
        r.hash === sha256(prev + '|' + r.seq + '|' + r.body),
      'AUDIT_INTEGRITY',
    );
    prev = r.hash;
    seq++;
  }
  return { events: seq, head: prev };
}
export function append(
  db: DatabaseSync,
  p: Policy,
  now: number,
  event: string,
  taskId: string | null = null,
  tx: string | null = null,
) {
  check(/^[A-Z][A-Z0-9_]{1,63}$/.test(event), 'UNSAFE_AUDIT_REASON');
  check(taskId === null || /^[a-f0-9-]{36}$/.test(taskId), 'INVALID_TASK_ID');
  const { events, head } = verifyAudit(db);
  const remaining = p.day - exposure(db, now);
  const row = db.prepare('SELECT state FROM purchases WHERE id=?').get(p.purchaseId);
  const auth = db.prepare('SELECT authorized,consumed FROM approvals WHERE id=?').get(p.purchaseId);
  const body = JSON.stringify({
    id: randomUUID(),
    time: new Date(now * 1000).toISOString(),
    event,
    taskId,
    purchaseId: p.purchaseId,
    resourceId: RESOURCE_ID,
    endpoint: ENDPOINT,
    reason: event,
    policyVersion: p.policyVersion,
    policy: p.digest,
    network: NETWORK,
    asset: TOKEN,
    payTo: p.recipient,
    amountAtomic: p.price.toString(),
    remainingAtomic: remaining.toString(),
    approval: auth
      ? auth.consumed
        ? 'CONSUMED'
        : auth.authorized
          ? 'APPROVED'
          : 'PENDING'
      : 'NONE',
    state: row?.state ?? null,
    transaction: tx === null ? null : hash32.parse(tx),
    verified: tx !== null,
  });
  db.prepare('INSERT INTO audit (seq,body,prev,hash) VALUES (?,?,?,?)').run(
    events + 1,
    body,
    head,
    sha256(head + '|' + (events + 1) + '|' + body),
  );
}
