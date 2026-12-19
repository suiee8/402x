import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { it, expect } from 'vitest';
import { Ledger } from '../../packages/ledger/index.js';
import { GuardError, nowSec } from '../../packages/shared/index.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { reconcile } from '../../apps/payment-service/src/reconciliation.js';
import {
  demoTask,
  fakeContext,
  challenge,
  plan,
  policy,
  paid,
  tx,
  nonce,
} from '../fixtures/data.js';

it.each(['discovery', 'reserved', 'signing intent rollback', 'confirmed before accounting'])(
  'reopens after interruption at %s',
  async (phase) => {
    const dir = mkdtempSync(join(tmpdir(), '402x-interrupt-')),
      file = join(dir, 'db');
    const ctx = fakeContext(policy, nowSec, file),
      t = demoTask();
    try {
      const db = ctx.ledger;
      db.start(t);
      if (phase !== 'discovery') db.reserve(t, 'a'.repeat(64), 1000n, 2000n);
      if (phase === 'signing intent rollback') {
        const raw = new DatabaseSync(file);
        try {
          raw.exec(
            "CREATE TRIGGER abort_intent BEFORE INSERT ON audit WHEN NEW.body LIKE '%SIGNING%' BEGIN SELECT RAISE(ABORT,'LOG_FAILED'); END;",
          );
          expect(() => db.beginSigning(t, nonce, nowSec() + 60, 5n)).toThrow('LOG_FAILED');
        } finally {
          raw.close();
        }
      }
      if (phase === 'confirmed before accounting') {
        db.beginSigning(t, nonce, nowSec() + 60, 5n);
        db.signed();
        db.submitting(t, nonce);
        db.pendingSettlement(tx);
        await ctx.chain.confirm(tx, nonce, 5n);
      }
      db.close();
      ctx.ledger = new Ledger(file, policy);
      if (phase === 'discovery') {
        expect(ctx.ledger.status()).toMatchObject({ state: null, exposure: '0' });
      } else if (phase === 'confirmed before accounting') {
        await expect(reconcile(ctx.ledger, ctx.chain)).resolves.toMatchObject({
          state: 'PAID_DELIVERY_FAILED',
          tx,
        });
        expect(ctx.counts.settles).toBe(2);
      } else {
        expect(() => ctx.ledger.authorization()).toThrow('NO_AUTHORIZATION');
        await expect(reconcile(ctx.ledger, ctx.chain)).rejects.toThrow('UNSIGNED_RESERVATION');
        await expect(purchase(ctx, t, plan)).rejects.toThrow('DUPLICATE_PURCHASE');
        ctx.ledger.cancel();
        expect(ctx.ledger.status().exposure).toBe('0');
      }
      expect(ctx.counts).toMatchObject({ sign: 0, submit: 0 });
    } finally {
      ctx.ledger.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

it.each(['second 402', 'transport loss', 'invalid delivery', 'missing receipt'])(
  'does not sign again following %s',
  async (fault) => {
    const ctx = fakeContext(),
      send = ctx.net;
    const canary = 'untrusted-canary-do-not-retry';
    let secretSeen = false;
    ctx.net = async (route, args) => {
      const reply = await send(route, args);
      if (!args?.authorization) return reply;
      secretSeen = JSON.stringify(ctx.ledger.log()).includes(args.authorization);
      if (fault === 'second 402') return challenge();
      if (fault === 'transport loss') throw new Error(canary);
      if (fault === 'invalid delivery')
        return { ...paid(), body: JSON.stringify({ action: canary }) };
      return { status: 200, headers: {}, body: canary };
    };
    try {
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow(
        /SETTLEMENT_UNCONFIRMED|INVALID_SCHEMA|INTERNAL_ERROR/,
      );
      const settled = fault === 'invalid delivery';
      expect(ctx.ledger.status()).toMatchObject({
        state: settled ? 'PAID_DELIVERY_FAILED' : 'SETTLEMENT_UNKNOWN',
        unresolved: !settled,
        exposure: '1000',
      });
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('DUPLICATE_PURCHASE');
      expect(ctx.counts).toMatchObject({ sign: 1, submit: 1, settles: settled ? 1 : 0 });
      expect(secretSeen).toBe(false);
      expect(JSON.stringify(ctx.ledger.log())).not.toContain(canary);
      expect(ctx.ledger.alerts().length).toBeGreaterThan(0);
    } finally {
      ctx.ledger.close();
    }
  },
);

it.each(['TRANSPORT_FAILURE', 'CONNECT_TIMEOUT', 'INVALID_MIME'])(
  'bounds unsigned retries for %s',
  async (code) => {
    const ctx = fakeContext(),
      send = ctx.net;
    let reads = 0;
    ctx.net = async (route) => {
      if (route === 'paid') {
        reads++;
        throw new GuardError(code);
      }
      return send(route);
    };
    try {
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow(code);
      expect(reads).toBe(code === 'INVALID_MIME' ? 1 : 2);
      expect(ctx.counts).toMatchObject({ sign: 0, submit: 0, settles: 0 });
    } finally {
      ctx.ledger.close();
    }
  },
);

it('releases only an unsigned reservation after a local wallet error', async () => {
  const ctx = fakeContext();
  ctx.wallet = () => {
    throw new GuardError('WALLET_MISMATCH');
  };
  try {
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('WALLET_MISMATCH');
    expect(ctx.ledger.status()).toMatchObject({ state: 'FAILED_BEFORE_SIGNING', exposure: '0' });
    expect(ctx.counts.sign).toBe(0);
  } finally {
    ctx.ledger.close();
  }
});
