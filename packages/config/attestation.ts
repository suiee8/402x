import { createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { check, sha256, parseJson, utf8 } from '../shared/index.js';

export function detached(publicKey: string, message: string, signature: string) {
  check(
    /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/]{59}=\r?\n-----END PUBLIC KEY-----\r?\n?$/.test(
      publicKey,
    ),
    'PUBLIC_KEY_REQUIRED',
  );
  const key = createPublicKey(publicKey);
  check(
    key.asymmetricKeyType === 'ed25519' &&
      /^[0-9a-f]{128}$/.test(signature) &&
      verify(null, Buffer.from(message), key, Buffer.from(signature, 'hex')),
    'INVALID_ATTESTATION',
  );
}
export const policyStatement = (rules: Buffer, resources: Buffer) =>
  JSON.stringify(['x402-policy-v1', 84532, sha256(rules), sha256(resources)]);
export function trust() {
  return z
    .strictObject({
      policy: z.string().nullable(),
      signature: z.string().nullable(),
      operator: z.string().nullable(),
      anchor: z.string().nullable(),
    })
    .parse(parseJson(readFileSync('config/verification.testnet.json', 'utf8'), 8192));
}
export function policyGuard() {
  const { policy, signature } = trust();
  check(policy && signature, 'POLICY_UNSIGNED');
  const validate = () => {
    const rules = readFileSync('config/policy.testnet.json');
    const resources = readFileSync('config/resources.testnet.json');
    detached(policy, policyStatement(rules, resources), signature);
    return { rules: parseJson(utf8(rules)), resources: parseJson(utf8(resources)) };
  };
  const source = validate();
  let suspended = false;
  const timer = setInterval(() => {
    try {
      validate();
    } catch {
      suspended = true;
    }
  }, 1000);
  timer.unref();
  return {
    source,
    check: () => {
      check(!suspended, 'POLICY_SUSPENDED');
      validate();
    },
    close: () => clearInterval(timer),
  };
}
