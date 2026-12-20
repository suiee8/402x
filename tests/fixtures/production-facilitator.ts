// Test-only CDP adapter contract. No import from deployable code, URL, credentials, transport or signing.
import { z } from 'zod';
import { check } from '../../packages/shared/index.js';
type MockPort = {
  kind: 'offline-fixture';
  getSupported: () => Promise<unknown>;
  verify: (payload: unknown, requirements: unknown) => Promise<unknown>;
  settle: (payload: unknown, requirements: unknown) => Promise<unknown>;
};
const network = 'eip155:8453';
const fixture = z.strictObject({
  x402Version: z.literal(2),
  scheme: z.literal('exact'),
  network: z.literal(network),
  synthetic: z.literal(true),
});
export async function simulateProductionAdapter(factory: () => MockPort, example: unknown) {
  const input = fixture.parse(example);
  const client = factory();
  check(client.kind === 'offline-fixture', 'DISABLED');
  const support = z
    .object({ kinds: z.array(fixture.omit({ synthetic: true })) })
    .parse(await client.getSupported());
  check(support.kinds.length > 0, 'UNSUPPORTED');
  const requirements = Object.freeze({
    scheme: input.scheme,
    network: input.network,
    synthetic: true,
  });
  Object.freeze(input);
  const result = z
    .strictObject({ isValid: z.boolean() })
    .parse(await client.verify(input, requirements));
  check(result.isValid, 'DENIED');
  return z
    .strictObject({
      success: z.literal(true),
      network: z.literal(network),
      synthetic: z.literal(true),
    })
    .parse(await client.settle(input, requirements));
}
