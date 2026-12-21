import { x402HTTPClient } from '@x402/fetch';
import { x402Client } from '@x402/core/client';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import {
  hashDomain,
  keccak256,
  toBytes,
  numberToHex,
  pad,
  toEventSelector,
  encodeFunctionData,
  decodeFunctionResult,
  parseAbi,
  type Hex,
} from 'viem';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  CHAIN,
  DOMAIN,
  NETWORK,
  TOKEN,
  MIN_CONFIRMATIONS,
  type Policy,
} from '../../../packages/config/index.js';
import {
  check,
  accountAddress,
  hash32,
  parseJson,
  readHeader,
  paymentHeader,
  positiveAmount,
  GuardError,
  nowSec,
  type Clock,
} from '../../../packages/shared/index.js';
import type { Transport, Reply } from '../../../packages/network/index.js';

const settlement = z.strictObject({
  success: z.literal(true),
  network: z.literal(NETWORK),
  transaction: hash32,
  payer: accountAddress.optional(),
  amount: positiveAmount.optional(),
  extensions: z.strictObject({}).optional(),
  extra: z.strictObject({}).optional(),
});
export function settlementHash(reply: Reply, p: Policy) {
  const header = reply.headers['payment-response'];
  check(
    reply.status === 200 && header && !reply.headers['payment-required'],
    'SETTLEMENT_UNCONFIRMED',
  );
  const strict = readHeader(header);
  const decoded = new x402HTTPClient(new x402Client()).getPaymentSettleResponse(
    paymentHeader('PAYMENT-RESPONSE', header),
  );
  check(isDeepStrictEqual(strict, decoded), 'DECODER_MISMATCH');
  const r = settlement.parse(strict);
  check(
    (!r.payer || r.payer === p.buyer) &&
      (!r.amount || r.amount === p.price.toString()) &&
      BigInt(r.transaction) !== 0n,
    'RECEIPT_MISMATCH',
  );
  return r.transaction;
}
const abi = parseAbi([
  'function decimals() view returns(uint8)',
  'function name() view returns(string)',
  'function version() view returns(string)',
  'function balanceOf(address) view returns(uint256)',
  'function authorizationState(address,bytes32) view returns(bool)',
  'function DOMAIN_SEPARATOR() view returns(bytes32)',
  'function CANCEL_AUTHORIZATION_TYPEHASH() view returns(bytes32)',
]);
export const DOMAIN_HASH = hashDomain({
  domain: { ...DOMAIN, chainId: BigInt(CHAIN) },
  types: {
    EIP712Domain: [
      { name: 'name', type: 'string' },
      { name: 'version', type: 'string' },
      { name: 'chainId', type: 'uint256' },
      { name: 'verifyingContract', type: 'address' },
    ],
  },
});
const quantity = z
  .string()
  .regex(/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]{0,63})$/)
  .transform((s) => BigInt(s));
