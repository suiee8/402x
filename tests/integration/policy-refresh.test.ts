import { it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign } from 'node:crypto';
import { policyGuard, policyStatement } from '../../packages/config/attestation.js';

const inputs = vi.hoisted(() => new Map<string, Buffer>());
vi.mock('node:fs', async (load) => {
  const fs = await load<typeof import('node:fs')>();
  return {
    ...fs,
    readFileSync: (path: string, encoding?: BufferEncoding) => {
      const replacement = inputs.get(path);
      if (replacement) return encoding ? replacement.toString(encoding) : replacement;
      return encoding ? fs.readFileSync(path, encoding) : fs.readFileSync(path);
    },
  };
});
it('keeps a signing process suspended after transient registry drift', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const registry = 'config/resources.testnet.json';
  const message = policyStatement(
    readFileSync('config/policy.testnet.json'),
    readFileSync(registry),
  );
  inputs.set(
    'config/verification.testnet.json',
    Buffer.from(
      JSON.stringify({
        operator: null,
        anchor: null,
        policy: publicKey.export({ type: 'spki', format: 'pem' }),
        signature: sign(null, Buffer.from(message), privateKey).toString('hex'),
      }),
    ),
  );
  vi.useFakeTimers();
  try {
    const guard = policyGuard();
    try {
      guard.check();
      inputs.set(registry, Buffer.from('[]'));
      expect(guard.check).toThrow('INVALID_ATTESTATION');
      vi.advanceTimersByTime(1000);
      inputs.delete(registry);
      expect(guard.check).toThrow('POLICY_SUSPENDED');
    } finally {
      guard.close();
    }
  } finally {
    inputs.clear();
    vi.useRealTimers();
  }
});
