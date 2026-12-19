import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { purchase } from '../../apps/payment-service/src/service.js';
import { demoTask, fakeContext, plan, policy } from '../fixtures/data.js';

it('allows one signer when independent SQLite connections race for one resource', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'x402-race-'));
  const file = join(dir, 'ledger.sqlite');
  const clients = [fakeContext(policy, undefined, file), fakeContext(policy, undefined, file)];
  try {
    const attempts = await Promise.allSettled(
      clients.map((ctx) => purchase(ctx, demoTask(), plan)),
    );
    expect(attempts.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.find((r) => r.status === 'rejected')?.reason).toMatchObject({
      message: 'DUPLICATE_PURCHASE',
    });
    for (const field of ['sign', 'submit', 'settles'] as const) {
      expect(clients.reduce((sum, ctx) => sum + ctx.counts[field], 0)).toBe(1);
    }
    for (const ctx of clients) {
      expect(ctx.ledger.status()).toMatchObject({ state: 'COMPLETED', exposure: '1000' });
      expect((await purchase(ctx, demoTask(), plan)).outcome).toBe('CACHE_HIT');
    }
  } finally {
    clients.forEach((ctx) => ctx.ledger.close());
    rmSync(dir, { recursive: true, force: true });
  }
});
