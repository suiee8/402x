import { isDeepStrictEqual } from 'node:util';
import { signCancellation } from './cancel-transaction.js';
import { openKey, sealedLength } from '../../../packages/wallet/index.js';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { privateKeyToAccount } from 'viem/accounts';
import { recoverTypedDataAddress, type Hex } from 'viem';
import { z } from 'zod';
import { DOMAIN, type Policy } from '../../../packages/config/index.js';
import { type Ledger } from '../../../packages/ledger/index.js';
import {
  accountAddress,
  check,
  hash32,
  GuardError,
  type Clock,
  type Task,
} from '../../../packages/shared/index.js';

export const types = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' },
  ],
} as const;
const primaryType = 'TransferWithAuthorization';
const message = z.strictObject({
  from: accountAddress,
  to: accountAddress,
  value: z.bigint().positive(),
  validAfter: z.literal(0n),
  validBefore: z.bigint().positive(),
  nonce: hash32,
});
const request = z.strictObject({
  domain: z.unknown(),
  types: z.unknown(),
  primaryType: z.literal(primaryType),
  message,
});
export function typed(value: unknown, p: Policy, now: number) {
  const data = request.parse(value);
  check(
    isDeepStrictEqual(data.domain, DOMAIN) && isDeepStrictEqual(data.types, types),
    'TYPED_DOMAIN_MISMATCH',
  );
  const m = data.message;
  check(
    m.from === p.buyer && m.to === p.recipient && m.value === p.price,
    'TYPED_MESSAGE_MISMATCH',
  );
  check(
    m.validBefore > BigInt(now + 6) && m.validBefore <= BigInt(now + 60) && BigInt(m.nonce) !== 0n,
    'INVALID_WINDOW_OR_NONCE',
  );
  return { domain: DOMAIN, types, primaryType, message: m } as const;
}
export type Wallet = {
  address: Hex;
  signTypedData: (data: ReturnType<typeof typed>) => Promise<Hex>;
};
// Pin each checked file to its descriptor until all reads finish.
function withFile<T>(path: string, size: number, use: (fd: number) => T): T {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
  check(O_NOFOLLOW && O_NONBLOCK && process.getuid, 'UNSAFE_KEY_PERMISSIONS');
  const fd = openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    check(
      stat.isFile() &&
        stat.size === size &&
        stat.nlink === 1 &&
        stat.uid === process.getuid() &&
        (stat.mode & 0o7777) === 0o400,
      'UNSAFE_KEY_PERMISSIONS',
    );
    return use(fd);
  } finally {
    closeSync(fd);
  }
}
function readExact(fd: number, bytes: Buffer) {
  check(
    readSync(fd, bytes, 0, bytes.length, 0) === bytes.length && fstatSync(fd).size === bytes.length,
    'KEYSTORE_UNAVAILABLE',
  );
}

export function loadWallet(p: Policy, env = process.env): Wallet {
  const { address, signTypedData } = sealedAccount(p, env);
  return { address, signTypedData };
}
function sealedAccount(p: Policy, env: NodeJS.ProcessEnv) {
  check(p.mode === 'testnet', 'DRY_RUN');
  check(
    !env.BUYER_PRIVATE_KEY && env.WALLET_SECRET_FILE === '/vault/buyer.key',
    'UNSAFE_SECRET_SOURCE',
  );
  const secret = Buffer.alloc(32);
  const sealed = Buffer.alloc(sealedLength);
  try {
    return withFile(env.WALLET_SECRET_FILE, sealedLength, (key) =>
      withFile('/unlock/key', secret.length, (unlock) =>
        withFile('/vault/seller.address', 42, (seller) => {
          readExact(unlock, secret);
          readExact(key, sealed);
          const account = privateKeyToAccount(openKey(sealed, secret, 'buyer'));
          check(account.address === p.buyer, 'WALLET_MISMATCH');
          const recipient = Buffer.alloc(42);
          readExact(seller, recipient);
          check(recipient.toString('utf8') === p.recipient, 'WALLET_MISMATCH');
          return account;
        }),
      ),
    );
  } catch (error) {
    if (
      error instanceof GuardError &&
      ['UNSAFE_KEY_PERMISSIONS', 'WALLET_MISMATCH'].includes(error.code)
    )
      throw error;
    throw Error('KEYSTORE_UNAVAILABLE');
  } finally {
    secret.fill(0);
    sealed.fill(0);
  }
}
// Never expose the account or a general transaction signer to the purchase SDK.
export function cancellationWallet(p: Policy, db: Ledger, head: string) {
  check(p.liveOptIn && p.mode === 'testnet', 'LIVE_TEST_DISABLED');
  const { nonce } = db.authorization();
  db.checkCancellation(nonce, head);
  const claim = db.cancellationClaim(nonce);
  check(claim && !claim.tx, 'CANCELLATION_UNAVAILABLE');
  const account = sealedAccount(p, process.env);
  return (guard: () => void) => signCancellation(account, nonce, guard);
}
export function restrictedSigner(
  p: Policy,
  t: Task,
  ledger: Ledger,
  clock: Clock,
  block: bigint,
  wallet: Wallet,
  issued: number,
  unused: (nonce: Hex) => Promise<boolean>,
) {
  check(p.mode === 'testnet' && wallet.address === p.buyer, 'WALLET_DISABLED');
  let invoked = false;
  return {
    address: p.buyer,
    async signTypedData(input: unknown) {
      check(!invoked, 'SIGNER_ALREADY_USED');
      invoked = true;
      const data = typed(input, p, clock()),
        a = data.message;
      check(await unused(a.nonce), 'NONCE_USED');
      check(clock() >= issued && clock() - issued <= 15, 'STALE_QUOTE');
      ledger.beginSigning(t, a.nonce, Number(a.validBefore), block);
      const signature = await wallet.signTypedData(data);
      check(
        (await recoverTypedDataAddress({ ...data, signature })) === p.buyer,
        'SIGNATURE_MISMATCH',
      );
      ledger.signed();
      return signature;
    },
  };
}
export async function verifyAuthorization(
  auth: { from: Hex; to: Hex; value: string; nonce: Hex; validAfter: string; validBefore: string },
  signature: Hex,
) {
  const data = {
    domain: DOMAIN,
    primaryType,
    types,
    message: {
      ...auth,
      value: BigInt(auth.value),
      validAfter: BigInt(auth.validAfter),
      validBefore: BigInt(auth.validBefore),
    },
  } as const;
  check(
    (await recoverTypedDataAddress({ ...data, signature })) === auth.from,
    'INVALID_AUTHORIZATION',
  );
}
