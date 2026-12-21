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
// The event chain alone cannot detect changes to the rows that enforce spending.
// Hash the small, ordered set of durable control and purchase records in the same
// transaction as each new event. No key, signature or raw delivery enters the log.
function accountingDigest(db: DatabaseSync) {
  return sha256(
    JSON.stringify([
      db.prepare('SELECT * FROM control ORDER BY id').all(),
      db.prepare('SELECT * FROM purchases ORDER BY id').all(),
      db.prepare('SELECT * FROM approvals ORDER BY id').all(),
      db.prepare('SELECT * FROM reservations ORDER BY id').all(),
      db.prepare('SELECT * FROM authorizations ORDER BY id').all(),
      db.prepare('SELECT * FROM deliveries ORDER BY id').all(),
    ]),
  );
}
export function verifyAccounting(db: DatabaseSync) {
  const head = db
    .prepare(
      "SELECT json_extract(body,'$.accountingDigest') AS digest FROM audit ORDER BY seq DESC LIMIT 1",
    )
    .get();
  check(head, 'AUDIT_EMPTY');
  if (head.digest !== null) {
    check(head.digest === accountingDigest(db), 'ACCOUNTING_MISMATCH');
    return;
  }
  // Existing installations predate the digest. Check their retained state and
  // settlement evidence without rewriting historical events or migrating stores.
  const conflict = db
    .prepare(
      `
    WITH events AS (
      SELECT seq, json_extract(body,'$.purchaseId') AS id, json_extract(body,'$.state') AS state,
        json_extract(body,'$.event') AS event, json_extract(body,'$.transaction') AS tx,
        json_extract(body,'$.amountAtomic') AS amount FROM audit
    )
    SELECT 1 FROM events e
    LEFT JOIN purchases p ON p.id=e.id
    LEFT JOIN reservations r ON r.id=e.id
    LEFT JOIN authorizations a ON a.id=e.id
    LEFT JOIN deliveries d ON d.id=e.id
    WHERE (e.seq=(SELECT max(seq) FROM events WHERE id=e.id) AND e.state IS NOT p.state)
      OR (e.event='SETTLED' AND (r.tx IS NOT e.tx OR r.settledDay IS NULL
        OR r.amount IS NOT p.amount OR CAST(r.amount AS TEXT) IS NOT e.amount OR a.id IS NULL))
      OR (e.event='COMPLETED' AND (a.sent IS NOT 1 OR d.id IS NULL OR p.state IS NOT 'COMPLETED'))
    LIMIT 1
  `,
    )
    .get();
  check(!conflict, 'ACCOUNTING_MISMATCH');
}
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
  release?: {
    nonce: string;
    expiry: number;
    block: string;
    hash: string;
    timestamp: string;
    prior: string;
    sent: boolean;
    amount: string;
    operator: string;
    approval: string;
    approvedHead: string;
    startBlock: string;
    hint: string | null;
    unused: boolean;
    cancellationTx?: string;
    witnesses: ['rpc', 'witness'];
  },
  predecessor?: string,
  cancellation?: {
    nonce: string;
    operator: string;
    approval: string;
    approvedHead: string;
    tx?: string;
  },
  scenario?: string,
) {
  check(scenario === undefined || /^case-(?:3|[5-9]|10)$/.test(scenario), 'INVALID_SCENARIO');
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
    state: release ? 'RELEASED_UNSETTLED' : (row?.state ?? null),
    release,
    cancellation,
    scenario,
    predecessor,
    accountingDigest: accountingDigest(db),
    transaction: tx === null ? null : hash32.parse(tx),
    verified: tx !== null,
  });
  const inserted = db
    .prepare('INSERT INTO audit (seq,body,prev,hash) VALUES (?,?,?,?)')
    .run(events + 1, body, head, sha256(head + '|' + (events + 1) + '|' + body));
  check(inserted.changes === 1, 'AUDIT_INTEGRITY');
}
