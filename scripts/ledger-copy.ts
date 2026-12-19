// Detached filesystem snapshots only. No restore into a running installation.
import { DatabaseSync, backup } from 'node:sqlite';
import {
  existsSync,
  statSync,
  lstatSync,
  openSync,
  closeSync,
  chmodSync,
  unlinkSync,
  linkSync,
  readFileSync,
  fsyncSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { verifyAudit, verifyAccounting } from '../packages/audit/index.js';
import { check, reason } from '../packages/shared/index.js';
import { publicConfig } from './operator.js';
import type { Policy } from '../packages/config/index.js';

function inspect(db: DatabaseSync, p: Policy) {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON');
  check(
    db.prepare('pragma integrity_check').get()?.integrity_check === 'ok' &&
      !db.prepare('PRAGMA foreign_key_check').get(),
    'LEDGER_CORRUPT',
  );
  const row = db.prepare('SELECT * FROM control WHERE id=1').get();
  check(
    row?.version === 1 && row.buyer === p.buyer && row.seller === p.recipient,
    'LEDGER_BINDING',
  );
  const audit = verifyAudit(db);
  verifyAccounting(db);
  return {
    ...audit,
    unresolved: db.prepare('SELECT count(*) n FROM reservations WHERE settledDay IS NULL').get()?.n,
  };
}
export async function copyLedger(
  action: string,
  source: string,
  destination: string,
  p: Policy,
  head?: string,
) {
  check(action === 'backup' || action === 'restore', 'INVALID_ACTION');
  check(
    source.endsWith('.sqlite') && destination.endsWith('.sqlite') && lstatSync(source).isFile(),
    'INVALID_SNAPSHOT',
  );
  const empty = () => ['', '-wal', '-shm', '-journal'].every((s) => !existsSync(destination + s));
  check(empty() && resolve(destination) !== resolve('/state/ledger.sqlite'), 'DESTINATION_IN_USE');
  const tmp = destination + '.' + randomUUID() + '.sqlite';
  const db = new DatabaseSync(source, { readOnly: true, allowExtension: false });
  let created = false;
  try {
    db.exec('BEGIN');
    const before = inspect(db, p);
    check(action === 'backup' || head === before.head, 'UNTRUSTED_SNAPSHOT');
    const fd = openSync(tmp, 'wx', 0o600);
    created = true;
    closeSync(fd);
    await backup(db, tmp);
    db.exec('COMMIT');
    const clone = new DatabaseSync(tmp, { readOnly: true, allowExtension: false });
    try {
      const after = inspect(clone, p);
      check(JSON.stringify(before) === JSON.stringify(after), 'COPY_MISMATCH');
    } finally {
      clone.close();
    }
    check(statSync(tmp).size > 0 && empty(), 'DESTINATION_IN_USE');
    chmodSync(tmp, 0o600);
    const sync = openSync(tmp, 'r+');
    try {
      fsyncSync(sync);
    } finally {
      closeSync(sync);
    }
    linkSync(tmp, destination);
    return before;
  } finally {
    db.close();
    if (created)
      for (const suffix of ['', '-shm', '-wal'])
        if (existsSync(tmp + suffix)) unlinkSync(tmp + suffix);
  }
}
if (import.meta.main) {
  try {
    const [op, from, to, head] = process.argv.slice(2);
    check(op && from && to, 'EXPECTED_SOURCE_AND_NEW_DESTINATION');
    const { p } = publicConfig(readFileSync('.env', 'utf8'), process.env, true);
    console.log(JSON.stringify(await copyLedger(op, from, to, p, head)));
  } catch (e) {
    console.error('Snapshot refused. Keep the original stores. ' + reason(e));
    process.exitCode = 1;
  }
}
