// Fresh installations only. This container sees public configuration and the two empty stores.
import { existsSync, readFileSync } from 'node:fs';
import { SellerJournal } from '../apps/seller/src/facilitator.js';
import { Ledger } from '../packages/ledger/index.js';
import { check, nowSec, parseJson, requireIsolation } from '../packages/shared/index.js';
import { config } from '../packages/config/index.js';

try {
  process.umask(0o077);
  requireIsolation();
  const policy = config(parseJson(readFileSync(0, 'utf8')));
  check(policy.mode === 'dry-run' && !policy.liveOptIn, 'INVALID_MODE');
  const buyer = '/state/ledger.sqlite';
  const seller = '/seller-state/journal.sqlite';
  check(!existsSync(buyer) && !existsSync(seller), 'EXISTING_STATE');
  new Ledger(buyer, policy, nowSec, true).close();
  new SellerJournal(seller, true).close();
} catch {
  process.stderr.write('State initialization failed. Inspect the original Docker engine.\n');
  process.exitCode = 1;
}
