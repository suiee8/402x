import { encodeAbiParameters, keccak256, numberToHex, pad, parseAbiParameters, toHex } from 'viem';
import { ZodError } from 'zod';
import { afterEach, expect, it, vi } from 'vitest';
import { x402HTTPClient } from '@x402/fetch';
import {
  BaseReader,
  TRANSFER,
  USED,
  verifyReceipt,
  settlementHash,
} from '../../apps/payment-service/src/settlement.js';
import { TOKEN } from '../../packages/config/index.js';
import {
  buyer,
  challenge,
  encode,
  nonce,
  paid,
  policy,
  result,
  seller,
  tx,
} from '../fixtures/data.js';

// Exercise unexpected SDK return types without changing any RPC response bytes.
const decoderFaults = vi.hoisted(() => new Map<string, unknown>());
vi.mock('viem', async (original) => {
  const sdk = await original<typeof import('viem')>();
  return {
    ...sdk,
    decodeFunctionResult(input: Parameters<typeof sdk.decodeFunctionResult>[0]) {
      const name = input.functionName;
      if (name && decoderFaults.has(name)) return decoderFaults.get(name);
      return sdk.decodeFunctionResult(input);
    },
  };
});
afterEach(() => {
  decoderFaults.clear();
});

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
it.each([' 0x42', '0x42 ', '0x042', '0x' + 'f'.repeat(65)])(
  'rejects noncanonical receipt height %j before integer conversion',
  (blockNumber) => {
    expect(() => verifyReceipt({ ...receipt, blockNumber }, policy, tx, nonce)).toThrow(ZodError);
  },
);
// Build the USDC domain independently of the reader's EIP-712 field list.
const separator = keccak256(
  encodeAbiParameters(parseAbiParameters('bytes32, bytes32, bytes32, uint256, address'), [
    keccak256(
      toHex('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'),
    ),
    keccak256(toHex('USDC')),
    keccak256(toHex('2')),
    84532n,
    TOKEN,
  ]),
);
function preflight(code: string) {
  const responses = [
    numberToHex(84532),
    code,
    numberToHex(6, { size: 32 }),
    encodeAbiParameters([{ type: 'string' }], ['USDC']),
    encodeAbiParameters([{ type: 'string' }], ['2']),
    separator,
    numberToHex(5000, { size: 32 }),
    { number: '0xabc', hash: tx, timestamp: '0x64' },
  ];
  return new BaseReader(
    async (_route, opts) => {
      const { id } = opts?.payload as { id: number };
      const body = JSON.stringify({ jsonrpc: '2.0', id, result: responses.shift() });
      return { status: 200, headers: {}, body };
    },
    policy,
    () => 100,
  ).preflight();
}
it('accepts the independently encoded Base Sepolia USDC domain and multi-byte contract code', async () => {
  await expect(preflight('0x60ff')).resolves.toStrictEqual({ balance: 5000n, height: 2748n });
});
it.each([5000, '5000', -1n])('rejects an invalid decoded balance %#', async (balance) => {
  decoderFaults.set('balanceOf', balance);
  await expect(preflight('0x60ff')).rejects.toThrow('INVALID_BALANCE');
});
it.each([0, 'false', null])('requires a boolean decoded nonce state %#', async (state) => {
  decoderFaults.set('authorizationState', state);
  const reader = new BaseReader(async (_route, options) => {
    const { id } = options?.payload as { id: number };
    const body = JSON.stringify({ jsonrpc: '2.0', id, result: numberToHex(0, { size: 32 }) });
    return { status: 200, headers: {}, body };
  }, policy);
  await expect(reader.unused(nonce)).rejects.toThrow('INVALID_AUTHORIZATION_STATE');
});
it.each(['60ff', '0x0ff', '0x60ff!', '0x!60ff', '0x60ff0'])(
  'rejects malformed contract bytecode %s before accepting metadata',
  async (code) => {
    await expect(preflight(code)).rejects.toBeInstanceOf(ZodError);
  },
);
it('matches populated log metadata and ignores unrelated events without buyer topics', () => {
  const metadata = { transactionHash: tx, blockHash: nonce, blockNumber: '0x42' };
  const logs = [
    { address: TOKEN, topics: [], data: '0x' },
    { ...transfer, topics: [TRANSFER] },
    { ...used, topics: [USED] },
    { ...transfer, ...metadata },
    { ...used, ...metadata },
  ];
  expect(verifyReceipt({ ...receipt, logs }, policy, tx, nonce)).toStrictEqual({
    height: 66n,
    hash: nonce,
  });
});
it.each([
  [[{ ...transfer, topics: [TRANSFER, pad(seller), pad(seller)] }, used], 'WRONG_TRANSFER'],
  [[transfer, { ...used, topics: [USED, pad(seller), nonce] }], 'WRONG_AUTHORIZATION'],
  [[{ ...transfer, topics: [...transfer.topics, tx] }, used], 'WRONG_TRANSFER'],
  [[transfer, { ...used, topics: [...used.topics, tx] }], 'WRONG_AUTHORIZATION'],
  [[transfer, { ...used, data: '0x00' }], 'WRONG_AUTHORIZATION'],
  [[{ ...transfer, blockHash: tx }, used], 'LOG_RECEIPT_MISMATCH'],
] as const)('rejects an event with a single incorrect binding %#', (logs, code) => {
  expect(() => verifyReceipt({ ...receipt, logs }, policy, tx, nonce)).toThrow(
    expect.objectContaining({ code }),
  );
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
  expect(() => verifyReceipt({ ...receipt, transactionHash: zero }, policy, zero, nonce)).toThrow(
    'WRONG_TRANSACTION',
  );
});
it('extracts the exact transaction when the facilitator confirms the buyer and price', () => {
  expect(settlementHash(paid(), policy)).toBe(tx);
});
it.each([
  { ...paid(), status: 402 },
  { ...paid(), headers: {} },
  { ...paid(), headers: { ...paid().headers, ...challenge().headers } },
])('refuses missing or contradictory settlement evidence %#', (reply) => {
  expect(() => settlementHash(reply, policy)).toThrow('SETTLEMENT_UNCONFIRMED');
});
it('rejects a transaction decoded differently by the SDK', () => {
  const sdk = vi
    .spyOn(x402HTTPClient.prototype, 'getPaymentSettleResponse')
    .mockReturnValueOnce({ ...result(), transaction: nonce });
  try {
    expect(() => settlementHash(paid(), policy)).toThrow('DECODER_MISMATCH');
  } finally {
    sdk.mockRestore();
  }
});
it.each([{ payer: seller }, { amount: '999' }, { transaction: numberToHex(0, { size: 32 }) }])(
  'distinguishes well-formed but mismatched settlement evidence %#',
  (change) => {
    const headers = { 'payment-response': encode({ ...result(), ...change }) };
    expect(() => settlementHash({ ...paid(), headers }, policy)).toThrow('RECEIPT_MISMATCH');
  },
);
it.each([{ success: false }, { amount: 1000 }, { network: 'eip155:8453' }])(
  'rejects a misleading facilitator response %#',
  (change) => {
    const headers = { 'payment-response': encode({ ...result(), ...change }) };
    expect(() => settlementHash({ ...paid(), headers }, policy)).toThrow();
  },
);
