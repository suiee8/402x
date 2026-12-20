import { z } from 'zod';
import { check, ID } from '../shared/index.js';
import { detached } from '../config/attestation.js';

const head = z.strictObject({ head: ID, events: z.int().positive() });
const checkpoint = head.extend({ timestamp: z.iso.datetime(), purchaseId: ID });
export const anchored = z.strictObject({
  checkpoint,
  signature: z.string().regex(/^[0-9a-f]{128}$/),
});
const bytes = (v: z.infer<typeof checkpoint>) => JSON.stringify(['x402-anchor-v1', 84532, v]);
export function requestCheckpoint(snapshot: unknown, purchaseId: string) {
  const value = checkpoint.parse({
    ...head.parse(snapshot),
    purchaseId,
    timestamp: new Date().toISOString(),
  });
  return {
    checkpoint: value,
    message: bytes(value),
  };
}
export function verifyCheckpoint(
  raw: unknown,
  purchaseId: string,
  key: string,
  at: (events: number) => string | undefined,
) {
  const { checkpoint: c, signature } = anchored.parse(raw);
  detached(key, bytes(c), signature);
  check(c.purchaseId === purchaseId && at(c.events) === c.head, 'ANCHOR_ROLLBACK');
  return c;
}
