// Run only on stdin in the networkless, read-only probe. No application modules or wallet.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, lstatSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const file = '/state/ledger.sqlite';
assert(lstatSync(file).isFile() && lstatSync('/journal.sqlite').isFile());
for (const ext of ['-wal', '-journal']) assert(!existsSync(file + ext));
const db = new DatabaseSync('file:/state/ledger.sqlite?immutable=1&mode=ro', {
  readOnly: true,
  allowExtension: false,
});
try {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN');
  const one = (sql) => db.prepare(sql).get();
  assert.equal(one('PRAGMA database_list').file, file);
  assert.equal(one('PRAGMA integrity_check').integrity_check, 'ok');
  assert(!one('PRAGMA foreign_key_check'));
  const { buyer, seller, halted, lastTime } = one(
    'SELECT buyer,seller,halted,lastTime FROM control WHERE id=1',
  );
  for (const a of [buyer, seller]) assert(/^0x[a-fA-F0-9]{40}$/.test(a));
  assert([0, 1].includes(halted) && Number.isSafeInteger(lastTime));
  let prev = '0'.repeat(64),
    events = 0;
  for (const e of db.prepare('SELECT seq,prev,body,hash FROM audit ORDER BY seq').iterate()) {
    assert(e.seq === ++events && e.prev === prev);
    prev = createHash('sha256')
      .update(prev + '|' + events + '|' + e.body)
      .digest('hex');
    assert.equal(prev, e.hash);
  }
  assert(events > 0);
  const { policy } = one(
    "SELECT json_extract(body,'$.policy') policy FROM audit ORDER BY seq DESC LIMIT 1",
  );
  const states = db.prepare('SELECT state,count(*) n FROM purchases GROUP BY state').all();
  const day = new Date().toISOString().slice(0, 10);
  const { used } = db
    .prepare(
      'SELECT coalesce(sum(amount),0) used FROM reservations WHERE settledDay IS NULL OR settledDay=?',
    )
    .get(day);
  const { reserved } = one('SELECT count(*) reserved FROM reservations WHERE settledDay IS NULL');
  const { pending } = one(
    'SELECT count(*) pending FROM authorizations a LEFT JOIN reservations r ON r.id=a.id WHERE r.settledDay IS NULL',
  );
  const settled = db
    .prepare('SELECT tx,amount FROM reservations WHERE settledDay IS NOT NULL')
    .all();
  console.log(
    JSON.stringify({
      buyer,
      seller,
      halted,
      events,
      policy,
      states,
      day,
      used,
      reserved,
      pending,
      settled,
      clock: Math.floor(Date.now() / 1000) >= lastTime,
    }),
  );
} finally {
  db.close();
}
