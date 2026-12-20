import { it, expect } from 'vitest';
import { config } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import { evaluate } from '../../packages/policy/index.js';
import { validateChallenge } from '../../apps/payment-service/src/challenge.js';
import { nowSec } from '../../packages/shared/index.js';
import { demoTask, env, policy, offer, challenge, buyer } from '../fixtures/data.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

it('an active hold precedes consumption, inserts and audit writes for a different purchase', () => {
  const dir = mkdtempSync(join(tmpdir(), 'approval-hold-')),
    file = join(dir, 'test.sqlite');
  const p = config({ ...env, APPROVAL_ABOVE_ATOMIC: '0' });
  const a = new Ledger(file, p, nowSec, true),
    b = new Ledger(file, { ...policy, purchaseId: 'a'.repeat(64) });
  const c = new Ledger(file, { ...p, purchaseId: 'c'.repeat(64) });
  try {
    const t = demoTask(),
      q = 'b'.repeat(64);
    expect(a.reserve(t, q, 1000n, 5000n)).toBe(false);
    a.approve(a.pending()?.binding ?? '');
    expect(b.reserve(demoTask(), q, 1000n, 5000n)).toBe(true);
    const before = a.integrity(),
      pending = a.pending();
    expect(pending?.authorized).toBe(true);
    expect(() => a.reserve(t, q, 1000n, 5000n)).toThrow('ACTIVE_RESERVATION');
    expect(() => c.reserve(demoTask(), q, 1000n, 5000n)).toThrow('ACTIVE_RESERVATION');
    expect(c.state()).toBeNull();
    expect(c.pending()).toBeNull();
    expect(a.pending()).toEqual(pending);
    expect(a.integrity()).toEqual(before);
    b.cancel();
    expect(a.reserve(t, q, 1000n, 5000n)).toBe(true);
    expect(a.pending()).toBeNull();
  } finally {
    a.close();
    b.close();
    c.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it.each(['', '1.0', '1e3', '0', '-1', '0x1', '1'.repeat(80), 'NaN'])(
  'rejects malformed task cap %s with a guard code',
  (maxAtomic) => {
    expect(() =>
      evaluate(policy, { ...demoTask(), maxAtomic }, 0n, 1000n, 1000n, nowSec()),
    ).toThrow(expect.objectContaining({ code: 'INVALID_TASK_AMOUNT' }));
  },
);
it('rejects malicious second terms and every widened profile field', () => {
  const req = offer(),
    first = req.accepts[0];
  const check = (accepts: unknown[]) =>
    validateChallenge(challenge({ ...req, accepts }), policy, nowSec());
  expect(() => check([first])).not.toThrow();
  expect(() => check([first, { ...first, payTo: buyer.address }])).toThrow();
  for (const patch of [
    { network: 'eip155:8453' },
    { scheme: 'upto' },
    { maxTimeoutSeconds: 59 },
    { unknown: true },
    { extra: { name: 'USD Coin', version: '2' } },
    { extra: { name: 'USDC', version: '1' } },
    { extra: { name: 'USDC', version: '2', unknown: true } },
  ])
    expect(() => check([{ ...first, ...patch }])).toThrow();
});
