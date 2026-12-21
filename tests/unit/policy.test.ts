import { it, expect, describe } from 'vitest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { zeroAddress } from 'viem';
import { config, files, NETWORK, TOKEN } from '../../packages/config/index.js';
import {
  address,
  parseJson,
  positiveAmount,
  readHeader,
  reason,
  GuardError,
  utf8,
} from '../../packages/shared/index.js';
import { evaluate, validTask } from '../../packages/policy/index.js';
import { allowedTransition } from '../../packages/ledger/index.js';
import { buyer, demoTask, env, policy, encode } from '../fixtures/data.js';

const now = 1700000000,
  task = { ...demoTask(now), maxAtomic: '10000' };
describe('atomic units and policy', () => {
  it('rejects an unregistered resource even when all spending limits allow the purchase', () => {
    // @ts-expect-error Simulate a caller supplying an unregistered resource at runtime.
    const unregistered: typeof task = { ...task, resourceId: 'other-resource' };
    expect(() => evaluate(policy, unregistered, 0n, 1000n, 1000n, now)).toThrow('RESOURCE_DENIED');
  });
  it('checks the task amount syntax before comparing the numeric ceiling', () => {
    expect(() => evaluate(policy, { ...task, maxAtomic: '01000' }, 0n, 1000n, 1000n, now)).toThrow(
      'INVALID_TASK_AMOUNT',
    );
  });
  it.each([
    ['1000', 0n, false],
    ['5000', 0n, false],
    ['5001', 0n, true],
    ['10000', 90000n, true],
  ] as const)('handles %s atomic with exposure %s', (s, spent, approval) => {
    const p = { ...policy, price: BigInt(s) };
    expect(evaluate(p, task, spent, BigInt(s), BigInt(s), now).approvalRequired).toBe(approval);
  });
  it.each([
    [10001n, 0n, 10001n, 'REQUEST_CAP'],
    [1000n, 99001n, 1000n, 'DAILY_CAP'],
    [1000n, 0n, 999n, 'INSUFFICIENT_BALANCE'],
    [1000n, 0n, 0n, 'INSUFFICIENT_BALANCE'],
    [1000n, 0n, -1n, 'INVALID_AMOUNT'],
    [999n, 0n, 1000n, 'PRICE_MISMATCH'],
    [1001n, 0n, 1000n, 'PRICE_MISMATCH'],
    [0n, 0n, 0n, 'INVALID_AMOUNT'],
    [1000n, -1n, 0n, 'INVALID_AMOUNT'],
  ] as const)('rejects %s/%s/%s with %s', (amount, total, balance, code) => {
    expect(() => evaluate(policy, task, total, balance, amount, now)).toThrow(code);
  });
  it('honors the original task ceiling and deadline', () => {
    expect(() => evaluate(policy, { ...task, maxAtomic: '999' }, 0n, 1000n, 1000n, now)).toThrow(
      'TASK_CAP',
    );
    expect(() => validTask(task, now + 180)).toThrow('TASK_EXPIRED');
    expect(() => validTask(task, now - 1)).toThrow('TASK_EXPIRED');
  });
  it.each([
    '0',
    '00',
    '0001',
    '+1',
    '-1',
    '1.0',
    '01',
    '1e6',
    ' 1',
    '1 ',
    '1\n',
    '1_000',
    'Infinity',
    'NaN',
    '',
    String(1n << 256n),
    '9'.repeat(500),
  ])('rejects ambiguous number %j', (value) => {
    expect(positiveAmount.safeParse(value).success).toBe(false);
  });
  it('accepts the maximum uint256 without rounding', () =>
    expect(positiveAmount.parse(String((1n << 256n) - 1n))).toBe(String((1n << 256n) - 1n)));
  it.each([
    { ENABLE_MAINNET: 'true' },
    { CHAIN_ID: '8453' },
    { NETWORK: 'eip155:8453' },
    { MAX_REQUEST_ATOMIC: '10001' },
    { APPROVAL_ABOVE_ATOMIC: '5001' },
    { MAX_DAILY_ATOMIC: '100001' },
    { MAX_AUTHORIZATION_SECONDS: '300' },
    { MAX_CONCURRENT_PAYMENTS: '2' },
    { SELLER_PAY_TO_ADDRESS: zeroAddress },
    { SELLER_PAY_TO_ADDRESS: buyer.address },
    { BUYER_PUBLIC_ADDRESS: '' },
    { USDC_ADDRESS: buyer.address },
    { USDC_DECIMALS: '18' },
    { ALLOW_PRIVATE_IPS: 'true' },
    { EXECUTION_MODE: 'mainnet' },
    { ENABLE_EXTERNAL_LLM: 'true' },
    { BASE_RPC_URL: 'http://127.0.0.1' },
    { X402_FACILITATOR_URL: 'https://x402.org.evil.invalid' },
    { MAX_DAILY_ATOMIC: '1000' },
  ])('fails closed on %j', (patch) => expect(() => config({ ...env, ...patch })).toThrow());
  it('rejects a missing or widened policy, asset, or registry', () => {
    const src = files();
    expect(() => config(env, { ...src, resources: [] })).toThrow();
    expect(() => config(env, { ...src, rules: {} })).toThrow();
    const edited = JSON.parse(JSON.stringify(src).replace('"100000"', '"100001"'));
    expect(() => config(env, edited)).toThrow('UNSAFE_POLICY');
    expect(() =>
      config(env, JSON.parse(JSON.stringify(src).replace(NETWORK, 'eip155:*'))),
    ).toThrow();
    expect(() =>
      config(env, JSON.parse(JSON.stringify(src).replace(TOKEN, buyer.address))),
    ).toThrow();
  });
  it('preserves immutable identity across budget changes and wallet rotation', () => {
    const p = config({
      ...env,
      BUYER_PUBLIC_ADDRESS: privateKeyToAccount(generatePrivateKey()).address,
      APPROVAL_ABOVE_ATOMIC: '0',
    });
    expect(p.purchaseId).toBe(policy.purchaseId);
    expect(p.digest).not.toBe(policy.digest);
    expect(Object.isFrozen(p)).toBe(true);
  });
  it('canonicalizes valid addresses and rejects invalid checksums', () => {
    expect(address(buyer.address.toLowerCase())).toBe(buyer.address);
    expect(() => address(TOKEN.replace('CbD', 'cbD'))).toThrow('INVALID_ADDRESS');
  });
  it('never transitions a settled purchase back to signing', () => {
    expect(allowedTransition('SETTLED', 'SIGNING')).toBe(false);
    expect(allowedTransition('RESERVED', 'SIGNING')).toBe(true);
    expect(allowedTransition('COMPLETED', 'RESERVED')).toBe(false);
  });
});
describe('wire parser', () => {
  it('enforces byte, depth, key, encoding and numeric limits', () => {
    for (const s of [
      '{"a":1,"a":2}',
      '{"key":1,"\\u006bey":2}',
      '{"__proto__":1}',
      '{"constructor":1}',
      '{"x":NaN}',
      '{"x":1e999}',
      '[]x',
      '[1.1]',
      '[',
      '['.repeat(17) + ']'.repeat(17),
    ])
      expect(() => parseJson(s)).toThrow();
    expect(() => parseJson('[]', 1)).toThrow('BODY_TOO_LARGE');
    expect(() => utf8(Buffer.from([255]))).toThrow('INVALID_UTF8');
    expect(() => readHeader('not_base64')).toThrow();
    expect(() => readHeader('e30')).toThrow('INVALID_BASE64');
    expect(readHeader(encode({ x: 'a"b' }))).toEqual({ x: 'a"b' });
    expect(reason(new Error('untrusted remote text'))).toBe('INTERNAL_ERROR');
    expect(reason(new GuardError('secret canary'))).toBe('INTERNAL_ERROR');
    const guard = new GuardError('TRANSPORT_FAILURE');
    expect(Reflect.set(guard, 'code', 'SENSITIVE_CANARY')).toBe(false);
    expect(Reflect.defineProperty(guard, 'code', { value: 'SENSITIVE_CANARY' })).toBe(false);
    guard.message = 'untrusted remote text';
    expect(reason(guard)).toBe('TRANSPORT_FAILURE');
    const invalid = positiveAmount.safeParse('SENSITIVE_CANARY');
    expect(invalid.success).toBe(false);
    expect(reason(invalid.error)).toBe('INVALID_SCHEMA');
  });
});
