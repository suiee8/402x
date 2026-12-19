import { expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { generatePrivateKey } from 'viem/accounts';
import { sealKey, openKey, sealedLength } from '../../packages/wallet/index.js';
import { readFileSync } from 'node:fs';
it('authenticates role, format and contents and emits no cleartext in error objects', () => {
  const secret = randomBytes(32),
    key = generatePrivateKey(),
    box = sealKey(key, secret, 'buyer');
  expect(box.length).toBe(sealedLength);
  expect(box.includes(Buffer.from(key.slice(2), 'hex')) || box.includes(key)).toBe(false);
  expect(box.equals(sealKey(key, secret, 'buyer'))).toBe(false);
  expect(openKey(box, secret, 'buyer') === key).toBe(true);
  expect(() => openKey(box, secret, 'receiver')).toThrow('KEYSTORE_UNAVAILABLE');
  expect(() => openKey(Buffer.from(key), secret, 'buyer')).toThrow('KEYSTORE_UNAVAILABLE');
  expect(() => sealKey('0xab', secret, 'buyer')).toThrow('KEYSTORE_UNAVAILABLE');
  expect(() => sealKey(key, Buffer.alloc(0), 'buyer')).toThrow('KEYSTORE_UNAVAILABLE');
  for (const offset of [0, 1, 18, 30, 62]) {
    const changed = Buffer.from(box);
    changed[offset] = changed.readUInt8(offset) ^ 1;
    let failure: unknown;
    try {
      openKey(changed, secret, 'buyer');
    } catch (e) {
      failure = e;
    }
    expect(failure).toBeInstanceOf(Error);
    expect(
      String(failure) === 'Error: KEYSTORE_UNAVAILABLE' && JSON.stringify(failure) === '{}',
    ).toBe(true);
  }
});
it('requires core limits on both profiles and only writes sealed wallet records', () => {
  for (const f of ['bootstrap', 'compose'])
    expect(readFileSync('infra/' + f + '.yaml', 'utf8')).toContain('core: 0');
  const source = readFileSync('infra/containers/bootstrap.mjs', 'utf8');
  expect(source).toMatch(/writeNew\(file,\s*sealKey\(buyer/);
  expect(source).toMatch(/writeNew\('\/seller-state\/receiver.key',\s*sealKey\(receiver/);
});
