import { it, expect } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { copyLedger } from '../../scripts/ledger-copy.js';
import { Ledger } from '../../packages/ledger/index.js';
import { demoTask, nonce, policy, tx } from '../fixtures/data.js';
import { nowSec } from '../../packages/shared/index.js';
it('restores an authenticated detached snapshot without releasing uncertain spend or replacing any file', async () => {
  const root = mkdtempSync(join(tmpdir(), '402x-copy-'));
  const a = join(root, 'source.sqlite'),
    b = join(root, 'backup.sqlite'),
    c = join(root, 'recovered.sqlite');
  try {
    const db = new Ledger(a, policy, nowSec, true),
      task = demoTask();
    db.reserve(task, 'f'.repeat(64), 1000n, 5000n);
    db.beginSigning(task, nonce, nowSec() + 60, 1n);
    db.signed();
    db.submitting(task, nonce);
    db.pendingSettlement(tx);
    const proof = db.integrity();
    const copy = await copyLedger('backup', a, b, policy);
    expect(copy).toMatchObject({ ...proof, unresolved: 1 });
    db.close();
    await expect(copyLedger('restore', b, a, policy, proof.head)).rejects.toThrow(
      'DESTINATION_IN_USE',
    );
    await expect(copyLedger('restore', b, c, policy, 'bad')).rejects.toThrow('UNTRUSTED_SNAPSHOT');
    expect(existsSync(c)).toBe(false);
    expect(await copyLedger('restore', b, c, policy, proof.head)).toEqual(copy);
    const restored = new Ledger(c, policy);
    expect(restored.integrity()).toEqual(proof);
    expect(restored.status()).toMatchObject({
      unresolved: true,
      state: 'SETTLEMENT_PENDING',
      exposure: '1000',
    });
    expect(() => restored.start(demoTask())).toThrow();
    restored.close();
    writeFileSync(c, 'corrupt');
    expect(() => new Ledger(c, policy)).toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
it('enters read-only mode on SQLITE_FULL and preserves the last committed audit', () => {
  const db = new Ledger(':memory:', policy),
    proof = db.integrity();
  const raw = (db as unknown as { db: DatabaseSync }).db;
  const count = raw.prepare('PRAGMA page_count').get()?.page_count;
  raw.exec('PRAGMA max_page_count=' + Number(count));
  let failed = false;
  for (let n = 0; n < 40; n++) {
    try {
      db.record('SIMULATED_EVENT');
    } catch (e) {
      expect((e as { errcode: number }).errcode).toBe(13);
      failed = true;
      break;
    }
  }
  expect(failed).toBe(true);
  expect(db.integrity().events).toBeGreaterThanOrEqual(proof.events);
  expect(() => db.start(demoTask())).toThrow('LEDGER_READ_ONLY');
  expect(db.status().exposure).toBe('0');
  db.close();
});
