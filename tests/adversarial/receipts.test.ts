import { numberToHex, pad } from 'viem';
import { expect, it } from 'vitest';
import {
  TRANSFER,
  USED,
  verifyReceipt,
  settlementHash,
} from '../../apps/payment-service/src/settlement.js';
import { TOKEN } from '../../packages/config/index.js';
import { buyer, encode, nonce, paid, policy, result, seller, tx } from '../fixtures/data.js';

const transfer = {
  address: TOKEN,
  topics: [TRANSFER, pad(buyer.address), pad(seller)],
  data: numberToHex(1000n, { size: 32 }),
};
const used = { address: TOKEN, topics: [USED, pad(buyer.address), nonce], data: '0x' };
const receipt = {
  status: '0x1',
  transactionHash: tx,
  blockNumber: '0x42',
  blockHash: nonce,
  logs: [transfer, used],
};
it('binds both USDC events to the exact authorization and transaction', () => {
  expect(verifyReceipt(receipt, policy, tx, nonce)).toEqual({ height: 66n, hash: nonce });
});
it.each([
  { status: '0x0' },
  { transactionHash: nonce },
  { logs: [] },
  { logs: [used] },
  { logs: [transfer] },
  { logs: [transfer, transfer, used] },
  { logs: [transfer, used, used] },
  { logs: [transfer, { ...used, address: seller }] },
  { logs: [{ ...transfer, removed: true }, used] },
  { logs: [{ ...transfer, transactionHash: nonce }, used] },
  { logs: [transfer, { ...used, blockHash: tx }] },
  { logs: [transfer, { ...used, blockNumber: '0x43' }] },
  { blockHash: '0x' + '0'.repeat(64) },
  { logs: [{ ...transfer, topics: [TRANSFER, pad(buyer.address), pad(TOKEN)] }, used] },
  { logs: [{ ...transfer, data: numberToHex(1001n, { size: 32 }) }, used] },
  { logs: [transfer, { ...used, topics: [USED, pad(buyer.address), tx] }] },
])('rejects incorrect or ambiguous on-chain evidence %#', (change) => {
  expect(() => verifyReceipt({ ...receipt, ...change }, policy, tx, nonce)).toThrow();
});
it('rejects a placeholder transaction even when the RPC repeats it', () => {
  const zero = numberToHex(0, { size: 32 });
  expect(() => verifyReceipt({ ...receipt, transactionHash: zero }, policy, zero, nonce)).toThrow();
});
it.each([
  { payer: seller },
  { success: false },
  { amount: '999' },
  { amount: 1000 },
  { network: 'eip155:8453' },
  { transaction: '0x' + '0'.repeat(64) },
])('rejects a misleading facilitator response %#', (change) => {
  const headers = { 'payment-response': encode({ ...result(), ...change }) };
  expect(() => settlementHash({ ...paid(), headers }, policy)).toThrow();
});
