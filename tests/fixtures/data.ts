import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { config, NETWORK, TOKEN } from '../../packages/config/index.js';
import { RESOURCE_ID, ENDPOINT, MIME, nowSec } from '../../packages/shared/index.js';
import { Ledger } from '../../packages/ledger/index.js';
import type { Wallet } from '../../apps/payment-service/src/signer.js';
import { declared, DESCRIPTION } from '../../apps/payment-service/src/challenge.js';
import { dataset, listing } from '../../apps/seller/src/resources.js';
import type { ChainReader } from '../../apps/payment-service/src/settlement.js';
import { type Transport } from '../../packages/network/index.js';

export const buyer = privateKeyToAccount(generatePrivateKey());
export const seller = privateKeyToAccount(generatePrivateKey()).address;
export const env = {
  ...parseEnv(readFileSync('.env.example', 'utf8')),
  EXECUTION_MODE: 'testnet',
  BUYER_PUBLIC_ADDRESS: buyer.address,
  SELLER_PAY_TO_ADDRESS: seller,
};
export const policy = config(env);
export const plan = { action: 'purchase_registered_resource', resourceId: RESOURCE_ID };
export const demoTask = (now = nowSec()) => ({
  taskId: randomUUID(),
  resourceId: RESOURCE_ID,
  maxAtomic: '1000',
  deadline: now + 180,
});
export const tx = ('0x' + 'f1'.repeat(32)) as `0x${string}`;
export const nonce = ('0x' + 'a4'.repeat(32)) as `0x${string}`;
export const encode = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64');
export const offer = () => ({
  x402Version: 2,
  resource: { url: ENDPOINT, description: DESCRIPTION, mimeType: MIME },
  accepts: [
    {
      scheme: 'exact',
      network: NETWORK,
      asset: TOKEN,
      amount: '1000',
      payTo: seller,
      maxTimeoutSeconds: 60,
      extra: { name: 'USDC', version: '2' },
    },
  ],
  extensions: declared(),
});
export const challenge = (raw: unknown = offer()) => ({
  status: 402,
  headers: { 'payment-required': encode(raw) },
  body: '{}',
});
export const result = () => ({
  success: true,
  network: NETWORK,
  transaction: tx,
  payer: buyer.address,
  amount: '1000',
});
export const paid = () => ({
  status: 200,
  headers: { 'payment-response': encode(result()) },
  body: JSON.stringify(dataset),
});
export function simulatedFacilitator(calls: string[]): Transport {
  return async (route) => {
    calls.push(route);
    if (route === 'supported') {
      const kinds = [{ network: NETWORK, scheme: 'exact', x402Version: 2 }];
      return { status: 200, headers: {}, body: JSON.stringify({ kinds }) };
    }
    if (route !== 'verify' && route !== 'settle') throw new Error('Unexpected facilitator route');
    const reply = route === 'verify' ? { isValid: true, payer: buyer.address } : result();
    return { status: 200, headers: {}, body: JSON.stringify(reply) };
  };
}
export function fakeContext(p = policy, clock = nowSec, file = ':memory:') {
  const ledger = new Ledger(file, p, clock, true);
  const counts = { sign: 0, submit: 0, reads: 0, settles: 0 };
  const chain: ChainReader = {
    preflight: async () => ({ balance: 20000000n, height: 10n }),
    confirm: async () => {
      counts.settles++;
      return clock();
    },
    unused: async () => true,
    find: async () => tx,
  };
  const net: Transport = async (route, opts) => {
    if (route === 'catalog') return { status: 200, headers: {}, body: JSON.stringify(listing) };
    if (route !== 'paid') throw new Error('Unexpected route');
    if (opts?.authorization) {
      counts.submit++;
      return paid();
    }
    counts.reads++;
    return challenge();
  };
  return {
    policy: p,
    ledger,
    clock,
    net,
    counts,
    chain,
    wallet: (): Wallet => ({
      address: buyer.address,
      signTypedData: async (input) => {
        counts.sign++;
        return buyer.signTypedData(input);
      },
    }),
  };
}
