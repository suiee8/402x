import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { numberToHex, pad } from 'viem';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { reconcile } from '../../apps/payment-service/src/reconciliation.js';
import { purchase } from '../../apps/payment-service/src/service.js';
import { BaseReader, TRANSFER, USED } from '../../apps/payment-service/src/settlement.js';
import { SellerJournal } from '../../apps/seller/src/facilitator.js';
import { sellerApp } from '../../apps/seller/src/routes.js';
import { CHAIN, config, TOKEN } from '../../packages/config/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import { GuardError, nowSec } from '../../packages/shared/index.js';
import {
  demoTask,
  encode,
  env,
  fakeContext,
  plan,
  policy,
  result,
  simulatedFacilitator,
  tx,
} from '../fixtures/data.js';
import { localTLS } from '../fixtures/local.js';

const wrongTx = '0x' + 'fa'.repeat(32);
const dry = config({ ...env, EXECUTION_MODE: 'dry-run' });

it('does not retry a rejected transaction when the nonce lookup only changes its case', async () => {
  const ctx = fakeContext();
  try {
    ctx.chain.confirm = async () => {
      throw new GuardError('WRONG_TRANSFER');
    };
    await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('WRONG_TRANSFER');
    const confirm = vi.spyOn(ctx.chain, 'confirm');
    ctx.chain.find = async () => `0x${tx.slice(2).toUpperCase()}`;
    await expect(reconcile(ctx.ledger, ctx.chain)).rejects.toThrow('WRONG_TRANSFER');
    expect(confirm).toHaveBeenCalledOnce();
    expect(ctx.ledger.status()).toMatchObject({ unresolved: true, tx: null, exposure: '1000' });
  } finally {
    ctx.ledger.close();
  }
});

// Exercise the production receipt verifier against a local, deterministic RPC transport.
function simulatedChain(nonce: string, mined: number) {
  const proof = { indexed: false, consumed: false };
  const block = { number: '0xb', hash: tx, timestamp: numberToHex(mined) };
  const buyer = pad(policy.buyer);
  const reader = new BaseReader(
    async (route, options) => {
      expect(route).toBe('rpc');
      const { id, method, params } = z
        .object({ id: z.number(), method: z.string(), params: z.array(z.unknown()) })
        .parse(options?.payload);
      function response() {
        switch (method) {
          case 'eth_chainId':
            return numberToHex(CHAIN);
          case 'eth_getBlockByNumber':
            return params[0] === 'latest' ? { ...block, number: '0xc' } : block;
          case 'eth_getLogs':
            expect(params).toEqual([
              { address: TOKEN, topics: [USED, buyer, nonce], fromBlock: '0xa', toBlock: '0xc' },
            ]);
            return proof.indexed ? [{ transactionHash: tx }] : [];
          case 'eth_getTransactionReceipt':
            return {
              status: '0x1',
              transactionHash: params[0],
              blockNumber: block.number,
              blockHash: block.hash,
              logs: [
                {
                  address: TOKEN,
                  topics: [TRANSFER, buyer, pad(policy.recipient)],
                  data: numberToHex(policy.price, { size: 32 }),
                },
                {
                  address: TOKEN,
                  topics: [USED, buyer, params[0] === tx ? nonce : wrongTx],
                  data: '0x',
                },
              ],
            };
          case 'eth_call':
            return numberToHex(proof.consumed ? 1 : 0, { size: 32 });
          default:
            throw new Error('Unexpected RPC method');
        }
      }
      const body = JSON.stringify({ jsonrpc: '2.0', id, result: response() });
      return { status: 200, headers: {}, body };
    },
    dry,
    () => mined,
  );
  return { reader, proof };
}

it.each(['lost response', 'wrong transaction hint'])(
  'recovers after a %s and keeps the reservation locked until settlement is proven',
  async (incident) => {
    const dir = mkdtempSync(join(tmpdir(), 'x402-incident-'));
    const buyerFile = join(dir, 'buyer.sqlite');
    const sellerFile = join(dir, 'seller.sqlite');
    const ctx = fakeContext(policy, nowSec, buyerFile);
    let journal = new SellerJournal(sellerFile, true);
    let server: Awaited<ReturnType<typeof localTLS>> | undefined;
    const calls: string[] = [];
    try {
      const app = await sellerApp(policy, simulatedFacilitator(calls), journal);
      server = await localTLS(app);
      const send = server.send;
      ctx.net = async (route, options) => {
        const reply = await send(route, options);
        if (!options?.authorization) return reply;
        ctx.counts.submit++;
        if (incident === 'lost response') throw new GuardError('TRANSPORT_FAILURE');
        reply.headers['payment-response'] = encode({ ...result(), transaction: wrongTx });
        return reply;
      };
      ctx.chain.confirm = async (hash, nonce, start) =>
        simulatedChain(nonce, nowSec()).reader.confirm(hash, nonce, start);
      const failure = incident === 'lost response' ? 'TRANSPORT_FAILURE' : 'WRONG_AUTHORIZATION';
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow(failure);
      expect(ctx.ledger.state()).toBe('SETTLEMENT_UNKNOWN');
      ctx.ledger.stop();
      server.close();
      server = undefined;
      journal.close();
      ctx.ledger.close();

      // Reopen both stores. No seller, signing service or external RPC is needed for recovery.
      journal = new SellerJournal(sellerFile);
      ctx.policy = dry;
      ctx.ledger = new Ledger(buyerFile, dry);
      const db = ctx.ledger;
      const { nonce } = db.authorization();
      expect(() => journal.admit(nonce, policy)).toThrow('SELLER_REPLAY');
      const { reader, proof } = simulatedChain(nonce, nowSec());
      const locked = { halted: true, unresolved: true, exposure: '1000', tx: null };
      expect(db.status()).toMatchObject(locked);
      await expect(reconcile(db, reader)).rejects.toThrow(
        incident === 'lost response' ? 'NO_SETTLEMENT_PROOF' : 'WRONG_AUTHORIZATION',
      );
      proof.indexed = true;
      await expect(reconcile(db, reader)).rejects.toThrow('UNCONSUMED_NONCE');
      expect(db.status()).toMatchObject({ ...locked, state: 'RECONCILIATION_REQUIRED' });
      expect(() => db.cancel()).toThrow('CANNOT_CANCEL');
      expect(() => db.resume()).toThrow('RECONCILIATION_REQUIRED');

      proof.consumed = true;
      const recovered = await reconcile(db, reader);
      expect(recovered).toMatchObject({
        halted: true,
        unresolved: false,
        state: 'PAID_DELIVERY_FAILED',
        tx,
        exposure: '1000',
      });
      expect(await reconcile(db, reader)).toEqual(recovered);
      expect(db.cached()).toBeNull();
      db.resume();
      await expect(purchase(ctx, demoTask(), plan)).rejects.toThrow('DUPLICATE_PURCHASE');
      const events = db.log().map((row) => z.object({ event: z.string() }).parse(row).event);
      for (const name of ['SIGNED', 'SUBMITTING', 'SETTLED', 'EMERGENCY_STOP', 'OPERATOR_RESUME'])
        expect(events.filter((event) => event === name)).toHaveLength(1);
      expect(ctx.counts).toMatchObject({ sign: 1, submit: 1 });
      expect(calls).toEqual(['supported', 'verify', 'settle']);
    } finally {
      server?.close();
      journal.close();
      ctx.ledger.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