const hex = z.templateLiteral(['0x', z.string().regex(/^(?:[0-9a-fA-F]{2})+$/)]);
const evmLog = z.object({
  address: accountAddress,
  topics: z.array(hash32).max(4),
  data: z.string().max(16384),
  transactionHash: hash32.optional(),
  blockHash: hash32.optional(),
  blockNumber: quantity.optional(),
  removed: z.literal(false).optional(),
});
const receipt = z.object({
  status: z.literal('0x1'),
  transactionHash: hash32,
  blockNumber: quantity,
  blockHash: hash32,
  logs: z.array(evmLog).max(128),
});
const block = z.object({ number: quantity, hash: hash32, timestamp: quantity });
export const TRANSFER = toEventSelector('Transfer(address,address,uint256)');
export const USED = toEventSelector('AuthorizationUsed(address,bytes32)');
function topic(hex: string) {
  return hex.toLowerCase();
}
export function verifyReceipt(input: unknown, p: Policy, tx: Hex, nonce: Hex) {
  const record = receipt.parse(input);
  check(
    BigInt(tx) !== 0n &&
      BigInt(record.blockHash) !== 0n &&
      record.transactionHash.toLowerCase() === tx.toLowerCase(),
    'WRONG_TRANSACTION',
  );
  for (const log of record.logs) {
    check(
      (log.transactionHash === undefined || topic(log.transactionHash) === topic(tx)) &&
        (log.blockHash === undefined || topic(log.blockHash) === topic(record.blockHash)) &&
        (log.blockNumber === undefined || log.blockNumber === record.blockNumber),
      'LOG_RECEIPT_MISMATCH',
    );
  }
  const logs = record.logs.filter((l) => l.address === TOKEN);
  const transfers = logs.filter(
    (l) =>
      l.topics[0]?.toLowerCase() === TRANSFER &&
      l.topics[1]?.toLowerCase() === pad(p.buyer).toLowerCase(),
  );
  const auth = logs.filter(
    (l) =>
      l.topics[0]?.toLowerCase() === USED &&
      l.topics[1]?.toLowerCase() === pad(p.buyer).toLowerCase(),
  );
  const transfer = transfers[0],
    used = auth[0];
  check(
    transfers.length === 1 &&
      transfer &&
      transfer.topics.length === 3 &&
      transfer.topics[2]?.toLowerCase() === pad(p.recipient).toLowerCase() &&
      hash32.parse(transfer.data).toLowerCase() === numberToHex(p.price, { size: 32 }),
    'WRONG_TRANSFER',
  );
  check(
    auth.length === 1 &&
      used &&
      used.topics.length === 3 &&
      used.data === '0x' &&
      used.topics[2]?.toLowerCase() === topic(nonce),
    'WRONG_AUTHORIZATION',
  );
  return { height: record.blockNumber, hash: record.blockHash };
}
export interface ChainReader {
  preflight(): Promise<{ balance: bigint; height: bigint }>;
  unused(nonce: Hex): Promise<boolean>;
  confirm(tx: Hex, nonce: Hex, start: bigint): Promise<number>;
  find(nonce: Hex, start: bigint): Promise<Hex | null>;
}
type ReadMethod =
  | 'eth_chainId'
  | 'eth_getCode'
  | 'eth_getBlockByNumber'
  | 'eth_call'
  | 'eth_getTransactionReceipt'
  | 'eth_getBalance'
  | 'eth_getTransactionCount'
  | 'eth_getLogs';
