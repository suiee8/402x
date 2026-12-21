import { createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { z } from 'zod';
import { getAddress, isAddress, zeroAddress } from 'viem';

// Errors contain only internal reason codes. Never propagate messages from remote peers.
const guardCodes = new WeakMap<GuardError, string>();
export class GuardError extends Error {
  constructor(readonly code: string) {
    super(
      typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : 'INTERNAL_ERROR',
    );
    this.code = this.message;
    guardCodes.set(this, this.code);
    Object.defineProperty(this, 'code', { writable: false, configurable: false });
  }
}
export function check(condition: unknown, code: string): asserts condition {
  if (!condition) throw new GuardError(code);
}
export function requireIsolation() {
  check(
    process.getuid?.() === 65532 && Object.keys(networkInterfaces()).every((name) => name === 'lo'),
    'ISOLATION_REQUIRED',
  );
}

// Expose only the already screened header to the SDK, including on fallback lookups.
export function paymentHeader(name: 'PAYMENT-REQUIRED' | 'PAYMENT-RESPONSE', value: string) {
  return (key: string) => (key.toUpperCase() === name ? value : undefined);
}
export function reason(error: unknown): string {
  // Never read a caller-supplied code getter on a forged error prototype.
  if (error instanceof GuardError) return guardCodes.get(error) ?? 'INTERNAL_ERROR';
  return error instanceof z.ZodError ? 'INVALID_SCHEMA' : 'INTERNAL_ERROR';
}
export function sha256(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex');
}
export function address(s: string) {
  check(isAddress(s, { strict: true }) && s.toLowerCase() !== zeroAddress, 'INVALID_ADDRESS');
  return getAddress(s);
}
export const accountAddress = z.string().transform(address);
const canonicalUint = /^(?:0|[1-9][0-9]{0,77})(?![\s\S])/;
export const uintString = z.string().refine((v) => canonicalUint.test(v) && BigInt(v) < 1n << 256n);
export const positiveAmount = uintString.refine((s) => s !== '0');
export const hash32 = z.templateLiteral(['0x', z.string().regex(/^[a-fA-F0-9]{64}$/)]);
export const signature65 = z.templateLiteral(['0x', z.string().regex(/^[a-fA-F0-9]{130}$/)]);
export function nowSec() {
  return Math.floor(Date.now() / 1000);
}
export type Clock = () => number;
export function utf8(buf: Buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    throw new GuardError('INVALID_UTF8');
  }
}

// Validate lexical nesting and original keys before JSON.parse could collapse duplicates.
export function parseJson(input: string, limit = 65536): unknown {
  check(Buffer.byteLength(input) <= limit, 'BODY_TOO_LARGE');
  const frames: Array<Set<string> | null> = [];
  let start = -1;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (start >= 0) {
      if (c === '\\') {
        i++;
        continue;
      }
      if (c !== '"') continue;
      let j = i + 1;
      while (j < input.length && /[\t\r\n ]/.test(input.charAt(j))) j++;
      if (input[j] === ':') {
        let key: string;
        try {
          key = JSON.parse(input.slice(start, i + 1));
        } catch {
          throw new GuardError('INVALID_JSON');
        }
        const keys = frames.at(-1);
        check(keys && !keys.has(key), 'DUPLICATE_KEY');
        check(!['__proto__', 'constructor', 'prototype'].includes(key), 'UNSAFE_KEY');
        keys.add(key);
      }
      start = -1;
    } else if (c === '"') {
      start = i;
    } else if (c === '{' || c === '[') {
      check(frames.length < 16, 'JSON_TOO_DEEP');
      frames.push(c === '{' ? new Set() : null);
    } else if (c === '}' || c === ']') {
      frames.pop();
    }
  }
  try {
    return JSON.parse(input, (_key, value: unknown) => {
      check(typeof value !== 'number' || Number.isSafeInteger(value), 'INVALID_INTEGER');
      return value;
    });
  } catch (e) {
    if (e instanceof GuardError) throw e;
    throw new GuardError('INVALID_JSON');
  }
}
export function readHeader(raw: string) {
  check(
    raw.length > 0 && raw.length <= 16384 && /^[A-Za-z0-9+/]+={0,2}$/.test(raw),
    'INVALID_HEADER',
  );
  const bytes = Buffer.from(raw, 'base64');
  check(bytes.toString('base64') === raw, 'INVALID_BASE64');
  return parseJson(utf8(bytes), 12288);
}
export const RESOURCE_ID = 'weather-demo-v1' as const;
export const PATH = '/api/weather/demo-v1' as const;
export const ORIGIN = 'https://seller.test' as const;
export const ENDPOINT = ORIGIN + PATH;
export const MIME = 'application/json' as const;
export const ID = z.string().regex(/^[a-f0-9]{64}$/);
export const weather = z.strictObject({
  resourceId: z.literal(RESOURCE_ID),
  version: z.literal('1'),
  city: z.literal('Mumbai'),
  temperatureC: z.number().int().min(-100).max(70),
  humidityPercent: z.number().int().min(0).max(100),
  conditions: z.enum(['Partly cloudy', 'Sunny', 'Rain', 'Cloudy']),
  source: z.literal('local-demo-dataset'),
});
export type Weather = z.infer<typeof weather>;
export const taskSchema = z.strictObject({
  taskId: z.uuid(),
  resourceId: z.literal(RESOURCE_ID),
  maxAtomic: positiveAmount,
  deadline: z.number().int().positive(),
});
export type Task = z.infer<typeof taskSchema>;
export const planSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('purchase_registered_resource'),
    resourceId: z.literal(RESOURCE_ID),
  }),
  z.strictObject({ action: z.literal('decline'), reason: z.string().min(1).max(120) }),
]);
export const catalog = z.strictObject({
  resources: z.tuple([
    z.strictObject({ id: z.literal(RESOURCE_ID), path: z.literal(PATH), version: z.literal('1') }),
  ]),
});
