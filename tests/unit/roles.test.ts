import { afterEach, expect, it, vi } from 'vitest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { loadWallet } from '../../apps/payment-service/src/signer.js';
import { requireIsolation } from '../../packages/shared/index.js';
import { policy } from '../fixtures/data.js';

const files = vi.hoisted(() => ({
  key: vi.fn<() => string>(),
  recipient: vi.fn<() => string>(),
  mode: 0o400,
  interfaces: ['lo'],
}));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    lstatSync: (path: string) =>
      path === '/vault/buyer.key'
        ? { isFile: () => true, uid: 65532, size: 66, mode: files.mode }
        : fs.lstatSync(path),
    readFileSync: (path: string, encoding: BufferEncoding) => {
      if (path === '/vault/buyer.key') return files.key();
      if (path === '/vault/seller.address') return files.recipient();
      return fs.readFileSync(path, encoding);
    },
  };
});
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  networkInterfaces: () => Object.fromEntries(files.interfaces.map((i) => [i, []])),
}));
afterEach(() => {
  files.key.mockReset();
  files.recipient.mockReset();
  files.mode = 0o400;
  files.interfaces = ['lo'];
  vi.unstubAllGlobals();
});
function sandbox() {
  vi.stubGlobal('process', Object.create(process, { getuid: { value: () => 65532 } }));
}
it('rejects a role with an extra network interface', () => {
  sandbox();
  requireIsolation();
  files.interfaces.push('eth0');
  expect(() => requireIsolation()).toThrow('ISOLATION_REQUIRED');
});
it('checks owner-only permissions before loading, then binds both identities', () => {
  sandbox();
  const source = { WALLET_SECRET_FILE: '/vault/buyer.key' };
  const temporary = generatePrivateKey();
  const p = { ...policy, buyer: privateKeyToAccount(temporary).address };
  files.mode = 0o644;
  expect(() => loadWallet(p, source)).toThrow('UNSAFE_KEY_PERMISSIONS');
  expect(files.key).not.toHaveBeenCalled();
  files.mode = 0o400;
  files.key.mockReturnValue(temporary);
  files.recipient.mockReturnValue(p.recipient);
  expect(() => loadWallet(policy, source)).toThrow('WALLET_MISMATCH');
  expect(files.recipient).not.toHaveBeenCalled();
  expect(loadWallet(p, source).address).toBe(p.buyer);
  files.recipient.mockReturnValue(policy.buyer);
  expect(() => loadWallet(p, source)).toThrow('WALLET_MISMATCH');
});
