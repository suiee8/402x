import { expect, it, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { generatePrivateKey } from 'viem/accounts';
import { sealKey, openKey, sealedLength } from '../../packages/wallet/index.js';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

it('round trips only sealed bytes on disk and emits no output on authentication failure', () => {
  const dir = mkdtempSync(join(tmpdir(), '402x-envelope-'));
  const file = join(dir, 'sealed.dat');
  const key = generatePrivateKey();
  const secret = randomBytes(32);
  const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  try {
    writeFileSync(file, sealKey(key, secret, 'buyer'), { flag: 'wx', mode: 0o400 });
    const disk = readFileSync(file);
    const clear = Buffer.from(key.slice(2), 'hex');
    const safe =
      disk.length === sealedLength &&
      !disk.includes(clear) &&
      !disk.includes(key.slice(2)) &&
      !disk.includes(secret);
    clear.fill(0);
    expect(safe).toBe(true);
    expect(openKey(disk, secret, 'buyer') === key).toBe(true);
    expect(() => openKey(disk, randomBytes(32), 'buyer')).toThrow('KEYSTORE_UNAVAILABLE');
    expect(readdirSync(dir)).toEqual(['sealed.dat']);
    expect(stdout.mock.calls.length + stderr.mock.calls.length).toBe(0);
  } finally {
    stdout.mockRestore();
    stderr.mockRestore();
    secret.fill(0);
    rmSync(dir, { recursive: true, force: true });
  }
});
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
