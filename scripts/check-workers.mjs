// Exercise the compiled SQLite implementation in independent Node isolates, offline.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { config } from '../dist/packages/config/index.js';
import { Ledger } from '../dist/packages/ledger/index.js';
import { RESOURCE_ID, nowSec, reason } from '../dist/packages/shared/index.js';

const policy = config({
  ...parseEnv(readFileSync('.env.example', 'utf8')),
  EXECUTION_MODE: 'testnet',
  BUYER_PUBLIC_ADDRESS: '0x' + '1'.repeat(40),
  SELLER_PAY_TO_ADDRESS: '0x' + '2'.repeat(40),
  MAX_REQUEST_ATOMIC: '1000',
  MAX_DAILY_ATOMIC: '1000',
  APPROVAL_ABOVE_ATOMIC: '1000',
});

async function exercise(distinct) {
  const dir = mkdtempSync(join(tmpdir(), '402x-workers-'));
  const file = join(dir, 'test.sqlite');
  const workers = [];
  try {
    new Ledger(file, policy, nowSec, true).close();
    const deadline = AbortSignal.timeout(30000);
    const ready = Array.from({ length: 4 }, (_, i) => {
      // Synthetic identities exercise the shared budget without expanding the live registry.
      const purchaseId = distinct ? String(i + 1).repeat(64) : policy.purchaseId;
      const w = new Worker(new URL(import.meta.url), { workerData: { file, purchaseId }, env: {} });
      workers.push(w);
      return once(w, 'message', { signal: deadline });
    });
    await Promise.all(ready);
    const outcomes = workers.map((w) => once(w, 'message', { signal: deadline }));
    for (const w of workers) w.postMessage('reserve');
    const results = (await Promise.all(outcomes)).flat().sort();
    assert.deepEqual(results, ['DAILY_CAP', 'DAILY_CAP', 'DAILY_CAP', 'RESERVED']);
    const db = new Ledger(file, policy);
    try {
      assert.equal(db.status().remaining, '0');
      assert.equal(db.state(), distinct ? null : 'RESERVED');
      assert.equal(db.log().filter((entry) => entry.event === 'RESERVED').length, 1);
      assert.throws(() => db.authorization(), /NO_AUTHORIZATION/);
    } finally {
      db.close();
    }
    console.log('Four workers, one reservation, no signatures. Distinct identities:', distinct);
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
    rmSync(dir, { recursive: true, force: true });
  }
}
if (isMainThread) {
  await exercise(false);
  await exercise(true);
} else {
  const db = new Ledger(workerData.file, { ...policy, purchaseId: workerData.purchaseId });
  try {
    parentPort.postMessage('ready');
    await once(parentPort, 'message');
    const task = {
      taskId: randomUUID(),
      resourceId: RESOURCE_ID,
      maxAtomic: '1000',
      deadline: nowSec() + 180,
    };
    db.reserve(task, 'b'.repeat(64), 1000n, 2000n);
    parentPort.postMessage(db.state());
  } catch (e) {
    parentPort.postMessage(reason(e));
  } finally {
    db.close();
  }
}
