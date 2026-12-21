import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { Ledger } from '../../packages/ledger/index.js';
import { policy } from '../fixtures/data.js';

// Capture the real disposable connection to check its effective SQLite settings.
const connections = vi.hoisted(
  () => new Map<DatabaseSync, ConstructorParameters<typeof DatabaseSync>[1]>(),
);
vi.mock('node:sqlite', async (original) => {
  const sqlite = await original<typeof import('node:sqlite')>();
  return {
    ...sqlite,
    DatabaseSync: class extends sqlite.DatabaseSync {
      constructor(...args: ConstructorParameters<typeof DatabaseSync>) {
        super(...args);
        connections.set(this, args[1]);
      }
    },
  };
});

it('keeps schema trust and extensions disabled on the writer and read-only inspector', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-settings-'));
  const file = join(dir, 'ledger.db');
  try {
    for (const readOnly of [false, true]) {
      connections.clear();
      const ledger = new Ledger(file, policy, () => 1700000000, !readOnly, readOnly);
      try {
        expect(connections.size).toBe(1);
        for (const [db, options] of connections) {
          expect(options).toMatchObject({ allowExtension: false, readOnly });
          expect(db.prepare('PRAGMA trusted_schema').get()?.trusted_schema).toBe(0);
          expect(db.prepare('PRAGMA busy_timeout').get()?.timeout).toBe(5000);
          expect(db.prepare('PRAGMA query_only').get()?.query_only).toBe(Number(readOnly));
          if (readOnly) {
            expect(() => db.exec('CREATE TABLE unwanted(id INTEGER)')).toThrow(/readonly/i);
          } else {
            expect(db.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
            expect(db.prepare('PRAGMA synchronous').get()?.synchronous).toBe(2);
            expect(db.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
          }
        }
      } finally {
        ledger.close();
      }
    }
  } finally {
    connections.clear();
    rmSync(dir, { recursive: true, force: true });
  }
});