export class BaseReader implements ChainReader {
  private id = 0;
  private readonly net: Transport;
  private readonly p: Policy;
  private readonly clock: Clock;
  constructor(net: Transport, p: Policy, clock: Clock = nowSec) {
    this.net = net;
    this.p = p;
    this.clock = clock;
  }
  private async once(method: ReadMethod, ...params: unknown[]) {
    const id = ++this.id;
    const read = () => this.net('rpc', { payload: { jsonrpc: '2.0', id, method, params } });
    // Only the keyless reader may reconnect once after a stalled TLS handshake.
    const r = await read();
    check(r.status === 200, 'RPC_FAILURE');
    const envelope = z
      .strictObject({ jsonrpc: z.literal('2.0'), id: z.literal(id), result: z.unknown() })
      .parse(parseJson(r.body, 262144));
    check(envelope.result !== undefined, 'MISSING_RPC_RESULT');
    return envelope.result;
  }
  private async rpc(method: ReadMethod, ...params: unknown[]) {
    return this.once(method, ...params).catch((error: unknown) => {
      if (
        this.p.mode === 'dry-run' &&
        error instanceof GuardError &&
        error.code === 'CONNECT_TIMEOUT'
      )
        return this.once(method, ...params);
      throw error;
    });
  }
  private async chain() {
    check(quantity.parse(await this.rpc('eth_chainId')) === BigInt(CHAIN), 'WRONG_CHAIN');
  }
  private async call(data: Hex) {
    return hex.parse(await this.rpc('eth_call', { to: TOKEN, data }, 'latest'));
  }
  private async latest() {
    const b = block.parse(await this.rpc('eth_getBlockByNumber', 'latest', false));
    check(Math.abs(this.clock() - Number(b.timestamp)) <= 30, 'STALE_CHAIN');
    return b;
  }
  async preflight() {
    await this.chain();
    const code = hex.parse(await this.rpc('eth_getCode', TOKEN, 'latest'));
    check(code.length > 4, 'NO_CONTRACT');
    for (const [name, expected] of [
      ['decimals', 6],
      ['name', 'USDC'],
      ['version', '2'],
      ['DOMAIN_SEPARATOR', DOMAIN_HASH],
    ] as const) {
      const bytes = await this.call(encodeFunctionData({ abi, functionName: name }));
      check(
        decodeFunctionResult({ abi, functionName: name, data: bytes }) === expected,
        'CONTRACT_METADATA',
      );
    }
    const data = await this.call(
      encodeFunctionData({ abi, functionName: 'balanceOf', args: [this.p.buyer] }),
    );
    const balance = decodeFunctionResult({ abi, functionName: 'balanceOf', data });
    check(typeof balance === 'bigint' && balance >= 0n, 'INVALID_BALANCE');
    const latest = await this.latest();
    return { balance, height: latest.number };
  }
  async unused(nonce: Hex) {
    const data = await this.call(
      encodeFunctionData({ abi, functionName: 'authorizationState', args: [this.p.buyer, nonce] }),
    );
    const used = decodeFunctionResult({ abi, functionName: 'authorizationState', data });
    check(typeof used === 'boolean', 'INVALID_AUTHORIZATION_STATE');
    return !used;
  }
  async confirm(tx: Hex, nonce: Hex, start: bigint) {
    return (await this.proof(tx, nonce, start)).timestamp;
  }
  async finalizedNonce(nonce: Hex) {
    // A release observation must fail on the first transport error, even in dry-run mode.
    check(quantity.parse(await this.once('eth_chainId')) === BigInt(CHAIN), 'WRONG_CHAIN');
    const tip = block.parse(await this.once('eth_getBlockByNumber', 'latest', false));
    check(Math.abs(this.clock() - Number(tip.timestamp)) <= 30, 'STALE_CHAIN');
    const finalized = block.parse(await this.once('eth_getBlockByNumber', 'finalized', false));
    check(
      finalized.number < tip.number &&
        finalized.timestamp < tip.timestamp &&
        tip.timestamp - finalized.timestamp <= 1800n &&
        BigInt(finalized.hash) !== 0n,
      'FINALITY_LAG',
    );
    const bytes = await this.once(
      'eth_call',
      {
        to: TOKEN,
        data: encodeFunctionData({
          abi,
          functionName: 'authorizationState',
          args: [this.p.buyer, nonce],
        }),
      },
      { blockHash: finalized.hash, requireCanonical: true },
    );
    check(
      bytes === numberToHex(0, { size: 32 }) || bytes === numberToHex(1, { size: 32 }),
      'INVALID_AUTHORIZATION_STATE',
    );
    return { ...finalized, used: bytes === numberToHex(1, { size: 32 }) };
  }
  async cancellationReady(nonce?: Hex, start = 0n) {
    const { height } = await this.preflight();
    check(height >= start && (!nonce || (await this.unused(nonce))), 'CANCELLATION_UNAVAILABLE');
    const balance = quantity.parse(await this.once('eth_getBalance', this.p.buyer, 'latest'));
    // Bound total native funds on this disposable identity, including Base L1 fees.
    check(balance >= 200000000000000n && balance <= 1000000000000000n, 'GAS_BUDGET');
    for (const tag of ['latest', 'pending'])
      check(
        quantity.parse(await this.once('eth_getTransactionCount', this.p.buyer, tag)) === 0n,
        'GAS_NONCE_BUSY',
      );
    check(
      (await this.call(
        encodeFunctionData({ abi, functionName: 'CANCEL_AUTHORIZATION_TYPEHASH' }),
      )) === keccak256(toBytes('CancelAuthorization(address authorizer,bytes32 nonce)')),
      'CANCELLATION_TYPE',
    );
    return balance;
  }
  async cancelled(tx: Hex, nonce: Hex, start: bigint) {
    const finalized = await this.finalizedNonce(nonce);
    check(finalized.used, 'CANCELLATION_NOT_FINAL');
    const r = receipt.parse(await this.once('eth_getTransactionReceipt', tx));
    const l = r.logs[0];
    check(
      r.transactionHash === tx &&
        BigInt(tx) !== 0n &&
        r.blockNumber >= start &&
        r.blockNumber <= finalized.number &&
        BigInt(r.blockHash) !== 0n &&
        r.logs.length === 1 &&
        l &&
        l.address === TOKEN &&
        l.data === '0x' &&
        l.transactionHash === tx &&
        l.blockHash === r.blockHash &&
        l.blockNumber === r.blockNumber &&
        isDeepStrictEqual(l.topics.map(topic), [
          toEventSelector('AuthorizationCanceled(address,bytes32)'),
          topic(pad(this.p.buyer)),
          topic(nonce),
        ]),
      'INVALID_CANCELLATION',
    );
    const mined = block.parse(
      await this.once('eth_getBlockByNumber', numberToHex(r.blockNumber), false),
    );
    check(
      mined.number === r.blockNumber &&
        mined.hash === r.blockHash &&
        mined.timestamp <= finalized.timestamp &&
        (mined.number !== finalized.number || mined.hash === finalized.hash),
      'REORG',
    );
    return { tx, ...mined, finalized };
  }
  async proof(tx: Hex, nonce: Hex, start: bigint) {
    // Bound the entire proof, including reconnects, canonical block and nonce
    // reads. Keep each confirmation's cancellation signal local to this call.
    const end = this.clock() + 40;
    const signal = AbortSignal.timeout(40000);
    const checkTime = () => check(!signal.aborted && this.clock() < end, 'CONFIRMATION_TIMEOUT');
    const bounded = new BaseReader(
      async (where, options) => {
        checkTime();
        const result = await this.net(where, { ...options, signal });
        checkTime();
        return result;
      },
      this.p,
      this.clock,
    );
    try {
      return await bounded.poll(tx, nonce, start, signal);
    } catch (error) {
      checkTime();
      throw error;
    }
  }
  private async poll(tx: Hex, nonce: Hex, start: bigint, signal: AbortSignal) {
    await this.chain();
    for (let n = 0; n < 10; n++) {
      const raw = await this.rpc('eth_getTransactionReceipt', tx);
      if (raw !== null) {
        const proof = verifyReceipt(raw, this.p, tx, nonce);
        check(proof.height >= start, 'STALE_RECEIPT');
        const head = await this.latest();
        if (head.number >= proof.height + MIN_CONFIRMATIONS - 1n) {
          const mined = block.parse(
            await this.rpc('eth_getBlockByNumber', numberToHex(proof.height), false),
          );
          check(
            mined.hash === proof.hash &&
              mined.number === proof.height &&
              mined.timestamp <= head.timestamp,
            'REORG',
          );
          check(!(await this.unused(nonce)), 'UNCONSUMED_NONCE');
          return { timestamp: Number(mined.timestamp), receipt: receipt.parse(raw) };
        }
      }
      if (n < 9) await sleep(1500, undefined, { signal });
    }
    throw new GuardError('CONFIRMATION_TIMEOUT');
  }
  async find(nonce: Hex, start: bigint) {
    await this.chain();
    const head = await this.latest();
    check(head.number >= start, 'STALE_CHAIN');
    const upper = head.number < start + 1000n ? head.number : start + 1000n;
    const logs = z
      .array(z.object({ transactionHash: hash32 }))
      .max(1)
      .parse(
        await this.rpc('eth_getLogs', {
          address: TOKEN,
          topics: [USED, pad(this.p.buyer), nonce],
          fromBlock: numberToHex(start),
          toBlock: numberToHex(upper),
        }),
      );
    return logs[0]?.transactionHash ?? null;
  }
}

