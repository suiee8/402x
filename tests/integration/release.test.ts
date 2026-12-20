import { it, expect, vi } from 'vitest';
import { sign, generateKeyPairSync } from 'node:crypto';
import { readFileSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localTLS } from '../fixtures/local.js';
import { demoTask, policy, env } from '../fixtures/data.js';
import { Ledger } from '../../packages/ledger/index.js';
import { requestCheckpoint, verifyCheckpoint } from '../../packages/audit/anchor.js';
import { detached, policyStatement, policyGuard } from '../../packages/config/attestation.js';
import { dispatch } from '../../apps/payment-service/src/main.js';
import { config, files, environment } from '../../packages/config/index.js';
import { sha256 } from '../../packages/shared/index.js';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const publicText = publicKey.export({ format: 'pem', type: 'spki' }).toString();
it('verifies signed history prefixes and detects a restored ledger, replacement and tampering', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'anchor-')),
    file = join(dir, 'test.sqlite'),
    old = join(dir, 'old.sqlite');
  try {
    new Ledger(file, policy, undefined, true).close();
    copyFileSync(file, old);
    const db = new Ledger(file, policy);
    db.record('APPROVED_CHECK');
    const request = requestCheckpoint(await dispatch('anchor-head', db, policy), policy.purchaseId);
    const record = {
      checkpoint: request.checkpoint,
      signature: sign(null, Buffer.from(request.message), privateKey).toString('hex'),
    };
    const check = (ledger: Ledger) =>
      verifyCheckpoint(record, policy.purchaseId, publicText, (n) => ledger.auditAt(n));
    db.record('AFTER_CHECKPOINT');
    expect(check(db).events).toBe(2);
    const restored = new Ledger(old, policy);
    expect(() => check(restored)).toThrow('ANCHOR_ROLLBACK');
    restored.record('DIFFERENT_HISTORY');
    expect(() => check(restored)).toThrow('ANCHOR_ROLLBACK');
    record.checkpoint.events = 1;
    expect(() => check(db)).toThrow('INVALID_ATTESTATION');
    db.close();
    restored.close();
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
it('binds the two detached inputs byte-for-byte and fails closed without an offline key', () => {
  const p = readFileSync('config/policy.testnet.json'),
    r = readFileSync('config/resources.testnet.json');
  const statement = policyStatement(p, r),
    sig = sign(null, Buffer.from(statement), privateKey).toString('hex');
  const doc = readFileSync('docs/POLICY_SIGNING_REQUEST.md', 'utf8');
  expect(doc.split('\n').filter((line) => line === statement)).toHaveLength(1);
  expect(statement.startsWith('["x402-policy-v1",84532,')).toBe(true);
  expect(() => detached(publicText, statement + '\n', sig)).toThrow('INVALID_ATTESTATION');
  expect(() => detached('unexpected non-public input', statement, sig)).toThrow(
    'PUBLIC_KEY_REQUIRED',
  );
  detached(publicText, statement, sig);
  for (const changed of [
    policyStatement(Buffer.concat([p, Buffer.from(' ')]), r),
    policyStatement(p, Buffer.alloc(0)),
  ])
    expect(() => detached(publicText, changed, sig)).toThrow('INVALID_ATTESTATION');
  expect(() => policyGuard()).toThrow('POLICY_UNSIGNED');
  const { rules, resources } = files();
  expect(policy.digest).toBe(
    sha256(
      JSON.stringify({
        rules,
        resource: (resources as unknown[])[0],
        env: { ...environment(env), ENABLE_LIVE_TESTNET_TESTS: undefined },
      }),
    ),
  );
  expect(config({ ...env, APPROVAL_ABOVE_ATOMIC: '999' }).digest).not.toBe(policy.digest);
});
it('uses production request and connection limits on the TLS fixture', async () => {
  const tls = await localTLS((_, res) => res.end('ok'));
  try {
    expect(tls.instance).toMatchObject({
      headersTimeout: 5000,
      requestTimeout: 10000,
      keepAliveTimeout: 1000,
      maxConnections: 10,
      timeout: 35000,
      maxHeaderSize: 32768,
    });
  } finally {
    tls.close();
  }
});
it('requires policy verification before a real wallet is accessed', async () => {
  const db = new Ledger(':memory:', policy);
  const connect = vi.fn(() => {
    throw Error('unused');
  });
  try {
    await expect(dispatch('release-statement', db, policy, undefined, connect)).rejects.toThrow(
      'NO_AUTHORIZATION',
    );
    await expect(dispatch('anchor-verify', db, policy, () => ({}), connect)).rejects.toThrow(
      'ANCHOR_KEY_REQUIRED',
    );
    expect(connect).not.toHaveBeenCalled();
    expect(db.start(demoTask())).toBeNull();
  } finally {
    db.close();
  }
});
