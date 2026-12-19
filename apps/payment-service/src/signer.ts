import { isDeepStrictEqual } from 'node:util';
import { openKey, sealedLength } from '../../../packages/wallet/index.js';
import { lstatSync, readFileSync } from 'node:fs';
import { privateKeyToAccount } from 'viem/accounts';
import { recoverTypedDataAddress, type Hex } from 'viem';
import { z } from 'zod';
import { DOMAIN, type Policy } from '../../../packages/config/index.js';
import { type Ledger } from '../../../packages/ledger/index.js';
import {
  accountAddress,
  check,
  hash32,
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
export function loadWallet(p: Policy, env = process.env): Wallet {
  check(p.mode === 'testnet', 'DRY_RUN');
  check(
    !env.BUYER_PRIVATE_KEY && env.WALLET_SECRET_FILE === '/vault/buyer.key',
    'UNSAFE_SECRET_SOURCE',
  );
  const path = env.WALLET_SECRET_FILE;
  const pass = '/unlock/key';
  for (const [name, size] of [
    [path, sealedLength],
    [pass, 32],
  ] as const) {
    const stat = lstatSync(name);
    check(
      stat.isFile() &&
        stat.size === size &&
        stat.nlink === 1 &&
        stat.uid === process.getuid?.() &&
        (stat.mode & 0o777) === 0o400,
      'UNSAFE_KEY_PERMISSIONS',
    );
  }
  const secret = readFileSync(pass);
  let account;
  try {
    account = privateKeyToAccount(openKey(readFileSync(path), secret, 'buyer'));
  } catch {
    throw Error('KEYSTORE_UNAVAILABLE');
  } finally {
    secret.fill(0);
  }
  check(
    account.address === p.buyer && readFileSync('/vault/seller.address', 'utf8') === p.recipient,
    'WALLET_MISMATCH',
  );
  return { address: account.address, signTypedData: account.signTypedData };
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