export class QuorumReader extends BaseReader {
  private readonly witness: BaseReader;
  constructor(net: Transport, p: Policy, clock: Clock = nowSec) {
    super(net, p, clock);
    this.witness = new BaseReader(
      (route, options) => {
        check(route === 'rpc', 'INVALID_ROUTE');
        return net('witness', options);
      },
      p,
      clock,
    );
  }
  override async cancellationReady(nonce?: Hex, start = 0n) {
    const [a, b] = await Promise.all([
      super.cancellationReady(nonce, start),
      this.witness.cancellationReady(nonce, start),
    ]);
    check(a === b, 'RPC_DISAGREEMENT');
    return a;
  }
  override async cancelled(tx: Hex, nonce: Hex, start: bigint) {
    const [a, b] = await Promise.all([
      super.cancelled(tx, nonce, start),
      this.witness.cancelled(tx, nonce, start),
    ]);
    check(isDeepStrictEqual(a, b), 'RPC_DISAGREEMENT');
    return a;
  }
  override async confirm(tx: Hex, nonce: Hex, start: bigint) {
    const results = await Promise.allSettled([
      this.proof(tx, nonce, start),
      this.witness.proof(tx, nonce, start),
    ]);
    const [a, b] = results;
    if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
    check(
      a.status === 'fulfilled' && b.status === 'fulfilled' && isDeepStrictEqual(a.value, b.value),
      'RPC_DISAGREEMENT',
    );
    return a.value.timestamp;
  }
  async expiryProof(nonce: Hex, expiry: number, start: bigint) {
    const [a, b] = await Promise.all([
      this.finalizedNonce(nonce),
      this.witness.finalizedNonce(nonce),
    ]);
    check(isDeepStrictEqual(a, b), 'RPC_DISAGREEMENT');
    check(!a.used, 'NONCE_USED');
    check(a.number >= start && a.timestamp > BigInt(expiry) + 120n, 'EXPIRY_NOT_FINAL');
    return a;
  }
}
