import { afterEach, expect, it, vi } from 'vitest';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { randomBytes } from 'node:crypto';
import { sealKey, sealedLength } from '../../packages/wallet/index.js';
import {
  cancellationWallet,
  loadWallet,
  verifyAuthorization,
} from '../../apps/payment-service/src/signer.js';
import { Ledger } from '../../packages/ledger/index.js';
import { requireIsolation } from '../../packages/shared/index.js';
import { demoTask, nonce, policy } from '../fixtures/data.js';

const recover = vi.hoisted(() => vi.fn());
vi.mock('viem', async (original) => ({
  ...(await original<typeof import('viem')>()),
  recoverTypedDataAddress: recover,
}));

const files = vi.hoisted(() => ({
  key: vi.fn<() => Buffer>(),
  pass: vi.fn<() => Buffer>(),
  recipient: vi.fn<() => string>(),
  mode: 0o400,
  paths: ['/vault/buyer.key', '/unlock/key', '/vault/seller.address'],
  flags: { O_RDONLY: 0, O_NOFOLLOW: 0x20000, O_NONBLOCK: 0x800 },
  opened: vi.fn<(path: string, flags: number) => void>(),
  closed: vi.fn<(fd: number) => void>(),
  buffers: new Map<number, Buffer>(),
  invalid: '',
  metadata: {},
  interfaces: ['lo'],
}));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    constants: files.flags,
    openSync(path: string, flags: number) {
      files.opened(path, flags);
      const index = files.paths.indexOf(path);
      if (index < 0) throw Error('unexpected file');
      return 10 + index;
    },
    closeSync: files.closed,
    fstatSync(fd: number) {
      const path = files.paths[fd - 10];
      return {
        isFile: () => true,
        uid: 65532,
        nlink: 1,
        size: [sealedLength, 32, 42][fd - 10],
        mode: files.mode,
        ...(path === files.invalid ? files.metadata : {}),
      };
    },
    readSync(fd: number, target: Buffer, offset: number, length: number, position: number) {
      files.buffers.set(fd, target);
      const bytes =
        fd === 11 ? files.pass() : fd === 10 ? files.key() : Buffer.from(files.recipient());
      return bytes.copy(target, offset, position, position + length);
    },
    readFileSync(path: string, encoding: BufferEncoding) {
      if (files.paths.includes(path)) throw Error('unexpected path read');
      return fs.readFileSync(path, encoding);
    },
  };
});
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  networkInterfaces: () => Object.fromEntries(files.interfaces.map((i) => [i, []])),
}));
afterEach(() => {
  files.opened.mockReset();
  files.flags.O_NOFOLLOW = 0x20000;
  files.flags.O_NONBLOCK = 0x800;
  files.closed.mockReset();
  files.buffers.clear();
  files.key.mockReset();
  files.pass.mockReset();
  files.recipient.mockReset();
  files.mode = 0o400;
  files.invalid = '';
  files.metadata = {};
  recover.mockReset();
  files.interfaces = ['lo'];
  vi.unstubAllGlobals();
});
function sandbox() {
  vi.stubGlobal('process', Object.create(process, { getuid: { value: () => 65532 } }));
}
const source = { WALLET_SECRET_FILE: '/vault/buyer.key' };
it('opens the sealed account only for a claimed, halted cancellation', async () => {
  sandbox();
  vi.stubEnv('WALLET_SECRET_FILE', source.WALLET_SECRET_FILE);
  const temporary = generatePrivateKey(),
    secret = randomBytes(32),
    now = 1700000000;
  const p = { ...policy, liveOptIn: true, buyer: privateKeyToAccount(temporary).address };
  const db = new Ledger(':memory:', p, () => now);
  try {
    const t = demoTask(now);
    db.reserve(t, 'b'.repeat(64), 1000n, 2000n);
    db.beginSigning(t, nonce, now + 60, 10n);
    db.signed();
    db.stop();
    const before = db.integrity().head;
    expect(() => cancellationWallet({ ...p, liveOptIn: false }, db, before)).toThrow(
      'LIVE_TEST_DISABLED',
    );
    expect(() => cancellationWallet({ ...p, mode: 'dry-run' }, db, before)).toThrow(
      'LIVE_TEST_DISABLED',
    );
    expect(() => cancellationWallet(p, db, before)).toThrow('CANCELLATION_UNAVAILABLE');
    expect(files.key).not.toHaveBeenCalled();
    const head = db.claimCancellation(nonce, before, 'c'.repeat(64), 'd'.repeat(64));
    files.pass.mockImplementation(() => Buffer.from(secret));
    files.key.mockReturnValue(sealKey(temporary, secret, 'buyer'));
    files.recipient.mockReturnValue(p.recipient);
    recover.mockResolvedValue(p.buyer);
    const guard = vi.fn();
    const raw = await cancellationWallet(p, db, head)(guard);
    expect(raw.startsWith('0x02')).toBe(true);
    expect(guard).toHaveBeenCalledTimes(2);
    expect(files.buffers.get(11)?.equals(Buffer.alloc(32))).toBe(true);
    expect(files.buffers.get(10)?.equals(Buffer.alloc(sealedLength))).toBe(true);
  } finally {
    db.close();
    vi.unstubAllEnvs();
  }
});
it('blocks dry runs and untrusted secret sources before opening any descriptor', () => {
  sandbox();
  expect(() => loadWallet({ ...policy, mode: 'dry-run' }, source)).toThrow('DRY_RUN');
  expect(() => loadWallet(policy, { WALLET_SECRET_FILE: '/other' })).toThrow(
    'UNSAFE_SECRET_SOURCE',
  );
  expect(() => loadWallet(policy, { ...source, BUYER_PRIVATE_KEY: 'forbidden' })).toThrow(
    'UNSAFE_SECRET_SOURCE',
  );
  expect(files.opened).not.toHaveBeenCalled();
});
it.each(['O_NOFOLLOW', 'O_NONBLOCK'] as const)('refuses platforms without %s', (flag) => {
  sandbox();
  files.flags[flag] = 0;
  expect(() => loadWallet(policy, source)).toThrow('UNSAFE_KEY_PERMISSIONS');
  expect(files.opened).not.toHaveBeenCalled();
});
it('rejects a file that grows between its initial check and read', () => {
  sandbox();
  files.pass.mockImplementation(() => {
    files.invalid = '/unlock/key';
    files.metadata = { size: 33 };
    return Buffer.alloc(32, 17);
  });
  expect(() => loadWallet(policy, source)).toThrow(/^KEYSTORE_UNAVAILABLE$/);
  expect(files.key).not.toHaveBeenCalled();
  expect(files.buffers.get(11)?.equals(Buffer.alloc(32))).toBe(true);
});
it('redacts non-guard errors even if their code matches a public failure', () => {
  sandbox();
  files.opened.mockImplementation(() => {
    throw Object.assign(new Error('fixture-sensitive-detail'), { code: 'WALLET_MISMATCH' });
  });
  expect(() => loadWallet(policy, source)).toThrow(/^KEYSTORE_UNAVAILABLE$/);
});
for (const path of files.paths) {
  it.each([
    ['non-regular file', { isFile: () => false }],
    ['incorrect length', { size: 1 }],
    ['hard link', { nlink: 2 }],
    ['foreign owner', { uid: 0 }],
    ['group access', { mode: 0o440 }],
    ['special mode bits', { mode: 0o4400 }],
  ] as const)('rejects %s for ' + path + ' before reading any file', (_, metadata) => {
    sandbox();
    files.invalid = path;
    files.metadata = metadata;
    expect(() => loadWallet(policy, source)).toThrow('UNSAFE_KEY_PERMISSIONS');
    expect(files.key).not.toHaveBeenCalled();
    expect(files.pass).not.toHaveBeenCalled();
  });
}
it('fails closed when the operating system cannot identify the caller', () => {
  vi.stubGlobal('process', Object.create(process, { getuid: { value: undefined } }));
  expect(() => loadWallet(policy, source)).toThrow('UNSAFE_KEY_PERMISSIONS');
  expect(files.pass).not.toHaveBeenCalled();
});
it('clears the unlock buffer and masks the underlying failure on a failed wallet read', () => {
  sandbox();
  const scratch = Buffer.alloc(32, 17);
  files.pass.mockReturnValue(scratch);
  files.key.mockImplementation(() => {
    throw new Error('fixture-sensitive-detail');
  });
  expect(() => loadWallet(policy, source)).toThrow(/^KEYSTORE_UNAVAILABLE$/);
  expect(files.buffers.get(11)?.equals(Buffer.alloc(32))).toBe(true);
  expect(files.closed.mock.calls).toEqual([[12], [11], [10]]);
  expect(files.recipient).not.toHaveBeenCalled();
});
it('requires nonblocking no-follow opens and closes earlier descriptors on failure', () => {
  sandbox();
  files.opened.mockImplementation((path) => {
    if (path === '/vault/seller.address') throw Error('fixture-sensitive-detail');
  });
  expect(() => loadWallet(policy, source)).toThrow(/^KEYSTORE_UNAVAILABLE$/);
  expect(files.opened.mock.calls).toEqual(files.paths.map((path) => [path, 0x20800]));
  expect(files.closed.mock.calls).toEqual([[11], [10]]);
  expect(files.buffers.size).toBe(0);
});
it('clears partial reads and stops before opening the sealed contents', () => {
  sandbox();
  files.pass.mockReturnValue(Buffer.alloc(31, 17));
  expect(() => loadWallet(policy, source)).toThrow(/^KEYSTORE_UNAVAILABLE$/);
  expect(files.buffers.get(11)?.equals(Buffer.alloc(32))).toBe(true);
  expect(files.key).not.toHaveBeenCalled();
  expect(files.closed.mock.calls).toEqual([[12], [11], [10]]);
});
it('rejects a recovered identity different from the authorization sender', async () => {
  const auth = {
    from: policy.buyer,
    to: policy.recipient,
    nonce,
    value: '1000',
    validAfter: '0',
    validBefore: '1700000000',
  };
  recover.mockResolvedValue(policy.recipient);
  await expect(verifyAuthorization(auth, '0x00')).rejects.toThrow('INVALID_AUTHORIZATION');
  expect(recover).toHaveBeenCalledWith(
    expect.objectContaining({
      message: { ...auth, value: 1000n, validAfter: 0n, validBefore: 1700000000n },
    }),
  );
});
it('rejects a role with an extra network interface', () => {
  sandbox();
  requireIsolation();
  files.interfaces.push('eth0');
  expect(() => requireIsolation()).toThrow('ISOLATION_REQUIRED');
});
it('checks owner-only permissions before loading, then binds both identities', () => {
  sandbox();
  const temporary = generatePrivateKey();
  const p = { ...policy, buyer: privateKeyToAccount(temporary).address };
  files.mode = 0o644;
  expect(() => loadWallet(p, source)).toThrow('UNSAFE_KEY_PERMISSIONS');
  expect(files.key).not.toHaveBeenCalled();
  files.mode = 0o400;
  const secret = randomBytes(32);
  files.pass.mockImplementation(() => Buffer.from(secret));
  files.key.mockReturnValue(sealKey(temporary, secret, 'buyer'));
  files.recipient.mockReturnValue(p.recipient);
  expect(() => loadWallet(policy, source)).toThrow('WALLET_MISMATCH');
  expect(files.recipient).not.toHaveBeenCalled();
  expect(loadWallet(p, source).address).toBe(p.buyer);
  expect(files.buffers.get(11)?.equals(Buffer.alloc(32))).toBe(true);
  expect(files.buffers.get(10)?.equals(Buffer.alloc(sealedLength))).toBe(true);
  files.recipient.mockReturnValue(policy.buyer);
  expect(() => loadWallet(p, source)).toThrow('WALLET_MISMATCH');
});
